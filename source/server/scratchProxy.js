import JSZip from 'jszip';

const SCRATCH_API_BASE = 'https://api.scratch.mit.edu';
const SCRATCH_PROJECTS_BASE = 'https://projects.scratch.mit.edu';
const SCRATCH_ASSETS_BASE = 'https://assets.scratch.mit.edu/internalapi/asset';
const TURBOWARP_TRAMPOLINE_BASE = 'https://trampoline.turbowarp.org/api/projects';
const SAFE_ASSET_RE = /^[a-f0-9]{32}\.[a-z0-9]{1,8}$/i;

function extractScratchId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^\d{4,12}$/.test(str)) return str;
    const match = str.match(/scratch\.mit\.edu\/projects\/(\d{4,12})/i);
    if (match) return match[1];
    return null;
}

function normalizeScratchProjectSummary(item) {
    if (!item || typeof item !== 'object') return null;
    const id = item.id ? String(item.id) : null;
    if (!id) return null;
    const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
    if (!rawTitle && !item.author) return null;
    const authorName = (item.author && item.author.username)
        ? String(item.author.username)
        : (typeof item.author === 'string' ? item.author : 'Scratch User');
    const authorAvatarMap = item.author && item.author.profile && item.author.profile.images;
    const authorImage = (authorAvatarMap && (authorAvatarMap['90x90'] || authorAvatarMap['60x60'] || authorAvatarMap['50x50'])) || null;
    const thumb = item.image
        || (item.images && (item.images['282x218'] || item.images['200x200'] || item.images['144x108']))
        || `https://uploads.scratch.mit.edu/get_image/project/${id}_282x218.png`;
    const stats = item.stats || {};
    return {
        id,
        title: rawTitle || `Scratch Project #${id}`,
        description: String(item.description || ''),
        instructions: String(item.instructions || ''),
        author: authorName,
        authorImage,
        thumbnail: thumb,
        views: Number(stats.views || 0),
        loves: Number(stats.loves || 0),
        favorites: Number(stats.favorites || 0),
        remixes: Number(stats.remixes || 0),
        createdAt: item.history && item.history.created ? item.history.created : null,
        modifiedAt: item.history && item.history.modified ? item.history.modified : null,
        projectToken: item.project_token ? String(item.project_token) : null
    };
}

function collectScratchAssetsFromJson(json) {
    const assets = new Set();

    function addAsset(name) {
        if (!name || typeof name !== 'string') return;
        const clean = name.trim();
        if (SAFE_ASSET_RE.test(clean)) {
            assets.add(clean);
        }
    }

    // SB3 format
    if (Array.isArray(json.targets)) {
        for (const t of json.targets) {
            if (!t || typeof t !== 'object') continue;
            for (const c of (t.costumes || [])) {
                const md5ext = c.md5ext || (c.assetId && c.dataFormat ? `${c.assetId}.${c.dataFormat}` : null);
                addAsset(md5ext);
            }
            for (const s of (t.sounds || [])) {
                const md5ext = s.md5ext || (s.assetId && s.dataFormat ? `${s.assetId}.${s.dataFormat}` : null);
                addAsset(md5ext);
            }
        }
    }

    // SB2 format (Stage root + nested children)
    function walkSb2(obj) {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj.costumes)) {
            for (const c of obj.costumes) {
                addAsset(c.baseLayerMD5 || c.md5ext);
                addAsset(c.textLayerMD5);
            }
        }
        if (Array.isArray(obj.sounds)) {
            for (const s of obj.sounds) {
                addAsset(s.md5 || s.md5ext);
            }
        }
        if (Array.isArray(obj.children)) {
            for (const child of obj.children) {
                walkSb2(child);
            }
        }
    }
    if (json.objName || Array.isArray(json.children)) {
        walkSb2(json);
    }

    return Array.from(assets);
}

