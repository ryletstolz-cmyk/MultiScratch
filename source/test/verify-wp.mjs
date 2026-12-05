import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

import { buildWordPressPlugin } from '../scripts/build-wp-plugin.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PLUGIN_DIR = path.join(ROOT_DIR, 'wordpress-plugin', 'multiscratch');

function collectPhpFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...collectPhpFiles(full));
        } else if (entry.isFile() && entry.name.endsWith('.php')) {
            out.push(full);
        }
    }
    return out;
}

function validatePhpSyntax(filePath, content) {
    assert.ok(!content.startsWith('\uFEFF'), `${filePath}: must not have UTF-8 BOM`);
    assert.ok(content.startsWith('<?php'), `${filePath}: must start with <?php`);

    // Scan PHP segments for short open tags and balanced delimiters
    let inPhp = false;
    const stack = [];
    const openToClose = { '{': '}', '(': ')', '[': ']' };
    const closeToOpen = { '}': '{', ')': '(', ']': '[' };

    for (let i = 0; i < content.length; i++) {
        if (!inPhp) {
            if (content.startsWith('<?php', i)) {
                inPhp = true;
                i += 4;
                continue;
            }
            if (content.startsWith('<?=', i)) {
                inPhp = true;
                i += 2;
                continue;
            }
            if (content.startsWith('<?', i)) {
                assert.fail(`${filePath}: disallowed short open tag <? at offset ${i}`);
            }
            continue;
        }

        // Inside PHP
        if (content.startsWith('?>', i)) {
            inPhp = false;
            i += 1;
            continue;
        }
        const ch = content[i];
        const next = content[i + 1];

        // Line comments
        if ((ch === '/' && next === '/') || ch === '#') {
            while (i < content.length && content[i] !== '\n') {
                if (content.startsWith('?>', i)) {
                    i -= 1;
                    break;
                }
                i++;
            }
            continue;
        }
        // Block comment
        if (ch === '/' && next === '*') {
            i += 2;
            while (i < content.length && !(content[i] === '*' && content[i + 1] === '/')) {
                i++;
            }
            i += 1;
            continue;
        }
        // Single-quoted string
        if (ch === "'") {
            i++;
            while (i < content.length) {
                if (content[i] === '\\') {
                    i += 2;
                    continue;
                }
                if (content[i] === "'") break;
                i++;
            }
            continue;
        }
        // Double-quoted string
        if (ch === '"') {
            i++;
            while (i < content.length) {
                if (content[i] === '\\') {
                    i += 2;
                    continue;
                }
                if (content[i] === '"') break;
                i++;
            }
            continue;
        }

        if (openToClose[ch]) {
            stack.push(ch);
        } else if (closeToOpen[ch]) {
            const top = stack.pop();
            assert.equal(top, closeToOpen[ch], `${filePath}: mismatched '${ch}' at index ${i}`);
        }
    }

    assert.equal(stack.length, 0, `${filePath}: unclosed PHP delimiter(s): ${stack.join(', ')}`);
}

