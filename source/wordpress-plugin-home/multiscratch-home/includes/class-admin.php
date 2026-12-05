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
            $raw_editor_url = isset($_POST['multiscratch_editor_url']) ? trim((string) wp_unslash($_POST['multiscratch_editor_url'])) : '';
            if ($raw_editor_url !== '') {
                $parts_u = @parse_url($raw_editor_url);
                $scheme_u = is_array($parts_u) ? strtolower((string) ($parts_u['scheme'] ?? '')) : '';
                $host_u = is_array($parts_u) ? strtolower((string) ($parts_u['host'] ?? '')) : '';
                if (($scheme_u === 'https' || $scheme_u === 'http') && $host_u !== '') {
                    update_option('multiscratch_editor_url', esc_url_raw($raw_editor_url), false);
                } else {
                    add_settings_error('multiscratch_messages', 'bad_editor_url', 'Invalid Custom Editor Iframe URL. Expected e.g. https://editor.example.com/multiscratch-editor/index.html?project=1', 'error');
                }
            } else {
                delete_option('multiscratch_editor_url');
            }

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
        } elseif ($action === 'save_site_settings') {
            MultiScratch_Moderation::save_settings(array(
                'maintenanceMode' => !empty($_POST['ms_maintenance_mode']),
                'maintenanceMessage' => isset($_POST['ms_maintenance_msg']) ? wp_unslash($_POST['ms_maintenance_msg']) : '',
                'allowProjectCreation' => !empty($_POST['ms_allow_project_creation']),
                'allowTeamCreation' => !empty($_POST['ms_allow_team_creation']),
                'allowJamCreation' => !empty($_POST['ms_allow_jam_creation']),
                'allowPublicGallery' => !empty($_POST['ms_allow_public_gallery']),
                'allowNonScratchGlobal' => !empty($_POST['ms_allow_non_scratch_global']),
                'allowChatGlobal' => !empty($_POST['ms_allow_chat_global']),
                'maxSb3SizeMb' => isset($_POST['ms_max_sb3_mb']) ? (int) $_POST['ms_max_sb3_mb'] : 25,
                'maxProjectsPerIpHour' => isset($_POST['ms_max_proj_ip_hour']) ? (int) $_POST['ms_max_proj_ip_hour'] : 12,
                'minPinLength' => isset($_POST['ms_min_pin_len']) ? (int) $_POST['ms_min_pin_len'] : 6,
                'extraBlockedWords' => isset($_POST['ms_extra_blocked_words']) ? wp_unslash($_POST['ms_extra_blocked_words']) : ''
            ));
            add_settings_error('multiscratch_messages', 'site_settings_saved', 'Site-wide MultiScratch settings saved.', 'updated');
        } elseif ($action === 'ban_target') {
            $ban_type = isset($_POST['ms_ban_type']) ? sanitize_text_field(wp_unslash($_POST['ms_ban_type'])) : 'ip';
            $ban_val = isset($_POST['ms_ban_value']) ? sanitize_text_field(wp_unslash($_POST['ms_ban_value'])) : '';
            $ban_dur = isset($_POST['ms_ban_duration']) ? sanitize_text_field(wp_unslash($_POST['ms_ban_duration'])) : 'permanent';
            $custom_hours = isset($_POST['ms_ban_custom_hours']) ? (float) $_POST['ms_ban_custom_hours'] : 0;
            $ban_reason = isset($_POST['ms_ban_reason']) ? sanitize_text_field(wp_unslash($_POST['ms_ban_reason'])) : '';
            $dur_seconds = null;
            if ($ban_dur === 'custom') {
                $dur_seconds = $custom_hours > 0 ? (int) round($custom_hours * 3600) : null;
            } elseif ($ban_dur !== 'permanent' && is_numeric($ban_dur)) {
                $dur_seconds = (int) $ban_dur;
            }
            $current_user = wp_get_current_user();
            $res = MultiScratch_Moderation::add_ban($ban_type, $ban_val, $dur_seconds, $ban_reason, $current_user ? $current_user->user_login : 'admin');
            if (!empty($res['ok'])) {
                add_settings_error('multiscratch_messages', 'ban_added', 'Ban added for ' . esc_html($ban_val) . '.', 'updated');
            } else {
                add_settings_error('multiscratch_messages', 'ban_err', esc_html($res['error'] ?? 'Could not add ban.'), 'error');
            }
        } elseif ($action === 'unban_target') {
            $ban_id = isset($_POST['ms_ban_id']) ? sanitize_text_field(wp_unslash($_POST['ms_ban_id'])) : '';
            if (MultiScratch_Moderation::remove_ban($ban_id)) {
                add_settings_error('multiscratch_messages', 'ban_removed', 'User/IP unbanned.', 'updated');
            }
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
        $editor_url_opt = (string) get_option('multiscratch_editor_url', '');
        $editor_origin = (string) get_option('multiscratch_editor_origin', '');
        $source_url = (string) get_option('multiscratch_source_url', '');
        $site_settings = MultiScratch_Moderation::get_settings();
        $active_bans = MultiScratch_Moderation::get_bans(true);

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

          <h2 style="margin-top: 24px;">Site-Wide Feature Controls &amp; Limits</h2>
          <form method="post" style="max-width: 780px;">
            <?php wp_nonce_field('multiscratch_admin_action'); ?>
            <input type="hidden" name="multiscratch_action" value="save_site_settings" />
            <table class="form-table">
              <tr>
                <th>Maintenance Mode</th>
                <td>
                  <label><input type="checkbox" name="ms_maintenance_mode" value="1" <?php checked(!empty($site_settings['maintenanceMode'])); ?> /> Pause MultiScratch for non-admin visitors</label>
                  <p style="margin-top:6px;"><input type="text" name="ms_maintenance_msg" class="regular-text" value="<?php echo esc_attr($site_settings['maintenanceMessage']); ?>" placeholder="Maintenance message" /></p>
                </td>
              </tr>
              <tr>
                <th>Community Permissions</th>
                <td>
                  <label style="display:block;margin-bottom:6px;"><input type="checkbox" name="ms_allow_project_creation" value="1" <?php checked(!empty($site_settings['allowProjectCreation'])); ?> /> Allow creating new projects</label>
                  <label style="display:block;margin-bottom:6px;"><input type="checkbox" name="ms_allow_team_creation" value="1" <?php checked(!empty($site_settings['allowTeamCreation'])); ?> /> Allow creating new Teams</label>
                  <label style="display:block;margin-bottom:6px;"><input type="checkbox" name="ms_allow_jam_creation" value="1" <?php checked(!empty($site_settings['allowJamCreation'])); ?> /> Allow hosting new Game Jams</label>
                  <label style="display:block;margin-bottom:6px;"><input type="checkbox" name="ms_allow_public_gallery" value="1" <?php checked(!empty($site_settings['allowPublicGallery'])); ?> /> Allow publishing projects to Explore</label>
                  <label style="display:block;margin-bottom:6px;"><input type="checkbox" name="ms_allow_non_scratch_global" value="1" <?php checked(!empty($site_settings['allowNonScratchGlobal'])); ?> /> Allow Non-Scratch extensions (Xcratch / TurboWarp / PenguinMod) site-wide</label>
                  <label style="display:block;"><input type="checkbox" name="ms_allow_chat_global" value="1" <?php checked(!empty($site_settings['allowChatGlobal'])); ?> /> Allow project text chat site-wide (when enabled by project owner)</label>
                </td>
              </tr>
              <tr>
                <th>Upload &amp; Rate Limits</th>
                <td>
                  <label style="display:inline-block;margin-right:16px;">Max <code>.sb3</code> size (MB, 1&ndash;50): <input type="number" name="ms_max_sb3_mb" min="1" max="50" style="width:70px;" value="<?php echo esc_attr((string) $site_settings['maxSb3SizeMb']); ?>" /></label>
                  <label style="display:inline-block;margin-right:16px;">Projects / IP / Hour (1&ndash;100): <input type="number" name="ms_max_proj_ip_hour" min="1" max="100" style="width:70px;" value="<?php echo esc_attr((string) $site_settings['maxProjectsPerIpHour']); ?>" /></label>
                  <label style="display:inline-block;">Min Owner PIN length (6&ndash;32): <input type="number" name="ms_min_pin_len" min="6" max="32" style="width:70px;" value="<?php echo esc_attr((string) $site_settings['minPinLength']); ?>" /></label>
                </td>
              </tr>
              <tr>
                <th><label for="ms_extra_blocked_words">Extra Blocked Words</label></th>
                <td>
                  <textarea id="ms_extra_blocked_words" name="ms_extra_blocked_words" rows="3" class="large-text" placeholder="Comma or newline-separated words to block in names, titles, and comments"><?php echo esc_textarea($site_settings['extraBlockedWords']); ?></textarea>
                </td>
              </tr>
            </table>
            <?php submit_button('Save Site-Wide Settings', 'primary'); ?>
          </form>

          <h2 style="margin-top: 28px;">User &amp; IP Moderation (Ban / Timed Ban / Unban)</h2>
          <form method="post" style="max-width: 780px; background:#fff; border:1px solid #ccd0d4; padding:14px 16px; border-radius:6px; margin-bottom:14px;">
            <?php wp_nonce_field('multiscratch_admin_action'); ?>
            <input type="hidden" name="multiscratch_action" value="ban_target" />
            <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:flex-end;">
              <div>
                <label for="ms_ban_type" style="display:block;font-weight:600;margin-bottom:4px;">Ban Type</label>
                <select id="ms_ban_type" name="ms_ban_type">
                  <option value="ip">IP Address</option>
                  <option value="user">Username / Display Name</option>
                </select>
              </div>
              <div>
                <label for="ms_ban_value" style="display:block;font-weight:600;margin-bottom:4px;">IP or Username</label>
                <input id="ms_ban_value" name="ms_ban_value" type="text" placeholder="e.g. 203.0.113.5 or BadPlayer" required />
              </div>
              <div>
                <label for="ms_ban_duration" style="display:block;font-weight:600;margin-bottom:4px;">Duration</label>
                <select id="ms_ban_duration" name="ms_ban_duration">
                  <option value="permanent">Permanent (Infinite)</option>
                  <option value="900">15 Minutes</option>
                  <option value="3600">1 Hour</option>
                  <option value="21600">6 Hours</option>
                  <option value="86400">24 Hours</option>
                  <option value="604800">7 Days</option>
                  <option value="2592000">30 Days</option>
                  <option value="custom">Custom (Hours)</option>
                </select>
              </div>
              <div>
                <label for="ms_ban_custom_hours" style="display:block;font-weight:600;margin-bottom:4px;">Custom Hrs</label>
                <input id="ms_ban_custom_hours" name="ms_ban_custom_hours" type="number" min="0.1" step="0.5" style="width:82px;" placeholder="e.g. 12" />
              </div>
              <div style="flex:1 1 180px;">
                <label for="ms_ban_reason" style="display:block;font-weight:600;margin-bottom:4px;">Reason (Optional)</label>
                <input id="ms_ban_reason" name="ms_ban_reason" type="text" style="width:100%;" placeholder="Spamming / abuse" />
              </div>
              <div>
                <?php submit_button('Ban User / IP', 'delete', 'submit', false); ?>
              </div>
            </div>
          </form>

          <?php if (empty($active_bans)) : ?>
            <p class="description">No active IP or username bans.</p>
          <?php else : ?>
            <table class="widefat striped" style="max-width: 900px;">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Target</th>
                  <th>Reason</th>
                  <th>Expires</th>
                  <th>Banned By</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <?php foreach ($active_bans as $ban) : ?>
                  <tr>
                    <td><strong><?php echo esc_html(strtoupper($ban['type'])); ?></strong></td>
                    <td><code><?php echo esc_html($ban['value']); ?></code></td>
                    <td><?php echo $ban['reason'] !== '' ? esc_html($ban['reason']) : '<em>&mdash;</em>'; ?></td>
                    <td><?php echo !empty($ban['expiresAt']) ? esc_html(gmdate('Y-m-d H:i', (int) $ban['expiresAt']) . ' UTC') : '<strong>Permanent</strong>'; ?></td>
                    <td><?php echo esc_html($ban['createdBy'] ?: 'admin'); ?></td>
                    <td>
                      <form method="post" style="display:inline;">
                        <?php wp_nonce_field('multiscratch_admin_action'); ?>
                        <input type="hidden" name="multiscratch_action" value="unban_target" />
                        <input type="hidden" name="ms_ban_id" value="<?php echo esc_attr($ban['id']); ?>" />
                        <?php submit_button('Unban', 'secondary small', 'submit', false); ?>
                      </form>
                    </td>
                  </tr>
                <?php endforeach; ?>
              </tbody>
            </table>
          <?php endif; ?>

          <h2 style="margin-top: 24px;">Security Isolation &amp; AGPL-3.0 Source Link</h2>
          <form method="post" style="max-width: 760px;">
            <?php wp_nonce_field('multiscratch_admin_action'); ?>
            <input type="hidden" name="multiscratch_action" value="save_security_settings" />
            <table class="form-table">
              <tr>
                <th><label for="multiscratch_editor_url">Custom Editor Iframe URL</label></th>
                <td>
                  <input id="multiscratch_editor_url" name="multiscratch_editor_url" type="url" class="regular-text" value="<?php echo esc_attr($editor_url_opt); ?>" placeholder="https://editor.rylestolz.com/multiscratch-editor/index.html?project=1" />
                  <p class="description">
                    Optional full URL to load inside the MultiScratch editor <code>&lt;iframe&gt;</code>. Leave blank to use the built-in <code>/multiscratch-editor/</code> (which already runs in an opaque <code>null</code>-origin sandbox).
                  </p>
                </td>
              </tr>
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
