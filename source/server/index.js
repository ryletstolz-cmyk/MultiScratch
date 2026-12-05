import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { createStore, StoreError } from './store.js';
import { createCommunityStore } from './communityStore.js';
import { createScratchProxy } from './scratchProxy.js';
import { createXcratchProxyRouter } from './xcratchProxy.js';
import { createRealtimeServer } from './realtime.js';
import { createExtensionsCatalog } from './extensionsCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

export function createAppServer({
    dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data'),
    cacheDir = process.env.XCRATCH_CACHE_DIR || path.join(process.cwd(), '.xcratch-cache')
} = {}) {
    const app = express();
    const server = http.createServer(app);
    const store = createStore(dataDir);
    const communityStore = createCommunityStore(dataDir, store.getSessionSecret());
    const scratchProxy = createScratchProxy();
    const realtime = createRealtimeServer(server, store);
    const extensionsCatalog = createExtensionsCatalog(cacheDir);

    app.disable('x-powered-by');
    app.use('/api', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-MultiScratch-Token, X-MultiScratch-Team-Token, X-MultiScratch-Team-Tokens');
        res.setHeader('Access-Control-Expose-Headers', 'X-Project-Revision');
        if (req.method === 'OPTIONS') {
            return res.status(204).end();
        }
        return next();
    });

    app.use((req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Permissions-Policy', 'microphone=(), camera=()');
        return next();
    });

    app.use('/api/projects/:id/sb3', express.raw({ type: 'application/octet-stream', limit: '25mb' }));
    app.use('/api/projects/:id/assets/:md5ext', express.raw({ type: 'application/octet-stream', limit: '25mb' }));
    app.use(express.json({ limit: '20mb' }));

    const rateBuckets = new Map();

    function getClientIp(req) {
        if (process.env.TRUST_CF_CONNECTING_IP === 'true') {
            const cfIp = req.headers['cf-connecting-ip'];
            if (typeof cfIp === 'string' && cfIp.trim()) {
                return cfIp.split(',')[0].trim();
            }
        }
        return (req.socket && req.socket.remoteAddress) || req.ip || 'local';
    }

    function pruneWindow(timestamps, windowMs, now) {
        const cutoff = now - windowMs;
        let idx = 0;
        while (idx < timestamps.length && timestamps[idx] < cutoff) idx++;
        if (idx > 0) timestamps.splice(0, idx);
    }

    function checkRateLimit(bucketKey, maxHits, windowMs) {
        const now = Date.now();
        let entry = rateBuckets.get(bucketKey);
        if (!entry) {
            entry = [];
            rateBuckets.set(bucketKey, entry);
        }
        pruneWindow(entry, windowMs, now);
        if (entry.length >= maxHits) {
            return false;
        }
        return true;
    }

    function recordRateHit(bucketKey, windowMs) {
        const now = Date.now();
        let entry = rateBuckets.get(bucketKey);
        if (!entry) {
            entry = [];
            rateBuckets.set(bucketKey, entry);
        }
        pruneWindow(entry, windowMs, now);
        entry.push(now);
        if (rateBuckets.size > 5000) {
            const firstKey = rateBuckets.keys().next().value;
            if (firstKey !== undefined) rateBuckets.delete(firstKey);
        }
    }

    function clearRateBucket(bucketKey) {
        rateBuckets.delete(bucketKey);
    }

    function extractToken(req) {
        const customHeader = req.headers['x-multiscratch-token'];
        if (typeof customHeader === 'string' && customHeader.trim()) {
            return customHeader.trim();
        }
        const authHeader = req.headers.authorization || '';
        if (authHeader.startsWith('Bearer ')) {
            return authHeader.slice(7).trim();
        }
        if (typeof req.query.token === 'string' && req.query.token) {
            return req.query.token;
        }
        return null;
    }

    function requireProjectAuth(req, res, next) {
        const token = extractToken(req);
        const auth = store.verifyToken(token);
        if (!auth) {
            return res.status(401).json({ error: 'Authentication required or session expired.' });
        }
        if (req.params.id && req.params.id !== auth.projectId) {
            return res.status(403).json({ error: 'Token does not match this project.' });
        }
        req.auth = auth;
        return next();
    }

    function requireRole(...allowedRoles) {
        return (req, res, next) => {
            if (!req.auth || !allowedRoles.includes(req.auth.member.role)) {
                return res.status(403).json({
                    error: `Permission denied. Required role: ${allowedRoles.join(' or ')}.`
                });
            }
            return next();
        };
    }

    function handleRouteError(res, err) {
        if (err instanceof StoreError) {
            return res.status(err.status).json({ error: err.message, code: err.code });
        }
        if (err && typeof err.status === 'number' && err.status >= 400 && err.status < 600) {
            return res.status(err.status).json({ error: err.message || 'Upstream request failed.' });
        }
        console.error('[MultiScratch API Error]', err);
        return res.status(500).json({ error: 'Internal server error.' });
    }

    function extractTeamToken(req) {
        const custom = req.headers['x-multiscratch-team-token'];
        if (typeof custom === 'string' && custom.trim()) {
            return custom.trim();
        }
        if (typeof req.query.teamToken === 'string' && req.query.teamToken.trim()) {
            return req.query.teamToken.trim();
        }
        return null;
    }

    function extractVerifiedTeamAuths(req) {
        const tokens = [];
        const single = extractTeamToken(req);
        if (single) tokens.push(single);
        const multi = req.headers['x-multiscratch-team-tokens'];
        if (typeof multi === 'string' && multi.trim()) {
            for (const t of multi.split(',')) {
                const clean = t.trim();
                if (clean && !tokens.includes(clean)) tokens.push(clean);
            }
        }
        if (typeof req.query.teamTokens === 'string' && req.query.teamTokens.trim()) {
            for (const t of req.query.teamTokens.split(',')) {
                const clean = t.trim();
                if (clean && !tokens.includes(clean)) tokens.push(clean);
            }
        }
        const verified = [];
        for (const t of tokens.slice(0, 20)) {
            const auth = communityStore.verifyTeamToken(t);
            if (auth) verified.push(auth);
        }
        return verified;
    }

    function resolveActiveTeamFromRequest(req, requestedTeamId = null) {
        const auths = extractVerifiedTeamAuths(req);
        if (auths.length === 0) return null;
        if (requestedTeamId) {
            return auths.find(a => a.teamId === requestedTeamId) || null;
        }
        return auths[0];
    }

    function notifyTeamProjectCreated(teamAuth, result, extraVerb = 'created project') {
        if (!teamAuth || !result || !result.project) return;
        const proj = result.project;
        communityStore.pushNotification({
            teamIds: [teamAuth.teamId],
            excludeMemberKey: teamAuth.memberKey,
            type: 'team_project_invite',
            title: `${proj.ownerName} ${extraVerb} "${proj.name}"`,
            message: `Your team "${teamAuth.team.name}" was automatically invited! Click Open Project to jump straight in.`,
            actorName: proj.ownerName,
            actorAvatar: result.member && result.member.avatar ? result.member.avatar : teamAuth.member.avatar,
            teamId: teamAuth.teamId,
            teamName: teamAuth.team.name,
            teamIcon: teamAuth.team.icon,
            projectId: proj.id,
            projectName: proj.name,
            inviteCode: proj.teamInviteCode || null
        });
    }

    app.get('/api/health', (req, res) => {
        res.json({
            ok: true,
            service: 'multiscratch',
            time: Date.now(),
            sourceUrl: (process.env.SOURCE_URL || '').trim()
        });
    });

    app.post('/api/projects', async (req, res) => {
        try {
            const createBucket = `create:${getClientIp(req)}`;
            if (!checkRateLimit(createBucket, 30, 60 * 1000)) {
                return res.status(429).json({
                    error: 'Too many requests. Please wait a moment and try again.',
                    code: 'RATE_LIMITED'
                });
            }
            recordRateHit(createBucket, 60 * 1000);
            const {
                name,
                password,
                ownerName,
                ownerPin,
                ownerAvatar,
                defaultRole,
                allowNonScratch,
                allowChat,
                initialSb3Base64,
                teamId,
                autoInviteTeam,
                remixedFrom
            } = req.body || {};
            let initialSb3Buffer = null;
            if (initialSb3Base64 && typeof initialSb3Base64 === 'string') {
                initialSb3Buffer = Buffer.from(initialSb3Base64, 'base64');
            }
            const shouldInviteTeam = autoInviteTeam !== false;
            const teamAuth = shouldInviteTeam ? resolveActiveTeamFromRequest(req, teamId || null) : null;
            const teamObj = teamAuth ? communityStore.getTeamDetails(teamAuth.teamId, teamAuth.memberKey) : null;

            const result = await store.createProject({
                name,
                password,
                ownerName,
                ownerPin,
                ownerAvatar: ownerAvatar || (teamAuth ? teamAuth.member.avatar : null),
                defaultRole,
                allowNonScratch: Boolean(allowNonScratch),
                allowChat: Boolean(allowChat),
                initialSb3Buffer,
                team: teamObj,
                remixedFrom: remixedFrom || null
            });

            if (teamAuth) {
                notifyTeamProjectCreated(teamAuth, result, remixedFrom ? 'remixed project' : 'created project');
            }

            return res.status(201).json(result);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/projects/join', (req, res) => {
        const { projectName, password, displayName, avatar, ownerPin, ownerToken } = req.body || {};
        const targetKey = String(projectName || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const authBucket = `auth:proj:${getClientIp(req)}:${targetKey}`;
        const projGlobalBucket = `auth:proj-global:${targetKey}`;
        if (!checkRateLimit(authBucket, 8, 15 * 60 * 1000) || !checkRateLimit(projGlobalBucket, 20, 15 * 60 * 1000)) {
            return res.status(429).json({
                error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
                code: 'RATE_LIMITED'
            });
        }
        try {
            const result = store.joinWithPassword({
                projectName,
                password,
                displayName,
                avatar,
                ownerPin,
                ownerToken
            });
            clearRateBucket(authBucket);
            return res.json(result);
        } catch (err) {
            if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
                recordRateHit(authBucket, 15 * 60 * 1000);
                if (targetKey) recordRateHit(projGlobalBucket, 15 * 60 * 1000);
            }
            return handleRouteError(res, err);
        }
    });

    app.get('/api/invites/:code', (req, res) => {
        try {
            const preview = store.getInvitePreview(req.params.code);
            return res.json(preview);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/invites/:code/join', (req, res) => {
        const invKey = String(req.params.code || '').trim().toUpperCase();
        const authBucket = `auth:inv:${getClientIp(req)}:${invKey}`;
        if (!checkRateLimit(authBucket, 8, 15 * 60 * 1000)) {
            return res.status(429).json({
                error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
                code: 'RATE_LIMITED'
            });
        }
        try {
            const { displayName, avatar } = req.body || {};
            const result = store.joinWithInvite({
                code: req.params.code,
                displayName,
                avatar
            });
            clearRateBucket(authBucket);
            return res.json(result);
        } catch (err) {
            if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
                recordRateHit(authBucket, 15 * 60 * 1000);
            }
            return handleRouteError(res, err);
        }
    });

    app.get('/api/projects/:id/meta', requireProjectAuth, (req, res) => {
        try {
            const { project, member } = req.auth;
            const roomState = realtime.getRoomState(project.id);
            return res.json({
                project: store.sanitizeProjectForClient(project, member.role),
                member,
                groupTest: roomState.groupTest,
                onlineClients: roomState.onlineClients
            });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.options(['/api/projects/:id/sb3', '/api/space/projects/:id/sb3'], (_req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        return res.status(204).end();
    });

    app.get('/api/projects/:id/target-ids', requireProjectAuth, (req, res) => {
        try {
            const projectJson = store.readProjectJson(req.params.id);
            const targets = (projectJson.targets || [])
                .filter(t => t && !t.isStage)
                .map(t => ({ name: t.name, multiScratchId: t.multiScratchId || null }));
            return res.json({ targets });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/projects/:id/sb3', requireProjectAuth, async (req, res) => {
        try {
            const buffer = await store.buildSb3Buffer(req.params.id);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Expose-Headers', 'X-Project-Revision');
            res.setHeader('Content-Type', 'application/x.scratch.sb3');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Project-Revision', String(req.auth.project.revision));
            return res.send(buffer);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/projects/:id/sb3', requireProjectAuth, requireRole('owner', 'editor'), async (req, res) => {
        try {
            if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
                return res.status(400).json({ error: 'Expected raw .sb3 binary payload.' });
            }
            const { revision } = await store.importSb3Buffer(req.params.id, req.body);
            realtime.broadcastProjectReload(
                req.params.id,
                revision,
                req.auth.member.displayName,
                'Imported a new .sb3 project'
            );
            return res.json({ ok: true, revision });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/projects/:id/assets/:md5ext', requireProjectAuth, requireRole('owner', 'editor'), (req, res) => {
        try {
            if (!Buffer.isBuffer(req.body)) {
                return res.status(400).json({ error: 'Expected raw binary asset body.' });
            }
            const savedName = store.saveAsset(req.params.md5ext, req.body);
            return res.status(201).json({ ok: true, md5ext: savedName });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/projects/:id/assets/:md5ext', requireProjectAuth, (req, res) => {
        try {
            const data = store.getAsset(req.params.md5ext);
            if (!data) {
                return res.status(404).json({ error: 'Asset not found.' });
            }
            res.setHeader('Content-Type', 'application/octet-stream');
            return res.send(data);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.patch('/api/projects/:id/members/:memberKey/role', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const targetKey = decodeURIComponent(req.params.memberKey);
            const { role } = req.body || {};
            const updated = store.setMemberRole(req.params.id, targetKey, role);
            realtime.broadcastRoleChange(req.params.id, updated.memberKey, updated.role);
            return res.json({ member: updated });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.delete('/api/projects/:id/members/:memberKey', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const targetKey = decodeURIComponent(req.params.memberKey);
            const removed = store.kickMember(req.params.id, targetKey);
            realtime.kickMemberFromRoom(req.params.id, removed.memberKey);
            return res.json({ ok: true, member: removed });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/projects/:id/invites', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const { role, maxUses, expiresInHours } = req.body || {};
            const invite = store.createInvite(req.params.id, {
                role,
                maxUses,
                expiresInHours,
                createdBy: req.auth.member.displayName
            });
            return res.status(201).json({ invite });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.delete('/api/projects/:id/invites/:code', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const invite = store.revokeInvite(req.params.id, req.params.code);
            return res.json({ ok: true, invite });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/extensions/catalog', requireProjectAuth, async (req, res) => {
        try {
            const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
            const catalog = await extensionsCatalog.getCatalog({ forceRefresh });
            return res.json(catalog);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/projects/:id/non-scratch', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const enabled = Boolean(req.body && req.body.enabled);
            const updated = store.setAllowNonScratch(req.params.id, enabled, req.auth.member.role);
            realtime.broadcastProjectSettings(
                req.params.id,
                updated,
                req.auth.member.displayName,
                enabled ? 'Enabled non-Scratch features' : 'Switched to standard Scratch features'
            );
            return res.json({ project: updated });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.patch('/api/projects/:id/settings', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const { password, defaultRole, allowNonScratch, allowChat } = req.body || {};
            const updated = store.updateProjectSettings(req.params.id, { password, defaultRole, allowNonScratch, allowChat });
            const passwordChanged = Boolean(password && String(password).length > 0);
            if (allowNonScratch !== undefined || allowChat !== undefined || defaultRole !== undefined) {
                const notes = [];
                if (allowNonScratch !== undefined) {
                    notes.push(updated.allowNonScratch ? 'Enabled non-Scratch features' : 'Switched to standard Scratch features');
                }
                if (allowChat !== undefined) {
                    notes.push(updated.allowChat ? 'Enabled project text chat' : 'Disabled project text chat');
                }
                realtime.broadcastProjectSettings(
                    req.params.id,
                    updated,
                    req.auth.member.displayName,
                    notes.join(' & ') || 'Updated project settings'
                );
            }
            if (passwordChanged) {
                realtime.revokeNonOwnerSessions(req.params.id);
                return res.json({
                    project: updated,
                    token: store.issueOwnerToken(req.params.id)
                });
            }
            return res.json({ project: updated });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.delete('/api/projects/:id', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            realtime.broadcastProjectDeleted(req.params.id);
            store.deleteProject(req.params.id);
            return res.json({ ok: true });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    // --- PUBLISHING & PROJECT SPACE (OWNER-ONLY TO PUBLISH/UNPUBLISH) ---
    app.post('/api/projects/:id/publish', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const { title, description, instructions, category, tags, thumbnail } = req.body || {};
            const out = store.publishProject(req.params.id, {
                title,
                description,
                instructions,
                category,
                tags,
                thumbnail
            });
            realtime.broadcastPublishState(
                req.params.id,
                out.project.published,
                req.auth.member.displayName,
                `Published "${out.spaceProject.title}" to Project Space`
            );
            if (out.project.teamId) {
                communityStore.pushNotification({
                    teamIds: [out.project.teamId],
                    excludeMemberKey: req.auth.memberKey,
                    type: 'project_published',
                    title: `${req.auth.member.displayName} published "${out.spaceProject.title}"`,
                    message: 'Your team project is now live in Project Space!',
                    actorName: req.auth.member.displayName,
                    actorAvatar: req.auth.member.avatar,
                    teamId: out.project.teamId,
                    teamName: out.project.teamName,
                    teamIcon: out.project.teamIcon,
                    projectId: out.project.id,
                    projectName: out.project.name
                });
            }
            return res.json(out);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.delete('/api/projects/:id/publish', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const updated = store.unpublishProject(req.params.id);
            realtime.broadcastPublishState(
                req.params.id,
                updated.published,
                req.auth.member.displayName,
                'Unpublished project from Project Space'
            );
            return res.json({ project: updated });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/space/projects', (req, res) => {
        try {
            const list = store.listPublishedProjects({
                query: req.query.q || '',
                category: req.query.category || 'All',
                sort: req.query.sort || 'popular',
                teamId: req.query.teamId || null,
                limit: req.query.limit || 30,
                offset: req.query.offset || 0
            });
            const jamsSummary = communityStore.listJams({});
            const teamsSummary = communityStore.listTeams({});
            return res.json({
                ...list,
                stats: {
                    ...list.stats,
                    activeJams: jamsSummary.activeCount,
                    totalJams: jamsSummary.total,
                    totalTeams: teamsSummary.total
                }
            });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/space/projects/:id', (req, res) => {
        try {
            return res.json({ project: store.getPublishedProject(req.params.id) });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/space/projects/:id/sb3', async (req, res) => {
        try {
            store.getPublishedProject(req.params.id);
            const buffer = await store.buildSb3Buffer(req.params.id);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Content-Type', 'application/x.scratch.sb3');
            res.setHeader('Cache-Control', 'no-store');
            return res.send(buffer);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/space/projects/:id/play', (req, res) => {
        try {
            return res.json(store.recordPublishedPlay(req.params.id));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/space/projects/:id/like', (req, res) => {
        try {
            const { voterKey } = req.body || {};
            const out = communityStore.toggleReaction({
                targetType: 'space_project',
                targetId: req.params.id,
                action: 'like',
                voterKey: voterKey || 'guest'
            });
            store.syncPublishedReactionCounts(req.params.id, out.counts);
            return res.json({
                liked: out.mine.liked,
                likes: out.counts.likes,
                dislikes: out.counts.dislikes,
                stars: out.counts.stars,
                mine: out.mine,
                counts: out.counts
            });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    // --- UNIFIED REACTIONS (FOLLOW, LIKE, DISLIKE, STAR) ---
    app.get('/api/reactions', (req, res) => {
        try {
            const rawKeys = String(req.query.keys || '');
            const keys = rawKeys.split(',').map(k => k.trim()).filter(Boolean);
            const voterKey = String(req.query.voterKey || '');
            return res.json(communityStore.getReactionsBatch(keys, voterKey));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/reactions', (req, res) => {
        try {
            const { targetType, targetId, action, voterKey, actorName, actorAvatar } = req.body || {};
            const out = communityStore.toggleReaction({
                targetType,
                targetId,
                action,
                voterKey: voterKey || 'guest'
            });
            if (targetType === 'space_project') {
                store.syncPublishedReactionCounts(targetId, out.counts);
            }
            if (targetType === 'team' && action === 'follow' && out.active) {
                try {
                    const team = communityStore.getTeamDetails(targetId);
                    const cleanActor = String(actorName || voterKey || 'Someone').trim().slice(0, 32);
                    communityStore.pushNotification({
                        teamIds: [team.id],
                        excludeMemberKey: cleanActor,
                        type: 'team_followed',
                        title: `${cleanActor} followed Team "${team.name}"`,
                        message: `${out.counts.follows} follower${out.counts.follows === 1 ? '' : 's'} total.`,
                        actorName: cleanActor,
                        actorAvatar: actorAvatar || null,
                        teamId: team.id,
                        teamName: team.name,
                        teamIcon: team.icon
                    });
                } catch {
                    // ignore if team lookup fails
                }
            }
            return res.json(out);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/space/projects/:id/comments', (req, res) => {
        try {
            const commentBucket = `comment:${getClientIp(req)}`;
            if (!checkRateLimit(commentBucket, 20, 60 * 1000)) {
                return res.status(429).json({
                    error: 'Too many comments submitted too quickly. Please wait a minute.',
                    code: 'RATE_LIMITED'
                });
            }
            recordRateHit(commentBucket, 60 * 1000);
            const { authorName, authorAvatar, text } = req.body || {};
            const teamAuth = resolveActiveTeamFromRequest(req, null);
            const out = store.addPublishedComment(req.params.id, {
                authorName,
                authorAvatar: authorAvatar || (teamAuth ? teamAuth.member.avatar : null),
                teamName: teamAuth ? teamAuth.team.name : null,
                teamIcon: teamAuth ? teamAuth.team.icon : null,
                text
            });
            const proj = store.getProject(req.params.id);
            if (proj && proj.teamId) {
                communityStore.pushNotification({
                    teamIds: [proj.teamId],
                    excludeMemberKey: String(authorName || '').trim().toLowerCase().replace(/\s+/g, ' '),
                    type: 'project_comment',
                    title: `${out.comment.authorName} commented on "${proj.name}"`,
                    message: out.comment.text,
                    actorName: out.comment.authorName,
                    actorAvatar: out.comment.authorAvatar,
                    teamId: proj.teamId,
                    teamName: proj.teamName,
                    teamIcon: proj.teamIcon,
                    projectId: proj.id,
                    projectName: proj.name
                });
            }
            return res.status(201).json(out);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/space/projects/:id/remix', async (req, res) => {
        try {
            const createBucket = `create:${getClientIp(req)}`;
            if (!checkRateLimit(createBucket, 30, 60 * 1000)) {
                return res.status(429).json({
                    error: 'Too many requests. Please wait a moment and try again.',
                    code: 'RATE_LIMITED'
                });
            }
            recordRateHit(createBucket, 60 * 1000);
            const sourceMeta = store.getPublishedProject(req.params.id);
            const sb3Buffer = await store.buildSb3Buffer(req.params.id);
            const {
                name,
                password,
                ownerName,
                ownerPin,
                ownerAvatar,
                defaultRole,
                teamId,
                autoInviteTeam
            } = req.body || {};

            const shouldInviteTeam = autoInviteTeam !== false;
            const teamAuth = shouldInviteTeam ? resolveActiveTeamFromRequest(req, teamId || null) : null;
            const teamObj = teamAuth ? communityStore.getTeamDetails(teamAuth.teamId, teamAuth.memberKey) : null;

            const result = await store.createProject({
                name: name || `${sourceMeta.title} Remix`,
                password,
                ownerName,
                ownerPin,
                ownerAvatar: ownerAvatar || (teamAuth ? teamAuth.member.avatar : null),
                defaultRole: defaultRole || 'editor',
                allowNonScratch: Boolean(sourceMeta.allowNonScratch),
                initialSb3Buffer: sb3Buffer,
                team: teamObj,
                remixedFrom: {
                    kind: 'space',
                    id: sourceMeta.id,
                    title: sourceMeta.title,
                    author: sourceMeta.ownerName
                }
            });
            store.incrementPublishedRemixes(req.params.id);
            if (teamAuth) {
                notifyTeamProjectCreated(teamAuth, result, `remixed "${sourceMeta.title}" into`);
            }
            return res.status(201).json(result);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    // --- TEAMS (REPLACES ACCOUNTS) & NOTIFICATIONS ---
    app.get('/api/teams', (req, res) => {
        try {
            return res.json(communityStore.listTeams({ query: req.query.q || '' }));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/teams', (req, res) => {
        try {
            const teamCreateBucket = `teamcreate:${getClientIp(req)}`;
            if (!checkRateLimit(teamCreateBucket, 30, 60 * 1000)) {
                return res.status(429).json({
                    error: 'Too many requests. Please wait a moment and try again.',
                    code: 'RATE_LIMITED'
                });
            }
            recordRateHit(teamCreateBucket, 60 * 1000);
            const { name, description, icon, password, ownerName, ownerPin, ownerAvatar } = req.body || {};
            const out = communityStore.createTeam({
                name,
                description,
                icon,
                password,
                ownerName,
                ownerPin,
                ownerAvatar
            });
            return res.status(201).json(out);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/teams/join', (req, res) => {
        const { teamName, password, inviteCode, displayName, avatar, ownerPin, ownerToken } = req.body || {};
        const targetKey = inviteCode
            ? `inv:${String(inviteCode).trim().toUpperCase()}`
            : `name:${String(teamName || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
        const authBucket = `auth:team:${getClientIp(req)}:${targetKey}`;
        if (!checkRateLimit(authBucket, 8, 15 * 60 * 1000)) {
            return res.status(429).json({
                error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
                code: 'RATE_LIMITED'
            });
        }
        try {
            const out = communityStore.joinTeam({
                teamName,
                password,
                inviteCode,
                displayName,
                avatar,
                ownerPin,
                ownerToken
            });
            clearRateBucket(authBucket);
            return res.json(out);
        } catch (err) {
            if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
                recordRateHit(authBucket, 15 * 60 * 1000);
            }
            return handleRouteError(res, err);
        }
    });

    app.get('/api/teams/:teamId', (req, res) => {
        try {
            const teamAuth = resolveActiveTeamFromRequest(req, req.params.teamId);
            const team = communityStore.getTeamDetails(req.params.teamId, teamAuth ? teamAuth.memberKey : null);
            const projects = store.listProjectsForTeam(req.params.teamId);
            return res.json({
                team,
                projects,
                viewerMember: teamAuth ? teamAuth.member : null
            });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.patch('/api/teams/:teamId', (req, res) => {
        try {
            const teamAuth = resolveActiveTeamFromRequest(req, req.params.teamId);
            if (!teamAuth) {
                return res.status(401).json({ error: 'Team authentication required.' });
            }
            if (teamAuth.member.role !== 'owner') {
                return res.status(403).json({ error: 'Only the Team Owner can change the team icon, name, or description.' });
            }
            const { name, description, icon, password } = req.body || {};
            const updatedTeam = communityStore.updateTeam(req.params.teamId, { name, description, icon, password });
            store.syncTeamMetadataOnProjects(req.params.teamId, {
                name: updatedTeam.name,
                icon: updatedTeam.icon
            });
            communityStore.pushNotification({
                teamIds: [updatedTeam.id],
                excludeMemberKey: teamAuth.memberKey,
                type: 'team_updated',
                title: `Team "${updatedTeam.name}" updated by ${teamAuth.member.displayName}`,
                message: updatedTeam.description || 'Team icon, name, or description was updated.',
                actorName: teamAuth.member.displayName,
                actorAvatar: teamAuth.member.avatar,
                teamId: updatedTeam.id,
                teamName: updatedTeam.name,
                teamIcon: updatedTeam.icon
            });
            const payload = { team: updatedTeam };
            if (password && String(password).length > 0) {
                payload.teamToken = communityStore.issueTeamOwnerToken(req.params.teamId);
            }
            return res.json(payload);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.patch('/api/teams/:teamId/profile', (req, res) => {
        try {
            const teamAuth = resolveActiveTeamFromRequest(req, req.params.teamId);
            if (!teamAuth) {
                return res.status(401).json({ error: 'Team authentication required.' });
            }
            const { displayName, avatar } = req.body || {};
            const out = communityStore.updateMemberProfile(req.params.teamId, teamAuth.memberKey, { displayName, avatar });
            store.syncTeamMetadataOnProjects(req.params.teamId, {
                avatarUpdates: {
                    memberKey: teamAuth.memberKey,
                    avatar: out.member.avatar,
                    displayName: out.member.displayName
                }
            });
            return res.json(out);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.delete('/api/teams/:teamId/members/:memberKey', (req, res) => {
        try {
            const teamAuth = resolveActiveTeamFromRequest(req, req.params.teamId);
            if (!teamAuth) {
                return res.status(401).json({ error: 'Team authentication required.' });
            }
            if (teamAuth.member.role !== 'owner') {
                return res.status(403).json({ error: 'Only the Team Owner can remove members.' });
            }
            const targetKey = decodeURIComponent(req.params.memberKey);
            const updatedTeam = communityStore.removeTeamMember(req.params.teamId, targetKey);
            return res.json({ team: updatedTeam });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/notifications', (req, res) => {
        try {
            const auths = extractVerifiedTeamAuths(req);
            return res.json(communityStore.getNotificationsForAuths(auths, {
                limit: parseInt(req.query.limit, 10) || 40
            }));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/notifications/read', (req, res) => {
        try {
            const auths = extractVerifiedTeamAuths(req);
            const { ids } = req.body || {};
            return res.json(communityStore.markNotificationsRead(auths, ids || 'all'));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    // --- GAME JAMS ---
    app.get('/api/jams', (req, res) => {
        try {
            return res.json(communityStore.listJams({
                query: req.query.q || '',
                status: req.query.status || 'all'
            }));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/jams', (req, res) => {
        try {
            const { title, theme, description, rules, accentColor, icon, startsAt, endsAt, hostName, hostAvatar, teamId } = req.body || {};
            const teamAuth = resolveActiveTeamFromRequest(req, teamId || null);
            const jam = communityStore.createJam({
                title,
                theme,
                description,
                rules,
                accentColor,
                icon,
                startsAt,
                endsAt,
                hostName: hostName || (teamAuth ? teamAuth.member.displayName : 'Host'),
                hostAvatar: hostAvatar || (teamAuth ? teamAuth.member.avatar : null),
                hostTeam: teamAuth ? teamAuth.team : null
            });
            if (teamAuth) {
                communityStore.pushNotification({
                    teamIds: [teamAuth.teamId],
                    excludeMemberKey: teamAuth.memberKey,
                    type: 'jam_created',
                    title: `${jam.hostName} hosted Game Jam "${jam.title}"`,
                    message: `Theme: ${jam.theme}`,
                    actorName: jam.hostName,
                    actorAvatar: jam.hostAvatar,
                    teamId: teamAuth.teamId,
                    teamName: teamAuth.team.name,
                    teamIcon: teamAuth.team.icon,
                    jamId: jam.id
                });
            }
            return res.status(201).json({ jam });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/jams/:jamId', (req, res) => {
        try {
            return res.json({ jam: communityStore.getJam(req.params.jamId) });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/jams/:jamId/submit', requireProjectAuth, requireRole('owner'), (req, res) => {
        try {
            const pub = store.getPublishedProject(req.auth.projectId);
            const { note } = req.body || {};
            const jam = communityStore.submitJamEntry(req.params.jamId, {
                projectId: pub.id,
                projectName: pub.title,
                ownerName: pub.ownerName,
                ownerAvatar: pub.ownerAvatar,
                teamName: pub.teamName,
                teamIcon: pub.teamIcon,
                thumbnail: pub.thumbnail,
                description: pub.description,
                note
            });
            return res.status(201).json({ jam });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/jams/:jamId/vote', (req, res) => {
        try {
            const { projectId, voterKey } = req.body || {};
            return res.json(communityStore.voteJamEntry(req.params.jamId, projectId, voterKey || 'guest'));
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    // --- SCRATCH.MIT.EDU PROJECT LOADER, TESTER & REMIXER ---
    app.get('/api/scratch/projects', async (req, res) => {
        try {
            const data = await scratchProxy.listProjects({
                mode: req.query.mode || 'popular',
                category: req.query.category || '*',
                query: req.query.q || '',
                offset: req.query.offset || 0,
                limit: req.query.limit || 20
            });
            return res.json(data);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/scratch/projects/:scratchId', async (req, res) => {
        try {
            const project = await scratchProxy.getProjectMeta(req.params.scratchId);
            return res.json({ project });
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.get('/api/scratch/projects/:scratchId/data', async (req, res) => {
        try {
            const { buffer, contentType } = await scratchProxy.fetchProjectData(req.params.scratchId);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Content-Type', contentType);
            res.setHeader('Cache-Control', 'no-store');
            return res.send(buffer);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.post('/api/scratch/projects/:scratchId/remix', async (req, res) => {
        try {
            const createBucket = `create:${getClientIp(req)}`;
            if (!checkRateLimit(createBucket, 30, 60 * 1000)) {
                return res.status(429).json({
                    error: 'Too many requests. Please wait a moment and try again.',
                    code: 'RATE_LIMITED'
                });
            }
            recordRateHit(createBucket, 60 * 1000);
            const {
                name,
                password,
                ownerName,
                ownerPin,
                ownerAvatar,
                defaultRole,
                allowNonScratch,
                initialSb3Base64,
                teamId,
                autoInviteTeam
            } = req.body || {};

            let sb3Buffer;
            let meta;
            if (initialSb3Base64 && typeof initialSb3Base64 === 'string') {
                sb3Buffer = Buffer.from(initialSb3Base64, 'base64');
                meta = await scratchProxy.getProjectMeta(req.params.scratchId).catch(() => ({
                    id: req.params.scratchId,
                    title: `Scratch #${req.params.scratchId}`,
                    author: 'Scratch'
                }));
            } else {
                const packed = await scratchProxy.buildSb3FromScratch(req.params.scratchId);
                sb3Buffer = packed.buffer;
                meta = packed.meta;
            }

            const shouldInviteTeam = autoInviteTeam !== false;
            const teamAuth = shouldInviteTeam ? resolveActiveTeamFromRequest(req, teamId || null) : null;
            const teamObj = teamAuth ? communityStore.getTeamDetails(teamAuth.teamId, teamAuth.memberKey) : null;

            const result = await store.createProject({
                name: name || `${meta.title} Remix`,
                password,
                ownerName,
                ownerPin,
                ownerAvatar: ownerAvatar || (teamAuth ? teamAuth.member.avatar : null),
                defaultRole: defaultRole || 'editor',
                allowNonScratch: Boolean(allowNonScratch),
                initialSb3Buffer: sb3Buffer,
                team: teamObj,
                remixedFrom: {
                    kind: 'scratch',
                    id: String(meta.id),
                    title: meta.title,
                    author: meta.author
                }
            });

            if (teamAuth) {
                notifyTeamProjectCreated(teamAuth, result, `remixed Scratch project "${meta.title}" into`);
            }
            return res.status(201).json(result);
        } catch (err) {
            return handleRouteError(res, err);
        }
    });

    app.use('/xcratch', createXcratchProxyRouter(cacheDir));
    app.use(express.static(PUBLIC_DIR));

    app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/xcratch')) {
            return next();
        }
        return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
    });

    return { app, server, store, realtime };
}

const isDirectMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectMain) {
    const port = parseInt(process.env.PORT || '3000', 10);
    const host = process.env.HOST || '0.0.0.0';
    const { server } = createAppServer();
    server.listen(port, host, () => {
        console.log(`MultiScratch server listening at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    });
}
