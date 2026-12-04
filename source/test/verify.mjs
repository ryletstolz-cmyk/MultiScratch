import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import WebSocket from 'ws';

import { createAppServer } from '../server/index.js';

function createWsClient(url) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        const queue = [];
        const waiters = [];

        ws.on('message', raw => {
            const msg = JSON.parse(raw.toString('utf8'));
            if (waiters.length > 0) {
                const idx = waiters.findIndex(w => w.predicate(msg));
                if (idx >= 0) {
                    const [w] = waiters.splice(idx, 1);
                    clearTimeout(w.timer);
                    w.resolve(msg);
                    return;
                }
            }
            queue.push(msg);
        });

        function waitFor(predicate, timeoutMs = 5000) {
            const queuedIdx = queue.findIndex(predicate);
            if (queuedIdx >= 0) {
                return Promise.resolve(queue.splice(queuedIdx, 1)[0]);
            }
            return new Promise((res, rej) => {
                const entry = {
                    predicate,
                    resolve: res,
                    timer: setTimeout(() => {
                        const i = waiters.indexOf(entry);
                        if (i >= 0) waiters.splice(i, 1);
                        rej(new Error(`Timed out waiting for WS message (${timeoutMs}ms)`));
                    }, timeoutMs)
                };
                waiters.push(entry);
            });
        }

        ws.once('open', () => resolve({ ws, waitFor }));
        ws.once('error', reject);
    });
}

