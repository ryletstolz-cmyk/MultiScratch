<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_REST_API {
    const NAMESPACE_NAME = 'multiscratch/v1';

    private static function send_no_cache_headers() {
        if (!defined('DONOTCACHEPAGE')) {
            define('DONOTCACHEPAGE', true);
        }
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        header('Pragma: no-cache');
        header('Expires: 0');
        header('X-Accel-Expires: 0');
    }

    private static function respond_json($data, $status = 200) {
        $resp = new WP_REST_Response($data, $status);
        $resp->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        $resp->header('Pragma', 'no-cache');
        $resp->header('Expires', '0');
        $resp->header('X-Accel-Expires', '0');
        $resp->header('X-Content-Type-Options', 'nosniff');
        $resp->header('X-Frame-Options', 'SAMEORIGIN');
        $resp->header('Referrer-Policy', 'no-referrer');
        $resp->header('Permissions-Policy', 'microphone=(), camera=()');
        $resp->header('Access-Control-Allow-Origin', '*');
        $resp->header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
        $resp->header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-MultiScratch-Token, X-MultiScratch-Team-Token, X-MultiScratch-Team-Tokens');
        $resp->header('Access-Control-Expose-Headers', 'X-Project-Revision');
        return $resp;
    }

    private static function get_client_ip($request) {
        return !empty($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : 'local';
    }

    private static function rate_key($prefix, $request, $target = '') {
        return 'ms_rl_' . md5($prefix . '|' . self::get_client_ip($request) . '|' . strtolower(trim((string) $target)));
    }

    private static function global_rate_key($prefix, $target = '') {
        return 'ms_rlg_' . md5($prefix . '|' . strtolower(trim((string) $target)));
    }

    private static function assert_not_banned($request, $display_name = '') {
        if (!class_exists('MultiScratch_Moderation')) {
            return;
        }
        $ban = MultiScratch_Moderation::find_active_ban(self::get_client_ip($request), $display_name);
        if ($ban) {
            throw new MultiScratch_Store_Exception(403, MultiScratch_Moderation::format_ban_message($ban), 'USER_BANNED');
        }
    }

    private static function assert_site_feature($feature_key = null, $disabled_msg = 'This feature is currently disabled by the site administrator.') {
        if (!class_exists('MultiScratch_Moderation')) {
            return MultiScratch_Moderation::get_default_settings();
        }
        $settings = MultiScratch_Moderation::get_settings();
        if (!empty($settings['maintenanceMode'])) {
            throw new MultiScratch_Store_Exception(503, $settings['maintenanceMessage'], 'MAINTENANCE_MODE');
        }
        if ($feature_key !== null && empty($settings[$feature_key])) {
            throw new MultiScratch_Store_Exception(403, $disabled_msg, 'FEATURE_DISABLED');
        }
        return $settings;
    }

    private static function check_auth_rate_limit($key, $max_attempts = 8) {
        $hits = get_transient($key);
        if (is_array($hits) && count($hits) >= $max_attempts) {
            return self::respond_json(array(
                'error' => 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
                'code' => 'RATE_LIMITED'
            ), 429);
        }
        return null;
    }

    private static function record_auth_failure($key, $window_seconds = 900) {
        $now = time();
        $hits = get_transient($key);
        if (!is_array($hits)) {
            $hits = array();
        }
        $cutoff = $now - $window_seconds;
        $filtered = array();
        foreach ($hits as $ts) {
            if ((int) $ts >= $cutoff) {
                $filtered[] = (int) $ts;
            }
        }
        $filtered[] = $now;
        set_transient($key, $filtered, $window_seconds);
    }

    private static function clear_auth_failures($key) {
        delete_transient($key);
    }

    private static function handle_error($err) {
        if ($err instanceof MultiScratch_Store_Exception) {
            return self::respond_json(array(
                'error' => $err->getMessage(),
                'code' => $err->error_code
            ), $err->status);
        }
        return self::respond_json(array('error' => 'Internal server error.'), 500);
    }

    private static function extract_token($request) {
        $custom = $request->get_header('x-multiscratch-token');
        if ($custom && trim((string) $custom) !== '') {
            return trim((string) $custom);
        }
        $auth_header = (string) $request->get_header('authorization');
        if (strpos($auth_header, 'Bearer ') === 0) {
            return trim(substr($auth_header, 7));
        }
        $query_token = $request->get_param('token');
        if ($query_token && is_string($query_token)) {
            return trim($query_token);
        }
        return null;
    }

    private static function require_auth($request, $allowed_roles = null) {
        self::send_no_cache_headers();
        $store = multiscratch_get_store();
        $token = self::extract_token($request);
        $auth = $store->verify_token($token);
        if (!$auth) {
            return new WP_Error('multiscratch_unauth', 'Authentication required or session expired.', array('status' => 401));
        }
        $id = $request->get_param('id');
        if ($id && $id !== $auth['projectId']) {
            return new WP_Error('multiscratch_wrong_project', 'Token does not match this project.', array('status' => 403));
        }
        if (is_array($allowed_roles) && !in_array($auth['member']['role'], $allowed_roles, true)) {
            return new WP_Error(
                'multiscratch_forbidden',
                'Permission denied. Required role: ' . implode(' or ', $allowed_roles) . '.',
                array('status' => 403)
            );
        }
        return $auth;
    }

    private static function extract_team_tokens($request) {
        $tokens = array();
        $single = $request->get_header('x-multiscratch-team-token');
        if ($single && trim((string) $single) !== '') {
            $tokens[] = trim((string) $single);
        }
        $qsingle = $request->get_param('teamToken');
        if ($qsingle && is_string($qsingle) && trim($qsingle) !== '' && !in_array(trim($qsingle), $tokens, true)) {
            $tokens[] = trim($qsingle);
        }
        $multi = $request->get_header('x-multiscratch-team-tokens');
        if ($multi && trim((string) $multi) !== '') {
            foreach (explode(',', (string) $multi) as $t) {
                $clean = trim($t);
                if ($clean !== '' && !in_array($clean, $tokens, true)) {
                    $tokens[] = $clean;
                }
            }
        }
        $qmulti = $request->get_param('teamTokens');
        if ($qmulti && is_string($qmulti) && trim($qmulti) !== '') {
            foreach (explode(',', $qmulti) as $t) {
                $clean = trim($t);
                if ($clean !== '' && !in_array($clean, $tokens, true)) {
                    $tokens[] = $clean;
                }
            }
        }
        $cs = multiscratch_get_community_store();
        $verified = array();
        foreach (array_slice($tokens, 0, 20) as $tok) {
            $auth = $cs->verify_team_token($tok);
            if ($auth) {
                $verified[] = $auth;
            }
        }
        return $verified;
    }

    private static function resolve_active_team($request, $requested_team_id = null) {
        $auths = self::extract_team_tokens($request);
        if (empty($auths)) {
            return null;
        }
        if ($requested_team_id) {
            foreach ($auths as $a) {
                if ($a['teamId'] === $requested_team_id) {
                    return $a;
                }
            }
            return null;
        }
        return $auths[0];
    }

    private static function notify_team_project_created($team_auth, $result, $verb = 'created project') {
        if (!$team_auth || empty($result['project'])) {
            return;
        }
        $proj = $result['project'];
        multiscratch_get_community_store()->push_notification(array(
            'teamIds' => array($team_auth['teamId']),
            'excludeMemberKey' => $team_auth['memberKey'],
            'type' => 'team_project_invite',
            'title' => $proj['ownerName'] . ' ' . $verb . ' "' . $proj['name'] . '"',
            'message' => 'Your team "' . $team_auth['team']['name'] . '" was automatically invited! Click Open Project to jump straight in.',
            'actorName' => $proj['ownerName'],
            'actorAvatar' => !empty($result['member']['avatar']) ? $result['member']['avatar'] : ($team_auth['member']['avatar'] ?? 'preset:cat'),
            'teamId' => $team_auth['teamId'],
            'teamName' => $team_auth['team']['name'],
            'teamIcon' => $team_auth['team']['icon'],
            'projectId' => $proj['id'],
            'projectName' => $proj['name'],
            'inviteCode' => $proj['teamInviteCode'] ?? null
        ));
    }

    public static function register_routes() {
        add_filter('rest_pre_serve_request', function ($served, $result, $request, $server) {
            $route = method_exists($request, 'get_route') ? (string) $request->get_route() : '';
            if (strpos($route, '/' . self::NAMESPACE_NAME . '/') === 0) {
                header('Access-Control-Allow-Origin: *');
                header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
                header('Access-Control-Allow-Headers: Content-Type, Authorization, X-MultiScratch-Token, X-MultiScratch-Team-Token, X-MultiScratch-Team-Tokens');
                header('Access-Control-Expose-Headers: X-Project-Revision');
            }
            return $served;
        }, 15, 4);

        register_rest_route(self::NAMESPACE_NAME, '/health', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function () {
                self::send_no_cache_headers();
                return self::respond_json(array(
                    'ok' => true,
                    'service' => 'multiscratch-wp',
                    'time' => (int) round(microtime(true) * 1000)
                ));
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    self::assert_not_banned($request);
                    $site_cfg = self::assert_site_feature('allowProjectCreation', 'Project creation is currently disabled by the site administrator.');
                    $create_rl_key = self::rate_key('proj_create', $request, '');
                    $max_creates = max(1, (int) ($site_cfg['maxProjectsPerIpHour'] ?? 12));
                    if (self::check_auth_rate_limit($create_rl_key, $max_creates) !== null) {
                        return self::respond_json(array(
                            'error' => 'Too many projects created from your address. Please wait before creating another.',
                            'code' => 'RATE_LIMITED'
                        ), 429);
                    }
                    self::record_auth_failure($create_rl_key, 3600);
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    self::assert_not_banned($request, $body['ownerName'] ?? '');
                    if (!empty($body['ownerPin']) && strlen(trim((string) $body['ownerPin'])) < (int) ($site_cfg['minPinLength'] ?? 6)) {
                        throw new MultiScratch_Store_Exception(400, 'Owner PIN must be at least ' . (int) ($site_cfg['minPinLength'] ?? 6) . ' characters.', 'INVALID_PIN');
                    }
                    $max_sb3_bytes = max(1, (int) ($site_cfg['maxSb3SizeMb'] ?? 25)) * 1024 * 1024;
                    $sb3_bytes = null;
                    if (!empty($body['initialSb3Base64']) && is_string($body['initialSb3Base64'])) {
                        if (strlen($body['initialSb3Base64']) > (int) ceil($max_sb3_bytes * 1.4)) {
                            throw new MultiScratch_Store_Exception(413, 'Uploaded .sb3 exceeds site limit.', 'SB3_TOO_LARGE');
                        }
                        $decoded = base64_decode($body['initialSb3Base64'], true);
                        if ($decoded === false) {
                            throw new MultiScratch_Store_Exception(400, 'Invalid base64 .sb3 payload.', 'INVALID_SB3');
                        }
                        if (strlen($decoded) > $max_sb3_bytes) {
                            throw new MultiScratch_Store_Exception(413, 'Uploaded .sb3 exceeds site limit.', 'SB3_TOO_LARGE');
                        }
                        $sb3_bytes = $decoded;
                    }
                    $auto_invite = !array_key_exists('autoInviteTeam', $body) || !empty($body['autoInviteTeam']);
                    $team_auth = $auto_invite ? self::resolve_active_team($request, $body['teamId'] ?? null) : null;
                    $team_obj = $team_auth ? multiscratch_get_community_store()->get_team_details($team_auth['teamId'], $team_auth['memberKey']) : null;

                    $result = multiscratch_get_store()->create_project(array(
                        'name' => $body['name'] ?? '',
                        'password' => $body['password'] ?? '',
                        'ownerName' => $body['ownerName'] ?? '',
                        'ownerPin' => $body['ownerPin'] ?? '',
                        'ownerAvatar' => $body['ownerAvatar'] ?? ($team_auth['member']['avatar'] ?? null),
                        'defaultRole' => $body['defaultRole'] ?? 'editor',
                        'allowNonScratch' => !empty($body['allowNonScratch']) && !empty($site_cfg['allowNonScratchGlobal']),
                        'allowChat' => !empty($body['allowChat']) && !empty($site_cfg['allowChatGlobal']),
                        'initialSb3Bytes' => $sb3_bytes,
                        'team' => $team_obj,
                        'remixedFrom' => $body['remixedFrom'] ?? null
                    ));
                    if ($team_auth) {
                        $verb = !empty($body['remixedFrom']) ? 'remixed project' : 'created project';
                        self::notify_team_project_created($team_auth, $result, $verb);
                    }
                    return self::respond_json($result, 201);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/join', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $body = $request->get_json_params();
                if (!is_array($body)) {
                    $body = array();
                }
                $proj_target = $body['projectName'] ?? '';
                $rl_key = self::rate_key('proj_join', $request, $proj_target);
                $global_rl_key = self::global_rate_key('proj_join_target', $proj_target);
                $limited = self::check_auth_rate_limit($rl_key, 8);
                if ($limited !== null) {
                    return $limited;
                }
                $global_limited = self::check_auth_rate_limit($global_rl_key, 20);
                if ($global_limited !== null) {
                    return $global_limited;
                }
                try {
                    self::assert_not_banned($request, $body['displayName'] ?? '');
                    self::assert_site_feature();
                    $result = multiscratch_get_store()->join_with_password($body);
                    self::clear_auth_failures($rl_key);
                    return self::respond_json($result, 200);
                } catch (Exception $e) {
                    if ($e instanceof MultiScratch_Store_Exception && in_array($e->status, array(401, 403, 404), true)) {
                        self::record_auth_failure($rl_key, 900);
                        self::record_auth_failure($global_rl_key, 900);
                    }
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/invites/(?P<code>[A-Za-z0-9]+)', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $preview = multiscratch_get_store()->get_invite_preview($request->get_param('code'));
                    return self::respond_json($preview, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/invites/(?P<code>[A-Za-z0-9]+)/join', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $code = $request->get_param('code');
                $rl_key = self::rate_key('inv_join', $request, $code);
                $limited = self::check_auth_rate_limit($rl_key, 8);
                if ($limited !== null) {
                    return $limited;
                }
                try {
                    $body = $request->get_json_params();
                    $display_name = is_array($body) ? ($body['displayName'] ?? '') : '';
                    self::assert_not_banned($request, $display_name);
                    self::assert_site_feature();
                    $avatar = is_array($body) ? ($body['avatar'] ?? null) : null;
                    $result = multiscratch_get_store()->join_with_invite($code, $display_name, $avatar);
                    self::clear_auth_failures($rl_key);
                    return self::respond_json($result, 200);
                } catch (Exception $e) {
                    if ($e instanceof MultiScratch_Store_Exception && in_array($e->status, array(401, 403, 404), true)) {
                        self::record_auth_failure($rl_key, 900);
                    }
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/meta', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request);
                if (is_wp_error($auth)) {
                    return $auth;
                }
                $store = multiscratch_get_store();
                $room = $store->get_room_snapshot($auth['projectId']);
                return self::respond_json(array(
                    'project' => $store->sanitize_project_for_client($auth['project'], $auth['member']['role']),
                    'member' => $auth['member'],
                    'groupTest' => $room['groupTest'],
                    'onlineClients' => $room['onlineClients']
                ), 200);
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/sb3', array(
            array(
                'methods' => 'GET',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    $auth = self::require_auth($request);
                    if (is_wp_error($auth)) {
                        return $auth;
                    }
                    try {
                        $tmp_zip = multiscratch_get_store()->build_sb3_file($auth['projectId']);
                        while (ob_get_level() > 0) {
                            @ob_end_clean();
                        }
                        self::send_no_cache_headers();
                        status_header(200);
                        header('Access-Control-Allow-Origin: *');
                        header('Access-Control-Expose-Headers: X-Project-Revision');
                        header('Content-Type: application/x.scratch.sb3');
                        header('Content-Length: ' . (string) filesize($tmp_zip));
                        header('X-Project-Revision: ' . (string) $auth['project']['revision']);
                        readfile($tmp_zip);
                        @unlink($tmp_zip);
                        exit;
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    $auth = self::require_auth($request, array('owner', 'editor'));
                    if (is_wp_error($auth)) {
                        return $auth;
                    }
                    try {
                        $raw = $request->get_body();
                        if (!$raw) {
                            throw new MultiScratch_Store_Exception(400, 'Expected raw .sb3 binary payload.', 'INVALID_SB3');
                        }
                        if (strlen($raw) > 25 * 1024 * 1024) {
                            throw new MultiScratch_Store_Exception(413, 'Uploaded .sb3 exceeds 25 MB limit.', 'SB3_TOO_LARGE');
                        }
                        $rev = multiscratch_get_store()->import_sb3_bytes($auth['projectId'], $raw, $auth['member']['displayName']);
                        return self::respond_json(array('ok' => true, 'revision' => $rev), 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/assets/(?P<md5ext>[a-fA-F0-9]{32}\.[a-zA-Z0-9]{1,8})', array(
            array(
                'methods' => 'POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    $auth = self::require_auth($request, array('owner', 'editor'));
                    if (is_wp_error($auth)) {
                        return $auth;
                    }
                    try {
                        $raw = $request->get_body();
                        if (!is_string($raw) || strlen($raw) === 0 || strlen($raw) > 10 * 1024 * 1024) {
                            throw new MultiScratch_Store_Exception(400, 'Asset must be between 1 byte and 10 MB.', 'INVALID_ASSET_SIZE');
                        }
                        $saved = multiscratch_get_store()->save_asset($request->get_param('md5ext'), $raw);
                        return self::respond_json(array('ok' => true, 'md5ext' => $saved), 201);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'GET',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    $auth = self::require_auth($request);
                    if (is_wp_error($auth)) {
                        return $auth;
                    }
                    try {
                        $path = multiscratch_get_store()->get_asset_path($request->get_param('md5ext'));
                        if (!$path) {
                            return self::respond_json(array('error' => 'Asset not found.'), 404);
                        }
                        while (ob_get_level() > 0) {
                            @ob_end_clean();
                        }
                        self::send_no_cache_headers();
                        status_header(200);
                        header('Access-Control-Allow-Origin: *');
                        header('Content-Type: application/octet-stream');
                        header('Content-Length: ' . (string) filesize($path));
                        readfile($path);
                        exit;
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/members/(?P<memberKey>[^/]+)/role', array(
            'methods' => 'PATCH, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $body = $request->get_json_params();
                    $role = is_array($body) ? ($body['role'] ?? '') : '';
                    $target_key = rawurldecode((string) $request->get_param('memberKey'));
                    $updated = multiscratch_get_store()->set_member_role($auth['projectId'], $target_key, $role);
                    return self::respond_json(array('member' => $updated), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/members/(?P<memberKey>[^/]+)', array(
            'methods' => 'DELETE, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $target_key = rawurldecode((string) $request->get_param('memberKey'));
                    $removed = multiscratch_get_store()->kick_member($auth['projectId'], $target_key);
                    return self::respond_json(array('ok' => true, 'member' => $removed), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/invites', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    $body['createdBy'] = $auth['member']['displayName'];
                    $invite = multiscratch_get_store()->create_invite($auth['projectId'], $body);
                    return self::respond_json(array('invite' => $invite), 201);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/invites/(?P<code>[A-Za-z0-9]+)', array(
            'methods' => 'DELETE, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $invite = multiscratch_get_store()->revoke_invite($auth['projectId'], $request->get_param('code'));
                    return self::respond_json(array('ok' => true, 'invite' => $invite), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/extensions/catalog', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request);
                if (is_wp_error($auth)) {
                    return $auth;
                }
                $refresh = $request->get_param('refresh');
                $force = ($refresh === '1' || $refresh === 'true');
                $catalog = MultiScratch_Extensions_Catalog::get_catalog($force);
                return self::respond_json($catalog, 200);
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/non-scratch', array(
            'methods' => 'POST, PATCH',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $body = $request->get_json_params();
                    $enabled = is_array($body) ? !empty($body['enabled']) : false;
                    if ($enabled) {
                        self::assert_site_feature('allowNonScratchGlobal', 'Non-Scratch extensions are disabled site-wide by the administrator.');
                    }
                    $updated = multiscratch_get_store()->set_allow_non_scratch(
                        $auth['projectId'],
                        $enabled,
                        $auth['member']['role'],
                        $auth['member']['displayName']
                    );
                    return self::respond_json(array('project' => $updated), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/settings', array(
            'methods' => 'PATCH, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    $updated = multiscratch_get_store()->update_project_settings(
                        $auth['projectId'],
                        $body,
                        $auth['member']['displayName']
                    );
                    $resp = array('project' => $updated);
                    if (!empty($body['password'])) {
                        $resp['token'] = multiscratch_get_store()->issue_owner_token($auth['projectId']);
                    }
                    return self::respond_json($resp, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)', array(
            'methods' => 'DELETE, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    multiscratch_get_store()->delete_project($auth['projectId']);
                    return self::respond_json(array('ok' => true), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/session/connect', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request);
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $init = multiscratch_get_store()->connect_client($auth['projectId'], $auth['member']);
                    return self::respond_json($init, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/poll', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request);
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $client_id = (string) $request->get_param('clientId');
                    $since = (int) $request->get_param('since');
                    $data = multiscratch_get_store()->poll_room($auth['projectId'], $auth, $client_id, $since);
                    return self::respond_json($data, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/event', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request);
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    $res = multiscratch_get_store()->handle_room_event($auth['projectId'], $auth, $body);
                    return self::respond_json($res, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        // --- PUBLISHING & PROJECT SPACE (OWNER-ONLY TO PUBLISH/UNPUBLISH) ---
        register_rest_route(self::NAMESPACE_NAME, '/projects/(?P<id>[a-fA-F0-9-]+)/publish', array(
            array(
                'methods' => 'POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    $auth = self::require_auth($request, array('owner'));
                    if (is_wp_error($auth)) {
                        return $auth;
                    }
                    try {
                        self::assert_not_banned($request, $auth['member']['displayName'] ?? '');
                        self::assert_site_feature('allowPublicGallery', 'Publishing to Explore is currently disabled by the site administrator.');
                        $body = $request->get_json_params();
                        if (!is_array($body)) {
                            $body = array();
                        }
                        $out = multiscratch_get_store()->publish_project($auth['projectId'], $body, $auth['member']['displayName']);
                        if (!empty($out['project']['teamId'])) {
                            multiscratch_get_community_store()->push_notification(array(
                                'teamIds' => array($out['project']['teamId']),
                                'excludeMemberKey' => $auth['memberKey'],
                                'type' => 'project_published',
                                'title' => $auth['member']['displayName'] . ' published "' . $out['spaceProject']['title'] . '"',
                                'message' => 'Your team project is now live in Project Space!',
                                'actorName' => $auth['member']['displayName'],
                                'actorAvatar' => $auth['member']['avatar'] ?? 'preset:cat',
                                'teamId' => $out['project']['teamId'],
                                'teamName' => $out['project']['teamName'],
                                'teamIcon' => $out['project']['teamIcon'],
                                'projectId' => $out['project']['id'],
                                'projectName' => $out['project']['name']
                            ));
                        }
                        return self::respond_json($out, 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'DELETE',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    $auth = self::require_auth($request, array('owner'));
                    if (is_wp_error($auth)) {
                        return $auth;
                    }
                    try {
                        $updated = multiscratch_get_store()->unpublish_project($auth['projectId'], $auth['member']['displayName']);
                        return self::respond_json(array('project' => $updated), 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $list = multiscratch_get_store()->list_published_projects(array(
                        'query' => $request->get_param('q') ?? '',
                        'category' => $request->get_param('category') ?? 'All',
                        'sort' => $request->get_param('sort') ?? 'popular',
                        'teamId' => $request->get_param('teamId') ?? null,
                        'limit' => $request->get_param('limit') ?? 30,
                        'offset' => $request->get_param('offset') ?? 0
                    ));
                    $jams = multiscratch_get_community_store()->list_jams('', 'all');
                    $teams = multiscratch_get_community_store()->list_teams('');
                    $list['stats']['activeJams'] = $jams['activeCount'];
                    $list['stats']['totalJams'] = $jams['total'];
                    $list['stats']['totalTeams'] = $teams['total'];
                    return self::respond_json($list, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects/(?P<id>[a-fA-F0-9-]+)', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    return self::respond_json(array(
                        'project' => multiscratch_get_store()->get_published_project($request->get_param('id'))
                    ), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects/(?P<id>[a-fA-F0-9-]+)/sb3', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $store = multiscratch_get_store();
                    $id = $request->get_param('id');
                    $store->get_published_project($id);
                    $tmp_zip = $store->build_sb3_file($id);
                    while (ob_get_level() > 0) {
                        @ob_end_clean();
                    }
                    self::send_no_cache_headers();
                    status_header(200);
                    header('Access-Control-Allow-Origin: *');
                    header('Content-Type: application/x.scratch.sb3');
                    header('Content-Length: ' . (string) filesize($tmp_zip));
                    readfile($tmp_zip);
                    @unlink($tmp_zip);
                    exit;
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects/(?P<id>[a-fA-F0-9-]+)/play', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    return self::respond_json(multiscratch_get_store()->record_published_play($request->get_param('id')), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects/(?P<id>[a-fA-F0-9-]+)/like', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $pid = $request->get_param('id');
                    $body = $request->get_json_params();
                    $voter = is_array($body) ? ($body['voterKey'] ?? 'guest') : 'guest';
                    $out = multiscratch_get_community_store()->toggle_reaction(array(
                        'targetType' => 'space_project',
                        'targetId' => $pid,
                        'action' => 'like',
                        'voterKey' => $voter
                    ));
                    multiscratch_get_store()->sync_published_reaction_counts($pid, $out['counts']);
                    return self::respond_json(array(
                        'liked' => $out['mine']['liked'],
                        'likes' => $out['counts']['likes'],
                        'dislikes' => $out['counts']['dislikes'],
                        'stars' => $out['counts']['stars'],
                        'mine' => $out['mine'],
                        'counts' => $out['counts']
                    ), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        // --- UNIFIED REACTIONS (FOLLOW, LIKE, DISLIKE, STAR) ---
        register_rest_route(self::NAMESPACE_NAME, '/reactions', array(
            array(
                'methods' => 'GET',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    try {
                        $raw_keys = (string) ($request->get_param('keys') ?? '');
                        $keys = array();
                        foreach (explode(',', $raw_keys) as $k) {
                            $ck = trim($k);
                            if ($ck !== '') {
                                $keys[] = $ck;
                            }
                        }
                        $voter = (string) ($request->get_param('voterKey') ?? '');
                        return self::respond_json(multiscratch_get_community_store()->get_reactions_batch($keys, $voter), 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    try {
                        $body = $request->get_json_params();
                        if (!is_array($body)) {
                            $body = array();
                        }
                        $out = multiscratch_get_community_store()->toggle_reaction($body);
                        $ttype = (string) ($body['targetType'] ?? '');
                        $tid = (string) ($body['targetId'] ?? '');
                        $action = (string) ($body['action'] ?? '');
                        if ($ttype === 'space_project') {
                            multiscratch_get_store()->sync_published_reaction_counts($tid, $out['counts']);
                        }
                        if ($ttype === 'team' && $action === 'follow' && !empty($out['active'])) {
                            try {
                                $team = multiscratch_get_community_store()->get_team_details($tid);
                                $actor = substr(trim((string) ($body['actorName'] ?? ($body['voterKey'] ?? 'Someone'))), 0, 32);
                                multiscratch_get_community_store()->push_notification(array(
                                    'teamIds' => array($team['id']),
                                    'excludeMemberKey' => $actor,
                                    'type' => 'team_followed',
                                    'title' => $actor . ' followed Team "' . $team['name'] . '"',
                                    'message' => $out['counts']['follows'] . ' follower(s) total.',
                                    'actorName' => $actor,
                                    'actorAvatar' => $body['actorAvatar'] ?? null,
                                    'teamId' => $team['id'],
                                    'teamName' => $team['name'],
                                    'teamIcon' => $team['icon']
                                ));
                            } catch (Exception $ignore) {
                                // ignore if team lookup fails
                            }
                        }
                        return self::respond_json($out, 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects/(?P<id>[a-fA-F0-9-]+)/comments', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $rl_key = self::rate_key('comment', $request, '');
                if (self::check_auth_rate_limit($rl_key, 20) !== null) {
                    return self::respond_json(array(
                        'error' => 'Too many comments submitted too quickly. Please wait a minute.',
                        'code' => 'RATE_LIMITED'
                    ), 429);
                }
                self::record_auth_failure($rl_key, 60);
                try {
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    self::assert_not_banned($request, $body['authorName'] ?? '');
                    self::assert_site_feature();
                    $team_auth = self::resolve_active_team($request, null);
                    $id = $request->get_param('id');
                    $out = multiscratch_get_store()->add_published_comment($id, array(
                        'authorName' => $body['authorName'] ?? 'Creator',
                        'authorAvatar' => $body['authorAvatar'] ?? ($team_auth['member']['avatar'] ?? null),
                        'teamName' => $team_auth['team']['name'] ?? null,
                        'teamIcon' => $team_auth['team']['icon'] ?? null,
                        'text' => $body['text'] ?? ''
                    ));
                    $proj = multiscratch_get_store()->get_project_raw($id);
                    if ($proj && !empty($proj['teamId'])) {
                        multiscratch_get_community_store()->push_notification(array(
                            'teamIds' => array($proj['teamId']),
                            'excludeMemberKey' => $body['authorName'] ?? '',
                            'type' => 'project_comment',
                            'title' => $out['comment']['authorName'] . ' commented on "' . $proj['name'] . '"',
                            'message' => $out['comment']['text'],
                            'actorName' => $out['comment']['authorName'],
                            'actorAvatar' => $out['comment']['authorAvatar'],
                            'teamId' => $proj['teamId'],
                            'teamName' => $proj['teamName'] ?? null,
                            'teamIcon' => $proj['teamIcon'] ?? null,
                            'projectId' => $proj['id'],
                            'projectName' => $proj['name']
                        ));
                    }
                    return self::respond_json($out, 201);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/space/projects/(?P<id>[a-fA-F0-9-]+)/remix', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $create_rl_key = self::rate_key('proj_create', $request, '');
                if (self::check_auth_rate_limit($create_rl_key, 12) !== null) {
                    return self::respond_json(array(
                        'error' => 'Too many projects created from your address. Please wait before creating another.',
                        'code' => 'RATE_LIMITED'
                    ), 429);
                }
                self::record_auth_failure($create_rl_key, 3600);
                try {
                    $store = multiscratch_get_store();
                    $id = $request->get_param('id');
                    $source_meta = $store->get_published_project($id);
                    $tmp_zip = $store->build_sb3_file($id);
                    $sb3_bytes = (string) @file_get_contents($tmp_zip);
                    @unlink($tmp_zip);

                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    $auto_invite = !array_key_exists('autoInviteTeam', $body) || !empty($body['autoInviteTeam']);
                    $team_auth = $auto_invite ? self::resolve_active_team($request, $body['teamId'] ?? null) : null;
                    $team_obj = $team_auth ? multiscratch_get_community_store()->get_team_details($team_auth['teamId'], $team_auth['memberKey']) : null;

                    $result = $store->create_project(array(
                        'name' => !empty($body['name']) ? $body['name'] : ($source_meta['title'] . ' Remix'),
                        'password' => $body['password'] ?? '',
                        'ownerName' => $body['ownerName'] ?? '',
                        'ownerPin' => $body['ownerPin'] ?? '',
                        'ownerAvatar' => $body['ownerAvatar'] ?? ($team_auth['member']['avatar'] ?? null),
                        'defaultRole' => $body['defaultRole'] ?? 'editor',
                        'allowNonScratch' => !empty($source_meta['allowNonScratch']),
                        'initialSb3Bytes' => $sb3_bytes,
                        'team' => $team_obj,
                        'remixedFrom' => array(
                            'kind' => 'space',
                            'id' => $source_meta['id'],
                            'title' => $source_meta['title'],
                            'author' => $source_meta['ownerName']
                        )
                    ));
                    $store->increment_published_remixes($id);
                    if ($team_auth) {
                        self::notify_team_project_created($team_auth, $result, 'remixed "' . $source_meta['title'] . '" into');
                    }
                    return self::respond_json($result, 201);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        // --- TEAMS & NOTIFICATIONS ---
        register_rest_route(self::NAMESPACE_NAME, '/teams', array(
            array(
                'methods' => 'GET',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    $team_rl_key = self::rate_key('team_create', $request, '');
                    if (self::check_auth_rate_limit($team_rl_key, 12) !== null) {
                        return self::respond_json(array(
                            'error' => 'Too many teams created from your address. Please wait before creating another.',
                            'code' => 'RATE_LIMITED'
                        ), 429);
                    }
                    self::record_auth_failure($team_rl_key, 3600);
                    try {
                        return self::respond_json(multiscratch_get_community_store()->list_teams((string) ($request->get_param('q') ?? '')), 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    $team_rl_key = self::rate_key('team_create', $request, '');
                    if (self::check_auth_rate_limit($team_rl_key, 12) !== null) {
                        return self::respond_json(array(
                            'error' => 'Too many teams created from your address. Please wait before creating another.',
                            'code' => 'RATE_LIMITED'
                        ), 429);
                    }
                    self::record_auth_failure($team_rl_key, 3600);
                    try {
                        self::assert_not_banned($request);
                        self::assert_site_feature('allowTeamCreation', 'Team creation is currently disabled by the site administrator.');
                        $body = $request->get_json_params();
                        if (!is_array($body)) {
                            $body = array();
                        }
                        self::assert_not_banned($request, $body['ownerName'] ?? '');
                        return self::respond_json(multiscratch_get_community_store()->create_team($body), 201);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/teams/join', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $body = $request->get_json_params();
                if (!is_array($body)) {
                    $body = array();
                }
                $target = !empty($body['inviteCode']) ? ('inv:' . $body['inviteCode']) : ('name:' . ($body['teamName'] ?? ''));
                $rl_key = self::rate_key('team_join', $request, $target);
                $global_rl_key = self::global_rate_key('team_join_target', $target);
                $limited = self::check_auth_rate_limit($rl_key, 8);
                if ($limited !== null) {
                    return $limited;
                }
                $global_limited = self::check_auth_rate_limit($global_rl_key, 20);
                if ($global_limited !== null) {
                    return $global_limited;
                }
                try {
                    self::assert_not_banned($request, $body['displayName'] ?? '');
                    self::assert_site_feature();
                    $result = multiscratch_get_community_store()->join_team($body);
                    self::clear_auth_failures($rl_key);
                    return self::respond_json($result, 200);
                } catch (Exception $e) {
                    if ($e instanceof MultiScratch_Store_Exception && in_array($e->status, array(401, 403, 404), true)) {
                        self::record_auth_failure($rl_key, 900);
                        self::record_auth_failure($global_rl_key, 900);
                    }
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/teams/(?P<teamId>[a-fA-F0-9-]+)', array(
            array(
                'methods' => 'GET',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    try {
                        $tid = $request->get_param('teamId');
                        $team_auth = self::resolve_active_team($request, $tid);
                        $team = multiscratch_get_community_store()->get_team_details($tid, $team_auth['memberKey'] ?? null);
                        $projects = multiscratch_get_store()->list_projects_for_team($tid);
                        return self::respond_json(array(
                            'team' => $team,
                            'projects' => $projects,
                            'viewerMember' => $team_auth['member'] ?? null
                        ), 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'PATCH, POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    $tid = $request->get_param('teamId');
                    $team_auth = self::resolve_active_team($request, $tid);
                    if (!$team_auth) {
                        return self::respond_json(array('error' => 'Team authentication required.'), 401);
                    }
                    if ($team_auth['member']['role'] !== 'owner') {
                        return self::respond_json(array('error' => 'Only the Team Owner can change the team icon, name, or description.'), 403);
                    }
                    try {
                        $body = $request->get_json_params();
                        if (!is_array($body)) {
                            $body = array();
                        }
                        $updated = multiscratch_get_community_store()->update_team($tid, $body);
                        multiscratch_get_store()->sync_team_metadata_on_projects($tid, array(
                            'name' => $updated['name'],
                            'icon' => $updated['icon']
                        ));
                        multiscratch_get_community_store()->push_notification(array(
                            'teamIds' => array($updated['id']),
                            'excludeMemberKey' => $team_auth['memberKey'],
                            'type' => 'team_updated',
                            'title' => 'Team "' . $updated['name'] . '" updated by ' . $team_auth['member']['displayName'],
                            'message' => $updated['description'] !== '' ? $updated['description'] : 'Team icon, name, or description was updated.',
                            'actorName' => $team_auth['member']['displayName'],
                            'actorAvatar' => $team_auth['member']['avatar'],
                            'teamId' => $updated['id'],
                            'teamName' => $updated['name'],
                            'teamIcon' => $updated['icon']
                        ));
                        $resp = array('team' => $updated);
                        if (!empty($body['password'])) {
                            $resp['teamToken'] = multiscratch_get_community_store()->issue_team_owner_token($tid);
                        }
                        return self::respond_json($resp, 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/teams/(?P<teamId>[a-fA-F0-9-]+)/profile', array(
            'methods' => 'PATCH, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $tid = $request->get_param('teamId');
                $team_auth = self::resolve_active_team($request, $tid);
                if (!$team_auth) {
                    return self::respond_json(array('error' => 'Team authentication required.'), 401);
                }
                try {
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    $out = multiscratch_get_community_store()->update_member_profile($tid, $team_auth['memberKey'], $body);
                    multiscratch_get_store()->sync_team_metadata_on_projects($tid, array(
                        'avatarUpdates' => array(
                            'memberKey' => $team_auth['memberKey'],
                            'avatar' => $out['member']['avatar'],
                            'displayName' => $out['member']['displayName']
                        )
                    ));
                    return self::respond_json($out, 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/teams/(?P<teamId>[a-fA-F0-9-]+)/members/(?P<memberKey>.+)', array(
            'methods' => 'DELETE, POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                $tid = $request->get_param('teamId');
                $team_auth = self::resolve_active_team($request, $tid);
                if (!$team_auth) {
                    return self::respond_json(array('error' => 'Team authentication required.'), 401);
                }
                if ($team_auth['member']['role'] !== 'owner') {
                    return self::respond_json(array('error' => 'Only the Team Owner can remove members.'), 403);
                }
                try {
                    $target = rawurldecode((string) $request->get_param('memberKey'));
                    $updated = multiscratch_get_community_store()->remove_team_member($tid, $target);
                    return self::respond_json(array('team' => $updated), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/notifications', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $auths = self::extract_team_tokens($request);
                    $limit = max(1, min(100, (int) ($request->get_param('limit') ?? 40)));
                    return self::respond_json(multiscratch_get_community_store()->get_notifications_for_auths($auths, $limit), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/notifications/read', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $auths = self::extract_team_tokens($request);
                    $body = $request->get_json_params();
                    $ids = is_array($body) && isset($body['ids']) ? $body['ids'] : 'all';
                    return self::respond_json(multiscratch_get_community_store()->mark_notifications_read($auths, $ids), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        // --- GAME JAMS ---
        register_rest_route(self::NAMESPACE_NAME, '/jams', array(
            array(
                'methods' => 'GET',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    try {
                        return self::respond_json(multiscratch_get_community_store()->list_jams(
                            (string) ($request->get_param('q') ?? ''),
                            (string) ($request->get_param('status') ?? 'all')
                        ), 200);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            ),
            array(
                'methods' => 'POST',
                'permission_callback' => '__return_true',
                'callback' => function ($request) {
                    self::send_no_cache_headers();
                    $jam_rl_key = self::rate_key('jam_create', $request, '');
                    if (self::check_auth_rate_limit($jam_rl_key, 12) !== null) {
                        return self::respond_json(array(
                            'error' => 'Too many jams created from your address. Please wait before creating another.',
                            'code' => 'RATE_LIMITED'
                        ), 429);
                    }
                    self::record_auth_failure($jam_rl_key, 3600);
                    try {
                        self::assert_not_banned($request);
                        self::assert_site_feature('allowJamCreation', 'Hosting new Game Jams is currently disabled by the site administrator.');
                        $body = $request->get_json_params();
                        if (!is_array($body)) {
                            $body = array();
                        }
                        $team_auth = self::resolve_active_team($request, $body['teamId'] ?? null);
                        $body['hostTeam'] = $team_auth ? $team_auth['team'] : null;
                        if (empty($body['hostName']) && $team_auth) {
                            $body['hostName'] = $team_auth['member']['displayName'];
                        }
                        if (empty($body['hostAvatar']) && $team_auth) {
                            $body['hostAvatar'] = $team_auth['member']['avatar'];
                        }
                        $jam = multiscratch_get_community_store()->create_jam($body);
                        if ($team_auth) {
                            multiscratch_get_community_store()->push_notification(array(
                                'teamIds' => array($team_auth['teamId']),
                                'excludeMemberKey' => $team_auth['memberKey'],
                                'type' => 'jam_created',
                                'title' => $jam['hostName'] . ' hosted Game Jam "' . $jam['title'] . '"',
                                'message' => 'Theme: ' . $jam['theme'],
                                'actorName' => $jam['hostName'],
                                'actorAvatar' => $jam['hostAvatar'],
                                'teamId' => $team_auth['teamId'],
                                'teamName' => $team_auth['team']['name'],
                                'teamIcon' => $team_auth['team']['icon'],
                                'jamId' => $jam['id']
                            ));
                        }
                        return self::respond_json(array('jam' => $jam), 201);
                    } catch (Exception $e) {
                        return self::handle_error($e);
                    }
                }
            )
        ));

        register_rest_route(self::NAMESPACE_NAME, '/jams/(?P<jamId>[a-fA-F0-9-]+)', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    return self::respond_json(array(
                        'jam' => multiscratch_get_community_store()->get_jam($request->get_param('jamId'))
                    ), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/jams/(?P<jamId>[a-fA-F0-9-]+)/submit', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                $auth = self::require_auth($request, array('owner'));
                if (is_wp_error($auth)) {
                    return $auth;
                }
                try {
                    $pub = multiscratch_get_store()->get_published_project($auth['projectId']);
                    $body = $request->get_json_params();
                    $note = is_array($body) ? ($body['note'] ?? '') : '';
                    $jam = multiscratch_get_community_store()->submit_jam_entry($request->get_param('jamId'), array(
                        'projectId' => $pub['id'],
                        'projectName' => $pub['title'],
                        'ownerName' => $pub['ownerName'],
                        'ownerAvatar' => $pub['ownerAvatar'],
                        'teamName' => $pub['teamName'],
                        'teamIcon' => $pub['teamIcon'],
                        'thumbnail' => $pub['thumbnail'],
                        'description' => $pub['description'],
                        'note' => $note
                    ));
                    return self::respond_json(array('jam' => $jam), 201);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/jams/(?P<jamId>[a-fA-F0-9-]+)/vote', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $body = $request->get_json_params();
                    $pid = is_array($body) ? (string) ($body['projectId'] ?? '') : '';
                    $voter = is_array($body) ? (string) ($body['voterKey'] ?? 'guest') : 'guest';
                    return self::respond_json(multiscratch_get_community_store()->vote_jam_entry($request->get_param('jamId'), $pid, $voter), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        // --- SCRATCH.MIT.EDU PROJECT LOADER, TESTER & REMIXER ---
        register_rest_route(self::NAMESPACE_NAME, '/scratch/projects', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    return self::respond_json(MultiScratch_Scratch_Proxy::list_projects(array(
                        'mode' => $request->get_param('mode') ?? 'popular',
                        'category' => $request->get_param('category') ?? '*',
                        'query' => $request->get_param('q') ?? '',
                        'offset' => $request->get_param('offset') ?? 0,
                        'limit' => $request->get_param('limit') ?? 20
                    )), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/scratch/projects/(?P<scratchId>\d+)', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    return self::respond_json(array(
                        'project' => MultiScratch_Scratch_Proxy::get_project_meta($request->get_param('scratchId'))
                    ), 200);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/scratch/projects/(?P<scratchId>\d+)/data', array(
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $fetched = MultiScratch_Scratch_Proxy::fetch_project_data($request->get_param('scratchId'));
                    while (ob_get_level() > 0) {
                        @ob_end_clean();
                    }
                    self::send_no_cache_headers();
                    status_header(200);
                    header('Access-Control-Allow-Origin: *');
                    header('Content-Type: ' . $fetched['contentType']);
                    header('Content-Length: ' . (string) strlen($fetched['body']));
                    echo $fetched['body'];
                    exit;
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));

        register_rest_route(self::NAMESPACE_NAME, '/scratch/projects/(?P<scratchId>\d+)/remix', array(
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => function ($request) {
                self::send_no_cache_headers();
                try {
                    $sid = (string) $request->get_param('scratchId');
                    $body = $request->get_json_params();
                    if (!is_array($body)) {
                        $body = array();
                    }
                    $sb3_bytes = null;
                    $meta = null;
                    if (!empty($body['initialSb3Base64']) && is_string($body['initialSb3Base64'])) {
                        $decoded = base64_decode($body['initialSb3Base64'], true);
                        if ($decoded === false) {
                            throw new MultiScratch_Store_Exception(400, 'Invalid base64 .sb3 payload.', 'INVALID_SB3');
                        }
                        $sb3_bytes = $decoded;
                        try {
                            $meta = MultiScratch_Scratch_Proxy::get_project_meta($sid);
                        } catch (Exception $ignore) {
                            $meta = array('id' => $sid, 'title' => 'Scratch #' . $sid, 'author' => 'Scratch');
                        }
                    } else {
                        $packed = MultiScratch_Scratch_Proxy::build_sb3_from_scratch($sid);
                        $sb3_bytes = $packed['bytes'];
                        $meta = $packed['meta'];
                    }

                    $auto_invite = !array_key_exists('autoInviteTeam', $body) || !empty($body['autoInviteTeam']);
                    $team_auth = $auto_invite ? self::resolve_active_team($request, $body['teamId'] ?? null) : null;
                    $team_obj = $team_auth ? multiscratch_get_community_store()->get_team_details($team_auth['teamId'], $team_auth['memberKey']) : null;

                    $result = multiscratch_get_store()->create_project(array(
                        'name' => !empty($body['name']) ? $body['name'] : ($meta['title'] . ' Remix'),
                        'password' => $body['password'] ?? '',
                        'ownerName' => $body['ownerName'] ?? '',
                        'ownerPin' => $body['ownerPin'] ?? '',
                        'ownerAvatar' => $body['ownerAvatar'] ?? ($team_auth['member']['avatar'] ?? null),
                        'defaultRole' => $body['defaultRole'] ?? 'editor',
                        'allowNonScratch' => !empty($body['allowNonScratch']),
                        'allowChat' => !empty($body['allowChat']),
                        'initialSb3Bytes' => $sb3_bytes,
                        'team' => $team_obj,
                        'remixedFrom' => array(
                            'kind' => 'scratch',
                            'id' => (string) $meta['id'],
                            'title' => $meta['title'],
                            'author' => $meta['author']
                        )
                    ));
                    if ($team_auth) {
                        self::notify_team_project_created($team_auth, $result, 'remixed Scratch project "' . $meta['title'] . '" into');
                    }
                    return self::respond_json($result, 201);
                } catch (Exception $e) {
                    return self::handle_error($e);
                }
            }
        ));
    }
}
