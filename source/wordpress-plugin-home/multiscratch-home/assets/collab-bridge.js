(function () {
    'use strict';

    const RAW_API_BASE = ((window.MULTISCRATCH_BRIDGE_CONFIG && window.MULTISCRATCH_BRIDGE_CONFIG.apiBase) || '/api').replace(/\/+$/, '');
    const PARENT_ORIGIN = (window.MULTISCRATCH_BRIDGE_CONFIG && window.MULTISCRATCH_BRIDGE_CONFIG.parentOrigin) || window.location.origin;
    const API_BASE = (RAW_API_BASE.startsWith('/') && PARENT_ORIGIN && PARENT_ORIGIN !== 'null')
        ? (PARENT_ORIGIN.replace(/\/+$/, '') + RAW_API_BASE)
        : RAW_API_BASE;
    const SEARCH_QS = new URLSearchParams(window.location.search);
    const IS_PREVIEW_PLAYER = SEARCH_QS.get('player') === '1';
    const IS_MAKER_STUDIO = SEARCH_QS.get('maker') === '1';
    let previewSeeInside = false;
    let originalPreviewSb3Base64 = null;

    function arrayBufferToBase64(ab) {
        const bytes = new Uint8Array(ab);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(bin);
    }

    function base64ToArrayBuffer(b64) {
        const bin = atob(String(b64 || ''));
        const len = bin.length;
        const out = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            out[i] = bin.charCodeAt(i);
        }
        return out.buffer;
    }

    function enforcePreviewPlayerMode() {
        if (!IS_PREVIEW_PLAYER || !store || enforcingMode) return;
        const mode = store.getState()?.scratchGui?.mode;
        if (!mode) return;
        const desiredPlayer = !previewSeeInside;
        const desiredFull = !previewSeeInside;
        if (mode.isPlayerOnly !== desiredPlayer || mode.isFullScreen !== desiredFull) {
            enforcingMode = true;
            try {
                if (mode.isPlayerOnly !== desiredPlayer) {
                    store.dispatch({ type: 'scratch-gui/mode/SET_PLAYER', isPlayerOnly: desiredPlayer });
                }
                if (mode.isFullScreen !== desiredFull) {
                    store.dispatch({ type: 'scratch-gui/mode/SET_FULL_SCREEN', isFullScreen: desiredFull });
                }
            } finally {
                enforcingMode = false;
            }
        }
        if (document.body) {
            document.body.classList.toggle('ms-see-inside-readonly', previewSeeInside);
        }
    }

    const NON_UI_BLOCKLY_EVENTS = new Set([
        'create',
        'delete',
        'change',
        'move',
        'var_create',
        'var_delete',
        'var_rename',
        'comment_create',
        'comment_change',
        'comment_move',
        'comment_delete'
    ]);

    const STANDARD_SCRATCH_EXTENSIONS = new Set([
        'music',
        'pen',
        'videoSensing',
        'text2speech',
        'translate',
        'makeymakey',
        'microbit',
        'ev3',
        'boost',
        'wedo2',
        'gdxfor'
    ]);

    const XCRATCH_ONLY_TAGS = new Set(['function', 'calculation', 'network', 'ai']);

    let store = null;
    let vm = null;
    let config = null; // { projectId, token, role, memberKey, displayName, groupTestActive, allowNonScratch }
    let allowNonScratch = false;
    let originalLibraryContent = null;
    let domObserver = null;
    let isMutatingOwnUi = false;
    let loadingSb3Promise = null;
    let extCatalog = null;
    let extCatalogRequested = false;
    let extCatalogError = null;
    let extFilterSource = 'all';
    let extSearchQuery = '';
    let installingExtUrl = null;
    let lastRenderSignature = '';
    let soloTesting = false;
    let groupTestActive = false;
    let isApplyingRemote = false;
    let isLoadingSb3 = false;
    let needsResyncAfterTest = false;
    let enforcingMode = false;

    let lastSyncedProject = null;
    const knownAssets = new Set();
    let pendingBlockEvents = [];
    let debounceTimer = null;
    let pendingLocalSync = false;
    let queuedPatches = [];
    let retryPatchTimer = null;
    let isProcessingQueue = false;
    let preTestState = null;
    let lastPresenceKey = '';

    // Live multiplayer cursors & block drag/snap animation state
    let cursorsLayerEl = null;
    let ghostsLayerEl = null;
    const remoteCursors = new Map();
    const remoteDragGhosts = new Map();
    const recentRemoteDrops = new Map();
    const activeBlockAnims = new Map();
    let localDrag = null;
    let pendingLocalDropTimer = null;
    let lastCursorSentAt = 0;
    let lastCursorSentSig = '';
    let lastDragMoveSentAt = 0;
    let overlayRafId = null;
    let lastOverlayFrameAt = 0;
    let pointerTrackingInstalled = false;

    function postToParent(msg) {
        if (window.parent && window.parent !== window) {
            window.parent.postMessage(msg, (!PARENT_ORIGIN || PARENT_ORIGIN === 'null') ? '*' : PARENT_ORIGIN);
        }
    }

    function canEdit() {
        return Boolean(config && (config.role === 'owner' || config.role === 'editor'));
    }

    // Prevent Xcratch's beforeunload prompt from interrupting intentional leaves
    function suppressBeforeUnload() {
        try {
            window.onbeforeunload = null;
        } catch {
            // ignore
        }
    }

    function getRootFiber() {
        const candidates = [document.body, ...Array.from(document.body.children)];
        for (const el of candidates) {
            if (!el) continue;
            for (const key of Object.keys(el)) {
                if (key.startsWith('__reactContainer$') || key.startsWith('__reactFiber$')) {
                    const val = el[key];
                    if (val) return val.current || val;
                }
            }
        }
        return null;
    }

    function walkFibers(predicate) {
        const root = getRootFiber();
        if (!root) return null;
        const queue = [root];
        const visited = new WeakSet();
        let steps = 0;

        while (queue.length > 0 && steps < 8000) {
            const fiber = queue.shift();
            if (!fiber || typeof fiber !== 'object' || visited.has(fiber)) continue;
            visited.add(fiber);
            steps += 1;

            try {
                const hit = predicate(fiber);
                if (hit) return hit;
            } catch {
                // ignore inspection errors
            }

            if (fiber.current) queue.push(fiber.current);
            if (fiber.child) queue.push(fiber.child);
            if (fiber.sibling) queue.push(fiber.sibling);
        }
        return null;
    }

    function findStoreFromFibers() {
        return walkFibers(fiber => {
            const candidates = [
                fiber.stateNode && fiber.stateNode.appState && fiber.stateNode.appState.store,
                fiber.memoizedProps && fiber.memoizedProps.store,
                fiber.memoizedProps && fiber.memoizedProps.value && fiber.memoizedProps.value.store,
                fiber.stateNode && fiber.stateNode.store
            ];
            for (const c of candidates) {
                if (c && typeof c.getState === 'function' && typeof c.dispatch === 'function') {
                    const st = c.getState();
                    if (st && st.scratchGui && st.scratchGui.vm) {
                        return c;
                    }
                }
            }
            return null;
        });
    }

    function findBlocksComponent() {
        return walkFibers(fiber => {
            const sn = fiber.stateNode;
            if (sn && sn.ScratchBlocks && sn.workspace && typeof sn.workspace.addChangeListener === 'function') {
                return sn;
            }
            return null;
        });
    }

    function getActiveTabName() {
        if (!store) return 'code';
        const idx = store.getState()?.scratchGui?.editorTab?.activeTabIndex;
        if (idx === 1) return 'costumes';
        if (idx === 2) return 'sounds';
        return 'code';
    }

    function getEditingTargetName() {
        const target = vm && vm.editingTarget;
        if (!target) return 'Stage';
        return target.isStage ? 'Stage' : (target.getName ? target.getName() : 'Sprite1');
    }

    function emitPresenceIfChanged() {
        if (!config || !vm || !store) return;
        const activeTarget = getEditingTargetName();
        const activeTab = getActiveTabName();
        const status = (groupTestActive || soloTesting || config.role === 'tester')
            ? 'testing'
            : (config.role === 'viewer' ? 'viewing' : 'editing');
        const key = `${activeTarget}|${activeTab}|${status}`;
        if (key === lastPresenceKey) return;
        lastPresenceKey = key;
        postToParent({
            type: 'bridge:presence',
            presence: { activeTarget, activeTab, status }
        });
    }

    function hideXcratchLogoAndStartScreen() {
        try {
            const logo = document.getElementById('logo_img');
            if (logo) {
                logo.style.display = 'none';
                const item = logo.parentElement;
                if (item && item.className && String(item.className).includes('menu-bar-item')) {
                    item.style.display = 'none';
                }
            }
        } catch {
            // ignore DOM inspection errors
        }

        if (store) {
            try {
                const startScreenOpen = Boolean(store.getState()?.scratchGui?.modals?.startScreen);
                if (startScreenOpen) {
                    store.dispatch({ type: 'scratch-gui/modals/CLOSE_MODAL', modal: 'startScreen' });
                }
            } catch {
                // ignore modal check errors
            }
        }
    }

    function getFiberForElement(el) {
        if (!el) return null;
        for (const key of Object.keys(el)) {
            if (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')) {
                return el[key];
            }
        }
        return null;
    }

    function getLoadedExtensionIds() {
        const em = vm && vm.extensionManager;
        if (!em || !em._loadedExtensions) return [];
        return Array.from(em._loadedExtensions.keys());
    }

    function getLoadedExtensionUrls() {
        const infos = vm && vm.runtime && vm.runtime._blockInfo;
        if (!Array.isArray(infos)) return [];
        return infos.map(b => b && b.extensionURL).filter(Boolean);
    }

    function reportLoadedExtensions() {
        postToParent({
            type: 'bridge:loaded-extensions',
            loadedIds: getLoadedExtensionIds(),
            loadedUrls: getLoadedExtensionUrls()
        });
    }

    function syncExtensionManagerLibrary() {
        const em = vm && vm.extensionManager;
        if (!em || !Array.isArray(em.extensionLibraryContent)) return;
        if (!originalLibraryContent) {
            originalLibraryContent = em.extensionLibraryContent.slice();
        }
        // Keep the top native Scratch section clean (standard Scratch 3.0 extensions only).
        // All Xcratch, PenguinMod & TurboWarp extensions appear in the bottom section when enabled.
        em.extensionLibraryContent = originalLibraryContent.filter(item =>
            item && item.extensionId && STANDARD_SCRATCH_EXTENSIONS.has(item.extensionId)
        );
    }

    function findOpenExtensionLibrary() {
        const grids = document.querySelectorAll('[class*="library_library-scroll-grid"]');
        for (const gridEl of grids) {
            let fiber = getFiberForElement(gridEl);
            for (let depth = 0; depth < 16 && fiber; depth++) {
                const props = fiber.memoizedProps;
                if (props && typeof props.id === 'string') {
                    if (props.id === 'extensionLibrary') {
                        return { gridEl, libraryFiber: fiber };
                    }
                    break;
                }
                fiber = fiber.return;
            }
        }
        return null;
    }

    function isCatalogItemLoaded(item) {
        if (!item) return false;
        const loadedIds = getLoadedExtensionIds();
        const loadedUrls = getLoadedExtensionUrls();
        if (item.url && loadedUrls.includes(item.url)) return true;
        if (item.id && loadedIds.includes(item.id)) return true;
        if (item.slug && loadedIds.includes(item.slug)) return true;
        return false;
    }

    async function installExtensionIntoXcratch(item, libraryFiber) {
        if (!allowNonScratch) {
            postToParent({ type: 'bridge:error', message: 'Non-Scratch features are disabled for this project.' });
            return;
        }
        if (!canEdit()) {
            postToParent({ type: 'bridge:error', message: 'Only Owners and Editors can add extensions.' });
            return;
        }
        const em = vm && vm.extensionManager;
        if (!em || !item || !item.url || installingExtUrl) return;

        installingExtUrl = item.url;
        lastRenderSignature = '';
        syncExtensionLibraryUI();

        try {
            let loaded;
            const extUrl = String(item.url).trim();
            const isXcratchModule = item.source === 'xcratch' || /\.mjs(?:[?#]|$)/i.test(extUrl);
            if (isXcratchModule) {
                try {
                    loaded = await em.fetchExtension(extUrl);
                } catch {
                    loaded = await em.fetchExtensionTurboWarp(extUrl);
                }
            } else {
                try {
                    loaded = await em.fetchExtensionTurboWarp(extUrl);
                } catch {
                    loaded = await em.fetchExtension(extUrl);
                }
            }

            const { entry, blockClass } = loaded;
            em.registerExtensionBlock(entry, blockClass);
            if (typeof vm.emitWorkspaceUpdate === 'function') {
                vm.emitWorkspaceUpdate();
            }
            scheduleLocalSync();
            reportLoadedExtensions();

            postToParent({
                type: 'bridge:extension-loaded',
                ok: true,
                extensionId: entry.extensionId,
                url: extUrl,
                name: item.name || entry.name || entry.extensionId,
                loadedIds: getLoadedExtensionIds(),
                loadedUrls: getLoadedExtensionUrls()
            });

            if (libraryFiber && libraryFiber.memoizedProps) {
                if (typeof libraryFiber.memoizedProps.onCategorySelected === 'function') {
                    libraryFiber.memoizedProps.onCategorySelected(entry.extensionId);
                }
                if (typeof libraryFiber.memoizedProps.onRequestClose === 'function') {
                    libraryFiber.memoizedProps.onRequestClose();
                }
            }
        } catch (err) {
            postToParent({
                type: 'bridge:extension-loaded',
                ok: false,
                error: (err && err.message) ? err.message : String(err)
            });
        } finally {
            installingExtUrl = null;
            lastRenderSignature = '';
            syncExtensionLibraryUI();
        }
    }

    function ensureNonScratchSectionShell(gridEl) {
        let section = document.getElementById('ms-non-scratch-section');
        if (!section || section.parentElement !== gridEl) {
            if (section) section.remove();
            section = document.createElement('div');
            section.id = 'ms-non-scratch-section';
            gridEl.appendChild(section);
        } else if (gridEl.lastElementChild !== section) {
            gridEl.appendChild(section);
        }
        return section;
    }

    function renderNonScratchCardsOnly(section, libraryFiber) {
        const list = (extCatalog && Array.isArray(extCatalog.extensions)) ? extCatalog.extensions : [];
        const q = extSearchQuery.trim().toLowerCase();

        const counts = { all: list.length, xcratch: 0, penguinmod: 0, turbowarp: 0, loaded: 0 };
        for (const item of list) {
            if (item.source === 'xcratch') counts.xcratch += 1;
            else if (item.source === 'penguinmod') counts.penguinmod += 1;
            else if (item.source === 'turbowarp') counts.turbowarp += 1;
            if (isCatalogItemLoaded(item)) counts.loaded += 1;
        }

        const badge = section.querySelector('.ms-ns-badge');
        if (badge) badge.textContent = `${counts.all} extensions`;

        section.querySelectorAll('.ms-ns-tab').forEach(btn => {
            const src = btn.dataset.source;
            btn.classList.toggle('active', src === extFilterSource);
            const label = src === 'all' ? `All (${counts.all})`
                : src === 'xcratch' ? `Xcratch (${counts.xcratch})`
                : src === 'penguinmod' ? `PenguinMod (${counts.penguinmod})`
                : src === 'turbowarp' ? `TurboWarp (${counts.turbowarp})`
                : `Added (${counts.loaded})`;
            btn.textContent = label;
        });

        const grid = section.querySelector('.ms-ns-grid');
        if (!grid) return;

        if (!extCatalog) {
            grid.innerHTML = extCatalogError
                ? `<div style="color:#be123c;font-size:13px;">Could not download extensions: ${extCatalogError}</div>`
                : '<div style="color:#475569;font-size:13px;">Auto-downloading Xcratch, PenguinMod &amp; TurboWarp extensions...</div>';
            return;
        }

        const filtered = list.filter(item => {
            if (extFilterSource === 'loaded' && !isCatalogItemLoaded(item)) return false;
            if (extFilterSource !== 'all' && extFilterSource !== 'loaded' && item.source !== extFilterSource) return false;
            if (!q) return true;
            return (
                (item.name && item.name.toLowerCase().includes(q)) ||
                (item.description && item.description.toLowerCase().includes(q)) ||
                (item.author && item.author.toLowerCase().includes(q))
            );
        });

        grid.innerHTML = '';
        if (filtered.length === 0) {
            const empty = document.createElement('div');
            empty.style.cssText = 'color:#475569;font-size:13px;padding:8px 0;';
            empty.textContent = 'No matching extensions found.';
            grid.appendChild(empty);
            return;
        }

        for (const item of filtered) {
            const added = isCatalogItemLoaded(item);
            const isInstalling = installingExtUrl === item.url;
            const card = document.createElement('button');
            card.type = 'button';
            card.className = `ms-ns-card${added ? ' is-added' : ''}`;
            card.disabled = Boolean(installingExtUrl);

            const imgWrap = document.createElement('div');
            imgWrap.className = 'ms-ns-card-img';
            const fallback = document.createElement('div');
            fallback.className = 'ms-ns-card-fallback';
            fallback.textContent = item.name;
            if (item.image) {
                const img = document.createElement('img');
                img.loading = 'lazy';
                img.alt = item.name;
                img.src = item.image;
                img.addEventListener('error', () => {
                    img.remove();
                    imgWrap.appendChild(fallback);
                });
                imgWrap.appendChild(img);
            } else {
                imgWrap.appendChild(fallback);
            }
            const srcBadge = document.createElement('span');
            srcBadge.className = 'ms-ns-source';
            srcBadge.textContent = item.source === 'penguinmod' ? 'PenguinMod' : (item.source === 'turbowarp' ? 'TurboWarp' : 'Xcratch');
            imgWrap.appendChild(srcBadge);

            const body = document.createElement('div');
            body.className = 'ms-ns-card-body';
            const title = document.createElement('div');
            title.className = 'ms-ns-card-name';
            title.textContent = item.name;
            const author = document.createElement('div');
            author.className = 'ms-ns-card-author';
            author.textContent = `by ${item.author || 'Community'}`;
            const desc = document.createElement('div');
            desc.className = 'ms-ns-card-desc';
            desc.textContent = item.description || 'Extension for Scratch 3.0.';
            body.appendChild(title);
            body.appendChild(author);
            body.appendChild(desc);

            const foot = document.createElement('div');
            foot.className = 'ms-ns-card-foot';
            foot.textContent = isInstalling ? 'Downloading & Installing...' : (added ? 'Added ✓ (Click to Reload)' : '+ Click to Add');

            card.appendChild(imgWrap);
            card.appendChild(body);
            card.appendChild(foot);
            card.addEventListener('click', () => installExtensionIntoXcratch(item, libraryFiber));
            grid.appendChild(card);
        }
    }

    function renderNonScratchBottomSection(gridEl, libraryFiber) {
        const section = ensureNonScratchSectionShell(gridEl);
        const role = config ? config.role : 'editor';
        const isOwner = role === 'owner';
        const loadedKey = getLoadedExtensionUrls().join(',') + '|' + getLoadedExtensionIds().join(',');
        const catTs = extCatalog ? String(extCatalog.updatedAt || 1) : (extCatalogError ? 'err' : 'none');
        const sig = `${allowNonScratch}|${role}|${catTs}|${extFilterSource}|${installingExtUrl || ''}|${loadedKey}`;

        if (!allowNonScratch) {
            if (lastRenderSignature === sig && section.dataset.mode === 'disabled') return;
            lastRenderSignature = sig;
            section.dataset.mode = 'disabled';
            section.innerHTML = '';

            const gate = document.createElement('div');
            gate.className = 'ms-ns-gate';
            const info = document.createElement('div');
            const h = document.createElement('h4');
            h.className = 'ms-ns-title';
            h.textContent = 'Non-Scratch Features';
            const p = document.createElement('p');
            p.textContent = isOwner
                ? 'Enable this to auto-download all Xcratch, PenguinMod, and TurboWarp extensions right here.'
                : 'Non-Scratch extensions (Xcratch, PenguinMod & TurboWarp) can be enabled here by the project owner.';
            info.appendChild(h);
            info.appendChild(p);
            gate.appendChild(info);

            if (isOwner) {
                const enableBtn = document.createElement('button');
                enableBtn.type = 'button';
                enableBtn.className = 'ms-ns-btn ms-ns-btn-primary';
                enableBtn.textContent = 'Enable Non-Scratch Features';
                enableBtn.addEventListener('click', () => {
                    enableBtn.disabled = true;
                    enableBtn.textContent = 'Enabling...';
                    postToParent({ type: 'bridge:request-toggle-non-scratch', enabled: true });
                });
                gate.appendChild(enableBtn);
            }
            section.appendChild(gate);
            return;
        }

        if (!extCatalog && !extCatalogRequested) {
            extCatalogRequested = true;
            postToParent({ type: 'bridge:request-extensions-catalog', forceRefresh: false });
        }

        if (section.dataset.mode !== 'enabled') {
            section.dataset.mode = 'enabled';
            section.innerHTML = '';

            const header = document.createElement('div');
            header.className = 'ms-ns-header';

            const titleGroup = document.createElement('div');
            titleGroup.className = 'ms-ns-title-group';
            const title = document.createElement('h4');
            title.className = 'ms-ns-title';
            title.textContent = 'Non-Scratch Extensions (Xcratch, PenguinMod & TurboWarp)';
            const badge = document.createElement('span');
            badge.className = 'ms-ns-badge';
            badge.textContent = 'Loading...';
            titleGroup.appendChild(title);
            titleGroup.appendChild(badge);
            header.appendChild(titleGroup);

            const headActions = document.createElement('div');
            headActions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
            const refreshBtn = document.createElement('button');
            refreshBtn.type = 'button';
            refreshBtn.className = 'ms-ns-btn';
            refreshBtn.textContent = 'Refresh Catalog';
            refreshBtn.addEventListener('click', () => {
                extCatalog = null;
                extCatalogError = null;
                lastRenderSignature = '';
                postToParent({ type: 'bridge:request-extensions-catalog', forceRefresh: true });
                syncExtensionLibraryUI();
            });
            headActions.appendChild(refreshBtn);

            if (isOwner) {
                const disableBtn = document.createElement('button');
                disableBtn.type = 'button';
                disableBtn.className = 'ms-ns-btn ms-ns-btn-danger';
                disableBtn.textContent = 'Disable Non-Scratch Features';
                disableBtn.addEventListener('click', () => {
                    disableBtn.disabled = true;
                    postToParent({ type: 'bridge:request-toggle-non-scratch', enabled: false });
                });
                headActions.appendChild(disableBtn);
            }
            header.appendChild(headActions);
            section.appendChild(header);

            const controls = document.createElement('div');
            controls.className = 'ms-ns-controls';

            const searchInput = document.createElement('input');
            searchInput.type = 'search';
            searchInput.className = 'ms-ns-input';
            searchInput.placeholder = 'Search all Xcratch, PenguinMod & TurboWarp extensions...';
            searchInput.value = extSearchQuery;
            searchInput.addEventListener('input', ev => {
                extSearchQuery = ev.target.value || '';
                isMutatingOwnUi = true;
                try {
                    renderNonScratchCardsOnly(section, libraryFiber);
                } finally {
                    isMutatingOwnUi = false;
                }
            });
            controls.appendChild(searchInput);

            const customUrlInput = document.createElement('input');
            customUrlInput.type = 'url';
            customUrlInput.className = 'ms-ns-input';
            customUrlInput.placeholder = 'Or paste custom .js / .mjs URL...';
            const customLoadBtn = document.createElement('button');
            customLoadBtn.type = 'button';
            customLoadBtn.className = 'ms-ns-btn ms-ns-btn-primary';
            customLoadBtn.textContent = 'Load URL';
            customLoadBtn.addEventListener('click', () => {
                const url = customUrlInput.value.trim();
                if (!url) return;
                customUrlInput.value = '';
                installExtensionIntoXcratch({
                    id: url,
                    name: url.split('/').pop() || 'Custom Extension',
                    source: /\.mjs(?:[?#]|$)/i.test(url) ? 'xcratch' : 'custom',
                    url
                }, libraryFiber);
            });
            controls.appendChild(customUrlInput);
            controls.appendChild(customLoadBtn);
            section.appendChild(controls);

            const tabs = document.createElement('div');
            tabs.className = 'ms-ns-tabs';
            for (const src of ['all', 'xcratch', 'penguinmod', 'turbowarp', 'loaded']) {
                const tabBtn = document.createElement('button');
                tabBtn.type = 'button';
                tabBtn.className = 'ms-ns-tab';
                tabBtn.dataset.source = src;
                tabBtn.addEventListener('click', () => {
                    extFilterSource = src;
                    lastRenderSignature = '';
                    syncExtensionLibraryUI();
                });
                tabs.appendChild(tabBtn);
            }
            section.appendChild(tabs);

            const grid = document.createElement('div');
            grid.className = 'ms-ns-grid';
            section.appendChild(grid);
            lastRenderSignature = '';
        }

        if (lastRenderSignature !== sig) {
            lastRenderSignature = sig;
            renderNonScratchCardsOnly(section, libraryFiber);
        }
    }

    function syncExtensionLibraryUI() {
        if (isMutatingOwnUi || !document.body) return;
        const found = findOpenExtensionLibrary();
        if (!found) {
            lastRenderSignature = '';
            return;
        }
        const { gridEl, libraryFiber } = found;
        isMutatingOwnUi = true;
        try {
            // 1. Hide all non-standard Scratch cards in Xcratch's top native section
            const items = gridEl.querySelectorAll('[class*="library-item_library-item"]');
            items.forEach(itemEl => {
                if (itemEl.closest('#ms-non-scratch-section')) return;
                let fiber = getFiberForElement(itemEl);
                let extId = null;
                let matchedExtProps = false;
                for (let depth = 0; depth < 8 && fiber; depth++) {
                    const props = fiber.memoizedProps;
                    if (props && (
                        Object.prototype.hasOwnProperty.call(props, 'extensionId') ||
                        Object.prototype.hasOwnProperty.call(props, 'bluetoothRequired') ||
                        Object.prototype.hasOwnProperty.call(props, 'internetConnectionRequired')
                    )) {
                        matchedExtProps = true;
                        extId = props.extensionId || props.id || null;
                        break;
                    }
                    fiber = fiber.return;
                }
                if (!matchedExtProps) return;
                const isStandard = Boolean(extId && STANDARD_SCRATCH_EXTENSIONS.has(extId));
                itemEl.classList.toggle('ms-non-scratch-hidden', !isStandard);
            });

            // 2. Hide native category headers whose items are all hidden
            const categories = gridEl.querySelectorAll('[class*="library_library-category"]');
            categories.forEach(catEl => {
                if (catEl.closest('#ms-non-scratch-section')) return;
                const catItems = Array.from(catEl.querySelectorAll('[class*="library-item_library-item"]'));
                const anyVisible = catItems.some(el => !el.classList.contains('ms-non-scratch-hidden'));
                catEl.classList.toggle('ms-non-scratch-hidden', !anyVisible);
            });

            // 3. Hide Xcratch-only filter tags (function, calculation, network, ai)
            const modalRoot = gridEl.closest('[class*="modal_modal-content"]') || document;
            const tagButtons = modalRoot.querySelectorAll('[class*="tag-button_tag-button"]');
            tagButtons.forEach(btn => {
                if (btn.closest('#ms-non-scratch-section')) return;
                let fiber = getFiberForElement(btn);
                let tagKey = null;
                for (let depth = 0; depth < 5 && fiber; depth++) {
                    const props = fiber.memoizedProps;
                    if (props && typeof props.tag === 'string') {
                        tagKey = props.tag;
                        break;
                    }
                    fiber = fiber.return;
                }
                if (tagKey && XCRATCH_ONLY_TAGS.has(tagKey)) {
                    btn.classList.add('ms-non-scratch-hidden');
                }
            });

            // 4. Render the bottom Non-Scratch Features toggle / full catalog inside Extension Library
            renderNonScratchBottomSection(gridEl, libraryFiber);
        } finally {
            isMutatingOwnUi = false;
        }
    }

    function applyBodyClasses() {
        const body = document.body;
        if (!body) return;
        const role = config ? config.role : 'editor';
        body.classList.toggle('ms-group-test-locked', Boolean(groupTestActive && role !== 'owner'));
        body.classList.toggle('ms-tester-mode', Boolean(!groupTestActive && role === 'tester'));
        body.classList.toggle('ms-viewer-mode', Boolean(!groupTestActive && !soloTesting && role === 'viewer'));
        body.classList.toggle('ms-standard-scratch', !allowNonScratch);
    }

    function enforceReduxMode() {
        if (!store || !config || enforcingMode) return;
        const mode = store.getState()?.scratchGui?.mode;
        if (!mode) return;

        let desiredPlayer = mode.isPlayerOnly;
        let desiredFull = mode.isFullScreen;

        if (groupTestActive) {
            desiredPlayer = true;
            desiredFull = true;
        } else if (soloTesting) {
            desiredPlayer = true;
            desiredFull = true;
        } else if (config.role === 'tester') {
            desiredPlayer = true;
        }

        enforcingMode = true;
        try {
            if (mode.isPlayerOnly !== desiredPlayer) {
                store.dispatch({ type: 'scratch-gui/mode/SET_PLAYER', isPlayerOnly: desiredPlayer });
            }
            if (mode.isFullScreen !== desiredFull) {
                store.dispatch({ type: 'scratch-gui/mode/SET_FULL_SCREEN', isFullScreen: desiredFull });
            }
        } finally {
            enforcingMode = false;
        }
        applyBodyClasses();
    }

    function attachBlocklyListenerIfNeeded() {
        const blocksComp = findBlocksComponent();
        if (!blocksComp || !blocksComp.workspace) return;
        const ws = blocksComp.workspace;
        if (ws.__msListenerAttached) return;
        ws.__msListenerAttached = true;

        ws.addChangeListener(ev => {
            if (isApplyingRemote || isLoadingSb3 || soloTesting || groupTestActive) return;
            if (!canEdit()) return;
            if (!ev || ev.isUiEvent || !NON_UI_BLOCKLY_EVENTS.has(ev.type)) return;
            try {
                const json = typeof ev.toJson === 'function' ? ev.toJson() : null;
                if (!json) return;
                const target = vm && vm.editingTarget;
                pendingBlockEvents.push({
                    targetName: target ? (target.isStage ? 'Stage' : target.getName()) : 'Sprite1',
                    isStage: Boolean(target && target.isStage),
                    event: json
                });
            } catch {
                // ignore non-serializable events
            }
        });
    }

    function getAssetFilename(item) {
        if (!item) return null;
        if (item.assetId && item.dataFormat) {
            return `${item.assetId}.${item.dataFormat}`;
        }
        return item.md5ext || null;
    }

    function seedKnownAssetsFromTargets() {
        if (!vm || !vm.runtime || !Array.isArray(vm.runtime.targets)) return;
        for (const target of vm.runtime.targets) {
            if (!target || !target.sprite) continue;
            for (const c of target.sprite.costumes || []) {
                const md5ext = getAssetFilename(c);
                if (md5ext) knownAssets.add(md5ext);
            }
            for (const s of target.sprite.sounds || []) {
                const md5ext = getAssetFilename(s);
                if (md5ext) knownAssets.add(md5ext);
            }
        }
    }

    async function uploadMissingAssets() {
        if (!vm || !vm.runtime || !config) return;
        const uploads = [];
        const queuedInBatch = new Set();
        for (const target of vm.runtime.targets || []) {
            if (!target || !target.sprite) continue;
            if (Object.prototype.hasOwnProperty.call(target, 'isOriginal') && !target.isOriginal) continue;
            const items = [...(target.sprite.costumes || []), ...(target.sprite.sounds || [])];
            for (const item of items) {
                const md5ext = getAssetFilename(item);
                if (!md5ext || knownAssets.has(md5ext) || queuedInBatch.has(md5ext)) continue;
                const data = item.asset && item.asset.data;
                if (!data) continue;
                queuedInBatch.add(md5ext);
                uploads.push(
                    (async () => {
                        const resp = await fetch(`${API_BASE}/projects/${encodeURIComponent(config.projectId)}/assets/${encodeURIComponent(md5ext)}`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${config.token}`,
                                'X-MultiScratch-Token': config.token,
                                'Content-Type': 'application/octet-stream'
                            },
                            body: data
                        });
                        if (!resp.ok) {
                            throw new Error(`Asset upload failed (${resp.status}) for ${md5ext}`);
                        }
                        knownAssets.add(md5ext);
                    })()
                );
            }
        }
        if (uploads.length > 0) {
            await Promise.all(uploads);
        }
    }

    function genStableSpriteId() {
        return `ms_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    }

    function serializeProjectWithIds() {
        const json = JSON.parse(vm.toJSON());
        const runtimeTargets = (vm && vm.runtime && Array.isArray(vm.runtime.targets))
            ? vm.runtime.targets.filter(rt => rt && (!Object.prototype.hasOwnProperty.call(rt, 'isOriginal') || rt.isOriginal))
            : [];
        for (const t of json.targets || []) {
            if (!t || t.isStage) continue;
            const rt = runtimeTargets.find(r => !r.isStage && r.getName() === t.name);
            if (rt) {
                if (!rt._msId) rt._msId = genStableSpriteId();
                t.multiScratchId = rt._msId;
            } else if (!t.multiScratchId) {
                t.multiScratchId = genStableSpriteId();
            }
        }
        return json;
    }

    async function seedRuntimeTargetIdsFromServer() {
        if (!vm || !vm.runtime || !config) return;
        try {
            const resp = await fetch(`${API_BASE}/projects/${encodeURIComponent(config.projectId)}/target-ids`, {
                headers: {
                    'Authorization': `Bearer ${config.token}`,
                    'X-MultiScratch-Token': config.token
                }
            });
            if (!resp.ok) return;
            const data = await resp.json();
            const entries = Array.isArray(data?.targets) ? data.targets : [];
            for (const rt of vm.runtime.targets || []) {
                if (!rt || rt.isStage) continue;
                if (Object.prototype.hasOwnProperty.call(rt, 'isOriginal') && !rt.isOriginal) continue;
                const match = entries.find(e => e && e.name === rt.getName() && e.multiScratchId);
                if (match) {
                    rt._msId = match.multiScratchId;
                } else if (!rt._msId) {
                    rt._msId = genStableSpriteId();
                }
            }
        } catch {
            // ignore target-ids fetch failures
        }
    }

    function targetSignature(t) {
        return JSON.stringify(t);
    }

    function targetKey(t) {
        if (!t) return '';
        if (t.isStage) return '__STAGE__';
        return t.multiScratchId ? `ID:${t.multiScratchId}` : `S:${t.name}`;
    }

    function diffProjects(prev, curr) {
        if (!prev) {
            return {
                patch: {
                    changedTargets: curr.targets || [],
                    deletedTargetNames: [],
                    deletedTargetIds: [],
                    renamedTargets: [],
                    targetOrder: (curr.targets || []).filter(t => !t.isStage).map(t => t.name),
                    targetOrderIds: (curr.targets || []).filter(t => !t.isStage && t.multiScratchId).map(t => t.multiScratchId),
                    monitors: curr.monitors || [],
                    extensions: curr.extensions || [],
                    extensionURLs: Array.isArray(curr.extensionURLs) ? curr.extensionURLs : [],
                    meta: curr.meta
                },
                summary: 'Updated project'
            };
        }

        const prevTargets = prev.targets || [];
        const currTargets = curr.targets || [];
        const prevMap = new Map();
        const currMap = new Map();

        for (const t of prevTargets) {
            prevMap.set(targetKey(t), t);
        }
        for (const t of currTargets) {
            currMap.set(targetKey(t), t);
        }

        const deletedTargetNames = [];
        const deletedTargetIds = [];
        for (const t of prevTargets) {
            if (!t.isStage && !currMap.has(targetKey(t))) {
                deletedTargetNames.push(t.name);
                if (t.multiScratchId) deletedTargetIds.push(t.multiScratchId);
            }
        }

        const changedTargets = [];
        const renamedTargets = [];
        const blockDiffs = [];
        const addedNames = [];
        const modifiedNames = [];

        for (const t of currTargets) {
            const key = targetKey(t);
            const old = prevMap.get(key);
            if (!old) {
                changedTargets.push(t);
                if (!t.isStage) addedNames.push(t.name);
            } else {
                if (!t.isStage && old.name !== t.name) {
                    renamedTargets.push({
                        id: t.multiScratchId || null,
                        oldName: old.name,
                        newName: t.name
                    });
                }
                if (targetSignature(old) !== targetSignature(t)) {
                    changedTargets.push(t);
                    modifiedNames.push(t.isStage ? 'Stage' : t.name);
                    const oldBlocks = old.blocks || {};
                    const currBlocks = t.blocks || {};
                    if (JSON.stringify(oldBlocks) !== JSON.stringify(currBlocks)) {
                        const upsertedBlocks = {};
                        const deletedBlockIds = [];
                        for (const [bid, blk] of Object.entries(currBlocks)) {
                            if (!Object.prototype.hasOwnProperty.call(oldBlocks, bid) || JSON.stringify(oldBlocks[bid]) !== JSON.stringify(blk)) {
                                upsertedBlocks[bid] = blk;
                            }
                        }
                        for (const bid of Object.keys(oldBlocks)) {
                            if (!Object.prototype.hasOwnProperty.call(currBlocks, bid)) {
                                deletedBlockIds.push(bid);
                            }
                        }
                        blockDiffs.push({
                            id: t.multiScratchId || null,
                            name: t.name,
                            isStage: Boolean(t.isStage),
                            upsertedBlocks,
                            deletedBlockIds
                        });
                    }
                }
            }
        }

        const prevOrder = prevTargets.filter(t => !t.isStage).map(t => t.multiScratchId || t.name);
        const currOrderIds = currTargets.filter(t => !t.isStage).map(t => t.multiScratchId || t.name);
        const currOrder = currTargets.filter(t => !t.isStage).map(t => t.name);
        const orderChanged = JSON.stringify(prevOrder) !== JSON.stringify(currOrderIds);
        const monitorsChanged = JSON.stringify(prev.monitors || []) !== JSON.stringify(curr.monitors || []);
        const extensionsChanged = JSON.stringify(prev.extensions || []) !== JSON.stringify(curr.extensions || []);
        const extUrlsChanged = JSON.stringify(prev.extensionURLs || []) !== JSON.stringify(curr.extensionURLs || []);

        if (
            changedTargets.length === 0 &&
            deletedTargetIds.length === 0 &&
            deletedTargetNames.length === 0 &&
            renamedTargets.length === 0 &&
            !orderChanged &&
            !monitorsChanged &&
            !extensionsChanged &&
            !extUrlsChanged
        ) {
            return null;
        }

        const patch = {
            changedTargets,
            deletedTargetNames,
            deletedTargetIds,
            renamedTargets,
            targetOrder: currOrder,
            targetOrderIds: currTargets.filter(t => !t.isStage && t.multiScratchId).map(t => t.multiScratchId)
        };
        if (blockDiffs.length > 0) patch.blockDiffs = blockDiffs;
        if (monitorsChanged) patch.monitors = curr.monitors || [];
        if (extensionsChanged) patch.extensions = curr.extensions || [];
        if (extUrlsChanged) patch.extensionURLs = Array.isArray(curr.extensionURLs) ? curr.extensionURLs : [];

        let summary = 'Updated project';
        if (addedNames.length > 0 && deletedTargetNames.length === 0) {
            summary = `Added sprite ${addedNames.join(', ')}`;
        } else if (deletedTargetNames.length > 0 && addedNames.length === 0) {
            summary = `Deleted sprite ${deletedTargetNames.join(', ')}`;
        } else if (modifiedNames.length > 0) {
            const targetLabel = modifiedNames[0];
            const prevTarget = prevMap.get(targetLabel === 'Stage' ? '__STAGE__' : `S:${targetLabel}`);
            const currTarget = currMap.get(targetLabel === 'Stage' ? '__STAGE__' : `S:${targetLabel}`);
            if (prevTarget && currTarget) {
                if (JSON.stringify(prevTarget.blocks) !== JSON.stringify(currTarget.blocks)) {
                    summary = `Edited blocks in ${targetLabel}`;
                } else if (JSON.stringify(prevTarget.costumes) !== JSON.stringify(currTarget.costumes)) {
                    summary = `Updated costume in ${targetLabel}`;
                } else if (JSON.stringify(prevTarget.sounds) !== JSON.stringify(currTarget.sounds)) {
                    summary = `Updated sound in ${targetLabel}`;
                } else {
                    summary = `Updated ${targetLabel}`;
                }
            }
        } else if (extensionsChanged) {
            summary = 'Updated Xcratch extensions';
        }

        return { patch, summary };
    }

    function flushDeferredLocalSync() {
        if (pendingLocalSync && !isApplyingRemote && !isLoadingSb3 && !soloTesting && !groupTestActive && canEdit()) {
            pendingLocalSync = false;
            scheduleLocalSync();
        }
    }

    function scheduleLocalSync() {
        if (soloTesting || groupTestActive || !canEdit()) {
            return;
        }
        if (isApplyingRemote || isLoadingSb3) {
            pendingLocalSync = true;
            return;
        }
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            debounceTimer = null;
            flushLocalChanges();
        }, 90);
    }

    async function flushLocalChanges() {
        if (!vm || !config || soloTesting || groupTestActive || !canEdit()) {
            pendingBlockEvents = [];
            return;
        }
        if (isApplyingRemote || isLoadingSb3) {
            pendingLocalSync = true;
            return;
        }
        try {
            await uploadMissingAssets();
            const currentJson = serializeProjectWithIds();
            const diff = diffProjects(lastSyncedProject, currentJson);
            const eventsToSend = pendingBlockEvents.splice(0, pendingBlockEvents.length);
            if (!diff) return;

            lastSyncedProject = currentJson;
            postToParent({
                type: 'bridge:local-patch',
                patch: diff.patch,
                blockEvents: eventsToSend,
                summary: diff.summary
            });
        } catch (err) {
            console.warn('[MultiScratch] Failed to flush local changes:', err);
        }
    }

    async function loadSb3PreservingView() {
        if (!vm || !config) return;
        if (loadingSb3Promise) {
            return loadingSb3Promise;
        }
        if (!isApplyingRemote && !isLoadingSb3 && !soloTesting && !groupTestActive && canEdit() &&
            (debounceTimer || pendingLocalSync || pendingBlockEvents.length > 0)) {
            if (debounceTimer) {
                clearTimeout(debounceTimer);
                debounceTimer = null;
            }
            pendingLocalSync = false;
            await flushLocalChanges();
        }
        loadingSb3Promise = (async () => {
            const prevEditing = vm.editingTarget
                ? { isStage: Boolean(vm.editingTarget.isStage), name: vm.editingTarget.getName() }
                : null;
            const prevTab = store ? store.getState()?.scratchGui?.editorTab?.activeTabIndex : 0;
            const blocksComp = findBlocksComponent();
            const prevWs = blocksComp && blocksComp.workspace;
            const prevScroll = prevWs ? { x: prevWs.scrollX, y: prevWs.scrollY, scale: prevWs.scale } : null;

            isLoadingSb3 = true;
            try {
                const url = `${API_BASE}/projects/${encodeURIComponent(config.projectId)}/sb3?token=${encodeURIComponent(config.token)}&t=${Date.now()}`;
                const resp = await fetch(url);
                if (!resp.ok) {
                    throw new Error(`Failed to fetch project .sb3 (${resp.status})`);
                }
                const buffer = await resp.arrayBuffer();
                await vm.loadProject(buffer);
                await seedRuntimeTargetIdsFromServer();
                seedKnownAssetsFromTargets();
                lastSyncedProject = serializeProjectWithIds();
                pendingBlockEvents = [];

                if (prevEditing && !soloTesting && !groupTestActive) {
                    const match = (vm.runtime.targets || []).find(t => {
                        if (Object.prototype.hasOwnProperty.call(t, 'isOriginal') && !t.isOriginal) return false;
                        return prevEditing.isStage ? t.isStage : (!t.isStage && t.getName() === prevEditing.name);
                    });
                    if (match && typeof vm.setEditingTarget === 'function') {
                        vm.setEditingTarget(match.id);
                    }
                }
                if (store && typeof prevTab === 'number' && !soloTesting && !groupTestActive && config.role !== 'tester') {
                    store.dispatch({ type: 'scratch-gui/navigation/ACTIVATE_TAB', activeTabIndex: prevTab });
                }
                setTimeout(() => {
                    attachBlocklyListenerIfNeeded();
                    const updatedBlocks = findBlocksComponent();
                    if (prevScroll && updatedBlocks && updatedBlocks.workspace && !soloTesting && !groupTestActive) {
                        try {
                            updatedBlocks.workspace.scrollX = prevScroll.x;
                            updatedBlocks.workspace.scrollY = prevScroll.y;
                            updatedBlocks.workspace.setScale(prevScroll.scale);
                        } catch {
                            // ignore scroll restore errors
                        }
                    }
                }, 60);
            } finally {
                isLoadingSb3 = false;
                loadingSb3Promise = null;
                flushDeferredLocalSync();
            }
        })();
        return loadingSb3Promise;
    }

    function isPureTransformPatch(patch) {
        if (!patch || (patch.deletedTargetNames && patch.deletedTargetNames.length > 0)) return false;
        if (patch.monitors || patch.extensions || patch.extensionURLs) return false;
        if (!Array.isArray(patch.changedTargets) || patch.changedTargets.length === 0) return false;
        if (!lastSyncedProject || !Array.isArray(lastSyncedProject.targets)) return false;

        for (const changed of patch.changedTargets) {
            if (changed.isStage) return false;
            const prev = lastSyncedProject.targets.find(t => !t.isStage && t.name === changed.name);
            if (!prev) return false;
            if (
                JSON.stringify(prev.blocks) !== JSON.stringify(changed.blocks) ||
                JSON.stringify(prev.variables) !== JSON.stringify(changed.variables) ||
                JSON.stringify(prev.lists) !== JSON.stringify(changed.lists) ||
                JSON.stringify(prev.broadcasts) !== JSON.stringify(changed.broadcasts) ||
                JSON.stringify(prev.comments) !== JSON.stringify(changed.comments) ||
                JSON.stringify(prev.costumes) !== JSON.stringify(changed.costumes) ||
                JSON.stringify(prev.sounds) !== JSON.stringify(changed.sounds)
            ) {
                return false;
            }
        }
        return true;
    }

    function applyPureTransformPatch(patch) {
        isApplyingRemote = true;
        try {
            for (const changed of patch.changedTargets) {
                const target = (vm.runtime.targets || []).find(t => !t.isStage && t.getName() === changed.name);
                if (!target) return false;
                if (typeof changed.x === 'number' && typeof changed.y === 'number') {
                    target.setXY(changed.x, changed.y, true);
                }
                if (typeof changed.direction === 'number') target.setDirection(changed.direction);
                if (typeof changed.size === 'number') target.setSize(changed.size);
                if (typeof changed.visible === 'boolean') target.setVisible(changed.visible);
                if (typeof changed.rotationStyle === 'string') target.setRotationStyle(changed.rotationStyle);
                if (typeof changed.draggable === 'boolean') target.setDraggable(changed.draggable);
                if (typeof changed.volume === 'number') target.volume = changed.volume;
            }
            vm.emitTargetsUpdate(false);
            lastSyncedProject = serializeProjectWithIds();
            return true;
        } finally {
            isApplyingRemote = false;
            flushDeferredLocalSync();
        }
    }

    function canApplyBlockEventsDirectly(patch, blockEvents) {
        if (!Array.isArray(blockEvents) || blockEvents.length === 0) return false;
        if (!patch || (patch.deletedTargetNames && patch.deletedTargetNames.length > 0)) return false;
        if (patch.monitors || patch.extensions || patch.extensionURLs) return false;
        if (!Array.isArray(patch.changedTargets) || patch.changedTargets.length !== 1) return false;

        const changed = patch.changedTargets[0];
        const editing = vm && vm.editingTarget;
        if (!editing) return false;
        const sameTarget = changed.isStage
            ? editing.isStage
            : (!editing.isStage && editing.getName() === changed.name);
        if (!sameTarget) return false;

        const prev = lastSyncedProject && (lastSyncedProject.targets || []).find(t =>
            changed.isStage ? t.isStage : (!t.isStage && t.name === changed.name)
        );
        if (!prev) return false;
        if (
            JSON.stringify(prev.costumes) !== JSON.stringify(changed.costumes) ||
            JSON.stringify(prev.sounds) !== JSON.stringify(changed.sounds)
        ) {
            return false;
        }

        const blocksComp = findBlocksComponent();
        if (!blocksComp || !blocksComp.ScratchBlocks || !blocksComp.workspace) return false;
        return blockEvents.every(item =>
            item && item.event && (changed.isStage ? item.isStage : (!item.isStage && item.targetName === changed.name))
        );
    }

    function applyBlockEventsDirectly(blockEvents) {
        const blocksComp = findBlocksComponent();
        const SB = blocksComp.ScratchBlocks;
        const ws = blocksComp.workspace;

        // Snapshot pre-change state for smooth remote glide-snap, grow-in & shrink-out
        const preMoveCoords = new Map();
        const deletedSprites = [];
        for (const item of blockEvents) {
            const evJson = item && item.event;
            if (!evJson || !evJson.blockId) continue;
            const existing = ws.getBlockById(evJson.blockId);
            if (!existing) continue;
            if (evJson.type === 'move' && typeof existing.getRelativeToSurfaceXY === 'function') {
                const xy = existing.getRelativeToSurfaceXY();
                if (xy) preMoveCoords.set(evJson.blockId, { x: xy.x, y: xy.y });
            } else if (evJson.type === 'delete') {
                const svgRoot = typeof existing.getSvgRoot === 'function' ? existing.getSvgRoot() : null;
                const rect = svgRoot ? svgRoot.getBoundingClientRect() : null;
                if (rect && rect.width > 4 && rect.height > 4) {
                    const meta = extractBlockMeta(existing);
                    const snap = captureBlockSvgSnapshot(existing);
                    deletedSprites.push({
                        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
                        color: meta.color,
                        secondaryColor: meta.secondaryColor,
                        label: meta.label,
                        snap
                    });
                }
            }
        }

        isApplyingRemote = true;
        try {
            // Keep ScratchBlocks events enabled so vm.blockListener updates VM blocks,
            // while isApplyingRemote blocks our own bridge listener from echoing back.
            for (const item of blockEvents) {
                const ev = SB.Events.fromJson(item.event, ws);
                ev.run(true);
            }

            // Animate newly created, moved/snapped, and deleted blocks
            const createdIds = new Set();
            for (const item of blockEvents) {
                const evJson = item && item.event;
                if (!evJson || !evJson.blockId) continue;
                const bid = evJson.blockId;

                if (evJson.type === 'create') {
                    createdIds.add(bid);
                    consumeRemoteGhostForBlock(bid);
                    const block = ws.getBlockById(bid);
                    if (!block) continue;
                    const dropInfo = takeRecentRemoteDrop(bid);
                    const finalPos = typeof block.getRelativeToSurfaceXY === 'function' ? block.getRelativeToSurfaceXY() : null;
                    const isChain = Boolean(typeof block.getParent === 'function' && block.getParent());
                    if (dropInfo && finalPos) {
                        const dx = clampOffset(dropInfo.dropWx - finalPos.x);
                        const dy = clampOffset(dropInfo.dropWy - finalPos.y);
                        animateBlockTransform(block, {
                            fromDx: dx,
                            fromDy: dy,
                            durationMs: 255,
                            glow: isChain,
                            scaleKeyframes: [
                                { t: 0, s: 1.07 },
                                { t: 0.48, s: 0.91 },
                                { t: 1, s: 1.0 }
                            ]
                        });
                    } else {
                        animateBlockTransform(block, {
                            fromDx: 0,
                            fromDy: -6,
                            fromOpacity: 0,
                            durationMs: 295,
                            glow: isChain,
                            scaleKeyframes: [
                                { t: 0, s: 0.14 },
                                { t: 0.56, s: 1.08 },
                                { t: 0.82, s: 0.92 },
                                { t: 1, s: 1.0 }
                            ]
                        });
                    }
                } else if (evJson.type === 'move' && !createdIds.has(bid)) {
                    consumeRemoteGhostForBlock(bid);
                    const block = ws.getBlockById(bid);
                    if (!block) continue;
                    const dropInfo = takeRecentRemoteDrop(bid);
                    const finalPos = typeof block.getRelativeToSurfaceXY === 'function' ? block.getRelativeToSurfaceXY() : null;
                    const prevCoord = dropInfo
                        ? { x: dropInfo.dropWx, y: dropInfo.dropWy }
                        : (preMoveCoords.get(bid) || (evJson.oldCoordinate ? { x: evJson.oldCoordinate.x, y: evJson.oldCoordinate.y } : null));
                    let dx = 0;
                    let dy = 0;
                    if (finalPos && prevCoord && Number.isFinite(prevCoord.x) && Number.isFinite(prevCoord.y)) {
                        dx = clampOffset(prevCoord.x - finalPos.x);
                        dy = clampOffset(prevCoord.y - finalPos.y);
                    }
                    const snapped = Boolean(evJson.newParentId || (typeof block.getParent === 'function' && block.getParent()));
                    animateBlockTransform(block, {
                        fromDx: dx,
                        fromDy: dy,
                        durationMs: snapped || Math.hypot(dx, dy) > 4 ? 250 : 210,
                        glow: snapped,
                        scaleKeyframes: [
                            { t: 0, s: 1.07 },
                            { t: 0.48, s: 0.91 },
                            { t: 1, s: 1.0 }
                        ]
                    });
                }
            }

            for (const del of deletedSprites) {
                spawnShrinkOutGhostAtRect(del.rect, del.color, del.secondaryColor, del.label, del.snap);
            }

            return new Promise(resolve => {
                setTimeout(() => {
                    try {
                        lastSyncedProject = serializeProjectWithIds();
                    } finally {
                        isApplyingRemote = false;
                        flushDeferredLocalSync();
                        resolve(true);
                    }
                }, 60);
            });
        } catch {
            isApplyingRemote = false;
            flushDeferredLocalSync();
            return Promise.resolve(false);
        }
    }

    async function processPatchQueue() {
        if (isProcessingQueue) return;
        isProcessingQueue = true;
        try {
            while (queuedPatches.length > 0) {
                if (soloTesting || groupTestActive) {
                    needsResyncAfterTest = true;
                    queuedPatches = [];
                    return;
                }
                const blocksComp = findBlocksComponent();
                if (blocksComp?.ScratchBlocks?.Gesture?.inProgress?.()) {
                    if (!retryPatchTimer) {
                        retryPatchTimer = setTimeout(() => {
                            retryPatchTimer = null;
                            processPatchQueue();
                        }, 80);
                    }
                    return;
                }

                const next = queuedPatches.shift();
                if (isPureTransformPatch(next.patch) && applyPureTransformPatch(next.patch)) {
                    continue;
                }
                if (canApplyBlockEventsDirectly(next.patch, next.blockEvents)) {
                    const ok = await applyBlockEventsDirectly(next.blockEvents);
                    if (ok) continue;
                }

                // Never wipe the paint or sound editor while the user is actively in Costumes (1) or Sounds (2) tab
                const activeTabIndex = store?.getState?.()?.scratchGui?.editorTab?.activeTabIndex;
                if (activeTabIndex === 1 || activeTabIndex === 2) {
                    queuedPatches.unshift(next);
                    if (!retryPatchTimer) {
                        retryPatchTimer = setTimeout(() => {
                            retryPatchTimer = null;
                            processPatchQueue();
                        }, 250);
                    }
                    return;
                }

                // Coalesce remaining structural patches into one clean .sb3 load
                queuedPatches = [];
                await loadSb3PreservingView();
            }
        } finally {
            isProcessingQueue = false;
        }
    }

    function startSoloTest() {
        if (!store || !vm) return;
        const mode = store.getState()?.scratchGui?.mode;
        preTestState = {
            isPlayerOnly: Boolean(mode && mode.isPlayerOnly),
            isFullScreen: Boolean(mode && mode.isFullScreen)
        };
        soloTesting = true;
        enforceReduxMode();
        emitPresenceIfChanged();
        vm.greenFlag();
    }

    async function stopSoloTest() {
        if (!store || !vm) return;
        vm.stopAll();
        soloTesting = false;
        if (preTestState && config && config.role !== 'tester') {
            enforcingMode = true;
            try {
                store.dispatch({ type: 'scratch-gui/mode/SET_PLAYER', isPlayerOnly: preTestState.isPlayerOnly });
                store.dispatch({ type: 'scratch-gui/mode/SET_FULL_SCREEN', isFullScreen: preTestState.isFullScreen });
            } finally {
                enforcingMode = false;
            }
        }
        preTestState = null;
        enforceReduxMode();
        emitPresenceIfChanged();
        if (needsResyncAfterTest) {
            needsResyncAfterTest = false;
            await loadSb3PreservingView();
        }
    }

    async function startGroupTest() {
        if (!store || !vm) return;
        if (!groupTestActive) {
            const mode = store.getState()?.scratchGui?.mode;
            preTestState = {
                isPlayerOnly: Boolean(mode && mode.isPlayerOnly),
                isFullScreen: Boolean(mode && mode.isFullScreen)
            };
        }
        groupTestActive = true;
        enforceReduxMode();
        emitPresenceIfChanged();
        await loadSb3PreservingView();
        vm.greenFlag();
    }

    function restartGroupTest() {
        if (!vm) return;
        vm.stopAll();
        vm.greenFlag();
    }

    async function endGroupTest() {
        if (!store || !vm) return;
        vm.stopAll();
        groupTestActive = false;
        if (config && config.role !== 'tester') {
            enforcingMode = true;
            try {
                store.dispatch({
                    type: 'scratch-gui/mode/SET_PLAYER',
                    isPlayerOnly: preTestState ? preTestState.isPlayerOnly : false
                });
                store.dispatch({
                    type: 'scratch-gui/mode/SET_FULL_SCREEN',
                    isFullScreen: preTestState ? preTestState.isFullScreen : false
                });
            } finally {
                enforcingMode = false;
            }
        }
        preTestState = null;
        enforceReduxMode();
        emitPresenceIfChanged();
        if (needsResyncAfterTest) {
            needsResyncAfterTest = false;
            await loadSb3PreservingView();
        }
    }

    window.addEventListener('message', async ev => {
        if (ev.origin !== PARENT_ORIGIN && ev.origin !== window.location.origin) return;
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;

        try {
            switch (msg.type) {
            case 'bridge:init': {
                config = msg.config;
                allowNonScratch = Boolean(config.allowNonScratch);
                groupTestActive = Boolean(config.groupTestActive);
                suppressBeforeUnload();
                syncExtensionManagerLibrary();
                enforceReduxMode();
                syncExtensionLibraryUI();
                await loadSb3PreservingView();
                reportLoadedExtensions();
                if (groupTestActive && vm) {
                    vm.greenFlag();
                }
                emitPresenceIfChanged();
                installLocalPointerAndDragTracking();
                startOverlayAnimationLoop();
                break;
            }
            case 'bridge:remote-cursor': {
                if (msg.clientId && msg.cursor) {
                    upsertRemoteCursor(msg);
                }
                break;
            }
            case 'bridge:remote-cursor-leave': {
                if (msg.clientId) {
                    removeRemoteCursor(msg.clientId);
                    removeRemoteDragGhost(msg.clientId, true);
                }
                break;
            }
            case 'bridge:remote-cursors-sync': {
                syncRemoteCursorsSnapshot(msg.cursors);
                break;
            }
            case 'bridge:remote-block-drag': {
                if (msg.clientId && msg.drag) {
                    handleRemoteBlockDrag(msg);
                }
                break;
            }
            case 'bridge:remote-drags-sync': {
                syncRemoteDragsSnapshot(msg.drags);
                break;
            }
            case 'bridge:set-non-scratch': {
                allowNonScratch = Boolean(msg.enabled);
                if (config) config.allowNonScratch = allowNonScratch;
                syncExtensionManagerLibrary();
                applyBodyClasses();
                lastRenderSignature = '';
                syncExtensionLibraryUI();
                reportLoadedExtensions();
                break;
            }
            case 'bridge:extensions-catalog': {
                if (msg.catalog) {
                    extCatalog = msg.catalog;
                    extCatalogError = null;
                } else if (msg.error) {
                    extCatalogError = msg.error;
                }
                lastRenderSignature = '';
                syncExtensionLibraryUI();
                break;
            }
            case 'bridge:role-updated': {
                if (config) {
                    config.role = msg.role;
                    if (!groupTestActive && !soloTesting && store) {
                        enforcingMode = true;
                        try {
                            store.dispatch({
                                type: 'scratch-gui/mode/SET_PLAYER',
                                isPlayerOnly: msg.role === 'tester'
                            });
                            if (msg.role !== 'tester') {
                                store.dispatch({ type: 'scratch-gui/mode/SET_FULL_SCREEN', isFullScreen: false });
                            }
                        } finally {
                            enforcingMode = false;
                        }
                    }
                    enforceReduxMode();
                    emitPresenceIfChanged();
                }
                break;
            }
            case 'bridge:load-sb3': {
                await loadSb3PreservingView();
                reportLoadedExtensions();
                break;
            }
            case 'bridge:apply-patch': {
                queuedPatches.push({
                    patch: msg.patch,
                    blockEvents: msg.blockEvents || []
                });
                await processPatchQueue();
                break;
            }
            case 'bridge:solo-test-start': {
                startSoloTest();
                break;
            }
            case 'bridge:solo-test-stop': {
                await stopSoloTest();
                break;
            }
            case 'bridge:group-test-start': {
                await startGroupTest();
                break;
            }
            case 'bridge:group-test-restart': {
                restartGroupTest();
                break;
            }
            case 'bridge:group-test-end': {
                await endGroupTest();
                break;
            }
            case 'host:theme': {
                applyEditorTheme(msg.theme);
                break;
            }
            case 'host:set-turbowarp-mode': {
                const enabled = Boolean(msg.enabled);
                const turboMode = enabled && Boolean(msg.turboMode);
                const fps60 = enabled && Boolean(msg.fps60);
                const removeLimits = enabled && Boolean(msg.removeLimits);
                if (vm) {
                    try {
                        if (typeof vm.setTurboMode === 'function') {
                            vm.setTurboMode(turboMode);
                        }
                        if (typeof vm.setCompatibilityMode === 'function') {
                            // scratch-vm compatibilityMode=true caps at 30 FPS; false unlocks 60 FPS
                            vm.setCompatibilityMode(!fps60);
                        }
                        if (vm.runtime && vm.runtime.runtimeOptions) {
                            vm.runtime.runtimeOptions.maxClones = removeLimits ? Infinity : 300;
                            vm.runtime.runtimeOptions.fencing = !removeLimits;
                            vm.runtime.runtimeOptions.miscLimits = !removeLimits;
                        }
                    } catch {
                        // ignore vm option errors
                    }
                }
                if (store) {
                    try {
                        store.dispatch({ type: 'scratch-gui/vm-status/SET_TURBO_STATE', turboState: turboMode });
                    } catch {
                        // ignore store action mismatch
                    }
                }
                postToParent({
                    type: 'bridge:turbowarp-state',
                    enabled,
                    turboMode,
                    fps60,
                    removeLimits
                });
                break;
            }
            case 'host:capture-stage-thumb': {
                let captured = null;
                try {
                    const canvas = vm && vm.renderer && (vm.renderer.canvas || vm.renderer._gl?.canvas);
                    if (vm && vm.renderer && typeof vm.renderer.requestSnapshot === 'function') {
                        await new Promise(resolve => {
                            let done = false;
                            const finish = url => { if (!done) { done = true; captured = url || null; resolve(); } };
                            setTimeout(() => finish(null), 600);
                            vm.renderer.requestSnapshot(finish);
                        });
                    } else if (canvas && typeof canvas.toDataURL === 'function') {
                        captured = canvas.toDataURL('image/png');
                    }
                } catch {
                    captured = null;
                }
                postToParent({ type: 'bridge:stage-thumb', dataUrl: captured });
                break;
            }
            case 'host:load-preview-url': {
                if (!vm) break;
                previewSeeInside = Boolean(msg.seeInside);
                originalPreviewSb3Base64 = null;
                enforcePreviewPlayerMode();
                try {
                    let buf;
                    if (msg.sb3Base64 && typeof msg.sb3Base64 === 'string') {
                        buf = base64ToArrayBuffer(msg.sb3Base64);
                    } else {
                        const resp = await fetch(msg.url, { cache: 'no-store', headers: msg.fetchHeaders || {} });
                        if (!resp.ok) {
                            let errText = `HTTP ${resp.status} loading project`;
                            try {
                                const errJson = await resp.json();
                                if (errJson && errJson.error) errText = String(errJson.error);
                            } catch {}
                            throw new Error(errText);
                        }
                        buf = await resp.arrayBuffer();
                    }
                    isLoadingSb3 = true;
                    await vm.loadProject(buf);
                    isLoadingSb3 = false;
                    // Snapshot clean original .sb3 before user explores See Inside so Remix always uses unmodified original code
                    if (typeof vm.saveProjectSb3 === 'function') {
                        try {
                            const cleanAb = await vm.saveProjectSb3('arraybuffer');
                            originalPreviewSb3Base64 = arrayBufferToBase64(cleanAb);
                        } catch {
                            originalPreviewSb3Base64 = null;
                        }
                    }
                    if (!previewSeeInside && msg.autoStart !== false && typeof vm.greenFlag === 'function') {
                        vm.greenFlag();
                    }
                    postToParent({ type: 'bridge:preview-loaded', ok: true, seeInside: previewSeeInside });
                } catch (loadErr) {
                    isLoadingSb3 = false;
                    postToParent({
                        type: 'bridge:preview-loaded',
                        ok: false,
                        error: loadErr && loadErr.message ? loadErr.message : String(loadErr)
                    });
                }
                break;
            }
            case 'host:preview-set-see-inside': {
                if (!IS_PREVIEW_PLAYER || !store) break;
                previewSeeInside = Boolean(msg.enabled);
                if (previewSeeInside && vm && typeof vm.stopAll === 'function') {
                    vm.stopAll();
                }
                enforcePreviewPlayerMode();
                postToParent({
                    type: 'bridge:preview-see-inside-changed',
                    enabled: previewSeeInside
                });
                break;
            }
            case 'host:preview-restart': {
                if (vm) {
                    vm.stopAll();
                    vm.greenFlag();
                }
                break;
            }
            case 'host:preview-stop': {
                if (vm) {
                    vm.stopAll();
                }
                break;
            }
            case 'host:export-preview-sb3': {
                if (!vm || typeof vm.saveProjectSb3 !== 'function') {
                    postToParent({ type: 'bridge:preview-sb3-exported', ok: false, error: 'Player not ready' });
                    break;
                }
                try {
                    const sb3Base64 = originalPreviewSb3Base64 || arrayBufferToBase64(await vm.saveProjectSb3('arraybuffer'));
                    postToParent({
                        type: 'bridge:preview-sb3-exported',
                        ok: true,
                        sb3Base64
                    });
                } catch (expErr) {
                    postToParent({
                        type: 'bridge:preview-sb3-exported',
                        ok: false,
                        error: expErr && expErr.message ? expErr.message : String(expErr)
                    });
                }
                break;
            }
            default:
                break;
            }
        } catch (err) {
            postToParent({
                type: 'bridge:error',
                message: err && err.message ? err.message : String(err)
            });
        }
    });

    // --- LIVE MULTIPLAYER CURSORS & SMOOTH BLOCK MOTION ---
    function clampOffset(val, max = 260) {
        if (!Number.isFinite(val)) return 0;
        return Math.max(-max, Math.min(max, val));
    }

    function getActiveTargetName() {
        const editing = vm && vm.editingTarget;
        return editing ? (editing.isStage ? 'Stage' : editing.getName()) : 'Sprite1';
    }

    function ensureCursorsLayer() {
        if (cursorsLayerEl && cursorsLayerEl.isConnected) return cursorsLayerEl;
        if (!document.body) return null;
        isMutatingOwnUi = true;
        try {
            cursorsLayerEl = document.getElementById('ms-cursors-layer');
            if (!cursorsLayerEl) {
                cursorsLayerEl = document.createElement('div');
                cursorsLayerEl.id = 'ms-cursors-layer';
                document.body.appendChild(cursorsLayerEl);
            }
        } finally {
            isMutatingOwnUi = false;
        }
        return cursorsLayerEl;
    }

    function ensureGhostsLayer() {
        if (ghostsLayerEl && ghostsLayerEl.isConnected) return ghostsLayerEl;
        if (!document.body) return null;
        isMutatingOwnUi = true;
        try {
            ghostsLayerEl = document.getElementById('ms-drag-ghosts-layer');
            if (!ghostsLayerEl) {
                ghostsLayerEl = document.createElement('div');
                ghostsLayerEl.id = 'ms-drag-ghosts-layer';
                document.body.appendChild(ghostsLayerEl);
            }
        } finally {
            isMutatingOwnUi = false;
        }
        return ghostsLayerEl;
    }

    function clientToBlockly(clientX, clientY, requireInside = true) {
        const blocksComp = findBlocksComponent();
        const ws = blocksComp && blocksComp.workspace;
        if (!ws || typeof ws.getCanvas !== 'function' || typeof ws.getParentSvg !== 'function') return null;
        const svg = ws.getParentSvg();
        const canvas = ws.getCanvas();
        if (!svg || !canvas || typeof canvas.getScreenCTM !== 'function' || typeof svg.createSVGPoint !== 'function') return null;
        if (requireInside) {
            const rect = svg.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
                return null;
            }
        }
        const ctm = canvas.getScreenCTM();
        if (!ctm) return null;
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const wpt = pt.matrixTransform(ctm.inverse());
        return { wx: wpt.x, wy: wpt.y, scale: ws.scale || 1 };
    }

    function blocklyToClient(wx, wy) {
        const blocksComp = findBlocksComponent();
        const ws = blocksComp && blocksComp.workspace;
        if (!ws || typeof ws.getCanvas !== 'function' || typeof ws.getParentSvg !== 'function') return null;
        const svg = ws.getParentSvg();
        const canvas = ws.getCanvas();
        if (!svg || !canvas || typeof canvas.getScreenCTM !== 'function' || typeof svg.createSVGPoint !== 'function') return null;
        const ctm = canvas.getScreenCTM();
        if (!ctm) return null;
        const pt = svg.createSVGPoint();
        pt.x = wx;
        pt.y = wy;
        const spt = pt.matrixTransform(ctm);
        const rect = svg.getBoundingClientRect();
        return { x: spt.x, y: spt.y, scale: ws.scale || 1, rect };
    }

    function extractBlockMeta(block) {
        let color = '#4C97FF';
        let secondaryColor = '#3373CC';
        let label = '';
        let width = 148;
        let height = 44;
        try {
            if (typeof block.getColour === 'function') color = block.getColour() || color;
            if (typeof block.getColourSecondary === 'function') {
                secondaryColor = block.getColourSecondary() || secondaryColor;
            } else {
                secondaryColor = color;
            }
            const parts = [];
            for (const inp of block.inputList || []) {
                for (const field of inp.fieldRow || []) {
                    const txt = typeof field.getText === 'function' ? field.getText() : '';
                    if (txt && txt.trim()) parts.push(txt.trim());
                }
            }
            label = parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 44);
            const svgRoot = typeof block.getSvgRoot === 'function' ? block.getSvgRoot() : null;
            if (svgRoot && typeof svgRoot.getBBox === 'function') {
                const bb = svgRoot.getBBox();
                if (bb && bb.width > 0) width = Math.max(60, Math.min(420, bb.width));
                if (bb && bb.height > 0) height = Math.max(28, Math.min(260, bb.height));
            }
        } catch {
            // fallback defaults
        }
        return { color, secondaryColor, label, width, height };
    }

    function parseSvgTranslate(transformStr) {
        if (!transformStr) return { tx: 0, ty: 0 };
        const m = String(transformStr).match(/translate\(\s*([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(?:[\s,]+([+-]?\d*\.?\d+(?:e[+-]?\d+)?))?\s*\)/i);
        if (!m) return { tx: 0, ty: 0 };
        return {
            tx: Number.parseFloat(m[1]) || 0,
            ty: m[2] !== undefined ? (Number.parseFloat(m[2]) || 0) : 0
        };
    }

    function sampleScaleKeyframes(frames, progress) {
        if (!Array.isArray(frames) || frames.length === 0) return 1;
        if (progress <= frames[0].t) return frames[0].s;
        for (let i = 1; i < frames.length; i++) {
            const a = frames[i - 1];
            const b = frames[i];
            if (progress <= b.t) {
                const span = Math.max(0.0001, b.t - a.t);
                const localT = (progress - a.t) / span;
                const smooth = localT * localT * (3 - 2 * localT);
                return a.s + (b.s - a.s) * smooth;
            }
        }
        return frames[frames.length - 1].s;
    }

    function cancelBlockAnimation(blockId) {
        const existing = activeBlockAnims.get(blockId);
        if (!existing) return;
        cancelAnimationFrame(existing.rafId);
        if (existing.safetyTimer) clearTimeout(existing.safetyTimer);
        if (existing.svgRoot && existing.svgRoot.isConnected) {
            existing.svgRoot.style.translate = '';
            existing.svgRoot.style.scale = '';
            existing.svgRoot.style.transformOrigin = '';
            existing.svgRoot.style.opacity = '';
        }
        activeBlockAnims.delete(blockId);
    }

    function applyEditorTheme(theme) {
        const isLight = theme === 'light';
        if (document.documentElement) {
            document.documentElement.classList.toggle('ms-theme-light', isLight);
            document.documentElement.classList.toggle('ms-theme-dark', !isLight);
        }
        if (document.body) {
            document.body.classList.toggle('ms-theme-light', isLight);
            document.body.classList.toggle('ms-theme-dark', !isLight);
        }
    }

    function animateBlockTransform(block, opts = {}) {
        if (!block || typeof block.getSvgRoot !== 'function') return;
        if (typeof block.isShadow === 'function' && block.isShadow()) return;
        const svgRoot = block.getSvgRoot();
        if (!svgRoot || !svgRoot.isConnected) return;

        cancelBlockAnimation(block.id);

        const supportsIndividual = typeof CSS !== 'undefined' &&
            typeof CSS.supports === 'function' &&
            CSS.supports('translate', '1px 1px') &&
            CSS.supports('scale', '1');
        if (!supportsIndividual) {
            if (opts.glow) {
                svgRoot.classList.add('ms-block-snap-glow');
                setTimeout(() => {
                    if (svgRoot.isConnected) svgRoot.classList.remove('ms-block-snap-glow');
                }, 260);
            }
            return;
        }

        let cx = 64;
        let cy = 22;
        try {
            const bb = svgRoot.getBBox();
            if (bb && bb.width > 0 && bb.height > 0) {
                cx = bb.x + bb.width / 2;
                cy = bb.y + bb.height / 2;
            }
        } catch {
            // fallback center
        }

        const durationMs = Math.max(100, opts.durationMs || 240);
        const fromDx = opts.fromDx || 0;
        const fromDy = opts.fromDy || 0;
        const scaleKeyframes = opts.scaleKeyframes || [{ t: 0, s: 1.07 }, { t: 0.48, s: 0.91 }, { t: 1, s: 1.0 }];
        const hasOpacityTween = typeof opts.fromOpacity === 'number';
        const startAt = performance.now();

        svgRoot.style.transformOrigin = '0 0';
        if (opts.glow) {
            svgRoot.classList.add('ms-block-snap-glow');
        }

        const state = {
            rafId: 0,
            safetyTimer: null,
            svgRoot,
            done: false
        };
        activeBlockAnims.set(block.id, state);

        function finish() {
            if (state.done) return;
            state.done = true;
            cancelAnimationFrame(state.rafId);
            if (state.safetyTimer) {
                clearTimeout(state.safetyTimer);
                state.safetyTimer = null;
            }
            activeBlockAnims.delete(block.id);
            if (svgRoot.isConnected) {
                svgRoot.style.translate = '';
                svgRoot.style.scale = '';
                svgRoot.style.transformOrigin = '';
                svgRoot.style.opacity = '';
                if (opts.glow) {
                    setTimeout(() => {
                        if (svgRoot.isConnected) svgRoot.classList.remove('ms-block-snap-glow');
                    }, 120);
                }
            }
        }

        // Guaranteed cleanup even when window is unfocused and rAF is paused/throttled
        state.safetyTimer = setTimeout(finish, durationMs + 120);

        function step(now) {
            if (state.done || !svgRoot.isConnected || (localDrag && (localDrag.blockId === block.id || localDrag.origBlockId === block.id))) {
                finish();
                return;
            }
            const t = Math.min(1, (now - startAt) / durationMs);
            const ease = 1 - Math.pow(1 - t, 3);
            const ox = fromDx * (1 - ease);
            const oy = fromDy * (1 - ease);
            const s = sampleScaleKeyframes(scaleKeyframes, t);
            const { tx, ty } = parseSvgTranslate(svgRoot.getAttribute('transform') || '');
            const px = ox + (1 - s) * (cx + tx);
            const py = oy + (1 - s) * (cy + ty);

            svgRoot.style.translate = `${px.toFixed(2)}px ${py.toFixed(2)}px`;
            svgRoot.style.scale = s.toFixed(4);
            if (hasOpacityTween) {
                const opT = Math.min(1, t / 0.45);
                svgRoot.style.opacity = (opts.fromOpacity + (1 - opts.fromOpacity) * opT).toFixed(3);
            }

            if (t >= 1) {
                finish();
                return;
            }
            state.rafId = requestAnimationFrame(step);
        }

        state.rafId = requestAnimationFrame(step);
    }

    function cleanClonedBlockSvgNode(clone) {
        clone.removeAttribute('transform');
        clone.removeAttribute('data-id');
        clone.removeAttribute('filter');
        clone.style.opacity = '';
        clone.style.translate = '';
        clone.style.scale = '';
        clone.style.transformOrigin = '';
        clone.style.filter = '';
        clone.style.transition = '';
        if (clone.classList) {
            clone.classList.remove('blocklyDragging', 'blocklySelected', 'ms-block-snap-glow');
        }
        for (const el of clone.querySelectorAll('[filter]')) {
            el.removeAttribute('filter');
        }
        for (const el of clone.querySelectorAll('[style]')) {
            el.style.filter = '';
            el.style.translate = '';
            el.style.scale = '';
            el.style.opacity = '';
        }
    }

    function captureBlockSvgSnapshot(block) {
        if (!block || typeof block.getSvgRoot !== 'function') return null;
        try {
            const svgRoot = block.getSvgRoot();
            if (!svgRoot || typeof svgRoot.getBBox !== 'function') return null;
            const bb = svgRoot.getBBox();
            if (!bb || !Number.isFinite(bb.width) || !Number.isFinite(bb.height) || bb.width <= 0 || bb.height <= 0) {
                return null;
            }
            const vbX = Math.round((bb.x - 4) * 10) / 10;
            const vbY = Math.round((bb.y - 4) * 10) / 10;
            const vbW = Math.round((bb.width + 8) * 10) / 10;
            const vbH = Math.round((bb.height + 8) * 10) / 10;

            const clone = svgRoot.cloneNode(true);
            cleanClonedBlockSvgNode(clone);
            const serializer = new XMLSerializer();
            let svgMarkup = serializer.serializeToString(clone);
            if (svgMarkup.length > 46000) {
                for (const nested of Array.from(clone.querySelectorAll('g.blocklyDraggable'))) {
                    nested.remove();
                }
                svgMarkup = serializer.serializeToString(clone);
            }
            if (!svgMarkup || svgMarkup.length > 48000) return null;
            return { svgMarkup, vbX, vbY, vbW, vbH };
        } catch {
            return null;
        }
    }

    const DISALLOWED_SVG_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'style', 'link']);

    function sanitizeSvgTree(node) {
        const children = Array.from(node.children || []);
        for (const child of children) {
            const tag = (child.localName || child.tagName || '').toLowerCase();
            if (DISALLOWED_SVG_TAGS.has(tag)) {
                child.remove();
                continue;
            }
            for (const attr of Array.from(child.attributes || [])) {
                const name = attr.name.toLowerCase();
                const val = String(attr.value || '').trim().toLowerCase();
                if (name.startsWith('on') || name === 'filter') {
                    child.removeAttribute(attr.name);
                } else if ((name === 'href' || name === 'xlink:href') && (val.startsWith('javascript:') || val.startsWith('data:text/html'))) {
                    child.removeAttribute(attr.name);
                }
            }
            sanitizeSvgTree(child);
        }
    }

    function buildSafeBlockSvgElement(svgMarkup, vbX, vbY, vbW, vbH) {
        if (!svgMarkup || typeof svgMarkup !== 'string') return null;
        if (!Number.isFinite(vbW) || !Number.isFinite(vbH) || vbW <= 0 || vbH <= 0) return null;
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(
                `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${svgMarkup}</svg>`,
                'image/svg+xml'
            );
            if (!doc || !doc.documentElement || doc.querySelector('parsererror')) {
                return null;
            }
            sanitizeSvgTree(doc.documentElement);
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('class', 'ms-drag-ghost-svg');
            svg.setAttribute('viewBox', `${vbX || 0} ${vbY || 0} ${vbW} ${vbH}`);
            svg.setAttribute('width', String(vbW));
            svg.setAttribute('height', String(vbH));
            svg.style.marginLeft = `${vbX || 0}px`;
            svg.style.marginTop = `${vbY || 0}px`;
            svg.style.overflow = 'visible';
            for (const child of Array.from(doc.documentElement.children)) {
                svg.appendChild(document.importNode(child, true));
            }
            return svg;
        } catch {
            return null;
        }
    }

    function spawnShrinkOutGhostAtRect(rect, color = '#4C97FF', secondaryColor = '#3373CC', label = '', snap = null) {
        if (!rect || soloTesting || groupTestActive) return;
        const layer = ensureGhostsLayer();
        if (!layer) return;
        isMutatingOwnUi = true;
        try {
            const el = document.createElement('div');
            el.className = 'ms-drag-ghost is-shrinking';
            const inner = document.createElement('div');
            inner.className = 'ms-drag-ghost-inner';
            const svgEl = snap && snap.svgMarkup
                ? buildSafeBlockSvgElement(snap.svgMarkup, snap.vbX, snap.vbY, snap.vbW, snap.vbH)
                : null;
            if (svgEl) {
                el.style.transform = `translate3d(${Math.round(rect.left - (snap.vbX || 0))}px, ${Math.round(rect.top - (snap.vbY || 0))}px, 0)`;
                inner.classList.add('is-svg');
                inner.appendChild(svgEl);
            } else {
                el.style.width = `${Math.max(48, Math.round(rect.width))}px`;
                el.style.height = `${Math.max(28, Math.round(rect.height))}px`;
                el.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
                inner.style.background = color;
                inner.style.borderColor = secondaryColor || 'rgba(0,0,0,0.22)';
                const lbl = document.createElement('span');
                lbl.className = 'ms-drag-ghost-label';
                lbl.textContent = label || 'block';
                inner.appendChild(lbl);
            }
            el.appendChild(inner);
            layer.appendChild(el);
            setTimeout(() => {
                if (el.isConnected) el.remove();
            }, 220);
        } finally {
            isMutatingOwnUi = false;
        }
    }

    function createRemoteCursorElement(entry) {
        const layer = ensureCursorsLayer();
        if (!layer) return null;
        isMutatingOwnUi = true;
        try {
            const el = document.createElement('div');
            el.className = 'ms-remote-cursor is-hidden';

            const label = document.createElement('div');
            label.className = 'ms-cursor-label';
            label.textContent = entry.displayName || 'Collaborator';
            label.style.background = entry.color || '#4C97FF';
            label.style.borderColor = entry.color || '#4C97FF';
            el.appendChild(label);

            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('class', 'ms-cursor-arrow');
            svg.setAttribute('viewBox', '0 0 24 24');
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', 'M4.2 2.4 L19.8 11.4 L12.4 13.6 L9.2 20.6 Z');
            path.setAttribute('fill', entry.color || '#4C97FF');
            path.setAttribute('stroke', '#ffffff');
            path.setAttribute('stroke-width', '2');
            path.setAttribute('stroke-linejoin', 'round');
            svg.appendChild(path);
            el.appendChild(svg);

            layer.appendChild(el);
            return { el, label, path };
        } finally {
            isMutatingOwnUi = false;
        }
    }

    function upsertRemoteCursor(msg) {
        const cid = msg.clientId;
        const cursor = msg.cursor;
        if (!cid || !cursor) return;
        const now = Date.now();
        const isFast = Boolean(msg.fast || (config && config.transport !== 'poll'));
        let entry = remoteCursors.get(cid);
        if (!entry) {
            entry = {
                clientId: cid,
                displayName: msg.displayName || 'Collaborator',
                color: msg.color || '#4C97FF',
                cursor,
                fast: isFast,
                lastFastAt: isFast ? now : 0,
                curX: null,
                curY: null,
                updatedAt: now,
                dom: null
            };
            entry.dom = createRemoteCursorElement(entry);
            remoteCursors.set(cid, entry);
        } else {
            entry.cursor = cursor;
            entry.fast = isFast || (now - (entry.lastFastAt || 0) < 3000);
            if (isFast) entry.lastFastAt = now;
            entry.updatedAt = now;
            if (msg.displayName && entry.displayName !== msg.displayName) {
                entry.displayName = msg.displayName;
                if (entry.dom && entry.dom.label) entry.dom.label.textContent = msg.displayName;
            }
            if (msg.color && entry.color !== msg.color) {
                entry.color = msg.color;
                if (entry.dom) {
                    entry.dom.label.style.background = msg.color;
                    entry.dom.label.style.borderColor = msg.color;
                    entry.dom.path.setAttribute('fill', msg.color);
                }
            }
        }
        startOverlayAnimationLoop();
        // If window is unfocused and rAF is throttled, update cursor position right away
        if (entry.dom && entry.dom.el && performance.now() - lastOverlayFrameAt > 120) {
            positionSingleCursorNow(entry);
        }
    }

    function positionSingleCursorNow(entry) {
        const el = entry && entry.dom && entry.dom.el;
        const c = entry && entry.cursor;
        if (!el || !el.isConnected || !c) return;
        if (soloTesting || groupTestActive || c.visible === false) {
            el.classList.add('is-hidden');
            return;
        }
        let targetX = null;
        let targetY = null;
        if (c.space === 'blockly') {
            if (c.targetName !== getActiveTargetName() || getActiveTabName() !== 'code') {
                el.classList.add('is-hidden');
                return;
            }
            const mapped = blocklyToClient(c.wx, c.wy);
            if (!mapped) {
                el.classList.add('is-hidden');
                return;
            }
            targetX = mapped.x;
            targetY = mapped.y;
        } else {
            targetX = (c.nx || 0) * window.innerWidth;
            targetY = (c.ny || 0) * window.innerHeight;
        }
        entry.curX = targetX;
        entry.curY = targetY;
        el.classList.remove('is-hidden');
        el.classList.toggle('ms-cursor-down', Boolean(c.down));
        el.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(1)}px, 0)`;
    }

    function removeRemoteCursor(clientId) {
        const entry = remoteCursors.get(clientId);
        if (!entry) return;
        if (entry.dom && entry.dom.el && entry.dom.el.isConnected) {
            isMutatingOwnUi = true;
            try {
                entry.dom.el.remove();
            } finally {
                isMutatingOwnUi = false;
            }
        }
        remoteCursors.delete(clientId);
    }

    function syncRemoteCursorsSnapshot(list) {
        const now = Date.now();
        const seen = new Set();
        for (const item of list || []) {
            if (!item || !item.clientId || !item.cursor) continue;
            seen.add(item.clientId);
            const existing = remoteCursors.get(item.clientId);
            if (existing && now - (existing.lastFastAt || 0) < 3000) {
                continue;
            }
            upsertRemoteCursor(item);
        }
        for (const cid of Array.from(remoteCursors.keys())) {
            const existing = remoteCursors.get(cid);
            if (!seen.has(cid) && (!existing || now - (existing.lastFastAt || 0) >= 5000)) {
                removeRemoteCursor(cid);
            }
        }
    }

    function dimRemoteBlock(blockId, dimmed) {
        if (!blockId) return;
        const blocksComp = findBlocksComponent();
        const ws = blocksComp && blocksComp.workspace;
        const block = ws ? ws.getBlockById(blockId) : null;
        const svgRoot = block && typeof block.getSvgRoot === 'function' ? block.getSvgRoot() : null;
        if (!svgRoot || !svgRoot.isConnected) return;
        svgRoot.style.transition = 'opacity 140ms ease';
        svgRoot.style.opacity = dimmed ? '0.32' : '';
    }

    function populateGhostInner(inner, el, drag) {
        const svgEl = drag && drag.svgMarkup
            ? buildSafeBlockSvgElement(drag.svgMarkup, drag.vbX, drag.vbY, drag.vbW, drag.vbH)
            : null;
        inner.innerHTML = '';
        if (svgEl) {
            el.style.width = `${Math.round(drag.vbW || drag.width || 148)}px`;
            el.style.height = `${Math.round(drag.vbH || drag.height || 44)}px`;
            inner.classList.add('is-svg');
            inner.style.background = '';
            inner.style.borderColor = '';
            inner.appendChild(svgEl);
            return null;
        }
        inner.classList.remove('is-svg');
        el.style.width = `${Math.round(drag.width || 148)}px`;
        el.style.height = `${Math.round(drag.height || 44)}px`;
        inner.style.background = drag.color || '#4C97FF';
        inner.style.borderColor = drag.secondaryColor || 'rgba(0,0,0,0.22)';
        const lbl = document.createElement('span');
        lbl.className = 'ms-drag-ghost-label';
        lbl.textContent = drag.label || 'block';
        inner.appendChild(lbl);
        return lbl;
    }

    function createRemoteGhostElement(entry) {
        const layer = ensureGhostsLayer();
        if (!layer) return null;
        isMutatingOwnUi = true;
        try {
            const drag = entry.drag;
            const el = document.createElement('div');
            el.className = 'ms-drag-ghost';

            const by = document.createElement('div');
            by.className = 'ms-drag-ghost-by';
            by.textContent = entry.displayName || 'Collaborator';
            by.style.background = entry.color || '#4C97FF';
            el.appendChild(by);

            const inner = document.createElement('div');
            inner.className = 'ms-drag-ghost-inner';
            const lbl = populateGhostInner(inner, el, drag);
            el.appendChild(inner);

            layer.appendChild(el);
            return { el, by, inner, lbl };
        } finally {
            isMutatingOwnUi = false;
        }
    }

    function removeRemoteDragGhost(clientId, shrinkFirst = false) {
        const entry = remoteDragGhosts.get(clientId);
        if (!entry) return;
        if (entry.dimmedBlockId) {
            dimRemoteBlock(entry.dimmedBlockId, false);
        }
        remoteDragGhosts.delete(clientId);
        const el = entry.dom && entry.dom.el;
        if (!el || !el.isConnected) return;
        if (shrinkFirst) {
            el.classList.add('is-shrinking');
            setTimeout(() => {
                if (el.isConnected) el.remove();
            }, 200);
        } else {
            isMutatingOwnUi = true;
            try {
                el.remove();
            } finally {
                isMutatingOwnUi = false;
            }
        }
    }

    function handleRemoteBlockDrag(msg) {
        const cid = msg.clientId;
        const incomingDrag = msg.drag;
        if (!cid || !incomingDrag) return;
        const now = Date.now();
        const isFast = Boolean(msg.fast || (config && config.transport !== 'poll'));

        if (incomingDrag.phase === 'end') {
            if (incomingDrag.blockId || incomingDrag.origBlockId) {
                const dropRec = {
                    dropWx: Number.isFinite(incomingDrag.dropWx) ? incomingDrag.dropWx : incomingDrag.wx,
                    dropWy: Number.isFinite(incomingDrag.dropWy) ? incomingDrag.dropWy : incomingDrag.wy,
                    targetName: incomingDrag.targetName,
                    at: now
                };
                if (incomingDrag.blockId) recentRemoteDrops.set(incomingDrag.blockId, dropRec);
                if (incomingDrag.origBlockId) recentRemoteDrops.set(incomingDrag.origBlockId, dropRec);
            }
            const existing = remoteDragGhosts.get(cid);
            if (incomingDrag.deleted) {
                removeRemoteDragGhost(cid, true);
                return;
            }
            if (existing) {
                existing.drag = Object.assign({}, existing.drag, incomingDrag, {
                    svgMarkup: incomingDrag.svgMarkup || existing.drag.svgMarkup,
                    vbX: incomingDrag.svgMarkup ? incomingDrag.vbX : existing.drag.vbX,
                    vbY: incomingDrag.svgMarkup ? incomingDrag.vbY : existing.drag.vbY,
                    vbW: incomingDrag.svgMarkup ? incomingDrag.vbW : existing.drag.vbW,
                    vbH: incomingDrag.svgMarkup ? incomingDrag.vbH : existing.drag.vbH
                });
                existing.targetWx = Number.isFinite(incomingDrag.dropWx) ? incomingDrag.dropWx : incomingDrag.wx;
                existing.targetWy = Number.isFinite(incomingDrag.dropWy) ? incomingDrag.dropWy : incomingDrag.wy;
                existing.endedAt = now;
                if (isFast) existing.lastFastAt = now;
                if (existing.dimmedBlockId) {
                    dimRemoteBlock(existing.dimmedBlockId, false);
                    existing.dimmedBlockId = null;
                }
            }
            return;
        }

        let entry = remoteDragGhosts.get(cid);
        if (!entry) {
            entry = {
                clientId: cid,
                displayName: msg.displayName || 'Collaborator',
                color: msg.color || '#4C97FF',
                drag: incomingDrag,
                curWx: incomingDrag.wx,
                curWy: incomingDrag.wy,
                targetWx: incomingDrag.wx,
                targetWy: incomingDrag.wy,
                dimmedBlockId: !incomingDrag.isNew && incomingDrag.blockId ? incomingDrag.blockId : null,
                endedAt: null,
                lastFastAt: isFast ? now : 0,
                updatedAt: now,
                dom: null
            };
            entry.dom = createRemoteGhostElement(entry);
            remoteDragGhosts.set(cid, entry);
            if (entry.dimmedBlockId && incomingDrag.targetName === getActiveTargetName() && getActiveTabName() === 'code') {
                dimRemoteBlock(entry.dimmedBlockId, true);
            }
        } else {
            const hadNewSvg = Boolean(incomingDrag.svgMarkup && incomingDrag.svgMarkup !== entry.drag.svgMarkup);
            const mergedDrag = Object.assign({}, entry.drag, incomingDrag, {
                svgMarkup: incomingDrag.svgMarkup || entry.drag.svgMarkup || '',
                vbX: incomingDrag.svgMarkup ? incomingDrag.vbX : entry.drag.vbX,
                vbY: incomingDrag.svgMarkup ? incomingDrag.vbY : entry.drag.vbY,
                vbW: incomingDrag.svgMarkup ? incomingDrag.vbW : entry.drag.vbW,
                vbH: incomingDrag.svgMarkup ? incomingDrag.vbH : entry.drag.vbH
            });
            entry.drag = mergedDrag;
            entry.targetWx = incomingDrag.wx;
            entry.targetWy = incomingDrag.wy;
            entry.endedAt = null;
            if (isFast) entry.lastFastAt = now;
            entry.updatedAt = now;
            if (entry.dom) {
                if (hadNewSvg) {
                    isMutatingOwnUi = true;
                    try {
                        entry.dom.lbl = populateGhostInner(entry.dom.inner, entry.dom.el, mergedDrag);
                    } finally {
                        isMutatingOwnUi = false;
                    }
                } else if (!mergedDrag.svgMarkup) {
                    entry.dom.el.style.width = `${Math.round(mergedDrag.width || 148)}px`;
                    entry.dom.el.style.height = `${Math.round(mergedDrag.height || 44)}px`;
                    entry.dom.inner.style.background = mergedDrag.color || '#4C97FF';
                    entry.dom.inner.style.borderColor = mergedDrag.secondaryColor || 'rgba(0,0,0,0.22)';
                    if (entry.dom.lbl && mergedDrag.label) entry.dom.lbl.textContent = mergedDrag.label;
                }
            }
        }
        startOverlayAnimationLoop();
    }

    function syncRemoteDragsSnapshot(list) {
        const now = Date.now();
        const activeIds = new Set();
        for (const item of list || []) {
            if (!item || !item.clientId || !item.drag) continue;
            const existing = remoteDragGhosts.get(item.clientId);
            if (existing && now - (existing.lastFastAt || 0) < 3000) {
                activeIds.add(item.clientId);
                continue;
            }
            if (item.drag.phase === 'end') {
                const seen = recentRemoteDrops.get(item.drag.blockId);
                if (!seen) {
                    handleRemoteBlockDrag(item);
                }
                continue;
            }
            activeIds.add(item.clientId);
            handleRemoteBlockDrag(item);
        }
        for (const cid of Array.from(remoteDragGhosts.keys())) {
            const g = remoteDragGhosts.get(cid);
            if (!activeIds.has(cid) && g && !g.endedAt && now - (g.lastFastAt || 0) >= 5000) {
                removeRemoteDragGhost(cid, true);
            }
        }
    }

    function consumeRemoteGhostForBlock(blockId) {
        if (!blockId) return;
        for (const [cid, entry] of remoteDragGhosts.entries()) {
            const d = entry.drag;
            if (d && (d.blockId === blockId || d.origBlockId === blockId)) {
                removeRemoteDragGhost(cid, false);
            }
        }
    }

    function takeRecentRemoteDrop(blockId) {
        const now = Date.now();
        for (const [k, v] of recentRemoteDrops.entries()) {
            if (now - v.at > 4000) recentRemoteDrops.delete(k);
        }
        const rec = recentRemoteDrops.get(blockId);
        if (rec) {
            recentRemoteDrops.delete(blockId);
            return rec;
        }
        return null;
    }

    function getActiveDraggedBlock(blocksComp) {
        if (!blocksComp || !blocksComp.workspace) return null;
        const ws = blocksComp.workspace;
        const SB = blocksComp.ScratchBlocks;
        const isRealDrag = Boolean((ws.isDragging && ws.isDragging()) || document.querySelector('.blocklyBlockDragSurface g[data-id], g.blocklyDragging[data-id]'));
        if (!isRealDrag) return null;

        const dragEl = document.querySelector('.blocklyBlockDragSurface g[data-id], g.blocklyDragging[data-id]');
        if (dragEl) {
            const id = dragEl.getAttribute('data-id');
            if (id) {
                const b = ws.getBlockById(id);
                if (b && !(typeof b.isShadow === 'function' && b.isShadow())) return b;
            }
        }
        const gestureBlock = ws.currentGesture_ && ws.currentGesture_.targetBlock_;
        if (gestureBlock && !(typeof gestureBlock.isShadow === 'function' && gestureBlock.isShadow())) {
            return gestureBlock;
        }
        if (SB && SB.selected && ws.isDragging && ws.isDragging() && !(typeof SB.selected.isShadow === 'function' && SB.selected.isShadow())) {
            return SB.selected;
        }
        return null;
    }

    function getDraggedBlockWorkspaceXY(block) {
        if (!block) return null;
        try {
            const svgRoot = typeof block.getSvgRoot === 'function' ? block.getSvgRoot() : null;
            if (svgRoot && svgRoot.isConnected) {
                const r = svgRoot.getBoundingClientRect();
                const mapped = clientToBlockly(r.left, r.top, false);
                if (mapped) return { wx: mapped.wx, wy: mapped.wy };
            }
            if (typeof block.getRelativeToSurfaceXY === 'function') {
                const p = block.getRelativeToSurfaceXY();
                if (p) return { wx: p.x, wy: p.y };
            }
        } catch {
            // fallback
        }
        return null;
    }

    function finalizeLocalDrop(snapshot) {
        if (!snapshot) return;
        const blocksComp = findBlocksComponent();
        const ws = blocksComp && blocksComp.workspace;
        if (!ws) return;

        let finalBlock = snapshot.blockId ? ws.getBlockById(snapshot.blockId) : null;
        if (!finalBlock && snapshot.isNew) {
            for (let i = pendingBlockEvents.length - 1; i >= 0; i--) {
                const ev = pendingBlockEvents[i]?.event;
                if (ev && ev.type === 'create' && ev.blockId) {
                    const candidate = ws.getBlockById(ev.blockId);
                    if (candidate) {
                        finalBlock = candidate;
                        break;
                    }
                }
            }
        }

        if (!finalBlock || finalBlock.isInFlyout) {
            postToParent({
                type: 'bridge:block-drag',
                drag: {
                    phase: 'end',
                    blockId: snapshot.blockId,
                    origBlockId: snapshot.origBlockId,
                    targetName: snapshot.targetName,
                    wx: snapshot.lastWx,
                    wy: snapshot.lastWy,
                    dropWx: snapshot.lastWx,
                    dropWy: snapshot.lastWy,
                    finalWx: snapshot.lastWx,
                    finalWy: snapshot.lastWy,
                    width: snapshot.width,
                    height: snapshot.height,
                    color: snapshot.color,
                    secondaryColor: snapshot.secondaryColor,
                    label: snapshot.label,
                    isNew: snapshot.isNew,
                    snapped: false,
                    deleted: true
                }
            });
            return;
        }

        const finalPos = typeof finalBlock.getRelativeToSurfaceXY === 'function'
            ? finalBlock.getRelativeToSurfaceXY()
            : { x: snapshot.lastWx, y: snapshot.lastWy };

        const dx = clampOffset(snapshot.lastWx - finalPos.x);
        const dy = clampOffset(snapshot.lastWy - finalPos.y);
        const hasParent = Boolean(typeof finalBlock.getParent === 'function' && finalBlock.getParent());
        const snapped = hasParent || Math.hypot(dx, dy) > 4;

        animateBlockTransform(finalBlock, {
            fromDx: snapped ? dx : 0,
            fromDy: snapped ? dy : 0,
            durationMs: snapped ? 250 : 210,
            glow: hasParent,
            scaleKeyframes: snapped
                ? [{ t: 0, s: 1.07 }, { t: 0.48, s: 0.91 }, { t: 1, s: 1.0 }]
                : [{ t: 0, s: 1.08 }, { t: 0.45, s: 0.90 }, { t: 1, s: 1.0 }]
        });

        postToParent({
            type: 'bridge:block-drag',
            drag: {
                phase: 'end',
                blockId: finalBlock.id,
                origBlockId: snapshot.origBlockId,
                targetName: snapshot.targetName,
                wx: finalPos.x,
                wy: finalPos.y,
                dropWx: snapshot.lastWx,
                dropWy: snapshot.lastWy,
                finalWx: finalPos.x,
                finalWy: finalPos.y,
                width: snapshot.width,
                height: snapshot.height,
                color: snapshot.color,
                secondaryColor: snapshot.secondaryColor,
                label: snapshot.label,
                isNew: snapshot.isNew,
                snapped,
                deleted: false
            }
        });
    }

    function sendCursorSample(clientX, clientY, down, visible = true, force = false) {
        if (!config || IS_PREVIEW_PLAYER) return;
        const now = Date.now();
        const minGap = 16;
        const targetName = getActiveTargetName();
        const tab = getActiveTabName();
        const mapped = tab === 'code' ? clientToBlockly(clientX, clientY, true) : null;
        const payload = mapped
            ? {
                space: 'blockly',
                wx: Math.round(mapped.wx * 10) / 10,
                wy: Math.round(mapped.wy * 10) / 10,
                nx: Math.round((clientX / Math.max(1, window.innerWidth)) * 1000) / 1000,
                ny: Math.round((clientY / Math.max(1, window.innerHeight)) * 1000) / 1000,
                targetName,
                tab,
                down: Boolean(down),
                visible: Boolean(visible)
            }
            : {
                space: 'viewport',
                wx: 0,
                wy: 0,
                nx: Math.round((clientX / Math.max(1, window.innerWidth)) * 1000) / 1000,
                ny: Math.round((clientY / Math.max(1, window.innerHeight)) * 1000) / 1000,
                targetName,
                tab,
                down: Boolean(down),
                visible: Boolean(visible)
            };

        const sig = `${payload.space}:${payload.wx}:${payload.wy}:${payload.nx}:${payload.ny}:${payload.targetName}:${payload.tab}:${payload.down}:${payload.visible}`;
        if (!force && (now - lastCursorSentAt < minGap || sig === lastCursorSentSig)) {
            return;
        }
        lastCursorSentAt = now;
        lastCursorSentSig = sig;
        postToParent({ type: 'bridge:cursor-move', cursor: payload });
    }

    function installLocalPointerAndDragTracking() {
        if (pointerTrackingInstalled || IS_PREVIEW_PLAYER) return;
        pointerTrackingInstalled = true;

        let pointerDown = false;
        let downX = 0;
        let downY = 0;
        let movedEnough = false;
        let startedOnInteractiveField = false;
        let dragBlockMetaCache = null;

        function maybeTrackBlockDrag(forceMove = false) {
            if (!canEdit() || soloTesting || groupTestActive || getActiveTabName() !== 'code') return;
            if (startedOnInteractiveField) return;
            const blocksComp = findBlocksComponent();
            const ws = blocksComp && blocksComp.workspace;
            const SB = blocksComp && blocksComp.ScratchBlocks;
            if (!ws || !SB) return;
            const isDragging = Boolean((ws.isDragging && ws.isDragging()) || document.querySelector('.blocklyBlockDragSurface g[data-id], g.blocklyDragging[data-id]'));
            if (!isDragging) return;

            const block = getActiveDraggedBlock(blocksComp);
            if (!block) return;

            const pos = getDraggedBlockWorkspaceXY(block);
            if (!pos) return;

            const isNewFromFlyout = Boolean(block.isInFlyout);
            const targetName = getActiveTargetName();

            if (!localDrag) {
                cancelBlockAnimation(block.id);
                dragBlockMetaCache = extractBlockMeta(block);
                const snap = captureBlockSvgSnapshot(block);
                localDrag = {
                    blockId: block.id,
                    origBlockId: block.id,
                    targetName,
                    lastWx: pos.wx,
                    lastWy: pos.wy,
                    isNew: isNewFromFlyout,
                    ...dragBlockMetaCache
                };
                lastDragMoveSentAt = Date.now();
                postToParent({
                    type: 'bridge:block-drag',
                    drag: Object.assign({
                        phase: 'start',
                        blockId: localDrag.blockId,
                        origBlockId: localDrag.origBlockId,
                        targetName: localDrag.targetName,
                        wx: Math.round(pos.wx * 10) / 10,
                        wy: Math.round(pos.wy * 10) / 10,
                        width: localDrag.width,
                        height: localDrag.height,
                        color: localDrag.color,
                        secondaryColor: localDrag.secondaryColor,
                        label: localDrag.label,
                        isNew: localDrag.isNew
                    }, snap || {})
                });
                return;
            }

            let transitionSnap = null;
            if (block.id !== localDrag.blockId && !block.isInFlyout) {
                localDrag.blockId = block.id;
                localDrag.isNew = true;
                dragBlockMetaCache = extractBlockMeta(block);
                transitionSnap = captureBlockSvgSnapshot(block);
                localDrag.width = dragBlockMetaCache.width;
                localDrag.height = dragBlockMetaCache.height;
                localDrag.color = dragBlockMetaCache.color;
                localDrag.secondaryColor = dragBlockMetaCache.secondaryColor;
                localDrag.label = dragBlockMetaCache.label;
            }

            localDrag.lastWx = pos.wx;
            localDrag.lastWy = pos.wy;

            const now = Date.now();
            const minDragGap = 20;
            if (forceMove || transitionSnap || now - lastDragMoveSentAt >= minDragGap) {
                lastDragMoveSentAt = now;
                postToParent({
                    type: 'bridge:block-drag',
                    drag: Object.assign({
                        phase: 'move',
                        blockId: localDrag.blockId,
                        origBlockId: localDrag.origBlockId,
                        targetName: localDrag.targetName,
                        wx: Math.round(pos.wx * 10) / 10,
                        wy: Math.round(pos.wy * 10) / 10,
                        width: localDrag.width,
                        height: localDrag.height,
                        color: localDrag.color,
                        secondaryColor: localDrag.secondaryColor,
                        label: localDrag.label,
                        isNew: localDrag.isNew
                    }, transitionSnap || {})
                });
            }
        }

        document.addEventListener('pointerdown', ev => {
            if (ev.button !== 0 && ev.pointerType === 'mouse') return;
            pointerDown = true;
            downX = ev.clientX;
            downY = ev.clientY;
            movedEnough = false;
            const tgt = ev.target;
            startedOnInteractiveField = Boolean(
                tgt &&
                tgt.closest &&
                tgt.closest('.blocklyDropDownDiv, .blocklyWidgetDiv, .blocklyEditableText, .blocklyFieldDropdown, .goog-menu, [data-argument-type="dropdown"], input, select, textarea')
            );
            sendCursorSample(ev.clientX, ev.clientY, true, true, true);
        }, true);

        document.addEventListener('pointermove', ev => {
            sendCursorSample(ev.clientX, ev.clientY, pointerDown, true, false);
            if (pointerDown && !movedEnough) {
                if (Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 5) {
                    movedEnough = true;
                }
            }
            if ((pointerDown && movedEnough && !startedOnInteractiveField) || localDrag) {
                maybeTrackBlockDrag(false);
            }
        }, true);

        function handlePointerUp(ev) {
            const wasDown = pointerDown;
            pointerDown = false;
            startedOnInteractiveField = false;
            movedEnough = false;
            if (ev && typeof ev.clientX === 'number') {
                sendCursorSample(ev.clientX, ev.clientY, false, true, wasDown);
            }
            if (localDrag) {
                maybeTrackBlockDrag(true);
                const snapshot = { ...localDrag };
                localDrag = null;
                dragBlockMetaCache = null;
                if (pendingLocalDropTimer) clearTimeout(pendingLocalDropTimer);
                requestAnimationFrame(() => {
                    pendingLocalDropTimer = setTimeout(() => {
                        pendingLocalDropTimer = null;
                        finalizeLocalDrop(snapshot);
                    }, 18);
                });
            }
        }

        document.addEventListener('pointerup', handlePointerUp, true);
        document.addEventListener('pointercancel', handlePointerUp, true);
        document.addEventListener('mouseleave', () => {
            sendCursorSample(0, 0, false, false, true);
        });
    }

    function startOverlayAnimationLoop() {
        if (overlayRafId || IS_PREVIEW_PLAYER) return;
        lastOverlayFrameAt = performance.now();

        function tick(now) {
            overlayRafId = requestAnimationFrame(tick);
            const dt = Math.min(0.05, Math.max(0.001, (now - lastOverlayFrameAt) / 1000));
            lastOverlayFrameAt = now;

            const hideOverlays = Boolean(soloTesting || groupTestActive);
            const activeTarget = getActiveTargetName();
            const activeTab = getActiveTabName();
            const ghostAlpha = 1 - Math.exp(-28 * dt);
            const nowMs = Date.now();

            for (const [cid, entry] of remoteCursors.entries()) {
                if (nowMs - entry.updatedAt > 12000) {
                    removeRemoteCursor(cid);
                    continue;
                }
                const el = entry.dom && entry.dom.el;
                if (!el || !el.isConnected) continue;

                const c = entry.cursor;
                if (hideOverlays || !c || c.visible === false) {
                    el.classList.add('is-hidden');
                    continue;
                }

                let targetX = null;
                let targetY = null;
                let outOfView = false;

                if (c.space === 'blockly') {
                    if (c.targetName !== activeTarget || activeTab !== 'code') {
                        outOfView = true;
                    } else {
                        const mapped = blocklyToClient(c.wx, c.wy);
                        if (!mapped) {
                            outOfView = true;
                        } else {
                            targetX = mapped.x;
                            targetY = mapped.y;
                            if (mapped.rect && (targetX < mapped.rect.left - 8 || targetX > mapped.rect.right + 8 || targetY < mapped.rect.top - 8 || targetY > mapped.rect.bottom + 8)) {
                                outOfView = true;
                            }
                        }
                    }
                } else {
                    targetX = (c.nx || 0) * window.innerWidth;
                    targetY = (c.ny || 0) * window.innerHeight;
                }

                if (outOfView || targetX === null || targetY === null) {
                    el.classList.add('is-hidden');
                    continue;
                }

                el.classList.remove('is-hidden');
                el.classList.toggle('ms-cursor-down', Boolean(c.down));

                if (entry.curX === null || entry.curY === null) {
                    entry.curX = targetX;
                    entry.curY = targetY;
                } else {
                    const cursorSpeed = entry.fast ? 34 : 14;
                    const alpha = 1 - Math.exp(-cursorSpeed * dt);
                    entry.curX += (targetX - entry.curX) * alpha;
                    entry.curY += (targetY - entry.curY) * alpha;
                }
                el.style.transform = `translate3d(${entry.curX.toFixed(1)}px, ${entry.curY.toFixed(1)}px, 0)`;
            }

            for (const [cid, entry] of remoteDragGhosts.entries()) {
                if (nowMs - entry.updatedAt > 10000 || (entry.endedAt && nowMs - entry.endedAt > 480)) {
                    removeRemoteDragGhost(cid, true);
                    continue;
                }
                const el = entry.dom && entry.dom.el;
                if (!el || !el.isConnected) continue;
                const d = entry.drag;
                if (hideOverlays || !d || d.targetName !== activeTarget || activeTab !== 'code') {
                    el.style.opacity = '0';
                    continue;
                }

                entry.curWx += (entry.targetWx - entry.curWx) * ghostAlpha;
                entry.curWy += (entry.targetWy - entry.curWy) * ghostAlpha;
                const mapped = blocklyToClient(entry.curWx, entry.curWy);
                if (!mapped) {
                    el.style.opacity = '0';
                    continue;
                }
                el.style.opacity = '1';
                el.style.transform = `translate3d(${mapped.x.toFixed(1)}px, ${mapped.y.toFixed(1)}px, 0) scale(${mapped.scale.toFixed(3)})`;
            }
        }

        overlayRafId = requestAnimationFrame(tick);
    }

    function initializeBridge(foundStore) {
        store = foundStore;
        vm = store.getState().scratchGui.vm;
        suppressBeforeUnload();
        hideXcratchLogoAndStartScreen();
        try {
            const savedThemeRaw = localStorage.getItem('multiscratch_theme_v1');
            const initialTheme = savedThemeRaw ? JSON.parse(savedThemeRaw) : 'dark';
            applyEditorTheme(initialTheme);
        } catch {
            applyEditorTheme('dark');
        }

        if (IS_MAKER_STUDIO) {
            allowNonScratch = true;
            document.documentElement.classList.add('ms-maker-mode');
            if (document.body) document.body.classList.add('ms-maker-mode');
            if (window.MultiScratchMakerEngine) {
                window.MultiScratchMakerEngine.attach({ vm, store, postToParent });
            }
            setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
            setInterval(() => {
                suppressBeforeUnload();
                hideXcratchLogoAndStartScreen();
            }, 900);
            return;
        }

        if (IS_PREVIEW_PLAYER) {
            if (document.body) {
                document.body.classList.add('ms-preview-player');
            }
            enforcePreviewPlayerMode();
            store.subscribe(() => {
                hideXcratchLogoAndStartScreen();
                enforcePreviewPlayerMode();
            });
            setInterval(() => {
                suppressBeforeUnload();
                hideXcratchLogoAndStartScreen();
            }, 900);
            postToParent({ type: 'bridge:preview-ready', hasVm: true });
            return;
        }

        syncExtensionManagerLibrary();
        syncExtensionLibraryUI();

        if (!domObserver && document.body) {
            domObserver = new MutationObserver(mutations => {
                if (isMutatingOwnUi) return;
                const onlyOwn = mutations.every(m =>
                    m.target && m.target.closest && m.target.closest('#ms-non-scratch-section, #ms-cursors-layer, #ms-drag-ghosts-layer')
                );
                if (onlyOwn) return;
                hideXcratchLogoAndStartScreen();
                syncExtensionLibraryUI();
            });
            domObserver.observe(document.body, { childList: true, subtree: true });
        }

        store.subscribe(() => {
            hideXcratchLogoAndStartScreen();
            enforceReduxMode();
            attachBlocklyListenerIfNeeded();
            syncExtensionLibraryUI();
            emitPresenceIfChanged();
        });

        vm.on('PROJECT_CHANGED', () => {
            scheduleLocalSync();
        });

        vm.on('targetsUpdate', () => {
            attachBlocklyListenerIfNeeded();
            emitPresenceIfChanged();
            const running = Boolean(store.getState()?.scratchGui?.vmStatus?.running);
            if (!running) {
                scheduleLocalSync();
            }
        });

        // Re-check Blockly workspace attachment periodically in case user switches back from Costumes/Sounds
        setInterval(() => {
            suppressBeforeUnload();
            hideXcratchLogoAndStartScreen();
            syncExtensionLibraryUI();
            attachBlocklyListenerIfNeeded();
        }, 800);

        installLocalPointerAndDragTracking();
        startOverlayAnimationLoop();

        postToParent({ type: 'bridge:ready', hasVm: true });
    }

    const startTime = Date.now();
    const discoverTimer = setInterval(() => {
        const foundStore = findStoreFromFibers();
        if (foundStore) {
            clearInterval(discoverTimer);
            initializeBridge(foundStore);
            return;
        }
        if (Date.now() - startTime > 35000) {
            clearInterval(discoverTimer);
            postToParent({
                type: 'bridge:error',
                message: 'Timed out waiting for Xcratch editor to initialize.'
            });
        }
    }, 150);
})();
