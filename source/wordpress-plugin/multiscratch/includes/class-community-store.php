<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Community_Store {
    private $root_dir;
    private $session_secret;
    private $teams_path;
    private $jams_path;
    private $notifications_path;
    private $reactions_path;
    private $lock_path;

    private static $member_colors = array(
        '#4F8CFF', '#F97316', '#10B981', '#EC4899', '#8B5CF6',
        '#06B6D4', '#EAB308', '#EF4444', '#14B8A6', '#6366F1'
    );

    public function __construct($root_dir, $session_secret) {
        $this->root_dir = rtrim((string) $root_dir, '/\\');
        $this->session_secret = (string) $session_secret;
        $this->teams_path = $this->root_dir . '/teams.json';
        $this->jams_path = $this->root_dir . '/jams.json';
        $this->notifications_path = $this->root_dir . '/notifications.json';
        $this->reactions_path = $this->root_dir . '/reactions.json';
        $this->lock_path = $this->root_dir . '/.community.lock';

        if (!is_dir($this->root_dir)) {
            wp_mkdir_p($this->root_dir);
        }
    }

    private function with_lock($callback) {
        $fp = fopen($this->lock_path, 'c+');
        if (!$fp) {
            throw new MultiScratch_Store_Exception(500, 'Unable to acquire community lock.', 'LOCK_ERROR');
        }
        try {
            if (!flock($fp, LOCK_EX)) {
                throw new MultiScratch_Store_Exception(500, 'Unable to lock community store.', 'LOCK_ERROR');
            }
            return $callback();
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    private function atomic_write($file_path, $content, $private_file = false) {
        $tmp = $file_path . '.' . bin2hex(random_bytes(5)) . '.tmp';
        $written = @file_put_contents($tmp, $content, LOCK_EX);
        if ($written === false) {
            throw new MultiScratch_Store_Exception(500, 'Failed to write community data.', 'WRITE_ERROR');
        }
        if ($private_file) {
            @chmod($tmp, 0600);
        }
        @rename($tmp, $file_path);
    }

    private function read_json($path, $default) {
        if (!file_exists($path)) {
            return $default;
        }
        $raw = @file_get_contents($path);
        $parsed = $raw ? json_decode($raw, true) : null;
        return is_array($parsed) ? $parsed : $default;
    }

    private function read_teams() {
        $data = $this->read_json($this->teams_path, array('teams' => array()));
        if (!isset($data['teams']) || !is_array($data['teams'])) {
            $data['teams'] = array();
        }
        return $data;
    }

    private function write_teams($data) {
        $this->atomic_write($this->teams_path, wp_json_encode($data, JSON_PRETTY_PRINT), true);
    }

    private function read_jams() {
        $data = $this->read_json($this->jams_path, array('jams' => array()));
        if (!isset($data['jams']) || !is_array($data['jams'])) {
            $data['jams'] = array();
        }
        return $data;
    }

    private function write_jams($data) {
        $this->atomic_write($this->jams_path, wp_json_encode($data, JSON_PRETTY_PRINT));
    }

    private function read_notifications() {
        $data = $this->read_json($this->notifications_path, array('items' => array()));
        if (!isset($data['items']) || !is_array($data['items'])) {
            $data['items'] = array();
        }
        return $data;
    }

    private function write_notifications($data) {
        $this->atomic_write($this->notifications_path, wp_json_encode($data, JSON_PRETTY_PRINT));
    }

    private function read_reactions() {
        $data = $this->read_json($this->reactions_path, array('targets' => array()));
        if (!isset($data['targets']) || !is_array($data['targets'])) {
            $data['targets'] = array();
        }
        return $data;
    }

    private function write_reactions($data) {
        $this->atomic_write($this->reactions_path, wp_json_encode($data, JSON_PRETTY_PRINT));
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

    private function pick_color($key) {
        $acc = 0;
        $len = strlen($key);
        for ($i = 0; $i < $len; $i++) {
            $acc = (($acc * 31) + ord($key[$i])) & 0x7fffffff;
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

    private function sanitize_avatar($raw, $fallback = 'preset:cat') {
        if (!is_string($raw)) {
            return $fallback;
        }
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return $fallback;
        }
        if (preg_match('/^preset:[a-z0-9_-]{1,32}$/i', $trimmed)) {
            return $trimmed;
        }
        if (strlen($trimmed) <= 95000 && preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/i', $trimmed)) {
            return $trimmed;
        }
        return $fallback;
    }

    private function sanitize_team_icon($raw, $fallback = 'team:rocket') {
        if (!is_string($raw)) {
            return $fallback;
        }
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return $fallback;
        }
        if (preg_match('/^team:[a-z0-9_-]{1,32}$/i', $trimmed)) {
            return $trimmed;
        }
        if (strlen($trimmed) <= 95000 && preg_match('/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/i', $trimmed)) {
            return $trimmed;
        }
        return $fallback;
    }

    private function sign_team_token($team_id, $member_key, $display_name, $pw_ver = 1) {
        $now = $this->now_ms();
        $payload = array(
            'kind' => 'team',
            'teamId' => $team_id,
            'memberKey' => $member_key,
            'displayName' => $display_name,
            'pwVer' => max(1, (int) $pw_ver),
            'iat' => $now,
            'exp' => $now + (30 * 24 * 3600 * 1000)
        );
        $encoded = $this->base64url_encode(wp_json_encode($payload));
        $sig = $this->base64url_encode(hash_hmac('sha256', $encoded, $this->session_secret, true));
        return $encoded . '.' . $sig;
    }

    public function verify_team_token($token) {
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
        if (!is_array($decoded) || ($decoded['kind'] ?? '') !== 'team' || empty($decoded['teamId']) || empty($decoded['memberKey'])) {
            return null;
        }
        if (!empty($decoded['exp']) && $this->now_ms() > (int) $decoded['exp']) {
            return null;
        }
        $data = $this->read_teams();
        $tid = $decoded['teamId'];
        if (!isset($data['teams'][$tid])) {
            return null;
        }
        $team = $data['teams'][$tid];
        $current_pw_ver = max(1, (int) ($team['passwordVersion'] ?? 1));
        $token_pw_ver = max(1, (int) ($decoded['pwVer'] ?? 1));
        if ($token_pw_ver !== $current_pw_ver) {
            return null;
        }
        $mkey = $decoded['memberKey'];
        $member = $team['members'][$mkey] ?? null;
        if (!$member || !empty($member['removed'])) {
            return null;
        }
        return array(
            'teamId' => $tid,
            'memberKey' => $mkey,
            'team' => $team,
            'member' => $this->sanitize_team_member($member)
        );
    }

    private function sanitize_team_member($m) {
        return array(
            'memberKey' => $m['memberKey'],
            'displayName' => $m['displayName'],
            'role' => $m['role'],
            'avatar' => $m['avatar'] ?? 'preset:cat',
            'color' => $m['color'] ?? $this->pick_color($m['memberKey']),
            'joinedAt' => $m['joinedAt']
        );
    }

    private function sanitize_team($team, $include_members = true, $include_invite = false) {
        $active = array();
        foreach (($team['members'] ?? array()) as $m) {
            if (empty($m['removed'])) {
                $active[] = $this->sanitize_team_member($m);
            }
        }
        $out = array(
            'id' => $team['id'],
            'name' => $team['name'],
            'description' => $team['description'] ?? '',
            'icon' => $team['icon'] ?? 'team:rocket',
            'ownerName' => $team['ownerName'],
            'ownerMemberKey' => $team['ownerMemberKey'],
            'memberCount' => count($active),
            'createdAt' => $team['createdAt'],
            'updatedAt' => $team['updatedAt']
        );
        if ($include_members) {
            $out['members'] = $active;
        } else {
            $out['membersPreview'] = array_slice($active, 0, 6);
        }
        if ($include_invite) {
            $out['inviteCode'] = $team['inviteCode'];
        }
        return $out;
    }

    public function create_team($params) {
        $name = trim((string) ($params['name'] ?? ''));
        $desc = substr(trim((string) ($params['description'] ?? '')), 0, 300);
        $owner_name = trim((string) ($params['ownerName'] ?? ''));
        $password = (string) ($params['password'] ?? '');
        $owner_pin = trim((string) ($params['ownerPin'] ?? ''));

        if (strlen($name) < 2 || strlen($name) > 48) {
            throw new MultiScratch_Store_Exception(400, 'Team name must be 2 to 48 characters.', 'INVALID_TEAM_NAME');
        }
        MultiScratch_Safety_Filter::assert_safe_text($name, 'Team name');
        MultiScratch_Safety_Filter::assert_safe_text($desc, 'Team description');
        if (strlen($password) < 6 || strlen($password) > 128) {
            throw new MultiScratch_Store_Exception(400, 'Team password must be 6 to 128 characters.', 'INVALID_TEAM_PASSWORD');
        }
        if ($owner_name === '' || strlen($owner_name) > 32) {
            throw new MultiScratch_Store_Exception(400, 'Your name must be 1 to 32 characters.', 'INVALID_OWNER_NAME');
        }
        MultiScratch_Safety_Filter::assert_safe_text($owner_name, 'Your name');
        if ($owner_pin === '') {
            $owner_pin = (string) random_int(100000, 999999);
        } elseif (strlen($owner_pin) < 6 || strlen($owner_pin) > 64) {
            throw new MultiScratch_Store_Exception(400, 'Owner PIN must be 6 to 64 characters.', 'INVALID_PIN');
        }

        $icon = $this->sanitize_team_icon($params['icon'] ?? 'team:rocket', 'team:rocket');
        $owner_avatar = $this->sanitize_avatar($params['ownerAvatar'] ?? 'preset:cat', 'preset:cat');

        return $this->with_lock(function () use ($name, $desc, $owner_name, $password, $owner_pin, $icon, $owner_avatar) {
            $data = $this->read_teams();
            $name_key = $this->normalize_key($name);
            foreach ($data['teams'] as $existing) {
                if ($existing['nameKey'] === $name_key) {
                    throw new MultiScratch_Store_Exception(409, 'A team with that name already exists.', 'TEAM_NAME_TAKEN');
                }
            }

            $invite_code = 'TM' . strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $this->base64url_encode(random_bytes(5))), 0, 6));
            if (strlen($invite_code) < 6) {
                $invite_code = 'TM' . strtoupper(bin2hex(random_bytes(3)));
            }

            $id = $this->uuid_v4();
            $now = $this->now_ms();
            $owner_token = bin2hex(random_bytes(24));
            $owner_key = $this->normalize_key($owner_name);

            $owner_member = array(
                'memberKey' => $owner_key,
                'displayName' => $owner_name,
                'role' => 'owner',
                'avatar' => $owner_avatar,
                'color' => $this->pick_color($owner_key),
                'joinedAt' => $now,
                'removed' => false
            );

            $team = array(
                'id' => $id,
                'name' => $name,
                'nameKey' => $name_key,
                'description' => $desc,
                'icon' => $icon,
                'inviteCode' => $invite_code,
                'passwordHash' => password_hash($password, PASSWORD_DEFAULT),
                'ownerPinHash' => password_hash($owner_pin, PASSWORD_DEFAULT),
                'ownerTokenHash' => hash('sha256', $owner_token),
                'ownerName' => $owner_name,
                'ownerMemberKey' => $owner_key,
                'passwordVersion' => 1,
                'members' => array($owner_key => $owner_member),
                'createdAt' => $now,
                'updatedAt' => $now
            );

            $data['teams'][$id] = $team;
            $this->write_teams($data);

            return array(
                'teamToken' => $this->sign_team_token($id, $owner_key, $owner_name, 1),
                'ownerPin' => $owner_pin,
                'ownerToken' => $owner_token,
                'team' => $this->sanitize_team($team, true, true),
                'member' => $this->sanitize_team_member($owner_member)
            );
        });
    }

    public function join_team($params) {
        $team_name = (string) ($params['teamName'] ?? '');
        $password = (string) ($params['password'] ?? '');
        $invite_code = strtoupper(trim((string) ($params['inviteCode'] ?? '')));
        $display_name = trim((string) ($params['displayName'] ?? ''));
        $owner_pin = trim((string) ($params['ownerPin'] ?? ''));
        $owner_token = (string) ($params['ownerToken'] ?? '');
        $raw_avatar = $params['avatar'] ?? null;

        if ($display_name === '' || strlen($display_name) > 32) {
            throw new MultiScratch_Store_Exception(400, 'Display name must be 1 to 32 characters.', 'INVALID_DISPLAY_NAME');
        }
        MultiScratch_Safety_Filter::assert_safe_text($display_name, 'Display name');

        return $this->with_lock(function () use ($team_name, $password, $invite_code, $display_name, $owner_pin, $owner_token, $raw_avatar) {
            $data = $this->read_teams();
            $found_id = null;
            $invited_ok = false;

            if ($invite_code !== '') {
                foreach ($data['teams'] as $tid => $t) {
                    if ($t['inviteCode'] === $invite_code) {
                        $found_id = $tid;
                        $invited_ok = true;
                        break;
                    }
                }
                if ($found_id === null) {
                    throw new MultiScratch_Store_Exception(404, 'Team invite code not found.', 'TEAM_INVITE_NOT_FOUND');
                }
            } else {
                $nkey = $this->normalize_key($team_name);
                foreach ($data['teams'] as $tid => $t) {
                    if ($t['nameKey'] === $nkey) {
                        $found_id = $tid;
                        break;
                    }
                }
                if ($found_id === null) {
                    throw new MultiScratch_Store_Exception(401, 'Invalid team name or password.', 'TEAM_AUTH_FAILED');
                }
            }

            $team = &$data['teams'][$found_id];
            $pw_ok = $password !== '' && password_verify($password, $team['passwordHash']);
            $pin_ok = $owner_pin !== '' && password_verify($owner_pin, $team['ownerPinHash']);
            $token_ok = $owner_token !== '' && hash_equals($team['ownerTokenHash'], hash('sha256', $owner_token));

            if (!$invited_ok && !$pw_ok && !$token_ok) {
                throw new MultiScratch_Store_Exception(401, 'Invalid team name or password.', 'TEAM_AUTH_FAILED');
            }

            $mkey = $this->normalize_key($display_name);
            $existing = $team['members'][$mkey] ?? null;
            if ($existing && !empty($existing['removed']) && !$pin_ok && !$token_ok) {
                throw new MultiScratch_Store_Exception(403, 'You were removed from this team by the Team Owner.', 'TEAM_MEMBER_REMOVED');
            }

            $is_claiming_owner = ($mkey === ($team['ownerMemberKey'] ?? '')) || ($existing && ($existing['role'] ?? '') === 'owner');
            if ($is_claiming_owner && !$pin_ok && !$token_ok) {
                throw new MultiScratch_Store_Exception(
                    403,
                    'Team Owner PIN or owner session is required to sign in as the Team Owner.',
                    'TEAM_OWNER_PIN_REQUIRED'
                );
            }

            $role = $existing ? $existing['role'] : 'member';
            if ($pin_ok || ($token_ok && $mkey === $team['ownerMemberKey'])) {
                $role = 'owner';
            }

            $fallback_av = ($existing && !empty($existing['avatar'])) ? $existing['avatar'] : 'preset:cat';
            $avatar = $raw_avatar ? $this->sanitize_avatar($raw_avatar, $fallback_av) : $fallback_av;
            $now = $this->now_ms();

            $member_obj = array(
                'memberKey' => $mkey,
                'displayName' => $display_name,
                'role' => $role,
                'avatar' => $avatar,
                'color' => ($existing && !empty($existing['color'])) ? $existing['color'] : $this->pick_color($mkey),
                'joinedAt' => $existing ? $existing['joinedAt'] : $now,
                'removed' => false
            );
            $team['members'][$mkey] = $member_obj;
            $team['updatedAt'] = $now;
            $this->write_teams($data);

            return array(
                'teamToken' => $this->sign_team_token($team['id'], $mkey, $display_name, (int) ($team['passwordVersion'] ?? 1)),
                'team' => $this->sanitize_team($team, true, true),
                'member' => $this->sanitize_team_member($member_obj)
            );
        });
    }

    public function update_team($team_id, $params) {
        return $this->with_lock(function () use ($team_id, $params) {
            $data = $this->read_teams();
            if (!isset($data['teams'][$team_id])) {
                throw new MultiScratch_Store_Exception(404, 'Team not found.', 'TEAM_NOT_FOUND');
            }
            $team = &$data['teams'][$team_id];
            if (array_key_exists('name', $params)) {
                $clean = trim((string) $params['name']);
                if (strlen($clean) < 2 || strlen($clean) > 48) {
                    throw new MultiScratch_Store_Exception(400, 'Team name must be 2 to 48 characters.', 'INVALID_TEAM_NAME');
                }
                MultiScratch_Safety_Filter::assert_safe_text($clean, 'Team name');
                $next_key = $this->normalize_key($clean);
                foreach ($data['teams'] as $tid => $other) {
                    if ($tid !== $team_id && $other['nameKey'] === $next_key) {
                        throw new MultiScratch_Store_Exception(409, 'Another team already uses that name.', 'TEAM_NAME_TAKEN');
                    }
                }
                $team['name'] = $clean;
                $team['nameKey'] = $next_key;
            }
            if (array_key_exists('description', $params)) {
                $clean_desc = substr(trim((string) $params['description']), 0, 300);
                MultiScratch_Safety_Filter::assert_safe_text($clean_desc, 'Team description');
                $team['description'] = $clean_desc;
            }
            if (array_key_exists('icon', $params)) {
                $team['icon'] = $this->sanitize_team_icon($params['icon'], $team['icon'] ?? 'team:rocket');
            }
            if (!empty($params['password'])) {
                $pw = (string) $params['password'];
                if (strlen($pw) < 6 || strlen($pw) > 128) {
                    throw new MultiScratch_Store_Exception(400, 'Team password must be 6 to 128 characters.', 'INVALID_TEAM_PASSWORD');
                }
                $team['passwordHash'] = password_hash($pw, PASSWORD_DEFAULT);
                $team['passwordVersion'] = ((int) ($team['passwordVersion'] ?? 1)) + 1;
            }
            $team['updatedAt'] = $this->now_ms();
            $this->write_teams($data);
            return $this->sanitize_team($team, true, true);
        });
    }

    public function issue_team_owner_token($team_id) {
        $data = $this->read_teams();
        if (!isset($data['teams'][$team_id])) {
            return null;
        }
        $team = $data['teams'][$team_id];
        return $this->sign_team_token(
            $team['id'],
            $team['ownerMemberKey'],
            $team['ownerName'],
            (int) ($team['passwordVersion'] ?? 1)
        );
    }

    public function update_member_profile($team_id, $member_key, $params) {
        return $this->with_lock(function () use ($team_id, $member_key, $params) {
            $data = $this->read_teams();
            if (!isset($data['teams'][$team_id])) {
                throw new MultiScratch_Store_Exception(404, 'Team not found.', 'TEAM_NOT_FOUND');
            }
            $team = &$data['teams'][$team_id];
            if (!isset($team['members'][$member_key]) || !empty($team['members'][$member_key]['removed'])) {
                throw new MultiScratch_Store_Exception(404, 'Team member not found.', 'MEMBER_NOT_FOUND');
            }
            $m = &$team['members'][$member_key];
            if (array_key_exists('displayName', $params)) {
                $clean = trim((string) $params['displayName']);
                if ($clean !== '' && strlen($clean) <= 32) {
                    MultiScratch_Safety_Filter::assert_safe_text($clean, 'Display name');
                    $m['displayName'] = $clean;
                    if ($m['role'] === 'owner') {
                        $team['ownerName'] = $clean;
                    }
                }
            }
            if (array_key_exists('avatar', $params)) {
                $m['avatar'] = $this->sanitize_avatar($params['avatar'], $m['avatar'] ?? 'preset:cat');
            }
            $team['updatedAt'] = $this->now_ms();
            $this->write_teams($data);
            return array(
                'team' => $this->sanitize_team($team, true, true),
                'member' => $this->sanitize_team_member($m)
            );
        });
    }

    public function remove_team_member($team_id, $target_key) {
        $key = $this->normalize_key($target_key);
        return $this->with_lock(function () use ($team_id, $key) {
            $data = $this->read_teams();
            if (!isset($data['teams'][$team_id])) {
                throw new MultiScratch_Store_Exception(404, 'Team not found.', 'TEAM_NOT_FOUND');
            }
            $team = &$data['teams'][$team_id];
            if (!isset($team['members'][$key]) || !empty($team['members'][$key]['removed'])) {
                throw new MultiScratch_Store_Exception(404, 'Member not found.', 'MEMBER_NOT_FOUND');
            }
            if ($team['members'][$key]['role'] === 'owner') {
                throw new MultiScratch_Store_Exception(400, 'Cannot remove the team owner.', 'CANNOT_REMOVE_OWNER');
            }
            $team['members'][$key]['removed'] = true;
            $team['updatedAt'] = $this->now_ms();
            $this->write_teams($data);
            return $this->sanitize_team($team, true, true);
        });
    }

    public function list_teams($query = '') {
        $q = $this->normalize_key($query);
        $data = $this->read_teams();
        $list = array();
        foreach ($data['teams'] as $team) {
            if ($q !== '') {
                $hay = $this->normalize_key(($team['name'] ?? '') . ' ' . ($team['description'] ?? '') . ' ' . ($team['ownerName'] ?? ''));
                if (strpos($hay, $q) === false) {
                    continue;
                }
            }
            $list[] = $team;
        }
        usort($list, function ($a, $b) {
            return (int) ($b['updatedAt'] ?? $b['createdAt']) - (int) ($a['updatedAt'] ?? $a['createdAt']);
        });
        $items = array();
        foreach ($list as $t) {
            $items[] = $this->sanitize_team($t, false, false);
        }
        return array(
            'items' => $items,
            'total' => count($data['teams'])
        );
    }

    public function get_team_details($team_id, $requester_key = null) {
        $data = $this->read_teams();
        if (!isset($data['teams'][$team_id])) {
            throw new MultiScratch_Store_Exception(404, 'Team not found.', 'TEAM_NOT_FOUND');
        }
        $team = $data['teams'][$team_id];
        $is_member = $requester_key && isset($team['members'][$requester_key]) && empty($team['members'][$requester_key]['removed']);
        return $this->sanitize_team($team, true, (bool) $is_member);
    }

    // --- NOTIFICATIONS ---
    public function push_notification($params) {
        return $this->with_lock(function () use ($params) {
            $data = $this->read_notifications();
            $team_ids = array();
            if (!empty($params['teamIds']) && is_array($params['teamIds'])) {
                foreach ($params['teamIds'] as $tid) {
                    if ($tid) {
                        $team_ids[] = (string) $tid;
                    }
                }
            }
            $team_ids = array_values(array_unique($team_ids));
            $entry = array(
                'id' => $this->uuid_v4(),
                'type' => (string) ($params['type'] ?? 'info'),
                'title' => substr((string) ($params['title'] ?? 'Notification'), 0, 120),
                'message' => substr((string) ($params['message'] ?? ''), 0, 280),
                'actorName' => (string) ($params['actorName'] ?? ''),
                'actorAvatar' => $params['actorAvatar'] ?? null,
                'teamId' => $params['teamId'] ?? ($team_ids[0] ?? null),
                'teamIds' => $team_ids,
                'excludeMemberKey' => !empty($params['excludeMemberKey']) ? $this->normalize_key($params['excludeMemberKey']) : null,
                'teamName' => $params['teamName'] ?? null,
                'teamIcon' => $params['teamIcon'] ?? null,
                'projectId' => $params['projectId'] ?? null,
                'projectName' => $params['projectName'] ?? null,
                'inviteCode' => $params['inviteCode'] ?? null,
                'jamId' => $params['jamId'] ?? null,
                'readBy' => array(),
                'createdAt' => $this->now_ms()
            );
            array_unshift($data['items'], $entry);
            if (count($data['items']) > 500) {
                $data['items'] = array_slice($data['items'], 0, 500);
            }
            $this->write_notifications($data);
            return $entry;
        });
    }

    public function get_notifications_for_auths($team_auths, $limit = 40) {
        $map = array();
        foreach ($team_auths as $auth) {
            if (!empty($auth['teamId']) && !empty($auth['memberKey'])) {
                $map[$auth['teamId']] = $auth['memberKey'];
            }
        }
        $data = $this->read_notifications();
        $matching = array();
        $unread = 0;

        foreach ($data['items'] as $item) {
            $reader_key = null;
            foreach (($item['teamIds'] ?? array()) as $tid) {
                if (isset($map[$tid])) {
                    $reader_key = $map[$tid];
                    break;
                }
            }
            if ($reader_key === null) {
                continue;
            }
            if (!empty($item['excludeMemberKey']) && $item['excludeMemberKey'] === $reader_key) {
                continue;
            }
            $read = !empty($item['readBy'][$reader_key]);
            if (!$read) {
                $unread++;
            }
            if (count($matching) < $limit) {
                $matching[] = array(
                    'id' => $item['id'],
                    'type' => $item['type'],
                    'title' => $item['title'],
                    'message' => $item['message'],
                    'actorName' => $item['actorName'],
                    'actorAvatar' => $item['actorAvatar'] ?? null,
                    'teamId' => $item['teamId'] ?? null,
                    'teamName' => $item['teamName'] ?? null,
                    'teamIcon' => $item['teamIcon'] ?? null,
                    'projectId' => $item['projectId'] ?? null,
                    'projectName' => $item['projectName'] ?? null,
                    'inviteCode' => $item['inviteCode'] ?? null,
                    'jamId' => $item['jamId'] ?? null,
                    'createdAt' => $item['createdAt'],
                    'read' => $read
                );
            }
        }

        return array(
            'items' => $matching,
            'unreadCount' => $unread
        );
    }

    public function mark_notifications_read($team_auths, $ids = 'all') {
        $reader_keys = array();
        $allowed_teams = array();
        foreach ($team_auths as $auth) {
            if (!empty($auth['teamId']) && !empty($auth['memberKey'])) {
                $reader_keys[$auth['memberKey']] = true;
                $allowed_teams[$auth['teamId']] = true;
            }
        }
        if (empty($reader_keys)) {
            return array('marked' => 0);
        }
        $mark_all = ($ids === 'all' || !is_array($ids));
        $id_set = $mark_all ? null : array_flip(array_map('strval', $ids));

        return $this->with_lock(function () use ($reader_keys, $allowed_teams, $mark_all, $id_set) {
            $data = $this->read_notifications();
            $marked = 0;
            foreach ($data['items'] as &$item) {
                $belongs = false;
                foreach (($item['teamIds'] ?? array()) as $tid) {
                    if (isset($allowed_teams[$tid])) {
                        $belongs = true;
                        break;
                    }
                }
                if (!$belongs) {
                    continue;
                }
                if (!$mark_all && !isset($id_set[$item['id']])) {
                    continue;
                }
                if (!isset($item['readBy']) || !is_array($item['readBy'])) {
                    $item['readBy'] = array();
                }
                foreach (array_keys($reader_keys) as $rk) {
                    if (empty($item['readBy'][$rk])) {
                        $item['readBy'][$rk] = true;
                        $marked++;
                    }
                }
            }
            if ($marked > 0) {
                $this->write_notifications($data);
            }
            return array('marked' => $marked);
        });
    }

    // --- GAME JAMS ---
    private function compute_jam_status($jam) {
        $now = $this->now_ms();
        if ($now < (int) $jam['startsAt']) {
            return 'upcoming';
        }
        if ($now > (int) $jam['endsAt']) {
            return 'ended';
        }
        return 'active';
    }

    private function sanitize_jam($jam, $include_entries = false) {
        $entries = isset($jam['entries']) && is_array($jam['entries']) ? $jam['entries'] : array();
        usort($entries, function ($a, $b) {
            $va = (int) ($a['votes'] ?? 0);
            $vb = (int) ($b['votes'] ?? 0);
            if ($vb !== $va) {
                return $vb - $va;
            }
            return (int) ($a['submittedAt'] ?? 0) - (int) ($b['submittedAt'] ?? 0);
        });
        $total_votes = 0;
        foreach ($entries as $e) {
            $total_votes += (int) ($e['votes'] ?? 0);
        }
        $out = array(
            'id' => $jam['id'],
            'title' => $jam['title'],
            'theme' => $jam['theme'],
            'description' => $jam['description'] ?? '',
            'rules' => $jam['rules'] ?? '',
            'accentColor' => $jam['accentColor'] ?? '#6366f1',
            'icon' => $jam['icon'] ?? '🏆',
            'hostName' => $jam['hostName'],
            'hostAvatar' => $jam['hostAvatar'] ?? null,
            'hostTeamId' => $jam['hostTeamId'] ?? null,
            'hostTeamName' => $jam['hostTeamName'] ?? null,
            'hostTeamIcon' => $jam['hostTeamIcon'] ?? null,
            'startsAt' => (int) $jam['startsAt'],
            'endsAt' => (int) $jam['endsAt'],
            'status' => $this->compute_jam_status($jam),
            'entryCount' => count($entries),
            'totalVotes' => $total_votes,
            'createdAt' => (int) $jam['createdAt']
        );
        if ($include_entries) {
            $clean_entries = array();
            foreach ($entries as $e) {
                $clean_entries[] = array(
                    'projectId' => $e['projectId'],
                    'projectName' => $e['projectName'],
                    'ownerName' => $e['ownerName'],
                    'ownerAvatar' => $e['ownerAvatar'] ?? null,
                    'teamName' => $e['teamName'] ?? null,
                    'teamIcon' => $e['teamIcon'] ?? null,
                    'thumbnail' => $e['thumbnail'] ?? null,
                    'description' => $e['description'] ?? '',
                    'note' => $e['note'] ?? '',
                    'submittedAt' => (int) $e['submittedAt'],
                    'votes' => (int) ($e['votes'] ?? 0)
                );
            }
            $out['entries'] = $clean_entries;
        } else {
            $tops = array();
            foreach (array_slice($entries, 0, 3) as $e) {
                $tops[] = array(
                    'projectId' => $e['projectId'],
                    'projectName' => $e['projectName'],
                    'thumbnail' => $e['thumbnail'] ?? null,
                    'votes' => (int) ($e['votes'] ?? 0)
                );
            }
            $out['topEntries'] = $tops;
        }
        return $out;
    }

    public function create_jam($params) {
        $title = trim((string) ($params['title'] ?? ''));
        $theme = trim((string) ($params['theme'] ?? ''));
        $host_name = substr(trim((string) ($params['hostName'] ?? 'Host')), 0, 32);
        if ($host_name === '') {
            $host_name = 'Host';
        }
        if (strlen($title) < 2 || strlen($title) > 80) {
            throw new MultiScratch_Store_Exception(400, 'Jam title must be 2 to 80 characters.', 'INVALID_JAM_TITLE');
        }
        if (strlen($theme) < 2 || strlen($theme) > 120) {
            throw new MultiScratch_Store_Exception(400, 'Jam theme must be 2 to 120 characters.', 'INVALID_JAM_THEME');
        }
        $clean_desc = substr(trim((string) ($params['description'] ?? '')), 0, 1200);
        $clean_rules = substr(trim((string) ($params['rules'] ?? '')), 0, 1200);
        MultiScratch_Safety_Filter::assert_safe_text($title, 'Jam title');
        MultiScratch_Safety_Filter::assert_safe_text($theme, 'Jam theme');
        MultiScratch_Safety_Filter::assert_safe_text($clean_desc, 'Jam description');
        MultiScratch_Safety_Filter::assert_safe_text($clean_rules, 'Jam rules');
        MultiScratch_Safety_Filter::assert_safe_text($host_name, 'Host name');
        $now = $this->now_ms();
        $starts = !empty($params['startsAt']) ? (int) $params['startsAt'] : $now;
        $ends = !empty($params['endsAt']) ? (int) $params['endsAt'] : ($starts + 7 * 24 * 3600 * 1000);
        if ($ends <= $starts) {
            throw new MultiScratch_Store_Exception(400, 'Jam end time must be after start time.', 'INVALID_JAM_DATES');
        }
        $color = (string) ($params['accentColor'] ?? '#6366f1');
        if (!preg_match('/^#[0-9a-f]{6}$/i', $color)) {
            $color = '#6366f1';
        }
        $host_team = isset($params['hostTeam']) && is_array($params['hostTeam']) ? $params['hostTeam'] : null;

        return $this->with_lock(function () use ($title, $theme, $params, $clean_desc, $clean_rules, $host_name, $color, $starts, $ends, $now, $host_team) {
            $data = $this->read_jams();
            $id = $this->uuid_v4();
            $jam = array(
                'id' => $id,
                'title' => $title,
                'theme' => $theme,
                'description' => $clean_desc,
                'rules' => $clean_rules,
                'accentColor' => $color,
                'icon' => substr((string) ($params['icon'] ?? 'jam:trophy'), 0, 32),
                'hostName' => $host_name,
                'hostAvatar' => $this->sanitize_avatar($params['hostAvatar'] ?? null, null),
                'hostTeamId' => $host_team['id'] ?? null,
                'hostTeamName' => $host_team['name'] ?? null,
                'hostTeamIcon' => $host_team['icon'] ?? null,
                'startsAt' => $starts,
                'endsAt' => $ends,
                'entries' => array(),
                'createdAt' => $now
            );
            $data['jams'][$id] = $jam;
            $this->write_jams($data);
            return $this->sanitize_jam($jam, true);
        });
    }

    public function list_jams($query = '', $status = 'all') {
        $q = $this->normalize_key($query);
        $data = $this->read_jams();
        $matching = array();
        $active_count = 0;

        foreach ($data['jams'] as $jam) {
            $st = $this->compute_jam_status($jam);
            if ($st === 'active') {
                $active_count++;
            }
            if ($status !== 'all' && $st !== $status) {
                continue;
            }
            if ($q !== '') {
                $hay = $this->normalize_key(($jam['title'] ?? '') . ' ' . ($jam['theme'] ?? '') . ' ' . ($jam['description'] ?? '') . ' ' . ($jam['hostName'] ?? '') . ' ' . ($jam['hostTeamName'] ?? ''));
                if (strpos($hay, $q) === false) {
                    continue;
                }
            }
            $matching[] = $jam;
        }

        usort($matching, function ($a, $b) {
            $rank = array('active' => 0, 'upcoming' => 1, 'ended' => 2);
            $ra = $rank[$this->compute_jam_status($a)] ?? 3;
            $rb = $rank[$this->compute_jam_status($b)] ?? 3;
            if ($ra !== $rb) {
                return $ra - $rb;
            }
            return (int) $b['createdAt'] - (int) $a['createdAt'];
        });

        $items = array();
        foreach ($matching as $j) {
            $items[] = $this->sanitize_jam($j, false);
        }

        return array(
            'items' => $items,
            'total' => count($data['jams']),
            'activeCount' => $active_count
        );
    }

    public function get_jam($jam_id) {
        $data = $this->read_jams();
        if (!isset($data['jams'][$jam_id])) {
            throw new MultiScratch_Store_Exception(404, 'Game Jam not found.', 'JAM_NOT_FOUND');
        }
        return $this->sanitize_jam($data['jams'][$jam_id], true);
    }

    public function submit_jam_entry($jam_id, $entry_params) {
        $note_text = substr(trim((string) ($entry_params['note'] ?? '')), 0, 240);
        MultiScratch_Safety_Filter::assert_safe_text($note_text, 'Submission note');
        return $this->with_lock(function () use ($jam_id, $entry_params, $note_text) {
            $data = $this->read_jams();
            if (!isset($data['jams'][$jam_id])) {
                throw new MultiScratch_Store_Exception(404, 'Game Jam not found.', 'JAM_NOT_FOUND');
            }
            $jam = &$data['jams'][$jam_id];
            if ($this->compute_jam_status($jam) === 'ended') {
                throw new MultiScratch_Store_Exception(400, 'This Game Jam has already ended.', 'JAM_ENDED');
            }
            $pid = (string) ($entry_params['projectId'] ?? '');
            foreach ($jam['entries'] as $existing) {
                if ($existing['projectId'] === $pid) {
                    throw new MultiScratch_Store_Exception(409, 'This project is already submitted to this Game Jam.', 'ALREADY_SUBMITTED');
                }
            }
            $jam['entries'][] = array(
                'projectId' => $pid,
                'projectName' => (string) ($entry_params['projectName'] ?? 'Untitled'),
                'ownerName' => (string) ($entry_params['ownerName'] ?? 'Owner'),
                'ownerAvatar' => $this->sanitize_avatar($entry_params['ownerAvatar'] ?? null, null),
                'teamName' => $entry_params['teamName'] ?? null,
                'teamIcon' => $entry_params['teamIcon'] ?? null,
                'thumbnail' => $entry_params['thumbnail'] ?? null,
                'description' => substr((string) ($entry_params['description'] ?? ''), 0, 400),
                'note' => $note_text,
                'submittedAt' => $this->now_ms(),
                'votes' => 0,
                'voters' => array()
            );
            $this->write_jams($data);
            return $this->sanitize_jam($jam, true);
        });
    }

    public function vote_jam_entry($jam_id, $project_id, $voter_key) {
        return $this->with_lock(function () use ($jam_id, $project_id, $voter_key) {
            $data = $this->read_jams();
            if (!isset($data['jams'][$jam_id])) {
                throw new MultiScratch_Store_Exception(404, 'Game Jam not found.', 'JAM_NOT_FOUND');
            }
            $jam = &$data['jams'][$jam_id];
            $found_idx = -1;
            foreach ($jam['entries'] as $idx => $e) {
                if ($e['projectId'] === $project_id) {
                    $found_idx = $idx;
                    break;
                }
            }
            if ($found_idx < 0) {
                throw new MultiScratch_Store_Exception(404, 'Jam entry not found.', 'ENTRY_NOT_FOUND');
            }
            $clean_voter = $this->normalize_key($voter_key);
            if ($clean_voter === '') {
                $clean_voter = 'anonymous';
            }
            $voters = isset($jam['entries'][$found_idx]['voters']) && is_array($jam['entries'][$found_idx]['voters'])
                ? $jam['entries'][$found_idx]['voters']
                : array();
            $pos = array_search($clean_voter, $voters, true);
            if ($pos !== false) {
                array_splice($voters, $pos, 1);
                $voted = false;
            } else {
                $voters[] = $clean_voter;
                $voted = true;
            }
            $jam['entries'][$found_idx]['voters'] = array_values($voters);
            $jam['entries'][$found_idx]['votes'] = count($voters);
            $this->write_jams($data);
            return array(
                'voted' => $voted,
                'votes' => $jam['entries'][$found_idx]['votes'],
                'jam' => $this->sanitize_jam($jam, true)
            );
        });
    }

    // --- UNIFIED REACTIONS (FOLLOW, LIKE, DISLIKE, STAR) ---
    private function make_reaction_key($target_type, $target_id) {
        $clean_type = strtolower(trim((string) $target_type));
        $clean_id = substr(strtolower(trim((string) $target_id)), 0, 120);
        if (!in_array($clean_type, array('space_project', 'scratch_project', 'team', 'creator'), true) || $clean_id === '') {
            throw new MultiScratch_Store_Exception(400, 'Invalid reaction target.', 'INVALID_REACTION_TARGET');
        }
        return $clean_type . ':' . $clean_id;
    }

    private function summarize_reaction_record($rec, $clean_voter) {
        $likes = isset($rec['likes']) && is_array($rec['likes']) ? $rec['likes'] : array();
        $dislikes = isset($rec['dislikes']) && is_array($rec['dislikes']) ? $rec['dislikes'] : array();
        $stars = isset($rec['stars']) && is_array($rec['stars']) ? $rec['stars'] : array();
        $follows = isset($rec['follows']) && is_array($rec['follows']) ? $rec['follows'] : array();
        return array(
            'counts' => array(
                'likes' => count($likes),
                'dislikes' => count($dislikes),
                'stars' => count($stars),
                'follows' => count($follows)
            ),
            'mine' => array(
                'liked' => $clean_voter !== '' ? in_array($clean_voter, $likes, true) : false,
                'disliked' => $clean_voter !== '' ? in_array($clean_voter, $dislikes, true) : false,
                'starred' => $clean_voter !== '' ? in_array($clean_voter, $stars, true) : false,
                'followed' => $clean_voter !== '' ? in_array($clean_voter, $follows, true) : false
            )
        );
    }

    public function toggle_reaction($params) {
        $map = array(
            'like' => 'likes',
            'dislike' => 'dislikes',
            'star' => 'stars',
            'follow' => 'follows'
        );
        $action = (string) ($params['action'] ?? '');
        if (!isset($map[$action])) {
            throw new MultiScratch_Store_Exception(400, 'Reaction action must be like, dislike, star, or follow.', 'INVALID_REACTION_ACTION');
        }
        $field = $map[$action];
        $target_key = $this->make_reaction_key($params['targetType'] ?? '', $params['targetId'] ?? '');
        $clean_voter = $this->normalize_key($params['voterKey'] ?? 'anonymous');
        if ($clean_voter === '') {
            $clean_voter = 'anonymous';
        }

        return $this->with_lock(function () use ($target_key, $action, $field, $clean_voter) {
            $data = $this->read_reactions();
            if (!isset($data['targets'][$target_key]) || !is_array($data['targets'][$target_key])) {
                $data['targets'][$target_key] = array(
                    'likes' => array(),
                    'dislikes' => array(),
                    'stars' => array(),
                    'follows' => array()
                );
            }
            $rec = &$data['targets'][$target_key];
            foreach (array('likes', 'dislikes', 'stars', 'follows') as $f) {
                if (!isset($rec[$f]) || !is_array($rec[$f])) {
                    $rec[$f] = array();
                }
            }
            $pos = array_search($clean_voter, $rec[$field], true);
            if ($pos !== false) {
                array_splice($rec[$field], $pos, 1);
                $rec[$field] = array_values($rec[$field]);
                $active = false;
            } else {
                $rec[$field][] = $clean_voter;
                $active = true;
                if ($field === 'likes') {
                    $rec['dislikes'] = array_values(array_filter($rec['dislikes'], function ($v) use ($clean_voter) {
                        return $v !== $clean_voter;
                    }));
                } elseif ($field === 'dislikes') {
                    $rec['likes'] = array_values(array_filter($rec['likes'], function ($v) use ($clean_voter) {
                        return $v !== $clean_voter;
                    }));
                }
            }
            $this->write_reactions($data);
            $summary = $this->summarize_reaction_record($rec, $clean_voter);
            return array(
                'targetKey' => $target_key,
                'action' => $action,
                'active' => $active,
                'counts' => $summary['counts'],
                'mine' => $summary['mine']
            );
        });
    }

    public function get_reactions_batch($target_keys, $voter_key = '') {
        $clean_voter = $this->normalize_key($voter_key);
        $data = $this->read_reactions();
        $items = array();
        if (is_array($target_keys)) {
            foreach (array_slice($target_keys, 0, 100) as $raw_key) {
                $key = strtolower(trim((string) $raw_key));
                if ($key === '' || strpos($key, ':') === false) {
                    continue;
                }
                $rec = $data['targets'][$key] ?? array();
                $items[$key] = $this->summarize_reaction_record($rec, $clean_voter);
            }
        }
        return array('items' => $items);
    }
}
