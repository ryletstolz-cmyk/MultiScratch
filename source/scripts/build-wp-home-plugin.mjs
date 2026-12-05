import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PLUGIN_DIR = path.join(ROOT_DIR, 'wordpress-plugin-home', 'multiscratch-home');
const PLUGIN_ASSETS_DIR = path.join(PLUGIN_DIR, 'assets');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUTPUT_ZIP = path.join(DIST_DIR, 'multiscratch-home-wordpress-plugin.zip');

const ASSETS_TO_SYNC = [
    'app.js',
    'styles.css',
    'collab-bridge.js',
    'avatars.js',
    'safety-filter.js',
    'templates.js',
    'wiki-data.js',
    'maker-engine.js',
    'live-mesh.js',
    'favicon.svg'
];

const EXCLUDED_NAMES = new Set(['data', '.xcratch-cache', '.git', 'server-secret.key', '.DS_Store', 'Thumbs.db']);

function addDirToZip(zipFolder, diskDir) {
    const entries = fs.readdirSync(diskDir, { withFileTypes: true });
    for (const entry of entries) {
        if (EXCLUDED_NAMES.has(entry.name)) continue;
        const fullPath = path.join(diskDir, entry.name);
        if (entry.isDirectory()) {
            addDirToZip(zipFolder.folder(entry.name), fullPath);
        } else if (entry.isFile()) {
            zipFolder.file(entry.name, fs.readFileSync(fullPath));
        }
    }
}

function extractBodyHtml() {
    const indexPath = path.join(PUBLIC_DIR, 'index.html');
    const html = fs.readFileSync(indexPath, 'utf8');
    const startMarker = '<!-- MS_BODY_START -->';
    const endMarker = '<!-- MS_BODY_END -->';
    const sIdx = html.indexOf(startMarker);
    const eIdx = html.indexOf(endMarker);
    if (sIdx < 0 || eIdx < 0 || eIdx <= sIdx) {
        throw new Error('public/index.html is missing <!-- MS_BODY_START --> / <!-- MS_BODY_END --> markers.');
    }
    const bodyFragment = html.slice(sIdx + startMarker.length, eIdx).trim();
    fs.writeFileSync(path.join(PLUGIN_ASSETS_DIR, 'app-body.html'), bodyFragment + '\n', 'utf8');
}

export async function buildWordPressHomePlugin() {
    fs.mkdirSync(PLUGIN_ASSETS_DIR, { recursive: true });
    for (const file of ASSETS_TO_SYNC) {
        const src = path.join(PUBLIC_DIR, file);
        const dest = path.join(PLUGIN_ASSETS_DIR, file);
        if (!fs.existsSync(src)) {
            throw new Error(`Missing frontend asset: ${src}`);
        }
        fs.copyFileSync(src, dest);
    }
    extractBodyHtml();

    fs.mkdirSync(DIST_DIR, { recursive: true });
    const zip = new JSZip();
    addDirToZip(zip.folder('multiscratch-home'), PLUGIN_DIR);

    const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 }
    });
    fs.writeFileSync(OUTPUT_ZIP, buffer);

    return {
        zipPath: OUTPUT_ZIP,
        sizeBytes: buffer.length
    };
}

const isDirectMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectMain) {
    buildWordPressHomePlugin()
        .then(res => {
            console.log(`Built WordPress Home plugin: ${res.zipPath} (${res.sizeBytes} bytes)`);
        })
        .catch(err => {
            console.error('[build-wp-home-plugin] FAILED:', err);
            process.exit(1);
        });
}
