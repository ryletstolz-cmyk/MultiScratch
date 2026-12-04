<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Store_Exception extends Exception {
    public $status;
    public $error_code;

    public function __construct($status, $message, $error_code = 'STORE_ERROR') {
        parent::__construct($message);
        $this->status = (int) $status;
        $this->error_code = (string) $error_code;
    }
}

class MultiScratch_Store {
    private $root_dir;
    private $projects_dir;
    private $assets_dir;
    private $index_path;
    private $secret_path;
    private $lock_path;
    private $session_secret;
    private $stage_md5;
    private $stage_md5ext;
    private $mascot_md5;
    private $mascot_md5ext;

    private static $member_colors = array(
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
    );

    public function __construct($data_dir = null) {
        if ($data_dir === null) {
            $upload = wp_upload_dir();
            $base = isset($upload['basedir']) && $upload['basedir'] ? $upload['basedir'] : (WP_CONTENT_DIR . '/uploads');
            $data_dir = rtrim($base, '/\\') . '/multiscratch-data';
        }
        $this->root_dir = rtrim($data_dir, '/\\');
        $this->projects_dir = $this->root_dir . '/projects';
        $this->assets_dir = $this->root_dir . '/assets';
        $this->index_path = $this->root_dir . '/projects.json';
        $this->secret_path = $this->root_dir . '/server-secret.key';
        $this->lock_path = $this->root_dir . '/.store.lock';

        $this->ensure_directories();
        $this->ensure_secret();
        $this->ensure_starter_assets();
        if (!file_exists($this->index_path)) {
            $this->atomic_write($this->index_path, wp_json_encode(array('projects' => array()), JSON_PRETTY_PRINT));
        }
    }

    public function get_root_dir() {
        return $this->root_dir;
    }

    public function get_session_secret() {
        return $this->session_secret;
    }