export function createScratchProxy() {
    const listCache = new Map();
    const metaCache = new Map();

    async function fetchJson(url, timeoutMs = 12000) {
        const res = await fetch(url, {
            headers: {
                'User-Agent': 'MultiScratch/2.0',
                'Accept': 'application/json'
            },
            signal: AbortSignal.timeout(timeoutMs)
        });
        if (!res.ok) {
            const err = new Error(`Scratch API returned HTTP ${res.status}`);
            err.status = res.status;
            throw err;
        }
        return res.json();
    }

    async function getProjectMeta(scratchIdOrUrl, forceRefresh = false) {
        const id = extractScratchId(scratchIdOrUrl);
        if (!id) {
            const err = new Error('Invalid Scratch project ID or URL.');
            err.status = 400;
            throw err;
        }

        const cached = metaCache.get(id);
        if (!forceRefresh && cached && (Date.now() - cached.at) < 5 * 60 * 1000) {
            return cached.data;
        }

        let raw;
        try {
            raw = await fetchJson(`${SCRATCH_API_BASE}/projects/${id}`);
        } catch (err) {
            // Fallback to TurboWarp trampoline if Scratch meta fails
            try {
                raw = await fetchJson(`${TURBOWARP_TRAMPOLINE_BASE}/${id}`);
            } catch {
                throw err;
            }
        }

        const normalized = normalizeScratchProjectSummary(raw);
        if (!normalized) {
            const err = new Error('This Scratch template no longer exists or was unshared on Scratch.');
            err.status = 404;
            throw err;
        }
        metaCache.set(id, { at: Date.now(), data: normalized });
        return normalized;
    }

    async function listProjects({
        mode = 'popular',
        category = '*',
        query = '',
        offset = 0,
        limit = 20
    } = {}) {
        const cleanLimit = Math.min(40, Math.max(1, parseInt(limit, 10) || 20));
        const cleanOffset = Math.max(0, parseInt(offset, 10) || 0);
        const cleanMode = ['trending', 'popular', 'recent'].includes(mode) ? mode : 'popular';
        const cleanCategory = String(category || '*').trim() || '*';
        const cleanQuery = String(query || '').trim();

        // Direct ID or scratch.mit.edu URL lookup
        const directId = extractScratchId(cleanQuery);
        if (directId) {
            try {
                const item = await getProjectMeta(directId);
                return {
                    items: [item],
                    offset: 0,
                    limit: 1,
                    hasMore: false,
                    directLookup: true
                };
            } catch {
                return {
                    items: [],
                    offset: 0,
                    limit: 1,
                    hasMore: false,
                    directLookup: true
                };
            }
        }

        const cacheKey = `${cleanMode}|${cleanCategory}|${cleanQuery}|${cleanOffset}|${cleanLimit}`;
        const cached = listCache.get(cacheKey);
        if (cached && (Date.now() - cached.at) < 2 * 60 * 1000) {
            return cached.data;
        }

        let url;
        if (cleanQuery) {
            const searchMode = cleanMode === 'popular' ? 'popular' : 'trending';
            url = `${SCRATCH_API_BASE}/search/projects?limit=${cleanLimit}&offset=${cleanOffset}&language=en&mode=${searchMode}&q=${encodeURIComponent(cleanQuery)}`;
        } else {
            url = `${SCRATCH_API_BASE}/explore/projects?limit=${cleanLimit}&offset=${cleanOffset}&language=en&mode=${cleanMode}&q=${encodeURIComponent(cleanCategory)}`;
        }

        const rawList = await fetchJson(url);
        const items = Array.isArray(rawList)
            ? rawList.map(normalizeScratchProjectSummary).filter(Boolean)
            : [];

        const result = {
            items,
            offset: cleanOffset,
            limit: cleanLimit,
            hasMore: items.length >= cleanLimit,
            directLookup: false
        };
        listCache.set(cacheKey, { at: Date.now(), data: result });
        return result;
    }

    async function fetchProjectData(scratchIdOrUrl) {
        let meta = await getProjectMeta(scratchIdOrUrl, false);
        const attemptFetch = async m => {
            const tokenPart = m.projectToken ? `?token=${encodeURIComponent(m.projectToken)}` : '';
            const projectUrl = `${SCRATCH_PROJECTS_BASE}/${m.id}${tokenPart}`;
            return fetch(projectUrl, {
                headers: {
                    'User-Agent': 'MultiScratch/2.0'
                },
                signal: AbortSignal.timeout(20000)
            });
        };

        let res = await attemptFetch(meta);
        if ((res.status === 403 || res.status === 404) && meta && meta.id) {
            // Refresh stale projectToken via Scratch API / TurboWarp trampoline
            try {
                meta = await getProjectMeta(meta.id, true);
                res = await attemptFetch(meta);
            } catch {
                // Keep original response status handling below
            }
        }
        if (!res.ok) {
            const isMissing = res.status === 404 || res.status === 403;
            const err = new Error(
                isMissing
                    ? 'This Scratch template no longer exists or was unshared on Scratch. Pick another template or use a built-in MultiScratch Template!'
                    : `Failed to fetch Scratch project data (HTTP ${res.status})`
            );
            err.status = res.status === 404 ? 404 : 502;
            throw err;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        const contentType = res.headers.get('content-type') || 'application/octet-stream';
        return { buffer: buf, contentType, meta };
    }

    async function buildSb3FromScratch(scratchIdOrUrl) {
        const { buffer, meta } = await fetchProjectData(scratchIdOrUrl);
        // If Scratch returned a ZIP archive directly (rare SB2/SB3 zip)
        if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
            return { buffer, meta };
        }

        let json;
        try {
            json = JSON.parse(buffer.toString('utf8'));
        } catch {
            const err = new Error('Scratch project data could not be parsed.');
            err.status = 502;
            throw err;
        }

        // Note: if it is SB2 JSON, we still pack project.json + assets cleanly;
        // for full SB2->SB3 conversion, the client's Xcratch VM test player exports native SB3.
        const zip = new JSZip();
        zip.file('project.json', JSON.stringify(json));

        const assetNames = collectScratchAssetsFromJson(json).slice(0, 120);
        let cursor = 0;
        const workerCount = Math.min(8, Math.max(1, assetNames.length));
        const workers = Array.from({ length: workerCount }, async () => {
            while (cursor < assetNames.length) {
                const idx = cursor++;
                const md5ext = assetNames[idx];
                try {
                    const ar = await fetch(`${SCRATCH_ASSETS_BASE}/${encodeURIComponent(md5ext)}/get/`, {
                        signal: AbortSignal.timeout(10000)
                    });
                    if (ar.ok) {
                        const ab = Buffer.from(await ar.arrayBuffer());
                        zip.file(md5ext, ab);
                    }
                } catch {
                    // skip failed individual asset so remix still succeeds
                }
            }
        });
        await Promise.all(workers);

        const packed = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        return { buffer: packed, meta };
    }

    return {
        extractScratchId,
        listProjects,
        getProjectMeta,
        fetchProjectData,
        buildSb3FromScratch
    };
}
