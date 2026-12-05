import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const XCRATCH_PRELOAD_URL = 'https://raw.githubusercontent.com/xcratch/xcratch.github.io/main/scripts/preload-rules.json';
const TURBOWARP_METADATA_URL = 'https://extensions.turbowarp.org/generated-metadata/extensions-v0.json';
const PENGUINMOD_EXTENSIONS_URL = 'https://raw.githubusercontent.com/PenguinMod/PenguinMod-ExtensionsGallery/main/src/lib/extensions.js';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const XCRATCH_FALLBACK_URLS = [
    'https://microbit-more.github.io/dist/microbitMore.mjs',
    'https://yokobond.github.io/xcx-http-request/dist/httpRequest.mjs',
    'https://yokobond.github.io/xcx-key-events/dist/keyEvents.mjs',
    'https://yokobond.github.io/xcx-gamepad/dist/webGamepad.mjs',
    'https://yokobond.github.io/xcx-gai/dist/gai.mjs',
    'https://yokobond.github.io/xcx-costumex/dist/costumex.mjs',
    'https://yokobond.github.io/xcx-qr/dist/xcxQR.mjs',
    'https://yokobond.github.io/xcx-browser-channel/dist/xcxBrowserChannel.mjs',
    'https://yokobond.github.io/xcx-web-channel/dist/xcxWebChannel.mjs',
    'https://yokobond.github.io/xcx-mesh/dist/xcxMesh.mjs',
    'https://yokobond.github.io/xcx-arduino/dist/xcxArduino.mjs',
    'https://yokobond.github.io/xcx-audio-analyser/dist/xcxAudioAnalyser.mjs',
    'https://yokobond.github.io/xcx-vpen/dist/xcxVPen.mjs',
    'https://tfabworks.github.io/xcx-g2s/dist/g2s-m.mjs',
    'https://tfabworks.github.io/xcx-cameraselector/dist/cameraselector.mjs',
    'https://yokobond.github.io/xcx-mp-image-embed/dist/mpImageEmbed.mjs',
    'https://yokobond.github.io/xcx-tf-knn/dist/tfknn-entry.mjs',
    'https://yokobond.github.io/xcx-mp-hand/dist/xcxMPHand.mjs'
];

function prettifyXcratchName(url) {
    const file = path.basename(String(url), '.mjs').replace(/-entry$/i, '');
    const cleaned = file.replace(/^xcx/i, '');
    const spaced = cleaned
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[-_]+/g, ' ')
        .trim();
    if (!spaced) return file;
    return spaced.replace(/\b\w/g, c => c.toUpperCase());
}

function deriveXcratchAuthor(url) {
    try {
        const host = new URL(url).hostname;
        const sub = host.split('.')[0];
        if (sub === 'yokobond') return 'Yengawa Lab (yokobond)';
        return sub;
    } catch {
        return 'Xcratch Community';
    }
}

async function fetchText(url, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            headers: { 'User-Agent': 'MultiScratch-Catalog/1.0' }
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} from ${url}`);
        }
        return await res.text();
    } finally {
        clearTimeout(timer);
    }
}

async function fetchXcratchExtensions() {
    let urls = XCRATCH_FALLBACK_URLS;
    try {
        const raw = await fetchText(XCRATCH_PRELOAD_URL);
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.approved) && parsed.approved.length > 0) {
            urls = parsed.approved;
        }
    } catch {
        // Use fallback list if GitHub raw is temporarily unreachable
    }

    return urls.map(url => {
        const base = path.basename(String(url), '.mjs').replace(/-entry$/i, '');
        return {
            id: `xcratch_${base}`,
            name: prettifyXcratchName(url),
            description: 'Official Xcratch community extension (.mjs module).',
            author: deriveXcratchAuthor(url),
            source: 'xcratch',
            url,
            image: null
        };
    });
}

async function fetchTurboWarpExtensions() {
    const raw = await fetchText(TURBOWARP_METADATA_URL);
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.extensions) ? parsed.extensions : [];
    return list
        .filter(item => item && item.slug && item.name)
        .map(item => {
            const byList = Array.isArray(item.by) ? item.by.map(b => b && b.name).filter(Boolean) : [];
            return {
                id: item.id || item.slug,
                slug: item.slug,
                name: item.name,
                description: item.description || '',
                author: byList.join(', ') || 'TurboWarp Community',
                source: 'turbowarp',
                url: `https://extensions.turbowarp.org/${item.slug}.js`,
                image: item.image ? `https://extensions.turbowarp.org/${item.image}` : null
            };
        });
}

