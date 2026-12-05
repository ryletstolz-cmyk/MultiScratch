# MultiScratch

**MultiScratch** is a web-based, real-time collaborative Scratch environment powered by the open-source **[Xcratch](https://github.com/xcratch)** editor (`xcratch/scratch-editor`, `xcratch/scratch-gui`, `xcratch/scratch-vm`).

Multiple collaborators anywhere in the world — on completely different internet networks — can build, edit, and test the same Xcratch project live in their browser, **with no downloads, no Node.js required for users, and no owner hosting needed**.

---

## Option 1: Host on Your WordPress Website (SiteGround — No Node.js Needed!)

A ready-to-upload WordPress plugin is included at **`dist/multiscratch-wordpress-plugin.zip`** (serves MultiScratch at `/multiscratch/`), plus **`dist/multiscratch-home-wordpress-plugin.zip`** (serves MultiScratch at the site root `/` while keeping `/wp-admin`, `/wp-login.php`, `/wp-json`, and all custom WordPress pages accessible). Both run 100% in standard WordPress PHP and work on **SiteGround** out of the box.

### Install on SiteGround WordPress
1. Log in to your WordPress Admin dashboard (`/wp-admin`).
2. Go to **Plugins -> Add New Plugin -> Upload Plugin**.
3. Upload **`dist/multiscratch-wordpress-plugin.zip`** (for `/multiscratch/`) or **`dist/multiscratch-home-wordpress-plugin.zip`** (for `/`, deactivate the other first), then click **Install Now** and **Activate Plugin**.
4. Make sure **Settings -> Permalinks** is set to **Post name** (SiteGround's default).
5. Visit **`https://yourdomain.com/multiscratch/`** (or **`https://yourdomain.com/`** with the Home plugin, or embed `[multiscratch]` on any WordPress page/post).

### How People Far Away Collaborate
- Send friends **`https://yourdomain.com/multiscratch/`** (or an Invite Link from the **Invite** button).
- Anyone anywhere in the world opens that webpage in Chrome/Edge/Firefox/Safari — **no downloads, no Node.js, no accounts needed**.
- Friends log in anytime using the **Project Name + Password** even when the owner is completely offline.
- Projects, costumes, sounds, member roles, invites, chat, and Group Testing are stored securely on your SiteGround server in `wp-content/uploads/multiscratch-data/` and synced in real time over HTTPS.

> To rebuild the WordPress plugin zips after editing frontend files:
> ```bash
> npm run build:wp
> node scripts/build-wp-home-plugin.mjs
> ```

---

## Key Features

- **Standard Scratch by Default + "Enable Non-Scratch Features" Mode**: By default, extra Xcratch-only add-ons are hidden so the extension menu stays clean like normal MIT Scratch. Click **Enable Non-Scratch** (or check it when creating a project) to automatically download and browse extensions from **Xcratch**, **PenguinMod**, and **TurboWarp** in a searchable Extensions Gallery.
- **Authentic Xcratch Editor in the Web**: Embeds the full Xcratch editor (with Xcratch's top-left start-screen logo button removed so users stay inside your collaborative studio).
- **Always-On Project Hosting**: Friends anywhere in the world can log in anytime with **Project Name + Password** even when the owner is offline.
- **Live Real-Time Sync**: Block edits, sprite transforms, costumes, sounds, variables, and Xcratch extensions synchronize across all connected collaborators.
- **Role-Based Permissions**:
  - **Owner**: Full edit rights, assigns/changes member roles live, kicks members, manages invite links, updates project password/default role, and starts/ends Group Tests.
  - **Editor**: Edits blocks, sprites, costumes, sounds, and imports `.sb3` files.
  - **Tester**: Plays and tests the project in player-only mode without modifying code.
  - **Viewer**: Watches live project updates in read-only mode.
- **Solo Testing**: Any collaborator can click **Test Project** to test privately with Green Flag without disrupting teammates.
- **Owner-Forced Group Testing**: The owner can click **Start Group Test** to force everyone into synchronized fullscreen player mode, **Restart Everyone**, or **End Group Test**.
- **Role-Scoped Invite Links**: Owners can generate shareable invite links (`?invite=CODE`) pre-assigned to `Editor`, `Tester`, or `Viewer`.

---

## Option 2: Self-Host with Docker + Cloudflare Tunnel (Recommended)

MultiScratch runs as a non-root, read-only container (`multiscratch`) paired with `cloudflared` on a private Docker network (`tunnel`) with no published host ports.

1. **Create a Cloudflare Tunnel**:
   - Open the **Cloudflare Zero Trust** dashboard → **Networks** → **Tunnels** → **Create a tunnel** (Cloudflared).
   - Copy the tunnel token.
   - Under **Public Hostname**, add `multiscratch.app` pointing to `http://multiscratch:3000`.
2. **Configure environment**:
   ```bash
   cp .env.example .env
   ```
   Fill in `TUNNEL_TOKEN=` with your Cloudflare Tunnel token and `SOURCE_URL=` with the public URL of your MultiScratch source repository (for AGPL-3.0 compliance).
3. **Start the stack**:
   ```bash
   mkdir -p data
   docker compose up -d --build
   ```
4. **Back up `./data`**:
   ```bash
   sh scripts/backup.sh
   ```

### Local Docker Testing (No Cloudflare Tunnel)

If you want to test the Docker container locally on port `3000`:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build multiscratch
```

Open `http://localhost:3000`.

### Local Node.js Development

```bash
npm install
npm start
```

Open `http://localhost:3000`.

### Run Automated Tests

```bash
npm test
```

---

## License

MultiScratch is licensed under **AGPL-3.0-only** (see [LICENSE](./LICENSE)). When hosting publicly, set `SOURCE_URL` in `.env` so the footer **Source Code (AGPL-3.0)** link points to your source repository or archive.
