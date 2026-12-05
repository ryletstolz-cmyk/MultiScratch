import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { assertSafeText } from './safetyFilter.js';
import { ALLOWED_ASSET_EXTS, isAllowedExtensionUrl } from './config.js';

const VALID_ROLES = new Set(['owner', 'editor', 'tester', 'viewer']);
const ASSIGNABLE_ROLES = new Set(['editor', 'tester', 'viewer']);
const SAFE_MD5EXT_RE = /^[a-f0-9]{32}\.[a-z0-9]{1,8}$/i;
const PRESET_AVATAR_RE = /^preset:[a-z0-9_-]{1,32}$/i;
const DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeAvatar(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (PRESET_AVATAR_RE.test(trimmed)) return trimmed;
    if (trimmed.length <= 95000 && DATA_IMAGE_RE.test(trimmed)) return trimmed;
    return null;
}

function sanitizeThumbnail(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.length <= 180000 && DATA_IMAGE_RE.test(trimmed)) return trimmed;
    if (/^https:\/\/uploads\.scratch\.mit\.edu\//i.test(trimmed)) return trimmed.slice(0, 300);
    return null;
}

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

const STAGE_BACKDROP_SVG = `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
  <rect x="0" y="0" width="480" height="360" fill="#ffffff"/>
</svg>`;

const MASCOT_COSTUME_SVG = `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <g stroke="#1e293b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
    <polygon points="22,34 16,12 36,24" fill="#f97316"/>
    <polygon points="74,34 80,12 60,24" fill="#f97316"/>
    <polygon points="23,29 19,17 31,24" fill="#fed7aa" stroke="none"/>
    <polygon points="73,29 77,17 65,24" fill="#fed7aa" stroke="none"/>
    <ellipse cx="48" cy="52" rx="30" ry="26" fill="#fb923c"/>
    <ellipse cx="48" cy="60" rx="18" ry="14" fill="#fff7ed" stroke="none"/>
    <circle cx="36" cy="46" r="5.5" fill="#ffffff"/>
    <circle cx="60" cy="46" r="5.5" fill="#ffffff"/>
    <circle cx="37.5" cy="46" r="2.6" fill="#0f172a" stroke="none"/>
    <circle cx="61.5" cy="46" r="2.6" fill="#0f172a" stroke="none"/>
    <polygon points="48,54 44,50 52,50" fill="#0f172a"/>
    <path d="M 41 58 Q 48 64 55 58" fill="none"/>
    <line x1="14" y1="50" x2="26" y2="52"/>
    <line x1="14" y1="57" x2="26" y2="56"/>
    <line x1="82" y1="50" x2="70" y2="52"/>
    <line x1="82" y1="57" x2="70" y2="56"/>
  </g>
</svg>`;

function md5Hex(buf) {
    return crypto.createHash('md5').update(buf).digest('hex');
}