function unescapeJsString(str) {
    return str
        .replace(/\\n/g, ' ')
        .replace(/\\r/g, '')
        .replace(/\\t/g, ' ')
        .replace(/\\(["'`\\])/g, '$1')
        .trim();
}

function extractObjectBlocksFromArrayJs(source) {
    const blocks = [];
    let inSingle = false;
    let inDouble = false;
    let inTemplate = false;
    let inLineComment = false;
    let inBlockComment = false;
    let depth = 0;
    let objStart = -1;

    for (let i = 0; i < source.length; i++) {
        const ch = source[i];
        const next = source[i + 1];

        if (inLineComment) {
            if (ch === '\n') inLineComment = false;
            continue;
        }
        if (inBlockComment) {
            if (ch === '*' && next === '/') {
                inBlockComment = false;
                i++;
            }
            continue;
        }
        if (inSingle) {
            if (ch === '\\') { i++; continue; }
            if (ch === "'") inSingle = false;
            continue;
        }
        if (inDouble) {
            if (ch === '\\') { i++; continue; }
            if (ch === '"') inDouble = false;
            continue;
        }
        if (inTemplate) {
            if (ch === '\\') { i++; continue; }
            if (ch === '`') inTemplate = false;
            continue;
        }

        if (ch === '/' && next === '/') { inLineComment = true; i++; continue; }
        if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
        if (ch === "'") { inSingle = true; continue; }
        if (ch === '"') { inDouble = true; continue; }
        if (ch === '`') { inTemplate = true; continue; }

        if (ch === '{') {
            if (depth === 0) objStart = i;
            depth++;
        } else if (ch === '}') {
            depth--;
            if (depth === 0 && objStart >= 0) {
                blocks.push(source.slice(objStart, i + 1));
                objStart = -1;
            }
        }
    }
    return blocks;
}

function extractJsProp(blockText, key) {
    const re = new RegExp(`(?:^|[,{\\s])${key}\\s*:\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^'\\\\]|\\\\.)*)'|\`((?:[^\`\\\\]|\\\\.)*)\`)`, 'm');
    const m = blockText.match(re);
    if (!m) return '';
    return unescapeJsString(m[1] ?? m[2] ?? m[3] ?? '');
}

async function fetchPenguinModExtensions() {
    const raw = await fetchText(PENGUINMOD_EXTENSIONS_URL);
    const objectBlocks = extractObjectBlocksFromArrayJs(raw);
    const results = [];
    const seen = new Set();

    for (const block of objectBlocks) {
        const code = extractJsProp(block, 'code');
        const name = extractJsProp(block, 'name');
        if (!code || !name) continue;
        const url = /^https?:\/\//i.test(code)
            ? code
            : `https://extensions.penguinmod.com/extensions/${code.replace(/^\/+/, '')}`;
        if (seen.has(url)) continue;
        seen.add(url);

        const banner = extractJsProp(block, 'banner');
        const description = extractJsProp(block, 'description');
        const creator = extractJsProp(block, 'creator') || 'PenguinMod Community';
        const slug = code.replace(/\.js$/i, '').replace(/[^a-z0-9]+/gi, '_').toLowerCase();

        results.push({
            id: `pm_${slug}`,
            name,
            description,
            author: creator,
            source: 'penguinmod',
            url,
            image: banner
                ? (/^https?:\/\//i.test(banner) ? banner : `https://extensions.penguinmod.com/images/${banner.replace(/^\/+/, '')}`)
                : null
        });
    }
    return results;
}

export function createExtensionsCatalog(cacheDir = process.env.XCRATCH_CACHE_DIR || path.join(process.cwd(), '.xcratch-cache')) {
    const resolvedDir = path.resolve(cacheDir);
    const cacheFile = path.join(resolvedDir, 'extensions-catalog.json');
    let inFlight = null;

    async function refreshCatalog() {
        const [xcRes, twRes, pmRes] = await Promise.allSettled([
            fetchXcratchExtensions(),
            fetchTurboWarpExtensions(),
            fetchPenguinModExtensions()
        ]);

        const xcratch = xcRes.status === 'fulfilled' ? xcRes.value : [];
        const turbowarp = twRes.status === 'fulfilled' ? twRes.value : [];
        const penguinmod = pmRes.status === 'fulfilled' ? pmRes.value : [];

        const extensions = [...xcratch, ...turbowarp, ...penguinmod];
        const payload = {
            updatedAt: Date.now(),
            counts: {
                xcratch: xcratch.length,
                turbowarp: turbowarp.length,
                penguinmod: penguinmod.length,
                total: extensions.length
            },
            extensions
        };

        if (extensions.length > 0) {
            fs.mkdirSync(resolvedDir, { recursive: true });
            const tmp = `${cacheFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(payload));
            fs.renameSync(tmp, cacheFile);
        }

        return payload;
    }

    async function getCatalog({ forceRefresh = false } = {}) {
        if (!forceRefresh && fs.existsSync(cacheFile)) {
            try {
                const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
                if (cached && Array.isArray(cached.extensions) && cached.extensions.length > 0) {
                    const age = Date.now() - (cached.updatedAt || 0);
                    if (age < CACHE_TTL_MS) {
                        return cached;
                    }
                }
            } catch {
                // Ignore corrupt cache and re-fetch
            }
        }

        if (!inFlight) {
            inFlight = refreshCatalog().finally(() => {
                inFlight = null;
            });
        }
        return inFlight;
    }

    return {
        getCatalog
    };
}