    private function sanitize_avatar($raw) {
        if (!is_string($raw)) {
            return null;
        }
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return null;
        }
        if (preg_match('/^preset:[a-z0-9_-]{1,32}$/i', $trimmed)) {
            return $trimmed;
        }
        if (strlen($trimmed) <= 95000 && preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/i', $trimmed)) {
            return $trimmed;
        }
        return null;
    }

    private function sanitize_thumbnail($raw) {
        if (!is_string($raw)) {
            return null;
        }
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return null;
        }
        if (strlen($trimmed) <= 180000 && preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/i', $trimmed)) {
            return $trimmed;
        }
        if (preg_match('/^https:\/\/uploads\.scratch\.mit\.edu\//i', $trimmed)) {
            return substr($trimmed, 0, 300);
        }
        return null;
    }

    public function ensure_directories() {
        if (!is_dir($this->root_dir)) {
            wp_mkdir_p($this->root_dir);
        }
        if (!is_dir($this->projects_dir)) {
            wp_mkdir_p($this->projects_dir);
        }
        if (!is_dir($this->assets_dir)) {
            wp_mkdir_p($this->assets_dir);
        }
        $htaccess = $this->root_dir . '/.htaccess';
        if (!file_exists($htaccess)) {
            @file_put_contents($htaccess, "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
        }
        $idx_php = $this->root_dir . '/index.php';
        if (!file_exists($idx_php)) {
            @file_put_contents($idx_php, "<?php\n// Silence is golden.\n");
        }
    }

    private function ensure_secret() {
        if (file_exists($this->secret_path)) {
            $existing = trim((string) @file_get_contents($this->secret_path));
            if ($existing !== '') {
                $this->session_secret = $existing;
                return;
            }
        }
        $this->session_secret = bin2hex(random_bytes(32));
        $this->atomic_write($this->secret_path, $this->session_secret, true);
    }

    private function ensure_starter_assets() {
        $stage_svg = "<svg version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" width=\"480\" height=\"360\" viewBox=\"0 0 480 360\">\n  <rect x=\"0\" y=\"0\" width=\"480\" height=\"360\" fill=\"#ffffff\"/>\n</svg>";
        $mascot_svg = "<svg version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\" width=\"96\" height=\"96\" viewBox=\"0 0 96 96\">\n  <g stroke=\"#1e293b\" stroke-width=\"2.5\" stroke-linejoin=\"round\" stroke-linecap=\"round\">\n    <polygon points=\"22,34 16,12 36,24\" fill=\"#f97316\"/>\n    <polygon points=\"74,34 80,12 60,24\" fill=\"#f97316\"/>\n    <polygon points=\"23,29 19,17 31,24\" fill=\"#fed7aa\" stroke=\"none\"/>\n    <polygon points=\"73,29 77,17 65,24\" fill=\"#fed7aa\" stroke=\"none\"/>\n    <ellipse cx=\"48\" cy=\"52\" rx=\"30\" ry=\"26\" fill=\"#fb923c\"/>\n    <ellipse cx=\"48\" cy=\"60\" rx=\"18\" ry=\"14\" fill=\"#fff7ed\" stroke=\"none\"/>\n    <circle cx=\"36\" cy=\"46\" r=\"5.5\" fill=\"#ffffff\"/>\n    <circle cx=\"60\" cy=\"46\" r=\"5.5\" fill=\"#ffffff\"/>\n    <circle cx=\"37.5\" cy=\"46\" r=\"2.6\" fill=\"#0f172a\" stroke=\"none\"/>\n    <circle cx=\"61.5\" cy=\"46\" r=\"2.6\" fill=\"#0f172a\" stroke=\"none\"/>\n    <polygon points=\"48,54 44,50 52,50\" fill=\"#0f172a\"/>\n    <path d=\"M 41 58 Q 48 64 55 58\" fill=\"none\"/>\n    <line x1=\"14\" y1=\"50\" x2=\"26\" y2=\"52\"/>\n    <line x1=\"14\" y1=\"57\" x2=\"26\" y2=\"56\"/>\n    <line x1=\"82\" y1=\"50\" x2=\"70\" y2=\"52\"/>\n    <line x1=\"82\" y1=\"57\" x2=\"70\" y2=\"56\"/>\n  </g>\n</svg>";

        $this->stage_md5 = md5($stage_svg);
        $this->stage_md5ext = $this->stage_md5 . '.svg';
        $this->mascot_md5 = md5($mascot_svg);
        $this->mascot_md5ext = $this->mascot_md5 . '.svg';

        if (!file_exists($this->assets_dir . '/' . $this->stage_md5ext)) {
            $this->atomic_write($this->assets_dir . '/' . $this->stage_md5ext, $stage_svg);
        }
        if (!file_exists($this->assets_dir . '/' . $this->mascot_md5ext)) {
            $this->atomic_write($this->assets_dir . '/' . $this->mascot_md5ext, $mascot_svg);
        }
    }

    private function with_lock($callback) {
        $fp = fopen($this->lock_path, 'c+');
        if (!$fp) {
            throw new MultiScratch_Store_Exception(500, 'Unable to acquire store lock.', 'LOCK_ERROR');
        }
        try {
            if (!flock($fp, LOCK_EX)) {
                throw new MultiScratch_Store_Exception(500, 'Unable to lock store.', 'LOCK_ERROR');
            }
            return $callback();
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    private function atomic_write($file_path, $content, $private_file = false) {
        $dir = dirname($file_path);
        if (!is_dir($dir)) {
            wp_mkdir_p($dir);
        }
        $tmp = $file_path . '.' . bin2hex(random_bytes(5)) . '.tmp';
        $written = @file_put_contents($tmp, $content, LOCK_EX);
        if ($written === false) {
            throw new MultiScratch_Store_Exception(500, 'Failed to write persistent data.', 'WRITE_ERROR');
        }
        if ($private_file) {
            @chmod($tmp, 0600);
        }
        @rename($tmp, $file_path);
    }

    private function read_index() {
        if (!file_exists($this->index_path)) {
            return array('projects' => array());
        }
        $raw = @file_get_contents($this->index_path);
        $parsed = $raw ? json_decode($raw, true) : null;
        if (!is_array($parsed) || !isset($parsed['projects']) || !is_array($parsed['projects'])) {
            return array('projects' => array());
        }
        return $parsed;
    }

    private function write_index($index) {
        $this->atomic_write($this->index_path, wp_json_encode($index, JSON_PRETTY_PRINT), true);
    }

    public function get_project_count() {
        $index = $this->read_index();
        return count($index['projects']);
    }

    private function normalize_key($val) {
        $trimmed = trim((string) $val);
        $collapsed = preg_replace('/\s+/', ' ', $trimmed);
        if (function_exists('mb_strtolower')) {
            return mb_strtolower((string) $collapsed, 'UTF-8');
        }
        return strtolower((string) $collapsed);
    }

    private function now_ms() {
        return (int) round(microtime(true) * 1000);
    }

    private function uuid_v4() {
        $data = random_bytes(16);
        $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
        $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }

    private function pick_member_color($member_key) {
        $acc = 0;
        $len = strlen($member_key);
        for ($i = 0; $i < $len; $i++) {
            $acc = (($acc * 31) + ord($member_key[$i])) & 0x7fffffff;
        }
        return self::$member_colors[$acc % count(self::$member_colors)];
    }

    private function base64url_encode($str) {
        return rtrim(strtr(base64_encode($str), '+/', '-_'), '=');
    }

    private function base64url_decode($str) {
        $pad = strlen($str) % 4;
        if ($pad > 0) {
            $str .= str_repeat('=', 4 - $pad);
        }
        return base64_decode(strtr($str, '-_', '+/'));
    }

    public function sign_token($project_id, $member_key, $display_name, $pw_ver = 1) {
        $now = $this->now_ms();
        $payload = array(
            'projectId' => $project_id,
            'memberKey' => $member_key,
            'displayName' => $display_name,
            'pwVer' => max(1, (int) $pw_ver),
            'iat' => $now,
            'exp' => $now + (7 * 24 * 3600 * 1000)
        );
        $encoded = $this->base64url_encode(wp_json_encode($payload));
        $sig = $this->base64url_encode(hash_hmac('sha256', $encoded, $this->session_secret, true));
        return $encoded . '.' . $sig;
    }

    public function verify_token($token) {
        if (!$token || !is_string($token)) {
            return null;
        }
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }
        list($encoded, $sig) = $parts;
        $expected = $this->base64url_encode(hash_hmac('sha256', $encoded, $this->session_secret, true));
        if (!hash_equals($expected, $sig)) {
            return null;
        }
        $decoded = json_decode((string) $this->base64url_decode($encoded), true);
        if (!is_array($decoded) || empty($decoded['projectId']) || empty($decoded['memberKey'])) {
            return null;
        }
        if (!empty($decoded['exp']) && $this->now_ms() > (int) $decoded['exp']) {
            return null;
        }
        $index = $this->read_index();
        $pid = $decoded['projectId'];
        if (!isset($index['projects'][$pid])) {
            return null;
        }
        $project = $index['projects'][$pid];
        $current_pw_ver = max(1, (int) ($project['passwordVersion'] ?? 1));
        $token_pw_ver = max(1, (int) ($decoded['pwVer'] ?? 1));
        if ($token_pw_ver !== $current_pw_ver) {
            return null;
        }
        $mkey = $decoded['memberKey'];
        if (!isset($project['members'][$mkey])) {
            return null;
        }
        $member = $project['members'][$mkey];
        if (!empty($member['kicked'])) {
            return null;
        }
        return array(
            'projectId' => $pid,
            'memberKey' => $mkey,
            'member' => $this->sanitize_member($member),
            'project' => $project
        );
    }

    public function sanitize_member($member) {
        return array(
            'memberKey' => $member['memberKey'],
            'displayName' => $member['displayName'],
            'role' => $member['role'],
            'color' => $member['color'],
            'avatar' => $member['avatar'] ?? 'preset:cat',
            'joinedAt' => $member['joinedAt'],
            'lastSeenAt' => $member['lastSeenAt'],
            'kicked' => !empty($member['kicked'])
        );
    }

    private function normalize_published($project) {
        $pub = isset($project['published']) && is_array($project['published']) ? $project['published'] : array();
        return array(
            'isPublished' => !empty($pub['isPublished']),
            'title' => (string) ($pub['title'] ?? $project['name']),
            'description' => (string) ($pub['description'] ?? ''),
            'instructions' => (string) ($pub['instructions'] ?? ''),
            'category' => (string) ($pub['category'] ?? 'Games'),
            'tags' => isset($pub['tags']) && is_array($pub['tags']) ? $pub['tags'] : array(),
            'thumbnail' => $pub['thumbnail'] ?? null,
            'publishedAt' => $pub['publishedAt'] ?? null,
            'updatedAt' => $pub['updatedAt'] ?? null,
            'plays' => (int) ($pub['plays'] ?? 0),
            'likes' => (int) ($pub['likes'] ?? 0),
            'dislikes' => (int) ($pub['dislikes'] ?? 0),
            'stars' => (int) ($pub['stars'] ?? 0),
            'likedBy' => isset($pub['likedBy']) && is_array($pub['likedBy']) ? $pub['likedBy'] : array(),
            'remixes' => (int) ($pub['remixes'] ?? 0),
            'comments' => isset($pub['comments']) && is_array($pub['comments']) ? $pub['comments'] : array()
        );
    }

    private function sanitize_published_summary($project, $include_comments = false) {
        $pub = $this->normalize_published($project);
        $owner_member = $project['members'][$project['ownerMemberKey']] ?? null;
        $out = array(
            'id' => $project['id'],
            'name' => $project['name'],
            'title' => $pub['title'] !== '' ? $pub['title'] : $project['name'],
            'description' => $pub['description'],
            'instructions' => $pub['instructions'],
            'category' => $pub['category'],
            'tags' => $pub['tags'],
            'thumbnail' => $pub['thumbnail'],
            'ownerName' => $project['ownerName'],
            'ownerAvatar' => ($owner_member && !empty($owner_member['avatar'])) ? $owner_member['avatar'] : 'preset:cat',
            'teamId' => $project['teamId'] ?? null,
            'teamName' => $project['teamName'] ?? null,
            'teamIcon' => $project['teamIcon'] ?? null,
            'remixedFrom' => $project['remixedFrom'] ?? null,
            'allowNonScratch' => !empty($project['allowNonScratch']),
            'publishedAt' => $pub['publishedAt'] ?? $project['updatedAt'],
            'updatedAt' => $pub['updatedAt'] ?? $project['updatedAt'],
            'plays' => $pub['plays'],
            'likes' => $pub['likes'],
            'dislikes' => $pub['dislikes'],
            'stars' => $pub['stars'],
            'remixes' => $pub['remixes'],
            'commentsCount' => count($pub['comments'])
        );
        if ($include_comments) {
            $out['comments'] = array_slice($pub['comments'], -100);
        }
        return $out;
    }

    public function sanitize_project_for_client($project, $requester_role) {
        $members = array();
        foreach ($project['members'] as $m) {
            if (empty($m['kicked'])) {
                $members[] = $this->sanitize_member($m);
            }
        }
        $pub = $this->normalize_published($project);
        $base = array(
            'id' => $project['id'],
            'name' => $project['name'],
            'ownerName' => $project['ownerName'],
            'defaultRole' => $project['defaultRole'],
            'allowNonScratch' => !empty($project['allowNonScratch']),
            'allowChat' => !empty($project['allowChat']),
            'revision' => (int) $project['revision'],
            'createdAt' => $project['createdAt'],
            'updatedAt' => $project['updatedAt'],
            'teamId' => $project['teamId'] ?? null,
            'teamName' => $project['teamName'] ?? null,
            'teamIcon' => $project['teamIcon'] ?? null,
            'teamInviteCode' => ($requester_role === 'owner' ? ($project['teamInviteCode'] ?? null) : null),
            'remixedFrom' => $project['remixedFrom'] ?? null,
            'published' => array(
                'isPublished' => $pub['isPublished'],
                'title' => $pub['title'],
                'description' => $pub['description'],
                'instructions' => $pub['instructions'],
                'category' => $pub['category'],
                'tags' => $pub['tags'],
                'thumbnail' => $pub['thumbnail'],
                'publishedAt' => $pub['publishedAt'],
                'updatedAt' => $pub['updatedAt'],
                'plays' => $pub['plays'],
                'likes' => $pub['likes'],
                'remixes' => $pub['remixes'],
                'commentsCount' => count($pub['comments'])
            ),
            'members' => $members
        );
        if ($requester_role === 'owner') {
            $invites = array();
            foreach ($project['invites'] as $inv) {
                if (empty($inv['revoked'])) {
                    $invites[] = array(
                        'code' => $inv['code'],
                        'role' => $inv['role'],
                        'createdAt' => $inv['createdAt'],
                        'expiresAt' => $inv['expiresAt'],
                        'maxUses' => $inv['maxUses'],
                        'uses' => (int) $inv['uses'],
                        'createdBy' => $inv['createdBy'],
                        'isTeamInvite' => !empty($inv['isTeamInvite'])
                    );
                }
            }
            $base['invites'] = $invites;
        }
        return $base;
    }

    private function create_starter_project_json() {
        return array(
            'targets' => array(
                array(
                    'isStage' => true,
                    'name' => 'Stage',
                    'variables' => array(
                        '`jEk@4|i[#Fk?(8x)AV.-my variable' => array('my variable', 0)
                    ),
                    'lists' => new stdClass(),
                    'broadcasts' => new stdClass(),
                    'blocks' => new stdClass(),
                    'comments' => new stdClass(),
                    'currentCostume' => 0,
                    'costumes' => array(
                        array(
                            'name' => 'backdrop1',
                            'dataFormat' => 'svg',
                            'assetId' => $this->stage_md5,
                            'md5ext' => $this->stage_md5ext,
                            'rotationCenterX' => 240,
                            'rotationCenterY' => 180
                        )
                    ),
                    'sounds' => array(),
                    'volume' => 100,
                    'layerOrder' => 0,
                    'tempo' => 60,
                    'videoTransparency' => 50,
                    'videoState' => 'on',
                    'textToSpeechLanguage' => null
                ),
                array(
                    'isStage' => false,
                    'name' => 'Sprite1',
                    'variables' => new stdClass(),
                    'lists' => new stdClass(),
                    'broadcasts' => new stdClass(),
                    'blocks' => new stdClass(),
                    'comments' => new stdClass(),
                    'currentCostume' => 0,
                    'costumes' => array(
                        array(
                            'name' => 'costume1',
                            'bitmapResolution' => 1,
                            'dataFormat' => 'svg',
                            'assetId' => $this->mascot_md5,
                            'md5ext' => $this->mascot_md5ext,
                            'rotationCenterX' => 48,
                            'rotationCenterY' => 48
                        )
                    ),
                    'sounds' => array(),
                    'volume' => 100,
                    'layerOrder' => 1,
                    'visible' => true,
                    'x' => 0,
                    'y' => 0,
                    'size' => 100,
                    'direction' => 90,
                    'draggable' => false,
                    'rotationStyle' => 'all around'
                )
            ),
            'monitors' => array(),
            'extensions' => array(),
            'extensionURLs' => array(),
            'meta' => array(
                'semver' => '3.0.0',
                'vm' => '0.2.0',
                'agent' => 'MultiScratch'
            )
        );
    }

    private function get_project_json_path($project_id) {
        return $this->projects_dir . '/' . $project_id . '/project.json';
    }

    private function get_room_json_path($project_id) {
        return $this->projects_dir . '/' . $project_id . '/room.json';
    }

    private function get_live_json_path($project_id) {
        return $this->projects_dir . '/' . $project_id . '/live.json';
    }

    private function get_live_lock_path($project_id) {
        return $this->projects_dir . '/' . $project_id . '/.live.lock';
    }

    private function with_live_lock($project_id, $callback) {
        $lock_path = $this->get_live_lock_path($project_id);
        $dir = dirname($lock_path);
        if (!is_dir($dir)) {
            wp_mkdir_p($dir);
        }
        $fp = fopen($lock_path, 'c+');
        if (!$fp) {
            return $callback();
        }
        try {
            if (!flock($fp, LOCK_EX)) {
                return $callback();
            }
            return $callback();
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    private function read_live_unlocked($project_id) {
        $path = $this->get_live_json_path($project_id);
        if (!file_exists($path)) {
            return array('cursors' => array(), 'drags' => array());
        }
        $parsed = json_decode((string) @file_get_contents($path), true);
        if (!is_array($parsed)) {
            return array('cursors' => array(), 'drags' => array());
        }
        return array(
            'cursors' => isset($parsed['cursors']) && is_array($parsed['cursors']) ? $parsed['cursors'] : array(),
            'drags' => isset($parsed['drags']) && is_array($parsed['drags']) ? $parsed['drags'] : array()
        );
    }

    private function write_live_unlocked($project_id, $live) {
        $this->atomic_write($this->get_live_json_path($project_id), wp_json_encode($live));
    }

    private function prune_live_unlocked(&$live, $active_clients = null) {
        $now = $this->now_ms();
        if (!isset($live['cursors']) || !is_array($live['cursors'])) {
            $live['cursors'] = array();
        }
        if (!isset($live['drags']) || !is_array($live['drags'])) {
            $live['drags'] = array();
        }
        $cursor_cutoff = $now - 12000;
        foreach ($live['cursors'] as $cid => $entry) {
            $inactive = is_array($active_clients) && !isset($active_clients[$cid]);
            if ($inactive || (($entry['cursor']['at'] ?? 0) < $cursor_cutoff)) {
                unset($live['cursors'][$cid]);
            }
        }
        $drag_cutoff = $now - 10000;
        $end_drag_cutoff = $now - 3000;
        foreach ($live['drags'] as $cid => $entry) {
            $inactive = is_array($active_clients) && !isset($active_clients[$cid]);
            $at = (int) ($entry['drag']['at'] ?? 0);
            $phase = $entry['drag']['phase'] ?? '';
            if ($inactive || $at < $drag_cutoff || ($phase === 'end' && $at < $end_drag_cutoff)) {
                unset($live['drags'][$cid]);
            }
        }
    }

    private function is_valid_role($role, $allow_owner = false) {
        if ($allow_owner && $role === 'owner') {
            return true;
        }
        return in_array($role, array('editor', 'tester', 'viewer'), true);
    }

    private function upsert_member(&$project, $display_name, $assigned_role = null, $avatar = null) {
        $trimmed = trim((string) $display_name);
        if ($trimmed === '' || strlen($trimmed) > 32) {
            throw new MultiScratch_Store_Exception(400, 'Display name must be between 1 and 32 characters.', 'INVALID_DISPLAY_NAME');
        }
        $member_key = $this->normalize_key($trimmed);
        $now = $this->now_ms();
        $clean_avatar = $this->sanitize_avatar($avatar);
        if (isset($project['members'][$member_key])) {
            $existing = &$project['members'][$member_key];
            if (!empty($existing['kicked'])) {
                throw new MultiScratch_Store_Exception(403, 'You have been removed from this project by the owner.', 'MEMBER_KICKED');
            }
            $existing['displayName'] = $trimmed;
            $existing['lastSeenAt'] = $now;
            if ($clean_avatar !== null) {
                $existing['avatar'] = $clean_avatar;
            }
            if ($assigned_role && $existing['role'] !== 'owner') {
                $existing['role'] = $assigned_role;
            }
            return $existing;
        }

        $role = ($assigned_role && $this->is_valid_role($assigned_role, true)) ? $assigned_role : $project['defaultRole'];
        $created = array(
            'memberKey' => $member_key,
            'displayName' => $trimmed,
            'role' => $role,
            'color' => $this->pick_member_color($member_key),
            'avatar' => $clean_avatar ?? 'preset:cat',
            'joinedAt' => $now,
            'lastSeenAt' => $now,
            'kicked' => false
        );
        $project['members'][$member_key] = $created;
        return $created;
    }

    private function ensure_json_object($value) {
        if ($value === null) {
            return new stdClass();
        }
        if (is_array($value) && count($value) === 0) {
            return new stdClass();
        }
        if (!is_array($value) && !is_object($value)) {
            return new stdClass();
        }
        return $value;
    }

    private static function is_allowed_extension_url($url) {
        if (!is_string($url)) {
            return false;
        }
        $trimmed = trim($url);
        if ($trimmed === '' || strlen($trimmed) > 512) {
            return false;
        }
        $parts = @parse_url($trimmed);
        if (!is_array($parts)) {
            return false;
        }
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        if ($scheme !== 'https' || $host === '' || !empty($parts['user']) || !empty($parts['pass']) || isset($parts['port'])) {
            return false;
        }
        $allowed_hosts = array(
            'extensions.turbowarp.org',
            'extensions.penguinmod.com',
            'xcratch.github.io',
            'yokobond.github.io',
            'microbit-more.github.io',
            'tfabworks.github.io',
            'champierre.github.io'
        );
        if (in_array($host, $allowed_hosts, true)) {
            return true;
        }
        if ($host === 'raw.githubusercontent.com') {
            $path = (string) ($parts['path'] ?? '');
            return strpos($path, '/xcratch/') === 0 || strpos($path, '/PenguinMod/') === 0;
        }
        return false;
    }

    private function validate_extension_urls_policy($urls, $allow_non_scratch) {
        $normalized = $this->normalize_extension_urls($urls, false);
        if (empty($normalized)) {
            return array();
        }
        if (!$allow_non_scratch) {
            throw new MultiScratch_Store_Exception(
                403,
                'Non-Scratch extensions are disabled for this project.',
                'NON_SCRATCH_DISABLED'
            );
        }
        foreach ($normalized as $pair) {
            if (!self::is_allowed_extension_url($pair[1])) {
                throw new MultiScratch_Store_Exception(
                    400,
                    'Extension URL host is not on the MultiScratch allowlist (TurboWarp, PenguinMod, Xcratch).',
                    'DISALLOWED_EXTENSION_URL'
                );
            }
        }
        return $normalized;
    }

    private function normalize_extension_urls($value, $strip_disallowed = true) {
        if (!is_array($value)) {
            return array();
        }
        $out = array();
        $is_list = (array_keys($value) === range(0, count($value) - 1));
        if ($is_list) {
            foreach ($value as $pair) {
                if (is_array($pair) && isset($pair[0], $pair[1]) && is_string($pair[0]) && is_string($pair[1])) {
                    if (!$strip_disallowed || self::is_allowed_extension_url($pair[1])) {
                        $out[] = array($pair[0], $pair[1]);
                    }
                }
            }
            return $out;
        }
        foreach ($value as $id => $url) {
            if (is_string($id) && is_string($url)) {
                if (!$strip_disallowed || self::is_allowed_extension_url($url)) {
                    $out[] = array($id, $url);
                }
            }
        }
        return $out;
    }

    private function normalize_scratch_target($target) {
        if (!is_array($target)) {
            return $target;
        }
        foreach (array('variables', 'lists', 'broadcasts', 'blocks', 'comments') as $field) {
            $target[$field] = $this->ensure_json_object($target[$field] ?? null);
        }
        $target['costumes'] = isset($target['costumes']) && is_array($target['costumes']) ? array_values($target['costumes']) : array();
        $target['sounds'] = isset($target['sounds']) && is_array($target['sounds']) ? array_values($target['sounds']) : array();
        if (is_array($target['blocks'])) {
            foreach ($target['blocks'] as $bid => $block) {
                if (is_array($block) && array_key_exists('opcode', $block)) {
                    $block['inputs'] = $this->ensure_json_object($block['inputs'] ?? null);
                    $block['fields'] = $this->ensure_json_object($block['fields'] ?? null);
                    if (array_key_exists('mutation', $block)) {
                        $block['mutation'] = $this->ensure_json_object($block['mutation']);
                    }
                    $target['blocks'][$bid] = $block;
                }
            }
        }
        return $target;
    }

    private function normalize_scratch_project($project_json, $allow_non_scratch = true) {
        if (!is_array($project_json)) {
            return $project_json;
        }
        if (isset($project_json['targets']) && is_array($project_json['targets'])) {
            $normalized_targets = array();
            foreach ($project_json['targets'] as $target) {
                $normalized_targets[] = $this->normalize_scratch_target($target);
            }
            $project_json['targets'] = $normalized_targets;
        }
        if (isset($project_json['monitors']) && is_array($project_json['monitors'])) {
            $normalized_monitors = array();
            foreach ($project_json['monitors'] as $monitor) {
                if (is_array($monitor)) {
                    $monitor['params'] = $this->ensure_json_object($monitor['params'] ?? null);
                }
                $normalized_monitors[] = $monitor;
            }
            $project_json['monitors'] = $normalized_monitors;
        }
        if (isset($project_json['extensions']) && is_array($project_json['extensions'])) {
            $project_json['extensions'] = array_values($project_json['extensions']);
        }
        if (!$allow_non_scratch) {
            $project_json['extensionURLs'] = array();
        } elseif (array_key_exists('extensionURLs', $project_json)) {
            $project_json['extensionURLs'] = $this->normalize_extension_urls($project_json['extensionURLs'], true);
        } else {
            $project_json['extensionURLs'] = array();
        }
        if (array_key_exists('meta', $project_json)) {
            $project_json['meta'] = $this->ensure_json_object($project_json['meta']);
        }
        return $project_json;
    }

    private function normalize_scratch_patch($patch) {
        if (!is_array($patch)) {
            return $patch;
        }
        if (isset($patch['changedTargets']) && is_array($patch['changedTargets'])) {
            $normalized_targets = array();
            foreach ($patch['changedTargets'] as $target) {
                $normalized_targets[] = $this->normalize_scratch_target($target);
            }
            $patch['changedTargets'] = $normalized_targets;
        }
        if (isset($patch['monitors']) && is_array($patch['monitors'])) {
            $normalized_monitors = array();
            foreach ($patch['monitors'] as $monitor) {
                if (is_array($monitor)) {
                    $monitor['params'] = $this->ensure_json_object($monitor['params'] ?? null);
                }
                $normalized_monitors[] = $monitor;
            }
            $patch['monitors'] = $normalized_monitors;
        }
        if (isset($patch['extensions']) && is_array($patch['extensions'])) {
            $patch['extensions'] = array_values($patch['extensions']);
        }
        if (array_key_exists('extensionURLs', $patch)) {
            $patch['extensionURLs'] = $this->normalize_extension_urls($patch['extensionURLs'], false);
        }
        return $patch;
    }

    private function extract_and_validate_sb3($raw_bytes) {
        if (!class_exists('ZipArchive')) {
            throw new MultiScratch_Store_Exception(500, 'PHP ZipArchive extension is required on the server.', 'NO_ZIP');
        }
        $max_sb3_bytes = 25 * 1024 * 1024; // 25 MB
        $max_uncompressed_bytes = 50 * 1024 * 1024; // 50 MB
        $max_entries = 500;
        if (!is_string($raw_bytes) || strlen($raw_bytes) === 0) {
            throw new MultiScratch_Store_Exception(400, 'Empty .sb3 payload.', 'INVALID_SB3');
        }
        if (strlen($raw_bytes) > $max_sb3_bytes) {
            throw new MultiScratch_Store_Exception(413, 'Uploaded .sb3 exceeds 25 MB limit.', 'SB3_TOO_LARGE');
        }
        $tmp = $this->root_dir . '/sb3-' . bin2hex(random_bytes(6)) . '.tmp';
        @file_put_contents($tmp, $raw_bytes);
        $zip = new ZipArchive();
        if ($zip->open($tmp) !== true) {
            @unlink($tmp);
            throw new MultiScratch_Store_Exception(400, 'Invalid .sb3 file (not a valid zip archive).', 'INVALID_SB3');
        }
        try {
            if ($zip->numFiles > $max_entries) {
                throw new MultiScratch_Store_Exception(400, 'Invalid .sb3 archive (too many files).', 'INVALID_SB3');
            }
            $total_uncompressed = 0;
            for ($j = 0; $j < $zip->numFiles; $j++) {
                $stat = $zip->statIndex($j);
                if (is_array($stat) && isset($stat['size'])) {
                    $total_uncompressed += (int) $stat['size'];
                    if ($total_uncompressed > $max_uncompressed_bytes) {
                        throw new MultiScratch_Store_Exception(413, 'Uncompressed .sb3 exceeds 50 MB safety limit.', 'SB3_TOO_LARGE');
                    }
                }
            }
            $project_raw = $zip->getFromName('project.json');
            if ($project_raw === false) {
                throw new MultiScratch_Store_Exception(400, 'Invalid .sb3 file (missing project.json).', 'INVALID_SB3');
            }
            $project_json = json_decode($project_raw, true);
            if (!is_array($project_json) || empty($project_json['targets']) || !is_array($project_json['targets'])) {
                throw new MultiScratch_Store_Exception(400, 'Invalid .sb3 file (missing Scratch targets).', 'INVALID_SB3');
            }
            $assets = array();
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if (!$name || $name === 'project.json' || substr($name, -1) === '/') {
                    continue;
                }
                $base = basename($name);
                if (!preg_match('/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/i', $base)) {
                    continue;
                }
                $data = $zip->getFromIndex($i);
                if ($data !== false) {
                    $assets[] = array('md5ext' => $base, 'data' => $data);
                }
            }
            $project_json = $this->normalize_scratch_project($project_json, true);
            return array('projectJson' => $project_json, 'assets' => $assets);
        } finally {
            $zip->close();
            @unlink($tmp);
        }
    }

    private static function is_allowed_asset_ext($ext) {
        return in_array(
            strtolower((string) $ext),
            array('png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'wav', 'mp3', 'ogg', 'm4a', 'aac', 'flac'),
            true
        );
    }

    public function save_asset($md5ext, $raw_bytes) {
        $base = basename((string) $md5ext);
        if (!preg_match('/^([a-f0-9]{32})\.([a-z0-9]{1,8})$/i', $base, $m)) {
            throw new MultiScratch_Store_Exception(400, 'Invalid asset filename.', 'INVALID_ASSET_NAME');
        }
        $expected_md5 = strtolower($m[1]);
        $ext = strtolower($m[2]);
        if (!self::is_allowed_asset_ext($ext)) {
            throw new MultiScratch_Store_Exception(400, 'Unsupported asset file extension. Only image and audio files are allowed.', 'INVALID_ASSET_TYPE');
        }
        $max_asset_bytes = 10 * 1024 * 1024; // 10 MB
        if (!is_string($raw_bytes) || strlen($raw_bytes) === 0 || strlen($raw_bytes) > $max_asset_bytes) {
            throw new MultiScratch_Store_Exception(400, 'Asset must be between 1 byte and 10 MB.', 'INVALID_ASSET_SIZE');
        }
        if (strtolower(md5($raw_bytes)) !== $expected_md5) {
            throw new MultiScratch_Store_Exception(400, 'Asset content does not match its MD5 filename.', 'ASSET_HASH_MISMATCH');
        }
        $canonical = $expected_md5 . '.' . $ext;
        $path = $this->assets_dir . '/' . $canonical;
        if (!file_exists($path)) {
            $this->atomic_write($path, $raw_bytes);
        }
        return $canonical;
    }

    public function get_asset_path($md5ext) {
        $base = basename((string) $md5ext);
        if (!preg_match('/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/i', $base)) {
            throw new MultiScratch_Store_Exception(400, 'Invalid asset filename.', 'INVALID_ASSET_NAME');
        }
        $path = $this->assets_dir . '/' . $base;
        return file_exists($path) ? $path : null;
    }

    public function create_project($params) {
        $name = trim((string) ($params['name'] ?? ''));
        $password = (string) ($params['password'] ?? '');
        $owner_name = trim((string) ($params['ownerName'] ?? ''));
        $default_role = (string) ($params['defaultRole'] ?? 'editor');
        $allow_non_scratch = !empty($params['allowNonScratch']);
        $allow_chat = !empty($params['allowChat']);
        $owner_pin = trim((string) ($params['ownerPin'] ?? ''));
        $owner_avatar = $params['ownerAvatar'] ?? null;
        $team = isset($params['team']) && is_array($params['team']) ? $params['team'] : null;
        $remixed_from = isset($params['remixedFrom']) && is_array($params['remixedFrom']) ? $params['remixedFrom'] : null;
        $sb3_bytes = $params['initialSb3Bytes'] ?? null;

        if ($name === '' || strlen($name) > 64) {
            throw new MultiScratch_Store_Exception(400, 'Project name must be 1 to 64 characters.', 'INVALID_NAME');
        }
        MultiScratch_Safety_Filter::assert_safe_text($name, 'Project name');
        if (strlen($password) < 6 || strlen($password) > 128) {
            throw new MultiScratch_Store_Exception(400, 'Project password must be 6 to 128 characters.', 'INVALID_PASSWORD');
        }
        if ($owner_name === '' || strlen($owner_name) > 32) {
            throw new MultiScratch_Store_Exception(400, 'Your name must be 1 to 32 characters.', 'INVALID_OWNER_NAME');
        }
        MultiScratch_Safety_Filter::assert_safe_text($owner_name, 'Your name');
        if (!$this->is_valid_role($default_role, false)) {
            throw new MultiScratch_Store_Exception(400, 'Default role must be editor, tester, or viewer.', 'INVALID_ROLE');
        }

        if ($owner_pin === '') {
            $owner_pin = (string) random_int(100000, 999999);
        } elseif (strlen($owner_pin) < 6 || strlen($owner_pin) > 64) {
            throw new MultiScratch_Store_Exception(400, 'Owner PIN must be 6 to 64 characters.', 'INVALID_PIN');
        }

        $extracted = null;
        if ($sb3_bytes !== null && $sb3_bytes !== '') {
            $extracted = $this->extract_and_validate_sb3($sb3_bytes);
            if (!empty($extracted['projectJson']['extensionURLs'])) {
                $extracted['projectJson']['extensionURLs'] = $this->validate_extension_urls_policy(
                    $extracted['projectJson']['extensionURLs'],
                    $allow_non_scratch
                );
            }
            foreach ($extracted['assets'] as $asset) {
                $this->save_asset($asset['md5ext'], $asset['data']);
            }
        }

        return $this->with_lock(function () use ($name, $password, $owner_name, $default_role, $allow_non_scratch, $allow_chat, $owner_pin, $owner_avatar, $team, $remixed_from, $extracted) {
            $index = $this->read_index();
            $name_key = $this->normalize_key($name);
            foreach ($index['projects'] as $existing) {
                if ($existing['nameKey'] === $name_key) {
                    throw new MultiScratch_Store_Exception(409, 'A project with that name already exists. Choose a different name or join it.', 'NAME_TAKEN');
                }
            }

            $id = $this->uuid_v4();
            $now = $this->now_ms();
            $owner_token = bin2hex(random_bytes(24));
            $owner_key = $this->normalize_key($owner_name);

            $safe_remix = null;
            if ($remixed_from) {
                $safe_remix = array(
                    'kind' => ($remixed_from['kind'] ?? 'space') === 'scratch' ? 'scratch' : 'space',
                    'id' => substr((string) ($remixed_from['id'] ?? ''), 0, 64),
                    'title' => substr((string) ($remixed_from['title'] ?? 'Original Project'), 0, 80),
                    'author' => substr((string) ($remixed_from['author'] ?? 'Creator'), 0, 48)
                );
            }

            $team_invite_code = null;
            $invites = array();
            if ($team && !empty($team['id'])) {
                $team_invite_code = strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $this->base64url_encode(random_bytes(6))), 0, 8));
                if (strlen($team_invite_code) < 6) {
                    $team_invite_code = strtoupper(bin2hex(random_bytes(4)));
                }
                $invites[] = array(
                    'code' => $team_invite_code,
                    'role' => $default_role !== '' ? $default_role : 'editor',
                    'createdAt' => $now,
                    'expiresAt' => null,
                    'maxUses' => null,
                    'uses' => 0,
                    'revoked' => false,
                    'createdBy' => $owner_name,
                    'isTeamInvite' => true
                );
            }

            $project = array(
                'id' => $id,
                'name' => $name,
                'nameKey' => $name_key,
                'passwordHash' => password_hash($password, PASSWORD_DEFAULT),
                'ownerPinHash' => password_hash($owner_pin, PASSWORD_DEFAULT),
                'ownerTokenHash' => hash('sha256', $owner_token),
                'ownerName' => $owner_name,
                'ownerMemberKey' => $owner_key,
                'defaultRole' => $default_role,
                'allowNonScratch' => $allow_non_scratch,
                'allowChat' => $allow_chat,
                'passwordVersion' => 1,
                'teamId' => $team['id'] ?? null,
                'teamName' => $team['name'] ?? null,
                'teamIcon' => $team['icon'] ?? null,
                'teamInviteCode' => $team_invite_code,
                'remixedFrom' => $safe_remix,
                'published' => array(
                    'isPublished' => false,
                    'title' => $name,
                    'description' => '',
                    'instructions' => '',
                    'category' => 'Games',
                    'tags' => array(),
                    'thumbnail' => null,
                    'publishedAt' => null,
                    'updatedAt' => null,
                    'plays' => 0,
                    'likes' => 0,
                    'likedBy' => array(),
                    'remixes' => 0,
                    'comments' => array()
                ),
                'members' => array(),
                'invites' => $invites,
                'revision' => 1,
                'createdAt' => $now,
                'updatedAt' => $now
            );

            $owner_member = $this->upsert_member($project, $owner_name, 'owner', $owner_avatar);
            if ($team && !empty($team['members']) && is_array($team['members'])) {
                foreach ($team['members'] as $tm) {
                    if (empty($tm['displayName'])) {
                        continue;
                    }
                    $tkey = $this->normalize_key($tm['displayName']);
                    if ($tkey === '' || $tkey === $owner_member['memberKey']) {
                        continue;
                    }
                    $this->upsert_member($project, $tm['displayName'], $default_role !== '' ? $default_role : 'editor', $tm['avatar'] ?? null);
                }
            }

            $index['projects'][$id] = $project;

            $project_json = $extracted ? $extracted['projectJson'] : $this->create_starter_project_json();
            $this->atomic_write($this->get_project_json_path($id), wp_json_encode($project_json));
            $this->write_index($index);

            $token = $this->sign_token($id, $owner_member['memberKey'], $owner_member['displayName'], 1);
            return array(
                'token' => $token,
                'ownerToken' => $owner_token,
                'ownerPin' => $owner_pin,
                'project' => $this->sanitize_project_for_client($project, 'owner'),
                'member' => $this->sanitize_member($owner_member)
            );
        });
    }

    public function join_with_password($params) {
        $project_name = (string) ($params['projectName'] ?? '');
        $password = (string) ($params['password'] ?? '');
        $display_name = (string) ($params['displayName'] ?? '');
        $avatar = $params['avatar'] ?? null;
        $owner_pin = trim((string) ($params['ownerPin'] ?? ''));
        $owner_token = (string) ($params['ownerToken'] ?? '');

        return $this->with_lock(function () use ($project_name, $password, $display_name, $avatar, $owner_pin, $owner_token) {
            $index = $this->read_index();
            $name_key = $this->normalize_key($project_name);
            $found_id = null;
            foreach ($index['projects'] as $pid => $p) {
                if ($p['nameKey'] === $name_key) {
                    $found_id = $pid;
                    break;
                }
            }
            if ($found_id === null) {
                throw new MultiScratch_Store_Exception(401, 'Invalid project name or password.', 'AUTH_FAILED');
            }
            $project = &$index['projects'][$found_id];
            $password_ok = $password !== '' && password_verify($password, $project['passwordHash']);
            $pin_ok = $owner_pin !== '' && password_verify($owner_pin, $project['ownerPinHash']);
            $token_ok = $owner_token !== '' && hash_equals($project['ownerTokenHash'], hash('sha256', $owner_token));

            if (!$password_ok) {
                throw new MultiScratch_Store_Exception(401, 'Invalid project name or password.', 'AUTH_FAILED');
            }

            $member_key = $this->normalize_key($display_name);
            if ($member_key === '') {
                throw new MultiScratch_Store_Exception(400, 'Display name is required.', 'INVALID_DISPLAY_NAME');
            }
            MultiScratch_Safety_Filter::assert_safe_text($display_name, 'Display name');
            $existing = $project['members'][$member_key] ?? null;
            if ($existing && !empty($existing['kicked']) && !$pin_ok && !$token_ok) {
                throw new MultiScratch_Store_Exception(403, 'You have been removed from this project by the owner.', 'MEMBER_KICKED');
            }

            $is_claiming_owner = ($member_key === ($project['ownerMemberKey'] ?? '')) || ($existing && ($existing['role'] ?? '') === 'owner');
            if ($is_claiming_owner && !$pin_ok && !$token_ok) {
                throw new MultiScratch_Store_Exception(
                    403,
                    'Owner PIN or owner session is required to sign in as the project owner.',
                    'OWNER_PIN_REQUIRED'
                );
            }

            if ($pin_ok || ($token_ok && $member_key === $project['ownerMemberKey'])) {
                $role = 'owner';
                if (isset($project['members'][$member_key])) {
                    $project['members'][$member_key]['kicked'] = false;
                }
            } elseif ($existing) {
                $role = $existing['role'];
            } else {
                $role = $project['defaultRole'];
            }

            $member = $this->upsert_member($project, $display_name, $role, $avatar);
            $this->write_index($index);

            return array(
                'token' => $this->sign_token($project['id'], $member['memberKey'], $member['displayName'], (int) ($project['passwordVersion'] ?? 1)),
                'project' => $this->sanitize_project_for_client($project, $member['role']),
                'member' => $this->sanitize_member($member)
            );
        });
    }

    public function get_invite_preview($code) {
        $norm = strtoupper(trim((string) $code));
        $index = $this->read_index();
        $now = $this->now_ms();
        foreach ($index['projects'] as $project) {
            foreach ($project['invites'] as $inv) {
                if ($inv['code'] === $norm) {
                    $expired = !empty($inv['expiresAt']) && $now > $inv['expiresAt'];
                    $exhausted = !empty($inv['maxUses']) && $inv['uses'] >= $inv['maxUses'];
                    $revoked = !empty($inv['revoked']);
                    return array(
                        'code' => $inv['code'],
                        'projectId' => $project['id'],
                        'projectName' => $project['name'],
                        'ownerName' => $project['ownerName'],
                        'role' => $inv['role'],
                        'valid' => !$revoked && !$expired && !$exhausted,
                        'reason' => $revoked ? 'revoked' : ($expired ? 'expired' : ($exhausted ? 'max_uses_reached' : null))
                    );
                }
            }
        }
        throw new MultiScratch_Store_Exception(404, 'Invite link not found.', 'INVITE_NOT_FOUND');
    }

    public function join_with_invite($code, $display_name, $avatar = null) {
        $norm = strtoupper(trim((string) $code));
        return $this->with_lock(function () use ($norm, $display_name, $avatar) {
            $index = $this->read_index();
            $target_pid = null;
            $target_inv_idx = null;
            foreach ($index['projects'] as $pid => $p) {
                foreach ($p['invites'] as $idx => $inv) {
                    if ($inv['code'] === $norm) {
                        $target_pid = $pid;
                        $target_inv_idx = $idx;
                        break 2;
                    }
                }
            }
            if ($target_pid === null) {
                throw new MultiScratch_Store_Exception(404, 'Invite link not found.', 'INVITE_NOT_FOUND');
            }
            $project = &$index['projects'][$target_pid];
            $inv = &$project['invites'][$target_inv_idx];
            if (!empty($inv['revoked'])) {
                throw new MultiScratch_Store_Exception(410, 'This invite link has been revoked.', 'INVITE_REVOKED');
            }
            if (!empty($inv['expiresAt']) && $this->now_ms() > $inv['expiresAt']) {
                throw new MultiScratch_Store_Exception(410, 'This invite link has expired.', 'INVITE_EXPIRED');
            }
            if (!empty($inv['maxUses']) && $inv['uses'] >= $inv['maxUses']) {
                throw new MultiScratch_Store_Exception(410, 'This invite link has reached its maximum uses.', 'INVITE_EXHAUSTED');
            }

            $member_key = $this->normalize_key($display_name);
            if ($member_key === '') {
                throw new MultiScratch_Store_Exception(400, 'Display name is required.', 'INVALID_DISPLAY_NAME');
            }
            MultiScratch_Safety_Filter::assert_safe_text($display_name, 'Display name');
            $existing = $project['members'][$member_key] ?? null;
            if ($member_key === ($project['ownerMemberKey'] ?? '') || ($existing && ($existing['role'] ?? '') === 'owner')) {
                throw new MultiScratch_Store_Exception(
                    403,
                    'The project owner name is reserved. Join with a different display name or sign in with the Owner PIN.',
                    'OWNER_NAME_RESERVED'
                );
            }
            $role = $inv['role'];

            $member = $this->upsert_member($project, $display_name, $role, $avatar);
            $inv['uses'] = (int) $inv['uses'] + 1;
            $this->write_index($index);

            return array(
                'token' => $this->sign_token($project['id'], $member['memberKey'], $member['displayName'], (int) ($project['passwordVersion'] ?? 1)),
                'project' => $this->sanitize_project_for_client($project, $member['role']),
                'member' => $this->sanitize_member($member)
            );
        });
    }

    public function create_invite($project_id, $params) {
        $role = (string) ($params['role'] ?? 'editor');
        if (!$this->is_valid_role($role, false)) {
            throw new MultiScratch_Store_Exception(400, 'Invite role must be editor, tester, or viewer.', 'INVALID_ROLE');
        }
        return $this->with_lock(function () use ($project_id, $params, $role) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $code = strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $this->base64url_encode(random_bytes(6))), 0, 8));
            if (strlen($code) < 6) {
                $code = strtoupper(bin2hex(random_bytes(4)));
            }
            $now = $this->now_ms();
            $max_uses = !empty($params['maxUses']) ? max(1, (int) $params['maxUses']) : null;
            $expires_at = !empty($params['expiresInHours']) ? ($now + max(1, (float) $params['expiresInHours']) * 3600 * 1000) : null;

            $invite = array(
                'code' => $code,
                'role' => $role,
                'createdAt' => $now,
                'expiresAt' => $expires_at,
                'maxUses' => $max_uses,
                'uses' => 0,
                'revoked' => false,
                'createdBy' => (string) ($params['createdBy'] ?? $index['projects'][$project_id]['ownerName'])
            );
            $index['projects'][$project_id]['invites'][] = $invite;
            $this->write_index($index);
            return $invite;
        });
    }

    public function revoke_invite($project_id, $code) {
        $norm = strtoupper(trim((string) $code));
        return $this->with_lock(function () use ($project_id, $norm) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            foreach ($project['invites'] as &$inv) {
                if ($inv['code'] === $norm && empty($inv['revoked'])) {
                    $inv['revoked'] = true;
                    $this->write_index($index);
                    return $inv;
                }
            }
            throw new MultiScratch_Store_Exception(404, 'Invite not found.', 'INVITE_NOT_FOUND');
        });
    }

    public function set_member_role($project_id, $target_member_key, $new_role) {
        if (!$this->is_valid_role($new_role, false)) {
            throw new MultiScratch_Store_Exception(400, 'Role must be editor, tester, or viewer.', 'INVALID_ROLE');
        }
        $key = $this->normalize_key($target_member_key);
        return $this->with_lock(function () use ($project_id, $key, $new_role) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            if (!isset($project['members'][$key]) || !empty($project['members'][$key]['kicked'])) {
                throw new MultiScratch_Store_Exception(404, 'Member not found.', 'MEMBER_NOT_FOUND');
            }
            if ($project['members'][$key]['role'] === 'owner') {
                throw new MultiScratch_Store_Exception(400, 'Cannot change the owner role.', 'CANNOT_DEMOTE_OWNER');
            }
            $project['members'][$key]['role'] = $new_role;
            $this->write_index($index);
            $updated = $this->sanitize_member($project['members'][$key]);
            $this->append_room_event_unlocked($project_id, array(
                'type' => 'member:role-updated',
                'memberKey' => $key,
                'newRole' => $new_role,
                'activityEntry' => $this->make_activity_entry($updated['displayName'] . "'s role changed to " . $new_role, $project['ownerName'])
            ));
            return $updated;
        });
    }

    public function kick_member($project_id, $target_member_key) {
        $key = $this->normalize_key($target_member_key);
        return $this->with_lock(function () use ($project_id, $key) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            if (!isset($project['members'][$key])) {
                throw new MultiScratch_Store_Exception(404, 'Member not found.', 'MEMBER_NOT_FOUND');
            }
            if ($project['members'][$key]['role'] === 'owner') {
                throw new MultiScratch_Store_Exception(400, 'Cannot kick the project owner.', 'CANNOT_KICK_OWNER');
            }
            $project['members'][$key]['kicked'] = true;
            $this->write_index($index);
            $removed = $this->sanitize_member($project['members'][$key]);
            $this->append_room_event_unlocked($project_id, array(
                'type' => 'member:removed',
                'memberKey' => $key,
                'activityEntry' => $this->make_activity_entry($removed['displayName'] . ' was removed by owner', 'Owner')
            ));
            return $removed;
        });
    }

    public function update_project_settings($project_id, $params, $by_name = 'Owner') {
        return $this->with_lock(function () use ($project_id, $params, $by_name) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            $password_changed = false;
            if (isset($params['password']) && $params['password'] !== '') {
                $pw = (string) $params['password'];
                if (strlen($pw) < 6 || strlen($pw) > 128) {
                    throw new MultiScratch_Store_Exception(400, 'Project password must be 6 to 128 characters.', 'INVALID_PASSWORD');
                }
                $project['passwordHash'] = password_hash($pw, PASSWORD_DEFAULT);
                $project['passwordVersion'] = ((int) ($project['passwordVersion'] ?? 1)) + 1;
                $password_changed = true;
            }
            if (isset($params['defaultRole'])) {
                if (!$this->is_valid_role($params['defaultRole'], false)) {
                    throw new MultiScratch_Store_Exception(400, 'Default role must be editor, tester, or viewer.', 'INVALID_ROLE');
                }
                $project['defaultRole'] = $params['defaultRole'];
            }
            $non_scratch_changed = false;
            if (array_key_exists('allowNonScratch', $params)) {
                $next_val = !empty($params['allowNonScratch']);
                if ($next_val !== !empty($project['allowNonScratch'])) {
                    $non_scratch_changed = true;
                }
                $project['allowNonScratch'] = $next_val;
            }
            $chat_changed = false;
            if (array_key_exists('allowChat', $params)) {
                $next_chat = !empty($params['allowChat']);
                if ($next_chat !== !empty($project['allowChat'])) {
                    $chat_changed = true;
                }
                $project['allowChat'] = $next_chat;
            }
            $project['updatedAt'] = $this->now_ms();
            $this->write_index($index);
            if ($chat_changed && empty($project['allowChat'])) {
                $room = $this->read_room_unlocked($project_id);
                $room['chat'] = array();
                $this->write_room_unlocked($project_id, $room);
            }
            if ($non_scratch_changed || $chat_changed) {
                $notes = array();
                if ($non_scratch_changed) {
                    $notes[] = !empty($project['allowNonScratch']) ? 'Enabled non-Scratch features' : 'Switched to standard Scratch features';
                }
                if ($chat_changed) {
                    $notes[] = !empty($project['allowChat']) ? 'Enabled project text chat' : 'Disabled project text chat';
                }
                $summary = implode(' & ', $notes);
                $this->append_room_event_unlocked($project_id, array(
                    'type' => 'project:settings-updated',
                    'projectMeta' => array(
                        'allowNonScratch' => !empty($project['allowNonScratch']),
                        'allowChat' => !empty($project['allowChat']),
                        'defaultRole' => $project['defaultRole']
                    ),
                    'byName' => $by_name,
                    'summary' => $summary,
                    'activityEntry' => $this->make_activity_entry($by_name . ': ' . $summary, $by_name)
                ));
            }
            if ($password_changed) {
                $room = $this->read_room_unlocked($project_id);
                foreach ($room['clients'] as $cid => $c) {
                    if (($c['role'] ?? '') !== 'owner') {
                        unset($room['clients'][$cid]);
                        $this->push_event_unlocked($room, array(
                            'type' => 'session:revoked',
                            'targetClientId' => $cid,
                            'reason' => 'The project password was changed by the owner. Please sign in again.'
                        ));
                    }
                }
                $this->write_room_unlocked($project_id, $room);
            }
            return $this->sanitize_project_for_client($project, 'owner');
        });
    }

    public function issue_owner_token($project_id) {
        $index = $this->read_index();
        if (!isset($index['projects'][$project_id])) {
            return null;
        }
        $project = $index['projects'][$project_id];
        return $this->sign_token(
            $project['id'],
            $project['ownerMemberKey'],
            $project['ownerName'],
            (int) ($project['passwordVersion'] ?? 1)
        );
    }

    public function set_allow_non_scratch($project_id, $enabled, $requester_role = 'editor', $by_name = 'Collaborator') {
        return $this->with_lock(function () use ($project_id, $enabled, $requester_role, $by_name) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            $project['allowNonScratch'] = !empty($enabled);
            $project['updatedAt'] = $this->now_ms();
            $this->write_index($index);

            $summary = !empty($project['allowNonScratch'])
                ? 'Enabled non-Scratch features'
                : 'Switched to standard Scratch features';
            $this->append_room_event_unlocked($project_id, array(
                'type' => 'project:settings-updated',
                'projectMeta' => array(
                    'allowNonScratch' => !empty($project['allowNonScratch']),
                    'allowChat' => !empty($project['allowChat']),
                    'defaultRole' => $project['defaultRole']
                ),
                'byName' => $by_name,
                'summary' => $summary,
                'activityEntry' => $this->make_activity_entry($by_name . ': ' . $summary, $by_name)
            ));
            return $this->sanitize_project_for_client($project, $requester_role);
        });
    }

    public function delete_project($project_id) {
        $this->with_lock(function () use ($project_id) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            unset($index['projects'][$project_id]);
            $this->write_index($index);

            $dir = $this->projects_dir . '/' . $project_id;
            if (is_dir($dir)) {
                $items = scandir($dir);
                if (is_array($items)) {
                    foreach ($items as $it) {
                        if ($it !== '.' && $it !== '..') {
                            @unlink($dir . '/' . $it);
                        }
                    }
                }
                @rmdir($dir);
            }
        });
    }

    public function build_sb3_file($project_id) {
        if (!class_exists('ZipArchive')) {
            throw new MultiScratch_Store_Exception(500, 'PHP ZipArchive extension is required on the server.', 'NO_ZIP');
        }
        $project_path = $this->get_project_json_path($project_id);
        if (!file_exists($project_path)) {
            throw new MultiScratch_Store_Exception(404, 'Project data not found.', 'PROJECT_NOT_FOUND');
        }
        $raw_json = file_get_contents($project_path);
        $project_json = json_decode((string) $raw_json, true);
        if (!is_array($project_json)) {
            throw new MultiScratch_Store_Exception(500, 'Corrupt project.json.', 'CORRUPT_PROJECT');
        }

        $index = $this->read_index();
        $allow_non_scratch = !empty($index['projects'][$project_id]['allowNonScratch']);
        $project_json = $this->normalize_scratch_project($project_json, $allow_non_scratch);
        $encoded_json = wp_json_encode($project_json);
        if ($encoded_json === false) {
            throw new MultiScratch_Store_Exception(500, 'Failed to serialize project.json.', 'CORRUPT_PROJECT');
        }

        $tmp = $this->root_dir . '/export-' . bin2hex(random_bytes(6)) . '.sb3';
        $zip = new ZipArchive();
        if ($zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new MultiScratch_Store_Exception(500, 'Could not create .sb3 archive.', 'ZIP_ERROR');
        }
        $zip->addFromString('project.json', $encoded_json);

        $seen = array();
        $targets = isset($project_json['targets']) && is_array($project_json['targets']) ? $project_json['targets'] : array();
        foreach ($targets as $target) {
            $lists = array(
                isset($target['costumes']) && is_array($target['costumes']) ? $target['costumes'] : array(),
                isset($target['sounds']) && is_array($target['sounds']) ? $target['sounds'] : array()
            );
            foreach ($lists as $items) {
                foreach ($items as $item) {
                    $md5ext = isset($item['md5ext']) ? $item['md5ext'] : ((isset($item['assetId']) && isset($item['dataFormat'])) ? ($item['assetId'] . '.' . $item['dataFormat']) : '');
                    if ($md5ext && !isset($seen[$md5ext]) && preg_match('/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/i', $md5ext)) {
                        $seen[$md5ext] = true;
                        $asset_path = $this->get_asset_path($md5ext);
                        if ($asset_path) {
                            $zip->addFile($asset_path, $md5ext);
                        }
                    }
                }
            }
        }
        $zip->close();
        return $tmp;
    }

    public function import_sb3_bytes($project_id, $raw_bytes, $by_name) {
        $extracted = $this->extract_and_validate_sb3($raw_bytes);
        return $this->with_lock(function () use ($project_id, $extracted, $by_name) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $allow_non_scratch = !empty($index['projects'][$project_id]['allowNonScratch']);
            if (!empty($extracted['projectJson']['extensionURLs'])) {
                $extracted['projectJson']['extensionURLs'] = $this->validate_extension_urls_policy(
                    $extracted['projectJson']['extensionURLs'],
                    $allow_non_scratch
                );
            }
            foreach ($extracted['assets'] as $asset) {
                $this->save_asset($asset['md5ext'], $asset['data']);
            }
            $this->atomic_write($this->get_project_json_path($project_id), wp_json_encode($extracted['projectJson']));
            $index['projects'][$project_id]['revision'] = (int) $index['projects'][$project_id]['revision'] + 1;
            $index['projects'][$project_id]['updatedAt'] = $this->now_ms();
            $rev = (int) $index['projects'][$project_id]['revision'];
            $this->write_index($index);

            $this->append_room_event_unlocked($project_id, array(
                'type' => 'project:reload',
                'revision' => $rev,
                'byName' => $by_name,
                'summary' => 'Imported a new .sb3 project',
                'activityEntry' => $this->make_activity_entry($by_name . ': Imported a new .sb3 project', $by_name)
            ));
            return $rev;
        });
    }

    private function apply_target_patch_unlocked($project_id, $patch, &$project) {
        if (!is_array($patch)) {
            throw new MultiScratch_Store_Exception(400, 'Invalid patch payload.', 'INVALID_PATCH');
        }
        $pfile = $this->get_project_json_path($project_id);
        if (!file_exists($pfile)) {
            throw new MultiScratch_Store_Exception(404, 'Project data not found.', 'PROJECT_NOT_FOUND');
        }
        $current = json_decode((string) file_get_contents($pfile), true);
        if (!is_array($current)) {
            $current = $this->create_starter_project_json();
        }
        $targets = isset($current['targets']) && is_array($current['targets']) ? $current['targets'] : array();

        if (!empty($patch['renamedTargets']) && is_array($patch['renamedTargets'])) {
            foreach ($patch['renamedTargets'] as $r) {
                if (empty($r['oldName']) || empty($r['newName'])) {
                    continue;
                }
                foreach ($targets as &$t) {
                    if (empty($t['isStage']) && isset($t['name']) && $t['name'] === $r['oldName']) {
                        $t['name'] = $r['newName'];
                        break;
                    }
                }
                unset($t);
            }
        }

        if (!empty($patch['deletedTargetNames']) && is_array($patch['deletedTargetNames'])) {
            $del_map = array_flip($patch['deletedTargetNames']);
            $filtered = array();
            foreach ($targets as $t) {
                if (!empty($t['isStage']) || !isset($del_map[$t['name']])) {
                    $filtered[] = $t;
                }
            }
            $targets = $filtered;
        }

        if (!empty($patch['changedTargets']) && is_array($patch['changedTargets'])) {
            foreach ($patch['changedTargets'] as $changed) {
                if (!is_array($changed)) {
                    continue;
                }
                $found_idx = -1;
                foreach ($targets as $idx => $t) {
                    if (!empty($changed['isStage'])) {
                        if (!empty($t['isStage'])) {
                            $found_idx = $idx;
                            break;
                        }
                    } elseif (empty($t['isStage']) && isset($t['name']) && isset($changed['name']) && $t['name'] === $changed['name']) {
                        $found_idx = $idx;
                        break;
                    }
                }
                if ($found_idx >= 0) {
                    $targets[$found_idx] = $changed;
                } else {
                    $targets[] = $changed;
                }
            }
        }

        if (!empty($patch['targetOrder']) && is_array($patch['targetOrder'])) {
            $stage = null;
            $sprites = array();
            foreach ($targets as $t) {
                if (!empty($t['isStage']) && $stage === null) {
                    $stage = $t;
                } else {
                    $sprites[] = $t;
                }
            }
            $ordered = array();
            $used = array();
            foreach ($patch['targetOrder'] as $name) {
                foreach ($sprites as $idx => $sp) {
                    if (!isset($used[$idx]) && isset($sp['name']) && $sp['name'] === $name) {
                        $ordered[] = $sp;
                        $used[$idx] = true;
                        break;
                    }
                }
            }
            foreach ($sprites as $idx => $sp) {
                if (!isset($used[$idx])) {
                    $ordered[] = $sp;
                }
            }
            $current['targets'] = $stage !== null ? array_merge(array($stage), $ordered) : $ordered;
        } else {
            $stage_idx = -1;
            foreach ($targets as $idx => $t) {
                if (!empty($t['isStage'])) {
                    $stage_idx = $idx;
                    break;
                }
            }
            if ($stage_idx > 0) {
                $stage = $targets[$stage_idx];
                array_splice($targets, $stage_idx, 1);
                array_unshift($targets, $stage);
            }
            $current['targets'] = $targets;
        }

        if (isset($patch['monitors']) && is_array($patch['monitors'])) {
            $current['monitors'] = array_values($patch['monitors']);
        }
        if (isset($patch['extensions']) && is_array($patch['extensions'])) {
            $current['extensions'] = array_values($patch['extensions']);
        }
        if (array_key_exists('extensionURLs', $patch)) {
            $current['extensionURLs'] = $this->validate_extension_urls_policy(
                $patch['extensionURLs'],
                !empty($project['allowNonScratch'])
            );
        }
        if (isset($patch['meta']) && is_array($patch['meta'])) {
            $current['meta'] = $patch['meta'];
        }

        $current = $this->normalize_scratch_project($current, !empty($project['allowNonScratch']));
        $this->atomic_write($pfile, wp_json_encode($current));
        $project['revision'] = (int) $project['revision'] + 1;
        $project['updatedAt'] = $this->now_ms();
        return (int) $project['revision'];
    }

    private function default_room_state() {
        return array(
            'clients' => array(),
            'cursors' => array(),
            'drags' => array(),
            'groupTest' => array(
                'active' => false,
                'startedBy' => null,
                'startedAt' => null,
                'revision' => null
            ),
            'chat' => array(),
            'activity' => array(),
            'lastEventId' => 0,
            'events' => array()
        );
    }

    private function sanitize_cursor_payload($raw) {
        if (!is_array($raw)) {
            return null;
        }
        $tab = isset($raw['tab']) && in_array($raw['tab'], array('code', 'costumes', 'sounds'), true) ? $raw['tab'] : 'code';
        $nx = isset($raw['nx']) && is_numeric($raw['nx']) ? (float) $raw['nx'] : 0.0;
        $ny = isset($raw['ny']) && is_numeric($raw['ny']) ? (float) $raw['ny'] : 0.0;
        return array(
            'space' => (isset($raw['space']) && $raw['space'] === 'blockly') ? 'blockly' : 'viewport',
            'wx' => isset($raw['wx']) && is_numeric($raw['wx']) ? (float) $raw['wx'] : 0.0,
            'wy' => isset($raw['wy']) && is_numeric($raw['wy']) ? (float) $raw['wy'] : 0.0,
            'nx' => max(0.0, min(1.0, $nx)),
            'ny' => max(0.0, min(1.0, $ny)),
            'targetName' => isset($raw['targetName']) ? substr((string) $raw['targetName'], 0, 64) : 'Sprite1',
            'tab' => $tab,
            'down' => !empty($raw['down']),
            'visible' => !array_key_exists('visible', $raw) || !empty($raw['visible']),
            'at' => $this->now_ms()
        );
    }

    private function sanitize_block_drag_payload($raw) {
        if (!is_array($raw)) {
            return null;
        }
        $phase = isset($raw['phase']) ? (string) $raw['phase'] : '';
        if (!in_array($phase, array('start', 'move', 'end'), true)) {
            return null;
        }
        $width = isset($raw['width']) && is_numeric($raw['width']) ? (float) $raw['width'] : 140.0;
        $height = isset($raw['height']) && is_numeric($raw['height']) ? (float) $raw['height'] : 44.0;
        return array(
            'phase' => $phase,
            'blockId' => isset($raw['blockId']) ? substr((string) $raw['blockId'], 0, 80) : '',
            'origBlockId' => isset($raw['origBlockId']) ? substr((string) $raw['origBlockId'], 0, 80) : '',
            'targetName' => isset($raw['targetName']) ? substr((string) $raw['targetName'], 0, 64) : 'Sprite1',
            'wx' => isset($raw['wx']) && is_numeric($raw['wx']) ? (float) $raw['wx'] : 0.0,
            'wy' => isset($raw['wy']) && is_numeric($raw['wy']) ? (float) $raw['wy'] : 0.0,
            'dropWx' => isset($raw['dropWx']) && is_numeric($raw['dropWx']) ? (float) $raw['dropWx'] : 0.0,
            'dropWy' => isset($raw['dropWy']) && is_numeric($raw['dropWy']) ? (float) $raw['dropWy'] : 0.0,
            'finalWx' => isset($raw['finalWx']) && is_numeric($raw['finalWx']) ? (float) $raw['finalWx'] : 0.0,
            'finalWy' => isset($raw['finalWy']) && is_numeric($raw['finalWy']) ? (float) $raw['finalWy'] : 0.0,
            'width' => max(40.0, min(480.0, $width)),
            'height' => max(24.0, min(320.0, $height)),
            'color' => isset($raw['color']) ? substr((string) $raw['color'], 0, 24) : '#4C97FF',
            'secondaryColor' => isset($raw['secondaryColor']) ? substr((string) $raw['secondaryColor'], 0, 24) : '#3373CC',
            'label' => isset($raw['label']) ? substr((string) $raw['label'], 0, 48) : '',
            'isNew' => !empty($raw['isNew']),
            'snapped' => !empty($raw['snapped']),
            'deleted' => !empty($raw['deleted']),
            'svgMarkup' => (isset($raw['svgMarkup']) && is_string($raw['svgMarkup']) && strlen($raw['svgMarkup']) <= 50000) ? $raw['svgMarkup'] : '',
            'vbX' => isset($raw['vbX']) && is_numeric($raw['vbX']) ? (float) $raw['vbX'] : 0.0,
            'vbY' => isset($raw['vbY']) && is_numeric($raw['vbY']) ? (float) $raw['vbY'] : 0.0,
            'vbW' => isset($raw['vbW']) && is_numeric($raw['vbW']) ? (float) $raw['vbW'] : 0.0,
            'vbH' => isset($raw['vbH']) && is_numeric($raw['vbH']) ? (float) $raw['vbH'] : 0.0,
            'at' => $this->now_ms()
        );
    }

    private function read_room_unlocked($project_id) {
        $path = $this->get_room_json_path($project_id);
        if (!file_exists($path)) {
            return $this->default_room_state();
        }
        $parsed = json_decode((string) @file_get_contents($path), true);
        if (!is_array($parsed)) {
            return $this->default_room_state();
        }
        return array_merge($this->default_room_state(), $parsed);
    }

    private function write_room_unlocked($project_id, $room) {
        $this->atomic_write($this->get_room_json_path($project_id), wp_json_encode($room));
    }

    private function make_activity_entry($text, $by_name) {
        return array(
            'id' => $this->uuid_v4(),
            'text' => (string) $text,
            'byName' => (string) $by_name,
            'at' => $this->now_ms()
        );
    }

    private function push_event_unlocked(&$room, $event) {
        $room['lastEventId'] = (int) $room['lastEventId'] + 1;
        $event['id'] = $room['lastEventId'];
        $room['events'][] = $event;
        if (count($room['events']) > 200) {
            $room['events'] = array_slice($room['events'], -200);
        }
        if (isset($event['activityEntry'])) {
            $room['activity'][] = $event['activityEntry'];
            if (count($room['activity']) > 80) {
                $room['activity'] = array_slice($room['activity'], -80);
            }
        }
        return $event;
    }

    private function append_room_event_unlocked($project_id, $event) {
        $room = $this->read_room_unlocked($project_id);
        $this->push_event_unlocked($room, $event);
        $this->write_room_unlocked($project_id, $room);
    }

    private function prune_stale_clients_unlocked(&$room) {
        $now = $this->now_ms();
        $cutoff = $now - 18000;
        if (!isset($room['cursors']) || !is_array($room['cursors'])) {
            $room['cursors'] = array();
        }
        if (!isset($room['drags']) || !is_array($room['drags'])) {
            $room['drags'] = array();
        }
        foreach ($room['clients'] as $cid => $client) {
            if (($client['lastSeen'] ?? 0) < $cutoff) {
                unset($room['clients'][$cid]);
                unset($room['cursors'][$cid]);
                unset($room['drags'][$cid]);
                $this->push_event_unlocked($room, array(
                    'type' => 'presence:left',
                    'clientId' => $cid,
                    'memberKey' => $client['memberKey']
                ));
            }
        }
        $cursor_cutoff = $now - 12000;
        foreach ($room['cursors'] as $cid => $entry) {
            if (!isset($room['clients'][$cid]) || (($entry['cursor']['at'] ?? 0) < $cursor_cutoff)) {
                unset($room['cursors'][$cid]);
            }
        }
        $drag_cutoff = $now - 10000;
        $end_drag_cutoff = $now - 3000;
        foreach ($room['drags'] as $cid => $entry) {
            $at = (int) ($entry['drag']['at'] ?? 0);
            $phase = $entry['drag']['phase'] ?? '';
            if (!isset($room['clients'][$cid]) || $at < $drag_cutoff || ($phase === 'end' && $at < $end_drag_cutoff)) {
                unset($room['drags'][$cid]);
            }
        }
    }

    private function serialize_clients($room, $project) {
        $out = array();
        foreach ($room['clients'] as $c) {
            $mkey = $c['memberKey'];
            $live_member = $project['members'][$mkey] ?? null;
            if ($live_member && !empty($live_member['kicked'])) {
                continue;
            }
            $out[] = array(
                'clientId' => $c['clientId'],
                'memberKey' => $mkey,
                'displayName' => $live_member ? $live_member['displayName'] : $c['displayName'],
                'role' => $live_member ? $live_member['role'] : $c['role'],
                'color' => $live_member ? $live_member['color'] : $c['color'],
                'avatar' => ($live_member && !empty($live_member['avatar'])) ? $live_member['avatar'] : ($c['avatar'] ?? 'preset:cat'),
                'presence' => $c['presence']
            );
        }
        return $out;
    }

    public function get_room_snapshot($project_id) {
        return $this->with_lock(function () use ($project_id) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                return array('groupTest' => array('active' => false), 'onlineClients' => array());
            }
            $room = $this->read_room_unlocked($project_id);
            $this->prune_stale_clients_unlocked($room);
            $this->write_room_unlocked($project_id, $room);
            return array(
                'groupTest' => $room['groupTest'],
                'onlineClients' => $this->serialize_clients($room, $index['projects'][$project_id])
            );
        });
    }

    public function connect_client($project_id, $member) {
        return $this->with_lock(function () use ($project_id, $member) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = $index['projects'][$project_id];
            $room = $this->read_room_unlocked($project_id);
            $this->prune_stale_clients_unlocked($room);

            $client_id = $this->uuid_v4();
            $status = $member['role'] === 'tester' ? 'testing' : ($member['role'] === 'viewer' ? 'viewing' : 'editing');
            $client = array(
                'clientId' => $client_id,
                'memberKey' => $member['memberKey'],
                'displayName' => $member['displayName'],
                'role' => $member['role'],
                'color' => $member['color'],
                'avatar' => $member['avatar'] ?? 'preset:cat',
                'lastSeen' => $this->now_ms(),
                'presence' => array(
                    'activeTarget' => 'Sprite1',
                    'activeTab' => 'code',
                    'status' => $status
                )
            );
            $room['clients'][$client_id] = $client;

            $this->push_event_unlocked($room, array(
                'type' => 'presence:joined',
                'client' => array(
                    'clientId' => $client_id,
                    'memberKey' => $client['memberKey'],
                    'displayName' => $client['displayName'],
                    'role' => $client['role'],
                    'color' => $client['color'],
                    'avatar' => $client['avatar'],
                    'presence' => $client['presence']
                )
            ));
            $this->write_room_unlocked($project_id, $room);

            return array(
                'clientId' => $client_id,
                'member' => $member,
                'projectMeta' => $this->sanitize_project_for_client($project, $member['role']),
                'revision' => (int) $project['revision'],
                'clients' => $this->serialize_clients($room, $project),
                'groupTest' => $room['groupTest'],
                'chat' => !empty($project['allowChat']) ? $room['chat'] : array(),
                'activity' => $room['activity'],
                'lastEventId' => (int) $room['lastEventId']
            );
        });
    }

    public function poll_room($project_id, $auth, $client_id, $since_id) {
        return $this->with_lock(function () use ($project_id, $auth, $client_id, $since_id) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                return array('deleted' => true, 'events' => array());
            }
            $project = $index['projects'][$project_id];
            $mkey = $auth['memberKey'];
            $live_member = $project['members'][$mkey] ?? null;
            if (!$live_member || !empty($live_member['kicked'])) {
                return array('kicked' => true, 'reason' => 'You were removed from the project.', 'events' => array());
            }

            $room = $this->read_room_unlocked($project_id);
            if ($client_id && isset($room['clients'][$client_id])) {
                $room['clients'][$client_id]['lastSeen'] = $this->now_ms();
                $room['clients'][$client_id]['role'] = $live_member['role'];
            }
            $this->prune_stale_clients_unlocked($room);
            $this->write_room_unlocked($project_id, $room);

            $since = (int) $since_id;
            $events = array();
            foreach ($room['events'] as $ev) {
                if ((int) ($ev['id'] ?? 0) > $since) {
                    if (!empty($ev['targetClientId']) && $ev['targetClientId'] !== $client_id) {
                        continue;
                    }
                    if (isset($ev['type']) && $ev['type'] === 'project:patched' && isset($ev['patch'])) {
                        $ev['patch'] = $this->normalize_scratch_patch($ev['patch']);
                    }
                    $events[] = $ev;
                }
            }

            $live = $this->read_live_unlocked($project_id);
            $this->prune_live_unlocked($live, $room['clients']);

            return array(
                'kicked' => false,
                'deleted' => false,
                'revision' => (int) $project['revision'],
                'lastEventId' => (int) $room['lastEventId'],
                'clients' => $this->serialize_clients($room, $project),
                'cursors' => array_values($live['cursors']),
                'drags' => array_values($live['drags']),
                'groupTest' => $room['groupTest'],
                'events' => $events
            );
        });
    }

    public function handle_room_event($project_id, $auth, $payload) {
        $type = (string) ($payload['type'] ?? '');
        $client_id = (string) ($payload['clientId'] ?? '');
        $mkey = $auth['memberKey'];
        $member = $auth['member'];

        // Fast non-blocking path for ephemeral cursor & block-drag updates:
        // uses per-project .live.lock + live.json so it never waits on global .store.lock
        if ($type === 'cursor:update' || $type === 'block:drag') {
            if (!$member || !empty($member['kicked'])) {
                throw new MultiScratch_Store_Exception(403, 'You were removed from the project.', 'MEMBER_KICKED');
            }
            if ($client_id === '' || !file_exists($this->get_project_json_path($project_id))) {
                return array('ok' => true, 'cursors' => array(), 'drags' => array());
            }
            return $this->with_live_lock($project_id, function () use ($project_id, $type, $client_id, $mkey, $member, $payload) {
                $live = $this->read_live_unlocked($project_id);
                $this->prune_live_unlocked($live);
                if ($type === 'cursor:update') {
                    $cursor = $this->sanitize_cursor_payload($payload['cursor'] ?? null);
                    if ($cursor !== null) {
                        $live['cursors'][$client_id] = array(
                            'clientId' => $client_id,
                            'memberKey' => $mkey,
                            'displayName' => $member['displayName'],
                            'color' => $member['color'],
                            'avatar' => $member['avatar'] ?? 'preset:cat',
                            'cursor' => $cursor
                        );
                        $this->write_live_unlocked($project_id, $live);
                    }
                } else {
                    $drag = $this->sanitize_block_drag_payload($payload['drag'] ?? null);
                    if ($drag !== null) {
                        $live['drags'][$client_id] = array(
                            'clientId' => $client_id,
                            'memberKey' => $mkey,
                            'displayName' => $member['displayName'],
                            'color' => $member['color'],
                            'drag' => $drag
                        );
                        $this->write_live_unlocked($project_id, $live);
                    }
                }
                $resp_cursors = array();
                foreach ($live['cursors'] as $cid => $entry) {
                    if ($cid !== $client_id) {
                        $resp_cursors[] = $entry;
                    }
                }
                $resp_drags = array();
                foreach ($live['drags'] as $cid => $entry) {
                    if ($cid !== $client_id) {
                        $resp_drags[] = $entry;
                    }
                }
                return array(
                    'ok' => true,
                    'cursors' => $resp_cursors,
                    'drags' => $resp_drags
                );
            });
        }

        return $this->with_lock(function () use ($project_id, $type, $client_id, $mkey, $payload) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            $live_member = $project['members'][$mkey] ?? null;
            if (!$live_member || !empty($live_member['kicked'])) {
                throw new MultiScratch_Store_Exception(403, 'You were removed from the project.', 'MEMBER_KICKED');
            }

            $room = $this->read_room_unlocked($project_id);
            if ($client_id && isset($room['clients'][$client_id])) {
                $room['clients'][$client_id]['lastSeen'] = $this->now_ms();
            }

            switch ($type) {
                case 'session:leave':
                    if ($client_id && isset($room['clients'][$client_id])) {
                        unset($room['clients'][$client_id]);
                        unset($room['cursors'][$client_id]);
                        unset($room['drags'][$client_id]);
                        $this->push_event_unlocked($room, array(
                            'type' => 'presence:left',
                            'clientId' => $client_id,
                            'memberKey' => $mkey
                        ));
                        $this->write_room_unlocked($project_id, $room);
                        $this->with_live_lock($project_id, function () use ($project_id, $client_id) {
                            $live = $this->read_live_unlocked($project_id);
                            if (isset($live['cursors'][$client_id]) || isset($live['drags'][$client_id])) {
                                unset($live['cursors'][$client_id]);
                                unset($live['drags'][$client_id]);
                                $this->write_live_unlocked($project_id, $live);
                            }
                        });
                    }
                    return array('ok' => true);

                case 'cursor:update':
                    if ($client_id && isset($room['clients'][$client_id])) {
                        $cursor = $this->sanitize_cursor_payload($payload['cursor'] ?? null);
                        if ($cursor !== null) {
                            if (!isset($room['cursors']) || !is_array($room['cursors'])) {
                                $room['cursors'] = array();
                            }
                            $room['cursors'][$client_id] = array(
                                'clientId' => $client_id,
                                'memberKey' => $mkey,
                                'displayName' => $live_member['displayName'],
                                'color' => $live_member['color'],
                                'avatar' => $live_member['avatar'] ?? 'preset:cat',
                                'cursor' => $cursor
                            );
                            $this->write_room_unlocked($project_id, $room);
                        }
                    }
                    return array('ok' => true);

                case 'block:drag':
                    if ($client_id && isset($room['clients'][$client_id])) {
                        $drag = $this->sanitize_block_drag_payload($payload['drag'] ?? null);
                        if ($drag !== null) {
                            if (!isset($room['drags']) || !is_array($room['drags'])) {
                                $room['drags'] = array();
                            }
                            $room['drags'][$client_id] = array(
                                'clientId' => $client_id,
                                'memberKey' => $mkey,
                                'displayName' => $live_member['displayName'],
                                'color' => $live_member['color'],
                                'drag' => $drag
                            );
                            $this->write_room_unlocked($project_id, $room);
                        }
                    }
                    return array('ok' => true);

                case 'presence:update':
                    if ($client_id && isset($room['clients'][$client_id]) && isset($payload['presence']) && is_array($payload['presence'])) {
                        $p = $payload['presence'];
                        $room['clients'][$client_id]['presence'] = array(
                            'activeTarget' => isset($p['activeTarget']) ? substr((string) $p['activeTarget'], 0, 64) : 'Sprite1',
                            'activeTab' => isset($p['activeTab']) ? substr((string) $p['activeTab'], 0, 24) : 'code',
                            'status' => in_array($p['status'] ?? '', array('editing', 'testing', 'viewing'), true) ? $p['status'] : 'editing'
                        );
                        $this->push_event_unlocked($room, array(
                            'type' => 'presence:updated',
                            'client' => array(
                                'clientId' => $client_id,
                                'memberKey' => $mkey,
                                'displayName' => $live_member['displayName'],
                                'role' => $live_member['role'],
                                'color' => $live_member['color'],
                                'avatar' => $live_member['avatar'] ?? 'preset:cat',
                                'presence' => $room['clients'][$client_id]['presence']
                            )
                        ));
                        $this->write_room_unlocked($project_id, $room);
                    }
                    return array('ok' => true);

                case 'project:patch':
                    if ($live_member['role'] !== 'owner' && $live_member['role'] !== 'editor') {
                        return array(
                            'immediate' => array(
                                'type' => 'error',
                                'code' => 'FORBIDDEN_ROLE',
                                'message' => 'Your role (' . $live_member['role'] . ') cannot edit this project.'
                            )
                        );
                    }
                    if (!empty($room['groupTest']['active'])) {
                        return array(
                            'immediate' => array(
                                'type' => 'error',
                                'code' => 'GROUP_TEST_LOCKED',
                                'message' => 'Editing is paused while a Group Test is active.'
                            )
                        );
                    }
                    $normalized_patch = $this->normalize_scratch_patch($payload['patch'] ?? null);
                    $rev = $this->apply_target_patch_unlocked($project_id, $normalized_patch, $project);
                    $this->write_index($index);
                    $summary = isset($payload['summary']) && trim((string) $payload['summary']) !== ''
                        ? substr(trim((string) $payload['summary']), 0, 120)
                        : 'Updated project';
                    $activity_entry = $this->make_activity_entry($live_member['displayName'] . ': ' . $summary, $live_member['displayName']);
                    $this->push_event_unlocked($room, array(
                        'type' => 'project:patched',
                        'revision' => $rev,
                        'patch' => $normalized_patch,
                        'blockEvents' => isset($payload['blockEvents']) && is_array($payload['blockEvents']) ? $payload['blockEvents'] : array(),
                        'senderId' => $client_id,
                        'senderName' => $live_member['displayName'],
                        'summary' => $summary,
                        'activityEntry' => $activity_entry
                    ));
                    $this->write_room_unlocked($project_id, $room);
                    return array(
                        'immediate' => array(
                            'type' => 'project:ack',
                            'revision' => $rev,
                            'clientPatchId' => $payload['clientPatchId'] ?? null,
                            'activityEntry' => $activity_entry
                        )
                    );

                case 'group-test:start':
                    if ($live_member['role'] !== 'owner') {
                        return array('immediate' => array('type' => 'error', 'code' => 'OWNER_ONLY', 'message' => 'Only the project owner can start a Group Test.'));
                    }
                    $room['groupTest'] = array(
                        'active' => true,
                        'startedBy' => $live_member['displayName'],
                        'startedAt' => $this->now_ms(),
                        'revision' => (int) $project['revision']
                    );
                    $this->push_event_unlocked($room, array(
                        'type' => 'group-test:start',
                        'groupTest' => $room['groupTest'],
                        'activityEntry' => $this->make_activity_entry($live_member['displayName'] . ' started a Group Test', $live_member['displayName'])
                    ));
                    $this->write_room_unlocked($project_id, $room);
                    return array('ok' => true);

                case 'group-test:restart':
                    if ($live_member['role'] !== 'owner') {
                        return array('immediate' => array('type' => 'error', 'code' => 'OWNER_ONLY', 'message' => 'Only the project owner can restart everyone.'));
                    }
                    if (empty($room['groupTest']['active'])) {
                        return array('immediate' => array('type' => 'error', 'code' => 'NO_ACTIVE_GROUP_TEST', 'message' => 'No active Group Test to restart.'));
                    }
                    $this->push_event_unlocked($room, array(
                        'type' => 'group-test:restart',
                        'by' => $live_member['displayName'],
                        'at' => $this->now_ms(),
                        'activityEntry' => $this->make_activity_entry($live_member['displayName'] . ' restarted the Group Test', $live_member['displayName'])
                    ));
                    $this->write_room_unlocked($project_id, $room);
                    return array('ok' => true);

                case 'group-test:end':
                    if ($live_member['role'] !== 'owner') {
                        return array('immediate' => array('type' => 'error', 'code' => 'OWNER_ONLY', 'message' => 'Only the project owner can end a Group Test.'));
                    }
                    $room['groupTest'] = array(
                        'active' => false,
                        'startedBy' => null,
                        'startedAt' => null,
                        'revision' => null
                    );
                    $this->push_event_unlocked($room, array(
                        'type' => 'group-test:end',
                        'by' => $live_member['displayName'],
                        'revision' => (int) $project['revision'],
                        'groupTest' => $room['groupTest'],
                        'activityEntry' => $this->make_activity_entry($live_member['displayName'] . ' ended the Group Test', $live_member['displayName'])
                    ));
                    $this->write_room_unlocked($project_id, $room);
                    return array('ok' => true);

                case 'chat:send':
                    if (empty($project['allowChat'])) {
                        throw new MultiScratch_Store_Exception(403, 'Chat is disabled by the project owner.', 'CHAT_DISABLED');
                    }
                    $text = substr(trim((string) ($payload['text'] ?? '')), 0, 500);
                    if ($text === '') {
                        return array('ok' => true);
                    }
                    MultiScratch_Safety_Filter::assert_safe_text($text, 'Chat message');
                    $entry = array(
                        'id' => $this->uuid_v4(),
                        'memberKey' => $mkey,
                        'displayName' => $live_member['displayName'],
                        'role' => $live_member['role'],
                        'color' => $live_member['color'],
                        'avatar' => $live_member['avatar'] ?? 'preset:cat',
                        'text' => $text,
                        'at' => $this->now_ms()
                    );
                    $room['chat'][] = $entry;
                    if (count($room['chat']) > 100) {
                        $room['chat'] = array_slice($room['chat'], -100);
                    }
                    $this->push_event_unlocked($room, array(
                        'type' => 'chat:message',
                        'message' => $entry
                    ));
                    $this->write_room_unlocked($project_id, $room);
                    return array('ok' => true);

                case 'live:signal':
                    $target_cid = (string) ($payload['targetClientId'] ?? '');
                    if ($target_cid !== '' && isset($room['clients'][$target_cid])) {
                        $this->push_event_unlocked($room, array(
                            'type' => 'live:signal',
                            'fromClientId' => $client_id,
                            'targetClientId' => $target_cid,
                            'signalType' => (string) ($payload['signalType'] ?? ''),
                            'data' => $payload['data'] ?? null
                        ));
                        $this->write_room_unlocked($project_id, $room);
                    }
                    return array('ok' => true);

                default:
                    return array('ok' => true);
            }
        });
    }

    // --- PROJECT SPACE & PUBLISHING ---
    public function publish_project($project_id, $params, $by_name = 'Owner') {
        return $this->with_lock(function () use ($project_id, $params, $by_name) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            $prev = $this->normalize_published($project);
            $now = $this->now_ms();
            $title = trim((string) ($params['title'] ?? $project['name']));
            if ($title === '') {
                $title = $project['name'];
            }
            $title = substr($title, 0, 80);
            $cat = in_array($params['category'] ?? '', array('Games', 'Animations', 'Art', 'Music', 'Stories', 'Experiments'), true)
                ? $params['category']
                : $prev['category'];

            $tags = $prev['tags'];
            if (array_key_exists('tags', $params)) {
                $raw_tags = is_array($params['tags']) ? $params['tags'] : explode(',', (string) $params['tags']);
                $tags = array();
                foreach ($raw_tags as $t) {
                    $ct = substr(trim((string) $t), 0, 24);
                    if ($ct !== '') {
                        $tags[] = $ct;
                    }
                    if (count($tags) >= 8) {
                        break;
                    }
                }
            }
            $clean_desc = substr(trim((string) ($params['description'] ?? $prev['description'])), 0, 1200);
            $clean_instr = substr(trim((string) ($params['instructions'] ?? $prev['instructions'])), 0, 1200);
            MultiScratch_Safety_Filter::assert_safe_text($title, 'Project title');
            MultiScratch_Safety_Filter::assert_safe_text($clean_desc, 'Description');
            MultiScratch_Safety_Filter::assert_safe_text($clean_instr, 'Instructions');
            foreach ($tags as $tag_item) {
                MultiScratch_Safety_Filter::assert_safe_text($tag_item, 'Tag');
            }
            $thumb = array_key_exists('thumbnail', $params) ? $this->sanitize_thumbnail($params['thumbnail']) : $prev['thumbnail'];
            $prev['isPublished'] = true;
            $prev['title'] = $title;
            $prev['description'] = $clean_desc;
            $prev['instructions'] = $clean_instr;
            $prev['category'] = $cat;
            $prev['tags'] = $tags;
            $prev['thumbnail'] = $thumb ? $thumb : $prev['thumbnail'];
            $prev['publishedAt'] = $prev['publishedAt'] ? $prev['publishedAt'] : $now;
            $prev['updatedAt'] = $now;
            $project['published'] = $prev;
            $project['updatedAt'] = $now;
            $this->write_index($index);

            $sanitized_proj = $this->sanitize_project_for_client($project, 'owner');
            $this->append_room_event_unlocked($project_id, array(
                'type' => 'project:publish-updated',
                'published' => $sanitized_proj['published'],
                'byName' => $by_name,
                'summary' => 'Published "' . $title . '" to Project Space',
                'activityEntry' => $this->make_activity_entry($by_name . ' published "' . $title . '" to Project Space', $by_name)
            ));
            return array(
                'project' => $sanitized_proj,
                'spaceProject' => $this->sanitize_published_summary($project, true)
            );
        });
    }

    public function unpublish_project($project_id, $by_name = 'Owner') {
        return $this->with_lock(function () use ($project_id, $by_name) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                throw new MultiScratch_Store_Exception(404, 'Project not found.', 'PROJECT_NOT_FOUND');
            }
            $project = &$index['projects'][$project_id];
            $prev = $this->normalize_published($project);
            $prev['isPublished'] = false;
            $prev['updatedAt'] = $this->now_ms();
            $project['published'] = $prev;
            $this->write_index($index);

            $sanitized = $this->sanitize_project_for_client($project, 'owner');
            $this->append_room_event_unlocked($project_id, array(
                'type' => 'project:publish-updated',
                'published' => $sanitized['published'],
                'byName' => $by_name,
                'summary' => 'Unpublished project from Project Space',
                'activityEntry' => $this->make_activity_entry($by_name . ' unpublished project from Project Space', $by_name)
            ));
            return $sanitized;
        });
    }

    public function list_published_projects($params = array()) {
        $q = $this->normalize_key($params['query'] ?? '');
        $category = (string) ($params['category'] ?? 'All');
        $sort = (string) ($params['sort'] ?? 'trending');
        $team_id = !empty($params['teamId']) ? (string) $params['teamId'] : null;
        $limit = min(60, max(1, (int) ($params['limit'] ?? 30)));
        $offset = max(0, (int) ($params['offset'] ?? 0));

        $index = $this->read_index();
        $all_pub = array();
        $total_plays = 0;
        $total_likes = 0;
        $total_remixes = 0;
        foreach ($index['projects'] as $p) {
            $pub = $this->normalize_published($p);
            if (!$pub['isPublished']) {
                continue;
            }
            $all_pub[] = $p;
            $total_plays += $pub['plays'];
            $total_likes += $pub['likes'];
            $total_remixes += $pub['remixes'];
        }

        $filtered = array();
        foreach ($all_pub as $p) {
            $pub = $this->normalize_published($p);
            if ($team_id !== null && ($p['teamId'] ?? null) !== $team_id) {
                continue;
            }
            if ($category !== 'All' && $category !== '' && $pub['category'] !== $category) {
                continue;
            }
            if ($q !== '') {
                $hay = $this->normalize_key(($pub['title'] ?? $p['name']) . ' ' . $pub['description'] . ' ' . ($p['ownerName'] ?? '') . ' ' . ($p['teamName'] ?? '') . ' ' . implode(' ', $pub['tags']));
                if (strpos($hay, $q) === false) {
                    continue;
                }
            }
            $filtered[] = $p;
        }

        usort($filtered, function ($a, $b) use ($sort) {
            $pa = $this->normalize_published($a);
            $pb = $this->normalize_published($b);
            if ($sort === 'newest') {
                return (int) $pb['publishedAt'] - (int) $pa['publishedAt'];
            }
            if ($sort === 'plays') {
                return ($pb['plays'] !== $pa['plays']) ? ($pb['plays'] - $pa['plays']) : ((int) $pb['publishedAt'] - (int) $pa['publishedAt']);
            }
            if ($sort === 'likes') {
                return ($pb['likes'] !== $pa['likes']) ? ($pb['likes'] - $pa['likes']) : ((int) $pb['publishedAt'] - (int) $pa['publishedAt']);
            }
            if ($sort === 'stars') {
                return ($pb['stars'] !== $pa['stars']) ? ($pb['stars'] - $pa['stars']) : ((int) $pb['publishedAt'] - (int) $pa['publishedAt']);
            }
            if ($sort === 'remixes') {
                return ($pb['remixes'] !== $pa['remixes']) ? ($pb['remixes'] - $pa['remixes']) : ((int) $pb['publishedAt'] - (int) $pa['publishedAt']);
            }
            $sa = $pa['likes'] * 4 + $pa['stars'] * 5 + $pa['remixes'] * 3 + $pa['plays'] - $pa['dislikes'] * 2;
            $sb = $pb['likes'] * 4 + $pb['stars'] * 5 + $pb['remixes'] * 3 + $pb['plays'] - $pb['dislikes'] * 2;
            if ($sb !== $sa) {
                return $sb - $sa;
            }
            return (int) $pb['publishedAt'] - (int) $pa['publishedAt'];
        });

        $paged = array();
        foreach (array_slice($filtered, $offset, $limit) as $p) {
            $paged[] = $this->sanitize_published_summary($p, false);
        }

        return array(
            'items' => $paged,
            'total' => count($filtered),
            'stats' => array(
                'publishedCount' => count($all_pub),
                'totalPlays' => $total_plays,
                'totalLikes' => $total_likes,
                'totalRemixes' => $total_remixes
            )
        );
    }

    public function get_published_project($project_id) {
        $index = $this->read_index();
        $p = $index['projects'][$project_id] ?? null;
        if (!$p || empty($p['published']['isPublished'])) {
            throw new MultiScratch_Store_Exception(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
        }
        return $this->sanitize_published_summary($p, true);
    }

    public function get_project_raw($project_id) {
        $index = $this->read_index();
        return $index['projects'][$project_id] ?? null;
    }

    public function record_published_play($project_id) {
        return $this->with_lock(function () use ($project_id) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id]) || empty($index['projects'][$project_id]['published']['isPublished'])) {
                throw new MultiScratch_Store_Exception(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
            }
            $pub = $this->normalize_published($index['projects'][$project_id]);
            $pub['plays']++;
            $index['projects'][$project_id]['published'] = $pub;
            $this->write_index($index);
            return array('plays' => $pub['plays']);
        });
    }

    public function toggle_published_like($project_id, $voter_key) {
        return $this->with_lock(function () use ($project_id, $voter_key) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id]) || empty($index['projects'][$project_id]['published']['isPublished'])) {
                throw new MultiScratch_Store_Exception(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
            }
            $pub = $this->normalize_published($index['projects'][$project_id]);
            $key = $this->normalize_key($voter_key);
            if ($key === '') {
                $key = 'anonymous';
            }
            $pos = array_search($key, $pub['likedBy'], true);
            if ($pos !== false) {
                array_splice($pub['likedBy'], $pos, 1);
                $liked = false;
            } else {
                $pub['likedBy'][] = $key;
                $liked = true;
            }
            $pub['likedBy'] = array_values($pub['likedBy']);
            $pub['likes'] = count($pub['likedBy']);
            $index['projects'][$project_id]['published'] = $pub;
            $this->write_index($index);
            return array('liked' => $liked, 'likes' => $pub['likes']);
        });
    }

    public function add_published_comment($project_id, $params) {
        $text = substr(trim((string) ($params['text'] ?? '')), 0, 400);
        if ($text === '') {
            throw new MultiScratch_Store_Exception(400, 'Comment text cannot be empty.', 'INVALID_COMMENT');
        }
        $author = substr(trim((string) ($params['authorName'] ?? 'Creator')), 0, 32);
        if ($author === '') {
            $author = 'Creator';
        }
        MultiScratch_Safety_Filter::assert_safe_text($text, 'Comment');
        MultiScratch_Safety_Filter::assert_safe_text($author, 'Display name');
        return $this->with_lock(function () use ($project_id, $params, $text, $author) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id]) || empty($index['projects'][$project_id]['published']['isPublished'])) {
                throw new MultiScratch_Store_Exception(404, 'Published project not found.', 'SPACE_PROJECT_NOT_FOUND');
            }
            $pub = $this->normalize_published($index['projects'][$project_id]);
            $comment = array(
                'id' => $this->uuid_v4(),
                'authorName' => $author,
                'authorAvatar' => $this->sanitize_avatar($params['authorAvatar'] ?? null) ?? 'preset:cat',
                'teamName' => !empty($params['teamName']) ? substr((string) $params['teamName'], 0, 48) : null,
                'teamIcon' => !empty($params['teamIcon']) ? substr((string) $params['teamIcon'], 0, 64) : null,
                'text' => $text,
                'createdAt' => $this->now_ms()
            );
            $pub['comments'][] = $comment;
            if (count($pub['comments']) > 200) {
                $pub['comments'] = array_slice($pub['comments'], -200);
            }
            $index['projects'][$project_id]['published'] = $pub;
            $this->write_index($index);
            return array('comment' => $comment, 'commentsCount' => count($pub['comments']));
        });
    }

    public function increment_published_remixes($project_id) {
        $this->with_lock(function () use ($project_id) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                return;
            }
            $pub = $this->normalize_published($index['projects'][$project_id]);
            $pub['remixes']++;
            $index['projects'][$project_id]['published'] = $pub;
            $this->write_index($index);
        });
    }

    public function sync_published_reaction_counts($project_id, $counts) {
        $this->with_lock(function () use ($project_id, $counts) {
            $index = $this->read_index();
            if (!isset($index['projects'][$project_id])) {
                return;
            }
            $pub = $this->normalize_published($index['projects'][$project_id]);
            if (is_array($counts)) {
                if (isset($counts['likes'])) {
                    $pub['likes'] = (int) $counts['likes'];
                }
                if (isset($counts['dislikes'])) {
                    $pub['dislikes'] = (int) $counts['dislikes'];
                }
                if (isset($counts['stars'])) {
                    $pub['stars'] = (int) $counts['stars'];
                }
            }
            $index['projects'][$project_id]['published'] = $pub;
            $this->write_index($index);
        });
    }

    public function list_projects_for_team($team_id) {
        if (!$team_id) {
            return array();
        }
        $index = $this->read_index();
        $out = array();
        foreach ($index['projects'] as $p) {
            if (($p['teamId'] ?? null) !== $team_id) {
                continue;
            }
            $active_members = 0;
            foreach (($p['members'] ?? array()) as $m) {
                if (empty($m['kicked'])) {
                    $active_members++;
                }
            }
            $out[] = array(
                'id' => $p['id'],
                'name' => $p['name'],
                'ownerName' => $p['ownerName'],
                'teamInviteCode' => $p['teamInviteCode'] ?? null,
                'isPublished' => !empty($p['published']['isPublished']),
                'updatedAt' => $p['updatedAt'],
                'memberCount' => $active_members
            );
        }
        usort($out, function ($a, $b) {
            return (int) ($b['updatedAt'] ?? 0) - (int) ($a['updatedAt'] ?? 0);
        });
        return $out;
    }

    public function sync_team_metadata_on_projects($team_id, $updates) {
        $this->with_lock(function () use ($team_id, $updates) {
            $index = $this->read_index();
            $changed = false;
            foreach ($index['projects'] as &$p) {
                if (($p['teamId'] ?? null) !== $team_id) {
                    continue;
                }
                if (isset($updates['name'])) {
                    $p['teamName'] = $updates['name'];
                    $changed = true;
                }
                if (isset($updates['icon'])) {
                    $p['teamIcon'] = $updates['icon'];
                    $changed = true;
                }
                if (!empty($updates['avatarUpdates']['memberKey'])) {
                    $mk = $updates['avatarUpdates']['memberKey'];
                    if (isset($p['members'][$mk])) {
                        if (!empty($updates['avatarUpdates']['avatar'])) {
                            $p['members'][$mk]['avatar'] = $updates['avatarUpdates']['avatar'];
                        }
                        if (!empty($updates['avatarUpdates']['displayName'])) {
                            $p['members'][$mk]['displayName'] = $updates['avatarUpdates']['displayName'];
                        }
                        $changed = true;
                    }
                }
            }
            if ($changed) {
                $this->write_index($index);
            }
        });
    }
}
