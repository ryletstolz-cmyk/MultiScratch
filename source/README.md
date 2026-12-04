# MultiScratch

**MultiScratch** is a web-based, real-time collaborative Scratch environment powered by the open-source **[Xcratch](https://github.com/xcratch)** editor (`xcratch/scratch-editor`, `xcratch/scratch-gui`, `xcratch/scratch-vm`).

Multiple collaborators anywhere in the world — on completely different internet networks — can build, edit, and test the same Xcratch project live in their browser, **with no downloads, no Node.js required for users, and no owner hosting needed**.

---

## Option 1: Host on Your WordPress Website (SiteGround — No Node.js Needed!)

A ready-to-upload WordPress plugin is included at **`dist/multiscratch-wordpress-plugin.zip`**. It runs 100% in standard WordPress PHP and works on **SiteGround** out of the box.

### Install on SiteGround WordPress
1. Log in to your WordPress Admin dashboard (`/wp-admin`).
2. Go to **Plugins -> Add New Plugin -> Upload Plugin**.
3. Upload **`dist/multiscratch-wordpress-plugin.zip`** and click **Install Now**, then **Activate Plugin**.
4. Make sure **Settings -> Permalinks** is set to **Post name** (SiteGround's default).
5. Visit **`https://yourdomain.com/multiscratch/`** (or embed `[multiscratch]` on any WordPress page/post).

### How People Far Away Collaborate
- Send friends **`https://yourdomain.com/multiscratch/`** (or an Invite Link from the **Invite** button).
- Anyone anywhere in the world opens that webpage in Chrome/Edge/Firefox/Safari — **no downloads, no Node.js, no accounts needed**.
- Friends log in anytime using the **Project Name + Password** even when the owner is completely offline.
- Projects, costumes, sounds, member roles, invites, chat, and Group Testing are stored securely on your SiteGround server in `wp-content/uploads/multiscratch-data/` and synced in real time over HTTPS.

> To rebuild the WordPress plugin zip after editing frontend files:
> ```bash
> npm run build:wp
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

## Option 2: Self-Host with Node.js (Optional)

If you ever want to run the Node.js WebSocket server locally or on Render/Docker:

```bash
npm install
npm start
```

Open `http://localhost:3000`.

### Run Automated Tests

```bash
npm test
```