async function run() {
    console.log('[verify-wp] Building WordPress plugin zip...');
    const built = await buildWordPressPlugin();
    assert.ok(fs.existsSync(built.zipPath), 'Plugin zip should exist');
    assert.ok(built.sizeBytes > 10000, 'Plugin zip should be non-trivial');

    const zipBuf = fs.readFileSync(built.zipPath);
    const zip = await JSZip.loadAsync(zipBuf);

    const requiredEntries = [
        'multiscratch/multiscratch.php',
        'multiscratch/LICENSE.txt',
        'multiscratch/includes/class-safety-filter.php',
        'multiscratch/includes/class-moderation.php',
        'multiscratch/includes/class-store.php',
        'multiscratch/includes/class-community-store.php',
        'multiscratch/includes/class-scratch-proxy.php',
        'multiscratch/includes/class-xcratch-proxy.php',
        'multiscratch/includes/class-extensions-catalog.php',
        'multiscratch/includes/class-rest-api.php',
        'multiscratch/includes/class-frontend.php',
        'multiscratch/includes/class-admin.php',
        'multiscratch/assets/app.js',
        'multiscratch/assets/avatars.js',
        'multiscratch/assets/safety-filter.js',
        'multiscratch/assets/templates.js',
        'multiscratch/assets/wiki-data.js',
        'multiscratch/assets/maker-engine.js',
        'multiscratch/assets/live-mesh.js',
        'multiscratch/assets/styles.css',
        'multiscratch/assets/collab-bridge.js',
        'multiscratch/assets/app-body.html',
        'multiscratch/assets/favicon.svg'
    ];
    for (const entry of requiredEntries) {
        assert.ok(zip.file(entry), `Missing entry inside plugin zip: ${entry}`);
    }
    assert.ok(!zip.file('multiscratch/assets/voice.js'), 'voice.js must be deleted from plugin zip');
    const allEntries = Object.keys(zip.files);
    assert.ok(!allEntries.some(e => /(^|\/)(data|\.xcratch-cache|\.git)(\/|$)|server-secret\.key/i.test(e)), 'Zip must never bundle data/ or server-secret.key');
    console.log(`[verify-wp] 1. Zip structure verified (${requiredEntries.length} required entries present)`);

    // Verify synced assets match public/
    for (const name of ['app.js', 'avatars.js', 'safety-filter.js', 'templates.js', 'wiki-data.js', 'maker-engine.js', 'live-mesh.js', 'styles.css', 'collab-bridge.js', 'favicon.svg']) {
        const pub = fs.readFileSync(path.join(ROOT_DIR, 'public', name));
        const wp = fs.readFileSync(path.join(PLUGIN_DIR, 'assets', name));
        assert.ok(pub.equals(wp), `Synced plugin asset ${name} must match public/${name}`);
    }
    console.log('[verify-wp] 2. Synced frontend assets verified');

    // Static PHP validation (PHP 7.4+ compatibility, no PHP 8-only string helpers)
    const phpFiles = collectPhpFiles(PLUGIN_DIR);
    assert.equal(phpFiles.length, 11);
    for (const file of phpFiles) {
        const content = fs.readFileSync(file, 'utf8');
        validatePhpSyntax(file, content);
        assert.ok(!/\bstr_(starts_with|ends_with|contains)\s*\(/.test(content), `${file}: avoid PHP 8-only str_* helpers for PHP 7.4 compatibility`);
    }

    const mainPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'multiscratch.php'), 'utf8');
    const moderationPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-moderation.php'), 'utf8');
    const safetyPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-safety-filter.php'), 'utf8');
    const storePhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-store.php'), 'utf8');
    const communityPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-community-store.php'), 'utf8');
    const scratchPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-scratch-proxy.php'), 'utf8');
    const proxyPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-xcratch-proxy.php'), 'utf8');
    const catalogPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-extensions-catalog.php'), 'utf8');
    const restPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-rest-api.php'), 'utf8');
    const frontPhp = fs.readFileSync(path.join(PLUGIN_DIR, 'includes', 'class-frontend.php'), 'utf8');
    const bodyHtml = fs.readFileSync(path.join(PLUGIN_DIR, 'assets', 'app-body.html'), 'utf8');
    const bridgeJs = fs.readFileSync(path.join(PLUGIN_DIR, 'assets', 'collab-bridge.js'), 'utf8');
    const appJs = fs.readFileSync(path.join(PLUGIN_DIR, 'assets', 'app.js'), 'utf8');
    const safetyJs = fs.readFileSync(path.join(PLUGIN_DIR, 'assets', 'safety-filter.js'), 'utf8');

    assert.ok(mainPhp.includes('Plugin Name: MultiScratch') && mainPhp.includes('AGPL-3.0-or-later'));
    assert.ok(mainPhp.includes("strpos($rel, 'multiscratch/') === 0") && mainPhp.includes('multiscratch_rewrite_version') && mainPhp.includes('3.7.0'));
    assert.ok(safetyPhp.includes('MultiScratch_Safety_Filter') && safetyPhp.includes('assert_safe_text') && safetyPhp.includes('INAPPROPRIATE_CONTENT'));
    assert.ok(moderationPhp.includes('MultiScratch_Moderation') && moderationPhp.includes('add_ban') && moderationPhp.includes('remove_ban') && moderationPhp.includes('find_active_ban'));
    assert.ok(restPhp.includes('USER_BANNED') && restPhp.includes('MAINTENANCE_MODE'));
    assert.ok(storePhp.includes('ZipArchive'));
    assert.ok(storePhp.includes('normalize_scratch_project'));
    assert.ok(storePhp.includes('normalize_scratch_target'));
    assert.ok(storePhp.includes('normalize_extension_urls'));
    assert.ok(storePhp.includes('ensure_json_object'));
    assert.ok(storePhp.includes('allowNonScratch'));
    assert.ok(storePhp.includes('is_allowed_extension_url') && storePhp.includes('NON_SCRATCH_DISABLED') && storePhp.includes('DISALLOWED_EXTENSION_URL'));
    assert.ok(storePhp.includes('ASSET_HASH_MISMATCH') && storePhp.includes('INVALID_ASSET_TYPE') && storePhp.includes('SB3_TOO_LARGE'));
    assert.ok(storePhp.includes('allowChat') && storePhp.includes('CHAT_DISABLED'));
    assert.ok(storePhp.includes('OWNER_PIN_REQUIRED') && storePhp.includes('OWNER_NAME_RESERVED'));
    assert.ok(storePhp.includes('passwordVersion') && storePhp.includes('issue_owner_token'));
    assert.ok(!storePhp.includes('voicePeers') && !storePhp.includes('voice:join'), 'Voice chat must be completely removed from PHP store');
    assert.ok(!storePhp.includes('svg+xml') || !/data:image\\\/\(png\|jpeg\|webp\|svg/.test(storePhp), 'svg+xml data URI uploads must be blocked');
    assert.ok(storePhp.includes("'cursors'") && storePhp.includes("'drags'") && storePhp.includes('cursor:update') && storePhp.includes('block:drag'));
    assert.ok(storePhp.includes('with_live_lock') && storePhp.includes('live.json') && storePhp.includes('live:signal') && storePhp.includes('svgMarkup'));
    assert.ok(storePhp.includes("zip->addFromString('project.json', $encoded_json)"));
    assert.ok(communityPhp.includes('create_team') && communityPhp.includes('create_jam') && communityPhp.includes('push_notification') && communityPhp.includes('toggle_reaction'));
    assert.ok(communityPhp.includes('TEAM_OWNER_PIN_REQUIRED') && communityPhp.includes('MultiScratch_Safety_Filter') && !communityPhp.includes('svg+xml'));
    assert.ok(scratchPhp.includes('api.scratch.mit.edu') && scratchPhp.includes('projects.scratch.mit.edu') && scratchPhp.includes("'popular'"));
    assert.ok(proxyPhp.includes('DONOTCACHEPAGE'));
    assert.ok(proxyPhp.includes('#logo_img'));
    assert.ok(proxyPhp.includes('#ms-non-scratch-section'));
    assert.ok(proxyPhp.includes('.ms-non-scratch-hidden'));
    assert.ok(proxyPhp.includes('ms-see-inside-readonly'));
    assert.ok(proxyPhp.includes('ms-remote-cursor') && proxyPhp.includes('ms-cursor-label') && proxyPhp.includes('ms-drag-ghost') && proxyPhp.includes('msGhostGrowIn'));
    assert.ok(proxyPhp.includes('.ms-drag-ghost-inner.is-svg'));
    assert.ok(proxyPhp.includes('html.ms-theme-dark') && proxyPhp.includes('.blocklyMainBackground') && proxyPhp.includes('.scratchCategoryMenu') && proxyPhp.includes('.blocklyFlyoutButtonBackground'));
    assert.ok(proxyPhp.includes('ms-maker-mode') && proxyPhp.includes('maker-engine.js'));
    assert.ok(bridgeJs.includes('animateBlockTransform') && bridgeJs.includes('installLocalPointerAndDragTracking') && bridgeJs.includes('startOverlayAnimationLoop'));
    assert.ok(bridgeJs.includes('style.translate') && bridgeJs.includes('style.scale') && bridgeJs.includes('safetyTimer'));
    assert.ok(bridgeJs.includes('captureBlockSvgSnapshot') && bridgeJs.includes('buildSafeBlockSvgElement') && bridgeJs.includes('lastFastAt'));
    assert.ok(bridgeJs.includes('isShadow') && bridgeJs.includes('blocklyDropDownDiv') && bridgeJs.includes('applyEditorTheme'));
    assert.ok(bridgeJs.includes('host:set-turbowarp-mode') && bridgeJs.includes('bridge:turbowarp-state'));
    assert.ok(!bridgeJs.includes("svgRoot.setAttribute('transform'"), 'animateBlockTransform must never overwrite SVG transform attribute');
    const pollFnSlice = appJs.slice(appJs.indexOf('async function pollOnce()'), appJs.indexOf('async function connectHttpPolling()'));
    assert.ok(pollFnSlice.length > 100 && !pollFnSlice.includes('liveMesh.stop()'), 'pollOnce must never call liveMesh.stop()');
    assert.ok(appJs.includes('saveProfilePatch') && appJs.includes('editor/${encodeURIComponent') && appJs.includes('projects/${encodeURIComponent') && appJs.includes('popstate'));
    assert.ok(catalogPhp.includes('preload-rules.json'));
    assert.ok(catalogPhp.includes('extensions.turbowarp.org'));
    assert.ok(catalogPhp.includes('PenguinMod-ExtensionsGallery'));
    assert.ok(restPhp.includes('DONOTCACHEPAGE'));
    assert.ok(restPhp.includes('x-multiscratch-token'));
    assert.ok(restPhp.includes('x-multiscratch-team-tokens'));
    assert.ok(restPhp.includes('/extensions/catalog'));
    assert.ok(restPhp.includes('/space/projects'));
    assert.ok(restPhp.includes('/jams'));
    assert.ok(restPhp.includes('/teams'));
    assert.ok(restPhp.includes('/notifications'));
    assert.ok(restPhp.includes('/reactions'));
    assert.ok(restPhp.includes('/scratch/projects'));
    assert.ok(restPhp.includes('RATE_LIMITED') && restPhp.includes('Permissions-Policy') && restPhp.includes('Access-Control-Allow-Origin: *') && !restPhp.includes('voicePeers'));
    assert.ok(!restPhp.includes('x-forwarded-for'), 'REST rate limiter must not trust client X-Forwarded-For');
    assert.ok(frontPhp.includes('multiscratch_editor_origin') && frontPhp.includes('multiscratch_source_url'));
    assert.ok(frontPhp.includes("'transport' => 'poll'"));
    assert.ok(frontPhp.includes('app-body.html'));
    assert.ok(frontPhp.includes('safety-filter.js') && frontPhp.includes('templates.js') && frontPhp.includes('maker-engine.js') && frontPhp.includes('favicon.svg') && !frontPhp.includes('voice.js'));
    assert.ok(frontPhp.includes('live-mesh.js'));
    assert.ok(frontPhp.includes('appBasePath'));
    assert.ok(safetyJs.includes('MultiScratchSafety') && safetyJs.includes('SAFE_COMMENT_PHRASES'));
    assert.ok(bodyHtml.includes('section-space') && bodyHtml.includes('section-jams') && bodyHtml.includes('section-teams') && bodyHtml.includes('btn-space-see-inside') && bodyHtml.includes('profile-default-role'));
    assert.ok(!bodyHtml.includes('nav-maker') && bodyHtml.includes('maker-promo-card') && bodyHtml.includes('maker-view') && bodyHtml.includes('btn-open-maker') && bodyHtml.includes('maker-studio-root'));
    assert.ok(bodyHtml.includes('btn-turbowarp-run') && bodyHtml.includes('modal-turbowarp') && bodyHtml.includes('menu-run-turbowarp'));
    assert.ok(bodyHtml.includes('create-allow-chat') && bodyHtml.includes('settings-allow-chat') && bodyHtml.includes('space-comment-safe-chips') && bodyHtml.includes('footer-source-link') && bodyHtml.includes('section-wiki') && bodyHtml.includes('nav-wiki') && !bodyHtml.includes('drawer-tab-voice'));
    console.log('[verify-wp] 3. PHP static syntax & WordPress integration invariants verified');

    // Verify JS syntax on build script and copied plugin assets
    execFileSync(process.execPath, ['--check', path.join(ROOT_DIR, 'scripts', 'build-wp-plugin.mjs')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'app.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'avatars.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'safety-filter.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'templates.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'wiki-data.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'maker-engine.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'live-mesh.js')]);
    execFileSync(process.execPath, ['--check', path.join(PLUGIN_DIR, 'assets', 'collab-bridge.js')]);
    console.log('[verify-wp] 4. JS syntax checks passed');
    console.log('[verify-wp] ALL WORDPRESS PLUGIN CHECKS PASSED!');
}

run().catch(err => {
    console.error('[verify-wp] FAILED:', err);
    process.exit(1);
});
