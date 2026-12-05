<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Scratch_Proxy {
    const SCRATCH_API_BASE = 'https://api.scratch.mit.edu';
    const SCRATCH_PROJECTS_BASE = 'https://projects.scratch.mit.edu';
    const SCRATCH_ASSETS_BASE = 'https://assets.scratch.mit.edu/internalapi/asset';
    const TURBOWARP_TRAMPOLINE_BASE = 'https://trampoline.turbowarp.org/api/projects';

    public static function extract_scratch_id($input) {
        $str = trim((string) $input);
        if ($str === '') {
            return null;
        }
        if (preg_match('/^\d{4,12}$/', $str)) {
            return $str;
        }
        if (preg_match('/scratch\.mit\.edu\/projects\/(\d{4,12})/i', $str, $m)) {
            return $m[1];
        }
        return null;
    }

    private static function normalize_summary($item) {
        if (!is_array($item) || empty($item['id'])) {
            return null;
        }
        $id = (string) $item['id'];
        $raw_title = isset($item['title']) && is_string($item['title']) ? trim($item['title']) : '';
        if ($raw_title === '' && empty($item['author'])) {
            return null;
        }
        $author_name = 'Scratch User';
        if (isset($item['author']) && is_array($item['author']) && !empty($item['author']['username'])) {
            $author_name = (string) $item['author']['username'];
        } elseif (isset($item['author']) && is_string($item['author'])) {
            $author_name = $item['author'];
        }
        $author_imgs = $item['author']['profile']['images'] ?? array();
        $author_image = $author_imgs['90x90'] ?? ($author_imgs['60x60'] ?? ($author_imgs['50x50'] ?? null));
        $thumb = $item['image']
            ?? ($item['images']['282x218'] ?? ($item['images']['200x200'] ?? 'https://uploads.scratch.mit.edu/get_image/project/' . $id . '_282x218.png'));
        $stats = isset($item['stats']) && is_array($item['stats']) ? $item['stats'] : array();
        return array(
            'id' => $id,
            'title' => $raw_title !== '' ? $raw_title : ('Scratch Project #' . $id),
            'description' => (string) ($item['description'] ?? ''),
            'instructions' => (string) ($item['instructions'] ?? ''),
            'author' => $author_name,
            'authorImage' => $author_image,
            'thumbnail' => $thumb,
            'views' => (int) ($stats['views'] ?? 0),
            'loves' => (int) ($stats['loves'] ?? 0),
            'favorites' => (int) ($stats['favorites'] ?? 0),
            'remixes' => (int) ($stats['remixes'] ?? 0),
            'createdAt' => $item['history']['created'] ?? null,
            'modifiedAt' => $item['history']['modified'] ?? null,
            'projectToken' => isset($item['project_token']) ? (string) $item['project_token'] : null
        );
    }

    private static function remote_get_json($url, $timeout = 15) {
        $res = wp_remote_get($url, array(
            'timeout' => $timeout,
            'headers' => array(
                'User-Agent' => 'MultiScratch/2.0',
                'Accept' => 'application/json'
            )
        ));
        if (is_wp_error($res)) {
            throw new MultiScratch_Store_Exception(502, $res->get_error_message(), 'SCRATCH_UPSTREAM');
        }
        $code = (int) wp_remote_retrieve_response_code($res);
        if ($code < 200 || $code >= 300) {
            throw new MultiScratch_Store_Exception($code === 404 ? 404 : 502, 'Scratch API returned HTTP ' . $code, 'SCRATCH_HTTP_' . $code);
        }
        $body = (string) wp_remote_retrieve_body($res);
        $decoded = json_decode($body, true);
        if ($decoded === null && json_last_error() !== JSON_ERROR_NONE) {
            throw new MultiScratch_Store_Exception(502, 'Invalid JSON from Scratch API.', 'SCRATCH_BAD_JSON');
        }
        return $decoded;
    }

    public static function get_project_meta($id_or_url, $force_refresh = false) {
        $id = self::extract_scratch_id($id_or_url);
        if (!$id) {
            throw new MultiScratch_Store_Exception(400, 'Invalid Scratch project ID or URL.', 'INVALID_SCRATCH_ID');
        }
        $cache_key = 'ms_scratch_meta_' . $id;
        if (!$force_refresh) {
            $cached = get_transient($cache_key);
            if (is_array($cached)) {
                return $cached;
            }
        }
        try {
            $raw = self::remote_get_json(self::SCRATCH_API_BASE . '/projects/' . $id, 12);
        } catch (Exception $e) {
            $raw = self::remote_get_json(self::TURBOWARP_TRAMPOLINE_BASE . '/' . $id, 12);
        }
        $norm = self::normalize_summary($raw);
        if (!$norm) {
            throw new MultiScratch_Store_Exception(404, 'This Scratch template no longer exists or was unshared on Scratch.', 'SCRATCH_NOT_FOUND');
        }
        set_transient($cache_key, $norm, 300);
        return $norm;
    }

    public static function list_projects($params = array()) {
        $mode = in_array($params['mode'] ?? '', array('trending', 'popular', 'recent'), true) ? $params['mode'] : 'popular';
        $category = trim((string) ($params['category'] ?? '*'));
        if ($category === '') {
            $category = '*';
        }
        $query = trim((string) ($params['query'] ?? ''));
        $offset = max(0, (int) ($params['offset'] ?? 0));
        $limit = min(40, max(1, (int) ($params['limit'] ?? 20)));

        $direct_id = self::extract_scratch_id($query);
        if ($direct_id) {
            try {
                $item = self::get_project_meta($direct_id);
                return array(
                    'items' => array($item),
                    'offset' => 0,
                    'limit' => 1,
                    'hasMore' => false,
                    'directLookup' => true
                );
            } catch (Exception $e) {
                return array(
                    'items' => array(),
                    'offset' => 0,
                    'limit' => 1,
                    'hasMore' => false,
                    'directLookup' => true
                );
            }
        }

        $cache_key = 'ms_scratch_list_' . md5($mode . '|' . $category . '|' . $query . '|' . $offset . '|' . $limit);
        $cached = get_transient($cache_key);
        if (is_array($cached)) {
            return $cached;
        }

        if ($query !== '') {
            $smode = $mode === 'popular' ? 'popular' : 'trending';
            $url = self::SCRATCH_API_BASE . '/search/projects?limit=' . $limit . '&offset=' . $offset . '&language=en&mode=' . $smode . '&q=' . rawurlencode($query);
        } else {
            $url = self::SCRATCH_API_BASE . '/explore/projects?limit=' . $limit . '&offset=' . $offset . '&language=en&mode=' . $mode . '&q=' . rawurlencode($category);
        }

        $raw_list = self::remote_get_json($url, 15);
        $items = array();
        if (is_array($raw_list)) {
            foreach ($raw_list as $raw) {
                $norm = self::normalize_summary($raw);
                if ($norm) {
                    $items[] = $norm;
                }
            }
        }
        $result = array(
            'items' => $items,
            'offset' => $offset,
            'limit' => $limit,
            'hasMore' => count($items) >= $limit,
            'directLookup' => false
        );
        set_transient($cache_key, $result, 120);
        return $result;
    }

    public static function fetch_project_data($id_or_url) {
        $meta = self::get_project_meta($id_or_url, false);
        $attempt = function ($m) {
            $token_part = !empty($m['projectToken']) ? ('?token=' . rawurlencode($m['projectToken'])) : '';
            $url = self::SCRATCH_PROJECTS_BASE . '/' . $m['id'] . $token_part;
            return wp_remote_get($url, array(
                'timeout' => 25,
                'headers' => array(
                    'User-Agent' => 'MultiScratch/2.0'
                )
            ));
        };

        $res = $attempt($meta);
        if (!is_wp_error($res)) {
            $code = (int) wp_remote_retrieve_response_code($res);
            if (($code === 403 || $code === 404) && !empty($meta['id'])) {
                try {
                    $meta = self::get_project_meta($meta['id'], true);
                    $res = $attempt($meta);
                } catch (Exception $e) {
                    // Preserve original error handling below
                }
            }
        }
        if (is_wp_error($res)) {
            throw new MultiScratch_Store_Exception(502, $res->get_error_message(), 'SCRATCH_DATA_ERROR');
        }
        $code = (int) wp_remote_retrieve_response_code($res);
        if ($code < 200 || $code >= 300) {
            $is_missing = ($code === 404 || $code === 403);
            $msg = $is_missing
                ? 'This Scratch template no longer exists or was unshared on Scratch. Pick another template or use a built-in MultiScratch Template!'
                : ('Failed to fetch Scratch project data (HTTP ' . $code . ')');
            throw new MultiScratch_Store_Exception($code === 404 ? 404 : 502, $msg, 'SCRATCH_DATA_HTTP');
        }
        $body = (string) wp_remote_retrieve_body($res);
        $ct = (string) wp_remote_retrieve_header($res, 'content-type');
        if ($ct === '') {
            $ct = 'application/octet-stream';
        }
        return array(
            'body' => $body,
            'contentType' => $ct,
            'meta' => $meta
        );
    }

    private static function collect_assets_from_json($json) {
        $assets = array();
        $add = function ($name) use (&$assets) {
            if (!is_string($name)) {
                return;
            }
            $clean = trim($name);
            if ($clean !== '' && preg_match('/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/i', $clean)) {
                $assets[$clean] = true;
            }
        };

        if (isset($json['targets']) && is_array($json['targets'])) {
            foreach ($json['targets'] as $t) {
                if (!is_array($t)) {
                    continue;
                }
                foreach (($t['costumes'] ?? array()) as $c) {
                    $md5ext = $c['md5ext'] ?? ((!empty($c['assetId']) && !empty($c['dataFormat'])) ? ($c['assetId'] . '.' . $c['dataFormat']) : '');
                    $add($md5ext);
                }
                foreach (($t['sounds'] ?? array()) as $s) {
                    $md5ext = $s['md5ext'] ?? ((!empty($s['assetId']) && !empty($s['dataFormat'])) ? ($s['assetId'] . '.' . $s['dataFormat']) : '');
                    $add($md5ext);
                }
            }
        }

        $walk_sb2 = null;
        $walk_sb2 = function ($obj) use (&$walk_sb2, $add) {
            if (!is_array($obj)) {
                return;
            }
            if (isset($obj['costumes']) && is_array($obj['costumes'])) {
                foreach ($obj['costumes'] as $c) {
                    $add($c['baseLayerMD5'] ?? ($c['md5ext'] ?? ''));
                    $add($c['textLayerMD5'] ?? '');
                }
            }
            if (isset($obj['sounds']) && is_array($obj['sounds'])) {
                foreach ($obj['sounds'] as $s) {
                    $add($s['md5'] ?? ($s['md5ext'] ?? ''));
                }
            }
            if (isset($obj['children']) && is_array($obj['children'])) {
                foreach ($obj['children'] as $child) {
                    $walk_sb2($child);
                }
            }
        };
        if (isset($json['objName']) || isset($json['children'])) {
            $walk_sb2($json);
        }

        return array_keys($assets);
    }

    public static function build_sb3_from_scratch($id_or_url) {
        if (!class_exists('ZipArchive')) {
            throw new MultiScratch_Store_Exception(500, 'PHP ZipArchive extension is required.', 'NO_ZIP');
        }
        $fetched = self::fetch_project_data($id_or_url);
        $raw = $fetched['body'];
        $meta = $fetched['meta'];
        if (substr($raw, 0, 2) === 'PK') {
            return array('bytes' => $raw, 'meta' => $meta);
        }
        $json = json_decode($raw, true);
        if (!is_array($json)) {
            throw new MultiScratch_Store_Exception(502, 'Scratch project data could not be parsed.', 'SCRATCH_BAD_DATA');
        }

        $tmp = sys_get_temp_dir() . '/ms-scratch-' . bin2hex(random_bytes(6)) . '.sb3';
        $zip = new ZipArchive();
        if ($zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new MultiScratch_Store_Exception(500, 'Failed to build .sb3 zip.', 'ZIP_ERROR');
        }
        try {
            $zip->addFromString('project.json', $raw);
            $asset_names = array_slice(self::collect_assets_from_json($json), 0, 80);
            foreach ($asset_names as $md5ext) {
                $ares = wp_remote_get(self::SCRATCH_ASSETS_BASE . '/' . rawurlencode($md5ext) . '/get/', array(
                    'timeout' => 10
                ));
                if (!is_wp_error($ares) && (int) wp_remote_retrieve_response_code($ares) === 200) {
                    $zip->addFromString($md5ext, (string) wp_remote_retrieve_body($ares));
                }
            }
            $zip->close();
            $bytes = (string) @file_get_contents($tmp);
            return array('bytes' => $bytes, 'meta' => $meta);
        } finally {
            @unlink($tmp);
        }
    }
}