async function run() {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'multiscratch-test-'));
    const dataDir = path.join(tmpBase, 'data');
    const cacheDir = path.join(tmpBase, 'cache');

    const { server } = createAppServer({ dataDir, cacheDir });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsBase = `ws://127.0.0.1:${port}/ws`;

    console.log(`[verify] Test server listening on ${baseUrl}`);

    try {
        // 1. Create project & verify .sb3 download
        const createRes = await fetch(`${baseUrl}/api/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Space Quest',
                password: 'secret-password',
                ownerName: 'Alice',
                defaultRole: 'editor'
            })
        });
        assert.equal(createRes.status, 201);
        const created = await createRes.json();
        assert.equal(created.member.role, 'owner');
        assert.equal(created.project.allowNonScratch, false, 'allowNonScratch should default to false');
        assert.ok(created.ownerPin);
        assert.ok(created.token);
        const projectId = created.project.id;

        const sb3Resp = await fetch(`${baseUrl}/api/projects/${projectId}/sb3?token=${encodeURIComponent(created.token)}`);
        assert.equal(sb3Resp.status, 200);
        const sb3Buf = Buffer.from(await sb3Resp.arrayBuffer());
        const zip = await JSZip.loadAsync(sb3Buf);
        assert.ok(zip.file('project.json'), 'project.json should exist inside .sb3');
        const projJson = JSON.parse(await zip.file('project.json').async('string'));
        assert.equal(projJson.targets.length, 2);
        assert.ok(Array.isArray(projJson.extensionURLs), 'extensionURLs must be an array for Xcratch sb3.js');
        const stageBackdrop = projJson.targets[0].costumes[0].md5ext;
        const spriteCostume = projJson.targets[1].costumes[0].md5ext;
        assert.ok(zip.file(stageBackdrop), 'Stage SVG asset should exist inside .sb3');
        assert.ok(zip.file(spriteCostume), 'Sprite1 SVG asset should exist inside .sb3');
        console.log('[verify] 1. Project creation & starter .sb3 verified');

        // 2. Owner completely offline (0 WS clients) -> Friend joins with Project Name + Password
        const badJoin = await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'Space Quest',
                password: 'wrong-password',
                displayName: 'Bob'
            })
        });
        assert.equal(badJoin.status, 401);

        const bobJoinRes = await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'space quest', // case-insensitive project name match
                password: 'secret-password',
                displayName: 'Bob'
            })
        });
        assert.equal(bobJoinRes.status, 200);
        const bobSession = await bobJoinRes.json();
        assert.equal(bobSession.member.role, 'editor');
        console.log('[verify] 2. Owner-offline Project Name + Password login verified');

        // 3. Two simultaneous WS clients -> live project:patch -> persistence across disconnect
        const bobWs = await createWsClient(`${wsBase}?token=${encodeURIComponent(bobSession.token)}`);
        const bobInit = await bobWs.waitFor(m => m.type === 'room:init');
        assert.equal(bobInit.revision, 1);

        const aliceWs = await createWsClient(`${wsBase}?token=${encodeURIComponent(created.token)}`);
        const aliceInit = await aliceWs.waitFor(m => m.type === 'room:init');
        assert.equal(aliceInit.clients.length, 2);

        const updatedSprite = structuredClone(projJson.targets[1]);
        updatedSprite.x = 123;
        updatedSprite.y = -45;

        bobWs.ws.send(JSON.stringify({
            type: 'project:patch',
            clientPatchId: 'patch-1',
            summary: 'Moved Sprite1',
            patch: {
                changedTargets: [updatedSprite],
                deletedTargetNames: [],
                targetOrder: ['Sprite1']
            }
        }));

        const ack = await bobWs.waitFor(m => m.type === 'project:ack');
        assert.equal(ack.revision, 2);
        const alicePatched = await aliceWs.waitFor(m => m.type === 'project:patched');
        assert.equal(alicePatched.revision, 2);
        assert.equal(alicePatched.patch.changedTargets[0].x, 123);

        bobWs.ws.close();
        const sb3After = await (await fetch(`${baseUrl}/api/projects/${projectId}/sb3?token=${encodeURIComponent(created.token)}`)).arrayBuffer();
        const zipAfter = await JSZip.loadAsync(Buffer.from(sb3After));
        const projAfter = JSON.parse(await zipAfter.file('project.json').async('string'));
        assert.equal(projAfter.targets[1].x, 123);
        assert.equal(projAfter.targets[1].y, -45);
        console.log('[verify] 3. Live WS patch broadcast & disk persistence verified');

        // 4. Invite link with 'tester' role -> join without password -> patch rejected
        const invRes = await fetch(`${baseUrl}/api/projects/${projectId}/invites`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${created.token}`
            },
            body: JSON.stringify({ role: 'tester', maxUses: 5 })
        });
        assert.equal(invRes.status, 201);
        const { invite } = await invRes.json();

        const previewRes = await fetch(`${baseUrl}/api/invites/${invite.code}`);
        assert.equal(previewRes.status, 200);
        const preview = await previewRes.json();
        assert.equal(preview.valid, true);
        assert.equal(preview.role, 'tester');

        const charlieRes = await fetch(`${baseUrl}/api/invites/${invite.code}/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: 'Charlie' })
        });
        assert.equal(charlieRes.status, 200);
        const charlieSession = await charlieRes.json();
        assert.equal(charlieSession.member.role, 'tester');

        const charlieWs = await createWsClient(`${wsBase}?token=${encodeURIComponent(charlieSession.token)}`);
        await charlieWs.waitFor(m => m.type === 'room:init');

        charlieWs.ws.send(JSON.stringify({
            type: 'project:patch',
            patch: { changedTargets: [updatedSprite] }
        }));
        const forbiddenMsg = await charlieWs.waitFor(m => m.type === 'error');
        assert.equal(forbiddenMsg.code, 'FORBIDDEN_ROLE');
        console.log('[verify] 4. Role-scoped invite & tester edit rejection verified');

        // 5. Owner promotes Charlie to 'editor' -> live role update -> edit succeeds + role preserved on re-login
        const promoteRes = await fetch(`${baseUrl}/api/projects/${projectId}/members/${encodeURIComponent(charlieSession.member.memberKey)}/role`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${created.token}`
            },
            body: JSON.stringify({ role: 'editor' })
        });
        assert.equal(promoteRes.status, 200);
        const roleEvt = await charlieWs.waitFor(m => m.type === 'member:role-updated');
        assert.equal(roleEvt.newRole, 'editor');

        updatedSprite.y = 77;
        charlieWs.ws.send(JSON.stringify({
            type: 'project:patch',
            clientPatchId: 'patch-2',
            summary: 'Charlie edited y',
            patch: { changedTargets: [updatedSprite] }
        }));
        const charlieAck = await charlieWs.waitFor(m => m.type === 'project:ack');
        assert.equal(charlieAck.revision, 3);

        const charlieRelogin = await (await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'Space Quest',
                password: 'secret-password',
                displayName: 'Charlie'
            })
        })).json();
        assert.equal(charlieRelogin.member.role, 'editor', 'Owner-assigned role must persist across password re-login');
        console.log('[verify] 5. Live role promotion & persistence verified');

        // 6. Group Test enforcement (Owner only start/restart/end, late joiner locked, edits blocked)
        charlieWs.ws.send(JSON.stringify({ type: 'group-test:start' }));
        const ownerOnlyErr = await charlieWs.waitFor(m => m.type === 'error');
        assert.equal(ownerOnlyErr.code, 'OWNER_ONLY');

        aliceWs.ws.send(JSON.stringify({ type: 'group-test:start' }));
        const gtStartAlice = await aliceWs.waitFor(m => m.type === 'group-test:start');
        const gtStartCharlie = await charlieWs.waitFor(m => m.type === 'group-test:start');
        assert.equal(gtStartAlice.groupTest.active, true);
        assert.equal(gtStartCharlie.groupTest.active, true);

        // Late joiner immediately receives active groupTest
        const bobWs2 = await createWsClient(`${wsBase}?token=${encodeURIComponent(bobSession.token)}`);
        const bobInit2 = await bobWs2.waitFor(m => m.type === 'room:init');
        assert.equal(bobInit2.groupTest.active, true);

        // Edits blocked during Group Test
        charlieWs.ws.send(JSON.stringify({
            type: 'project:patch',
            patch: { changedTargets: [updatedSprite] }
        }));
        const lockedErr = await charlieWs.waitFor(m => m.type === 'error');
        assert.equal(lockedErr.code, 'GROUP_TEST_LOCKED');

        aliceWs.ws.send(JSON.stringify({ type: 'group-test:restart' }));
        await charlieWs.waitFor(m => m.type === 'group-test:restart');

        aliceWs.ws.send(JSON.stringify({ type: 'group-test:end' }));
        const gtEndCharlie = await charlieWs.waitFor(m => m.type === 'group-test:end');
        assert.equal(gtEndCharlie.groupTest.active, false);
        console.log('[verify] 6. Owner-forced Group Test lifecycle verified');

        // 7. Xcratch proxy endpoints, X-MultiScratch-Token auth & caching
        const customHeaderMeta = await fetch(`${baseUrl}/api/projects/${projectId}/meta`, {
            headers: { 'X-MultiScratch-Token': created.token }
        });
        assert.equal(customHeaderMeta.status, 200);

        const xHtmlRes = await fetch(`${baseUrl}/xcratch/index.html`);
        assert.equal(xHtmlRes.status, 200);
        const xHtml = await xHtmlRes.text();
        assert.ok(xHtml.includes('/collab-bridge.js'));
        assert.ok(xHtml.includes('gui.js'));
        assert.ok(xHtml.includes('#logo_img'), 'Xcratch logo button must be hidden via CSS');
        assert.ok(xHtml.includes('MULTISCRATCH_BRIDGE_CONFIG'));

        const favRes = await fetch(`${baseUrl}/xcratch/static/favicon.ico`);
        assert.equal(favRes.status, 200);
        assert.ok(fs.existsSync(path.join(cacheDir, 'static', 'favicon.ico')), 'favicon.ico should be disk cached');

        const guiRes = await fetch(`${baseUrl}/xcratch/gui.js`);
        assert.equal(guiRes.status, 200);
        const guiBuf = await guiRes.arrayBuffer();
        assert.ok(guiBuf.byteLength > 1000000, 'Xcratch gui.js should be > 1MB');
        assert.ok(fs.existsSync(path.join(cacheDir, 'gui.js')), 'gui.js should be disk cached');
        console.log(`[verify] 7. Xcratch proxy & disk cache verified (gui.js = ${guiBuf.byteLength} bytes)`);

        // 8. Non-Scratch features toggle (Owner-only) & auto-downloaded extension catalog (Xcratch + TurboWarp + PenguinMod)
        const nonOwnerToggle = await fetch(`${baseUrl}/api/projects/${projectId}/non-scratch`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${bobSession.token}`
            },
            body: JSON.stringify({ enabled: true })
        });
        assert.equal(nonOwnerToggle.status, 403, 'Non-owner must not be able to toggle non-Scratch features');

        const toggleRes = await fetch(`${baseUrl}/api/projects/${projectId}/non-scratch`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${created.token}`
            },
            body: JSON.stringify({ enabled: true })
        });
        assert.equal(toggleRes.status, 200);
        const toggleBody = await toggleRes.json();
        assert.equal(toggleBody.project.allowNonScratch, true);

        const settingsEvt = await charlieWs.waitFor(m => m.type === 'project:settings-updated');
        assert.equal(settingsEvt.projectMeta.allowNonScratch, true);

        const catRes = await fetch(`${baseUrl}/api/extensions/catalog`, {
            headers: { 'Authorization': `Bearer ${created.token}` }
        });
        assert.equal(catRes.status, 200);
        const catalog = await catRes.json();
        assert.ok(catalog.counts.xcratch > 0, `Expected xcratch extensions > 0, got ${catalog.counts.xcratch}`);
        assert.ok(catalog.counts.turbowarp > 0, `Expected turbowarp extensions > 0, got ${catalog.counts.turbowarp}`);
        assert.ok(catalog.counts.penguinmod > 0, `Expected penguinmod extensions > 0, got ${catalog.counts.penguinmod}`);
        console.log(`[verify] 8. Owner-only Non-Scratch toggle & extension catalog verified (xcratch=${catalog.counts.xcratch}, turbowarp=${catalog.counts.turbowarp}, penguinmod=${catalog.counts.penguinmod})`);

        aliceWs.ws.close();
        charlieWs.ws.close();
        bobWs2.ws.close();

        // 9. Teams (no accounts), Team Owner Icon/Name/Desc vs Personal Profile Picture, Auto-Invite & Notifications
        const teamCreateRes = await fetch(`${baseUrl}/api/teams`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Nebula Builders',
                description: 'Making wild Scratch games',
                icon: 'team:planet',
                ownerName: 'Alice',
                ownerAvatar: 'preset:astro',
                password: 'team-pass'
            })
        });
        assert.equal(teamCreateRes.status, 201);
        const aliceTeam = await teamCreateRes.json();
        assert.equal(aliceTeam.team.icon, 'team:planet');
        assert.equal(aliceTeam.member.role, 'owner');
        assert.equal(aliceTeam.member.avatar, 'preset:astro');

        const bobJoinTeamRes = await fetch(`${baseUrl}/api/teams/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                inviteCode: aliceTeam.team.inviteCode,
                displayName: 'Bob',
                avatar: 'preset:ninja'
            })
        });
        assert.equal(bobJoinTeamRes.status, 200);
        const bobTeam = await bobJoinTeamRes.json();
        assert.equal(bobTeam.member.role, 'member');
        assert.equal(bobTeam.member.avatar, 'preset:ninja');

        // Non-owner cannot edit Team icon/name/description
        const bobEditTeamRes = await fetch(`${baseUrl}/api/teams/${aliceTeam.team.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Token': bobTeam.teamToken
            },
            body: JSON.stringify({ icon: 'team:flame', name: 'Hijacked' })
        });
        assert.equal(bobEditTeamRes.status, 403);

        // Member can update their OWN personal Profile Picture without changing Team Icon
        const bobProfileRes = await fetch(`${baseUrl}/api/teams/${aliceTeam.team.id}/profile`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Token': bobTeam.teamToken
            },
            body: JSON.stringify({ avatar: 'preset:robot' })
        });
        assert.equal(bobProfileRes.status, 200);
        const bobProfileBody = await bobProfileRes.json();
        assert.equal(bobProfileBody.member.avatar, 'preset:robot');
        assert.equal(bobProfileBody.team.icon, 'team:planet');

        // Owner CAN edit Team Icon, Name, and Description
        const ownerEditTeamRes = await fetch(`${baseUrl}/api/teams/${aliceTeam.team.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Token': aliceTeam.teamToken
            },
            body: JSON.stringify({
                icon: 'team:crown',
                name: 'Nebula Royale',
                description: 'Updated team description'
            })
        });
        assert.equal(ownerEditTeamRes.status, 200);
        const editedTeam = await ownerEditTeamRes.json();
        assert.equal(editedTeam.team.icon, 'team:crown');
        assert.equal(editedTeam.team.name, 'Nebula Royale');

        // Auto-invite teammates & notify on project creation
        const teamProjRes = await fetch(`${baseUrl}/api/projects`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Token': aliceTeam.teamToken
            },
            body: JSON.stringify({
                name: 'Team Galaxy',
                password: 'galaxypass',
                ownerName: 'Alice',
                ownerAvatar: 'preset:astro',
                teamId: aliceTeam.team.id,
                autoInviteTeam: true
            })
        });
        assert.equal(teamProjRes.status, 201);
        const teamProj = await teamProjRes.json();
        assert.equal(teamProj.project.teamId, aliceTeam.team.id);
        assert.ok(teamProj.project.teamInviteCode);
        assert.ok(teamProj.project.members.some(m => m.displayName === 'Bob' && m.avatar === 'preset:robot'));

        const bobNotifsRes = await fetch(`${baseUrl}/api/notifications`, {
            headers: { 'X-MultiScratch-Team-Tokens': bobTeam.teamToken }
        });
        assert.equal(bobNotifsRes.status, 200);
        const bobNotifs = await bobNotifsRes.json();
        assert.ok(bobNotifs.unreadCount >= 1, 'Bob should receive unread notification for team invite');
        const inviteNotif = bobNotifs.items.find(n => n.type === 'team_project_invite' && n.projectId === teamProj.project.id);
        assert.ok(inviteNotif && inviteNotif.inviteCode, 'Team project invite notification should include inviteCode');

        const bobTeamProjJoin = await (await fetch(`${baseUrl}/api/invites/${inviteNotif.inviteCode}/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: 'Bob', avatar: 'preset:robot' })
        })).json();
        assert.equal(bobTeamProjJoin.project.id, teamProj.project.id);

        await fetch(`${baseUrl}/api/notifications/read`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Tokens': bobTeam.teamToken
            },
            body: JSON.stringify({ ids: 'all' })
        });
        const bobNotifsAfter = await (await fetch(`${baseUrl}/api/notifications`, {
            headers: { 'X-MultiScratch-Team-Tokens': bobTeam.teamToken }
        })).json();
        assert.equal(bobNotifsAfter.unreadCount, 0);
        console.log('[verify] 9. Teams (icons vs personal avatars), auto-invites & notifications verified');

        // 10. Owner-only Publishing, Project Space (search, play, like, comment, remix) & Unpublish
        const editorPubTry = await fetch(`${baseUrl}/api/projects/${teamProj.project.id}/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${bobTeamProjJoin.token}` },
            body: JSON.stringify({ title: 'Should Fail', category: 'Games' })
        });
        assert.equal(editorPubTry.status, 403, 'Only project owner can publish to Project Space');

        const ownerPubRes = await fetch(`${baseUrl}/api/projects/${teamProj.project.id}/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${teamProj.token}` },
            body: JSON.stringify({
                title: 'Galactic Defender',
                description: 'Playable cooperative space arcade',
                instructions: 'Press Space to boost',
                category: 'Games',
                tags: 'space,arcade'
            })
        });
        assert.equal(ownerPubRes.status, 200);
        const ownerPub = await ownerPubRes.json();
        assert.equal(ownerPub.project.published.isPublished, true);

        const spaceSearchRes = await fetch(`${baseUrl}/api/space/projects?q=Galactic&category=Games`);
        assert.equal(spaceSearchRes.status, 200);
        const spaceSearch = await spaceSearchRes.json();
        assert.ok(spaceSearch.items.some(p => p.id === teamProj.project.id && p.title === 'Galactic Defender'));

        const spaceSb3Res = await fetch(`${baseUrl}/api/space/projects/${teamProj.project.id}/sb3`);
        assert.equal(spaceSb3Res.status, 200);
        const spaceSb3Zip = await JSZip.loadAsync(Buffer.from(await spaceSb3Res.arrayBuffer()));
        assert.ok(spaceSb3Zip.file('project.json'));

        const likeRes = await (await fetch(`${baseUrl}/api/space/projects/${teamProj.project.id}/like`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ voterKey: 'bob' })
        })).json();
        assert.equal(likeRes.liked, true);
        assert.equal(likeRes.likes, 1);

        const commentRes = await fetch(`${baseUrl}/api/space/projects/${teamProj.project.id}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ authorName: 'Bob', authorAvatar: 'preset:robot', text: 'Super fun!' })
        });
        assert.equal(commentRes.status, 201);

        const remixSpaceRes = await fetch(`${baseUrl}/api/space/projects/${teamProj.project.id}/remix`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Token': bobTeam.teamToken
            },
            body: JSON.stringify({
                name: 'Galactic DX',
                password: 'dxpass',
                ownerName: 'Bob',
                ownerAvatar: 'preset:robot',
                teamId: bobTeam.team.id,
                autoInviteTeam: true
            })
        });
        assert.equal(remixSpaceRes.status, 201);
        const remixed = await remixSpaceRes.json();
        assert.equal(remixed.project.remixedFrom.title, 'Galactic Defender');

        const spaceDetailAfter = await (await fetch(`${baseUrl}/api/space/projects/${teamProj.project.id}`)).json();
        assert.equal(spaceDetailAfter.project.remixes, 1);
        console.log('[verify] 10. Owner-only publishing, Project Space search/play/like/comment & remix verified');

        // 11. Game Jams (Host, Submit published project, Vote & Leaderboard)
        const jamRes = await fetch(`${baseUrl}/api/jams`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-MultiScratch-Team-Token': aliceTeam.teamToken
            },
            body: JSON.stringify({
                title: 'Cosmic Jam',
                theme: 'Zero Gravity',
                description: 'Float around!',
                hostName: 'Alice',
                teamId: aliceTeam.team.id
            })
        });
        assert.equal(jamRes.status, 201);
        const { jam } = await jamRes.json();
        assert.equal(jam.status, 'active');

        const submitJamRes = await fetch(`${baseUrl}/api/jams/${jam.id}/submit`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${teamProj.token}`
            },
            body: JSON.stringify({ note: 'Our team jam entry!' })
        });
        assert.equal(submitJamRes.status, 201);

        const voteJamRes = await (await fetch(`${baseUrl}/api/jams/${jam.id}/vote`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectId: teamProj.project.id, voterKey: 'bob' })
        })).json();
        assert.equal(voteJamRes.voted, true);
        assert.equal(voteJamRes.votes, 1);
        assert.equal(voteJamRes.jam.entries[0].projectId, teamProj.project.id);
        console.log('[verify] 11. Game Jam hosting, submission & voting leaderboard verified');

        // 12. Owner-Optional Chat (default OFF, CHAT_DISABLED, owner toggle & Scratch Safety Filter on chat)
        const cAlice = await createWsClient(`${wsBase}?token=${encodeURIComponent(teamProj.token)}`);
        const cAliceInit = await cAlice.waitFor(m => m.type === 'room:init');
        assert.equal(cAliceInit.projectMeta.allowChat, false, 'allowChat must default to false');
        const cBob = await createWsClient(`${wsBase}?token=${encodeURIComponent(bobTeamProjJoin.token)}`);
        await cBob.waitFor(m => m.type === 'room:init');

        cBob.ws.send(JSON.stringify({ type: 'chat:send', text: 'Hello when disabled!' }));
        const chatDisabledErr = await cBob.waitFor(m => m.type === 'error');
        assert.equal(chatDisabledErr.code, 'CHAT_DISABLED', 'chat:send must be rejected when allowChat is false');

        // Non-owner cannot enable chat
        const bobEnableChat = await fetch(`${baseUrl}/api/projects/${teamProj.project.id}/settings`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${bobTeamProjJoin.token}` },
            body: JSON.stringify({ allowChat: true })
        });
        assert.equal(bobEnableChat.status, 403);

        // Owner enables chat
        const aliceEnableChat = await fetch(`${baseUrl}/api/projects/${teamProj.project.id}/settings`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${teamProj.token}` },
            body: JSON.stringify({ allowChat: true })
        });
        assert.equal(aliceEnableChat.status, 200);
        const chatSettingsEvt = await cBob.waitFor(m => m.type === 'project:settings-updated');
        assert.equal(chatSettingsEvt.projectMeta.allowChat, true);

        // Safety filter blocks profanity and external links in enabled chat
        cBob.ws.send(JSON.stringify({ type: 'chat:send', text: 'You are fucking dumb check https://evil.com' }));
        const chatSafetyErr = await cBob.waitFor(m => m.type === 'error');
        assert.equal(chatSafetyErr.code, 'INAPPROPRIATE_CONTENT');

        // Safe chat message broadcasts normally
        cBob.ws.send(JSON.stringify({ type: 'chat:send', text: 'Great Scratch game!' }));
        const safeChatEvt = await cAlice.waitFor(m => m.type === 'chat:message');
        assert.equal(safeChatEvt.message.text, 'Great Scratch game!');

        cAlice.ws.close();
        cBob.ws.close();
        console.log('[verify] 12. Owner-optional chat (OFF default) & chat Scratch Safety Filter verified');

        // 13. Scratch.mit.edu Popular-First Project Search & Loader
        const scratchPopularRes = await fetch(`${baseUrl}/api/scratch/projects?limit=3&q=platformer`);
        assert.equal(scratchPopularRes.status, 200);
        const scratchList = await scratchPopularRes.json();
        assert.ok(Array.isArray(scratchList.items) && scratchList.items.length > 0, 'Should return Scratch projects with popular default');
        const scratchDataRes = await fetch(`${baseUrl}/api/scratch/projects/${scratchList.items[0].id}/data`);
        assert.equal(scratchDataRes.status, 200);
        const scratchBytes = await scratchDataRes.arrayBuffer();
        assert.ok(scratchBytes.byteLength > 100);
        console.log(`[verify] 13. Scratch.mit.edu popular-first search & project loader verified (loaded #${scratchList.items[0].id}, ${scratchBytes.byteLength} bytes)`);

        // 14. Unified Reactions (Follow, Like, Dislike, Star) on Projects & Teams/Creators
        const reactDislikeRes = await (await fetch(`${baseUrl}/api/reactions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                targetType: 'space_project',
                targetId: teamProj.project.id,
                action: 'dislike',
                voterKey: 'bob'
            })
        })).json();
        assert.equal(reactDislikeRes.mine.disliked, true);
        assert.equal(reactDislikeRes.mine.liked, false, 'Disliking should clear prior Like from Bob');
        assert.equal(reactDislikeRes.counts.likes, 0);
        assert.equal(reactDislikeRes.counts.dislikes, 1);

        const reactStarRes = await (await fetch(`${baseUrl}/api/reactions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                targetType: 'space_project',
                targetId: teamProj.project.id,
                action: 'star',
                voterKey: 'bob'
            })
        })).json();
        assert.equal(reactStarRes.mine.starred, true);
        assert.equal(reactStarRes.counts.stars, 1);

        const teamFollowRes = await (await fetch(`${baseUrl}/api/reactions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                targetType: 'team',
                targetId: aliceTeam.team.id,
                action: 'follow',
                voterKey: 'charlie',
                actorName: 'Charlie'
            })
        })).json();
        assert.equal(teamFollowRes.mine.followed, true);
        assert.equal(teamFollowRes.counts.follows, 1);

        const batchReacts = await (await fetch(`${baseUrl}/api/reactions?keys=${encodeURIComponent(`space_project:${teamProj.project.id},team:${aliceTeam.team.id}`)}&voterKey=bob`)).json();
        assert.equal(batchReacts.items[`space_project:${teamProj.project.id}`.toLowerCase()].counts.stars, 1);
        assert.equal(batchReacts.items[`team:${aliceTeam.team.id}`.toLowerCase()].counts.follows, 1);
        console.log('[verify] 14. Unified Follow, Like, Dislike, Star reactions & sync verified');

        // 15. Live Smooth Cursors, P2P Live Signal Relay & Block Drag/Snap Animation WebSocket Relay
        const curAlice = await createWsClient(`${wsBase}?token=${encodeURIComponent(teamProj.token)}`);
        const curAliceInit = await curAlice.waitFor(m => m.type === 'room:init');
        const curBob = await createWsClient(`${wsBase}?token=${encodeURIComponent(bobTeamProjJoin.token)}`);
        const curBobInit = await curBob.waitFor(m => m.type === 'room:init');

        curAlice.ws.send(JSON.stringify({
            type: 'live:signal',
            targetClientId: curBobInit.clientId,
            signalType: 'offer',
            data: { sdp: 'fake-live-sdp', type: 'offer' }
        }));
        const liveSig = await curBob.waitFor(m => m.type === 'live:signal');
        assert.equal(liveSig.fromClientId, curAliceInit.clientId);
        assert.equal(liveSig.signalType, 'offer');

        curAlice.ws.send(JSON.stringify({
            type: 'cursor:update',
            cursor: {
                space: 'blockly',
                wx: 312.5,
                wy: -48.5,
                nx: 0.45,
                ny: 0.32,
                targetName: 'Sprite1',
                tab: 'code',
                down: true,
                visible: true
            }
        }));
        const remoteCursorEvt = await curBob.waitFor(m => m.type === 'cursor:updated');
        assert.equal(remoteCursorEvt.displayName, 'Alice');
        assert.equal(remoteCursorEvt.cursor.space, 'blockly');
        assert.equal(remoteCursorEvt.cursor.wx, 312.5);
        assert.equal(remoteCursorEvt.cursor.wy, -48.5);
        assert.equal(remoteCursorEvt.cursor.down, true);

        curBob.ws.send(JSON.stringify({
            type: 'block:drag',
            drag: {
                phase: 'start',
                blockId: 'blk_anim_1',
                origBlockId: 'blk_anim_1',
                targetName: 'Sprite1',
                wx: 120,
                wy: 40,
                color: '#4C97FF',
                label: 'move 10 steps',
                svgMarkup: '<g class="blocklyDraggable"><path class="blocklyPath" d="M 0,0 H 120 V 40 H 0 Z" fill="#4C97FF"/></g>',
                vbX: -4,
                vbY: -4,
                vbW: 128,
                vbH: 48,
                isNew: true
            }
        }));
        const dragStartEvt = await curAlice.waitFor(m => m.type === 'block:drag' && m.drag?.phase === 'start');
        assert.equal(dragStartEvt.displayName, 'Bob');
        assert.equal(dragStartEvt.drag.blockId, 'blk_anim_1');
        assert.equal(dragStartEvt.drag.isNew, true);
        assert.ok(dragStartEvt.drag.svgMarkup.includes('blocklyPath'));
        assert.equal(dragStartEvt.drag.vbW, 128);

        curBob.ws.send(JSON.stringify({
            type: 'block:drag',
            drag: {
                phase: 'end',
                blockId: 'blk_anim_1',
                origBlockId: 'blk_anim_1',
                targetName: 'Sprite1',
                dropWx: 210,
                dropWy: 95,
                finalWx: 216,
                finalWy: 112,
                snapped: true,
                deleted: false
            }
        }));
        const dragEndEvt = await curAlice.waitFor(m => m.type === 'block:drag' && m.drag?.phase === 'end');
        assert.equal(dragEndEvt.drag.snapped, true);
        assert.equal(dragEndEvt.drag.dropWx, 210);
        assert.equal(dragEndEvt.drag.finalWy, 112);

        curAlice.ws.close();
        curBob.ws.close();
        console.log('[verify] 15. Live multiplayer cursor & block drag/snap animation relay verified');

        // 16. Custom SPA page URLs (/multiscratch/editor, /projects, /projects/:id) & Dark Mode Xcratch proxy
        for (const subRoute of ['/multiscratch/editor', '/multiscratch/projects', `/multiscratch/projects/${teamProj.project.id}`]) {
            const pageRes = await fetch(`${baseUrl}${subRoute}`);
            assert.equal(pageRes.status, 200, `${subRoute} should serve MultiScratch app HTML`);
            const pageHtml = await pageRes.text();
            assert.ok(pageHtml.includes('id="portal-view"') && pageHtml.includes('/app.js'));
        }
        const darkXcratch = await (await fetch(`${baseUrl}/xcratch/index.html`)).text();
        assert.ok(darkXcratch.includes('html.ms-theme-dark') && darkXcratch.includes('.blocklyMainBackground'));
        console.log('[verify] 16. Custom page URLs (/multiscratch/editor, /projects/:id) & editor Dark Mode verified');

        // 17. Security Lockdown, Deleted Voice Chat & Scratch Safety Filter Suite
        const voiceJsRes = await fetch(`${baseUrl}/voice.js`);
        assert.ok(voiceJsRes.status === 404 || !(await voiceJsRes.text()).includes('MultiScratchVoice'), 'voice.js must be completely deleted');
        const safetyJsRes = await fetch(`${baseUrl}/safety-filter.js`);
        assert.equal(safetyJsRes.status, 200);
        assert.equal(safetyJsRes.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(safetyJsRes.headers.get('x-frame-options'), 'SAMEORIGIN');
        assert.ok((safetyJsRes.headers.get('permissions-policy') || '').includes('microphone=()'));

        // Short password rejected (< 6 chars)
        const shortPwRes = await fetch(`${baseUrl}/api/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'ShortPW', password: 'abc', ownerName: 'Tester' })
        });
        assert.equal(shortPwRes.status, 400);
        assert.equal((await shortPwRes.json()).code, 'INVALID_PASSWORD');

        // Scratch Safety Filter blocks profanity/leetspeak/links/PII, allows normal Scratch terms
        const unsafeProj = await fetch(`${baseUrl}/api/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'sh1t game', password: 'longpassword1', ownerName: 'Tester' })
        });
        assert.equal(unsafeProj.status, 400);
        assert.equal((await unsafeProj.json()).code, 'INAPPROPRIATE_CONTENT');

        const safeWordsProjRes = await fetch(`${baseUrl}/api/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Scratch Grass Class Title',
                password: 'password123',
                ownerName: 'PassButton',
                ownerPin: '987654'
            })
        });
        assert.equal(safeWordsProjRes.status, 201, 'Normal Scratch words must not trigger false positives');
        const safeProj = await safeWordsProjRes.json();

        // svg+xml avatar rejected/sanitized & owner impersonation blocked
        const imposterPwRes = await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'Scratch Grass Class Title',
                password: 'password123',
                displayName: 'PassButton'
            })
        });
        assert.equal(imposterPwRes.status, 403);
        assert.equal((await imposterPwRes.json()).code, 'OWNER_PIN_REQUIRED');

        const svgAvatarJoin = await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'Scratch Grass Class Title',
                password: 'password123',
                displayName: 'FriendSafe',
                avatar: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='
            })
        });
        assert.equal(svgAvatarJoin.status, 200);
        const friendData = await svgAvatarJoin.json();
        assert.ok(String(friendData.member.avatar || '').startsWith('preset:'), 'svg+xml data URI avatar must be rejected');

        // Team owner impersonation blocked
        const teamImposterRes = await fetch(`${baseUrl}/api/teams/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                teamName: 'Nebula Royale',
                password: 'team-pass',
                displayName: 'Alice'
            })
        });
        assert.equal(teamImposterRes.status, 403);
        assert.equal((await teamImposterRes.json()).code, 'TEAM_OWNER_PIN_REQUIRED');

        // Invite owner-name impersonation blocked & comment safety filter enforced
        const secInv = await (await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/invites`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${safeProj.token}` },
            body: JSON.stringify({ role: 'editor' })
        })).json();
        const imposterInvRes = await fetch(`${baseUrl}/api/invites/${secInv.invite.code}/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: 'PassButton' })
        });
        assert.equal(imposterInvRes.status, 403);
        assert.equal((await imposterInvRes.json()).code, 'OWNER_NAME_RESERVED');

        // Unsafe comment rejected on published project
        const unsafeComment = await fetch(`${baseUrl}/api/space/projects/${teamProj.project.id}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ authorName: 'Bob', text: 'Email me test@example.com bitch' })
        });
        assert.equal(unsafeComment.status, 400);
        assert.equal((await unsafeComment.json()).code, 'INAPPROPRIATE_CONTENT');

        // Password change invalidates friend token & closes friend WS while issuing working refreshed owner token
        const friendWs = await createWsClient(`${wsBase}?token=${encodeURIComponent(friendData.token)}`);
        await friendWs.waitFor(m => m.type === 'room:init');
        const pwChangeRes = await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/settings`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${safeProj.token}` },
            body: JSON.stringify({ password: 'new-strong-password' })
        });
        assert.equal(pwChangeRes.status, 200);
        const pwChangeBody = await pwChangeRes.json();
        assert.ok(pwChangeBody.token, 'Password change must issue refreshed owner token');
        const revokedEvt = await friendWs.waitFor(m => m.type === 'session:revoked');
        assert.ok(revokedEvt.reason);

        const staleMeta = await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/meta`, {
            headers: { 'Authorization': `Bearer ${friendData.token}` }
        });
        assert.equal(staleMeta.status, 401, 'Old token must be rejected after passwordVersion bump');

        const freshOwnerMeta = await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/meta`, {
            headers: { 'Authorization': `Bearer ${pwChangeBody.token}` }
        });
        assert.equal(freshOwnerMeta.status, 200);

        // Short owner PIN (< 6 chars) rejected
        const shortPinRes = await fetch(`${baseUrl}/api/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Short Pin Test',
                password: 'strongpassword1',
                ownerName: 'PinTester',
                ownerPin: '1234'
            })
        });
        assert.equal(shortPinRes.status, 400);
        assert.equal((await shortPinRes.json()).code, 'INVALID_PIN');

        // Owner PIN alone (without valid project password) must be rejected
        const pinOnlyRes = await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'Scratch Grass Class Title',
                password: 'wrong-password',
                displayName: 'PassButton',
                ownerPin: '987654'
            })
        });
        assert.equal(pinOnlyRes.status, 401);

        // Asset MD5 hash verification & media extension allowlist
        const badExtAsset = await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/assets/${'a'.repeat(32)}.js`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream', 'Authorization': `Bearer ${pwChangeBody.token}` },
            body: Buffer.from('alert(1)')
        });
        assert.equal(badExtAsset.status, 400);
        assert.equal((await badExtAsset.json()).code, 'INVALID_ASSET_TYPE');

        const badHashAsset = await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/assets/${'a'.repeat(32)}.png`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream', 'Authorization': `Bearer ${pwChangeBody.token}` },
            body: Buffer.from('not-matching-md5')
        });
        assert.equal(badHashAsset.status, 400);
        assert.equal((await badHashAsset.json()).code, 'ASSET_HASH_MISMATCH');

        // Extension URL policy: rejected when allowNonScratch=false, unallowlisted host rejected when true
        const ownerWsSec = await createWsClient(`${wsBase}?token=${encodeURIComponent(pwChangeBody.token)}`);
        await ownerWsSec.waitFor(m => m.type === 'room:init');
        ownerWsSec.ws.send(JSON.stringify({
            type: 'project:patch',
            patch: { extensionURLs: [['tw_pen', 'https://extensions.turbowarp.org/pen.js']] }
        }));
        const nsDisabledErr = await ownerWsSec.waitFor(m => m.type === 'error');
        assert.equal(nsDisabledErr.code, 'NON_SCRATCH_DISABLED');

        const enableNsRes = await fetch(`${baseUrl}/api/projects/${safeProj.project.id}/non-scratch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${pwChangeBody.token}` },
            body: JSON.stringify({ enabled: true })
        });
        assert.equal(enableNsRes.status, 200);

        ownerWsSec.ws.send(JSON.stringify({
            type: 'project:patch',
            patch: { extensionURLs: [['evil', 'https://evil.example.com/steal.js']] }
        }));
        const evilExtErr = await ownerWsSec.waitFor(m => m.type === 'error');
        assert.equal(evilExtErr.code, 'DISALLOWED_EXTENSION_URL');
        ownerWsSec.ws.close();

        // Brute-force login rate limiter triggers 429 after 8 failures (1 from pinOnlyRes + 7 here, even with spoofed X-Forwarded-For)
        for (let attempt = 0; attempt < 7; attempt++) {
            const failTry = await fetch(`${baseUrl}/api/projects/join`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `203.0.113.${attempt + 10}` },
                body: JSON.stringify({
                    projectName: 'Scratch Grass Class Title',
                    password: `wrong-${attempt}`,
                    displayName: 'BruteTester'
                })
            });
            assert.equal(failTry.status, 401);
        }
        const limitedTry = await fetch(`${baseUrl}/api/projects/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName: 'Scratch Grass Class Title',
                password: 'new-strong-password',
                displayName: 'BruteTester'
            })
        });
        assert.equal(limitedTry.status, 429);
        assert.equal((await limitedTry.json()).code, 'RATE_LIMITED');
        console.log('[verify] 17. Security lockdown, rate limiting, owner impersonation block & Scratch Safety Filter verified');

        console.log('[verify] ALL INTEGRATION TESTS PASSED!');
    } finally {
        await new Promise(resolve => server.close(resolve));
        fs.rmSync(tmpBase, { recursive: true, force: true });
    }
}

run().catch(err => {
    console.error('[verify] FAILED:', err);
    process.exit(1);
});
