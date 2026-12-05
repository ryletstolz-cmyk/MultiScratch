<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Moderation {
    const OPTION_BANS = 'multiscratch_bans';
    const OPTION_SETTINGS = 'multiscratch_site_settings';

    public static function get_default_settings() {
        return array(
            'maintenanceMode' => false,
            'maintenanceMessage' => 'MultiScratch is undergoing brief maintenance. Please check back soon!',
            'allowProjectCreation' => true,
            'allowTeamCreation' => true,
            'allowJamCreation' => true,
            'allowPublicGallery' => true,
            'allowNonScratchGlobal' => true,
            'allowChatGlobal' => true,
            'maxSb3SizeMb' => 25,
            'maxProjectsPerIpHour' => 12,
            'minPinLength' => 6,
            'extraBlockedWords' => ''
        );
    }

    public static function get_settings() {
        $raw = get_option(self::OPTION_SETTINGS, array());
        if (!is_array($raw)) {
            $raw = array();
        }
        return array_merge(self::get_default_settings(), $raw);
    }

    public static function save_settings($input) {
        $defaults = self::get_default_settings();
        $clean = array(
            'maintenanceMode' => !empty($input['maintenanceMode']),
            'maintenanceMessage' => substr(trim((string) ($input['maintenanceMessage'] ?? $defaults['maintenanceMessage'])), 0, 240),
            'allowProjectCreation' => !empty($input['allowProjectCreation']),
            'allowTeamCreation' => !empty($input['allowTeamCreation']),
            'allowJamCreation' => !empty($input['allowJamCreation']),
            'allowPublicGallery' => !empty($input['allowPublicGallery']),
            'allowNonScratchGlobal' => !empty($input['allowNonScratchGlobal']),
            'allowChatGlobal' => !empty($input['allowChatGlobal']),
            'maxSb3SizeMb' => max(1, min(50, (int) ($input['maxSb3SizeMb'] ?? 25))),
            'maxProjectsPerIpHour' => max(1, min(100, (int) ($input['maxProjectsPerIpHour'] ?? 12))),
            'minPinLength' => max(6, min(32, (int) ($input['minPinLength'] ?? 6))),
            'extraBlockedWords' => substr(trim((string) ($input['extraBlockedWords'] ?? '')), 0, 4000)
        );
        if ($clean['maintenanceMessage'] === '') {
            $clean['maintenanceMessage'] = $defaults['maintenanceMessage'];
        }
        update_option(self::OPTION_SETTINGS, $clean, false);
        return $clean;
    }

    private static function normalize_user_key($name) {
        $s = strtolower(trim((string) $name));
        return preg_replace('/\s+/', ' ', $s);
    }

    public static function get_bans($prune_expired = true) {
        $raw = get_option(self::OPTION_BANS, array());
        if (!is_array($raw)) {
            return array();
        }
        $now = time();
        $out = array();
        $changed = false;
        foreach ($raw as $entry) {
            if (!is_array($entry) || empty($entry['id']) || empty($entry['type']) || empty($entry['value'])) {
                $changed = true;
                continue;
            }
            $exp = isset($entry['expiresAt']) && $entry['expiresAt'] !== null ? (int) $entry['expiresAt'] : null;
            if ($prune_expired && $exp !== null && $exp <= $now) {
                $changed = true;
                continue;
            }
            $out[] = $entry;
        }
        if ($changed && $prune_expired) {
            update_option(self::OPTION_BANS, $out, false);
        }
        return $out;
    }

    public static function add_ban($type, $value, $duration_seconds = null, $reason = '', $admin_user = '') {
        $clean_type = ($type === 'ip') ? 'ip' : 'user';
        $clean_val = trim((string) $value);
        if ($clean_val === '') {
            return array('ok' => false, 'error' => 'Please enter an IP address or username to ban.');
        }
        if ($clean_type === 'ip') {
            if (!filter_var($clean_val, FILTER_VALIDATE_IP)) {
                return array('ok' => false, 'error' => 'Invalid IPv4 or IPv6 address.');
            }
            $match_key = strtolower($clean_val);
        } else {
            $match_key = self::normalize_user_key($clean_val);
            if ($match_key === '') {
                return array('ok' => false, 'error' => 'Invalid username.');
            }
        }

        $now = time();
        $expires_at = ($duration_seconds !== null && (int) $duration_seconds > 0) ? ($now + (int) $duration_seconds) : null;
        $bans = self::get_bans(true);

        $filtered = array();
        foreach ($bans as $b) {
            if ($b['type'] === $clean_type && ($b['matchKey'] ?? '') === $match_key) {
                continue;
            }
            $filtered[] = $b;
        }

        $entry = array(
            'id' => bin2hex(random_bytes(8)),
            'type' => $clean_type,
            'value' => $clean_val,
            'matchKey' => $match_key,
            'reason' => substr(trim((string) $reason), 0, 160),
            'expiresAt' => $expires_at,
            'createdAt' => $now,
            'createdBy' => substr((string) $admin_user, 0, 64)
        );
        array_unshift($filtered, $entry);
        update_option(self::OPTION_BANS, $filtered, false);
        return array('ok' => true, 'ban' => $entry);
    }

    public static function remove_ban($ban_id) {
        $id = trim((string) $ban_id);
        $bans = self::get_bans(false);
        $next = array();
        $removed = false;
        foreach ($bans as $b) {
            if (($b['id'] ?? '') === $id) {
                $removed = true;
                continue;
            }
            $next[] = $b;
        }
        if ($removed) {
            update_option(self::OPTION_BANS, $next, false);
        }
        return $removed;
    }

    public static function find_active_ban($ip = '', $display_name = '') {
        $bans = self::get_bans(true);
        if (empty($bans)) {
            return null;
        }
        $clean_ip = strtolower(trim((string) $ip));
        $user_key = self::normalize_user_key($display_name);
        foreach ($bans as $b) {
            if ($b['type'] === 'ip' && $clean_ip !== '' && ($b['matchKey'] ?? '') === $clean_ip) {
                return $b;
            }
            if ($b['type'] === 'user' && $user_key !== '' && ($b['matchKey'] ?? '') === $user_key) {
                return $b;
            }
        }
        return null;
    }

    public static function format_ban_message($ban) {
        $who = ($ban['type'] === 'ip') ? 'Your IP address' : ('Username "' . $ban['value'] . '"');
        $dur = !empty($ban['expiresAt'])
            ? ('until ' . gmdate('Y-m-d H:i', (int) $ban['expiresAt']) . ' UTC')
            : 'permanently';
        $reason = !empty($ban['reason']) ? (' Reason: ' . $ban['reason']) : '';
        return $who . ' has been banned from MultiScratch ' . $dur . '.' . $reason;
    }

    public static function check_extra_blocked_words($text) {
        $settings = self::get_settings();
        $raw = trim((string) ($settings['extraBlockedWords'] ?? ''));
        if ($raw === '') {
            return null;
        }
        $words = preg_split('/[\r\n,]+/', $raw);
        if (!is_array($words)) {
            return null;
        }
        $lower = strtolower((string) $text);
        foreach ($words as $w) {
            $cw = strtolower(trim((string) $w));
            if (strlen($cw) >= 2 && strpos($lower, $cw) !== false) {
                return $cw;
            }
        }
        return null;
    }
}
