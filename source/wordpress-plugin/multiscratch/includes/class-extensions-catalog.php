<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Extensions_Catalog {
    const XCRATCH_PRELOAD_URL = 'https://raw.githubusercontent.com/xcratch/xcratch.github.io/main/scripts/preload-rules.json';
    const TURBOWARP_METADATA_URL = 'https://extensions.turbowarp.org/generated-metadata/extensions-v0.json';
    const PENGUINMOD_EXTENSIONS_URL = 'https://raw.githubusercontent.com/PenguinMod/PenguinMod-ExtensionsGallery/main/src/lib/extensions.js';
    const CACHE_TTL_SECONDS = 21600; // 6 hours

    private static $xcratch_fallback = array(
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
    );

    private static function get_cache_file() {
        $dir = MultiScratch_Xcratch_Proxy::ensure_cache_dir();
        return rtrim($dir, '/\\') . '/extensions-catalog.json';
    }

    private static function fetch_remote_body($url) {
        $resp = wp_remote_get($url, array(
            'timeout' => 15,
            'redirection' => 5,
            'headers' => array(
                'User-Agent' => 'MultiScratch-WP-Catalog/1.0'
            )
        ));
        if (is_wp_error($resp)) {
            return null;
        }
        $code = (int) wp_remote_retrieve_response_code($resp);
        if ($code !== 200) {
            return null;
        }
        return (string) wp_remote_retrieve_body($resp);
    }

    private static function prettify_xcratch_name($url) {
        $path = (string) parse_url($url, PHP_URL_PATH);
        $base = basename($path, '.mjs');
        $base = preg_replace('/-entry$/i', '', $base);
        $cleaned = preg_replace('/^xcx/i', '', (string) $base);
        $spaced = trim((string) preg_replace(array('/([a-z])([A-Z])/', '/[-_]+/'), array('$1 $2', ' '), (string) $cleaned));
        if ($spaced === '') {
            return (string) $base;
        }
        return ucwords($spaced);
    }

    private static function derive_xcratch_author($url) {
        $host = (string) parse_url($url, PHP_URL_HOST);
        $parts = explode('.', $host);
        $sub = $parts[0] ?? '';
        if ($sub === 'yokobond') {
            return 'Yengawa Lab (yokobond)';
        }
        return $sub !== '' ? $sub : 'Xcratch Community';
    }

    private static function fetch_xcratch_extensions() {
        $urls = self::$xcratch_fallback;
        $raw = self::fetch_remote_body(self::XCRATCH_PRELOAD_URL);
        if ($raw) {
            $parsed = json_decode($raw, true);
            if (is_array($parsed) && !empty($parsed['approved']) && is_array($parsed['approved'])) {
                $urls = $parsed['approved'];
            }
        }
        $out = array();
        foreach ($urls as $url) {
            $path = (string) parse_url($url, PHP_URL_PATH);
            $base = preg_replace('/-entry$/i', '', basename($path, '.mjs'));
            $out[] = array(
                'id' => 'xcratch_' . $base,
                'name' => self::prettify_xcratch_name($url),
                'description' => 'Official Xcratch community extension (.mjs module).',
                'author' => self::derive_xcratch_author($url),
                'source' => 'xcratch',
                'url' => $url,
                'image' => null
            );
        }
        return $out;
    }

    private static function fetch_turbowarp_extensions() {
        $raw = self::fetch_remote_body(self::TURBOWARP_METADATA_URL);
        if (!$raw) {
            return array();
        }
        $parsed = json_decode($raw, true);
        if (!is_array($parsed) || empty($parsed['extensions']) || !is_array($parsed['extensions'])) {
            return array();
        }
        $out = array();
        foreach ($parsed['extensions'] as $item) {
            if (!is_array($item) || empty($item['slug']) || empty($item['name'])) {
                continue;
            }
            $authors = array();
            if (!empty($item['by']) && is_array($item['by'])) {
                foreach ($item['by'] as $b) {
                    if (is_array($b) && !empty($b['name'])) {
                        $authors[] = $b['name'];
                    }
                }
            }
            $out[] = array(
                'id' => !empty($item['id']) ? $item['id'] : $item['slug'],
                'slug' => $item['slug'],
                'name' => $item['name'],
                'description' => $item['description'] ?? '',
                'author' => !empty($authors) ? implode(', ', $authors) : 'TurboWarp Community',
                'source' => 'turbowarp',
                'url' => 'https://extensions.turbowarp.org/' . $item['slug'] . '.js',
                'image' => !empty($item['image']) ? ('https://extensions.turbowarp.org/' . $item['image']) : null
            );
        }
        return $out;
    }

    private static function extract_object_blocks($source) {
        $blocks = array();
        $len = strlen($source);
        $in_single = false;
        $in_double = false;
        $in_template = false;
        $in_line_comment = false;
        $in_block_comment = false;
        $depth = 0;
        $obj_start = -1;

        for ($i = 0; $i < $len; $i++) {
            $ch = $source[$i];
            $next = ($i + 1 < $len) ? $source[$i + 1] : '';

            if ($in_line_comment) {
                if ($ch === "\n") {
                    $in_line_comment = false;
                }
                continue;
            }
            if ($in_block_comment) {
                if ($ch === '*' && $next === '/') {
                    $in_block_comment = false;
                    $i++;
                }
                continue;
            }
            if ($in_single) {
                if ($ch === '\\') { $i++; continue; }
                if ($ch === "'") { $in_single = false; }
                continue;
            }
            if ($in_double) {
                if ($ch === '\\') { $i++; continue; }
                if ($ch === '"') { $in_double = false; }
                continue;
            }
            if ($in_template) {
                if ($ch === '\\') { $i++; continue; }
                if ($ch === '`') { $in_template = false; }
                continue;
            }

            if ($ch === '/' && $next === '/') { $in_line_comment = true; $i++; continue; }
            if ($ch === '/' && $next === '*') { $in_block_comment = true; $i++; continue; }
            if ($ch === "'") { $in_single = true; continue; }
            if ($ch === '"') { $in_double = true; continue; }
            if ($ch === '`') { $in_template = true; continue; }

            if ($ch === '{') {
                if ($depth === 0) {
                    $obj_start = $i;
                }
                $depth++;
            } elseif ($ch === '}') {
                $depth--;
                if ($depth === 0 && $obj_start >= 0) {
                    $blocks[] = substr($source, $obj_start, $i - $obj_start + 1);
                    $obj_start = -1;
                }
            }
        }
        return $blocks;
    }

    private static function extract_js_prop($block_text, $key) {
        $pattern = '/(?:^|[,{\s])' . preg_quote($key, '/') . '\s*:\s*(?:"((?:[^"\\\\]|\\\\.)*)"|\'((?:[^\'\\\\]|\\\\.)*)\'|`((?:[^`\\\\]|\\\\.)*)`)/m';
        if (!preg_match($pattern, $block_text, $m)) {
            return '';
        }
        $val = '';
        if (isset($m[1]) && $m[1] !== '') {
            $val = $m[1];
        } elseif (isset($m[2]) && $m[2] !== '') {
            $val = $m[2];
        } elseif (isset($m[3])) {
            $val = $m[3];
        }
        $val = str_replace(array('\\n', '\\r', '\\t'), array(' ', '', ' '), $val);
        $val = preg_replace('/\\\\(["\'`\\\\])/', '$1', $val);
        return trim((string) $val);
    }

    private static function fetch_penguinmod_extensions() {
        $raw = self::fetch_remote_body(self::PENGUINMOD_EXTENSIONS_URL);
        if (!$raw) {
            return array();
        }
        $blocks = self::extract_object_blocks($raw);
        $out = array();
        $seen = array();

        foreach ($blocks as $block) {
            $code = self::extract_js_prop($block, 'code');
            $name = self::extract_js_prop($block, 'name');
            if ($code === '' || $name === '') {
                continue;
            }
            $url = preg_match('/^https?:\/\//i', $code)
                ? $code
                : ('https://extensions.penguinmod.com/extensions/' . ltrim($code, '/'));
            if (isset($seen[$url])) {
                continue;
            }
            $seen[$url] = true;

            $banner = self::extract_js_prop($block, 'banner');
            $desc = self::extract_js_prop($block, 'description');
            $creator = self::extract_js_prop($block, 'creator');
            if ($creator === '') {
                $creator = 'PenguinMod Community';
            }
            $slug = strtolower(trim((string) preg_replace('/[^a-z0-9]+/i', '_', preg_replace('/\.js$/i', '', $code)), '_'));

            $image = null;
            if ($banner !== '') {
                $image = preg_match('/^https?:\/\//i', $banner)
                    ? $banner
                    : ('https://extensions.penguinmod.com/images/' . ltrim($banner, '/'));
            }

            $out[] = array(
                'id' => 'pm_' . $slug,
                'name' => $name,
                'description' => $desc,
                'author' => $creator,
                'source' => 'penguinmod',
                'url' => $url,
                'image' => $image
            );
        }
        return $out;
    }

    public static function get_catalog($force_refresh = false) {
        $cache_file = self::get_cache_file();
        if (!$force_refresh && file_exists($cache_file)) {
            $raw = @file_get_contents($cache_file);
            $parsed = $raw ? json_decode($raw, true) : null;
            if (is_array($parsed) && !empty($parsed['extensions']) && is_array($parsed['extensions'])) {
                $age_sec = (int) round(microtime(true)) - (int) (($parsed['updatedAt'] ?? 0) / 1000);
                if ($age_sec < self::CACHE_TTL_SECONDS) {
                    return $parsed;
                }
            }
        }

        $xcratch = self::fetch_xcratch_extensions();
        $turbowarp = self::fetch_turbowarp_extensions();
        $penguinmod = self::fetch_penguinmod_extensions();
        $extensions = array_merge($xcratch, $turbowarp, $penguinmod);

        $payload = array(
            'updatedAt' => (int) round(microtime(true) * 1000),
            'counts' => array(
                'xcratch' => count($xcratch),
                'turbowarp' => count($turbowarp),
                'penguinmod' => count($penguinmod),
                'total' => count($extensions)
            ),
            'extensions' => $extensions
        );

        if (count($extensions) > 0) {
            $tmp = $cache_file . '.' . bin2hex(random_bytes(4)) . '.tmp';
            @file_put_contents($tmp, wp_json_encode($payload), LOCK_EX);
            @rename($tmp, $cache_file);
        }

        return $payload;
    }
}
