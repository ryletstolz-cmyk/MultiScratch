# WordPress Setup, Security, and AGPL-3.0

## WordPress Plugin Installation
1. Upload `multiscratch-wordpress-plugin.zip` in **Plugins → Add New → Upload Plugin** and activate it.
2. Ensure WordPress Permalinks are set to **Post name** (**Settings → Permalinks**).
3. Visit **Settings → MultiScratch** to flush rewrite rules if needed and view your studio URL (`/multiscratch/`) and `[multiscratch]` shortcode.

## Recommended: Isolated Editor Subdomain (SiteGround)
To isolate third-party Xcratch/TurboWarp extension JavaScript from your WordPress admin cookies:
1. Create a subdomain in SiteGround (e.g., `editor.yourdomain.com`) pointing to the same WordPress document root with SSL enabled.
2. Enter `https://editor.yourdomain.com` under **Settings → MultiScratch → Isolated Editor Origin (Subdomain)** (or a full URL in **Custom Editor Iframe URL**).

## Moderation, Bans & Safety
- **IP & Username Bans:** Ban abusive IPs or display names **permanently (infinite)** or for a **timed duration** (15m, 1h, 6h, 24h, 7d, 30d, or custom hours), and unban with 1 click in **Settings → MultiScratch**.
- **Site-Wide Controls:** Toggle Maintenance Mode, project/team/jam creation, Explore publishing, global Non-Scratch/chat toggles, `.sb3` size limits, and extra blocked words.
- **Scratch Safety Word Box:** Filters profanity, leetspeak, PII, and unsafe links across names, titles, comments, and chat.
- **Security Hardening:** `REMOTE_ADDR` rate limiting + per-project brute-force caps, password + 6+ char Owner PIN required together, `.sb3` size/zip-bomb caps, and asset MD5 + image/audio extension verification.

## AGPL-3.0 Licensing
MultiScratch bundles modified Xcratch / `scratch-vm` (`AGPL-3.0`). Both the WordPress plugin and Node.js server are licensed under **AGPL-3.0-or-later**. Configure your public source repository URL in **Settings → MultiScratch → Public Source Repo URL (AGPL-3.0)**.
