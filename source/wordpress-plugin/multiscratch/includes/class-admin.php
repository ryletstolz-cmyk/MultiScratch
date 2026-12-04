<?php
if (!defined('ABSPATH')) {
    exit;
}

class MultiScratch_Admin {
    public static function register_menu() {
        add_options_page(
            'MultiScratch Settings',
            'MultiScratch',
            'manage_options',
            'multiscratch-settings',
            array(__CLASS__, 'render_page')
        );
    }

    public static function handle_actions() {
        if (!is_admin() || !current_user_can('manage_options')) {
            return;
        }
        if (!isset($_POST['multiscratch_action'])) {
            return;
        }
        check_admin_referer('multiscratch_admin_action');
        $action = sanitize_text_field(wp_unslash($_POST['multiscratch_action']));
        if ($action === 'clear_cache') {
            MultiScratch_Xcratch_Proxy::clear_cache();
            add_settings_error('multiscratch_messages', 'cache_cleared', 'Xcratch editor cache cleared.', 'updated');
        } elseif ($action === 'flush_rewrites') {
            multiscratch_register_rewrite_rules();
            flush_rewrite_rules();
            add_settings_error('multiscratch_messages', 'rewrites_flushed', 'WordPress rewrite rules flushed.', 'updated');
        } elseif ($action === 'save_security_settings') {
            $raw_origin = isset($_POST['multiscratch_editor_origin']) ? trim((string) wp_unslash($_POST['multiscratch_editor_origin'])) : '';
            if ($raw_origin !== '') {
                $parts = @parse_url($raw_origin);
                $scheme = is_array($parts) ? strtolower((string) ($parts['scheme'] ?? '')) : '';
                $host = is_array($parts) ? strtolower((string) ($parts['host'] ?? '')) : '';
                $port = (is_array($parts) && isset($parts['port'])) ? (':' . (int) $parts['port']) : '';
                if (($scheme === 'https' || $scheme === 'http') && $host !== '') {
                    update_option('multiscratch_editor_origin', $scheme . '://' . $host . $port, false);
                } else {
                    add_settings_error('multiscratch_messages', 'bad_origin', 'Invalid Editor Origin URL. Expected e.g. https://editor.example.com', 'error');
                }
            } else {
                delete_option('multiscratch_editor_origin');
            }

            $raw_source = isset($_POST['multiscratch_source_url']) ? trim((string) wp_unslash($_POST['multiscratch_source_url'])) : '';
            if ($raw_source !== '' && preg_match('#^https?://#i', $raw_source)) {
                update_option('multiscratch_source_url', esc_url_raw($raw_source), false);
            } else {
                delete_option('multiscratch_source_url');
            }
            add_settings_error('multiscratch_messages', 'settings_saved', 'Security & AGPL settings saved.', 'updated');
        }
    }