function sha256Hex(str) {
    return crypto.createHash('sha256').update(str).digest('hex');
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

function normalizeKey(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function pickMemberColor(memberKey) {
    let acc = 0;
    for (let i = 0; i < memberKey.length; i++) {
        acc = (acc * 31 + memberKey.charCodeAt(i)) >>> 0;
    }
    return MEMBER_COLORS[acc % MEMBER_COLORS.length];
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

function generateOwnerPin() {
    return String(crypto.randomInt(100000, 1000000));
}

function generateInviteCode() {
    return crypto.randomBytes(6).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
}

export class StoreError extends Error {
    constructor(status, message, code = 'STORE_ERROR') {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export function createStore(dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data')) {
    const rootDir = path.resolve(dataDir);
    const projectsDir = path.join(rootDir, 'projects');
    const assetsDir = path.join(rootDir, 'assets');
    const indexPath = path.join(rootDir, 'projects.json');
    const secretPath = path.join(rootDir, 'server-secret.key');

    fs.mkdirSync(projectsDir, { recursive: true });
    fs.mkdirSync(assetsDir, { recursive: true });

    let sessionSecret = process.env.SESSION_SECRET || '';
    if (!sessionSecret) {
        if (fs.existsSync(secretPath)) {
            sessionSecret = fs.readFileSync(secretPath, 'utf8').trim();
        }
        if (!sessionSecret) {
            sessionSecret = crypto.randomBytes(32).toString('hex');
            atomicWriteFile(secretPath, sessionSecret, { privateFile: true });
        } else {
            try { fs.chmodSync(secretPath, 0o600); } catch {}
        }
    }

    // Ensure starter assets exist in assetsDir
    const stageBuf = Buffer.from(STAGE_BACKDROP_SVG, 'utf8');
    const stageMd5 = md5Hex(stageBuf);
    const stageMd5Ext = `${stageMd5}.svg`;
    const mascotBuf = Buffer.from(MASCOT_COSTUME_SVG, 'utf8');
    const mascotMd5 = md5Hex(mascotBuf);
    const mascotMd5Ext = `${mascotMd5}.svg`;

    if (!fs.existsSync(path.join(assetsDir, stageMd5Ext))) {
        atomicWriteFile(path.join(assetsDir, stageMd5Ext), stageBuf);
    }
    if (!fs.existsSync(path.join(assetsDir, mascotMd5Ext))) {
        atomicWriteFile(path.join(assetsDir, mascotMd5Ext), mascotBuf);
    }

    let indexData = { projects: {} };
    if (fs.existsSync(indexPath)) {
        try {
            const raw = fs.readFileSync(indexPath, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && parsed.projects) {
                indexData = parsed;
            }
        } catch (err) {
            throw new Error(`Failed to parse ${indexPath}: ${err.message}`);
        }
    } else {
        atomicWriteFile(indexPath, JSON.stringify(indexData, null, 2), { privateFile: true });
    }

    function saveIndex() {
        atomicWriteFile(indexPath, JSON.stringify(indexData, null, 2), { privateFile: true });
    }

    function createStarterProjectJson() {
        return {
            targets: [
                {
                    isStage: true,
                    name: 'Stage',
                    variables: {
                        '`jEk@4|i[#Fk?(8x)AV.-my variable': ['my variable', 0]
                    },
                    lists: {},
                    broadcasts: {},
                    blocks: {},
                    comments: {},
                    currentCostume: 0,
                    costumes: [
                        {
                            name: 'backdrop1',
                            dataFormat: 'svg',
                            assetId: stageMd5,
                            md5ext: stageMd5Ext,
                            rotationCenterX: 240,
                            rotationCenterY: 180
                        }
                    ],
                    sounds: [],
                    volume: 100,
                    layerOrder: 0,
                    tempo: 60,
                    videoTransparency: 50,
                    videoState: 'on',
                    textToSpeechLanguage: null
                },
                {
                    isStage: false,
                    name: 'Sprite1',
                    variables: {},
                    lists: {},
                    broadcasts: {},
                    blocks: {},
                    comments: {},
                    currentCostume: 0,
                    costumes: [
                        {
                            name: 'costume1',
                            bitmapResolution: 1,
                            dataFormat: 'svg',
                            assetId: mascotMd5,
                            md5ext: mascotMd5Ext,
                            rotationCenterX: 48,
                            rotationCenterY: 48
                        }
                    ],
                    sounds: [],
                    volume: 100,
                    layerOrder: 1,
                    visible: true,
                    x: 0,
                    y: 0,
                    size: 100,
                    direction: 90,
                    draggable: false,
                    rotationStyle: 'all around'
                }
            ],
            monitors: [],
            extensions: [],
            extensionURLs: [],
            meta: {
                semver: '3.0.0',
                vm: '0.2.0',
                agent: 'MultiScratch'
            }
        };
    }

    function getProjectFilePath(projectId) {
        return path.join(projectsDir, projectId, 'project.json');
    }

    function ensureTargetIds(projectJson) {
        if (!projectJson || !Array.isArray(projectJson.targets)) return false;
        let changed = false;
        for (const t of projectJson.targets) {
            if (t && !t.isStage && !t.multiScratchId) {
                t.multiScratchId = `ms_${crypto.randomBytes(8).toString('hex')}`;
                changed = true;
            }
        }
        return changed;
    }

    function readProjectJson(projectId) {
        const filePath = getProjectFilePath(projectId);
        if (!fs.existsSync(filePath)) {
            throw new StoreError(404, 'Project data not found.', 'PROJECT_NOT_FOUND');
        }
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (ensureTargetIds(parsed)) {
            writeProjectJson(projectId, parsed);
        }
        return parsed;
    }

    function writeProjectJson(projectId, projectJson) {
        const filePath = getProjectFilePath(projectId);
        atomicWriteFile(filePath, JSON.stringify(projectJson));
    }

    function findProjectByName(projectName) {
        const key = normalizeKey(projectName);
        if (!key) return null;
        return Object.values(indexData.projects).find(p => p.nameKey === key) || null;
    }

    function getProject(projectId) {
        return indexData.projects[projectId] || null;
    }

    function sanitizeMember(member) {
        return {
            memberKey: member.memberKey,
            displayName: member.displayName,
            role: member.role,
            color: member.color,
            avatar: member.avatar || 'preset:cat',
            joinedAt: member.joinedAt,
            lastSeenAt: member.lastSeenAt,
            kicked: Boolean(member.kicked)
        };
    }

    function normalizePublished(project) {
        const pub = (project && project.published && typeof project.published === 'object') ? project.published : {};
        return {
            isPublished: Boolean(pub.isPublished),
            title: pub.title || project.name,
            description: pub.description || '',
            instructions: pub.instructions || '',
            category: pub.category || 'Games',
            tags: Array.isArray(pub.tags) ? pub.tags : [],
            thumbnail: pub.thumbnail || null,
            publishedAt: pub.publishedAt || null,
            updatedAt: pub.updatedAt || null,
            plays: Number(pub.plays || 0),
            likes: Number(pub.likes || 0),
            dislikes: Number(pub.dislikes || 0),
            stars: Number(pub.stars || 0),
            likedBy: Array.isArray(pub.likedBy) ? pub.likedBy : [],
            remixes: Number(pub.remixes || 0),
            comments: Array.isArray(pub.comments) ? pub.comments : []
        };
    }

    function sanitizePublishedSummary(project, includeComments = false) {
        const pub = normalizePublished(project);
        const ownerMember = project.members && project.members[project.ownerMemberKey];
        const out = {
            id: project.id,
            name: project.name,
            title: pub.title || project.name,
            description: pub.description,
            instructions: pub.instructions,
            category: pub.category,
            tags: pub.tags,
            thumbnail: pub.thumbnail,
            ownerName: project.ownerName,
            ownerAvatar: (ownerMember && ownerMember.avatar) || 'preset:cat',
            teamId: project.teamId || null,
            teamName: project.teamName || null,
            teamIcon: project.teamIcon || null,
            remixedFrom: project.remixedFrom || null,
            allowNonScratch: Boolean(project.allowNonScratch),
            publishedAt: pub.publishedAt || project.updatedAt,
            updatedAt: pub.updatedAt || project.updatedAt,
            plays: pub.plays,
            likes: pub.likes,
            dislikes: pub.dislikes,
            stars: pub.stars,
            remixes: pub.remixes,
            commentsCount: pub.comments.length
        };
        if (includeComments) {
            out.comments = pub.comments.slice(-100);
        }
        return out;
    }

    function sanitizeProjectForClient(project, requesterRole) {
        const pub = normalizePublished(project);
        const base = {
            id: project.id,
            name: project.name,
            ownerName: project.ownerName,
            defaultRole: project.defaultRole,
            allowNonScratch: Boolean(project.allowNonScratch),
            allowChat: Boolean(project.allowChat),
            revision: project.revision,
            createdAt: project.createdAt,
            updatedAt: project.updatedAt,
            teamId: project.teamId || null,
            teamName: project.teamName || null,
            teamIcon: project.teamIcon || null,
            teamInviteCode: requesterRole === 'owner' ? (project.teamInviteCode || null) : null,
            remixedFrom: project.remixedFrom || null,
            published: {
                isPublished: pub.isPublished,
                title: pub.title,
                description: pub.description,
                instructions: pub.instructions,
                category: pub.category,
                tags: pub.tags,
                thumbnail: pub.thumbnail,
                publishedAt: pub.publishedAt,
                updatedAt: pub.updatedAt,
                plays: pub.plays,
                likes: pub.likes,
                remixes: pub.remixes,
                commentsCount: pub.comments.length
            },
            members: Object.values(project.members)
                .filter(m => !m.kicked)
                .map(sanitizeMember)
        };
        if (requesterRole === 'owner') {
            base.invites = project.invites
                .filter(inv => !inv.revoked)
                .map(inv => ({
                    code: inv.code,
                    role: inv.role,
                    createdAt: inv.createdAt,
                    expiresAt: inv.expiresAt,
                    maxUses: inv.maxUses,
                    uses: inv.uses,
                    createdBy: inv.createdBy,
                    isTeamInvite: Boolean(inv.isTeamInvite)
                }));
        }
        return base;
    }

    const TOKEN_TTL_MS = 7 * 24 * 3600 * 1000;

    function signToken({ projectId, memberKey, displayName, pwVer = 1 }) {
        const now = Date.now();
        const payload = {
            projectId,
            memberKey,
            displayName,
            pwVer: Number(pwVer) || 1,
            iat: now,
            exp: now + TOKEN_TTL_MS
        };
        const encoded = base64UrlEncode(JSON.stringify(payload));
        const sig = crypto
            .createHmac('sha256', sessionSecret)
            .update(encoded)
            .digest('base64url');
        return `${encoded}.${sig}`;
    }

    function verifyToken(token) {
        if (!token || typeof token !== 'string') return null;
        const parts = token.split('.');
        if (parts.length !== 2) return null;
        const [encoded, sig] = parts;
        const expectedSig = crypto
            .createHmac('sha256', sessionSecret)
            .update(encoded)
            .digest('base64url');
        const sigBuf = Buffer.from(sig);
        const expectedBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
            return null;
        }
        try {
            const payload = JSON.parse(base64UrlDecode(encoded));
            if (payload.exp && Date.now() > Number(payload.exp)) return null;
            const project = getProject(payload.projectId);
            if (!project) return null;
            const currentPwVer = Number(project.passwordVersion) || 1;
            const tokenPwVer = Number(payload.pwVer) || 1;
            if (tokenPwVer !== currentPwVer) return null;
            const member = project.members[payload.memberKey];
            if (!member || member.kicked) return null;
            return {
                projectId: project.id,
                memberKey: member.memberKey,
                member: sanitizeMember(member),
                project
            };
        } catch {
            return null;
        }
    }

    function upsertMember(project, displayName, assignedRole, avatar = null) {
        const trimmedName = String(displayName || '').trim();
        if (!trimmedName || trimmedName.length > 32) {
            throw new StoreError(400, 'Display name must be between 1 and 32 characters.', 'INVALID_DISPLAY_NAME');
        }
        const memberKey = normalizeKey(trimmedName);
        const now = Date.now();
        const existing = project.members[memberKey];
        const cleanAvatar = sanitizeAvatar(avatar);

        if (existing && existing.kicked) {
            throw new StoreError(403, 'You have been removed from this project by the owner.', 'MEMBER_KICKED');
        }

        if (existing) {
            existing.displayName = trimmedName;
            existing.lastSeenAt = now;
            if (cleanAvatar) {
                existing.avatar = cleanAvatar;
            }
            if (assignedRole && existing.role !== 'owner') {
                existing.role = assignedRole;
            }
            return existing;
        }

        const role = assignedRole && VALID_ROLES.has(assignedRole) ? assignedRole : project.defaultRole;
        const created = {
            memberKey,
            displayName: trimmedName,
            role,
            color: pickMemberColor(memberKey),
            avatar: cleanAvatar || 'preset:cat',
            joinedAt: now,
            lastSeenAt: now,
            kicked: false
        };
        project.members[memberKey] = created;
        return created;
    }

    const MAX_SB3_BYTES = 25 * 1024 * 1024;
    const MAX_ASSET_BYTES = 10 * 1024 * 1024;
    const MAX_SB3_ENTRIES = 500;

    function validateExtensionUrlsPolicy(val, allowNonScratch) {
        const normalized = normalizeExtensionURLs(val, false);
        if (normalized.length === 0) return [];
        if (!allowNonScratch) {
            throw new StoreError(403, 'Non-Scratch extensions are disabled for this project.', 'NON_SCRATCH_DISABLED');
        }
        for (const pair of normalized) {
            if (!isAllowedExtensionUrl(pair[1])) {
                throw new StoreError(400, 'Extension URL host is not on the MultiScratch allowlist (TurboWarp, PenguinMod, Xcratch).', 'DISALLOWED_EXTENSION_URL');
            }
        }
        return normalized;
    }

    async function extractAndValidateSb3(buffer) {
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
            throw new StoreError(400, 'Empty .sb3 payload.', 'INVALID_SB3');
        }
        if (buffer.length > MAX_SB3_BYTES) {
            throw new StoreError(413, 'Uploaded .sb3 exceeds 25 MB limit.', 'SB3_TOO_LARGE');
        }
        let zip;
        try {
            zip = await JSZip.loadAsync(buffer);
        } catch {
            throw new StoreError(400, 'Invalid .sb3 file (not a valid zip archive).', 'INVALID_SB3');
        }
        const entryEntries = Object.entries(zip.files);
        if (entryEntries.length > MAX_SB3_ENTRIES) {
            throw new StoreError(400, 'Invalid .sb3 archive (too many files).', 'INVALID_SB3');
        }
        const projectEntry = zip.file('project.json');
        if (!projectEntry) {
            throw new StoreError(400, 'Invalid .sb3 file (missing project.json).', 'INVALID_SB3');
        }
        let projectJson;
        try {
            projectJson = JSON.parse(await projectEntry.async('string'));
        } catch {
            throw new StoreError(400, 'Invalid .sb3 file (corrupt project.json).', 'INVALID_SB3');
        }
        if (!projectJson || !Array.isArray(projectJson.targets) || projectJson.targets.length === 0) {
            throw new StoreError(400, 'Invalid .sb3 file (missing Scratch targets).', 'INVALID_SB3');
        }
        const assets = [];
        for (const [entryName, fileObj] of entryEntries) {
            if (fileObj.dir || entryName === 'project.json') continue;
            const baseName = path.basename(entryName);
            if (!SAFE_MD5EXT_RE.test(baseName)) continue;
            const data = await fileObj.async('nodebuffer');
            assets.push({ md5ext: baseName, data });
        }
        return { projectJson, assets };
    }

    async function createProject({
        name,
        password,
        ownerName,
        ownerPin,
        ownerAvatar = null,
        defaultRole = 'editor',
        allowNonScratch = false,
        allowChat = false,
        initialSb3Buffer = null,
        team = null,
        remixedFrom = null
    }) {
        const cleanName = String(name || '').trim();
        const cleanOwner = String(ownerName || '').trim();
        const cleanPassword = String(password || '');
        if (!cleanName || cleanName.length > 64) {
            throw new StoreError(400, 'Project name must be 1 to 64 characters.', 'INVALID_NAME');
        }
        assertSafeText(cleanName, 'Project name');
        if (cleanPassword.length < 6 || cleanPassword.length > 128) {
            throw new StoreError(400, 'Project password must be 6 to 128 characters.', 'INVALID_PASSWORD');
        }
        if (!cleanOwner || cleanOwner.length > 32) {
            throw new StoreError(400, 'Your name must be 1 to 32 characters.', 'INVALID_OWNER_NAME');
        }
        assertSafeText(cleanOwner, 'Your name');
        if (!ASSIGNABLE_ROLES.has(defaultRole)) {
            throw new StoreError(400, 'Default role must be editor, tester, or viewer.', 'INVALID_ROLE');
        }

        const nameKey = normalizeKey(cleanName);
        if (findProjectByName(cleanName)) {
            throw new StoreError(409, 'A project with that name already exists. Choose a different name or join it.', 'NAME_TAKEN');
        }

        const effectivePin = String(ownerPin || '').trim() || generateOwnerPin();
        if (effectivePin.length < 6 || effectivePin.length > 64) {
            throw new StoreError(400, 'Owner PIN must be 6 to 64 characters.', 'INVALID_PIN');
        }

        let projectJson;
        if (initialSb3Buffer) {
            const extracted = await extractAndValidateSb3(initialSb3Buffer);
            projectJson = extracted.projectJson;
            if (projectJson.extensionURLs !== undefined) {
                projectJson.extensionURLs = validateExtensionUrlsPolicy(projectJson.extensionURLs, Boolean(allowNonScratch));
            }
            for (const asset of extracted.assets) {
                saveAsset(asset.md5ext, asset.data);
            }
        } else {
            projectJson = createStarterProjectJson();
        }

        const id = crypto.randomUUID();
        const now = Date.now();
        const pwHashed = hashSecret(cleanPassword);
        const pinHashed = hashSecret(effectivePin);
        const ownerToken = crypto.randomBytes(24).toString('hex');
        const ownerKey = normalizeKey(cleanOwner);

        let safeRemixedFrom = null;
        if (remixedFrom && typeof remixedFrom === 'object') {
            safeRemixedFrom = {
                kind: remixedFrom.kind === 'scratch' ? 'scratch' : 'space',
                id: String(remixedFrom.id || '').slice(0, 64),
                title: String(remixedFrom.title || 'Original Project').slice(0, 80),
                author: String(remixedFrom.author || 'Creator').slice(0, 48)
            };
        }

        let teamInviteCode = null;
        const invites = [];
        if (team && team.id) {
            let code = generateInviteCode();
            while (Object.values(indexData.projects).some(p => p.invites.some(i => i.code === code))) {
                code = generateInviteCode();
            }
            teamInviteCode = code;
            invites.push({
                code,
                role: defaultRole || 'editor',
                createdAt: now,
                expiresAt: null,
                maxUses: null,
                uses: 0,
                revoked: false,
                createdBy: cleanOwner,
                isTeamInvite: true
            });
        }

        const project = {
            id,
            name: cleanName,
            nameKey,
            passwordHash: pwHashed.hash,
            passwordSalt: pwHashed.salt,
            ownerPinHash: pinHashed.hash,
            ownerPinSalt: pinHashed.salt,
            ownerTokenHash: sha256Hex(ownerToken),
            ownerName: cleanOwner,
            ownerMemberKey: ownerKey,
            defaultRole,
            allowNonScratch: Boolean(allowNonScratch),
            allowChat: Boolean(allowChat),
            passwordVersion: 1,
            teamId: team ? team.id : null,
            teamName: team ? team.name : null,
            teamIcon: team ? team.icon : null,
            teamInviteCode,
            remixedFrom: safeRemixedFrom,
            published: {
                isPublished: false,
                title: cleanName,
                description: '',
                instructions: '',
                category: 'Games',
                tags: [],
                thumbnail: null,
                publishedAt: null,
                updatedAt: null,
                plays: 0,
                likes: 0,
                likedBy: [],
                remixes: 0,
                comments: []
            },
            members: {},
            invites,
            revision: 1,
            createdAt: now,
            updatedAt: now
        };

        const ownerMember = upsertMember(project, cleanOwner, 'owner', ownerAvatar);
        if (team && Array.isArray(team.members)) {
            for (const tm of team.members) {
                if (!tm || !tm.displayName) continue;
                const key = normalizeKey(tm.displayName);
                if (!key || key === ownerMember.memberKey) continue;
                upsertMember(project, tm.displayName, defaultRole || 'editor', tm.avatar || null);
            }
        }

        indexData.projects[id] = project;
        writeProjectJson(id, projectJson);
        saveIndex();

        const token = signToken({
            projectId: id,
            memberKey: ownerMember.memberKey,
            displayName: ownerMember.displayName,
            pwVer: project.passwordVersion
        });

        return {
            token,
            ownerToken,
            ownerPin: effectivePin,
            project: sanitizeProjectForClient(project, 'owner'),
            member: sanitizeMember(ownerMember)
        };
    }

    function joinWithPassword({ projectName, password, displayName, avatar = null, ownerPin, ownerToken }) {
        const project = findProjectByName(projectName);
        if (!project) {
            throw new StoreError(401, 'Invalid project name or password.', 'AUTH_FAILED');
        }

        const passwordOk = verifySecret(password, project.passwordSalt, project.passwordHash);
        const pinProvided = Boolean(ownerPin && String(ownerPin).trim());
        const pinOk = pinProvided && verifySecret(String(ownerPin).trim(), project.ownerPinSalt, project.ownerPinHash);
        const tokenOk = Boolean(
            ownerToken &&
            timingSafeEqualHex(sha256Hex(String(ownerToken)), project.ownerTokenHash)
        );

        if (!passwordOk) {
            throw new StoreError(401, 'Invalid project name or password.', 'AUTH_FAILED');
        }

        const memberKey = normalizeKey(displayName);
        if (!memberKey) {
            throw new StoreError(400, 'Display name is required.', 'INVALID_DISPLAY_NAME');
        }
        assertSafeText(displayName, 'Display name');

        const existing = project.members[memberKey];
        if (existing && existing.kicked && !pinOk && !tokenOk) {
            throw new StoreError(403, 'You have been removed from this project by the owner.', 'MEMBER_KICKED');
        }

        const isClaimingOwner = memberKey === project.ownerMemberKey || (existing && existing.role === 'owner');
        if (isClaimingOwner && !pinOk && !tokenOk) {
            throw new StoreError(
                403,
                'Owner PIN or owner session is required to sign in as the project owner.',
                'OWNER_PIN_REQUIRED'
            );
        }

        let roleToAssign = null;
        if (pinOk || (tokenOk && memberKey === project.ownerMemberKey)) {
            roleToAssign = 'owner';
            if (existing) existing.kicked = false;
        } else if (existing) {
            // Preserve the role previously assigned by the owner (never reset to defaultRole)
            roleToAssign = existing.role;
        } else {
            roleToAssign = project.defaultRole;
        }

        const member = upsertMember(project, displayName, roleToAssign, avatar);
        saveIndex();

        const token = signToken({
            projectId: project.id,
            memberKey: member.memberKey,
            displayName: member.displayName,
            pwVer: project.passwordVersion || 1
        });

        return {
            token,
            project: sanitizeProjectForClient(project, member.role),
            member: sanitizeMember(member)
        };
    }

    function getInvitePreview(code) {
        const normalizedCode = String(code || '').trim().toUpperCase();
        for (const project of Object.values(indexData.projects)) {
            const invite = project.invites.find(i => i.code === normalizedCode);
            if (!invite) continue;
            const now = Date.now();
            const expired = Boolean(invite.expiresAt && now > invite.expiresAt);
            const exhausted = Boolean(invite.maxUses && invite.uses >= invite.maxUses);
            const valid = !invite.revoked && !expired && !exhausted;
            return {
                code: invite.code,
                projectId: project.id,
                projectName: project.name,
                ownerName: project.ownerName,
                role: invite.role,
                valid,
                reason: invite.revoked ? 'revoked' : (expired ? 'expired' : (exhausted ? 'max_uses_reached' : null))
            };
        }
        throw new StoreError(404, 'Invite link not found.', 'INVITE_NOT_FOUND');
    }

    function joinWithInvite({ code, displayName, avatar = null }) {
        const normalizedCode = String(code || '').trim().toUpperCase();
        let targetProject = null;
        let targetInvite = null;
        for (const project of Object.values(indexData.projects)) {
            const inv = project.invites.find(i => i.code === normalizedCode);
            if (inv) {
                targetProject = project;
                targetInvite = inv;
                break;
            }
        }
        if (!targetProject || !targetInvite) {
            throw new StoreError(404, 'Invite link not found.', 'INVITE_NOT_FOUND');
        }
        if (targetInvite.revoked) {
            throw new StoreError(410, 'This invite link has been revoked.', 'INVITE_REVOKED');
        }
        if (targetInvite.expiresAt && Date.now() > targetInvite.expiresAt) {
            throw new StoreError(410, 'This invite link has expired.', 'INVITE_EXPIRED');
        }
        if (targetInvite.maxUses && targetInvite.uses >= targetInvite.maxUses) {
            throw new StoreError(410, 'This invite link has reached its maximum uses.', 'INVITE_EXHAUSTED');
        }

        const memberKey = normalizeKey(displayName);
        if (!memberKey) {
            throw new StoreError(400, 'Display name is required.', 'INVALID_DISPLAY_NAME');
        }
        assertSafeText(displayName, 'Display name');
        const existing = targetProject.members[memberKey];
        if (memberKey === targetProject.ownerMemberKey || (existing && existing.role === 'owner')) {
            throw new StoreError(
                403,
                'The project owner name is reserved. Join with a different display name or sign in with the Owner PIN.',
                'OWNER_NAME_RESERVED'
            );
        }
        const roleToAssign = targetInvite.role;

        const member = upsertMember(targetProject, displayName, roleToAssign, avatar);
        targetInvite.uses += 1;
        saveIndex();

        const token = signToken({
            projectId: targetProject.id,
            memberKey: member.memberKey,
            displayName: member.displayName,
            pwVer: targetProject.passwordVersion || 1
        });

        return {
            token,
            project: sanitizeProjectForClient(targetProject, member.role),
            member: sanitizeMember(member)
        };
    }

    function createInvite(projectId, { role = 'editor', maxUses = null, expiresInHours = null, createdBy }) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        if (!ASSIGNABLE_ROLES.has(role)) {
            throw new StoreError(400, 'Invite role must be editor, tester, or viewer.', 'INVALID_ROLE');
        }

        let code = generateInviteCode();
        while (Object.values(indexData.projects).some(p => p.invites.some(i => i.code === code))) {
            code = generateInviteCode();
        }

        const now = Date.now();
        const parsedMaxUses = maxUses ? Math.max(1, parseInt(maxUses, 10)) : null;
        const parsedExpires = expiresInHours ? now + Math.max(1, Number(expiresInHours)) * 3600 * 1000 : null;

        const invite = {
            code,
            role,
            createdAt: now,
            expiresAt: parsedExpires,
            maxUses: Number.isFinite(parsedMaxUses) ? parsedMaxUses : null,
            uses: 0,
            revoked: false,
            createdBy: createdBy || project.ownerName
        };
        project.invites.push(invite);
        saveIndex();
        return invite;
    }

    function revokeInvite(projectId, code) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        const normalizedCode = String(code || '').trim().toUpperCase();
        const invite = project.invites.find(i => i.code === normalizedCode && !i.revoked);
        if (!invite) throw new StoreError(404, 'Invite not found.', 'INVITE_NOT_FOUND');
        invite.revoked = true;
        saveIndex();
        return invite;
    }

    function setMemberRole(projectId, targetMemberKey, newRole) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        if (!ASSIGNABLE_ROLES.has(newRole)) {
            throw new StoreError(400, 'Role must be editor, tester, or viewer.', 'INVALID_ROLE');
        }
        const key = normalizeKey(targetMemberKey);
        const member = project.members[key];
        if (!member || member.kicked) {
            throw new StoreError(404, 'Member not found.', 'MEMBER_NOT_FOUND');
        }
        if (member.role === 'owner') {
            throw new StoreError(400, 'Cannot change the owner role.', 'CANNOT_DEMOTE_OWNER');
        }
        member.role = newRole;
        saveIndex();
        return sanitizeMember(member);
    }

    function kickMember(projectId, targetMemberKey) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        const key = normalizeKey(targetMemberKey);
        const member = project.members[key];
        if (!member) {
            throw new StoreError(404, 'Member not found.', 'MEMBER_NOT_FOUND');
        }
        if (member.role === 'owner') {
            throw new StoreError(400, 'Cannot kick the project owner.', 'CANNOT_KICK_OWNER');
        }
        member.kicked = true;
        saveIndex();
        return sanitizeMember(member);
    }

    function updateProjectSettings(projectId, { password, defaultRole, allowNonScratch, allowChat }) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        if (password !== undefined && password !== '') {
            const cleanPw = String(password);
            if (cleanPw.length < 6 || cleanPw.length > 128) {
                throw new StoreError(400, 'Project password must be 6 to 128 characters.', 'INVALID_PASSWORD');
            }
            const hashed = hashSecret(cleanPw);
            project.passwordHash = hashed.hash;
            project.passwordSalt = hashed.salt;
            project.passwordVersion = (Number(project.passwordVersion) || 1) + 1;
        }
        if (defaultRole !== undefined) {
            if (!ASSIGNABLE_ROLES.has(defaultRole)) {
                throw new StoreError(400, 'Default role must be editor, tester, or viewer.', 'INVALID_ROLE');
            }
            project.defaultRole = defaultRole;
        }
        if (allowNonScratch !== undefined) {
            project.allowNonScratch = Boolean(allowNonScratch);
        }
        if (allowChat !== undefined) {
            project.allowChat = Boolean(allowChat);
        }
        project.updatedAt = Date.now();
        saveIndex();
        return sanitizeProjectForClient(project, 'owner');
    }

    function issueOwnerToken(projectId) {
        const project = getProject(projectId);
        if (!project) return null;
        return signToken({
            projectId: project.id,
            memberKey: project.ownerMemberKey,
            displayName: project.ownerName,
            pwVer: Number(project.passwordVersion) || 1
        });
    }

    function setAllowNonScratch(projectId, enabled, requesterRole = 'editor') {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        project.allowNonScratch = Boolean(enabled);
        project.updatedAt = Date.now();
        saveIndex();
        return sanitizeProjectForClient(project, requesterRole);
    }

    function deleteProject(projectId) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        delete indexData.projects[projectId];
        saveIndex();
        const projDir = path.join(projectsDir, projectId);
        if (fs.existsSync(projDir)) {
            fs.rmSync(projDir, { recursive: true, force: true });
        }
    }

    function saveAsset(md5ext, buffer) {
        const match = String(md5ext || '').match(/^([a-f0-9]{32})\.([a-z0-9]{1,8})$/i);
        if (!match) {
            throw new StoreError(400, 'Invalid asset filename.', 'INVALID_ASSET_NAME');
        }
        const expectedMd5 = match[1].toLowerCase();
        const ext = match[2].toLowerCase();
        if (!ALLOWED_ASSET_EXTS.has(ext)) {
            throw new StoreError(400, 'Unsupported asset file extension. Only image and audio files are allowed.', 'INVALID_ASSET_TYPE');
        }
        if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_ASSET_BYTES) {
            throw new StoreError(400, 'Asset must be between 1 byte and 10 MB.', 'INVALID_ASSET_SIZE');
        }
        const actualMd5 = crypto.createHash('md5').update(buffer).digest('hex').toLowerCase();
        if (actualMd5 !== expectedMd5) {
            throw new StoreError(400, 'Asset content does not match its MD5 filename.', 'ASSET_HASH_MISMATCH');
        }
        const safeName = `${expectedMd5}.${ext}`;
        const assetPath = path.join(assetsDir, safeName);
        if (!fs.existsSync(assetPath)) {
            atomicWriteFile(assetPath, buffer);
        }
        return safeName;
    }

    function getAsset(md5ext) {
        if (!SAFE_MD5EXT_RE.test(String(md5ext || ''))) {
            throw new StoreError(400, 'Invalid asset filename.', 'INVALID_ASSET_NAME');
        }
        const safeName = path.basename(md5ext);
        const assetPath = path.join(assetsDir, safeName);
        if (!fs.existsSync(assetPath)) return null;
        return fs.readFileSync(assetPath);
    }

    async function buildSb3Buffer(projectId) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        const projectJson = readProjectJson(projectId);
        if (projectJson.extensionURLs !== undefined) {
            projectJson.extensionURLs = project.allowNonScratch
                ? normalizeExtensionURLs(projectJson.extensionURLs, true)
                : [];
        }
        const zip = new JSZip();
        zip.file('project.json', JSON.stringify(projectJson));

        const seenAssets = new Set();
        for (const target of projectJson.targets || []) {
            for (const costume of target.costumes || []) {
                const md5ext = costume.md5ext || (costume.assetId && costume.dataFormat ? `${costume.assetId}.${costume.dataFormat}` : null);
                if (md5ext && !seenAssets.has(md5ext) && SAFE_MD5EXT_RE.test(md5ext)) {
                    seenAssets.add(md5ext);
                    const data = getAsset(md5ext);
                    if (data) zip.file(md5ext, data);
                }
            }
            for (const sound of target.sounds || []) {
                const md5ext = sound.md5ext || (sound.assetId && sound.dataFormat ? `${sound.assetId}.${sound.dataFormat}` : null);
                if (md5ext && !seenAssets.has(md5ext) && SAFE_MD5EXT_RE.test(md5ext)) {
                    seenAssets.add(md5ext);
                    const data = getAsset(md5ext);
                    if (data) zip.file(md5ext, data);
                }
            }
        }

        return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    }

    async function importSb3Buffer(projectId, buffer) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        const { projectJson, assets } = await extractAndValidateSb3(buffer);
        if (projectJson.extensionURLs !== undefined) {
            projectJson.extensionURLs = validateExtensionUrlsPolicy(projectJson.extensionURLs, Boolean(project.allowNonScratch));
        }
        for (const asset of assets) {
            saveAsset(asset.md5ext, asset.data);
        }
        writeProjectJson(projectId, projectJson);
        project.revision += 1;
        project.updatedAt = Date.now();
        saveIndex();
        return { revision: project.revision, projectJson };
    }

    function normalizeExtensionURLs(val, stripDisallowed = true) {
        if (!val) return [];
        const pairs = Array.isArray(val)
            ? val.filter(pair => Array.isArray(pair) && pair.length >= 2 && typeof pair[0] === 'string' && typeof pair[1] === 'string')
            : (typeof val === 'object' ? Object.entries(val).filter(([k, v]) => typeof k === 'string' && typeof v === 'string') : []);
        return stripDisallowed ? pairs.filter(pair => isAllowedExtensionUrl(pair[1])) : pairs;
    }

    function applyTargetPatch(projectId, patch) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        if (!patch || typeof patch !== 'object') {
            throw new StoreError(400, 'Invalid patch payload.', 'INVALID_PATCH');
        }

        const current = readProjectJson(projectId);
        ensureTargetIds(current);
        const targets = Array.isArray(current.targets) ? [...current.targets] : [];

        // 1. Handle renames before matching changedTargets
        if (Array.isArray(patch.renamedTargets)) {
            for (const rename of patch.renamedTargets) {
                if (!rename || !rename.newName) continue;
                const found = rename.id
                    ? targets.find(t => !t.isStage && t.multiScratchId === rename.id)
                    : (rename.oldName ? targets.find(t => !t.isStage && t.name === rename.oldName) : null);
                if (found) {
                    found.name = rename.newName;
                }
            }
        }

        // 2. Handle deletions (never delete Stage; prefer stable multiScratchId)
        if (Array.isArray(patch.deletedTargetIds) && patch.deletedTargetIds.length > 0) {
            const toDeleteIds = new Set(patch.deletedTargetIds);
            for (let i = targets.length - 1; i >= 0; i--) {
                if (!targets[i].isStage && targets[i].multiScratchId && toDeleteIds.has(targets[i].multiScratchId)) {
                    targets.splice(i, 1);
                }
            }
        } else if (Array.isArray(patch.deletedTargetNames) && patch.deletedTargetNames.length > 0) {
            const toDelete = new Set(patch.deletedTargetNames);
            for (let i = targets.length - 1; i >= 0; i--) {
                if (!targets[i].isStage && toDelete.has(targets[i].name)) {
                    targets.splice(i, 1);
                }
            }
        }

        // 3. Upsert changed targets (match by multiScratchId first, merging block diffs per block ID)
        const blockDiffList = Array.isArray(patch.blockDiffs) ? patch.blockDiffs : [];
        if (Array.isArray(patch.changedTargets)) {
            for (const changed of patch.changedTargets) {
                if (!changed || typeof changed !== 'object') continue;
                let idx = -1;
                if (changed.isStage) {
                    idx = targets.findIndex(t => t.isStage === true);
                } else if (changed.multiScratchId) {
                    idx = targets.findIndex(t => !t.isStage && t.multiScratchId === changed.multiScratchId);
                } else {
                    idx = targets.findIndex(t => !t.isStage && t.name === changed.name);
                }
                if (idx >= 0) {
                    const bDiff = blockDiffList.find(d =>
                        d && (changed.isStage
                            ? d.isStage === true
                            : (!d.isStage && ((changed.multiScratchId && d.id === changed.multiScratchId) || d.name === changed.name)))
                    );
                    if (bDiff && targets[idx].blocks && typeof targets[idx].blocks === 'object') {
                        const mergedBlocks = { ...targets[idx].blocks };
                        if (Array.isArray(bDiff.deletedBlockIds)) {
                            for (const bid of bDiff.deletedBlockIds) {
                                delete mergedBlocks[bid];
                            }
                        }
                        if (bDiff.upsertedBlocks && typeof bDiff.upsertedBlocks === 'object') {
                            for (const [bid, blk] of Object.entries(bDiff.upsertedBlocks)) {
                                mergedBlocks[bid] = blk;
                            }
                        }
                        targets[idx] = { ...changed, blocks: mergedBlocks };
                    } else {
                        targets[idx] = changed;
                    }
                } else {
                    if (!changed.isStage) {
                        if (!changed.multiScratchId) {
                            changed.multiScratchId = `ms_${crypto.randomBytes(8).toString('hex')}`;
                        }
                        const existingNames = new Set(targets.filter(t => !t.isStage).map(t => t.name));
                        if (existingNames.has(changed.name)) {
                            let suffix = 2;
                            while (existingNames.has(`${changed.name}_${suffix}`)) suffix++;
                            changed.name = `${changed.name}_${suffix}`;
                        }
                    }
                    targets.push(changed);
                }
            }
        }

        // 4. Preserve target order if provided (Stage always stays at index 0)
        if (Array.isArray(patch.targetOrderIds) && patch.targetOrderIds.length > 0) {
            const stage = targets.find(t => t.isStage === true);
            const sprites = targets.filter(t => !t.isStage);
            const orderedSprites = [];
            const used = new Set();

            for (const tid of patch.targetOrderIds) {
                const match = sprites.find(s => s.multiScratchId === tid && !used.has(s));
                if (match) {
                    orderedSprites.push(match);
                    used.add(match);
                }
            }
            for (const remaining of sprites) {
                if (!used.has(remaining)) orderedSprites.push(remaining);
            }

            current.targets = stage ? [stage, ...orderedSprites] : orderedSprites;
        } else if (Array.isArray(patch.targetOrder) && patch.targetOrder.length > 0) {
            const stage = targets.find(t => t.isStage === true);
            const sprites = targets.filter(t => !t.isStage);
            const orderedSprites = [];
            const used = new Set();

            for (const name of patch.targetOrder) {
                const match = sprites.find(s => s.name === name && !used.has(s));
                if (match) {
                    orderedSprites.push(match);
                    used.add(match);
                }
            }
            for (const remaining of sprites) {
                if (!used.has(remaining)) orderedSprites.push(remaining);
            }

            current.targets = stage ? [stage, ...orderedSprites] : orderedSprites;
        } else {
            // Ensure Stage is index 0
            const stageIdx = targets.findIndex(t => t.isStage === true);
            if (stageIdx > 0) {
                const [stage] = targets.splice(stageIdx, 1);
                targets.unshift(stage);
            }
            current.targets = targets;
        }

        if (Array.isArray(patch.monitors)) current.monitors = patch.monitors;
        if (Array.isArray(patch.extensions)) current.extensions = patch.extensions;
        if (patch.extensionURLs !== undefined) {
            current.extensionURLs = validateExtensionUrlsPolicy(patch.extensionURLs, Boolean(project.allowNonScratch));
        }
        if (patch.meta && typeof patch.meta === 'object') {
            current.meta = patch.meta;
        }

        writeProjectJson(projectId, current);
        project.revision += 1;
        project.updatedAt = Date.now();
        saveIndex();

        return {
            revision: project.revision,
            updatedAt: project.updatedAt
        };
    }

    // --- PROJECT SPACE & PUBLISHING ---
    function publishProject(projectId, { title, description, instructions, category, tags, thumbnail } = {}) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        const projectJson = readProjectJson(projectId);
        if (projectJson.extensionURLs !== undefined) {
            const sanitized = project.allowNonScratch
                ? validateExtensionUrlsPolicy(projectJson.extensionURLs, true)
                : [];
            if (JSON.stringify(sanitized) !== JSON.stringify(projectJson.extensionURLs)) {
                projectJson.extensionURLs = sanitized;
                writeProjectJson(projectId, projectJson);
            }
        }
        const prev = normalizePublished(project);
        const now = Date.now();
        const cleanTitle = String(title || project.name).trim().slice(0, 80) || project.name;
        const cleanCategory = ['Games', 'Animations', 'Art', 'Music', 'Stories', 'Experiments'].includes(category)
            ? category
            : (prev.category || 'Games');
        const cleanTags = Array.isArray(tags)
            ? tags.map(t => String(t).trim().slice(0, 24)).filter(Boolean).slice(0, 8)
            : (typeof tags === 'string'
                ? tags.split(',').map(t => t.trim().slice(0, 24)).filter(Boolean).slice(0, 8)
                : prev.tags);
        const cleanDesc = String(description ?? prev.description).trim().slice(0, 1200);
        const cleanInstr = String(instructions ?? prev.instructions).trim().slice(0, 1200);
        assertSafeText(cleanTitle, 'Project title');
        assertSafeText(cleanDesc, 'Description');
        assertSafeText(cleanInstr, 'Instructions');
        for (const tag of cleanTags) {
            assertSafeText(tag, 'Tag');
        }
        const cleanThumb = thumbnail !== undefined ? sanitizeThumbnail(thumbnail) : prev.thumbnail;

        project.published = {
            ...prev,
            isPublished: true,
            title: cleanTitle,
            description: cleanDesc,
            instructions: cleanInstr,
            category: cleanCategory,
            tags: cleanTags,
            thumbnail: cleanThumb || prev.thumbnail,
            publishedAt: prev.publishedAt || now,
            updatedAt: now
        };
        project.updatedAt = now;
        saveIndex();
        return {
            project: sanitizeProjectForClient(project, 'owner'),
            spaceProject: sanitizePublishedSummary(project, true)
        };
    }

    function unpublishProject(projectId) {
        const project = getProject(projectId);
        if (!project) throw new StoreError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
        const prev = normalizePublished(project);
        project.published = {
            ...prev,
            isPublished: false,
            updatedAt: Date.now()
        };
        saveIndex();
        return sanitizeProjectForClient(project, 'owner');
    }

    function listPublishedProjects({ query = '', category = 'All', sort = 'trending', teamId = null, limit = 30, offset = 0 } = {}) {
        const q = normalizeKey(query);
        const cleanLimit = Math.min(60, Math.max(1, parseInt(limit, 10) || 30));
        const cleanOffset = Math.max(0, parseInt(offset, 10) || 0);

        const allPublished = Object.values(indexData.projects).filter(p => normalizePublished(p).isPublished);

        let totalPlays = 0;
        let totalLikes = 0;
        let totalRemixes = 0;
        for (const p of allPublished) {
            const pub = normalizePublished(p);
            totalPlays += pub.plays;
            totalLikes += pub.likes;
            totalRemixes += pub.remixes;
        }

        const filtered = allPublished.filter(p => {
            const pub = normalizePublished(p);
            if (teamId && p.teamId !== teamId) return false;
            if (category && category !== 'All' && pub.category !== category) return false;
            if (!q) return true;
            return (
                normalizeKey(pub.title || p.name).includes(q) ||
                normalizeKey(pub.description).includes(q) ||
                normalizeKey(p.ownerName).includes(q) ||
                normalizeKey(p.teamName || '').includes(q) ||
                (pub.tags || []).some(t => normalizeKey(t).includes(q))
            );
        });

        filtered.sort((a, b) => {
            const pa = normalizePublished(a);
            const pb = normalizePublished(b);
            if (sort === 'newest') return (pb.publishedAt || 0) - (pa.publishedAt || 0);
            if (sort === 'plays') return (pb.plays - pa.plays) || ((pb.publishedAt || 0) - (pa.publishedAt || 0));
            if (sort === 'likes') return (pb.likes - pa.likes) || ((pb.publishedAt || 0) - (pa.publishedAt || 0));
            if (sort === 'stars') return (pb.stars - pa.stars) || ((pb.publishedAt || 0) - (pa.publishedAt || 0));
            if (sort === 'remixes') return (pb.remixes - pa.remixes) || ((pb.publishedAt || 0) - (pa.publishedAt || 0));
            // popular / trending score (most popular first!)
            const scoreA = pa.likes * 4 + pa.stars * 5 + pa.remixes * 3 + pa.plays - pa.dislikes * 2;
            const scoreB = pb.likes * 4 + pb.stars * 5 + pb.remixes * 3 + pb.plays - pb.dislikes * 2;
            if (scoreB !== scoreA) return scoreB - scoreA;
            return (pb.publishedAt || 0) - (pa.publishedAt || 0);
        });

        const paged = filtered.slice(cleanOffset, cleanOffset + cleanLimit).map(p => sanitizePublishedSummary(p, false));
        return {
            items: paged,
            total: filtered.length,
            stats: {
                publishedCount: allPublished.length,
                totalPlays,
                totalLikes,
                totalRemixes
            }
        };
    }

    function getPublishedProject(projectId) {
        const project = getProject(projectId);
        if (!project || !normalizePublished(project).isPublished) {
            throw new StoreError(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
        }
        return sanitizePublishedSummary(project, true);
    }

    function recordPublishedPlay(projectId) {
        const project = getProject(projectId);
        if (!project || !normalizePublished(project).isPublished) {
            throw new StoreError(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
        }
        const pub = normalizePublished(project);
        pub.plays += 1;
        project.published = pub;
        saveIndex();
        return { plays: pub.plays };
    }

    function togglePublishedLike(projectId, voterKey) {
        const project = getProject(projectId);
        if (!project || !normalizePublished(project).isPublished) {
            throw new StoreError(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
        }
        const pub = normalizePublished(project);
        const key = normalizeKey(voterKey) || 'anonymous';
        const idx = pub.likedBy.indexOf(key);
        let liked;
        if (idx >= 0) {
            pub.likedBy.splice(idx, 1);
            liked = false;
        } else {
            pub.likedBy.push(key);
            liked = true;
        }
        pub.likes = pub.likedBy.length;
        project.published = pub;
        saveIndex();
        return { liked, likes: pub.likes };
    }

    function addPublishedComment(projectId, { authorName, authorAvatar = null, teamName = null, teamIcon = null, text }) {
        const project = getProject(projectId);
        if (!project || !normalizePublished(project).isPublished) {
            throw new StoreError(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
        }
        const cleanText = String(text || '').trim().slice(0, 400);
        if (!cleanText) {
            throw new StoreError(400, 'Comment text cannot be empty.', 'INVALID_COMMENT');
        }
        const cleanAuthor = String(authorName || 'Creator').trim().slice(0, 32) || 'Creator';
        assertSafeText(cleanText, 'Comment');
        assertSafeText(cleanAuthor, 'Display name');
        const pub = normalizePublished(project);
        const comment = {
            id: crypto.randomUUID(),
            authorName: cleanAuthor,
            authorAvatar: sanitizeAvatar(authorAvatar) || 'preset:cat',
            teamName: teamName ? String(teamName).slice(0, 48) : null,
            teamIcon: teamIcon ? String(teamIcon).slice(0, 64) : null,
            text: cleanText,
            createdAt: Date.now()
        };
        pub.comments.push(comment);
        if (pub.comments.length > 200) {
            pub.comments = pub.comments.slice(-200);
        }
        project.published = pub;
        saveIndex();
        return { comment, commentsCount: pub.comments.length };
    }

    function incrementPublishedRemixes(projectId) {
        const project = getProject(projectId);
        if (!project) return;
        const pub = normalizePublished(project);
        pub.remixes += 1;
        project.published = pub;
        saveIndex();
    }

    function syncPublishedReactionCounts(projectId, counts) {
        const project = getProject(projectId);
        if (!project) return null;
        const pub = normalizePublished(project);
        if (counts && typeof counts === 'object') {
            if (typeof counts.likes === 'number') pub.likes = counts.likes;
            if (typeof counts.dislikes === 'number') pub.dislikes = counts.dislikes;
            if (typeof counts.stars === 'number') pub.stars = counts.stars;
        }
        project.published = pub;
        saveIndex();
        return { likes: pub.likes, dislikes: pub.dislikes, stars: pub.stars };
    }

    function listProjectsForTeam(teamId) {
        if (!teamId) return [];
        return Object.values(indexData.projects)
            .filter(p => p.teamId === teamId)
            .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
            .map(p => ({
                id: p.id,
                name: p.name,
                ownerName: p.ownerName,
                teamInviteCode: p.teamInviteCode || null,
                isPublished: Boolean(p.published && p.published.isPublished),
                updatedAt: p.updatedAt,
                memberCount: Object.values(p.members || {}).filter(m => !m.kicked).length
            }));
    }

    function syncTeamMetadataOnProjects(teamId, { name, icon, avatarUpdates = null }) {
        let changed = false;
        for (const p of Object.values(indexData.projects)) {
            if (p.teamId !== teamId) continue;
            if (name !== undefined) {
                p.teamName = name;
                changed = true;
            }
            if (icon !== undefined) {
                p.teamIcon = icon;
                changed = true;
            }
            if (avatarUpdates && avatarUpdates.memberKey && p.members[avatarUpdates.memberKey]) {
                if (avatarUpdates.avatar) p.members[avatarUpdates.memberKey].avatar = avatarUpdates.avatar;
                if (avatarUpdates.displayName) p.members[avatarUpdates.memberKey].displayName = avatarUpdates.displayName;
                changed = true;
            }
        }
        if (changed) saveIndex();
    }

    function getSessionSecret() {
        return sessionSecret;
    }

    return {
        rootDir,
        getSessionSecret,
        createProject,
        joinWithPassword,
        getInvitePreview,
        joinWithInvite,
        createInvite,
        revokeInvite,
        setMemberRole,
        kickMember,
        updateProjectSettings,
        issueOwnerToken,
        setAllowNonScratch,
        deleteProject,
        verifyToken,
        getProject,
        sanitizeProjectForClient,
        readProjectJson,
        saveAsset,
        getAsset,
        buildSb3Buffer,
        importSb3Buffer,
        applyTargetPatch,
        publishProject,
        unpublishProject,
        listPublishedProjects,
        getPublishedProject,
        recordPublishedPlay,
        togglePublishedLike,
        syncPublishedReactionCounts,
        addPublishedComment,
        incrementPublishedRemixes,
        listProjectsForTeam,
        syncTeamMetadataOnProjects
    };
}
