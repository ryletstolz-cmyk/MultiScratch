import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { StoreError } from './store.js';
import { assertSafeText } from './safetyFilter.js';

const PRESET_AVATAR_RE = /^preset:[a-z0-9_-]{1,32}$/i;
const PRESET_TEAM_ICON_RE = /^team:[a-z0-9_-]{1,32}$/i;
const DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;

const MEMBER_COLORS = [
    '#4F8CFF',
    '#F97316',
    '#10B981',
    '#EC4899',
    '#8B5CF6',
    '#06B6D4',
    '#EAB308',
    '#EF4444',
    '#14B8A6',
    '#6366F1'
];

function normalizeKey(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function sha256Hex(str) {
    return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function timingSafeEqualHex(a, b) {
    if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function hashSecret(secret, salt = crypto.randomBytes(16).toString('hex')) {
    const derived = crypto.scryptSync(String(secret), salt, 64).toString('hex');
    return { salt, hash: derived };
}

function verifySecret(secret, salt, expectedHash) {
    if (!secret || !salt || !expectedHash) return false;
    const derived = crypto.scryptSync(String(secret), salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
}

function pickMemberColor(memberKey) {
    let acc = 0;
    for (let i = 0; i < memberKey.length; i++) {
        acc = (acc * 31 + memberKey.charCodeAt(i)) >>> 0;
    }
    return MEMBER_COLORS[acc % MEMBER_COLORS.length];
}

function sanitizeAvatar(raw, fallback = 'preset:cat') {
    if (typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    if (PRESET_AVATAR_RE.test(trimmed)) return trimmed;
    if (trimmed.length <= 95000 && DATA_IMAGE_RE.test(trimmed)) return trimmed;
    return fallback;
}

function sanitizeTeamIcon(raw, fallback = 'team:rocket') {
    if (typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    if (PRESET_TEAM_ICON_RE.test(trimmed)) return trimmed;
    if (trimmed.length <= 95000 && DATA_IMAGE_RE.test(trimmed)) return trimmed;
    return fallback;
}

function atomicWriteFile(filePath, content, { privateFile = false } = {}) {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, content, privateFile ? { mode: 0o600 } : undefined);
    if (privateFile) {
        try { fs.chmodSync(tmpPath, 0o600); } catch {}
    }
    fs.renameSync(tmpPath, filePath);
}

function base64UrlEncode(input) {
    return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
    return Buffer.from(input, 'base64url').toString('utf8');
}

function generatePin() {
    return String(crypto.randomInt(100000, 1000000));
}

function generateTeamInviteCode() {
    return 'TM' + crypto.randomBytes(5).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
}

export function createCommunityStore(dataDir, sessionSecret) {
    const rootDir = path.resolve(dataDir);
    const teamsPath = path.join(rootDir, 'teams.json');
    const jamsPath = path.join(rootDir, 'jams.json');
    const notificationsPath = path.join(rootDir, 'notifications.json');
    const reactionsPath = path.join(rootDir, 'reactions.json');

    fs.mkdirSync(rootDir, { recursive: true });

    function loadJson(filePath, defaultObj) {
        if (!fs.existsSync(filePath)) {
            atomicWriteFile(filePath, JSON.stringify(defaultObj, null, 2));
            return structuredClone(defaultObj);
        }
        try {
            const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            return parsed && typeof parsed === 'object' ? parsed : structuredClone(defaultObj);
        } catch {
            return structuredClone(defaultObj);
        }
    }

    let teamsData = loadJson(teamsPath, { teams: {} });
    let jamsData = loadJson(jamsPath, { jams: {} });
    let notificationsData = loadJson(notificationsPath, { items: [] });
    let reactionsData = loadJson(reactionsPath, { targets: {} });

    function saveTeams() {
        atomicWriteFile(teamsPath, JSON.stringify(teamsData, null, 2), { privateFile: true });
    }

    function saveJams() {
        atomicWriteFile(jamsPath, JSON.stringify(jamsData, null, 2));
    }

    function saveNotifications() {
        atomicWriteFile(notificationsPath, JSON.stringify(notificationsData, null, 2));
    }

    function saveReactions() {
        atomicWriteFile(reactionsPath, JSON.stringify(reactionsData, null, 2));
    }

    const TEAM_TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;

    function signTeamToken({ teamId, memberKey, displayName, pwVer = 1 }) {
        const now = Date.now();
        const payload = {
            kind: 'team',
            teamId,
            memberKey,
            displayName,
            pwVer: Number(pwVer) || 1,
            iat: now,
            exp: now + TEAM_TOKEN_TTL_MS
        };
        const encoded = base64UrlEncode(JSON.stringify(payload));
        const sig = crypto.createHmac('sha256', sessionSecret).update(encoded).digest('base64url');
        return `${encoded}.${sig}`;
    }

    function verifyTeamToken(token) {
        if (!token || typeof token !== 'string') return null;
        const parts = token.split('.');
        if (parts.length !== 2) return null;
        const [encoded, sig] = parts;
        const expectedSig = crypto.createHmac('sha256', sessionSecret).update(encoded).digest('base64url');
        const sigBuf = Buffer.from(sig);
        const expectedBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
            return null;
        }
        try {
            const payload = JSON.parse(base64UrlDecode(encoded));
            if (payload.kind !== 'team') return null;
            if (payload.exp && Date.now() > Number(payload.exp)) return null;
            const team = teamsData.teams[payload.teamId];
            if (!team) return null;
            const currentPwVer = Number(team.passwordVersion) || 1;
            const tokenPwVer = Number(payload.pwVer) || 1;
            if (tokenPwVer !== currentPwVer) return null;
            const member = team.members && team.members[payload.memberKey];
            if (!member || member.removed) return null;
            return {
                teamId: team.id,
                memberKey: member.memberKey,
                team,
                member: sanitizeTeamMember(member)
            };
        } catch {
            return null;
        }
    }

    function sanitizeTeamMember(member) {
        return {
            memberKey: member.memberKey,
            displayName: member.displayName,
            role: member.role,
            avatar: member.avatar || 'preset:cat',
            color: member.color || pickMemberColor(member.memberKey),
            joinedAt: member.joinedAt
        };
    }

    function sanitizeTeam(team, includeMembers = true, includeInvite = false) {
        const activeMembers = Object.values(team.members || {}).filter(m => !m.removed);
        const out = {
            id: team.id,
            name: team.name,
            description: team.description || '',
            icon: team.icon || 'team:rocket',
            ownerName: team.ownerName,
            ownerMemberKey: team.ownerMemberKey,
            memberCount: activeMembers.length,
            createdAt: team.createdAt,
            updatedAt: team.updatedAt
        };
        if (includeMembers) {
            out.members = activeMembers.map(sanitizeTeamMember);
        } else {
            out.membersPreview = activeMembers.slice(0, 6).map(sanitizeTeamMember);
        }
        if (includeInvite) {
            out.inviteCode = team.inviteCode;
        }
        return out;
    }

    function findTeamByName(name) {
        const key = normalizeKey(name);
        if (!key) return null;
        return Object.values(teamsData.teams).find(t => t.nameKey === key) || null;
    }

    function findTeamByInvite(code) {
        const clean = String(code || '').trim().toUpperCase();
        if (!clean) return null;
        return Object.values(teamsData.teams).find(t => t.inviteCode === clean) || null;
    }

    function createTeam({ name, description = '', icon = 'team:rocket', password, ownerName, ownerPin, ownerAvatar }) {
        const cleanName = String(name || '').trim();
        const cleanDesc = String(description || '').trim().slice(0, 300);
        const cleanOwner = String(ownerName || '').trim();
        const cleanPassword = String(password || '');

        if (cleanName.length < 2 || cleanName.length > 48) {
            throw new StoreError(400, 'Team name must be 2 to 48 characters.', 'INVALID_TEAM_NAME');
        }
        assertSafeText(cleanName, 'Team name');
        assertSafeText(cleanDesc, 'Team description');
        if (cleanPassword.length < 6 || cleanPassword.length > 128) {
            throw new StoreError(400, 'Team password must be 6 to 128 characters.', 'INVALID_TEAM_PASSWORD');
        }
        if (!cleanOwner || cleanOwner.length > 32) {
            throw new StoreError(400, 'Your name must be 1 to 32 characters.', 'INVALID_OWNER_NAME');
        }
        assertSafeText(cleanOwner, 'Your name');
        if (findTeamByName(cleanName)) {
            throw new StoreError(409, 'A team with that name already exists.', 'TEAM_NAME_TAKEN');
        }

        const effectivePin = String(ownerPin || '').trim() || generatePin();
        if (effectivePin.length < 6 || effectivePin.length > 64) {
            throw new StoreError(400, 'Owner PIN must be 6 to 64 characters.', 'INVALID_PIN');
        }

        const id = crypto.randomUUID();
        const now = Date.now();
        const pwHashed = hashSecret(cleanPassword);
        const pinHashed = hashSecret(effectivePin);
        const ownerToken = crypto.randomBytes(24).toString('hex');
        const ownerKey = normalizeKey(cleanOwner);
        let inviteCode = generateTeamInviteCode();
        while (findTeamByInvite(inviteCode)) {
            inviteCode = generateTeamInviteCode();
        }

        const ownerMember = {
            memberKey: ownerKey,
            displayName: cleanOwner,
            role: 'owner',
            avatar: sanitizeAvatar(ownerAvatar, 'preset:cat'),
            color: pickMemberColor(ownerKey),
            joinedAt: now,
            removed: false
        };

        const team = {
            id,
            name: cleanName,
            nameKey: normalizeKey(cleanName),
            description: cleanDesc,
            icon: sanitizeTeamIcon(icon, 'team:rocket'),
            inviteCode,
            passwordHash: pwHashed.hash,
            passwordSalt: pwHashed.salt,
            ownerPinHash: pinHashed.hash,
            ownerPinSalt: pinHashed.salt,
            ownerTokenHash: sha256Hex(ownerToken),
            ownerName: cleanOwner,
            ownerMemberKey: ownerKey,
            passwordVersion: 1,
            members: {
                [ownerKey]: ownerMember
            },
            createdAt: now,
            updatedAt: now
        };

        teamsData.teams[id] = team;
        saveTeams();

        const teamToken = signTeamToken({
            teamId: id,
            memberKey: ownerKey,
            displayName: ownerMember.displayName,
            pwVer: team.passwordVersion
        });

        return {
            teamToken,
            ownerPin: effectivePin,
            ownerToken,
            team: sanitizeTeam(team, true, true),
            member: sanitizeTeamMember(ownerMember)
        };
    }

    function joinTeam({ teamName, password, inviteCode, displayName, avatar, ownerPin, ownerToken }) {
        let team = null;
        let invitedOk = false;

        if (inviteCode && String(inviteCode).trim()) {
            team = findTeamByInvite(inviteCode);
            if (!team) {
                throw new StoreError(404, 'Team invite code not found.', 'TEAM_INVITE_NOT_FOUND');
            }
            invitedOk = true;
        } else {
            team = findTeamByName(teamName);
            if (!team) {
                throw new StoreError(401, 'Invalid team name or password.', 'TEAM_AUTH_FAILED');
            }
        }

        const cleanName = String(displayName || '').trim();
        if (!cleanName || cleanName.length > 32) {
            throw new StoreError(400, 'Display name must be 1 to 32 characters.', 'INVALID_DISPLAY_NAME');
        }
        assertSafeText(cleanName, 'Display name');
        const memberKey = normalizeKey(cleanName);

        const pwOk = Boolean(password && verifySecret(password, team.passwordSalt, team.passwordHash));
        const pinOk = Boolean(ownerPin && String(ownerPin).trim() && verifySecret(String(ownerPin).trim(), team.ownerPinSalt, team.ownerPinHash));
        const tokenOk = Boolean(ownerToken && timingSafeEqualHex(sha256Hex(String(ownerToken)), team.ownerTokenHash));

        if (!invitedOk && !pwOk && !tokenOk) {
            throw new StoreError(401, 'Invalid team name or password.', 'TEAM_AUTH_FAILED');
        }

        const existing = team.members[memberKey];
        if (existing && existing.removed && !pinOk && !tokenOk) {
            throw new StoreError(403, 'You were removed from this team by the Team Owner.', 'TEAM_MEMBER_REMOVED');
        }

        const isClaimingOwner = memberKey === team.ownerMemberKey || (existing && existing.role === 'owner');
        if (isClaimingOwner && !pinOk && !tokenOk) {
            throw new StoreError(
                403,
                'Team Owner PIN or owner session is required to sign in as the Team Owner.',
                'TEAM_OWNER_PIN_REQUIRED'
            );
        }

        const now = Date.now();
        let role = existing ? existing.role : 'member';
        if (pinOk || (tokenOk && memberKey === team.ownerMemberKey)) {
            role = 'owner';
        }

        const nextAvatar = avatar ? sanitizeAvatar(avatar, 'preset:cat') : (existing && existing.avatar ? existing.avatar : 'preset:cat');
        const memberObj = {
            memberKey,
            displayName: cleanName,
            role,
            avatar: nextAvatar,
            color: (existing && existing.color) || pickMemberColor(memberKey),
            joinedAt: existing ? existing.joinedAt : now,
            removed: false
        };
        team.members[memberKey] = memberObj;
        team.updatedAt = now;
        saveTeams();

        const teamToken = signTeamToken({
            teamId: team.id,
            memberKey,
            displayName: memberObj.displayName,
            pwVer: team.passwordVersion || 1
        });

        return {
            teamToken,
            team: sanitizeTeam(team, true, true),
            member: sanitizeTeamMember(memberObj)
        };
    }

    function updateTeam(teamId, { name, description, icon, password }) {
        const team = teamsData.teams[teamId];
        if (!team) {
            throw new StoreError(404, 'Team not found.', 'TEAM_NOT_FOUND');
        }
        if (name !== undefined) {
            const cleanName = String(name || '').trim();
            if (cleanName.length < 2 || cleanName.length > 48) {
                throw new StoreError(400, 'Team name must be 2 to 48 characters.', 'INVALID_TEAM_NAME');
            }
            assertSafeText(cleanName, 'Team name');
            const nextKey = normalizeKey(cleanName);
            const conflict = Object.values(teamsData.teams).find(t => t.id !== teamId && t.nameKey === nextKey);
            if (conflict) {
                throw new StoreError(409, 'Another team already uses that name.', 'TEAM_NAME_TAKEN');
            }
            team.name = cleanName;
            team.nameKey = nextKey;
        }
        if (description !== undefined) {
            const cleanDesc = String(description || '').trim().slice(0, 300);
            assertSafeText(cleanDesc, 'Team description');
            team.description = cleanDesc;
        }
        if (icon !== undefined) {
            team.icon = sanitizeTeamIcon(icon, team.icon || 'team:rocket');
        }
        if (password !== undefined && password !== '') {
            const cleanPw = String(password);
            if (cleanPw.length < 6 || cleanPw.length > 128) {
                throw new StoreError(400, 'Team password must be 6 to 128 characters.', 'INVALID_TEAM_PASSWORD');
            }
            const hashed = hashSecret(cleanPw);
            team.passwordHash = hashed.hash;
            team.passwordSalt = hashed.salt;
            team.passwordVersion = (Number(team.passwordVersion) || 1) + 1;
        }
        team.updatedAt = Date.now();
        saveTeams();
        return sanitizeTeam(team, true, true);
    }

    function issueTeamOwnerToken(teamId) {
        const team = teamsData.teams[teamId];
        if (!team) return null;
        return signTeamToken({
            teamId: team.id,
            memberKey: team.ownerMemberKey,
            displayName: team.ownerName,
            pwVer: Number(team.passwordVersion) || 1
        });
    }

    function updateMemberProfile(teamId, memberKey, { displayName, avatar }) {
        const team = teamsData.teams[teamId];
        if (!team) {
            throw new StoreError(404, 'Team not found.', 'TEAM_NOT_FOUND');
        }
        const member = team.members[memberKey];
        if (!member || member.removed) {
            throw new StoreError(404, 'Team member not found.', 'MEMBER_NOT_FOUND');
        }
        if (displayName !== undefined) {
            const clean = String(displayName || '').trim();
            if (clean && clean.length <= 32) {
                assertSafeText(clean, 'Display name');
                member.displayName = clean;
                if (member.role === 'owner') {
                    team.ownerName = clean;
                }
            }
        }
        if (avatar !== undefined) {
            member.avatar = sanitizeAvatar(avatar, member.avatar || 'preset:cat');
        }
        team.updatedAt = Date.now();
        saveTeams();
        return {
            team: sanitizeTeam(team, true, true),
            member: sanitizeTeamMember(member)
        };
    }

    function removeTeamMember(teamId, targetMemberKey) {
        const team = teamsData.teams[teamId];
        if (!team) {
            throw new StoreError(404, 'Team not found.', 'TEAM_NOT_FOUND');
        }
        const key = normalizeKey(targetMemberKey);
        const member = team.members[key];
        if (!member || member.removed) {
            throw new StoreError(404, 'Member not found.', 'MEMBER_NOT_FOUND');
        }
        if (member.role === 'owner') {
            throw new StoreError(400, 'Cannot remove the team owner.', 'CANNOT_REMOVE_OWNER');
        }
        member.removed = true;
        team.updatedAt = Date.now();
        saveTeams();
        return sanitizeTeam(team, true, true);
    }

    function listTeams({ query = '' } = {}) {
        const q = normalizeKey(query);
        const list = Object.values(teamsData.teams)
            .filter(team => {
                if (!q) return true;
                return (
                    normalizeKey(team.name).includes(q) ||
                    normalizeKey(team.description).includes(q) ||
                    normalizeKey(team.ownerName).includes(q)
                );
            })
            .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
            .map(team => sanitizeTeam(team, false, false));
        return {
            items: list,
            total: Object.keys(teamsData.teams).length
        };
    }

    function getTeamDetails(teamId, requesterMemberKey = null) {
        const team = teamsData.teams[teamId];
        if (!team) {
            throw new StoreError(404, 'Team not found.', 'TEAM_NOT_FOUND');
        }
        const isMember = Boolean(
            requesterMemberKey &&
            team.members[requesterMemberKey] &&
            !team.members[requesterMemberKey].removed
        );
        return sanitizeTeam(team, true, isMember);
    }

    // --- NOTIFICATIONS ---
    function pushNotification({
        teamIds = [],
        excludeMemberKey = null,
        type = 'info',
        title,
        message,
        actorName = '',
        actorAvatar = null,
        teamId = null,
        teamName = null,
        teamIcon = null,
        projectId = null,
        projectName = null,
        inviteCode = null,
        jamId = null
    }) {
        const entry = {
            id: crypto.randomUUID(),
            type,
            title: String(title || 'Notification').slice(0, 120),
            message: String(message || '').slice(0, 280),
            actorName: String(actorName || ''),
            actorAvatar: actorAvatar || null,
            teamId: teamId || (teamIds[0] || null),
            teamIds: Array.from(new Set(teamIds.filter(Boolean))),
            excludeMemberKey: excludeMemberKey ? normalizeKey(excludeMemberKey) : null,
            teamName: teamName || null,
            teamIcon: teamIcon || null,
            projectId: projectId || null,
            projectName: projectName || null,
            inviteCode: inviteCode || null,
            jamId: jamId || null,
            readBy: {},
            createdAt: Date.now()
        };
        notificationsData.items.unshift(entry);
        if (notificationsData.items.length > 500) {
            notificationsData.items = notificationsData.items.slice(0, 500);
        }
        saveNotifications();
        return entry;
    }

    function getNotificationsForAuths(teamAuths = [], { memberKey = null, limit = 40 } = {}) {
        const teamIdToMemberKey = new Map();
        for (const auth of teamAuths) {
            if (auth && auth.teamId && auth.memberKey) {
                teamIdToMemberKey.set(auth.teamId, auth.memberKey);
            }
        }
        const fallbackReaderKey = memberKey ? normalizeKey(memberKey) : null;

        const matching = [];
        let unreadCount = 0;

        for (const item of notificationsData.items) {
            let matchedReaderKey = null;
            for (const tid of (item.teamIds || [])) {
                if (teamIdToMemberKey.has(tid)) {
                    matchedReaderKey = teamIdToMemberKey.get(tid);
                    break;
                }
            }
            if (!matchedReaderKey) continue;
            const readerKey = matchedReaderKey || fallbackReaderKey || 'anon';
            if (item.excludeMemberKey && item.excludeMemberKey === readerKey) {
                continue;
            }
            const read = Boolean(item.readBy && item.readBy[readerKey]);
            if (!read) unreadCount += 1;
            if (matching.length < limit) {
                matching.push({
                    id: item.id,
                    type: item.type,
                    title: item.title,
                    message: item.message,
                    actorName: item.actorName,
                    actorAvatar: item.actorAvatar,
                    teamId: item.teamId,
                    teamName: item.teamName,
                    teamIcon: item.teamIcon,
                    projectId: item.projectId,
                    projectName: item.projectName,
                    inviteCode: item.inviteCode,
                    jamId: item.jamId,
                    createdAt: item.createdAt,
                    read
                });
            }
        }

        return {
            items: matching,
            unreadCount
        };
    }

    function markNotificationsRead(teamAuths = [], notificationIds = 'all') {
        const readerKeys = new Set();
        const allowedTeamIds = new Set();
        for (const auth of teamAuths) {
            if (auth && auth.teamId && auth.memberKey) {
                readerKeys.add(auth.memberKey);
                allowedTeamIds.add(auth.teamId);
            }
        }
        if (readerKeys.size === 0) return { marked: 0 };

        const markAll = notificationIds === 'all' || !Array.isArray(notificationIds);
        const idSet = markAll ? null : new Set(notificationIds.map(String));
        let marked = 0;

        for (const item of notificationsData.items) {
            const belongs = (item.teamIds || []).some(tid => allowedTeamIds.has(tid));
            if (!belongs) continue;
            if (idSet && !idSet.has(item.id)) continue;
            if (!item.readBy || typeof item.readBy !== 'object') item.readBy = {};
            for (const rk of readerKeys) {
                if (!item.readBy[rk]) {
                    item.readBy[rk] = true;
                    marked += 1;
                }
            }
        }
        if (marked > 0) saveNotifications();
        return { marked };
    }

    // --- GAME JAMS ---
    function computeJamStatus(jam) {
        const now = Date.now();
        if (now < jam.startsAt) return 'upcoming';
        if (now > jam.endsAt) return 'ended';
        return 'active';
    }

    function sanitizeJam(jam, includeEntries = false) {
        const status = computeJamStatus(jam);
        const sortedEntries = [...(jam.entries || [])].sort((a, b) => (b.votes - a.votes) || (a.submittedAt - b.submittedAt));
        const out = {
            id: jam.id,
            title: jam.title,
            theme: jam.theme,
            description: jam.description,
            rules: jam.rules || '',
            accentColor: jam.accentColor || '#4f8cff',
            icon: jam.icon || '🏆',
            hostName: jam.hostName,
            hostAvatar: jam.hostAvatar || null,
            hostTeamId: jam.hostTeamId || null,
            hostTeamName: jam.hostTeamName || null,
            hostTeamIcon: jam.hostTeamIcon || null,
            startsAt: jam.startsAt,
            endsAt: jam.endsAt,
            status,
            entryCount: sortedEntries.length,
            totalVotes: sortedEntries.reduce((sum, e) => sum + (e.votes || 0), 0),
            createdAt: jam.createdAt
        };
        if (includeEntries) {
            out.entries = sortedEntries.map(e => ({
                projectId: e.projectId,
                projectName: e.projectName,
                ownerName: e.ownerName,
                ownerAvatar: e.ownerAvatar || null,
                teamName: e.teamName || null,
                teamIcon: e.teamIcon || null,
                thumbnail: e.thumbnail || null,
                description: e.description || '',
                note: e.note || '',
                submittedAt: e.submittedAt,
                votes: e.votes || 0,
                votersCount: Array.isArray(e.voters) ? e.voters.length : (e.votes || 0)
            }));
        } else {
            out.topEntries = sortedEntries.slice(0, 3).map(e => ({
                projectId: e.projectId,
                projectName: e.projectName,
                thumbnail: e.thumbnail || null,
                votes: e.votes || 0
            }));
        }
        return out;
    }

    function createJam({
        title,
        theme,
        description = '',
        rules = '',
        accentColor = '#6366f1',
        icon = '🏆',
        startsAt,
        endsAt,
        hostName,
        hostAvatar = null,
        hostTeam = null
    }) {
        const cleanTitle = String(title || '').trim();
        const cleanTheme = String(theme || '').trim();
        const cleanHost = String(hostName || '').trim() || 'Community Host';

        if (cleanTitle.length < 2 || cleanTitle.length > 80) {
            throw new StoreError(400, 'Jam title must be 2 to 80 characters.', 'INVALID_JAM_TITLE');
        }
        if (cleanTheme.length < 2 || cleanTheme.length > 120) {
            throw new StoreError(400, 'Jam theme must be 2 to 120 characters.', 'INVALID_JAM_THEME');
        }
        const cleanDesc = String(description || '').trim().slice(0, 1200);
        const cleanRules = String(rules || '').trim().slice(0, 1200);
        assertSafeText(cleanTitle, 'Jam title');
        assertSafeText(cleanTheme, 'Jam theme');
        assertSafeText(cleanDesc, 'Jam description');
        assertSafeText(cleanRules, 'Jam rules');
        assertSafeText(cleanHost, 'Host name');

        const now = Date.now();
        const startMs = Number(startsAt) || now;
        const endMs = Number(endsAt) || (startMs + 7 * 24 * 3600 * 1000);
        if (endMs <= startMs) {
            throw new StoreError(400, 'Jam end time must be after start time.', 'INVALID_JAM_DATES');
        }

        const id = crypto.randomUUID();
        const jam = {
            id,
            title: cleanTitle,
            theme: cleanTheme,
            description: cleanDesc,
            rules: cleanRules,
            accentColor: /^#[0-9a-f]{6}$/i.test(String(accentColor || '')) ? accentColor : '#6366f1',
            icon: String(icon || 'jam:trophy').slice(0, 32),
            hostName: cleanHost.slice(0, 32),
            hostAvatar: sanitizeAvatar(hostAvatar, null),
            hostTeamId: hostTeam ? hostTeam.id : null,
            hostTeamName: hostTeam ? hostTeam.name : null,
            hostTeamIcon: hostTeam ? hostTeam.icon : null,
            startsAt: startMs,
            endsAt: endMs,
            entries: [],
            createdAt: now
        };

        jamsData.jams[id] = jam;
        saveJams();
        return sanitizeJam(jam, true);
    }

    function listJams({ query = '', status = 'all' } = {}) {
        const q = normalizeKey(query);
        const list = Object.values(jamsData.jams)
            .filter(jam => {
                const st = computeJamStatus(jam);
                if (status && status !== 'all' && st !== status) return false;
                if (!q) return true;
                return (
                    normalizeKey(jam.title).includes(q) ||
                    normalizeKey(jam.theme).includes(q) ||
                    normalizeKey(jam.description).includes(q) ||
                    normalizeKey(jam.hostName).includes(q) ||
                    normalizeKey(jam.hostTeamName || '').includes(q)
                );
            })
            .sort((a, b) => {
                const rank = { active: 0, upcoming: 1, ended: 2 };
                const ra = rank[computeJamStatus(a)];
                const rb = rank[computeJamStatus(b)];
                if (ra !== rb) return ra - rb;
                return b.createdAt - a.createdAt;
            })
            .map(j => sanitizeJam(j, false));

        return {
            items: list,
            total: Object.keys(jamsData.jams).length,
            activeCount: Object.values(jamsData.jams).filter(j => computeJamStatus(j) === 'active').length
        };
    }

    function getJam(jamId) {
        const jam = jamsData.jams[jamId];
        if (!jam) {
            throw new StoreError(404, 'Game Jam not found.', 'JAM_NOT_FOUND');
        }
        return sanitizeJam(jam, true);
    }

    function submitJamEntry(jamId, {
        projectId,
        projectName,
        ownerName,
        ownerAvatar = null,
        teamName = null,
        teamIcon = null,
        thumbnail = null,
        description = '',
        note = ''
    }) {
        const jam = jamsData.jams[jamId];
        if (!jam) {
            throw new StoreError(404, 'Game Jam not found.', 'JAM_NOT_FOUND');
        }
        const status = computeJamStatus(jam);
        if (status === 'ended') {
            throw new StoreError(400, 'This Game Jam has already ended.', 'JAM_ENDED');
        }
        if (jam.entries.some(e => e.projectId === projectId)) {
            throw new StoreError(409, 'This project is already submitted to this Game Jam.', 'ALREADY_SUBMITTED');
        }

        const cleanNote = String(note || '').trim().slice(0, 240);
        assertSafeText(cleanNote, 'Submission note');

        const entry = {
            projectId,
            projectName,
            ownerName,
            ownerAvatar: sanitizeAvatar(ownerAvatar, null),
            teamName,
            teamIcon,
            thumbnail,
            description: String(description || '').slice(0, 400),
            note: cleanNote,
            submittedAt: Date.now(),
            votes: 0,
            voters: []
        };
        jam.entries.push(entry);
        saveJams();
        return sanitizeJam(jam, true);
    }

    function voteJamEntry(jamId, projectId, voterKey) {
        const jam = jamsData.jams[jamId];
        if (!jam) {
            throw new StoreError(404, 'Game Jam not found.', 'JAM_NOT_FOUND');
        }
        const entry = jam.entries.find(e => e.projectId === projectId);
        if (!entry) {
            throw new StoreError(404, 'Jam entry not found.', 'ENTRY_NOT_FOUND');
        }
        const cleanVoter = normalizeKey(voterKey) || 'anonymous';
        if (!Array.isArray(entry.voters)) entry.voters = [];
        const existingIdx = entry.voters.indexOf(cleanVoter);
        let voted;
        if (existingIdx >= 0) {
            entry.voters.splice(existingIdx, 1);
            voted = false;
        } else {
            entry.voters.push(cleanVoter);
            voted = true;
        }
        entry.votes = entry.voters.length;
        saveJams();
        return {
            voted,
            votes: entry.votes,
            jam: sanitizeJam(jam, true)
        };
    }

    // --- UNIFIED REACTIONS (FOLLOW, LIKE, DISLIKE, STAR) ---
    const VALID_TARGET_TYPES = new Set(['space_project', 'scratch_project', 'team', 'creator']);
    const ACTION_TO_FIELD = {
        like: 'likes',
        dislike: 'dislikes',
        star: 'stars',
        follow: 'follows'
    };

    function makeReactionTargetKey(targetType, targetId) {
        const cleanType = String(targetType || '').trim().toLowerCase();
        const cleanId = String(targetId || '').trim().toLowerCase().slice(0, 120);
        if (!VALID_TARGET_TYPES.has(cleanType) || !cleanId) {
            throw new StoreError(400, 'Invalid reaction target.', 'INVALID_REACTION_TARGET');
        }
        return `${cleanType}:${cleanId}`;
    }

    function summarizeReactionRecord(record, cleanVoter) {
        const likes = Array.isArray(record?.likes) ? record.likes : [];
        const dislikes = Array.isArray(record?.dislikes) ? record.dislikes : [];
        const stars = Array.isArray(record?.stars) ? record.stars : [];
        const follows = Array.isArray(record?.follows) ? record.follows : [];
        return {
            counts: {
                likes: likes.length,
                dislikes: dislikes.length,
                stars: stars.length,
                follows: follows.length
            },
            mine: {
                liked: cleanVoter ? likes.includes(cleanVoter) : false,
                disliked: cleanVoter ? dislikes.includes(cleanVoter) : false,
                starred: cleanVoter ? stars.includes(cleanVoter) : false,
                followed: cleanVoter ? follows.includes(cleanVoter) : false
            }
        };
    }

    function toggleReaction({ targetType, targetId, action, voterKey }) {
        const field = ACTION_TO_FIELD[action];
        if (!field) {
            throw new StoreError(400, 'Reaction action must be like, dislike, star, or follow.', 'INVALID_REACTION_ACTION');
        }
        const targetKey = makeReactionTargetKey(targetType, targetId);
        const cleanVoter = normalizeKey(voterKey) || 'anonymous';
        if (!reactionsData.targets || typeof reactionsData.targets !== 'object') {
            reactionsData.targets = {};
        }
        if (!reactionsData.targets[targetKey]) {
            reactionsData.targets[targetKey] = { likes: [], dislikes: [], stars: [], follows: [] };
        }
        const rec = reactionsData.targets[targetKey];
        for (const f of ['likes', 'dislikes', 'stars', 'follows']) {
            if (!Array.isArray(rec[f])) rec[f] = [];
        }

        const idx = rec[field].indexOf(cleanVoter);
        let active;
        if (idx >= 0) {
            rec[field].splice(idx, 1);
            active = false;
        } else {
            rec[field].push(cleanVoter);
            active = true;
            // Mutual exclusivity between like and dislike
            if (field === 'likes') {
                rec.dislikes = rec.dislikes.filter(v => v !== cleanVoter);
            } else if (field === 'dislikes') {
                rec.likes = rec.likes.filter(v => v !== cleanVoter);
            }
        }
        saveReactions();
        return {
            targetKey,
            action,
            active,
            ...summarizeReactionRecord(rec, cleanVoter)
        };
    }

    function getReactionSummary(targetType, targetId, voterKey = '') {
        const targetKey = makeReactionTargetKey(targetType, targetId);
        const cleanVoter = normalizeKey(voterKey);
        const rec = reactionsData.targets && reactionsData.targets[targetKey];
        return {
            targetKey,
            ...summarizeReactionRecord(rec, cleanVoter)
        };
    }

    function getReactionsBatch(targetKeys = [], voterKey = '') {
        const cleanVoter = normalizeKey(voterKey);
        const items = {};
        if (!Array.isArray(targetKeys)) return { items };
        for (const rawKey of targetKeys.slice(0, 100)) {
            const key = String(rawKey || '').trim().toLowerCase();
            if (!key || !key.includes(':')) continue;
            const rec = reactionsData.targets && reactionsData.targets[key];
            items[key] = summarizeReactionRecord(rec, cleanVoter);
        }
        return { items };
    }

    return {
        createTeam,
        joinTeam,
        verifyTeamToken,
        updateTeam,
        issueTeamOwnerToken,
        updateMemberProfile,
        removeTeamMember,
        listTeams,
        getTeamDetails,
        pushNotification,
        getNotificationsForAuths,
        markNotificationsRead,
        createJam,
        listJams,
        getJam,
        submitJamEntry,
        voteJamEntry,
        toggleReaction,
        getReactionSummary,
        getReactionsBatch
    };
}
