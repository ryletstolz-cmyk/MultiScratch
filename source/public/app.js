(function () {
    'use strict';

    const CONFIG = Object.assign({
        apiBase: '/api',
        editorUrl: '/xcratch/index.html?project=1',
        editorOrigin: window.location.origin,
        sourceUrl: 'https://github.com/xcratch/xcratch.github.io',
        transport: 'ws',
        shareBaseUrl: window.location.origin + '/multiscratch/',
        appBasePath: '/multiscratch'
    }, window.MULTISCRATCH_CONFIG || {});
    CONFIG.apiBase = String(CONFIG.apiBase || '/api').replace(/\/+$/, '');
    CONFIG.shareBaseUrl = String(CONFIG.shareBaseUrl || (window.location.origin + '/multiscratch/'));
    const EDITOR_ORIGIN = String(CONFIG.editorOrigin || window.location.origin);
    const APP_BASE = String(CONFIG.appBasePath || '/multiscratch').replace(/\/+$/, '');

    const Avatars = window.MultiScratchAvatars;
    const Safety = window.MultiScratchSafety || null;
    const Templates = window.MultiScratchTemplates || null;

    const UI_ICO = {
        play: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>',
        code: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
        like: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 21h4V9H2v12zm20-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L13.17 1 6.59 7.59C6.22 7.95 6 8.45 6 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>',
        dislike: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22 3h-4v12h4V3zM2 14c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L10.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2H7c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2z"/></svg>',
        star: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26"/></svg>',
        follow: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
        heart: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
        eye: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
        remix: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
        game: '<svg class="ms-ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="6"/><path d="M8 10v4M6 12h4"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="18" cy="13" r="1" fill="currentColor"/></svg>'
    };

    const RECENT_KEY = 'multiscratch_recent_projects_v1';
    const OWNER_TOKENS_KEY = 'multiscratch_owner_tokens_v1';
    const ACTIVE_SESSION_KEY = 'multiscratch_active_session_v1';
    const THEME_KEY = 'multiscratch_theme_v2';
    const PROFILE_KEY = 'multiscratch_profile_v1';
    const TEAMS_KEY = 'multiscratch_teams_v1';
    const LIKED_KEY = 'multiscratch_liked_v1';
    const VOTED_JAMS_KEY = 'multiscratch_voted_jams_v1';

    const state = {
        theme: 'light',
        isHandlingPopState: false,
        profile: {
            displayName: '',
            avatar: 'preset:cat',
            defaultRole: 'editor',
            allowNonScratch: false,
            autoFullscreenEditor: false,
            theme: 'light'
        },
        joinedTeams: [], // [{ teamId, teamToken, teamName, teamIcon, role, memberKey }]
        activeTeamId: null,
        activeTeamDetails: null,
        portalSection: 'create',

        // Workspace session
        token: null,
        project: null,
        member: null,
        clientId: null,
        lastEventId: 0,
        clients: [],
        groupTest: { active: false, startedBy: null, startedAt: null, revision: null },
        soloTesting: false,
        chat: [],
        activity: [],
        unreadChat: 0,
        drawerOpen: false,
        drawerTab: 'activity',
        bridgeReady: false,
        roomInitialized: false,
        bridgeInitSentForProjectId: null,
        ws: null,
        pollTimer: null,
        pollInFlight: false,
        liveHttpInFlight: false,
        pendingLiveCursor: null,
        pendingLiveDrag: null,
        reconnectTimer: null,
        reconnectDelay: 1000,
        groupTimerInterval: null,
        inviteCodeFromUrl: null,
        createdModalData: null,
        extensionCatalog: null,
        extensionCatalogPromise: null,

        // Community & Modals
        notifications: [],
        unreadNotifications: 0,
        notifTimer: null,
        spaceSource: 'multiscratch',
        spaceCategory: 'All',
        spaceSort: 'popular',
        spaceQuery: '',
        spaceProjects: [],
        spaceScratchOffset: 0,
        spaceScratchHasMore: false,
        spaceSeeInside: false,
        currentSpaceProject: null, // normalized { source: 'space'|'scratch', ... }
        activeTemplatesTab: 'builtin',
        templateCategory: 'All',
        testingBuiltinTemplate: null,
        jamsStatus: 'all',
        jamsQuery: '',
        jamsList: [],
        currentJam: null,
        teamsDirectory: [],
        reactionsMap: {},

        // Scratch Explorer & Preview Player
        scratchMode: 'popular',
        scratchCategory: '*',
        scratchQuery: '',
        scratchOffset: 0,
        scratchHasMore: false,
        scratchItems: [],
        testingScratchItem: null,
        scratchPreviewLoaded: false,
        scratchSeeInside: false,
        scratchPreviewLoadTarget: null,
        spacePreviewLoadTarget: null,
        pendingRemix: null,
        pendingExportCallback: null,
        pendingStageThumbCallback: null,

        // Icon picker selections
        createTeamIcon: 'team:rocket',
        editTeamIcon: 'team:rocket',
        editingProfileAvatar: 'preset:cat',
        publishThumbDataUrl: null,
        turbowarp: { enabled: false, fps60: true, turboMode: false, removeLimits: true }
    };

    const $ = id => document.getElementById(id);

    function showToast(message, kind = 'info') {
        const container = $('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        el.className = `toast ${kind}`;
        el.textContent = message;
        container.appendChild(el);
        setTimeout(() => {
            el.remove();
        }, 4200);
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatTime(ts) {
        if (!ts) return '';
        return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function formatDuration(ms) {
        const total = Math.max(0, Math.floor(ms / 1000));
        const m = String(Math.floor(total / 60)).padStart(2, '0');
        const s = String(total % 60).padStart(2, '0');
        return `${m}:${s}`;
    }

    function formatCountdown(endsAt, status) {
        if (status === 'ended') return 'Ended';
        const diff = endsAt - Date.now();
        if (diff <= 0) return status === 'upcoming' ? 'Starting soon' : 'Ended';
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        if (days > 0) return `${days}d ${hours}h left`;
        const mins = Math.floor((diff % 3600000) / 60000);
        return `${hours}h ${mins}m left`;
    }

    function getInitials(name) {
        const parts = String(name || '?').trim().split(/\s+/);
        if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
        return String(name || '?').slice(0, 2).toUpperCase();
    }

    function readJsonStorage(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function writeJsonStorage(key, val) {
        try {
            localStorage.setItem(key, JSON.stringify(val));
        } catch {
            // ignore quota errors
        }
    }

    function buildAppUrl(subPath = '', query = null) {
        const cleanSub = String(subPath || '').replace(/^\/+/, '');
        const isPlainWp = window.location.search.includes('multiscratch_app=1');
        const base = isPlainWp
            ? window.location.pathname
            : (cleanSub ? `${APP_BASE}/${cleanSub}` : `${APP_BASE}/`);
        const u = new URL(base, window.location.origin);
        if (isPlainWp) {
            u.searchParams.set('multiscratch_app', '1');
            if (cleanSub) u.searchParams.set('route', cleanSub);
        }
        if (query && typeof query === 'object') {
            for (const [k, v] of Object.entries(query)) {
                if (v !== undefined && v !== null && String(v) !== '') {
                    u.searchParams.set(k, String(v));
                }
            }
        }
        return u.toString();
    }

    function navigateUrl(subPath = '', { query = null, replace = false, title = null } = {}) {
        if (title) {
            document.title = title;
        }
        if (state.isHandlingPopState) return;
        const target = buildAppUrl(subPath, query);
        const current = window.location.href;
        if (target === current) return;
        try {
            if (replace) history.replaceState(null, '', target);
            else history.pushState(null, '', target);
        } catch {
            // ignore pushState errors
        }
    }

    function parseCurrentRoute() {
        const params = new URLSearchParams(window.location.search);
        const inviteQ = params.get('invite');
        const teamQ = params.get('team');
        const spaceQ = params.get('space');
        const jamQ = params.get('jam');

        let sub = params.get('route') || '';
        if (!sub) {
            const path = window.location.pathname || '/';
            if (path === APP_BASE || path === `${APP_BASE}/`) {
                sub = '';
            } else if (path.startsWith(`${APP_BASE}/`)) {
                sub = path.slice(APP_BASE.length + 1);
            } else {
                sub = path.replace(/^\/+/, '');
                if (sub === 'multiscratch') sub = '';
                else if (sub.startsWith('multiscratch/')) sub = sub.slice('multiscratch/'.length);
            }
        }
        sub = String(sub || '').replace(/^\/+|\/+$/g, '');
        const segs = sub ? sub.split('/').map(s => {
            try { return decodeURIComponent(s); } catch { return s; }
        }) : [];

        if (segs.length === 0) {
            if (inviteQ) return { route: 'invite', id: inviteQ.trim().toUpperCase(), params };
            if (teamQ) return { route: 'teams', joinCode: teamQ.trim().toUpperCase(), params };
            if (spaceQ) return { route: 'project', id: spaceQ.trim(), params };
            if (jamQ) return { route: 'jam', id: jamQ.trim(), params };
            return { route: 'home', params };
        }

        const head = (segs[0] || '').toLowerCase();
        const second = segs[1] || null;
        if (head === 'maker') return { route: 'maker', preset: params.get('preset') || second || null, params };
        if (head === 'editor') return { route: 'editor', id: second, params };
        if (head === 'projects' || head === 'space') {
            return second ? { route: 'project', id: second, params } : { route: 'projects', params };
        }
        if (head === 'scratch') {
            return second ? { route: 'scratch', id: second, params } : { route: 'explore', params };
        }
        if (head === 'explore') return { route: 'explore', params };
        if (head === 'jams') {
            return second ? { route: 'jam', id: second, params } : { route: 'jams', params };
        }
        if (head === 'teams') return { route: 'teams', id: second, joinCode: params.get('join') || teamQ || null, params };
        if (head === 'wiki') return { route: 'wiki', params };
        if (head === 'invite') return { route: 'invite', id: (second || inviteQ || '').trim().toUpperCase(), params };
        return { route: 'home', params };
    }

    function buildInviteUrl(code) {
        return buildAppUrl(`invite/${encodeURIComponent(code)}`);
    }

    function buildTeamInviteUrl(code) {
        return buildAppUrl('teams', { join: code });
    }

    function buildSpaceUrl(projectId) {
        return buildAppUrl(`projects/${encodeURIComponent(projectId)}`);
    }

    function buildScratchShareUrl(scratchId) {
        return buildAppUrl(`scratch/${encodeURIComponent(scratchId)}`);
    }

    function buildJamShareUrl(jamId) {
        return buildAppUrl(`jams/${encodeURIComponent(jamId)}`);
    }

    function buildPlayerEditorUrl() {
        const u = new URL(CONFIG.editorUrl, window.location.origin);
        u.searchParams.set('player', '1');
        return u.toString();
    }

    let makerStudio = null;
    function syncMakerTopbar(st) {
        if (!st) return;
        if ($('maker-preset-select') && st.presetId) {
            $('maker-preset-select').value = st.presetId;
        }
        if ($('maker-camera-select') && st.cameraMode) {
            $('maker-camera-select').value = st.cameraMode;
        }
        if ($('maker-room-input') && st.room) {
            $('maker-room-input').value = st.room;
        }
        if ($('maker-players-pill')) {
            const n = Number(st.playersOnline || 1);
            $('maker-players-pill').textContent = `${n} online`;
        }
        if ($('btn-maker-toggle-3d')) {
            $('btn-maker-toggle-3d').textContent = st.showGrid ? 'Grid: ON' : 'Grid: OFF';
        }
        if ($('btn-maker-play')) $('btn-maker-play').disabled = st.mode === 'play';
        if ($('btn-maker-stop')) $('btn-maker-stop').disabled = st.mode !== 'play';
    }

    function openMakerStudio(options = {}) {
        const { updateUrl = true, preset = null } = options || {};
        if (state.token) {
            leaveWorkspace({ updateUrl: false });
        }
        closeAllModals(false);
        $('portal-view').classList.add('hidden');
        $('workspace-view').classList.add('hidden');
        $('maker-view').classList.remove('hidden');

        if (updateUrl) {
            navigateUrl('maker', { title: 'Maker 3D Studio — MultiScratch' });
        }

        const root = $('maker-studio-root');
        if (!makerStudio && window.MultiScratchMakerEngine && root) {
            makerStudio = window.MultiScratchMakerEngine.mountStudio(root, {
                onStateChange: syncMakerTopbar,
                getPlayerName: () => state.profile.displayName || 'MakerPlayer'
            });
        }
        if (makerStudio && preset) {
            makerStudio.loadPreset(preset);
        }
    }

    function closeMakerStudio(options = {}) {
        const { updateUrl = true } = options || {};
        if (makerStudio) makerStudio.stop();
        $('maker-view').classList.add('hidden');
        $('portal-view').classList.remove('hidden');
        if (updateUrl) {
            switchPortalSection(state.portalSection || 'create', { updateUrl: true });
        }
    }

    function getPreviewBaseHeaders() {
        return {};
    }

    function saveRecentProject(projectName, displayName) {
        const list = readJsonStorage(RECENT_KEY, []);
        const filtered = list.filter(item => item.projectName.toLowerCase() !== projectName.toLowerCase());
        filtered.unshift({ projectName, displayName, at: Date.now() });
        writeJsonStorage(RECENT_KEY, filtered.slice(0, 8));
        renderRecentProjects();
    }

    function saveOwnerToken(projectName, ownerToken) {
        if (!ownerToken) return;
        const map = readJsonStorage(OWNER_TOKENS_KEY, {});
        map[projectName.trim().toLowerCase()] = ownerToken;
        writeJsonStorage(OWNER_TOKENS_KEY, map);
    }

    function getSavedOwnerToken(projectName) {
        const map = readJsonStorage(OWNER_TOKENS_KEY, {});
        return map[String(projectName || '').trim().toLowerCase()] || null;
    }

    function getActiveTeamEntry() {
        if (!state.activeTeamId) return null;
        return state.joinedTeams.find(t => t.teamId === state.activeTeamId) || null;
    }

    function persistTeamsState() {
        writeJsonStorage(TEAMS_KEY, {
            activeTeamId: state.activeTeamId,
            joinedTeams: state.joinedTeams
        });
    }

    function addOrUpdateJoinedTeam(teamPayload) {
        if (!teamPayload || !teamPayload.team || !teamPayload.teamToken) return;
        const t = teamPayload.team;
        const m = teamPayload.member || {};
        const entry = {
            teamId: t.id,
            teamToken: teamPayload.teamToken,
            teamName: t.name,
            teamIcon: t.icon || 'team:rocket',
            role: m.role || 'member',
            memberKey: m.memberKey || '',
            displayName: m.displayName || state.profile.displayName || ''
        };
        const idx = state.joinedTeams.findIndex(x => x.teamId === t.id);
        if (idx >= 0) state.joinedTeams[idx] = entry;
        else state.joinedTeams.unshift(entry);
        state.activeTeamId = t.id;
        persistTeamsState();
        if (m.displayName && !state.profile.displayName) {
            state.profile.displayName = m.displayName;
            writeJsonStorage(PROFILE_KEY, state.profile);
        }
        renderIdentityControls();
        refreshNotifications();
    }

    function getVoterKey() {
        const name = (state.member && state.member.displayName) || state.profile.displayName || 'guest';
        return String(name).trim().toLowerCase() || 'guest';
    }

    function apiFetch(url, options = {}) {
        const headers = Object.assign({}, options.headers || {});
        if (state.token) {
            if (!headers.Authorization) headers.Authorization = `Bearer ${state.token}`;
            if (!headers['X-MultiScratch-Token']) headers['X-MultiScratch-Token'] = state.token;
        }
        const activeTeam = getActiveTeamEntry();
        if (activeTeam && activeTeam.teamToken && !headers['X-MultiScratch-Team-Token']) {
            headers['X-MultiScratch-Team-Token'] = activeTeam.teamToken;
        }
        if (state.joinedTeams.length > 0 && !headers['X-MultiScratch-Team-Tokens']) {
            headers['X-MultiScratch-Team-Tokens'] = state.joinedTeams.map(t => t.teamToken).filter(Boolean).join(',');
        }
        return fetch(url, Object.assign({}, options, { headers })).then(async resp => {
            const contentType = resp.headers.get('content-type') || '';
            const data = contentType.includes('application/json') ? await resp.json() : null;
            if (!resp.ok) {
                throw new Error((data && data.error) || `Request failed (${resp.status})`);
            }
            return data;
        });
    }

    // --- THEME ---
    function syncThemeToAllFrames() {
        const msg = { type: 'host:theme', theme: state.theme };
        postToBridge(msg);
        ['space-player-frame', 'scratch-player-frame'].forEach(fid => {
            postToIframe($(fid), msg, window.location.origin);
        });
    }

    function applyTheme(theme, persistProfile = true) {
        state.theme = theme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', state.theme);
        writeJsonStorage(THEME_KEY, state.theme);
        if (persistProfile) {
            state.profile.theme = state.theme;
            writeJsonStorage(PROFILE_KEY, state.profile);
        }
        const moonSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
        const sunSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
        const iconHtml = state.theme === 'light' ? moonSvg : sunSvg;
        if ($('btn-theme-toggle')) $('btn-theme-toggle').innerHTML = iconHtml;
        if ($('btn-ws-theme')) $('btn-ws-theme').innerHTML = iconHtml;
        if ($('profile-theme')) $('profile-theme').value = state.theme;
        syncThemeToAllFrames();
    }

    function toggleTheme() {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    }

    // --- IDENTITY & PROFILE PICTURE ---
    function syncProfileToForms(force = false) {
        const name = state.profile.displayName || '';
        if (name) {
            ['create-owner-name', 'join-display-name', 'invite-display-name', 'jam-create-host', 'team-create-owner', 'team-join-display', 'remix-owner-name', 'profile-display-name']
                .forEach(id => {
                    const el = $(id);
                    if (el && (force || !el.value)) el.value = name;
                });
        }
        if ($('create-default-role') && ['editor', 'tester', 'viewer'].includes(state.profile.defaultRole)) {
            $('create-default-role').value = state.profile.defaultRole;
        }
        if ($('create-non-scratch')) {
            $('create-non-scratch').checked = Boolean(state.profile.allowNonScratch);
        }
        if ($('profile-default-role') && ['editor', 'tester', 'viewer'].includes(state.profile.defaultRole)) {
            $('profile-default-role').value = state.profile.defaultRole;
        }
        if ($('profile-default-non-scratch')) {
            $('profile-default-non-scratch').checked = Boolean(state.profile.allowNonScratch);
        }
        if ($('profile-auto-fullscreen')) {
            $('profile-auto-fullscreen').checked = Boolean(state.profile.autoFullscreenEditor);
        }
        if ($('profile-theme')) {
            $('profile-theme').value = state.theme;
        }
    }

    function syncDefaultNameInputs(force = false) {
        syncProfileToForms(force);
    }

    function saveProfilePatch(patch = {}, forceForms = false) {
        let changed = false;
        if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
            const clean = patch.displayName.trim().slice(0, 32);
            if (state.profile.displayName !== clean) {
                state.profile.displayName = clean;
                changed = true;
            }
        }
        if (typeof patch.avatar === 'string' && patch.avatar) {
            if (state.profile.avatar !== patch.avatar) {
                state.profile.avatar = patch.avatar;
                changed = true;
            }
        }
        if (typeof patch.defaultRole === 'string' && ['editor', 'tester', 'viewer'].includes(patch.defaultRole)) {
            if (state.profile.defaultRole !== patch.defaultRole) {
                state.profile.defaultRole = patch.defaultRole;
                changed = true;
            }
        }
        if (typeof patch.allowNonScratch === 'boolean') {
            if (state.profile.allowNonScratch !== patch.allowNonScratch) {
                state.profile.allowNonScratch = patch.allowNonScratch;
                changed = true;
            }
        }
        if (typeof patch.theme === 'string' && (patch.theme === 'dark' || patch.theme === 'light')) {
            if (state.profile.theme !== patch.theme) {
                state.profile.theme = patch.theme;
                changed = true;
            }
        }
        if (changed) {
            writeJsonStorage(PROFILE_KEY, state.profile);
            renderIdentityControls();
            syncProfileToForms(forceForms);
        }
    }

    function renderIdentityControls() {
        const prof = state.profile;
        $('header-profile-avatar-slot').innerHTML = Avatars.renderAvatarHtml(prof.avatar, prof.displayName || 'You', '#4f8cff', 'ms-av-xs');
        $('header-profile-name').textContent = prof.displayName ? prof.displayName : 'Set Profile';

        const activeTeam = getActiveTeamEntry();
        if (activeTeam) {
            $('header-team-icon-slot').innerHTML = Avatars.renderTeamIconHtml(activeTeam.teamIcon, activeTeam.teamName, 'ms-team-xs');
            $('header-team-name').textContent = activeTeam.teamName;
            $('create-team-banner').classList.remove('hidden');
            $('create-no-team-hint').classList.add('hidden');
            $('create-team-icon-slot').innerHTML = Avatars.renderTeamIconHtml(activeTeam.teamIcon, activeTeam.teamName, 'ms-team-sm');
            $('create-team-banner-name').textContent = `Team: ${activeTeam.teamName}`;
            $('remix-auto-invite-wrap').classList.remove('hidden');
            $('remix-auto-invite-label').textContent = `Auto-invite & notify my Team "${activeTeam.teamName}"`;
        } else {
            $('header-team-icon-slot').innerHTML = '<span style="font-size:14px;">🛡️</span>';
            $('header-team-name').textContent = 'No Team';
            $('create-team-banner').classList.add('hidden');
            $('create-no-team-hint').classList.remove('hidden');
            $('remix-auto-invite-wrap').classList.add('hidden');
        }
        syncProfileToForms(false);
    }

    function renderPickerGrid(containerId, items, selectedId, isTeamIcon, onSelect) {
        const container = $(containerId);
        container.innerHTML = '';
        for (const item of items) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `picker-option${item.id === selectedId ? ' selected' : ''}`;
            btn.title = item.label;
            btn.innerHTML = isTeamIcon
                ? Avatars.renderTeamIconHtml(item.id, item.label, 'ms-team-sm')
                : Avatars.renderAvatarHtml(item.id, item.label, item.bg, 'ms-av-sm');
            btn.addEventListener('click', () => {
                onSelect(item.id);
                renderPickerGrid(containerId, items, item.id, isTeamIcon, onSelect);
            });
            container.appendChild(btn);
        }
    }

    function openProfileModal() {
        state.editingProfileAvatar = state.profile.avatar || 'preset:cat';
        $('profile-display-name').value = state.profile.displayName || '';
        if ($('profile-default-role')) $('profile-default-role').value = state.profile.defaultRole || 'editor';
        if ($('profile-default-non-scratch')) $('profile-default-non-scratch').checked = Boolean(state.profile.allowNonScratch);
        if ($('profile-auto-fullscreen')) $('profile-auto-fullscreen').checked = Boolean(state.profile.autoFullscreenEditor);
        if ($('profile-theme')) $('profile-theme').value = state.theme || 'dark';
        $('profile-current-preview').innerHTML = Avatars.renderAvatarHtml(state.editingProfileAvatar, state.profile.displayName || 'You', '#4f8cff', 'ms-av-lg');
        renderPickerGrid('profile-avatar-picker', Avatars.PRESET_AVATARS, state.editingProfileAvatar, false, id => {
            state.editingProfileAvatar = id;
            $('profile-current-preview').innerHTML = Avatars.renderAvatarHtml(id, $('profile-display-name').value || 'You', '#4f8cff', 'ms-av-lg');
        });
        openModal('modal-profile');
    }

    // --- RECENT PROJECTS ---
    function renderRecentProjects() {
        const list = readJsonStorage(RECENT_KEY, []);
        const box = $('recent-projects-box');
        const container = $('recent-projects-list');
        container.innerHTML = '';
        if (!list.length) {
            box.classList.add('hidden');
            return;
        }
        box.classList.remove('hidden');
        for (const item of list) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'recent-chip';
            btn.textContent = `${item.projectName} (${item.displayName})`;
            btn.addEventListener('click', () => {
                switchAuthTab('join');
                $('join-project-name').value = item.projectName;
                $('join-display-name').value = item.displayName;
                $('join-password').focus();
            });
            container.appendChild(btn);
        }
    }

    function switchAuthTab(tab) {
        const isJoin = tab === 'join';
        $('tab-join').classList.toggle('active', isJoin);
        $('tab-create').classList.toggle('active', !isJoin);
        $('join-form').classList.toggle('hidden', !isJoin);
        $('create-form').classList.toggle('hidden', isJoin);
        $('join-error').classList.add('hidden');
        $('create-error').classList.add('hidden');
    }

    function getSpaceSearchQueryParams() {
        const q = {};
        if (state.spaceQuery) q.q = state.spaceQuery;
        if (state.spaceCategory && state.spaceCategory !== 'All') q.category = state.spaceCategory;
        if (state.spaceSort && state.spaceSort !== 'popular') q.sort = state.spaceSort;
        return q;
    }

    function switchPortalSection(section, options = {}) {
        const { updateUrl = true } = options || {};
        if ($('maker-view')) $('maker-view').classList.add('hidden');
        if (!state.token && $('portal-view')) $('portal-view').classList.remove('hidden');
        state.portalSection = section;
        ['create', 'space', 'jams', 'teams', 'wiki'].forEach(s => {
            $(`nav-${s}`).classList.toggle('active', s === section);
            $(`section-${s}`).classList.toggle('hidden', s !== section);
        });
        if (updateUrl) {
            if (section === 'space') {
                navigateUrl('projects', { query: getSpaceSearchQueryParams(), title: 'Projects — MultiScratch' });
            } else if (section === 'jams') {
                navigateUrl('jams', { title: 'Game Jams — MultiScratch' });
            } else if (section === 'teams') {
                navigateUrl('teams', { title: 'Teams — MultiScratch' });
            } else if (section === 'wiki') {
                navigateUrl('wiki', { title: 'Wiki — MultiScratch' });
            } else {
                navigateUrl('', { title: 'MultiScratch — Create & Collaborate Live' });
            }
        }
        if (section === 'space') loadSpaceProjects(false, { syncUrl: false });
        else if (section === 'jams') loadJams();
        else if (section === 'teams') loadTeamsSection();
    }

    // --- NOTIFICATIONS ---
    function renderNotificationBadges() {
        const count = state.unreadNotifications;
        [$('notif-unread-badge'), $('ws-notif-badge')].forEach(el => {
            if (!el) return;
            el.textContent = String(count);
            el.classList.toggle('hidden', count <= 0);
        });
    }

    function renderNotificationsPopover() {
        const list = $('notifications-list');
        list.innerHTML = '';
        if (state.joinedTeams.length === 0) {
            list.innerHTML = '<div class="muted-text" style="padding:10px;">Join or create a Team to get instant notifications whenever teammates create, remix, or publish projects!</div>';
            return;
        }
        if (state.notifications.length === 0) {
            list.innerHTML = '<div class="muted-text" style="padding:10px;">No notifications yet.</div>';
            return;
        }
        for (const n of state.notifications) {
            const card = document.createElement('div');
            card.className = `notif-item${n.read ? '' : ' unread'}`;
            card.innerHTML = `
                <div class="notif-item-head">
                    ${n.actorAvatar ? Avatars.renderAvatarHtml(n.actorAvatar, n.actorName, '#4f8cff', 'ms-av-xs') : ''}
                    <div style="flex:1;min-width:0;">
                        <strong>${escapeHtml(n.title)}</strong>
                        <div class="small-muted">${escapeHtml(n.teamName || '')} &middot; ${escapeHtml(formatTime(n.createdAt))}</div>
                    </div>
                </div>
                <div>${escapeHtml(n.message)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;" class="notif-actions"></div>
            `;
            const act = card.querySelector('.notif-actions');
            if (n.inviteCode) {
                const openBtn = document.createElement('button');
                openBtn.type = 'button';
                openBtn.className = 'btn btn-xs btn-primary';
                openBtn.textContent = 'Open Project Now';
                openBtn.addEventListener('click', () => {
                    $('notifications-popover').classList.add('hidden');
                    joinProjectFromNotificationInvite(n.inviteCode);
                });
                act.appendChild(openBtn);
            } else if (n.type === 'project_published' && n.projectId) {
                const playBtn = document.createElement('button');
                playBtn.type = 'button';
                playBtn.className = 'btn btn-xs btn-secondary';
                playBtn.textContent = 'Play in Project Space';
                playBtn.addEventListener('click', () => {
                    $('notifications-popover').classList.add('hidden');
                    if (state.token) leaveWorkspace();
                    switchPortalSection('space');
                    openSpacePlayerModal(n.projectId);
                });
                act.appendChild(playBtn);
            } else if (n.jamId) {
                const jamBtn = document.createElement('button');
                jamBtn.type = 'button';
                jamBtn.className = 'btn btn-xs btn-accent';
                jamBtn.textContent = 'View Game Jam';
                jamBtn.addEventListener('click', () => {
                    $('notifications-popover').classList.add('hidden');
                    if (state.token) leaveWorkspace();
                    switchPortalSection('jams');
                    openJamDetailModal(n.jamId);
                });
                act.appendChild(jamBtn);
            }
            list.appendChild(card);
        }
    }

    async function refreshNotifications() {
        if (state.joinedTeams.length === 0) {
            state.notifications = [];
            state.unreadNotifications = 0;
            renderNotificationBadges();
            return;
        }
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/notifications?_t=${Date.now()}`);
            state.notifications = data.items || [];
            state.unreadNotifications = data.unreadCount || 0;
            renderNotificationBadges();
            if (!$('notifications-popover').classList.contains('hidden')) {
                renderNotificationsPopover();
            }
        } catch {
            // silent poll failure
        }
    }

    async function joinProjectFromNotificationInvite(inviteCode) {
        const displayName = state.profile.displayName || (getActiveTeamEntry() && getActiveTeamEntry().displayName) || window.prompt('Enter your display name to join this project:');
        if (!displayName || !displayName.trim()) return;
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/invites/${encodeURIComponent(inviteCode)}/join`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    displayName: displayName.trim(),
                    avatar: state.profile.avatar
                })
            });
            enterWorkspace(data);
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    // --- INSTANT LIVE MESH (BroadcastChannel + WebRTC DataChannel) ---
    let liveMesh = null;
    if (window.MultiScratchLiveMesh) {
        liveMesh = window.MultiScratchLiveMesh({
            getProjectId: () => state.project && state.project.id,
            getMyClientId: () => state.clientId,
            getMyProfile: () => ({
                displayName: (state.member && state.member.displayName) || state.profile.displayName || 'Collaborator',
                color: (state.member && state.member.color) || '#4C97FF',
                avatar: (state.member && state.member.avatar) || state.profile.avatar || 'preset:cat'
            }),
            sendSignal: (targetClientId, signalType, data) => {
                sendRealtime({ type: 'live:signal', targetClientId, signalType, data });
            },
            onCursor: msg => {
                postToBridge(Object.assign({ type: 'bridge:remote-cursor', fast: true }, msg));
            },
            onBlockDrag: msg => {
                postToBridge(Object.assign({ type: 'bridge:remote-block-drag', fast: true }, msg));
            },
            onSyncPoke: () => {
                if (CONFIG.transport === 'poll' && state.token && state.project && state.clientId && !state.pollInFlight) {
                    if (state.pollTimer) {
                        clearTimeout(state.pollTimer);
                        state.pollTimer = null;
                    }
                    pollOnce();
                }
            },
            onTransportChange: () => {
                if (CONFIG.transport === 'poll' && state.token && state.project) {
                    scheduleNextPoll();
                }
            }
        });
    }

    // --- SAFETY & CHAT HELPERS ---
    function isChatAllowed() {
        return Boolean(state.project && state.project.allowChat);
    }

    function validateSafetyFields(boxEl, pairs) {
        if (!Safety) return true;
        const res = Safety.checkFields(pairs);
        if (!res.ok) {
            Safety.renderWordBox(boxEl, res);
            showToast(res.message, 'error');
            return false;
        }
        Safety.renderWordBox(boxEl, { ok: true });
        return true;
    }

    // --- WORKSPACE CORE ---
    function postToIframe(frame, msg, fallbackOrigin = EDITOR_ORIGIN) {
        if (!frame || !frame.contentWindow) return;
        const sandboxAttr = frame.getAttribute('sandbox');
        const isOpaqueSandbox = sandboxAttr !== null && !String(sandboxAttr).includes('allow-same-origin');
        frame.contentWindow.postMessage(msg, isOpaqueSandbox ? '*' : (fallbackOrigin || window.location.origin));
    }

    function postToBridge(msg) {
        postToIframe($('xcratch-frame'), msg, EDITOR_ORIGIN);
    }

    function setWorkspaceFullscreen(enabled, tryNative = false) {
        const on = Boolean(enabled);
        const wsView = $('workspace-view');
        if (wsView) wsView.classList.toggle('ms-immersive-fs', on);
        document.documentElement.classList.toggle('ms-editor-fullscreen-active', on);
        if (document.body) document.body.classList.toggle('ms-editor-fullscreen-active', on);
        if ($('btn-ws-fullscreen')) $('btn-ws-fullscreen').classList.toggle('active', on);
        if (on && tryNative && document.documentElement.requestFullscreen && !document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else if (!on && document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
        }
    }

    function enterWorkspace(sessionData, createdMeta = null) {
        state.token = sessionData.token;
        state.project = sessionData.project;
        state.member = sessionData.member;
        state.soloTesting = false;
        state.bridgeReady = false;
        state.roomInitialized = false;
        state.bridgeInitSentForProjectId = null;
        state.chat = [];
        state.activity = [];
        state.clients = [];
        state.drawerTab = isChatAllowed() ? 'chat' : 'activity';

        writeJsonStorage(ACTIVE_SESSION_KEY, {
            token: state.token,
            projectId: state.project.id
        });
        saveRecentProject(state.project.name, state.member.displayName);
        saveProfilePatch({
            displayName: state.member.displayName,
            defaultRole: state.member.role === 'owner' ? state.project.defaultRole : undefined,
            allowNonScratch: state.member.role === 'owner' ? Boolean(state.project.allowNonScratch) : undefined
        }, false);

        closeAllModals(false);
        navigateUrl(`editor/${encodeURIComponent(state.project.id)}`, {
            title: `${state.project.name} — MultiScratch Editor`
        });
        $('portal-view').classList.add('hidden');
        $('workspace-view').classList.remove('hidden');
        $('xcratch-loading-overlay').classList.remove('hidden');
        $('xcratch-loading-text').textContent = 'Loading Xcratch Editor & Syncing Project...';

        renderWorkspaceHeader();
        renderDrawer();

        $('xcratch-frame').src = CONFIG.editorUrl;
        connectRealtime();
        setWorkspaceFullscreen(Boolean(state.profile.autoFullscreenEditor), true);

        if (createdMeta) {
            state.createdModalData = createdMeta;
            $('created-proj-name').textContent = state.project.name;
            $('created-owner-pin').textContent = createdMeta.ownerPin;
            openModal('modal-created');
        }
    }

    function leaveWorkspace(message = null) {
        disconnectRealtime(true);
        if (state.groupTimerInterval) {
            clearInterval(state.groupTimerInterval);
            state.groupTimerInterval = null;
        }
        localStorage.removeItem(ACTIVE_SESSION_KEY);
        state.token = null;
        state.project = null;
        state.member = null;
        state.clientId = null;
        state.lastEventId = 0;
        state.bridgeReady = false;
        state.roomInitialized = false;
        state.bridgeInitSentForProjectId = null;
        state.groupTest = { active: false, startedBy: null, startedAt: null, revision: null };
        state.soloTesting = false;
        state.turbowarp.enabled = false;
        renderTurboWarpControls();
        $('xcratch-frame').src = 'about:blank';
        $('workspace-view').classList.add('hidden');
        setWorkspaceFullscreen(false, false);
        $('portal-view').classList.remove('hidden');
        closeAllModals(false);
        navigateUrl('', { title: 'MultiScratch — Create & Collaborate Live' });
        if (message) showToast(message, 'error');
    }

    function setSyncBadge(status, label) {
        const badge = $('ws-sync-badge');
        badge.className = `sync-badge ${status}`;
        badge.textContent = label;
    }

    function isLocalPrivateHost() {
        const host = String(window.location.hostname || '').toLowerCase();
        return ['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host) || host.endsWith('.local');
    }

    function buildCurrentProjectSb3AbsoluteUrl() {
        if (!state.project || !state.token) return '';
        const rel = `${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/sb3?token=${encodeURIComponent(state.token)}&r=${Date.now()}`;
        return new URL(rel, window.location.origin).toString();
    }

    function buildTurboWarpPlayerUrl(embed = true) {
        const fps = $('tw-opt-60fps') && $('tw-opt-60fps').checked ? '60' : '30';
        const turbo = Boolean($('tw-opt-turbo') && $('tw-opt-turbo').checked);
        const clones = $('tw-opt-limits') && $('tw-opt-limits').checked ? 'Infinity' : '300';
        const base = `https://turbowarp.org/${embed ? 'embed' : 'editor'}?fps=${fps}&hqpen&offscreen&clones=${encodeURIComponent(clones)}${turbo ? '&turbo' : ''}`;
        if (!isLocalPrivateHost() && state.project && state.token) {
            return `${base}&project_url=${encodeURIComponent(buildCurrentProjectSb3AbsoluteUrl())}`;
        }
        return base;
    }

    function renderTurboWarpControls() {
        const tw = state.turbowarp || { enabled: false, fps60: true, turboMode: false, removeLimits: true };
        const btn = $('btn-turbowarp-run');
        const label = $('btn-turbowarp-label');
        const pill = $('tw-inline-status');
        if (btn) btn.classList.toggle('active', Boolean(tw.enabled));
        if (label) label.textContent = tw.enabled ? 'TurboWarp ON' : 'TurboWarp';
        if (pill) {
            pill.classList.toggle('active', Boolean(tw.enabled));
            if (tw.enabled) {
                const parts = [];
                parts.push(tw.fps60 ? '60 FPS' : '30 FPS');
                if (tw.turboMode) parts.push('Turbo');
                if (tw.removeLimits) parts.push('No Limits');
                pill.textContent = `Active (${parts.join(' · ')})`;
            } else {
                pill.textContent = 'Standard (30 FPS)';
            }
        }
        if ($('tw-opt-60fps')) $('tw-opt-60fps').checked = tw.enabled ? Boolean(tw.fps60) : true;
        if ($('tw-opt-turbo')) $('tw-opt-turbo').checked = Boolean(tw.turboMode);
        if ($('tw-opt-limits')) $('tw-opt-limits').checked = tw.enabled ? Boolean(tw.removeLimits) : true;
    }

    function applyInlineTurboWarp(enabled) {
        if (enabled) {
            state.turbowarp = {
                enabled: true,
                fps60: Boolean($('tw-opt-60fps') && $('tw-opt-60fps').checked),
                turboMode: Boolean($('tw-opt-turbo') && $('tw-opt-turbo').checked),
                removeLimits: Boolean($('tw-opt-limits') && $('tw-opt-limits').checked)
            };
        } else {
            state.turbowarp = {
                enabled: false,
                fps60: false,
                turboMode: false,
                removeLimits: false
            };
        }
        renderTurboWarpControls();
        postToBridge({
            type: 'host:set-turbowarp-mode',
            enabled: state.turbowarp.enabled,
            fps60: state.turbowarp.fps60,
            turboMode: state.turbowarp.turboMode,
            removeLimits: state.turbowarp.removeLimits
        });
    }

    function loadTurboWarpEmbed() {
        const note = $('tw-localhost-note');
        const wrap = $('tw-embed-wrap');
        const frame = $('tw-embed-frame');
        if (isLocalPrivateHost()) {
            if (note) note.classList.remove('hidden');
            if (wrap) wrap.classList.add('hidden');
            if (frame && frame.src !== 'about:blank') frame.src = 'about:blank';
            showToast('Use Built-in 60 FPS Boost or Download .sb3 on localhost.', 'info');
            return;
        }
        if (note) note.classList.add('hidden');
        if (wrap) wrap.classList.remove('hidden');
        if (frame) frame.src = buildTurboWarpPlayerUrl(true);
    }

    function openTurboWarpModal() {
        if (!state.project || !state.token) return;
        renderTurboWarpControls();
        if (isLocalPrivateHost()) {
            if ($('tw-localhost-note')) $('tw-localhost-note').classList.remove('hidden');
            if ($('tw-embed-wrap')) $('tw-embed-wrap').classList.add('hidden');
        } else {
            if ($('tw-localhost-note')) $('tw-localhost-note').classList.add('hidden');
        }
        openModal('modal-turbowarp');
        if (!isLocalPrivateHost()) {
            loadTurboWarpEmbed();
        }
    }

    function renderWorkspaceHeader() {
        if (!state.project || !state.member) return;
        const isOwner = state.member.role === 'owner';
        const isEditor = isOwner || state.member.role === 'editor';

        $('ws-project-name').textContent = state.project.name;
        const roleBadge = $('ws-role-badge');
        roleBadge.textContent = state.member.role;
        roleBadge.className = `role-badge role-${state.member.role}`;

        const wsTeamBadge = $('ws-team-badge');
        if (state.project.teamName) {
            wsTeamBadge.classList.remove('hidden');
            wsTeamBadge.innerHTML = `${Avatars.renderTeamIconHtml(state.project.teamIcon, state.project.teamName, 'ms-team-xs')}<span>${escapeHtml(state.project.teamName)}</span>`;
        } else {
            wsTeamBadge.classList.add('hidden');
        }

        document.querySelectorAll('.owner-only').forEach(el => {
            el.classList.toggle('hidden', !isOwner);
        });

        const pubBtn = $('btn-publish-project');
        if (pubBtn) {
            const isPub = Boolean(state.project.published && state.project.published.isPublished);
            pubBtn.textContent = isPub ? 'Shared' : 'Share';
        }

        $('menu-import-sb3').classList.toggle('hidden', !isEditor);

        const soloBtn = $('btn-solo-test');
        if (state.groupTest.active) {
            soloBtn.disabled = true;
            soloBtn.textContent = 'Group Test';
        } else {
            soloBtn.disabled = false;
            soloBtn.textContent = state.soloTesting ? 'See Inside' : 'Test';
        }

        const groupBtn = $('btn-group-test');
        groupBtn.classList.toggle('hidden', !isOwner);
        if (isOwner) {
            groupBtn.textContent = state.groupTest.active ? 'End Group Test' : 'Group Test';
        }

        $('group-test-banner').classList.toggle('hidden', !state.groupTest.active);
        $('solo-test-banner').classList.toggle('hidden', state.groupTest.active || !state.soloTesting);

        const chatEnabled = isChatAllowed();
        if ($('btn-group-feedback')) {
            $('btn-group-feedback').classList.toggle('hidden', !chatEnabled);
        }
        if ($('btn-chat')) {
            $('btn-chat').title = chatEnabled ? 'Project Chat & Activity' : 'Project Activity (Chat disabled by Owner)';
            if (!chatEnabled) {
                state.unreadChat = 0;
                $('chat-unread-pill').classList.add('hidden');
            }
        }

        if (state.groupTest.active) {
            $('group-test-info').textContent = `Started by ${state.groupTest.startedBy || 'Owner'}`;
            const testingCount = state.clients.length;
            $('group-test-participants').textContent = `• ${testingCount} participant${testingCount === 1 ? '' : 's'} testing`;
            if (!state.groupTimerInterval) {
                state.groupTimerInterval = setInterval(() => {
                    if (!state.groupTest.active || !state.groupTest.startedAt) return;
                    $('group-test-timer').textContent = formatDuration(Date.now() - state.groupTest.startedAt);
                }, 1000);
            }
            if (state.groupTest.startedAt) {
                $('group-test-timer').textContent = formatDuration(Date.now() - state.groupTest.startedAt);
            }
        } else if (state.groupTimerInterval) {
            clearInterval(state.groupTimerInterval);
            state.groupTimerInterval = null;
        }

        renderPresenceStrip();
    }

    function renderPresenceStrip() {
        const strip = $('presence-strip');
        strip.innerHTML = '';
        for (const c of state.clients) {
            const wrap = document.createElement('div');
            const isTesting = c.presence && c.presence.status === 'testing';
            wrap.className = `avatar-chip${isTesting ? ' is-testing' : ''}`;
            wrap.style.background = 'transparent';
            wrap.style.border = 'none';
            wrap.innerHTML = Avatars.renderAvatarHtml(c.avatar, c.displayName, c.color || '#4f8cff', 'ms-av-sm');
            const where = c.presence ? `${c.presence.activeTarget || 'Stage'} (${c.presence.activeTab || 'code'})` : '';
            wrap.title = `${c.displayName} • ${c.role.toUpperCase()} • ${isTesting ? 'Testing' : where}`;
            strip.appendChild(wrap);
        }
        const totalMembers = state.project && Array.isArray(state.project.members)
            ? state.project.members.length
            : state.clients.length;
        $('members-count-pill').textContent = String(totalMembers);
    }

    function openDrawer(tab) {
        state.drawerOpen = true;
        let targetTab = tab || state.drawerTab || 'activity';
        if (targetTab === 'chat' && !isChatAllowed()) {
            targetTab = 'activity';
        }
        state.drawerTab = targetTab;
        if (state.drawerTab === 'chat') {
            state.unreadChat = 0;
            $('chat-unread-pill').classList.add('hidden');
        }
        $('collab-drawer').classList.remove('hidden');
        renderDrawer();
    }

    function closeDrawer() {
        state.drawerOpen = false;
        $('collab-drawer').classList.add('hidden');
    }

    function renderDrawer() {
        const chatEnabled = isChatAllowed();
        $('drawer-tab-chat').classList.toggle('hidden', !chatEnabled);
        if (!chatEnabled && state.drawerTab === 'chat') {
            state.drawerTab = 'activity';
        }
        ['chat', 'activity', 'members'].forEach(t => {
            $(`drawer-tab-${t}`).classList.toggle('active', state.drawerTab === t);
            const panelHidden = (t === 'chat' && !chatEnabled) || state.drawerTab !== t;
            $(`drawer-panel-${t}`).classList.toggle('hidden', panelHidden);
        });
        renderChat();
        renderActivity();
        renderMembers();
    }

    function renderChat() {
        const box = $('chat-messages');
        box.innerHTML = '';
        if (state.chat.length === 0) {
            box.innerHTML = '<div class="muted-text">No messages yet. Coordinate with your team here!</div>';
            return;
        }
        for (const m of state.chat) {
            const item = document.createElement('div');
            item.className = 'chat-item';
            item.innerHTML = `
                <div class="chat-meta">
                    <span style="display:inline-flex;align-items:center;gap:6px;">
                        ${Avatars.renderAvatarHtml(m.avatar, m.displayName, m.color, 'ms-av-xs')}
                        <span class="chat-author" style="color:${escapeHtml(m.color || '#93c5fd')}">${escapeHtml(m.displayName)} (${escapeHtml(m.role)})</span>
                    </span>
                    <span class="chat-time">${escapeHtml(formatTime(m.at))}</span>
                </div>
                <div class="chat-text">${escapeHtml(m.text)}</div>
            `;
            box.appendChild(item);
        }
        box.scrollTop = box.scrollHeight;
    }

    function renderActivity() {
        const list = $('activity-list');
        list.innerHTML = '';
        if (state.activity.length === 0) {
            list.innerHTML = '<div class="muted-text">No activity recorded yet.</div>';
            return;
        }
        for (let i = state.activity.length - 1; i >= 0; i--) {
            const a = state.activity[i];
            const el = document.createElement('div');
            el.className = 'activity-item';
            el.innerHTML = `
                <div>${escapeHtml(a.text)}</div>
                <span class="activity-time">${escapeHtml(formatTime(a.at))}</span>
            `;
            list.appendChild(el);
        }
    }

    function renderMembers() {
        if (!state.project || !state.member) return;
        const isOwner = state.member.role === 'owner';
        $('members-role-hint').textContent = isOwner
            ? 'As Owner, you can change any member’s role live or remove them.'
            : 'Roles are managed by the project owner.';

        const onlineMap = new Map();
        for (const c of state.clients) {
            onlineMap.set(c.memberKey, c);
        }

        const list = $('members-list');
        list.innerHTML = '';
        const members = state.project.members || [];

        for (const m of members) {
            const live = onlineMap.get(m.memberKey);
            const row = document.createElement('div');
            row.className = 'member-row';

            const statusLabel = live
                ? `${live.presence?.status === 'testing' ? 'Testing' : (live.presence?.activeTarget || 'Online')}`
                : 'Offline';

            const topHtml = `
                <div class="member-row-top">
                    <div class="member-ident">
                        <span class="online-dot ${live ? 'online' : ''}" title="${live ? 'Online' : 'Offline'}"></span>
                        ${Avatars.renderAvatarHtml(m.avatar, m.displayName, m.color, 'ms-av-xs')}
                        <span class="member-name">${escapeHtml(m.displayName)}${m.memberKey === state.member.memberKey ? ' (You)' : ''}</span>
                    </div>
                    <span class="role-badge role-${escapeHtml(m.role)}">${escapeHtml(m.role)}</span>
                </div>
                <div class="muted-text small-note" style="margin:0;">${escapeHtml(statusLabel)}</div>
            `;
            row.innerHTML = topHtml;

            if (isOwner && m.role !== 'owner') {
                const ctrl = document.createElement('div');
                ctrl.className = 'member-controls';

                const select = document.createElement('select');
                ['editor', 'tester', 'viewer'].forEach(r => {
                    const opt = document.createElement('option');
                    opt.value = r;
                    opt.textContent = r.charAt(0).toUpperCase() + r.slice(1);
                    if (m.role === r) opt.selected = true;
                    select.appendChild(opt);
                });
                select.addEventListener('change', async () => {
                    try {
                        await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/members/${encodeURIComponent(m.memberKey)}/role`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ role: select.value })
                        });
                        showToast(`Updated ${m.displayName} to ${select.value}`, 'success');
                    } catch (err) {
                        showToast(err.message, 'error');
                        select.value = m.role;
                    }
                });

                const kickBtn = document.createElement('button');
                kickBtn.type = 'button';
                kickBtn.className = 'btn btn-xs btn-danger';
                kickBtn.textContent = 'Kick';
                kickBtn.addEventListener('click', async () => {
                    try {
                        await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/members/${encodeURIComponent(m.memberKey)}`, {
                            method: 'DELETE'
                        });
                        state.project.members = state.project.members.filter(x => x.memberKey !== m.memberKey);
                        renderMembers();
                        renderPresenceStrip();
                        showToast(`Removed ${m.displayName}`, 'info');
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });

                ctrl.appendChild(select);
                ctrl.appendChild(kickBtn);
                row.appendChild(ctrl);
            }

            list.appendChild(row);
        }
    }

    function openModal(modalId) {
        $('modal-backdrop').classList.remove('hidden');
        document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
        $(modalId).classList.remove('hidden');
    }

    function closeAllModals(restoreSectionUrl = true) {
        $('modal-backdrop').classList.add('hidden');
        document.querySelectorAll('.modal').forEach(m => {
            m.classList.add('hidden');
            m.classList.remove('modal-see-inside-expanded');
        });
        if ($('scratch-player-frame') && $('scratch-player-frame').src !== 'about:blank') {
            $('scratch-player-frame').src = 'about:blank';
        }
        if ($('space-player-frame') && $('space-player-frame').src !== 'about:blank') {
            $('space-player-frame').src = 'about:blank';
        }
        if ($('tw-embed-frame') && $('tw-embed-frame').src !== 'about:blank') {
            $('tw-embed-frame').src = 'about:blank';
        }
        if ($('tw-embed-wrap')) {
            $('tw-embed-wrap').classList.add('hidden');
        }
        state.scratchPreviewLoadTarget = null;
        state.spacePreviewLoadTarget = null;
        state.scratchPreviewLoaded = false;
        state.spaceSeeInside = false;
        state.scratchSeeInside = false;
        if (restoreSectionUrl !== false && !state.token) {
            const route = parseCurrentRoute();
            if (['project', 'scratch', 'explore', 'jam'].includes(route.route)) {
                if (state.portalSection === 'space') {
                    navigateUrl('projects', { query: getSpaceSearchQueryParams(), title: 'Projects — MultiScratch' });
                } else if (state.portalSection === 'jams') {
                    navigateUrl('jams', { title: 'Game Jams — MultiScratch' });
                } else if (state.portalSection === 'teams') {
                    navigateUrl('teams', { title: 'Teams — MultiScratch' });
                } else {
                    navigateUrl('', { title: 'MultiScratch — Create & Collaborate Live' });
                }
            }
        }
    }

    function renderInvitesModal() {
        if (!state.project || !state.member) return;
        const isOwner = state.member.role === 'owner';
        $('invite-origin-url').textContent = CONFIG.shareBaseUrl;
        $('invite-proj-name').textContent = state.project.name;
        $('owner-invite-controls').classList.toggle('hidden', !isOwner);
        $('non-owner-invite-note').classList.toggle('hidden', isOwner);

        if (!isOwner) return;
        const list = $('invites-list');
        list.innerHTML = '';
        const invites = state.project.invites || [];
        if (invites.length === 0) {
            list.innerHTML = '<div class="muted-text">No active invite links yet.</div>';
            return;
        }
        for (const inv of invites) {
            const url = buildInviteUrl(inv.code);
            const row = document.createElement('div');
            row.className = 'invite-row';
            const usesStr = inv.maxUses ? `${inv.uses}/${inv.maxUses} uses` : `${inv.uses} uses`;
            row.innerHTML = `
                <div>
                    <div><strong>${escapeHtml(inv.code)}</strong> • <span class="role-badge role-${escapeHtml(inv.role)}">${escapeHtml(inv.role)}</span>${inv.isTeamInvite ? ' <span class="small-muted">(Team Invite)</span>' : ''}</div>
                    <div class="muted-text small-note" style="margin:2px 0 0;">${escapeHtml(usesStr)}</div>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-xs btn-secondary copy-inv-btn">Copy Link</button>
                    <button type="button" class="btn btn-xs btn-danger revoke-inv-btn">Revoke</button>
                </div>
            `;
            row.querySelector('.copy-inv-btn').addEventListener('click', async () => {
                await navigator.clipboard.writeText(url).catch(() => {});
                showToast('Invite link copied!', 'success');
            });
            row.querySelector('.revoke-inv-btn').addEventListener('click', async () => {
                try {
                    await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/invites/${encodeURIComponent(inv.code)}`, {
                        method: 'DELETE'
                    });
                    state.project.invites = state.project.invites.filter(x => x.code !== inv.code);
                    renderInvitesModal();
                    showToast('Invite revoked.', 'info');
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
            list.appendChild(row);
        }
    }

    // --- REALTIME TRANSPORT (WS + POLL) ---
    function disconnectRealtime(notifyLeave = false) {
        if (state.reconnectTimer) {
            clearTimeout(state.reconnectTimer);
            state.reconnectTimer = null;
        }
        if (state.pollTimer) {
            clearTimeout(state.pollTimer);
            state.pollTimer = null;
        }
        state.pollInFlight = false;
        state.liveHttpInFlight = false;
        state.pendingLiveCursor = null;
        state.pendingLiveDrag = null;
        if (liveMesh) {
            liveMesh.stop();
        }
        if (state.ws) {
            try { state.ws.close(1000, 'Leaving project'); } catch {}
            state.ws = null;
        }
        if (notifyLeave && CONFIG.transport === 'poll' && state.token && state.project && state.clientId) {
            const url = `${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/event`;
            fetch(url, {
                method: 'POST',
                keepalive: true,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${state.token}`,
                    'X-MultiScratch-Token': state.token
                },
                body: JSON.stringify({
                    clientId: state.clientId,
                    type: 'session:leave'
                })
            }).catch(() => {});
        }
    }

    function connectRealtime() {
        if (CONFIG.transport === 'poll') connectHttpPolling();
        else connectWebSocket();
    }

    async function sendRealtime(payload) {
        if (!state.token || !state.project) return;
        if (CONFIG.transport !== 'poll') {
            if (state.ws && state.ws.readyState === WebSocket.OPEN) {
                state.ws.send(JSON.stringify(payload));
            }
            return;
        }
        if (!state.clientId) return;
        try {
            const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/event`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Object.assign({ clientId: state.clientId }, payload))
            });
            if (res && res.immediate) {
                handleWsMessage(res.immediate);
            }
        } catch (err) {
            if (payload.type === 'chat:send' && Safety && /inappropriate|disabled/i.test(String(err.message || ''))) {
                Safety.renderWordBox($('chat-safety-box'), { ok: false, message: err.message });
                showToast(err.message, 'error');
                return;
            }
            if (
                payload.type !== 'live:signal' &&
                payload.type !== 'cursor:update' &&
                payload.type !== 'block:drag'
            ) {
                showToast(err.message || 'Sync error', 'error');
            }
        }
    }

    async function flushPendingLiveHttp() {
        if (CONFIG.transport !== 'poll' || !state.token || !state.project || !state.clientId) return;
        if (state.liveHttpInFlight) return;
        if (!state.pendingLiveDrag && !state.pendingLiveCursor) return;

        state.liveHttpInFlight = true;
        try {
            while (state.token && state.project && state.clientId && (state.pendingLiveDrag || state.pendingLiveCursor)) {
                let payload = null;
                if (state.pendingLiveDrag) {
                    const drag = state.pendingLiveDrag;
                    state.pendingLiveDrag = null;
                    payload = { type: 'block:drag', drag };
                } else if (state.pendingLiveCursor) {
                    const cursor = state.pendingLiveCursor;
                    state.pendingLiveCursor = null;
                    payload = { type: 'cursor:update', cursor };
                }
                if (!payload) break;
                const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/event`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(Object.assign({ clientId: state.clientId }, payload))
                });
                if (res && Array.isArray(res.cursors)) {
                    postToBridge({
                        type: 'bridge:remote-cursors-sync',
                        cursors: res.cursors.filter(c => c && c.clientId !== state.clientId && !(liveMesh && liveMesh.isPeerDirect(c.clientId)))
                    });
                }
                if (res && Array.isArray(res.drags)) {
                    postToBridge({
                        type: 'bridge:remote-drags-sync',
                        drags: res.drags.filter(d => d && d.clientId !== state.clientId && !(liveMesh && liveMesh.isPeerDirect(d.clientId)))
                    });
                }
            }
        } catch {
            // ignore transient HTTP live fallback errors
        } finally {
            state.liveHttpInFlight = false;
        }
    }

    function scheduleNextPoll(delayOverride = null) {
        if (CONFIG.transport !== 'poll' || !state.token || !state.project) return;
        if (state.pollTimer) clearTimeout(state.pollTimer);
        const negotiating = liveMesh && liveMesh.isNegotiating(state.clients);
        const hasPeers = state.clients.length > 1;
        const delay = delayOverride !== null
            ? delayOverride
            : (document.hidden ? 2500 : (negotiating ? 220 : (hasPeers ? 550 : 900)));
        state.pollTimer = setTimeout(() => {
            state.pollTimer = null;
            pollOnce();
        }, delay);
    }

    async function pollOnce() {
        if (CONFIG.transport !== 'poll' || !state.token || !state.project || !state.clientId) return;
        if (state.pollInFlight) return;
        state.pollInFlight = true;
        try {
            const url = `${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/poll?clientId=${encodeURIComponent(state.clientId)}&since=${encodeURIComponent(String(state.lastEventId || 0))}&_t=${Date.now()}`;
            const data = await apiFetch(url);
            state.reconnectDelay = 1000;
            setSyncBadge('connected', `Synced r${data.revision || state.project.revision || 1}`);

            if (data.kicked) {
                leaveWorkspace(data.reason || 'You were removed from the project.');
                return;
            }
            if (data.deleted) {
                leaveWorkspace('This project was deleted.');
                return;
            }
            if (Array.isArray(data.clients)) {
                state.clients = data.clients;
                if (liveMesh) liveMesh.syncPeers(state.clients);
                renderPresenceStrip();
                if (state.drawerOpen && state.drawerTab === 'members') renderMembers();
            }
            if (Array.isArray(data.cursors)) {
                postToBridge({
                    type: 'bridge:remote-cursors-sync',
                    cursors: data.cursors.filter(c => c && c.clientId !== state.clientId && !(liveMesh && liveMesh.isPeerDirect(c.clientId)))
                });
            }
            if (Array.isArray(data.drags)) {
                postToBridge({
                    type: 'bridge:remote-drags-sync',
                    drags: data.drags.filter(d => d && d.clientId !== state.clientId && !(liveMesh && liveMesh.isPeerDirect(d.clientId)))
                });
            }
            if (typeof data.lastEventId === 'number' && data.lastEventId > state.lastEventId) {
                state.lastEventId = data.lastEventId;
            }
            if (Array.isArray(data.events)) {
                for (const ev of data.events) {
                    if (ev.id && ev.id > state.lastEventId) state.lastEventId = ev.id;
                    if (ev.senderId && ev.senderId === state.clientId && ev.type === 'project:patched') continue;
                    handleWsMessage(ev);
                }
            }
            scheduleNextPoll();
        } catch (err) {
            if (!state.token) return;
            const msg = String((err && err.message) || '');
            if (msg.includes('401') || msg.includes('403') || msg.includes('Authentication') || msg.includes('removed')) {
                leaveWorkspace(msg);
                return;
            }
            setSyncBadge('reconnecting', 'Reconnecting...');
            const delay = state.reconnectDelay;
            state.reconnectDelay = Math.min(8000, state.reconnectDelay * 1.5);
            scheduleNextPoll(delay);
        } finally {
            state.pollInFlight = false;
        }
    }

    async function connectHttpPolling() {
        if (!state.token || !state.project) return;
        setSyncBadge('reconnecting', 'Connecting...');
        try {
            const initData = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/session/connect`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            state.clientId = initData.clientId;
            state.lastEventId = initData.lastEventId || 0;
            state.reconnectDelay = 1000;
            setSyncBadge('connected', 'Live Sync');
            handleWsMessage(Object.assign({ type: 'room:init' }, initData));
            scheduleNextPoll(400);
        } catch {
            if (!state.token) return;
            setSyncBadge('reconnecting', 'Reconnecting...');
            const delay = state.reconnectDelay;
            state.reconnectDelay = Math.min(8000, state.reconnectDelay * 1.5);
            state.reconnectTimer = setTimeout(() => connectHttpPolling(), delay);
        }
    }

    function connectWebSocket() {
        if (!state.token) return;
        if (state.ws) {
            try { state.ws.close(); } catch {}
        }
        setSyncBadge('reconnecting', 'Connecting...');
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(state.token)}`);
        state.ws = ws;

        ws.addEventListener('open', () => {
            state.reconnectDelay = 1000;
            setSyncBadge('connected', 'Live Sync');
        });

        ws.addEventListener('message', ev => {
            let msg;
            try { msg = JSON.parse(ev.data); } catch { return; }
            handleWsMessage(msg);
        });

        ws.addEventListener('close', ev => {
            if (!state.token) return;
            if (ev.code === 4001 || ev.code === 4003 || ev.code === 4004) {
                leaveWorkspace(ev.reason || 'Disconnected from project.');
                return;
            }
            setSyncBadge('reconnecting', 'Reconnecting...');
            const delay = state.reconnectDelay;
            state.reconnectDelay = Math.min(10000, state.reconnectDelay * 1.6);
            state.reconnectTimer = setTimeout(() => connectWebSocket(), delay);
        });
    }

    function sendBridgeInitIfReady() {
        if (!state.bridgeReady || !state.roomInitialized || !state.project || !state.member || !state.token) return;
        postToBridge({ type: 'host:theme', theme: state.theme });
        if (state.bridgeInitSentForProjectId === state.project.id) {
            postToBridge({
                type: 'bridge:set-non-scratch',
                enabled: Boolean(state.project.allowNonScratch)
            });
            return;
        }
        state.bridgeInitSentForProjectId = state.project.id;
        postToBridge({
            type: 'bridge:init',
            config: {
                projectId: state.project.id,
                token: state.token,
                clientId: state.clientId,
                transport: CONFIG.transport || 'ws',
                role: state.member.role,
                memberKey: state.member.memberKey,
                displayName: state.member.displayName,
                groupTestActive: Boolean(state.groupTest.active),
                allowNonScratch: Boolean(state.project.allowNonScratch)
            }
        });
        if (state.project.allowNonScratch) {
            sendCatalogToBridge(false);
        }
    }

    function handleWsMessage(msg) {
        switch (msg.type) {
        case 'room:init': {
            if (msg.clientId) state.clientId = msg.clientId;
            state.project = msg.projectMeta;
            state.member = msg.member;
            state.clients = msg.clients || [];
            state.groupTest = msg.groupTest || { active: false };
            state.chat = (state.project && state.project.allowChat) ? (msg.chat || []) : [];
            state.activity = msg.activity || [];
            state.roomInitialized = true;
            if (liveMesh && state.project) {
                liveMesh.start(state.project.id);
                liveMesh.syncPeers(state.clients);
            }
            renderWorkspaceHeader();
            renderDrawer();
            sendBridgeInitIfReady();
            break;
        }
        case 'presence:joined': {
            if (!state.clients.some(c => c.clientId === msg.client.clientId)) {
                state.clients.push(msg.client);
            }
            if (state.project && !state.project.members.some(m => m.memberKey === msg.client.memberKey)) {
                state.project.members.push({
                    memberKey: msg.client.memberKey,
                    displayName: msg.client.displayName,
                    role: msg.client.role,
                    color: msg.client.color,
                    avatar: msg.client.avatar || 'preset:cat'
                });
            }
            if (liveMesh) liveMesh.syncPeers(state.clients);
            renderWorkspaceHeader();
            if (state.drawerOpen && state.drawerTab === 'members') renderMembers();
            break;
        }
        case 'presence:updated': {
            const idx = state.clients.findIndex(c => c.clientId === msg.client.clientId);
            if (idx >= 0) state.clients[idx] = msg.client;
            else state.clients.push(msg.client);
            if (liveMesh) liveMesh.syncPeers(state.clients);
            renderPresenceStrip();
            if (state.drawerOpen && state.drawerTab === 'members') renderMembers();
            break;
        }
        case 'presence:left': {
            state.clients = state.clients.filter(c => c.clientId !== msg.clientId);
            if (liveMesh) liveMesh.syncPeers(state.clients);
            postToBridge({ type: 'bridge:remote-cursor-leave', clientId: msg.clientId });
            renderPresenceStrip();
            if (state.drawerOpen && state.drawerTab === 'members') renderMembers();
            break;
        }
        case 'cursor:updated': {
            if (msg.clientId && msg.clientId !== state.clientId && msg.cursor) {
                postToBridge({
                    type: 'bridge:remote-cursor',
                    clientId: msg.clientId,
                    displayName: msg.displayName,
                    color: msg.color,
                    avatar: msg.avatar,
                    cursor: msg.cursor
                });
            }
            break;
        }
        case 'block:drag': {
            if (msg.clientId && msg.clientId !== state.clientId && msg.drag) {
                postToBridge({
                    type: 'bridge:remote-block-drag',
                    clientId: msg.clientId,
                    displayName: msg.displayName,
                    color: msg.color,
                    drag: msg.drag
                });
            }
            break;
        }
        case 'live:signal': {
            if (liveMesh) liveMesh.handleSignal(msg);
            break;
        }
        case 'session:revoked': {
            leaveWorkspace(msg.reason || 'Your session has expired. Please sign in again.');
            break;
        }
        case 'project:ack': {
            if (msg.activityEntry) {
                state.activity.push(msg.activityEntry);
                if (state.drawerOpen && state.drawerTab === 'activity') renderActivity();
            }
            setSyncBadge('connected', `Synced r${msg.revision}`);
            if (liveMesh) liveMesh.broadcastSyncPoke(msg.revision);
            break;
        }
        case 'project:patched': {
            if (msg.activityEntry) {
                state.activity.push(msg.activityEntry);
                if (state.drawerOpen && state.drawerTab === 'activity') renderActivity();
            }
            setSyncBadge('connected', `Synced r${msg.revision}`);
            if (msg.senderId && state.clientId && msg.senderId === state.clientId) {
                break;
            }
            postToBridge({
                type: 'bridge:apply-patch',
                patch: msg.patch,
                blockEvents: msg.blockEvents || [],
                revision: msg.revision
            });
            break;
        }
        case 'project:reload': {
            if (msg.activityEntry) {
                state.activity.push(msg.activityEntry);
                if (state.drawerOpen && state.drawerTab === 'activity') renderActivity();
            }
            showToast(`${msg.byName} updated the project — reloading...`, 'info');
            postToBridge({ type: 'bridge:load-sb3' });
            break;
        }
        case 'group-test:start': {
            state.soloTesting = false;
            state.groupTest = msg.groupTest;
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            renderWorkspaceHeader();
            renderDrawer();
            showToast(`Group Test started by ${state.groupTest.startedBy}!`, 'info');
            postToBridge({ type: 'bridge:group-test-start' });
            break;
        }
        case 'group-test:restart': {
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            renderDrawer();
            showToast(`${msg.by} restarted everyone's Group Test run`, 'info');
            postToBridge({ type: 'bridge:group-test-restart' });
            break;
        }
        case 'group-test:end': {
            state.groupTest = msg.groupTest || { active: false };
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            renderWorkspaceHeader();
            renderDrawer();
            showToast(`Group Test ended by ${msg.by}`, 'success');
            postToBridge({ type: 'bridge:group-test-end' });
            break;
        }
        case 'member:role-updated': {
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            if (state.project && Array.isArray(state.project.members)) {
                const m = state.project.members.find(x => x.memberKey === msg.memberKey);
                if (m) m.role = msg.newRole;
            }
            for (const c of state.clients) {
                if (c.memberKey === msg.memberKey) c.role = msg.newRole;
            }
            if (state.member && state.member.memberKey === msg.memberKey) {
                state.member.role = msg.newRole;
                showToast(`Your role was changed to ${msg.newRole.toUpperCase()}`, 'info');
                postToBridge({ type: 'bridge:role-updated', role: msg.newRole });
            }
            renderWorkspaceHeader();
            renderDrawer();
            break;
        }
        case 'member:removed': {
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            if (state.project && Array.isArray(state.project.members)) {
                state.project.members = state.project.members.filter(x => x.memberKey !== msg.memberKey);
            }
            renderWorkspaceHeader();
            renderDrawer();
            break;
        }
        case 'member:kicked': {
            leaveWorkspace(msg.reason || 'You were removed from the project.');
            break;
        }
        case 'project:deleted': {
            leaveWorkspace(msg.message || 'This project was deleted.');
            break;
        }
        case 'project:publish-updated': {
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            if (state.project && msg.published) {
                state.project.published = msg.published;
            }
            renderWorkspaceHeader();
            if (msg.summary) showToast(`${msg.byName}: ${msg.summary}`, 'info');
            break;
        }
        case 'project:settings-updated': {
            if (msg.activityEntry) state.activity.push(msg.activityEntry);
            if (state.project && msg.projectMeta) {
                state.project.allowNonScratch = Boolean(msg.projectMeta.allowNonScratch);
                if (msg.projectMeta.allowChat !== undefined) {
                    state.project.allowChat = Boolean(msg.projectMeta.allowChat);
                    if (!state.project.allowChat) {
                        state.chat = [];
                    }
                }
                if (msg.projectMeta.defaultRole) state.project.defaultRole = msg.projectMeta.defaultRole;
            }
            renderWorkspaceHeader();
            renderDrawer();
            postToBridge({
                type: 'bridge:set-non-scratch',
                enabled: Boolean(state.project && state.project.allowNonScratch)
            });
            if (state.project && state.project.allowNonScratch) sendCatalogToBridge(false);
            if (msg.summary) showToast(`${msg.byName || 'Collaborator'}: ${msg.summary}`, 'info');
            break;
        }
        case 'chat:message': {
            if (!isChatAllowed()) break;
            state.chat.push(msg.message);
            if (!state.drawerOpen || state.drawerTab !== 'chat') {
                state.unreadChat += 1;
                $('chat-unread-pill').textContent = String(state.unreadChat);
                $('chat-unread-pill').classList.remove('hidden');
            } else {
                renderChat();
            }
            break;
        }
        case 'error': {
            if (msg.code === 'INAPPROPRIATE_CONTENT' && Safety) {
                Safety.renderWordBox($('chat-safety-box'), msg);
            }
            showToast(msg.message || 'Sync error', 'error');
            break;
        }
        default:
            break;
        }
    }

    // Listen to Xcratch iframe bridges (Editor + Preview Player)
    window.addEventListener('message', ev => {
        const isKnownFrameSource = Boolean(
            ev.source && (
                ($('xcratch-frame') && ev.source === $('xcratch-frame').contentWindow) ||
                ($('scratch-player-frame') && ev.source === $('scratch-player-frame').contentWindow) ||
                ($('space-player-frame') && ev.source === $('space-player-frame').contentWindow)
            )
        );
        const isAllowedOrigin = ev.origin === window.location.origin || ev.origin === EDITOR_ORIGIN || (ev.origin === 'null' && isKnownFrameSource);
        if (!isAllowedOrigin) return;
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;

        // Check preview iframe messages
        if (msg.type === 'bridge:preview-ready') {
            if ($('scratch-player-frame') && ev.source === $('scratch-player-frame').contentWindow && state.scratchPreviewLoadTarget) {
                postToIframe($('scratch-player-frame'), { type: 'host:theme', theme: state.theme }, window.location.origin);
                postToIframe($('scratch-player-frame'), {
                    type: 'host:load-preview-url',
                    url: state.scratchPreviewLoadTarget.url || null,
                    sb3Base64: state.scratchPreviewLoadTarget.sb3Base64 || null,
                    fetchHeaders: getPreviewBaseHeaders(),
                    autoStart: !state.scratchSeeInside,
                    seeInside: Boolean(state.scratchSeeInside)
                }, window.location.origin);
            } else if ($('space-player-frame') && ev.source === $('space-player-frame').contentWindow && state.spacePreviewLoadTarget) {
                postToIframe($('space-player-frame'), { type: 'host:theme', theme: state.theme }, window.location.origin);
                postToIframe($('space-player-frame'), {
                    type: 'host:load-preview-url',
                    url: state.spacePreviewLoadTarget.url,
                    fetchHeaders: getPreviewBaseHeaders(),
                    autoStart: !state.spaceSeeInside,
                    seeInside: Boolean(state.spaceSeeInside)
                }, window.location.origin);
            }
            return;
        }

        if (msg.type === 'bridge:preview-loaded') {
            $('scratch-player-loading').classList.add('hidden');
            $('space-player-loading').classList.add('hidden');
            if (msg.ok) {
                if ($('scratch-player-error')) $('scratch-player-error').classList.add('hidden');
                if ($('scratch-player-frame') && ev.source === $('scratch-player-frame').contentWindow) {
                    state.scratchPreviewLoaded = true;
                }
            } else {
                const errText = msg.error || 'Could not load template preview.';
                if ($('scratch-player-frame') && ev.source === $('scratch-player-frame').contentWindow && $('scratch-player-error')) {
                    $('scratch-player-error').textContent = errText;
                    $('scratch-player-error').classList.remove('hidden');
                }
                showToast(errText, 'error');
            }
            return;
        }

        if (msg.type === 'bridge:preview-see-inside-changed') {
            if ($('space-player-frame') && ev.source === $('space-player-frame').contentWindow) {
                updateSpaceSeeInsideUi(Boolean(msg.enabled));
            } else if ($('scratch-player-frame') && ev.source === $('scratch-player-frame').contentWindow) {
                updateScratchSeeInsideUi(Boolean(msg.enabled));
            }
            return;
        }

        if (msg.type === 'bridge:preview-sb3-exported') {
            const cb = state.pendingExportCallback;
            state.pendingExportCallback = null;
            if (cb) cb(msg);
            return;
        }

        if (msg.type === 'bridge:stage-thumb') {
            const cb = state.pendingStageThumbCallback;
            state.pendingStageThumbCallback = null;
            if (cb) cb(msg.dataUrl || null);
            return;
        }

        switch (msg.type) {
        case 'bridge:ready': {
            state.bridgeReady = true;
            $('xcratch-loading-overlay').classList.add('hidden');
            sendBridgeInitIfReady();
            break;
        }
        case 'bridge:request-toggle-non-scratch': {
            setProjectNonScratchEnabled(Boolean(msg.enabled))
                .then(() => {
                    showToast(
                        state.project && state.project.allowNonScratch
                            ? 'Non-Scratch features enabled! Auto-downloading Xcratch, PenguinMod & TurboWarp extensions...'
                            : 'Returned to standard Scratch features.',
                        'success'
                    );
                })
                .catch(err => {
                    showToast(err.message || 'Could not update non-Scratch setting.', 'error');
                    postToBridge({
                        type: 'bridge:set-non-scratch',
                        enabled: Boolean(state.project && state.project.allowNonScratch)
                    });
                });
            break;
        }
        case 'bridge:request-extensions-catalog': {
            sendCatalogToBridge(Boolean(msg.forceRefresh));
            break;
        }
        case 'bridge:extension-loaded': {
            if (msg.ok) showToast(`Added "${msg.name || msg.extensionId}" to project!`, 'success');
            else if (msg.error) showToast(msg.error, 'error');
            break;
        }
        case 'bridge:local-patch': {
            setSyncBadge('reconnecting', 'Saving...');
            sendRealtime({
                type: 'project:patch',
                patch: msg.patch,
                blockEvents: msg.blockEvents || [],
                summary: msg.summary || 'Updated project'
            });
            break;
        }
        case 'bridge:presence': {
            sendRealtime({
                type: 'presence:update',
                presence: msg.presence
            });
            break;
        }
        case 'bridge:cursor-move': {
            if (msg.cursor) {
                if (liveMesh) liveMesh.broadcastCursor(msg.cursor);
                if (CONFIG.transport !== 'poll') {
                    sendRealtime({
                        type: 'cursor:update',
                        cursor: msg.cursor
                    });
                } else if (!liveMesh || liveMesh.needsHttpFallback(state.clients)) {
                    state.pendingLiveCursor = msg.cursor;
                    flushPendingLiveHttp();
                }
            }
            break;
        }
        case 'bridge:block-drag': {
            if (msg.drag) {
                if (liveMesh) liveMesh.broadcastBlockDrag(msg.drag);
                if (CONFIG.transport !== 'poll') {
                    sendRealtime({
                        type: 'block:drag',
                        drag: msg.drag
                    });
                } else if (!liveMesh || liveMesh.needsHttpFallback(state.clients)) {
                    const prev = state.pendingLiveDrag;
                    if (!prev || msg.drag.phase === 'end' || (prev.phase !== 'start' && prev.phase !== 'end')) {
                        state.pendingLiveDrag = msg.drag;
                    }
                    flushPendingLiveHttp();
                }
            }
            break;
        }
        case 'bridge:error': {
            showToast(msg.message || 'Xcratch bridge error', 'error');
            break;
        }
        case 'bridge:turbowarp-state': {
            state.turbowarp.enabled = Boolean(msg.enabled);
            state.turbowarp.fps60 = Boolean(msg.fps60);
            state.turbowarp.turboMode = Boolean(msg.turboMode);
            state.turbowarp.removeLimits = Boolean(msg.removeLimits);
            renderTurboWarpControls();
            break;
        }
        default:
            break;
        }
    });

    async function ensureExtensionsCatalogLoaded(forceRefresh = false) {
        if (!state.token) return null;
        if (!forceRefresh && state.extensionCatalog) return state.extensionCatalog;
        if (!forceRefresh && state.extensionCatalogPromise) return state.extensionCatalogPromise;

        const url = `${CONFIG.apiBase}/extensions/catalog${forceRefresh ? '?refresh=1' : ''}`;
        state.extensionCatalogPromise = apiFetch(url)
            .then(data => {
                state.extensionCatalog = data;
                return data;
            })
            .finally(() => {
                state.extensionCatalogPromise = null;
            });
        return state.extensionCatalogPromise;
    }

    async function sendCatalogToBridge(forceRefresh = false) {
        try {
            const catalog = await ensureExtensionsCatalogLoaded(forceRefresh);
            if (catalog) postToBridge({ type: 'bridge:extensions-catalog', catalog });
        } catch (err) {
            postToBridge({
                type: 'bridge:extensions-catalog',
                error: (err && err.message) ? err.message : 'Failed to load extensions catalog.'
            });
        }
    }

    async function setProjectNonScratchEnabled(enabled) {
        if (!state.project) return;
        const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/non-scratch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: Boolean(enabled) })
        });
        state.project.allowNonScratch = Boolean(res.project.allowNonScratch);
        saveProfilePatch({ allowNonScratch: state.project.allowNonScratch }, false);
        renderWorkspaceHeader();
        postToBridge({ type: 'bridge:set-non-scratch', enabled: state.project.allowNonScratch });
        if (state.project.allowNonScratch) sendCatalogToBridge(false);
    }

    // --- UNIFIED REACTIONS (FOLLOW, LIKE, DISLIKE, STAR) ---
    function makeReactionKey(targetType, targetId) {
        return `${String(targetType || '').trim().toLowerCase()}:${String(targetId || '').trim().toLowerCase()}`;
    }

    function getReactionState(targetType, targetId) {
        const key = makeReactionKey(targetType, targetId);
        return state.reactionsMap[key] || {
            counts: { likes: 0, dislikes: 0, stars: 0, follows: 0 },
            mine: { liked: false, disliked: false, starred: false, followed: false }
        };
    }

    async function fetchReactionsBatch(targetKeys) {
        const clean = Array.from(new Set((targetKeys || []).filter(Boolean)));
        if (clean.length === 0) return;
        try {
            const url = `${CONFIG.apiBase}/reactions?keys=${encodeURIComponent(clean.join(','))}&voterKey=${encodeURIComponent(getVoterKey())}&_t=${Date.now()}`;
            const res = await apiFetch(url);
            if (res && res.items) {
                Object.assign(state.reactionsMap, res.items);
            }
        } catch {
            // silent reaction hydrate failure
        }
    }

    async function toggleReaction(targetType, targetId, action) {
        const res = await apiFetch(`${CONFIG.apiBase}/reactions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                targetType,
                targetId,
                action,
                voterKey: getVoterKey(),
                actorName: state.profile.displayName || (state.member && state.member.displayName) || 'Someone',
                actorAvatar: state.profile.avatar
            })
        });
        state.reactionsMap[makeReactionKey(targetType, targetId)] = {
            counts: res.counts,
            mine: res.mine
        };
        return res;
    }

    function bindReactionBar({ followBtn, likeBtn, dislikeBtn, starBtn, followCountEl, likeCountEl, dislikeCountEl, starCountEl }, targetType, targetId, baseLikes = 0) {
        const key = makeReactionKey(targetType, targetId);
        const hasRec = Boolean(state.reactionsMap[key]);
        const r = getReactionState(targetType, targetId);
        const effLikes = targetType === 'space_project'
            ? (hasRec ? (r.counts.likes || 0) : Number(baseLikes || 0))
            : (Number(baseLikes || 0) + (r.counts.likes || 0));
        if (followCountEl) followCountEl.textContent = String(r.counts.follows || 0);
        if (likeCountEl) likeCountEl.textContent = String(effLikes);
        if (dislikeCountEl) dislikeCountEl.textContent = String(r.counts.dislikes || 0);
        if (starCountEl) starCountEl.textContent = String(r.counts.stars || 0);
        if (followBtn) followBtn.classList.toggle('active-follow', Boolean(r.mine.followed));
        if (likeBtn) likeBtn.classList.toggle('active-like', Boolean(r.mine.liked));
        if (dislikeBtn) dislikeBtn.classList.toggle('active-dislike', Boolean(r.mine.disliked));
        if (starBtn) starBtn.classList.toggle('active-star', Boolean(r.mine.starred));
    }

    // --- SCRATCH.MIT.EDU BROWSER, TESTER & REMIXER ---
    async function loadScratchCatalog(append = false, syncUrl = true) {
        if (!append) {
            state.scratchOffset = 0;
            $('scratch-results-grid').innerHTML = '<div class="muted-text">Loading most popular Scratch projects...</div>';
            if (syncUrl && !state.token) {
                navigateUrl('explore', {
                    query: {
                        q: state.scratchQuery || null,
                        mode: state.scratchMode !== 'popular' ? state.scratchMode : null,
                        category: state.scratchCategory !== '*' ? state.scratchCategory : null
                    },
                    replace: true,
                    title: state.scratchQuery ? `Search "${state.scratchQuery}" — MultiScratch` : 'Explore Scratch — MultiScratch'
                });
            }
        }
        try {
            const url = `${CONFIG.apiBase}/scratch/projects?mode=${encodeURIComponent(state.scratchMode)}&category=${encodeURIComponent(state.scratchCategory)}&q=${encodeURIComponent(state.scratchQuery)}&offset=${state.scratchOffset}&limit=16&_t=${Date.now()}`;
            const data = await apiFetch(url);
            const items = data.items || [];
            if (append) {
                state.scratchItems = state.scratchItems.concat(items);
            } else {
                state.scratchItems = items;
            }
            state.scratchOffset += items.length;
            state.scratchHasMore = Boolean(data.hasMore);
            renderScratchResults();
        } catch (err) {
            $('scratch-results-grid').innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
        }
    }

    function renderScratchResults() {
        const grid = $('scratch-results-grid');
        grid.innerHTML = '';
        if (state.scratchItems.length === 0) {
            grid.innerHTML = '<div class="muted-text">No Scratch templates matched. Try another search, paste a working Scratch ID/URL, or pick one of our built-in MultiScratch Templates!</div>';
            $('btn-scratch-load-more').classList.add('hidden');
            return;
        }
        for (const item of state.scratchItems) {
            const card = document.createElement('div');
            card.className = 'space-card';
            const fallbackThumb = Avatars.generateProjectThumbDataUrl(item.title, 'Scratch');
            card.innerHTML = `
                <div class="space-card-thumb">
                    <img src="${escapeHtml(item.thumbnail || fallbackThumb)}" alt="${escapeHtml(item.title)}" loading="lazy" />
                    <span class="space-card-cat source-badge-scratch">Scratch #${escapeHtml(item.id)}</span>
                </div>
                <div class="space-card-body">
                    <h4 class="space-card-title">${escapeHtml(item.title)}</h4>
                    <div class="small-muted">by ${escapeHtml(item.author)} &middot; ${UI_ICO.heart} ${item.loves} &middot; ${UI_ICO.eye} ${item.views}</div>
                </div>
                <div class="space-card-foot">
                    <button type="button" class="btn btn-xs btn-primary test-scratch-btn">${UI_ICO.play} Test</button>
                    <button type="button" class="btn btn-xs btn-secondary inside-scratch-btn">${UI_ICO.code} See Inside</button>
                    <button type="button" class="btn btn-xs btn-accent remix-scratch-btn">Use Template</button>
                </div>
            `;
            const thumbImg = card.querySelector('.space-card-thumb img');
            if (thumbImg) {
                thumbImg.addEventListener('error', () => { thumbImg.src = fallbackThumb; }, { once: true });
            }
            card.querySelector('.space-card-thumb').addEventListener('click', () => startTestingScratchProject(item, false));
            card.querySelector('.space-card-title').addEventListener('click', () => startTestingScratchProject(item, false));
            card.querySelector('.test-scratch-btn').addEventListener('click', () => startTestingScratchProject(item, false));
            card.querySelector('.inside-scratch-btn').addEventListener('click', () => startTestingScratchProject(item, true));
            card.querySelector('.remix-scratch-btn').addEventListener('click', () => {
                openRemixLaunchModal({ kind: 'scratch', id: item.id, title: item.title, author: item.author });
            });
            grid.appendChild(card);
        }
        $('btn-scratch-load-more').classList.toggle('hidden', !state.scratchHasMore);
    }

    function renderBuiltinTemplates() {
        const grid = $('builtin-templates-grid');
        if (!grid) return;
        grid.innerHTML = '';
        if (!Templates) {
            grid.innerHTML = '<div class="muted-text">Built-in templates module is unavailable.</div>';
            return;
        }
        const all = Templates.list();
        const cat = state.templateCategory || 'All';
        const filtered = cat === 'All' ? all : all.filter(t => t.category === cat);
        if (filtered.length === 0) {
            grid.innerHTML = '<div class="muted-text">No templates in this category yet.</div>';
            return;
        }
        for (const tpl of filtered) {
            const card = document.createElement('div');
            card.className = 'space-card';
            card.innerHTML = `
                <div class="space-card-thumb">
                    <img src="${tpl.thumbnail}" alt="${escapeHtml(tpl.title)}" />
                    <span class="space-card-cat source-badge-ms">${escapeHtml(tpl.category)}</span>
                </div>
                <div class="space-card-body">
                    <h4 class="space-card-title">${escapeHtml(tpl.title)}</h4>
                    <p class="space-card-desc">${escapeHtml(tpl.description)}</p>
                    <div class="template-controls-hint">${escapeHtml(tpl.controls)}</div>
                </div>
                <div class="space-card-foot">
                    <button type="button" class="btn btn-xs btn-primary test-tpl-btn">${UI_ICO.play} Test</button>
                    <button type="button" class="btn btn-xs btn-secondary inside-tpl-btn">${UI_ICO.code} See Inside</button>
                    <button type="button" class="btn btn-xs btn-accent use-tpl-btn">Use Template</button>
                </div>
            `;
            const useTemplate = () => {
                const sb3Base64 = Templates.buildSb3Base64(tpl.id);
                openRemixLaunchModal({
                    kind: 'template',
                    id: tpl.id,
                    title: tpl.title,
                    author: tpl.author || 'MultiScratch Studio',
                    exportedSb3Base64: sb3Base64
                });
            };
            card.querySelector('.space-card-thumb').addEventListener('click', () => startTestingBuiltinTemplate(tpl, false));
            card.querySelector('.space-card-title').addEventListener('click', () => startTestingBuiltinTemplate(tpl, false));
            card.querySelector('.test-tpl-btn').addEventListener('click', () => startTestingBuiltinTemplate(tpl, false));
            card.querySelector('.inside-tpl-btn').addEventListener('click', () => startTestingBuiltinTemplate(tpl, true));
            card.querySelector('.use-tpl-btn').addEventListener('click', useTemplate);
            grid.appendChild(card);
        }
    }

    function switchTemplatesModalTab(tab) {
        state.activeTemplatesTab = tab === 'scratch' ? 'scratch' : 'builtin';
        if ($('tab-templates-builtin')) {
            const isBuiltin = state.activeTemplatesTab === 'builtin';
            $('tab-templates-builtin').classList.toggle('active', isBuiltin);
            $('tab-templates-builtin').setAttribute('aria-selected', isBuiltin ? 'true' : 'false');
        }
        if ($('tab-templates-scratch')) {
            const isScratch = state.activeTemplatesTab === 'scratch';
            $('tab-templates-scratch').classList.toggle('active', isScratch);
            $('tab-templates-scratch').setAttribute('aria-selected', isScratch ? 'true' : 'false');
        }
        if ($('builtin-templates-panel')) {
            $('builtin-templates-panel').classList.toggle('hidden', state.activeTemplatesTab !== 'builtin');
        }
        if ($('scratch-browser-list-panel')) {
            $('scratch-browser-list-panel').classList.toggle('hidden', state.activeTemplatesTab !== 'scratch');
        }
        if (state.activeTemplatesTab === 'builtin') {
            renderBuiltinTemplates();
        } else if (state.scratchItems.length === 0) {
            loadScratchCatalog(false, false);
        }
    }

    function populateCreateTemplateSelect() {
        const sel = $('create-template-select');
        if (!sel || !Templates) return;
        const current = sel.value;
        sel.innerHTML = '<option value="">Blank Starter (Default)</option>';
        for (const tpl of Templates.list()) {
            const opt = document.createElement('option');
            opt.value = tpl.id;
            opt.textContent = `${tpl.title} (${tpl.category}) — ${tpl.controls}`;
            sel.appendChild(opt);
        }
        if (current) sel.value = current;
    }

    function updateScratchSeeInsideUi(enabled) {
        state.scratchSeeInside = Boolean(enabled);
        $('scratch-see-inside-banner').classList.toggle('hidden', !state.scratchSeeInside);
        $('btn-scratch-see-inside').textContent = state.scratchSeeInside ? 'Back to Player' : 'See Inside';
        $('modal-scratch-browser').classList.toggle('modal-see-inside-expanded', state.scratchSeeInside);
    }

    function updateScratchPlayerReactionButtons() {
        const item = state.testingScratchItem;
        if (!item) return;
        bindReactionBar({
            likeBtn: $('btn-scratch-like'),
            dislikeBtn: $('btn-scratch-dislike'),
            starBtn: $('btn-scratch-star'),
            likeCountEl: $('scratch-like-count'),
            dislikeCountEl: $('scratch-dislike-count'),
            starCountEl: $('scratch-star-count')
        }, 'scratch_project', item.id, item.loves || 0);
        bindReactionBar({
            followBtn: $('btn-scratch-author-follow'),
            likeBtn: $('btn-scratch-author-like'),
            dislikeBtn: $('btn-scratch-author-dislike'),
            starBtn: $('btn-scratch-author-star'),
            followCountEl: $('scratch-author-follow-count'),
            likeCountEl: $('scratch-author-like-count'),
            dislikeCountEl: $('scratch-author-dislike-count'),
            starCountEl: $('scratch-author-star-count')
        }, 'creator', item.author, 0);
    }

    function startTestingBuiltinTemplate(tpl, startSeeInside = false) {
        if (!Templates || !tpl) return;
        state.testingBuiltinTemplate = tpl;
        state.testingScratchItem = null;
        state.scratchPreviewLoaded = false;
        if ($('scratch-player-error')) $('scratch-player-error').classList.add('hidden');
        if ($('templates-tabs-wrap')) $('templates-tabs-wrap').classList.add('hidden');
        $('scratch-player-stage').classList.remove('hidden');
        if ($('scratch-player-reactions-row')) $('scratch-player-reactions-row').classList.add('hidden');
        $('scratch-player-title').textContent = tpl.title;
        $('scratch-player-author').textContent = `${tpl.category} Template by ${tpl.author || 'MultiScratch Studio'}`;
        $('scratch-player-desc').textContent = `${tpl.description} Controls: ${tpl.controls}`;
        $('scratch-player-loading').classList.remove('hidden');
        updateScratchSeeInsideUi(Boolean(startSeeInside));

        state.scratchPreviewLoadTarget = { sb3Base64: Templates.buildSb3Base64(tpl.id) };
        $('scratch-player-frame').src = buildPlayerEditorUrl();
    }

    async function startTestingScratchProject(item, startSeeInside = false) {
        state.testingBuiltinTemplate = null;
        state.testingScratchItem = item;
        state.scratchPreviewLoaded = false;
        if ($('scratch-player-error')) $('scratch-player-error').classList.add('hidden');
        navigateUrl(`scratch/${encodeURIComponent(item.id)}`, {
            title: `${item.title} — MultiScratch`
        });
        if ($('templates-tabs-wrap')) $('templates-tabs-wrap').classList.add('hidden');
        $('scratch-player-stage').classList.remove('hidden');
        if ($('scratch-player-reactions-row')) $('scratch-player-reactions-row').classList.remove('hidden');
        $('scratch-player-title').textContent = item.title;
        $('scratch-player-author').textContent = `by ${item.author} on Scratch`;
        $('scratch-player-desc').textContent = item.instructions || item.description || '';
        $('scratch-player-loading').classList.remove('hidden');
        updateScratchSeeInsideUi(Boolean(startSeeInside));

        await fetchReactionsBatch([
            makeReactionKey('scratch_project', item.id),
            makeReactionKey('creator', item.author)
        ]);
        updateScratchPlayerReactionButtons();

        const dataUrl = `${CONFIG.apiBase}/scratch/projects/${encodeURIComponent(item.id)}/data?_t=${Date.now()}`;
        state.scratchPreviewLoadTarget = { url: dataUrl };
        $('scratch-player-frame').src = buildPlayerEditorUrl();
    }

    function stopTestingScratchProject(syncExploreUrl = false) {
        $('scratch-player-stage').classList.add('hidden');
        if ($('templates-tabs-wrap')) $('templates-tabs-wrap').classList.remove('hidden');
        if ($('scratch-player-error')) $('scratch-player-error').classList.add('hidden');
        $('scratch-player-frame').src = 'about:blank';
        $('modal-scratch-browser').classList.remove('modal-see-inside-expanded');
        state.scratchPreviewLoadTarget = null;
        state.scratchPreviewLoaded = false;
        state.testingScratchItem = null;
        state.testingBuiltinTemplate = null;
        state.scratchSeeInside = false;
        updateScratchSeeInsideUi(false);
        if (syncExploreUrl && state.activeTemplatesTab === 'scratch') {
            navigateUrl('explore', {
                query: { q: state.scratchQuery || null },
                title: 'Scratch Templates — MultiScratch'
            });
        }
    }

    function exportPreviewFrameSb3(frameEl) {
        return new Promise(resolve => {
            if (!frameEl || !frameEl.contentWindow) {
                resolve(null);
                return;
            }
            const timer = setTimeout(() => {
                state.pendingExportCallback = null;
                resolve(null);
            }, 6000);
            state.pendingExportCallback = msg => {
                clearTimeout(timer);
                if (msg && msg.ok && msg.sb3Base64) resolve(msg.sb3Base64);
                else resolve(null);
            };
            postToIframe(frameEl, { type: 'host:export-preview-sb3' }, window.location.origin);
        });
    }

    function exportTestedScratchProjectSb3() {
        if (!state.scratchPreviewLoaded) return Promise.resolve(null);
        return exportPreviewFrameSb3($('scratch-player-frame'));
    }

    function openRemixLaunchModal(source) {
        state.pendingRemix = source;
        if (source.kind === 'template') {
            $('remix-source-label').textContent = `Starting from built-in template "${source.title}". Set a Project Name & Password to open this starter project in the live MultiScratch Editor!`;
            $('remix-project-name').value = `${source.title.slice(0, 52)}`;
            $('remix-submit-btn').textContent = 'Create From Template & Open Editor';
        } else {
            $('remix-source-label').textContent = source.kind === 'scratch'
                ? `Using Scratch template "${source.title}" by ${source.author}. All sprites, backdrops, costumes, sounds & code are cloned into a live collaborative MultiScratch project!`
                : `Remixing Project Space creation "${source.title}" by ${source.author}.`;
            $('remix-project-name').value = `${source.title.slice(0, 48)} Remix`;
            $('remix-submit-btn').textContent = 'Create Remix & Open Editor';
        }
        $('remix-project-password').value = '';
        if (state.profile.displayName) $('remix-owner-name').value = state.profile.displayName;
        $('remix-error').classList.add('hidden');
        openModal('modal-remix-launch');
    }

    // --- MULTISCRATCH PROJECT SPACE (ONLY MULTISCRATCH PROJECTS) ---
    async function loadSpaceProjects(appendScratch = false, options = {}) {
        const { syncUrl = true } = options || {};
        const grid = $('space-projects-grid');
        if (!appendScratch) {
            state.spaceScratchOffset = 0;
            grid.innerHTML = '<div class="muted-text">Loading MultiScratch projects...</div>';
            $('space-empty-state').classList.add('hidden');
            if (syncUrl && !state.token && state.portalSection === 'space') {
                navigateUrl('projects', {
                    query: getSpaceSearchQueryParams(),
                    replace: true,
                    title: state.spaceQuery ? `Projects: "${state.spaceQuery}" — MultiScratch` : 'Projects — MultiScratch'
                });
            }
        }
        try {
            const msUrl = `${CONFIG.apiBase}/space/projects?q=${encodeURIComponent(state.spaceQuery)}&category=${encodeURIComponent(state.spaceCategory)}&sort=${encodeURIComponent(state.spaceSort)}&_t=${Date.now()}`;
            const msData = await apiFetch(msUrl);
            const stats = msData.stats || { publishedCount: 0, totalPlays: 0, totalLikes: 0, activeJams: 0 };
            const msItems = (msData.items || []).map(p => Object.assign({ source: 'space' }, p));
            state.spaceScratchHasMore = false;

            $('stat-published-count').textContent = String(stats.publishedCount || 0);
            $('stat-total-plays').textContent = String(stats.totalPlays || 0);
            $('stat-total-likes').textContent = String(stats.totalLikes || 0);
            $('stat-active-jams').textContent = String(stats.activeJams || 0);

            state.spaceProjects = msItems;

            const reactionKeys = [];
            for (const p of state.spaceProjects.slice(0, 60)) {
                reactionKeys.push(makeReactionKey('space_project', p.id));
            }
            await fetchReactionsBatch(reactionKeys);
            renderSpaceProjects();
        } catch (err) {
            grid.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
        }
    }

    function renderSpaceProjects() {
        const grid = $('space-projects-grid');
        grid.innerHTML = '';
        if (state.spaceProjects.length === 0) {
            $('space-empty-state').classList.remove('hidden');
            $('btn-space-load-more').classList.add('hidden');
            return;
        }
        $('space-empty-state').classList.add('hidden');
        for (const p of state.spaceProjects) {
            const isScratch = p.source === 'scratch';
            const rKey = makeReactionKey(isScratch ? 'scratch_project' : 'space_project', p.id);
            const hasRec = Boolean(state.reactionsMap[rKey]);
            const r = getReactionState(isScratch ? 'scratch_project' : 'space_project', p.id);
            const effLikes = isScratch ? ((p.likes || 0) + (r.counts.likes || 0)) : (hasRec ? r.counts.likes : (p.likes || 0));
            const effStars = isScratch ? ((p.stars || 0) + (r.counts.stars || 0)) : (hasRec ? r.counts.stars : (p.stars || 0));
            const thumbSrc = p.thumbnail || Avatars.generateProjectThumbDataUrl(p.title, p.category);
            const card = document.createElement('div');
            card.className = 'space-card';
            card.innerHTML = `
                <div class="space-card-thumb">
                    <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(p.title)}" loading="lazy" />
                    <span class="space-card-cat ${isScratch ? 'source-badge-scratch' : 'source-badge-ms'}">${isScratch ? 'Scratch' : escapeHtml(p.category || 'MultiScratch')}</span>
                </div>
                <div class="space-card-body">
                    <h3 class="space-card-title">${escapeHtml(p.title)}</h3>
                    <p class="space-card-desc">${escapeHtml(p.description || (isScratch ? 'Play, See Inside, and Remix from Scratch!' : 'Playable inside MultiScratch Project Space!'))}</p>
                    ${p.remixedFrom ? `<div class="remix-lineage-tag">${UI_ICO.remix} Remixed from ${escapeHtml(p.remixedFrom.title)}</div>` : ''}
                    <div class="space-card-author">
                        ${isScratch && p.ownerAvatar && p.ownerAvatar.startsWith('http')
                            ? `<span class="ms-avatar ms-av-xs"><img src="${escapeHtml(p.ownerAvatar)}" alt="${escapeHtml(p.ownerName)}" /></span>`
                            : Avatars.renderAvatarHtml(p.ownerAvatar, p.ownerName, '#4f8cff', 'ms-av-xs')}
                        <span><strong>${escapeHtml(p.ownerName)}</strong></span>
                        ${p.teamName ? `<span class="team-mini-chip">${Avatars.renderTeamIconHtml(p.teamIcon, p.teamName, 'ms-team-xs')} ${escapeHtml(p.teamName)}</span>` : ''}
                    </div>
                </div>
                <div class="space-card-foot">
                    <div class="card-metrics">
                        <span>${UI_ICO.play} ${p.plays || 0}</span>
                        <span>${UI_ICO.like} ${effLikes}</span>
                        <span>${UI_ICO.star} ${effStars}</span>
                        <span>${UI_ICO.remix} ${p.remixes || 0}</span>
                    </div>
                    <div class="card-actions">
                        <button type="button" class="btn btn-xs btn-primary play-space-btn">${UI_ICO.play} Play</button>
                        <button type="button" class="btn btn-xs btn-secondary inside-space-btn" title="See Inside (read-only)">${UI_ICO.code}</button>
                        <button type="button" class="btn btn-xs btn-accent remix-space-btn">${UI_ICO.remix} Remix</button>
                    </div>
                </div>
            `;
            const openViewer = seeInside => isScratch ? openScratchInSpaceModal(p, seeInside) : openSpacePlayerModal(p.id, seeInside);
            card.querySelector('.space-card-thumb').addEventListener('click', () => openViewer(false));
            card.querySelector('.space-card-title').addEventListener('click', () => openViewer(false));
            card.querySelector('.play-space-btn').addEventListener('click', () => openViewer(false));
            card.querySelector('.inside-space-btn').addEventListener('click', () => openViewer(true));
            card.querySelector('.remix-space-btn').addEventListener('click', () => {
                openRemixLaunchModal({ kind: isScratch ? 'scratch' : 'space', id: p.id, title: p.title, author: p.ownerName });
            });
            grid.appendChild(card);
        }
        $('btn-space-load-more').classList.toggle('hidden', state.spaceSource === 'multiscratch' || !state.spaceScratchHasMore);
    }

    function updateSpaceSeeInsideUi(enabled) {
        state.spaceSeeInside = Boolean(enabled);
        $('space-see-inside-banner').classList.toggle('hidden', !state.spaceSeeInside);
        $('btn-space-see-inside').textContent = state.spaceSeeInside ? 'Back to Player' : 'See Inside';
        $('modal-space-player').classList.toggle('modal-see-inside-expanded', state.spaceSeeInside);
    }

    function getSpaceAuthorReactionTarget(p) {
        if (p && p.teamId) {
            return { targetType: 'team', targetId: p.teamId };
        }
        return { targetType: 'creator', targetId: (p && p.ownerName) || 'creator' };
    }

    function updateSpaceModalReactionsUi() {
        const p = state.currentSpaceProject;
        if (!p) return;
        const projType = p.source === 'scratch' ? 'scratch_project' : 'space_project';
        bindReactionBar({
            likeBtn: $('btn-space-like'),
            dislikeBtn: $('btn-space-dislike'),
            starBtn: $('btn-space-star'),
            likeCountEl: $('space-like-count'),
            dislikeCountEl: $('space-dislike-count'),
            starCountEl: $('space-star-count')
        }, projType, p.id, p.likes || 0);

        const authorTarget = getSpaceAuthorReactionTarget(p);
        bindReactionBar({
            followBtn: $('btn-author-follow'),
            likeBtn: $('btn-author-like'),
            dislikeBtn: $('btn-author-dislike'),
            starBtn: $('btn-author-star'),
            followCountEl: $('author-follow-count'),
            likeCountEl: $('author-like-count'),
            dislikeCountEl: $('author-dislike-count'),
            starCountEl: $('author-star-count')
        }, authorTarget.targetType, authorTarget.targetId, 0);
    }

    async function openScratchInSpaceModal(scratchItem, startSeeInside = false) {
        let meta = scratchItem;
        try {
            const fresh = await apiFetch(`${CONFIG.apiBase}/scratch/projects/${encodeURIComponent(scratchItem.id)}?_t=${Date.now()}`);
            if (fresh && fresh.project) meta = Object.assign({ source: 'scratch' }, fresh.project);
        } catch {
            meta = Object.assign({ source: 'scratch' }, scratchItem);
        }
        state.currentSpaceProject = meta;
        const isScratch = true;

        $('space-player-title').textContent = meta.title;
        $('space-player-source-badge').textContent = `Scratch #${meta.id}`;
        $('space-player-source-badge').className = 'badge-pill source-badge-scratch';
        $('space-player-category').textContent = meta.category || 'Scratch.mit.edu';
        $('space-player-author-avatar').innerHTML = (meta.authorImage || (meta.ownerAvatar && meta.ownerAvatar.startsWith('http')))
            ? `<span class="ms-avatar ms-av-md"><img src="${escapeHtml(meta.authorImage || meta.ownerAvatar)}" alt="${escapeHtml(meta.author || meta.ownerName)}" /></span>`
            : Avatars.renderAvatarHtml('preset:cat', meta.author || meta.ownerName, '#f59e0b', 'ms-av-md');
        const authorDisplay = meta.author || meta.ownerName;
        $('space-player-author').textContent = authorDisplay;
        $('space-player-team-chip').classList.add('hidden');

        $('space-player-instructions').textContent = meta.instructions || 'Click Green Flag to run this Scratch project, or click See Inside to explore its code read-only!';
        $('space-player-description').textContent = meta.description || `Loaded from scratch.mit.edu/projects/${meta.id}`;
        $('space-player-stats').textContent = `${meta.views ?? meta.plays ?? 0} views · ${meta.loves ?? meta.likes ?? 0} Scratch loves · ${meta.remixes || 0} remixes`;
        $('btn-space-download').classList.add('hidden');
        $('space-comment-form').classList.add('hidden');
        $('space-comments-list').innerHTML = '<div class="muted-text">This project is hosted on Scratch.mit.edu! You can play it, inspect its code with <strong>See Inside</strong>, react (Follow / Like / Dislike / Star), or <strong>Remix</strong> it into a live collaborative MultiScratch project.</div>';

        state.currentSpaceProject.ownerName = authorDisplay;
        await fetchReactionsBatch([
            makeReactionKey('scratch_project', meta.id),
            makeReactionKey('creator', authorDisplay)
        ]);
        updateSpaceModalReactionsUi();
        updateSpaceSeeInsideUi(Boolean(startSeeInside));

        $('space-player-loading').classList.remove('hidden');
        state.spacePreviewLoadTarget = {
            url: `${CONFIG.apiBase}/scratch/projects/${encodeURIComponent(meta.id)}/data?_t=${Date.now()}`
        };
        navigateUrl(`scratch/${encodeURIComponent(meta.id)}`, {
            title: `${meta.title} — MultiScratch`
        });
        openModal('modal-space-player');
        $('space-player-frame').src = buildPlayerEditorUrl();
    }

    async function openScratchProjectById(scratchId) {
        try {
            const res = await apiFetch(`${CONFIG.apiBase}/scratch/projects/${encodeURIComponent(scratchId)}?_t=${Date.now()}`);
            if (res && res.project) {
                await openScratchInSpaceModal(res.project, false);
                return;
            }
        } catch {
            // fallback to search by ID
        }
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/scratch/projects?q=${encodeURIComponent(scratchId)}&_t=${Date.now()}`);
            if (data.items && data.items[0]) {
                await openScratchInSpaceModal(data.items[0], false);
                return;
            }
        } catch {}
        showToast(`Could not load Scratch project #${scratchId}.`, 'error');
    }

    async function openSpacePlayerModal(projectId, startSeeInside = false) {
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/space/projects/${encodeURIComponent(projectId)}?_t=${Date.now()}`);
            const p = Object.assign({ source: 'space' }, data.project);
            state.currentSpaceProject = p;
            navigateUrl(`projects/${encodeURIComponent(p.id)}`, {
                title: `${p.title} — MultiScratch`
            });

            $('space-player-title').textContent = p.title;
            $('space-player-source-badge').textContent = 'MultiScratch';
            $('space-player-source-badge').className = 'badge-pill source-badge-ms';
            $('space-player-category').textContent = p.category || 'Games';
            $('space-player-author-avatar').innerHTML = Avatars.renderAvatarHtml(p.ownerAvatar, p.ownerName, '#4f8cff', 'ms-av-md');
            $('space-player-author').textContent = p.ownerName;

            const teamChip = $('space-player-team-chip');
            if (p.teamName) {
                teamChip.classList.remove('hidden');
                teamChip.innerHTML = `${Avatars.renderTeamIconHtml(p.teamIcon, p.teamName, 'ms-team-xs')} ${escapeHtml(p.teamName)}`;
            } else {
                teamChip.classList.add('hidden');
            }

            $('space-player-instructions').textContent = p.instructions || 'Click Green Flag and use keyboard / mouse to play!';
            $('space-player-description').textContent = p.description || 'Published with MultiScratch.';
            $('space-player-stats').textContent = `${p.plays} plays · ${p.remixes} remixes · ${p.commentsCount} comments`;
            $('btn-space-download').classList.remove('hidden');
            $('space-comment-form').classList.remove('hidden');

            const authorTarget = getSpaceAuthorReactionTarget(p);
            await fetchReactionsBatch([
                makeReactionKey('space_project', p.id),
                makeReactionKey(authorTarget.targetType, authorTarget.targetId)
            ]);
            updateSpaceModalReactionsUi();
            updateSpaceSeeInsideUi(Boolean(startSeeInside));

            renderSpaceComments(p.comments || []);
            $('space-player-loading').classList.remove('hidden');
            state.spacePreviewLoadTarget = {
                url: `${CONFIG.apiBase}/space/projects/${encodeURIComponent(p.id)}/sb3?_t=${Date.now()}`
            };
            openModal('modal-space-player');
            $('space-player-frame').src = buildPlayerEditorUrl();

            // Record play
            apiFetch(`${CONFIG.apiBase}/space/projects/${encodeURIComponent(p.id)}/play`, { method: 'POST' })
                .then(res => {
                    if (state.currentSpaceProject && state.currentSpaceProject.id === p.id) {
                        state.currentSpaceProject.plays = res.plays;
                        $('space-player-stats').textContent = `${res.plays} plays · ${state.currentSpaceProject.remixes} remixes · ${(state.currentSpaceProject.comments || []).length} comments`;
                    }
                })
                .catch(() => {});
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    function renderSpaceComments(comments) {
        const list = $('space-comments-list');
        list.innerHTML = '';
        if (!comments || comments.length === 0) {
            list.innerHTML = '<div class="muted-text">No comments yet. Be the first to share feedback!</div>';
            return;
        }
        for (const c of [...comments].reverse()) {
            const card = document.createElement('div');
            card.className = 'comment-card';
            card.innerHTML = `
                ${Avatars.renderAvatarHtml(c.authorAvatar, c.authorName, '#4f8cff', 'ms-av-sm')}
                <div class="comment-card-body">
                    <div class="comment-card-head">
                        <span><strong>${escapeHtml(c.authorName)}</strong>${c.teamName ? ` <span class="small-muted">(${escapeHtml(c.teamName)})</span>` : ''}</span>
                        <span class="small-muted">${escapeHtml(formatTime(c.createdAt))}</span>
                    </div>
                    <div>${escapeHtml(c.text)}</div>
                </div>
            `;
            list.appendChild(card);
        }
    }

    // --- GAME JAMS ---
    async function loadJams() {
        const grid = $('jams-grid');
        grid.innerHTML = '<div class="muted-text">Loading Game Jams...</div>';
        $('jams-empty-state').classList.add('hidden');
        try {
            const url = `${CONFIG.apiBase}/jams?q=${encodeURIComponent(state.jamsQuery)}&status=${encodeURIComponent(state.jamsStatus)}&_t=${Date.now()}`;
            const data = await apiFetch(url);
            state.jamsList = data.items || [];
            renderJamsGrid();
        } catch (err) {
            grid.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
        }
    }

    function renderJamsGrid() {
        const grid = $('jams-grid');
        grid.innerHTML = '';
        if (state.jamsList.length === 0) {
            $('jams-empty-state').classList.remove('hidden');
            return;
        }
        $('jams-empty-state').classList.add('hidden');
        for (const j of state.jamsList) {
            const card = document.createElement('div');
            card.className = 'jam-card';
            card.innerHTML = `
                <div class="jam-card-banner" style="background:linear-gradient(135deg, ${escapeHtml(j.accentColor)}, #0f172a);">
                    <div>${Avatars.renderJamIconHtml(j.icon, 'ms-team-md')}</div>
                    <span class="jam-status-pill">${escapeHtml(j.status)} &middot; ${escapeHtml(formatCountdown(j.endsAt, j.status))}</span>
                </div>
                <div class="jam-card-body">
                    <h3>${escapeHtml(j.title)}</h3>
                    <div class="jam-theme-pill">Theme: <strong>${escapeHtml(j.theme)}</strong></div>
                    <p class="space-card-desc">${escapeHtml(j.description || 'Create a Scratch/Xcratch game matching the theme and climb the leaderboard!')}</p>
                    <div class="space-card-author">
                        ${j.hostAvatar ? Avatars.renderAvatarHtml(j.hostAvatar, j.hostName, '#4f8cff', 'ms-av-xs') : ''}
                        <span>Hosted by <strong>${escapeHtml(j.hostName)}</strong></span>
                        ${j.hostTeamName ? `<span class="team-mini-chip">${Avatars.renderTeamIconHtml(j.hostTeamIcon, j.hostTeamName, 'ms-team-xs')} ${escapeHtml(j.hostTeamName)}</span>` : ''}
                    </div>
                </div>
                <div class="jam-card-foot">
                    <div class="card-metrics">
                        <span>${UI_ICO.game} ${j.entryCount} entries</span>
                        <span>${UI_ICO.star} ${j.totalVotes} votes</span>
                    </div>
                    <button type="button" class="btn btn-xs btn-accent open-jam-btn">Open Jam &rarr;</button>
                </div>
            `;
            card.querySelector('.open-jam-btn').addEventListener('click', () => openJamDetailModal(j.id));
            grid.appendChild(card);
        }
    }

    async function openJamDetailModal(jamId) {
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/jams/${encodeURIComponent(jamId)}?_t=${Date.now()}`);
            state.currentJam = data.jam;
            navigateUrl(`jams/${encodeURIComponent(jamId)}`, {
                title: `${data.jam.title} — MultiScratch Jam`
            });
            renderJamDetailModal();
            openModal('modal-jam-detail');
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    function renderJamDetailModal() {
        const j = state.currentJam;
        if (!j) return;
        $('jam-detail-icon').innerHTML = Avatars.renderJamIconHtml(j.icon || 'jam:trophy', 'ms-team-md');
        $('jam-detail-title').textContent = j.title;
        $('jam-detail-meta').textContent = `Hosted by ${j.hostName}${j.hostTeamName ? ` (${j.hostTeamName})` : ''} · ${j.status.toUpperCase()} · ${formatCountdown(j.endsAt, j.status)}`;
        $('jam-detail-theme').textContent = j.theme;
        $('jam-detail-desc').textContent = j.description || '';
        $('jam-detail-rules-box').textContent = j.rules ? `Rules: ${j.rules}` : '';

        const activeOwnedPub = Boolean(
            state.project &&
            state.member &&
            state.member.role === 'owner' &&
            state.project.published &&
            state.project.published.isPublished
        );
        $('jam-submit-active-proj').classList.toggle('hidden', !activeOwnedPub);
        $('jam-submit-hint').classList.toggle('hidden', activeOwnedPub);
        if (activeOwnedPub) {
            $('jam-submit-proj-name').textContent = state.project.published.title || state.project.name;
        }

        const list = $('jam-entries-list');
        list.innerHTML = '';
        const entries = j.entries || [];
        if (entries.length === 0) {
            list.innerHTML = '<div class="muted-text">No entries submitted yet! Publish your project and submit it here.</div>';
            return;
        }
        entries.forEach((e, idx) => {
            const thumb = e.thumbnail || Avatars.generateProjectThumbDataUrl(e.projectName, 'Games');
            const row = document.createElement('div');
            row.className = 'jam-entry-row';
            row.innerHTML = `
                <div class="jam-entry-left">
                    <div class="jam-rank">#${idx + 1}</div>
                    <img class="jam-entry-thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(e.projectName)}" />
                    <div>
                        <strong>${escapeHtml(e.projectName)}</strong>
                        <div class="small-muted" style="display:flex;align-items:center;gap:6px;">
                            ${Avatars.renderAvatarHtml(e.ownerAvatar, e.ownerName, '#4f8cff', 'ms-av-xs')}
                            <span>by ${escapeHtml(e.ownerName)}</span>
                            ${e.teamName ? `<span class="team-mini-chip">${Avatars.renderTeamIconHtml(e.teamIcon, e.teamName, 'ms-team-xs')} ${escapeHtml(e.teamName)}</span>` : ''}
                        </div>
                        ${e.note ? `<div class="small-muted" style="margin-top:2px;">"${escapeHtml(e.note)}"</div>` : ''}
                    </div>
                </div>
                <div class="card-actions">
                    <button type="button" class="btn btn-xs btn-primary jam-play-btn">▶ Play</button>
                    <button type="button" class="btn btn-xs btn-secondary jam-remix-btn">🔀 Remix</button>
                    <button type="button" class="btn btn-xs btn-accent jam-vote-btn">⭐ Vote (${e.votes})</button>
                </div>
            `;
            row.querySelector('.jam-play-btn').addEventListener('click', () => openSpacePlayerModal(e.projectId));
            row.querySelector('.jam-remix-btn').addEventListener('click', () => {
                openRemixLaunchModal({ kind: 'space', id: e.projectId, title: e.projectName, author: e.ownerName });
            });
            row.querySelector('.jam-vote-btn').addEventListener('click', async () => {
                try {
                    const res = await apiFetch(`${CONFIG.apiBase}/jams/${encodeURIComponent(j.id)}/vote`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ projectId: e.projectId, voterKey: getVoterKey() })
                    });
                    state.currentJam = res.jam;
                    renderJamDetailModal();
                    showToast(res.voted ? 'Vote counted!' : 'Vote removed.', 'success');
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
            list.appendChild(row);
        });
    }

    // --- TEAMS ---
    function updateActiveTeamReactionsUi(teamId) {
        bindReactionBar({
            followBtn: $('btn-active-team-follow'),
            likeBtn: $('btn-active-team-like'),
            dislikeBtn: $('btn-active-team-dislike'),
            starBtn: $('btn-active-team-star'),
            followCountEl: $('active-team-follow-count'),
            likeCountEl: $('active-team-like-count'),
            dislikeCountEl: $('active-team-dislike-count'),
            starCountEl: $('active-team-star-count')
        }, 'team', teamId, 0);
    }

    async function loadTeamsSection() {
        renderMyTeamsPanel();
        const q = $('teams-search-input').value.trim();
        const grid = $('all-teams-grid');
        grid.innerHTML = '<div class="muted-text">Loading Teams...</div>';
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/teams?q=${encodeURIComponent(q)}&_t=${Date.now()}`);
            state.teamsDirectory = data.items || [];
            await fetchReactionsBatch(state.teamsDirectory.map(t => makeReactionKey('team', t.id)));
            renderAllTeamsGrid();
        } catch (err) {
            grid.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
        }
    }

    async function renderMyTeamsPanel() {
        const panel = $('my-teams-panel');
        if (state.joinedTeams.length === 0) {
            panel.classList.add('hidden');
            return;
        }
        panel.classList.remove('hidden');

        const pills = $('my-teams-pills');
        pills.innerHTML = '';
        for (const t of state.joinedTeams) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `chip-btn${t.teamId === state.activeTeamId ? ' active' : ''}`;
            btn.innerHTML = `${escapeHtml(t.teamName)} (${escapeHtml(t.role)})`;
            btn.addEventListener('click', () => {
                state.activeTeamId = t.teamId;
                persistTeamsState();
                renderIdentityControls();
                renderMyTeamsPanel();
            });
            pills.appendChild(btn);
        }

        const active = getActiveTeamEntry();
        if (!active) {
            $('active-team-card').classList.add('hidden');
            return;
        }
        try {
            const data = await apiFetch(`${CONFIG.apiBase}/teams/${encodeURIComponent(active.teamId)}?_t=${Date.now()}`);
            const team = data.team;
            const viewer = data.viewerMember;
            state.activeTeamDetails = data;

            // Keep cached team icon/name synced
            active.teamName = team.name;
            active.teamIcon = team.icon;
            if (viewer) active.role = viewer.role;
            persistTeamsState();
            renderIdentityControls();

            $('active-team-card').classList.remove('hidden');
            $('active-team-icon-slot').innerHTML = Avatars.renderTeamIconHtml(team.icon, team.name, 'ms-team-lg');
            $('active-team-name').textContent = team.name;
            $('active-team-desc').textContent = team.description || 'No description set yet.';
            $('active-team-owner').textContent = team.ownerName;
            $('active-team-invite-code').textContent = team.inviteCode || '—';

            const isTeamOwner = Boolean(viewer && viewer.role === 'owner');
            $('active-team-role-badge').textContent = isTeamOwner ? 'Team Owner' : 'Member';
            $('active-team-role-badge').className = `role-badge ${isTeamOwner ? 'role-owner' : 'role-editor'}`;
            $('btn-edit-team').classList.toggle('hidden', !isTeamOwner);
            await fetchReactionsBatch([makeReactionKey('team', team.id)]);
            updateActiveTeamReactionsUi(team.id);

            const membersList = $('active-team-members');
            membersList.innerHTML = '';
            for (const m of (team.members || [])) {
                const item = document.createElement('div');
                item.className = 'team-member-item';
                item.innerHTML = `
                    <div class="team-member-left">
                        ${Avatars.renderAvatarHtml(m.avatar, m.displayName, m.color, 'ms-av-sm')}
                        <div>
                            <strong>${escapeHtml(m.displayName)}${viewer && viewer.memberKey === m.memberKey ? ' (You)' : ''}</strong>
                            <div class="small-muted">${m.role === 'owner' ? 'Team Owner' : 'Team Member'}</div>
                        </div>
                    </div>
                    <div class="team-member-acts"></div>
                `;
                if (isTeamOwner && m.role !== 'owner') {
                    const rmBtn = document.createElement('button');
                    rmBtn.type = 'button';
                    rmBtn.className = 'btn btn-xs btn-danger';
                    rmBtn.textContent = 'Remove';
                    rmBtn.addEventListener('click', async () => {
                        try {
                            await apiFetch(`${CONFIG.apiBase}/teams/${encodeURIComponent(team.id)}/members/${encodeURIComponent(m.memberKey)}`, {
                                method: 'DELETE'
                            });
                            renderMyTeamsPanel();
                            showToast(`Removed ${m.displayName} from team.`, 'info');
                        } catch (err) {
                            showToast(err.message, 'error');
                        }
                    });
                    item.querySelector('.team-member-acts').appendChild(rmBtn);
                }
                membersList.appendChild(item);
            }

            const projectsList = $('active-team-projects');
            projectsList.innerHTML = '';
            const projects = data.projects || [];
            if (projects.length === 0) {
                projectsList.innerHTML = '<div class="muted-text">Create a project while this team is active and all teammates will appear here!</div>';
            } else {
                for (const p of projects) {
                    const item = document.createElement('div');
                    item.className = 'team-project-item';
                    item.innerHTML = `
                        <div>
                            <strong>${escapeHtml(p.name)}</strong>
                            <div class="small-muted">by ${escapeHtml(p.ownerName)} &middot; ${p.isPublished ? 'Shared' : 'Private Draft'}</div>
                        </div>
                        <div></div>
                    `;
                    if (p.teamInviteCode) {
                        const joinBtn = document.createElement('button');
                        joinBtn.type = 'button';
                        joinBtn.className = 'btn btn-xs btn-primary';
                        joinBtn.textContent = 'Open Project';
                        joinBtn.addEventListener('click', () => joinProjectFromNotificationInvite(p.teamInviteCode));
                        item.lastElementChild.appendChild(joinBtn);
                    }
                    projectsList.appendChild(item);
                }
            }
        } catch (err) {
            $('active-team-card').classList.add('hidden');
            showToast(err.message, 'error');
        }
    }

    function renderAllTeamsGrid() {
        const grid = $('all-teams-grid');
        grid.innerHTML = '';
        if (state.teamsDirectory.length === 0) {
            grid.innerHTML = '<div class="empty-state"><div class="empty-icon">🛡️</div><h3>No Teams Created Yet</h3><p class="muted-text">Click <strong>+ Create Team</strong> to start your first collaborative team!</p></div>';
            return;
        }
        for (const t of state.teamsDirectory) {
            const r = getReactionState('team', t.id);
            const card = document.createElement('div');
            card.className = 'space-card';
            const previewAvatars = (t.membersPreview || []).map(m => Avatars.renderAvatarHtml(m.avatar, m.displayName, m.color, 'ms-av-xs')).join('');
            card.innerHTML = `
                <div class="space-card-body">
                    <div style="display:flex;align-items:center;gap:12px;">
                        ${Avatars.renderTeamIconHtml(t.icon, t.name, 'ms-team-md')}
                        <div>
                            <h3 style="margin:0;font-size:16px;">${escapeHtml(t.name)}</h3>
                            <div class="small-muted">Owner: ${escapeHtml(t.ownerName)} &middot; ${t.memberCount} member${t.memberCount === 1 ? '' : 's'}</div>
                        </div>
                    </div>
                    <p class="space-card-desc" style="margin-top:8px;">${escapeHtml(t.description || 'Collaborative Scratch & Xcratch Team')}</p>
                    <div class="reaction-bar" style="margin-top:6px;">
                        <button type="button" class="react-btn dir-follow-btn${r.mine.followed ? ' active-follow' : ''}">${UI_ICO.follow} ${r.counts.follows}</button>
                        <button type="button" class="react-btn dir-like-btn${r.mine.liked ? ' active-like' : ''}">${UI_ICO.like} ${r.counts.likes}</button>
                        <button type="button" class="react-btn dir-dislike-btn${r.mine.disliked ? ' active-dislike' : ''}">${UI_ICO.dislike} ${r.counts.dislikes}</button>
                        <button type="button" class="react-btn dir-star-btn${r.mine.starred ? ' active-star' : ''}">${UI_ICO.star} ${r.counts.stars}</button>
                    </div>
                    <div style="display:flex;align-items:center;gap:4px;margin-top:auto;padding-top:8px;">${previewAvatars}</div>
                </div>
                <div class="space-card-foot">
                    <span class="small-muted">${t.memberCount} creator${t.memberCount === 1 ? '' : 's'}</span>
                    <button type="button" class="btn btn-xs btn-primary join-dir-team-btn">Join Team</button>
                </div>
            `;
            const reactTeam = async action => {
                try {
                    await toggleReaction('team', t.id, action);
                    renderAllTeamsGrid();
                    if (state.activeTeamId === t.id) updateActiveTeamReactionsUi(t.id);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            };
            card.querySelector('.dir-follow-btn').addEventListener('click', () => reactTeam('follow'));
            card.querySelector('.dir-like-btn').addEventListener('click', () => reactTeam('like'));
            card.querySelector('.dir-dislike-btn').addEventListener('click', () => reactTeam('dislike'));
            card.querySelector('.dir-star-btn').addEventListener('click', () => reactTeam('star'));
            card.querySelector('.join-dir-team-btn').addEventListener('click', () => {
                $('team-join-name').value = t.name;
                $('team-join-invite').value = '';
                $('join-team-error').classList.add('hidden');
                openModal('modal-join-team');
            });
            grid.appendChild(card);
        }
    }

    function readFileAsBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const bytes = new Uint8Array(reader.result);
                let bin = '';
                const chunk = 0x8000;
                for (let i = 0; i < bytes.length; i += chunk) {
                    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
                }
                resolve(btoa(bin));
            };
            reader.onerror = () => reject(new Error('Failed to read file.'));
            reader.readAsArrayBuffer(file);
        });
    }

    function captureStageThumbnailFromEditor() {
        return new Promise(resolve => {
            const timer = setTimeout(() => {
                state.pendingStageThumbCallback = null;
                resolve(null);
            }, 1000);
            state.pendingStageThumbCallback = dataUrl => {
                clearTimeout(timer);
                resolve(dataUrl);
            };
            postToBridge({ type: 'host:capture-stage-thumb' });
        });
    }

    // --- INIT ---
    async function initApp() {
        // Load theme
        const savedTheme = readJsonStorage(THEME_KEY, 'light');
        applyTheme(savedTheme);
        if ($('footer-source-link') && CONFIG.sourceUrl) {
            $('footer-source-link').href = CONFIG.sourceUrl;
        }
        fetch(`${CONFIG.apiBase}/health`)
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (data && data.sourceUrl && $('footer-source-link')) {
                    $('footer-source-link').href = data.sourceUrl;
                }
            })
            .catch(() => {});

        // Load profile & teams
        const savedProfile = readJsonStorage(PROFILE_KEY, null);
        if (savedProfile && typeof savedProfile === 'object') {
            state.profile = {
                displayName: savedProfile.displayName || '',
                avatar: savedProfile.avatar || 'preset:cat',
                defaultRole: ['editor', 'tester', 'viewer'].includes(savedProfile.defaultRole) ? savedProfile.defaultRole : 'editor',
                allowNonScratch: Boolean(savedProfile.allowNonScratch),
                autoFullscreenEditor: Boolean(savedProfile.autoFullscreenEditor),
                theme: savedProfile.theme === 'light' ? 'light' : savedTheme
            };
        }
        const savedTeams = readJsonStorage(TEAMS_KEY, null);
        if (savedTeams && Array.isArray(savedTeams.joinedTeams)) {
            state.joinedTeams = savedTeams.joinedTeams;
            state.activeTeamId = savedTeams.activeTeamId || (state.joinedTeams[0] ? state.joinedTeams[0].teamId : null);
        }

        renderIdentityControls();
        renderRecentProjects();
        populateCreateTemplateSelect();
        refreshNotifications();
        state.notifTimer = setInterval(refreshNotifications, 12000);

        // Navigation & Header events
        $('btn-brand-home').addEventListener('click', () => switchPortalSection('create'));
        ['create', 'space', 'jams', 'teams', 'wiki'].forEach(s => {
            $(`nav-${s}`).addEventListener('click', () => switchPortalSection(s));
        });
        $('btn-open-maker').addEventListener('click', () => openMakerStudio({ updateUrl: true }));
        $('btn-maker-exit').addEventListener('click', () => closeMakerStudio({ updateUrl: true }));
        $('btn-maker-load-preset').addEventListener('click', () => {
            if (makerStudio) makerStudio.loadPreset($('maker-preset-select').value);
        });
        $('maker-preset-select').addEventListener('change', () => {
            if (makerStudio) makerStudio.loadPreset($('maker-preset-select').value);
        });
        $('maker-camera-select').addEventListener('change', () => {
            if (makerStudio) makerStudio.setCameraMode($('maker-camera-select').value);
        });
        $('btn-maker-join-room').addEventListener('click', () => {
            const room = $('maker-room-input').value.trim() || 'arena-1';
            if (makerStudio) makerStudio.joinRoom(room, state.profile.displayName || 'MakerPlayer');
            showToast(`Joined 3D room "${room}"`, 'success');
        });
        $('btn-maker-play').addEventListener('click', () => {
            if (makerStudio) makerStudio.play();
        });
        $('btn-maker-stop').addEventListener('click', () => {
            if (makerStudio) makerStudio.stop();
        });
        $('btn-maker-toggle-3d').addEventListener('click', () => {
            if (makerStudio) makerStudio.toggleGrid();
        });
        $('btn-maker-save-json').addEventListener('click', () => {
            if (!makerStudio) return;
            const json = makerStudio.exportGameJson();
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${($('maker-preset-select').value || 'maker-3d')}.maker3d.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        });
        $('btn-maker-load-json').addEventListener('click', () => $('maker-load-file').click());
        $('maker-load-file').addEventListener('change', async ev => {
            const f = ev.target.files[0];
            ev.target.value = '';
            if (!f || !makerStudio) return;
            try {
                const txt = await f.text();
                makerStudio.importGameJson(txt);
                showToast('Loaded Maker 3D project!', 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        $('btn-jump-space').addEventListener('click', () => switchPortalSection('space'));
        $('btn-empty-go-create').addEventListener('click', () => switchPortalSection('create'));
        $('btn-create-go-teams').addEventListener('click', () => switchPortalSection('teams'));
        $('btn-header-team').addEventListener('click', () => switchPortalSection('teams'));

        // Wiki search, 100-topic rendering, full-screen animated reader & quick jump buttons
        const WIKI_TOPICS = Array.isArray(window.MultiScratchWikiTopics) ? window.MultiScratchWikiTopics : [];
        let wikiTopic = 'all';
        let activeWikiId = null;

        const openWikiReader = id => {
            const item = WIKI_TOPICS.find(t => t.id === id);
            if (!item || !$('wiki-fullscreen-reader')) return;
            activeWikiId = item.id;
            $('wiki-reader-num').textContent = `#${item.id} of ${WIKI_TOPICS.length}`;
            $('wiki-reader-cat').textContent = item.topicLabel;
            $('wiki-reader-title').textContent = item.title;
            $('wiki-reader-summary').textContent = item.summary;
            const stepsEl = $('wiki-reader-steps');
            stepsEl.innerHTML = '';
            (item.steps || []).forEach(st => {
                const li = document.createElement('li');
                li.textContent = st;
                stepsEl.appendChild(li);
            });
            $('wiki-reader-tip').textContent = `Pro Tip: ${item.tip}`;
            $('btn-wiki-reader-prev').disabled = item.id <= 1;
            $('btn-wiki-reader-next').disabled = item.id >= WIKI_TOPICS.length;
            $('wiki-fullscreen-reader').classList.remove('hidden');
        };
        const closeWikiReader = () => {
            activeWikiId = null;
            if ($('wiki-fullscreen-reader')) $('wiki-fullscreen-reader').classList.add('hidden');
        };
        const renderWikiGrid = () => {
            const grid = $('wiki-grid');
            if (!grid) return;
            const q = ($('wiki-search-input')?.value || '').trim().toLowerCase();
            const list = WIKI_TOPICS.filter(t => {
                const topicOk = wikiTopic === 'all' || t.topic === wikiTopic;
                const textOk = !q || `${t.id} ${t.topicLabel} ${t.title} ${t.summary} ${(t.steps || []).join(' ')} ${t.tip}`.toLowerCase().includes(q);
                return topicOk && textOk;
            });
            grid.innerHTML = '';
            list.forEach(item => {
                const card = document.createElement('article');
                card.className = 'wiki-card';
                card.tabIndex = 0;
                card.innerHTML = `
                    <div class="wiki-card-head">
                        <span class="wiki-tag">${escapeHtml(item.topicLabel)}</span>
                        <span class="wiki-num">#${item.id}</span>
                    </div>
                    <h3>${escapeHtml(item.title)}</h3>
                    <p class="wiki-card-summary">${escapeHtml(item.summary)}</p>
                    <div class="wiki-card-cta">Click to read full-screen &rarr;</div>
                `;
                card.addEventListener('click', () => openWikiReader(item.id));
                card.addEventListener('keydown', ev => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        openWikiReader(item.id);
                    }
                });
                grid.appendChild(card);
            });
            if ($('wiki-count-bar')) {
                $('wiki-count-bar').textContent = `Showing ${list.length} of ${WIKI_TOPICS.length} topics — click any topic to open full-screen`;
            }
            if ($('wiki-empty')) $('wiki-empty').classList.toggle('hidden', list.length > 0);
        };
        renderWikiGrid();
        if ($('wiki-search-input')) $('wiki-search-input').addEventListener('input', renderWikiGrid);
        document.querySelectorAll('#wiki-topic-bar .chip-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                wikiTopic = btn.dataset.wtopic || 'all';
                document.querySelectorAll('#wiki-topic-bar .chip-btn').forEach(b => b.classList.toggle('active', b === btn));
                renderWikiGrid();
            });
        });
        if ($('btn-wiki-reader-close')) $('btn-wiki-reader-close').addEventListener('click', closeWikiReader);
        if ($('wiki-fullscreen-reader')) {
            $('wiki-fullscreen-reader').addEventListener('click', ev => {
                if (ev.target === $('wiki-fullscreen-reader')) closeWikiReader();
            });
        }
        if ($('btn-wiki-reader-prev')) {
            $('btn-wiki-reader-prev').addEventListener('click', () => {
                if (activeWikiId && activeWikiId > 1) openWikiReader(activeWikiId - 1);
            });
        }
        if ($('btn-wiki-reader-next')) {
            $('btn-wiki-reader-next').addEventListener('click', () => {
                if (activeWikiId && activeWikiId < WIKI_TOPICS.length) openWikiReader(activeWikiId + 1);
            });
        }
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape' && activeWikiId !== null) closeWikiReader();
        });
        if ($('btn-wiki-go-create')) $('btn-wiki-go-create').addEventListener('click', () => switchPortalSection('create'));
        if ($('btn-wiki-go-templates')) $('btn-wiki-go-templates').addEventListener('click', () => $('btn-open-scratch-browser')?.click());
        if ($('btn-wiki-go-maker')) $('btn-wiki-go-maker').addEventListener('click', () => openMakerStudio({ updateUrl: true }));
        $('btn-theme-toggle').addEventListener('click', toggleTheme);
        $('btn-ws-theme').addEventListener('click', toggleTheme);
        if ($('btn-ws-fullscreen')) {
            $('btn-ws-fullscreen').addEventListener('click', () => {
                const isFs = $('workspace-view').classList.contains('ms-immersive-fs');
                setWorkspaceFullscreen(!isFs, !isFs);
            });
        }
        $('btn-my-profile').addEventListener('click', openProfileModal);
        $('btn-edit-my-look').addEventListener('click', openProfileModal);

        // Notifications Popover
        const toggleNotifPop = ev => {
            ev.stopPropagation();
            const pop = $('notifications-popover');
            const opening = pop.classList.contains('hidden');
            pop.classList.toggle('hidden', !opening);
            if (opening) {
                renderNotificationsPopover();
                refreshNotifications();
            }
        };
        $('btn-notifications').addEventListener('click', toggleNotifPop);
        $('btn-ws-notifs').addEventListener('click', toggleNotifPop);
        $('notifications-popover').addEventListener('click', ev => ev.stopPropagation());
        $('btn-mark-all-read').addEventListener('click', async () => {
            try {
                await apiFetch(`${CONFIG.apiBase}/notifications/read`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ids: 'all' })
                });
                state.notifications.forEach(n => { n.read = true; });
                state.unreadNotifications = 0;
                renderNotificationBadges();
                renderNotificationsPopover();
            } catch {}
        });

        // Personal Profile Form
        $('profile-avatar-file').addEventListener('change', async ev => {
            const f = ev.target.files[0];
            ev.target.value = '';
            if (!f) return;
            try {
                const url = await Avatars.resizeImageFileToDataUrl(f, 128, 0.84);
                state.editingProfileAvatar = url;
                $('profile-current-preview').innerHTML = Avatars.renderAvatarHtml(url, $('profile-display-name').value || 'You', '#4f8cff', 'ms-av-lg');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        $('profile-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const displayName = $('profile-display-name').value.trim();
            if (!displayName) return;
            if (!validateSafetyFields($('profile-safety-box'), [[displayName, 'Display name']])) {
                return;
            }
            const pickedRole = $('profile-default-role') ? $('profile-default-role').value : state.profile.defaultRole;
            const pickedNs = $('profile-default-non-scratch') ? Boolean($('profile-default-non-scratch').checked) : state.profile.allowNonScratch;
            const pickedAutoFs = $('profile-auto-fullscreen') ? Boolean($('profile-auto-fullscreen').checked) : state.profile.autoFullscreenEditor;
            const pickedTheme = $('profile-theme') ? $('profile-theme').value : state.theme;
            saveProfilePatch({
                displayName,
                avatar: state.editingProfileAvatar || 'preset:cat',
                defaultRole: pickedRole,
                allowNonScratch: pickedNs,
                autoFullscreenEditor: pickedAutoFs,
                theme: pickedTheme
            }, true);
            if (pickedTheme && pickedTheme !== state.theme) {
                applyTheme(pickedTheme);
            }

            // Sync personal profile picture to joined teams
            for (const jt of state.joinedTeams) {
                try {
                    await apiFetch(`${CONFIG.apiBase}/teams/${encodeURIComponent(jt.teamId)}/profile`, {
                        method: 'PATCH',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-MultiScratch-Team-Token': jt.teamToken
                        },
                        body: JSON.stringify({
                            displayName: state.profile.displayName,
                            avatar: state.profile.avatar
                        })
                    });
                } catch {}
            }
            if (state.portalSection === 'teams') renderMyTeamsPanel();
            closeAllModals();
            showToast('Saved your Profile Name, Look & Project Defaults!', 'success');
        });

        // Create / Join Project Auth Tabs
        $('tab-join').addEventListener('click', () => switchAuthTab('join'));
        $('tab-create').addEventListener('click', () => switchAuthTab('create'));

        // Templates Explorer events (Built-in Pre-Made + Scratch.mit.edu Templates!)
        $('btn-open-scratch-browser').addEventListener('click', () => {
            stopTestingScratchProject(false);
            openModal('modal-scratch-browser');
            switchTemplatesModalTab('builtin');
        });
        if ($('btn-space-open-templates')) {
            $('btn-space-open-templates').addEventListener('click', () => {
                stopTestingScratchProject(false);
                openModal('modal-scratch-browser');
                switchTemplatesModalTab('builtin');
            });
        }
        if ($('tab-templates-builtin')) {
            $('tab-templates-builtin').addEventListener('click', () => switchTemplatesModalTab('builtin'));
        }
        if ($('tab-templates-scratch')) {
            $('tab-templates-scratch').addEventListener('click', () => switchTemplatesModalTab('scratch'));
        }
        if ($('builtin-templates-cat-bar')) {
            $('builtin-templates-cat-bar').querySelectorAll('.chip-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    $('builtin-templates-cat-bar').querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    state.templateCategory = btn.dataset.tcat || 'All';
                    renderBuiltinTemplates();
                });
            });
        }
        $('btn-quick-scratch-load').addEventListener('click', async () => {
            const raw = $('quick-scratch-id-input').value.trim();
            if (!raw) {
                $('btn-open-scratch-browser').click();
                return;
            }
            try {
                const data = await apiFetch(`${CONFIG.apiBase}/scratch/projects?q=${encodeURIComponent(raw)}&_t=${Date.now()}`);
                if (!data.items || data.items.length === 0) {
                    showToast('Could not find an active Scratch template matching that ID or URL.', 'error');
                    return;
                }
                openModal('modal-scratch-browser');
                switchTemplatesModalTab('scratch');
                startTestingScratchProject(data.items[0]);
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        $('btn-scratch-search-go').addEventListener('click', () => {
            state.scratchQuery = $('scratch-search-input').value.trim();
            state.scratchCategory = $('scratch-category-select').value;
            loadScratchCatalog(false);
        });
        $('scratch-search-input').addEventListener('keydown', ev => {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                $('btn-scratch-search-go').click();
            }
        });
        $('scratch-category-select').addEventListener('change', () => {
            state.scratchCategory = $('scratch-category-select').value;
            loadScratchCatalog(false);
        });
        $('scratch-mode-bar').querySelectorAll('.chip-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $('scratch-mode-bar').querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.scratchMode = btn.dataset.mode;
                loadScratchCatalog(false);
            });
        });
        $('btn-scratch-load-more').addEventListener('click', () => loadScratchCatalog(true));
        $('btn-scratch-player-back').addEventListener('click', () => stopTestingScratchProject(state.activeTemplatesTab === 'scratch'));
        $('btn-scratch-player-restart').addEventListener('click', () => {
            if ($('scratch-player-frame').contentWindow) {
                postToIframe($('scratch-player-frame'), { type: 'host:preview-restart' }, window.location.origin);
            }
        });
        const toggleScratchSeeInside = enabled => {
            const next = enabled !== undefined ? Boolean(enabled) : !state.scratchSeeInside;
            updateScratchSeeInsideUi(next);
            if ($('scratch-player-frame').contentWindow) {
                postToIframe($('scratch-player-frame'), { type: 'host:preview-set-see-inside', enabled: next }, window.location.origin);
            }
        };
        $('btn-scratch-see-inside').addEventListener('click', () => toggleScratchSeeInside());
        $('btn-scratch-back-player').addEventListener('click', () => toggleScratchSeeInside(false));

        const bindScratchStageReaction = (btnId, getTarget, action) => {
            $(btnId).addEventListener('click', async () => {
                if (!state.testingScratchItem) return;
                const tgt = getTarget(state.testingScratchItem);
                try {
                    await toggleReaction(tgt.targetType, tgt.targetId, action);
                    updateScratchPlayerReactionButtons();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        };
        bindScratchStageReaction('btn-scratch-like', it => ({ targetType: 'scratch_project', targetId: it.id }), 'like');
        bindScratchStageReaction('btn-scratch-dislike', it => ({ targetType: 'scratch_project', targetId: it.id }), 'dislike');
        bindScratchStageReaction('btn-scratch-star', it => ({ targetType: 'scratch_project', targetId: it.id }), 'star');
        bindScratchStageReaction('btn-scratch-author-follow', it => ({ targetType: 'creator', targetId: it.author }), 'follow');
        bindScratchStageReaction('btn-scratch-author-like', it => ({ targetType: 'creator', targetId: it.author }), 'like');
        bindScratchStageReaction('btn-scratch-author-dislike', it => ({ targetType: 'creator', targetId: it.author }), 'dislike');
        bindScratchStageReaction('btn-scratch-author-star', it => ({ targetType: 'creator', targetId: it.author }), 'star');

        $('btn-scratch-player-remix').addEventListener('click', async () => {
            if (state.testingBuiltinTemplate && Templates) {
                const tpl = state.testingBuiltinTemplate;
                openRemixLaunchModal({
                    kind: 'template',
                    id: tpl.id,
                    title: tpl.title,
                    author: tpl.author || 'MultiScratch Studio',
                    exportedSb3Base64: Templates.buildSb3Base64(tpl.id)
                });
                return;
            }
            if (!state.testingScratchItem) return;
            const exportedBase64 = await exportTestedScratchProjectSb3();
            const item = state.testingScratchItem;
            openRemixLaunchModal({
                kind: 'scratch',
                id: item.id,
                title: item.title,
                author: item.author,
                exportedSb3Base64: exportedBase64
            });
        });

        // Quick Scratch navbar search -> Explore
        const headerSearchForm = $('header-quick-search-form');
        const headerSearchInput = $('header-quick-search-input');
        if (headerSearchForm && headerSearchInput) {
            headerSearchForm.addEventListener('submit', ev => {
                ev.preventDefault();
                const q = headerSearchInput.value.trim();
                $('space-search-input').value = q;
                switchPortalSection('space');
                state.spaceQuery = q;
                loadSpaceProjects(false);
            });
        }

        // Space Filters & Player Modal Actions
        const triggerSpaceSearch = () => {
            state.spaceQuery = $('space-search-input').value.trim();
            loadSpaceProjects(false);
        };
        $('space-search-input').addEventListener('input', () => {
            clearTimeout(state._spaceSearchTimer);
            state._spaceSearchTimer = setTimeout(triggerSpaceSearch, 280);
        });
        $('space-source-bar').querySelectorAll('.chip-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $('space-source-bar').querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.spaceSource = btn.dataset.source;
                loadSpaceProjects(false);
            });
        });
        $('space-category-bar').querySelectorAll('.chip-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $('space-category-bar').querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.spaceCategory = btn.dataset.cat;
                loadSpaceProjects(false);
            });
        });
        $('space-sort-select').addEventListener('change', () => {
            state.spaceSort = $('space-sort-select').value;
            loadSpaceProjects(false);
        });
        $('btn-space-load-more').addEventListener('click', () => loadSpaceProjects(true));
        $('btn-space-restart').addEventListener('click', () => {
            if ($('space-player-frame').contentWindow) {
                postToIframe($('space-player-frame'), { type: 'host:preview-restart' }, window.location.origin);
            }
        });
        const toggleSpaceSeeInside = enabled => {
            const next = enabled !== undefined ? Boolean(enabled) : !state.spaceSeeInside;
            updateSpaceSeeInsideUi(next);
            if ($('space-player-frame').contentWindow) {
                postToIframe($('space-player-frame'), { type: 'host:preview-set-see-inside', enabled: next }, window.location.origin);
            }
        };
        $('btn-space-see-inside').addEventListener('click', () => toggleSpaceSeeInside());
        $('btn-space-back-player').addEventListener('click', () => toggleSpaceSeeInside(false));

        const bindSpaceReactionBtn = (btnId, getTarget, action) => {
            $(btnId).addEventListener('click', async () => {
                if (!state.currentSpaceProject) return;
                const tgt = getTarget(state.currentSpaceProject);
                try {
                    await toggleReaction(tgt.targetType, tgt.targetId, action);
                    updateSpaceModalReactionsUi();
                    if (state.portalSection === 'space') renderSpaceProjects();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        };
        bindSpaceReactionBtn('btn-space-like', p => ({ targetType: p.source === 'scratch' ? 'scratch_project' : 'space_project', targetId: p.id }), 'like');
        bindSpaceReactionBtn('btn-space-dislike', p => ({ targetType: p.source === 'scratch' ? 'scratch_project' : 'space_project', targetId: p.id }), 'dislike');
        bindSpaceReactionBtn('btn-space-star', p => ({ targetType: p.source === 'scratch' ? 'scratch_project' : 'space_project', targetId: p.id }), 'star');
        bindSpaceReactionBtn('btn-author-follow', getSpaceAuthorReactionTarget, 'follow');
        bindSpaceReactionBtn('btn-author-like', getSpaceAuthorReactionTarget, 'like');
        bindSpaceReactionBtn('btn-author-dislike', getSpaceAuthorReactionTarget, 'dislike');
        bindSpaceReactionBtn('btn-author-star', getSpaceAuthorReactionTarget, 'star');

        $('btn-space-remix').addEventListener('click', async () => {
            if (!state.currentSpaceProject) return;
            const p = state.currentSpaceProject;
            const exported = p.source === 'scratch' ? await exportPreviewFrameSb3($('space-player-frame')) : null;
            openRemixLaunchModal({
                kind: p.source === 'scratch' ? 'scratch' : 'space',
                id: p.id,
                title: p.title,
                author: p.ownerName,
                exportedSb3Base64: exported
            });
        });

        // Active Team Reactions
        const bindActiveTeamReact = (btnId, action) => {
            $(btnId).addEventListener('click', async () => {
                const active = getActiveTeamEntry();
                if (!active) return;
                try {
                    await toggleReaction('team', active.teamId, action);
                    updateActiveTeamReactionsUi(active.teamId);
                    renderAllTeamsGrid();
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        };
        bindActiveTeamReact('btn-active-team-follow', 'follow');
        bindActiveTeamReact('btn-active-team-like', 'like');
        bindActiveTeamReact('btn-active-team-dislike', 'dislike');
        bindActiveTeamReact('btn-active-team-star', 'star');
        $('btn-space-download').addEventListener('click', () => {
            if (!state.currentSpaceProject) return;
            const a = document.createElement('a');
            a.href = `${CONFIG.apiBase}/space/projects/${encodeURIComponent(state.currentSpaceProject.id)}/sb3?_t=${Date.now()}`;
            a.download = `${state.currentSpaceProject.title.replace(/[^a-z0-9_-]+/gi, '_')}.sb3`;
            document.body.appendChild(a);
            a.click();
            a.remove();
        });
        $('btn-space-copy-link').addEventListener('click', async () => {
            if (!state.currentSpaceProject) return;
            const shareUrl = state.currentSpaceProject.source === 'scratch'
                ? buildScratchShareUrl(state.currentSpaceProject.id)
                : buildSpaceUrl(state.currentSpaceProject.id);
            await navigator.clipboard.writeText(shareUrl).catch(() => {});
            showToast('Project link copied!', 'success');
        });
        if (Safety) {
            Safety.mountSafeChips($('space-comment-safe-chips'), $('space-comment-input'));
            Safety.mountSafeChips($('chat-safe-chips'), $('chat-input'));
            Safety.attachInputGuard($('space-comment-input'), $('space-comment-safety-box'), 'Comment');
            Safety.attachInputGuard($('chat-input'), $('chat-safety-box'), 'Chat message');
            Safety.attachInputGuard($('create-project-name'), $('create-safety-box'), 'Project name');
            Safety.attachInputGuard($('create-owner-name'), $('create-safety-box'), 'Your name');
            Safety.attachInputGuard($('join-display-name'), $('join-safety-box'), 'Display name');
            Safety.attachInputGuard($('invite-display-name'), $('invite-safety-box'), 'Display name');
            Safety.attachInputGuard($('profile-display-name'), $('profile-safety-box'), 'Display name');
            Safety.attachInputGuard($('publish-title'), $('publish-safety-box'), 'Project title');
            Safety.attachInputGuard($('publish-description'), $('publish-safety-box'), 'Description');
            Safety.attachInputGuard($('publish-instructions'), $('publish-safety-box'), 'Instructions');
            Safety.attachInputGuard($('team-create-name'), $('team-create-safety-box'), 'Team name');
            Safety.attachInputGuard($('team-create-desc'), $('team-create-safety-box'), 'Team description');
            Safety.attachInputGuard($('team-join-display'), $('team-join-safety-box'), 'Display name');
            Safety.attachInputGuard($('edit-team-name'), $('edit-team-safety-box'), 'Team name');
            Safety.attachInputGuard($('edit-team-desc'), $('edit-team-safety-box'), 'Team description');
            Safety.attachInputGuard($('jam-create-title'), $('jam-safety-box'), 'Jam title');
            Safety.attachInputGuard($('jam-create-theme'), $('jam-safety-box'), 'Jam theme');
            Safety.attachInputGuard($('jam-submit-note'), $('jam-submit-safety-box'), 'Submission note');
        }

        $('space-comment-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            if (!state.currentSpaceProject) return;
            const text = $('space-comment-input').value.trim();
            if (!text) return;
            if (!validateSafetyFields($('space-comment-safety-box'), [[text, 'Comment']])) return;
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/space/projects/${encodeURIComponent(state.currentSpaceProject.id)}/comments`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        authorName: state.profile.displayName || (state.member && state.member.displayName) || 'Creator',
                        authorAvatar: state.profile.avatar,
                        text
                    })
                });
                $('space-comment-input').value = '';
                state.currentSpaceProject.comments = state.currentSpaceProject.comments || [];
                state.currentSpaceProject.comments.push(res.comment);
                renderSpaceComments(state.currentSpaceProject.comments);
            } catch (err) {
                if (Safety && /inappropriate/i.test(String(err.message || ''))) {
                    Safety.renderWordBox($('space-comment-safety-box'), { ok: false, message: err.message });
                }
                showToast(err.message, 'error');
            }
        });

        // Remix Form Submit
        $('remix-launch-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            if (!state.pendingRemix) return;
            const errBox = $('remix-error');
            errBox.classList.add('hidden');
            const name = $('remix-project-name').value.trim();
            const password = $('remix-project-password').value;
            const ownerName = $('remix-owner-name').value.trim();
            if (!validateSafetyFields($('remix-safety-box'), [[name, 'Project name'], [ownerName, 'Your name']])) {
                return;
            }
            const submitBtn = $('remix-submit-btn');
            submitBtn.disabled = true;
            submitBtn.textContent = 'Creating Remix...';
            const autoInviteTeam = Boolean($('remix-auto-invite-team').checked);
            const activeTeam = getActiveTeamEntry();

            saveProfilePatch({ displayName: ownerName }, false);

            try {
                const endpoint = state.pendingRemix.kind === 'template'
                    ? `${CONFIG.apiBase}/projects`
                    : (state.pendingRemix.kind === 'scratch'
                        ? `${CONFIG.apiBase}/scratch/projects/${encodeURIComponent(state.pendingRemix.id)}/remix`
                        : `${CONFIG.apiBase}/space/projects/${encodeURIComponent(state.pendingRemix.id)}/remix`);

                const data = await apiFetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name,
                        password,
                        ownerName,
                        ownerAvatar: state.profile.avatar,
                        initialSb3Base64: state.pendingRemix.exportedSb3Base64 || undefined,
                        teamId: activeTeam ? activeTeam.teamId : undefined,
                        autoInviteTeam
                    })
                });
                saveOwnerToken(name, data.ownerToken);
                state.pendingRemix = null;
                enterWorkspace(data, { ownerPin: data.ownerPin });
                showToast('Remix created! Start building together live!', 'success');
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Create Remix & Open Editor';
            }
        });

        // Game Jams Events
        $('jams-search-input').addEventListener('input', () => {
            clearTimeout(state._jamSearchTimer);
            state._jamSearchTimer = setTimeout(() => {
                state.jamsQuery = $('jams-search-input').value.trim();
                loadJams();
            }, 250);
        });
        $('jams-status-bar').querySelectorAll('.chip-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $('jams-status-bar').querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.jamsStatus = btn.dataset.status;
                loadJams();
            });
        });
        const openHostJam = () => {
            $('host-jam-error').classList.add('hidden');
            syncDefaultNameInputs();
            openModal('modal-host-jam');
        };
        $('btn-open-host-jam').addEventListener('click', openHostJam);
        $('btn-empty-host-jam').addEventListener('click', openHostJam);
        $('host-jam-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('host-jam-error');
            errBox.classList.add('hidden');
            const jTitle = $('jam-create-title').value.trim();
            const jHost = $('jam-create-host').value.trim();
            const jTheme = $('jam-create-theme').value.trim();
            const jDesc = $('jam-create-desc').value.trim();
            const jRules = $('jam-create-rules').value.trim();
            if (!validateSafetyFields($('jam-safety-box'), [
                [jTitle, 'Jam title'],
                [jHost, 'Host name'],
                [jTheme, 'Jam theme'],
                [jDesc, 'Jam description'],
                [jRules, 'Jam rules']
            ])) {
                return;
            }
            const now = Date.now();
            const hours = parseInt($('jam-create-duration').value, 10) || 168;
            const activeTeam = getActiveTeamEntry();
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/jams`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        title: jTitle,
                        hostName: jHost,
                        hostAvatar: state.profile.avatar,
                        theme: jTheme,
                        icon: $('jam-create-icon').value,
                        accentColor: $('jam-create-color').value,
                        description: jDesc,
                        rules: jRules,
                        startsAt: now,
                        endsAt: now + hours * 3600 * 1000,
                        teamId: activeTeam ? activeTeam.teamId : undefined
                    })
                });
                closeAllModals();
                loadJams();
                showToast(`Game Jam "${res.jam.title}" launched!`, 'success');
                openJamDetailModal(res.jam.id);
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });
        $('btn-jam-submit-entry').addEventListener('click', async () => {
            if (!state.currentJam || !state.project) return;
            const noteText = $('jam-submit-note').value.trim();
            if (!validateSafetyFields($('jam-submit-safety-box'), [[noteText, 'Submission note']])) return;
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/jams/${encodeURIComponent(state.currentJam.id)}/submit`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ note: noteText })
                });
                state.currentJam = res.jam;
                $('jam-submit-note').value = '';
                renderJamDetailModal();
                showToast('Submitted your project to the Game Jam!', 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });

        // Teams Events
        $('teams-search-input').addEventListener('input', () => {
            clearTimeout(state._teamSearchTimer);
            state._teamSearchTimer = setTimeout(loadTeamsSection, 250);
        });
        $('btn-open-create-team').addEventListener('click', () => {
            state.createTeamIcon = 'team:rocket';
            renderPickerGrid('create-team-icon-picker', Avatars.TEAM_ICONS, state.createTeamIcon, true, id => {
                state.createTeamIcon = id;
            });
            $('create-team-error').classList.add('hidden');
            syncDefaultNameInputs();
            openModal('modal-create-team');
        });
        $('create-team-icon-file').addEventListener('change', async ev => {
            const f = ev.target.files[0];
            ev.target.value = '';
            if (!f) return;
            try {
                state.createTeamIcon = await Avatars.resizeImageFileToDataUrl(f, 128, 0.84);
                showToast('Custom Team Icon ready!', 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        $('create-team-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('create-team-error');
            errBox.classList.add('hidden');
            const tName = $('team-create-name').value.trim();
            const tDesc = $('team-create-desc').value.trim();
            const ownerName = $('team-create-owner').value.trim();
            if (!validateSafetyFields($('team-create-safety-box'), [
                [tName, 'Team name'],
                [tDesc, 'Team description'],
                [ownerName, 'Your name']
            ])) {
                return;
            }
            if (!state.profile.displayName && ownerName) {
                state.profile.displayName = ownerName;
                writeJsonStorage(PROFILE_KEY, state.profile);
            }
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/teams`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: tName,
                        description: tDesc,
                        icon: state.createTeamIcon,
                        ownerName,
                        ownerAvatar: state.profile.avatar,
                        password: $('team-create-password').value
                    })
                });
                addOrUpdateJoinedTeam(res);
                closeAllModals();
                loadTeamsSection();
                showToast(`Team "${res.team.name}" created!`, 'success');
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        $('btn-open-join-team').addEventListener('click', () => {
            $('join-team-error').classList.add('hidden');
            syncDefaultNameInputs();
            openModal('modal-join-team');
        });
        $('join-team-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('join-team-error');
            errBox.classList.add('hidden');
            const displayName = $('team-join-display').value.trim();
            if (!validateSafetyFields($('team-join-safety-box'), [[displayName, 'Display name']])) {
                return;
            }
            if (!state.profile.displayName && displayName) {
                state.profile.displayName = displayName;
                writeJsonStorage(PROFILE_KEY, state.profile);
            }
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/teams/join`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        teamName: $('team-join-name').value.trim(),
                        password: $('team-join-password').value,
                        inviteCode: $('team-join-invite').value.trim(),
                        displayName,
                        avatar: state.profile.avatar
                    })
                });
                addOrUpdateJoinedTeam(res);
                closeAllModals();
                loadTeamsSection();
                showToast(`Joined team "${res.team.name}"!`, 'success');
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        $('btn-copy-team-invite').addEventListener('click', async () => {
            const team = state.activeTeamDetails && state.activeTeamDetails.team;
            if (!team || !team.inviteCode) return;
            await navigator.clipboard.writeText(buildTeamInviteUrl(team.inviteCode)).catch(() => {});
            showToast('Team Invite Link copied!', 'success');
        });
        $('btn-leave-team-local').addEventListener('click', () => {
            const active = getActiveTeamEntry();
            if (!active) return;
            state.joinedTeams = state.joinedTeams.filter(t => t.teamId !== active.teamId);
            state.activeTeamId = state.joinedTeams[0] ? state.joinedTeams[0].teamId : null;
            persistTeamsState();
            renderIdentityControls();
            loadTeamsSection();
        });

        $('btn-edit-team').addEventListener('click', () => {
            const team = state.activeTeamDetails && state.activeTeamDetails.team;
            if (!team) return;
            state.editTeamIcon = team.icon || 'team:rocket';
            $('edit-team-name').value = team.name;
            $('edit-team-desc').value = team.description || '';
            $('edit-team-error').classList.add('hidden');
            renderPickerGrid('edit-team-icon-picker', Avatars.TEAM_ICONS, state.editTeamIcon, true, id => {
                state.editTeamIcon = id;
            });
            openModal('modal-edit-team');
        });
        $('edit-team-icon-file').addEventListener('change', async ev => {
            const f = ev.target.files[0];
            ev.target.value = '';
            if (!f) return;
            try {
                state.editTeamIcon = await Avatars.resizeImageFileToDataUrl(f, 128, 0.84);
                showToast('Custom Team Icon loaded!', 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        $('edit-team-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('edit-team-error');
            errBox.classList.add('hidden');
            const active = getActiveTeamEntry();
            if (!active) return;
            const eName = $('edit-team-name').value.trim();
            const eDesc = $('edit-team-desc').value.trim();
            if (!validateSafetyFields($('edit-team-safety-box'), [
                [eName, 'Team name'],
                [eDesc, 'Team description']
            ])) {
                return;
            }
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/teams/${encodeURIComponent(active.teamId)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: eName,
                        description: eDesc,
                        icon: state.editTeamIcon
                    })
                });
                active.teamName = res.team.name;
                active.teamIcon = res.team.icon;
                persistTeamsState();
                renderIdentityControls();
                closeAllModals();
                loadTeamsSection();
                showToast('Team icon, name & description updated!', 'success');
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        // Custom page URL routing & deep links (/multiscratch/editor, /projects/<id>, /scratch/<id>, /jams/<id>, /teams, /invite/<code>)
        async function applyRouteFromLocation(fromPopState = false) {
            state.isHandlingPopState = Boolean(fromPopState);
            try {
                const parsed = parseCurrentRoute();
                const p = parsed.params || new URLSearchParams();

                if (parsed.route === 'invite' && parsed.id) {
                    if (state.token) leaveWorkspace();
                    closeAllModals(false);
                    switchPortalSection('create', { updateUrl: false });
                    state.inviteCodeFromUrl = parsed.id;
                    try {
                        const preview = await apiFetch(`${CONFIG.apiBase}/invites/${encodeURIComponent(state.inviteCodeFromUrl)}`);
                        if (preview.valid) {
                            $('auth-tabs-panel').classList.add('hidden');
                            $('invite-join-panel').classList.remove('hidden');
                            $('invite-project-title').textContent = `Join "${preview.projectName}"`;
                            $('invite-project-meta').textContent = `Hosted by ${preview.ownerName} • Assigned role: ${preview.role.toUpperCase()}`;
                        } else {
                            showToast(`Invite is ${preview.reason || 'invalid'}. You can still join with Project Name & Password.`, 'error');
                        }
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                    return parsed;
                }

                if (parsed.route === 'projects') {
                    if (state.token && fromPopState) leaveWorkspace();
                    closeAllModals(false);
                    if (p.has('q')) {
                        state.spaceQuery = (p.get('q') || '').trim();
                        if ($('space-search-input')) $('space-search-input').value = state.spaceQuery;
                    }
                    if (p.has('category')) {
                        state.spaceCategory = p.get('category') || 'All';
                        $('space-category-bar')?.querySelectorAll('.chip-btn').forEach(b => b.classList.toggle('active', b.dataset.cat === state.spaceCategory));
                    }
                    if (p.has('sort')) {
                        state.spaceSort = p.get('sort') || 'popular';
                        if ($('space-sort-select')) $('space-sort-select').value = state.spaceSort;
                    }
                    if (p.has('source')) {
                        state.spaceSource = p.get('source') || 'all';
                        $('space-source-bar')?.querySelectorAll('.chip-btn').forEach(b => b.classList.toggle('active', b.dataset.source === state.spaceSource));
                    }
                    switchPortalSection('space', { updateUrl: false });
                    return parsed;
                }

                if (parsed.route === 'project' && parsed.id) {
                    if (state.token && fromPopState) leaveWorkspace();
                    switchPortalSection('space', { updateUrl: false });
                    openSpacePlayerModal(parsed.id);
                    return parsed;
                }

                if (parsed.route === 'scratch' && parsed.id) {
                    if (state.token && fromPopState) leaveWorkspace();
                    switchPortalSection('space', { updateUrl: false });
                    openScratchProjectById(parsed.id);
                    return parsed;
                }

                if (parsed.route === 'explore') {
                    if (state.token && fromPopState) leaveWorkspace();
                    if (p.has('q')) {
                        state.scratchQuery = (p.get('q') || '').trim();
                        if ($('scratch-search-input')) $('scratch-search-input').value = state.scratchQuery;
                    }
                    switchPortalSection('create', { updateUrl: false });
                    stopTestingScratchProject(false);
                    openModal('modal-scratch-browser');
                    switchTemplatesModalTab('scratch');
                    loadScratchCatalog(false, false);
                    return parsed;
                }

                if (parsed.route === 'jams') {
                    if (state.token && fromPopState) leaveWorkspace();
                    closeAllModals(false);
                    switchPortalSection('jams', { updateUrl: false });
                    return parsed;
                }

                if (parsed.route === 'jam' && parsed.id) {
                    if (state.token && fromPopState) leaveWorkspace();
                    switchPortalSection('jams', { updateUrl: false });
                    openJamDetailModal(parsed.id);
                    return parsed;
                }

                if (parsed.route === 'teams') {
                    if (state.token && fromPopState) leaveWorkspace();
                    closeAllModals(false);
                    switchPortalSection('teams', { updateUrl: false });
                    if (parsed.joinCode) {
                        $('team-join-invite').value = parsed.joinCode.trim().toUpperCase();
                        openModal('modal-join-team');
                    }
                    return parsed;
                }

                if (parsed.route === 'wiki') {
                    if (state.token && fromPopState) leaveWorkspace();
                    closeAllModals(false);
                    switchPortalSection('wiki', { updateUrl: false });
                    return parsed;
                }

                if (parsed.route === 'maker') {
                    openMakerStudio({ updateUrl: false, preset: parsed.preset || null });
                    return parsed;
                }

                if (parsed.route === 'home') {
                    closeMakerStudio({ updateUrl: false });
                    if (state.token && fromPopState) leaveWorkspace();
                    closeAllModals(false);
                    if (state.portalSection !== 'create') {
                        switchPortalSection('create', { updateUrl: false });
                    }
                }
                return parsed;
            } finally {
                state.isHandlingPopState = false;
            }
        }

        window.addEventListener('popstate', () => {
            applyRouteFromLocation(true);
        });

        const initialRoute = await applyRouteFromLocation(false);

        $('invite-switch-password-btn').addEventListener('click', () => {
            $('invite-join-panel').classList.add('hidden');
            $('auth-tabs-panel').classList.remove('hidden');
        });

        $('invite-join-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('invite-error');
            errBox.classList.add('hidden');
            const displayName = $('invite-display-name').value.trim();
            if (!validateSafetyFields($('invite-safety-box'), [[displayName, 'Display name']])) {
                return;
            }
            saveProfilePatch({ displayName }, false);
            try {
                const data = await apiFetch(`${CONFIG.apiBase}/invites/${encodeURIComponent(state.inviteCodeFromUrl)}/join`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        displayName,
                        avatar: state.profile.avatar
                    })
                });
                enterWorkspace(data);
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        $('join-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('join-error');
            errBox.classList.add('hidden');
            const projectName = $('join-project-name').value.trim();
            const password = $('join-password').value;
            const displayName = $('join-display-name').value.trim();
            const ownerPin = $('join-owner-pin').value.trim();
            const ownerToken = getSavedOwnerToken(projectName);

            if (!validateSafetyFields($('join-safety-box'), [[displayName, 'Display name']])) {
                return;
            }

            saveProfilePatch({ displayName }, false);

            try {
                const data = await apiFetch(`${CONFIG.apiBase}/projects/join`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        projectName,
                        password,
                        displayName,
                        avatar: state.profile.avatar,
                        ownerPin: ownerPin || undefined,
                        ownerToken: ownerToken || undefined
                    })
                });
                enterWorkspace(data);
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        $('create-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('create-error');
            errBox.classList.add('hidden');
            const name = $('create-project-name').value.trim();
            const password = $('create-password').value;
            const ownerName = $('create-owner-name').value.trim();
            const defaultRole = $('create-default-role').value;
            const ownerPin = $('create-owner-pin').value.trim();
            const allowNonScratch = Boolean($('create-non-scratch') && $('create-non-scratch').checked);
            const allowChat = Boolean($('create-allow-chat') && $('create-allow-chat').checked);
            const file = $('create-sb3-file').files[0];
            const activeTeam = getActiveTeamEntry();
            const autoInviteTeam = Boolean($('create-auto-invite-team') && $('create-auto-invite-team').checked);

            if (!validateSafetyFields($('create-safety-box'), [
                [name, 'Project name'],
                [ownerName, 'Your name']
            ])) {
                return;
            }

            saveProfilePatch({
                displayName: ownerName,
                defaultRole,
                allowNonScratch
            }, false);

            try {
                let initialSb3Base64;
                if (file) {
                    initialSb3Base64 = await readFileAsBase64(file);
                } else if ($('create-template-select') && $('create-template-select').value && Templates) {
                    initialSb3Base64 = Templates.buildSb3Base64($('create-template-select').value) || undefined;
                }
                const data = await apiFetch(`${CONFIG.apiBase}/projects`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name,
                        password,
                        ownerName,
                        ownerAvatar: state.profile.avatar,
                        defaultRole,
                        allowNonScratch,
                        allowChat,
                        ownerPin: ownerPin || undefined,
                        initialSb3Base64,
                        teamId: activeTeam ? activeTeam.teamId : undefined,
                        autoInviteTeam
                    })
                });
                saveOwnerToken(name, data.ownerToken);
                enterWorkspace(data, { ownerPin: data.ownerPin });
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        // Workspace Owner-only Publish Modal
        $('btn-publish-project').addEventListener('click', async () => {
            if (!state.project || state.member?.role !== 'owner') return;
            const pub = state.project.published || {};
            $('publish-title').value = pub.title || state.project.name;
            $('publish-category').value = pub.category || 'Games';
            $('publish-description').value = pub.description || '';
            $('publish-instructions').value = pub.instructions || '';
            $('publish-tags').value = Array.isArray(pub.tags) ? pub.tags.join(', ') : '';
            $('publish-error').classList.add('hidden');
            $('btn-unpublish-project').classList.toggle('hidden', !pub.isPublished);

            state.publishThumbDataUrl = pub.thumbnail || Avatars.generateProjectThumbDataUrl($('publish-title').value, $('publish-category').value);
            $('publish-thumb-img').src = state.publishThumbDataUrl;
            openModal('modal-publish');

            if (!pub.thumbnail) {
                const snap = await captureStageThumbnailFromEditor();
                if (snap) {
                    state.publishThumbDataUrl = snap;
                    $('publish-thumb-img').src = snap;
                }
            }
        });
        $('btn-capture-stage-thumb').addEventListener('click', async () => {
            const snap = await captureStageThumbnailFromEditor();
            if (snap) {
                state.publishThumbDataUrl = snap;
                $('publish-thumb-img').src = snap;
                showToast('Captured stage snapshot!', 'success');
            } else {
                showToast('Stage snapshot unavailable right now — try uploading an image.', 'info');
            }
        });
        $('publish-thumb-file').addEventListener('change', async ev => {
            const f = ev.target.files[0];
            ev.target.value = '';
            if (!f) return;
            try {
                state.publishThumbDataUrl = await Avatars.resizeImageFileToDataUrl(f, 320, 0.84);
                $('publish-thumb-img').src = state.publishThumbDataUrl;
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        $('publish-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            if (!state.project) return;
            const errBox = $('publish-error');
            errBox.classList.add('hidden');
            const pTitle = $('publish-title').value.trim();
            const pDesc = $('publish-description').value.trim();
            const pInstr = $('publish-instructions').value.trim();
            const pTags = $('publish-tags').value;
            if (!validateSafetyFields($('publish-safety-box'), [
                [pTitle, 'Project title'],
                [pDesc, 'Description'],
                [pInstr, 'Instructions'],
                [pTags, 'Tags']
            ])) {
                return;
            }
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/publish`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        title: pTitle,
                        category: $('publish-category').value,
                        description: pDesc,
                        instructions: pInstr,
                        tags: pTags,
                        thumbnail: state.publishThumbDataUrl
                    })
                });
                state.project = res.project;
                renderWorkspaceHeader();
                closeAllModals();
                showToast('Published live to Project Space!', 'success');
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });
        $('btn-unpublish-project').addEventListener('click', async () => {
            if (!state.project) return;
            try {
                const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/publish`, {
                    method: 'DELETE'
                });
                state.project = res.project;
                renderWorkspaceHeader();
                closeAllModals();
                showToast('Unpublished from Project Space.', 'info');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });

        // Workspace Test & Drawer Controls
        $('btn-solo-test').addEventListener('click', () => {
            if (state.groupTest.active) return;
            state.soloTesting = !state.soloTesting;
            renderWorkspaceHeader();
            postToBridge({ type: state.soloTesting ? 'bridge:solo-test-start' : 'bridge:solo-test-stop' });
        });
        $('btn-solo-restart').addEventListener('click', () => postToBridge({ type: 'bridge:group-test-restart' }));
        $('btn-solo-stop').addEventListener('click', () => {
            state.soloTesting = false;
            renderWorkspaceHeader();
            postToBridge({ type: 'bridge:solo-test-stop' });
        });

        // TurboWarp Runner controls
        $('btn-turbowarp-run').addEventListener('click', () => openTurboWarpModal());
        $('menu-run-turbowarp').addEventListener('click', () => openTurboWarpModal());
        $('btn-tw-apply-inline').addEventListener('click', () => {
            applyInlineTurboWarp(true);
            showToast('TurboWarp mode enabled in live editor!', 'success');
        });
        $('btn-tw-reset-inline').addEventListener('click', () => {
            applyInlineTurboWarp(false);
            showToast('Returned to standard Scratch speed (30 FPS).', 'info');
        });
        $('btn-tw-load-embed').addEventListener('click', () => loadTurboWarpEmbed());
        $('btn-tw-open-external').addEventListener('click', () => {
            window.open(buildTurboWarpPlayerUrl(false), '_blank', 'noopener');
        });
        $('btn-tw-download-sb3').addEventListener('click', () => {
            $('menu-download-sb3').click();
        });
        $('btn-group-test').addEventListener('click', () => {
            sendRealtime({ type: state.groupTest.active ? 'group-test:end' : 'group-test:start' });
        });
        $('btn-group-restart-all').addEventListener('click', () => sendRealtime({ type: 'group-test:restart' }));
        $('btn-group-end').addEventListener('click', () => sendRealtime({ type: 'group-test:end' }));
        $('btn-group-restart-self').addEventListener('click', () => postToBridge({ type: 'bridge:group-test-restart' }));
        $('btn-group-feedback').addEventListener('click', () => {
            if (!isChatAllowed()) {
                openDrawer('activity');
                showToast('Chat is disabled by the project owner.', 'info');
                return;
            }
            openDrawer('chat');
            $('chat-input').focus();
        });

        $('btn-members').addEventListener('click', () => {
            if (state.drawerOpen && state.drawerTab === 'members') closeDrawer();
            else openDrawer('members');
        });
        $('btn-chat').addEventListener('click', () => {
            if (state.drawerOpen && (state.drawerTab === 'chat' || state.drawerTab === 'activity')) closeDrawer();
            else openDrawer(isChatAllowed() ? 'chat' : 'activity');
        });
        $('drawer-close-btn').addEventListener('click', closeDrawer);
        ['chat', 'activity', 'members'].forEach(t => {
            $(`drawer-tab-${t}`).addEventListener('click', () => openDrawer(t));
        });

        $('chat-form').addEventListener('submit', ev => {
            ev.preventDefault();
            if (!isChatAllowed()) {
                showToast('Chat is disabled by the project owner.', 'error');
                return;
            }
            const text = $('chat-input').value.trim();
            if (!text) return;
            if (!validateSafetyFields($('chat-safety-box'), [[text, 'Chat message']])) return;
            sendRealtime({ type: 'chat:send', text });
            $('chat-input').value = '';
        });

        $('btn-invite').addEventListener('click', async () => {
            if (state.project && state.token) {
                try {
                    const fresh = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/meta`);
                    state.project = fresh.project;
                } catch {}
            }
            renderInvitesModal();
            openModal('modal-invite');
        });

        $('create-invite-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            if (!state.project) return;
            try {
                const maxUsesRaw = $('invite-max-uses').value.trim();
                const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/invites`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        role: $('invite-role-select').value,
                        maxUses: maxUsesRaw ? parseInt(maxUsesRaw, 10) : null
                    })
                });
                state.project.invites = state.project.invites || [];
                state.project.invites.push(res.invite);
                renderInvitesModal();
                showToast(`Created ${res.invite.role} invite link!`, 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });

        // Project dropdown menu (fixed viewport positioning avoids any topbar clipping)
        const positionProjectMenuDropdown = () => {
            const btn = $('btn-project-menu');
            const dd = $('project-menu-dropdown');
            if (!btn || !dd) return;
            const rect = btn.getBoundingClientRect();
            dd.style.top = `${Math.round(rect.bottom + 6)}px`;
            dd.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
            dd.style.left = 'auto';
        };
        const closeFloatingMenus = () => {
            $('project-menu-dropdown').classList.add('hidden');
            $('notifications-popover').classList.add('hidden');
        };
        $('btn-project-menu').addEventListener('click', ev => {
            ev.stopPropagation();
            const dd = $('project-menu-dropdown');
            const opening = dd.classList.contains('hidden');
            dd.classList.toggle('hidden');
            if (opening) positionProjectMenuDropdown();
        });
        document.addEventListener('click', closeFloatingMenus);
        window.addEventListener('blur', closeFloatingMenus);
        window.addEventListener('resize', () => {
            if (!$('project-menu-dropdown').classList.contains('hidden')) {
                positionProjectMenuDropdown();
            }
        });
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape') closeFloatingMenus();
        });

        $('menu-open-space').addEventListener('click', () => {
            leaveWorkspace();
            switchPortalSection('space');
        });

        $('menu-download-sb3').addEventListener('click', () => {
            if (!state.project || !state.token) return;
            const a = document.createElement('a');
            a.href = `${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/sb3?token=${encodeURIComponent(state.token)}`;
            a.download = `${state.project.name.replace(/[^a-z0-9_-]+/gi, '_')}.sb3`;
            document.body.appendChild(a);
            a.click();
            a.remove();
        });

        $('menu-import-sb3').addEventListener('click', () => $('hidden-import-sb3').click());
        $('hidden-import-sb3').addEventListener('change', async ev => {
            const file = ev.target.files[0];
            ev.target.value = '';
            if (!file || !state.project) return;
            try {
                const buf = await file.arrayBuffer();
                await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/sb3`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/octet-stream' },
                    body: buf
                });
                showToast('Imported .sb3 project for everyone!', 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });

        $('menu-settings').addEventListener('click', () => {
            if (!state.project) return;
            $('settings-default-role').value = state.project.defaultRole || 'editor';
            $('settings-new-password').value = '';
            if ($('settings-non-scratch')) {
                $('settings-non-scratch').checked = Boolean(state.project.allowNonScratch);
            }
            if ($('settings-allow-chat')) {
                $('settings-allow-chat').checked = Boolean(state.project.allowChat);
            }
            $('settings-error').classList.add('hidden');
            openModal('modal-settings');
        });

        $('settings-form').addEventListener('submit', async ev => {
            ev.preventDefault();
            const errBox = $('settings-error');
            errBox.classList.add('hidden');
            try {
                const payload = {
                    defaultRole: $('settings-default-role').value,
                    allowNonScratch: Boolean($('settings-non-scratch') && $('settings-non-scratch').checked),
                    allowChat: Boolean($('settings-allow-chat') && $('settings-allow-chat').checked)
                };
                const newPw = $('settings-new-password').value;
                if (newPw) payload.password = newPw;
                const res = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}/settings`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                state.project = res.project;
                if (!state.project.allowChat) {
                    state.chat = [];
                }
                if (res.token) {
                    state.token = res.token;
                    writeJsonStorage(ACTIVE_SESSION_KEY, {
                        token: state.token,
                        projectId: state.project.id
                    });
                    disconnectRealtime(false);
                    connectRealtime();
                }
                saveProfilePatch({
                    defaultRole: payload.defaultRole,
                    allowNonScratch: payload.allowNonScratch
                }, false);
                renderWorkspaceHeader();
                renderDrawer();
                postToBridge({ type: 'bridge:set-non-scratch', enabled: Boolean(state.project.allowNonScratch) });
                closeAllModals();
                showToast('Project settings updated!', 'success');
            } catch (err) {
                errBox.textContent = err.message;
                errBox.classList.remove('hidden');
            }
        });

        $('btn-delete-project').addEventListener('click', async () => {
            if (!state.project) return;
            if (!window.confirm(`Delete "${state.project.name}" permanently for all collaborators?`)) return;
            try {
                await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(state.project.id)}`, { method: 'DELETE' });
                leaveWorkspace('Project deleted.');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });

        $('menu-leave').addEventListener('click', () => leaveWorkspace());

        $('btn-copy-created-creds').addEventListener('click', async () => {
            if (!state.project || !state.createdModalData) return;
            const shareUrl = new URL(CONFIG.shareBaseUrl, window.location.origin).toString();
            const text = `Join "${state.project.name}" on MultiScratch!\nURL: ${shareUrl}\nProject Name: ${state.project.name}\nOwner PIN: ${state.createdModalData.ownerPin}`;
            await navigator.clipboard.writeText(text).catch(() => {});
            showToast('Project login info copied!', 'success');
        });

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && CONFIG.transport === 'poll' && state.token && state.project && state.clientId) {
                pollOnce();
            }
        });

        document.querySelectorAll('.modal-close').forEach(btn => {
            btn.addEventListener('click', closeAllModals);
        });
        $('modal-backdrop').addEventListener('click', ev => {
            if (ev.target === $('modal-backdrop')) closeAllModals();
        });

        // Auto-resume existing session on /multiscratch/ or /multiscratch/editor
        if (initialRoute && (initialRoute.route === 'home' || initialRoute.route === 'editor')) {
            const saved = readJsonStorage(ACTIVE_SESSION_KEY, null);
            if (saved && saved.token && saved.projectId) {
                try {
                    state.token = saved.token;
                    const meta = await apiFetch(`${CONFIG.apiBase}/projects/${encodeURIComponent(saved.projectId)}/meta`);
                    enterWorkspace({
                        token: saved.token,
                        project: meta.project,
                        member: meta.member
                    });
                } catch {
                    state.token = null;
                    localStorage.removeItem(ACTIVE_SESSION_KEY);
                    if (initialRoute.route === 'editor') {
                        navigateUrl('', { replace: true, title: 'MultiScratch — Create & Collaborate Live' });
                    }
                }
            } else if (initialRoute.route === 'editor') {
                navigateUrl('', { replace: true, title: 'MultiScratch — Create & Collaborate Live' });
            }
        }
    }

    initApp();
})();
