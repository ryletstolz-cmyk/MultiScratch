<?php
/**
 * Plugin Name: MultiScratch Home — Live Collaborative Xcratch
 * Plugin URI:  https://github.com/xcratch
 * Description: Serves MultiScratch on your WordPress home page (/) while keeping /wp-admin, /wp-login.php, /wp-json, and all custom WordPress pages accessible.
 * Version:     3.7.0
 * Author:      MultiScratch
 * Requires at least: 5.8
 * Requires PHP: 7.4
 * License:     AGPL-3.0-only
 * License URI: https://www.gnu.org/licenses/agpl-3.0.html
 */

if (!defined('ABSPATH')) {
    exit;
}

define('MULTISCRATCH_VERSION', '3.7.0');
define('MULTISCRATCH_FILE', __FILE__);
define('MULTISCRATCH_DIR', plugin_dir_path(__FILE__));
define('MULTISCRATCH_URL', plugin_dir_url(__FILE__));

require_once MULTISCRATCH_DIR . 'includes/class-safety-filter.php';
require_once MULTISCRATCH_DIR . 'includes/class-moderation.php';
require_once MULTISCRATCH_DIR . 'includes/class-store.php';
require_once MULTISCRATCH_DIR . 'includes/class-community-store.php';
require_once MULTISCRATCH_DIR . 'includes/class-scratch-proxy.php';
require_once MULTISCRATCH_DIR . 'includes/class-xcratch-proxy.php';
require_once MULTISCRATCH_DIR . 'includes/class-extensions-catalog.php';
require_once MULTISCRATCH_DIR . 'includes/class-rest-api.php';
require_once MULTISCRATCH_DIR . 'includes/class-frontend.php';
require_once MULTISCRATCH_DIR . 'includes/class-admin.php';

function multiscratch_get_store() {
    static $instance = null;
    if ($instance === null) {
        $instance = new MultiScratch_Store();
    }
    return $instance;
}

function multiscratch_get_community_store() {
    static $instance = null;
    if ($instance === null) {
        $store = multiscratch_get_store();
        $instance = new MultiScratch_Community_Store($store->get_root_dir(), $store->get_session_secret());
    }
    return $instance;
}

function multiscratch_register_rewrite_rules() {
    add_rewrite_rule('^multiscratch(?:/(.*))?$', 'index.php?multiscratch_route=app&multiscratch_subpath=$matches[1]', 'top');
    add_rewrite_rule('^multiscratch-editor/?(.*)$', 'index.php?multiscratch_route=editor&multiscratch_asset=$matches[1]', 'top');
    if (get_option('multiscratch_rewrite_version') !== MULTISCRATCH_VERSION) {
        flush_rewrite_rules(false);
        update_option('multiscratch_rewrite_version', MULTISCRATCH_VERSION, false);
    }
}
add_action('init', 'multiscratch_register_rewrite_rules', 10);

function multiscratch_query_vars($vars) {
    $vars[] = 'multiscratch_route';
    $vars[] = 'multiscratch_subpath';
    $vars[] = 'multiscratch_asset';
    return $vars;
}
add_filter('query_vars', 'multiscratch_query_vars');

function multiscratch_activate() {
    $store = multiscratch_get_store();
    $store->ensure_directories();
    MultiScratch_Xcratch_Proxy::ensure_cache_dir();
    multiscratch_register_rewrite_rules();
    flush_rewrite_rules();
}
register_activation_hook(__FILE__, 'multiscratch_activate');

function multiscratch_deactivate() {
    flush_rewrite_rules();
}
register_deactivation_hook(__FILE__, 'multiscratch_deactivate');

function multiscratch_handle_early_routes() {
    if (is_admin()) {
        return;
    }

    if (
        isset($_SERVER['REQUEST_METHOD']) &&
        strtoupper((string) $_SERVER['REQUEST_METHOD']) === 'OPTIONS' &&
        isset($_SERVER['REQUEST_URI']) &&
        strpos((string) $_SERVER['REQUEST_URI'], 'multiscratch/v1') !== false
    ) {
        status_header(204);
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-MultiScratch-Token, X-MultiScratch-Team-Token, X-MultiScratch-Team-Tokens');
        header('Access-Control-Max-Age: 86400');
        exit;
    }

    if (isset($_GET['multiscratch_app']) && $_GET['multiscratch_app'] === '1') {
        MultiScratch_Frontend::render_standalone_app();
        exit;
    }

    $request_uri = isset($_SERVER['REQUEST_URI']) ? (string) $_SERVER['REQUEST_URI'] : '';
    $req_path = (string) parse_url($request_uri, PHP_URL_PATH);
    $home_path = (string) parse_url(home_url('/'), PHP_URL_PATH);
    if ($home_path === '') {
        $home_path = '/';
    }

    if ($home_path !== '/' && strpos($req_path, $home_path) === 0) {
        $rel = substr($req_path, strlen($home_path));
    } else {
        $rel = ltrim($req_path, '/');
    }
    $rel = ltrim((string) $rel, '/');

    $is_wp_query_request = (
        isset($_GET['p']) ||
        isset($_GET['page_id']) ||
        isset($_GET['preview']) ||
        isset($_GET['rest_route']) ||
        isset($_GET['s']) ||
        isset($_GET['feed']) ||
        isset($_GET['customize_changeset_uuid'])
    );

    if (!is_admin() && $rel === '' && !$is_wp_query_request) {
        MultiScratch_Frontend::render_standalone_app();
        exit;
    }

    if ($rel === 'multiscratch' || strpos($rel, 'multiscratch/') === 0) {
        MultiScratch_Frontend::render_standalone_app();
        exit;
    }

    if ($rel === 'multiscratch-editor' || strpos($rel, 'multiscratch-editor/') === 0) {
        $sub = substr($rel, strlen('multiscratch-editor'));
        $sub = ltrim((string) $sub, '/');
        MultiScratch_Xcratch_Proxy::handle_request($sub);
        exit;
    }
}
add_action('init', 'multiscratch_handle_early_routes', 1);

add_shortcode('multiscratch', array('MultiScratch_Frontend', 'render_shortcode'));
add_action('rest_api_init', array('MultiScratch_REST_API', 'register_routes'));
add_action('admin_menu', array('MultiScratch_Admin', 'register_menu'));
add_action('admin_init', array('MultiScratch_Admin', 'handle_actions'));
