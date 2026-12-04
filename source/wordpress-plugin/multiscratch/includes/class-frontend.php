<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Frontend {
    private static function asset_version($rel_path) {
        $full = MULTISCRATCH_DIR . ltrim((string) $rel_path, '/');
        $mtime = @filemtime($full);
        return $mtime ? MULTISCRATCH_VERSION . '-' . (int) $mtime : MULTISCRATCH_VERSION;
    }

    public static function get_app_url() {
        $permalink_structure = get_option('permalink_structure');
        if (!empty($permalink_structure)) {
            return home_url('/multiscratch/');
        }
        return add_query_arg('multiscratch_app', '1', home_url('/'));
    }

    public static function get_editor_origin() {
        $opt = trim((string) get_option('multiscratch_editor_origin', ''));
        if ($opt !== '') {
            $parts = @parse_url($opt);
            $scheme = is_array($parts) ? strtolower((string) ($parts['scheme'] ?? '')) : '';
            $host = is_array($parts) ? strtolower((string) ($parts['host'] ?? '')) : '';
            $port = (is_array($parts) && isset($parts['port'])) ? (':' . (int) $parts['port']) : '';
            if (($scheme === 'https' || $scheme === 'http') && $host !== '') {
                return $scheme . '://' . $host . $port;
            }
        }
        $home = @parse_url(home_url('/'));
        $scheme = is_array($home) ? strtolower((string) ($home['scheme'] ?? 'https')) : 'https';
        $host = is_array($home) ? strtolower((string) ($home['host'] ?? '')) : '';
        $port = (is_array($home) && isset($home['port'])) ? (':' . (int) $home['port']) : '';
        return $host !== '' ? ($scheme . '://' . $host . $port) : '';
    }

    public static function get_editor_url() {
        $origin = self::get_editor_origin();
        if ($origin !== '') {
            return $origin . '/multiscratch-editor/index.html?project=1';
        }
        return home_url('/multiscratch-editor/index.html?project=1');
    }

    public static function render_standalone_app() {
        if (!defined('DONOTCACHEPAGE')) {
            define('DONOTCACHEPAGE', true);
        }
        while (ob_get_level() > 0) {
            @ob_end_clean();
        }
        status_header(200);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        header('Pragma: no-cache');
        header('X-Accel-Expires: 0');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: no-referrer');
        header('Permissions-Policy: microphone=(), camera=()');

        $app_url = self::get_app_url();
        $parsed_app_path = rtrim((string) parse_url($app_url, PHP_URL_PATH), '/');
        $source_url = trim((string) get_option('multiscratch_source_url', ''));
        $config = array(
            'apiBase' => rtrim(rest_url('multiscratch/v1'), '/'),
            'editorUrl' => self::get_editor_url(),
            'editorOrigin' => self::get_editor_origin(),
            'sourceUrl' => $source_url !== '' ? $source_url : 'https://github.com/xcratch/xcratch.github.io',
            'transport' => 'poll',
            'shareBaseUrl' => $app_url,
            'appBasePath' => ($parsed_app_path !== '' ? $parsed_app_path : '/multiscratch')
        );
        $favicon_url = MULTISCRATCH_URL . 'assets/favicon.svg?ver=' . rawurlencode(self::asset_version('assets/favicon.svg'));
        $styles_url = MULTISCRATCH_URL . 'assets/styles.css?ver=' . rawurlencode(self::asset_version('assets/styles.css'));
        $avatars_url = MULTISCRATCH_URL . 'assets/avatars.js?ver=' . rawurlencode(self::asset_version('assets/avatars.js'));
        $safety_url = MULTISCRATCH_URL . 'assets/safety-filter.js?ver=' . rawurlencode(self::asset_version('assets/safety-filter.js'));
        $templates_url = MULTISCRATCH_URL . 'assets/templates.js?ver=' . rawurlencode(self::asset_version('assets/templates.js'));
        $maker_url = MULTISCRATCH_URL . 'assets/maker-engine.js?ver=' . rawurlencode(self::asset_version('assets/maker-engine.js'));
        $live_mesh_url = MULTISCRATCH_URL . 'assets/live-mesh.js?ver=' . rawurlencode(self::asset_version('assets/live-mesh.js'));
        $app_js_url = MULTISCRATCH_URL . 'assets/app.js?ver=' . rawurlencode(self::asset_version('assets/app.js'));
        $body_html_path = MULTISCRATCH_DIR . 'assets/app-body.html';
        ?>
<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MultiScratch — Project Space, Game Jams &amp; Live Collaborative Xcratch</title>
  <link rel="icon" type="image/svg+xml" href="<?php echo esc_url($favicon_url); ?>" />
  <link rel="shortcut icon" type="image/svg+xml" href="<?php echo esc_url($favicon_url); ?>" />
  <link rel="apple-touch-icon" href="<?php echo esc_url($favicon_url); ?>" />
  <link rel="stylesheet" href="<?php echo esc_url($styles_url); ?>" />
</head>
<body>
<?php
if (file_exists($body_html_path)) {
    readfile($body_html_path);
}
?>
  <script>window.MULTISCRATCH_CONFIG = <?php echo wp_json_encode($config); ?>;</script>
  <script src="<?php echo esc_url($avatars_url); ?>"></script>
  <script src="<?php echo esc_url($safety_url); ?>"></script>
  <script src="<?php echo esc_url($templates_url); ?>"></script>
  <script src="<?php echo esc_url($maker_url); ?>"></script>
  <script src="<?php echo esc_url($live_mesh_url); ?>"></script>
  <script src="<?php echo esc_url($app_js_url); ?>"></script>
</body>
</html>
        <?php
    }

    public static function render_shortcode($atts = array()) {
        $atts = shortcode_atts(array(
            'height' => '85vh'
        ), $atts, 'multiscratch');

        $src = self::get_app_url();
        foreach (array('invite', 'team', 'space', 'jam') as $param) {
            if (isset($_GET[$param]) && is_string($_GET[$param]) && $_GET[$param] !== '') {
                $src = add_query_arg($param, sanitize_text_field(wp_unslash($_GET[$param])), $src);
            }
        }

        $height = preg_replace('/[^0-9a-z%.\-]/i', '', (string) $atts['height']);
        if ($height === '') {
            $height = '85vh';
        }

        return sprintf(
            '<div class="multiscratch-embed-wrap" style="width:100%%;"><div style="text-align:right;margin-bottom:6px;"><a href="%1$s" target="_blank" rel="noopener" style="font-size:13px;font-weight:600;text-decoration:none;">Open MultiScratch Fullscreen &rarr;</a></div><iframe src="%1$s" style="width:100%%;height:%2$s;min-height:680px;border:1px solid rgba(148,163,184,0.25);border-radius:12px;display:block;" allow="bluetooth; fullscreen" allowfullscreen></iframe></div>',
            esc_url($src),
            esc_attr($height)
        );
    }
}