    public static function render_page() {
        if (!current_user_can('manage_options')) {
            return;
        }
        $store = multiscratch_get_store();
        $data_dir = $store->get_root_dir();
        $cache_dir = MultiScratch_Xcratch_Proxy::get_cache_dir();
        $app_url = MultiScratch_Frontend::get_app_url();
        $pretty_url = home_url('/multiscratch/');
        $fallback_url = add_query_arg('multiscratch_app', '1', home_url('/'));
        $permalinks = get_option('permalink_structure');
        $zip_ok = class_exists('ZipArchive');
        $data_writable = is_dir($data_dir) && is_writable($data_dir);
        $cache_writable = is_dir($cache_dir) && is_writable($cache_dir);
        $project_count = $store->get_project_count();
        $editor_origin = (string) get_option('multiscratch_editor_origin', '');
        $source_url = (string) get_option('multiscratch_source_url', '');

        settings_errors('multiscratch_messages');
        ?>
        <div class="wrap">
          <h1>MultiScratch — Live Collaborative Xcratch</h1>
          <p>
            MultiScratch runs completely inside WordPress/PHP on your SiteGround hosting — no Node.js server or downloads required for you or your collaborators anywhere in the world.
          </p>

          <?php if (empty($permalinks)) : ?>
            <div class="notice notice-warning">
              <p>
                <strong>Tip:</strong> Your WordPress Permalinks are set to <em>Plain</em>. Please go to
                <a href="<?php echo esc_url(admin_url('options-permalink.php')); ?>">Settings &rarr; Permalinks</a>
                and select <strong>Post name</strong> so <code>/multiscratch/</code> and <code>/multiscratch-editor/</code> URLs work cleanly.
              </p>
            </div>
          <?php endif; ?>

          <h2>Shareable Studio Links</h2>
          <table class="form-table">
            <tr>
              <th>Direct Studio URL</th>
              <td>
                <a href="<?php echo esc_url($app_url); ?>" target="_blank" rel="noopener"><code><?php echo esc_html($pretty_url); ?></code></a>
                <p class="description">Share this link with friends anywhere in the world. Fallback URL: <code><?php echo esc_html($fallback_url); ?></code></p>
              </td>
            </tr>
            <tr>
              <th>Embed Shortcode</th>
              <td>
                <code>[multiscratch]</code> or <code>[multiscratch height="85vh"]</code>
                <p class="description">Paste this into any WordPress page or post to embed MultiScratch directly inside your site layout.</p>
              </td>
            </tr>
          </table>

          <h2>System Status</h2>
          <table class="widefat striped" style="max-width: 720px;">
            <tbody>
              <tr>
                <td><strong>PHP Version</strong></td>
                <td><?php echo esc_html(PHP_VERSION); ?></td>
              </tr>
              <tr>
                <td><strong>PHP ZipArchive (.sb3 support)</strong></td>
                <td><?php echo $zip_ok ? '<span style="color:#0a7f3f;">Available</span>' : '<span style="color:#b91c1c;">Missing (enable php-zip in Site Tools)</span>'; ?></td>
              </tr>
              <tr>
                <td><strong>Data Directory</strong></td>
                <td><code><?php echo esc_html($data_dir); ?></code> — <?php echo $data_writable ? '<span style="color:#0a7f3f;">Writable</span>' : '<span style="color:#b91c1c;">Not writable</span>'; ?></td>
              </tr>
              <tr>
                <td><strong>Xcratch Cache Directory</strong></td>
                <td><code><?php echo esc_html($cache_dir); ?></code> — <?php echo $cache_writable ? '<span style="color:#0a7f3f;">Writable</span>' : '<span style="color:#b91c1c;">Not writable</span>'; ?></td>
              </tr>
              <tr>
                <td><strong>Hosted Projects</strong></td>
                <td><?php echo esc_html((string) $project_count); ?></td>
              </tr>
            </tbody>
          </table>

          <h2 style="margin-top: 24px;">Security Isolation &amp; AGPL-3.0 Source Link</h2>
          <form method="post" style="max-width: 760px;">
            <?php wp_nonce_field('multiscratch_admin_action'); ?>
            <input type="hidden" name="multiscratch_action" value="save_security_settings" />
            <table class="form-table">
              <tr>
                <th><label for="multiscratch_editor_origin">Isolated Editor Origin (Subdomain)</label></th>
                <td>
                  <input id="multiscratch_editor_origin" name="multiscratch_editor_origin" type="url" class="regular-text" value="<?php echo esc_attr($editor_origin); ?>" placeholder="https://editor.rylestolz.com" />
                  <p class="description">
                    <strong>Recommended:</strong> Point a separate subdomain (e.g. <code>https://editor.rylestolz.com</code>) to this WordPress install and enter its origin here. Serving <code>/multiscratch-editor/</code> on a separate origin isolates third-party extension JavaScript from your WordPress admin session cookies. Leave blank to use the main site origin.
                  </p>
                </td>
              </tr>
              <tr>
                <th><label for="multiscratch_source_url">Public Source Repo URL (AGPL-3.0)</label></th>
                <td>
                  <input id="multiscratch_source_url" name="multiscratch_source_url" type="url" class="regular-text" value="<?php echo esc_attr($source_url); ?>" placeholder="https://github.com/your-name/multiscratch" />
                  <p class="description">
                    MultiScratch bundles modified Xcratch / <code>scratch-vm</code> (AGPL-3.0). Link your public source repository here so it appears in the MultiScratch footer.
                  </p>
                </td>
              </tr>
            </table>
            <?php submit_button('Save Security &amp; AGPL Settings', 'primary'); ?>
          </form>

          <h2 style="margin-top: 24px;">Maintenance</h2>
          <div style="display:flex; gap:12px;">
            <form method="post">
              <?php wp_nonce_field('multiscratch_admin_action'); ?>
              <input type="hidden" name="multiscratch_action" value="flush_rewrites" />
              <?php submit_button('Flush Rewrite Rules', 'secondary', 'submit', false); ?>
            </form>
            <form method="post">
              <?php wp_nonce_field('multiscratch_admin_action'); ?>
              <input type="hidden" name="multiscratch_action" value="clear_cache" />
              <?php submit_button('Clear Xcratch Cache', 'secondary', 'submit', false); ?>
            </form>
          </div>
        </div>
        <?php
    }
}
