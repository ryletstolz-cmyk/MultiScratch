import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

const UPSTREAM_BASE = 'https://xcratch.github.io/editor/';

const MIME_TYPES = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.wasm': 'application/wasm',
    '.hex': 'application/octet-stream',
    '.ttf': 'font/ttf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.map': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8'
};

function getMimeType(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    return MIME_TYPES[ext] || 'application/octet-stream';
}

const CUSTOM_INDEX_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="google" value="notranslate">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3.3.0">
    <link rel="shortcut icon" type="image/svg+xml" href="/favicon.svg?v=3.3.0">
    <title>MultiScratch Editor</title>
    <script>
      try {
        var makeMemStore = function () {
          var mem = Object.create(null);
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, String(k)) ? mem[String(k)] : null; },
            setItem: function (k, v) { mem[String(k)] = String(v); },
            removeItem: function (k) { delete mem[String(k)]; },
            clear: function () { mem = Object.create(null); },
            key: function (i) { var keys = Object.keys(mem); return keys[i] || null; },
            get length() { return Object.keys(mem).length; }
          };
        };
        try { void window.localStorage; } catch (se) {
          Object.defineProperty(window, 'localStorage', { configurable: true, value: makeMemStore() });
        }
        try { void window.sessionStorage; } catch (se2) {
          Object.defineProperty(window, 'sessionStorage', { configurable: true, value: makeMemStore() });
        }
        try { void window.indexedDB; } catch (ie) {
          Object.defineProperty(window, 'indexedDB', {
            configurable: true,
            value: {
              open: function () {
                var req = { error: new Error('Sandboxed'), onerror: null, onsuccess: null, onupgradeneeded: null };
                setTimeout(function () { if (typeof req.onerror === 'function') req.onerror({ target: req }); }, 0);
                return req;
              },
              deleteDatabase: function () {
                var req = { onerror: null, onsuccess: null };
                setTimeout(function () { if (typeof req.onsuccess === 'function') req.onsuccess({ target: req }); }, 0);
                return req;
              }
            }
          });
        }
        var qs = new URLSearchParams(window.location.search);
        if (qs.get('maker') === '1') {
          document.documentElement.classList.add('ms-maker-mode');
        }
        var tRaw = localStorage.getItem('multiscratch_theme_v2');
        var t = tRaw ? JSON.parse(tRaw) : 'light';
        document.documentElement.classList.add(t === 'dark' ? 'ms-theme-dark' : 'ms-theme-light');
      } catch (e) {
        document.documentElement.classList.add('ms-theme-light');
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          regs.forEach(function (r) { r.unregister(); });
        }).catch(function () {});
      }
      if (window.caches && caches.keys) {
        caches.keys().then(function (keys) {
          keys.forEach(function (k) { caches.delete(k); });
        }).catch(function () {});
      }
    </script>
    <style>
      /* Remove Xcratch logo button so users stay in MultiScratch instead of jumping to local My Projects */
      #logo_img,
      [class*="menu-bar_menu-bar-item"]:has(> #logo_img) {
        display: none !important;
        pointer-events: none !important;
      }

      /* Hide non-Scratch native cards/tags in top standard section */
      .ms-non-scratch-hidden {
        display: none !important;
        pointer-events: none !important;
      }

      /* Read-only See Inside mode keeps code/costumes/sounds inspectable without File/Account clutter */
      body.ms-see-inside-readonly [class*="menu-bar_file-group"],
      body.ms-see-inside-readonly [class*="menu-bar_account-info-group"] {
        display: none !important;
      }

      /* Embedded Non-Scratch Extensions section at the bottom of Xcratch's Extension Library */
      #ms-non-scratch-section {
        width: 100%;
        flex: 0 0 100%;
        grid-column: 1 / -1;
        box-sizing: border-box;
        margin-top: 20px;
        padding: 18px 10px 28px;
        border-top: 2px solid #d9e3f0;
        color: #1e293b;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
      }
      #ms-non-scratch-section * {
        box-sizing: border-box;
      }
      .ms-ns-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 12px;
      }
      .ms-ns-title-group {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }
      .ms-ns-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: #0f172a;
      }
      .ms-ns-badge {
        background: #e0edff;
        color: #1d4ed8;
        border-radius: 999px;
        padding: 3px 10px;
        font-size: 12px;
        font-weight: 700;
      }
      .ms-ns-btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e293b;
        border-radius: 8px;
        padding: 7px 12px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .ms-ns-btn:hover {
        background: #f1f5f9;
      }
      .ms-ns-btn-primary {
        background: #4c97ff;
        border-color: #4c97ff;
        color: #ffffff;
      }
      .ms-ns-btn-primary:hover {
        background: #337fe6;
      }
      .ms-ns-btn-danger {
        background: #fff1f2;
        border-color: #fecdd3;
        color: #be123c;
      }
      .ms-ns-gate {
        background: #f8fafc;
        border: 1px dashed #cbd5e1;
        border-radius: 12px;
        padding: 16px 18px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .ms-ns-gate p {
        margin: 4px 0 0;
        font-size: 13px;
        color: #475569;
      }
      .ms-ns-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        margin-bottom: 10px;
      }
      .ms-ns-input {
        flex: 1 1 220px;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 8px 11px;
        font-size: 13px;
        background: #ffffff;
        color: #0f172a;
      }
      .ms-ns-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 14px;
      }
      .ms-ns-tab {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        border-radius: 999px;
        padding: 5px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .ms-ns-tab.active {
        background: #4c97ff;
        border-color: #4c97ff;
        color: #ffffff;
      }
      .ms-ns-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
        gap: 12px;
      }
      .ms-ns-card {
        background: #ffffff;
        border: 2px solid #e2e8f0;
        border-radius: 10px;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        cursor: pointer;
        text-align: left;
        transition: border-color 0.14s, transform 0.1s;
      }
      .ms-ns-card:hover {
        border-color: #4c97ff;
        transform: translateY(-1px);
      }
      .ms-ns-card.is-added {
        border-color: #10b981;
      }
      .ms-ns-card-img {
        position: relative;
        height: 104px;
        background: linear-gradient(135deg, #4c97ff, #855cd6);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .ms-ns-card-img img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .ms-ns-card-fallback {
        color: #ffffff;
        font-weight: 700;
        font-size: 13px;
        padding: 0 10px;
        text-align: center;
      }
      .ms-ns-source {
        position: absolute;
        top: 6px;
        left: 6px;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.85);
        color: #ffffff;
      }
      .ms-ns-card-body {
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        flex: 1 1 auto;
      }
      .ms-ns-card-name {
        font-size: 13px;
        font-weight: 700;
        color: #0f172a;
      }
      .ms-ns-card-author {
        font-size: 11px;
        color: #2563eb;
      }
      .ms-ns-card-desc {
        font-size: 11px;
        line-height: 1.4;
        color: #475569;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .ms-ns-card-foot {
        padding: 6px 10px 10px;
        font-size: 11px;
        font-weight: 700;
        color: #2563eb;
      }
      .ms-ns-card.is-added .ms-ns-card-foot {
        color: #059669;
      }

      /* Hide See Inside and Exit Fullscreen buttons during Owner-forced Group Test */
      body.ms-group-test-locked [class*="stage-header_stage-button"],
      body.ms-group-test-locked [class*="stage-header_unselect-wrapper"],
      body.ms-group-test-locked [aria-label="See Inside"],
      body.ms-group-test-locked [title="See Inside"],
      body.ms-group-test-locked [aria-label="Unfull screen"],
      body.ms-group-test-locked [title="Unfull screen"] {
        display: none !important;
        pointer-events: none !important;
      }

      /* Tester mode: player-only without See Inside */
      body.ms-tester-mode [class*="menu-bar_see-inside-button"],
      body.ms-tester-mode [aria-label="See Inside"],
      body.ms-tester-mode [title="See Inside"] {
        display: none !important;
        pointer-events: none !important;
      }

      /* Viewer mode: prevent accidental mutations in editor workspace */
      body.ms-viewer-mode .blocklySvg,
      body.ms-viewer-mode [class*="asset-panel_wrapper"],
      body.ms-viewer-mode [class*="sprite-selector_sprite-selector"],
      body.ms-viewer-mode [class*="stage-selector_stage-selector"],
      body.ms-viewer-mode [class*="target-pane_add-button"],
      body.ms-viewer-mode [class*="action-menu_menu-container"] {
        pointer-events: none !important;
      }

      body.ms-viewer-mode::after {
        content: "VIEWER MODE (Read-Only)";
        position: fixed;
        bottom: 10px;
        right: 14px;
        z-index: 99999;
        background: rgba(15, 23, 42, 0.88);
        color: #93c5fd;
        border: 1px solid rgba(147, 197, 253, 0.45);
        padding: 5px 10px;
        border-radius: 999px;
        font: 600 11px/1.2 system-ui, -apple-system, sans-serif;
        pointer-events: none;
      }

      /* Live Multiplayer Mouse Cursors & Floating Drag Ghosts */
      #ms-cursors-layer,
      #ms-drag-ghosts-layer {
        position: fixed;
        inset: 0;
        pointer-events: none !important;
        overflow: hidden;
      }
      #ms-drag-ghosts-layer {
        z-index: 99990;
      }
      #ms-cursors-layer {
        z-index: 99999;
      }
      .ms-remote-cursor {
        position: fixed;
        top: 0;
        left: 0;
        pointer-events: none !important;
        will-change: transform, opacity;
        transition: opacity 180ms ease;
      }
      .ms-remote-cursor.is-hidden {
        opacity: 0 !important;
      }
      .ms-cursor-arrow {
        display: block;
        width: 22px;
        height: 22px;
        filter: drop-shadow(0 2px 4px rgba(15, 23, 42, 0.36));
        transform-origin: 2px 2px;
        transition: transform 110ms ease;
      }
      .ms-remote-cursor.ms-cursor-down .ms-cursor-arrow {
        transform: scale(0.86);
      }
      .ms-cursor-label {
        position: absolute;
        left: 6px;
        bottom: 100%;
        margin-bottom: 6px;
        padding: 3px 9px;
        border-radius: 999px;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-size: 11px;
        font-weight: 700;
        line-height: 1.25;
        color: #ffffff;
        white-space: nowrap;
        box-shadow: 0 4px 12px rgba(15, 23, 42, 0.28);
        border: 1.5px solid rgba(255, 255, 255, 0.9);
        transform: translateX(-28%);
        pointer-events: none;
      }
      .ms-cursor-label::after {
        content: "";
        position: absolute;
        left: 28%;
        top: 100%;
        margin-left: -4px;
        border-width: 5px 4px 0 4px;
        border-style: solid;
        border-color: inherit;
        border-left-color: transparent !important;
        border-right-color: transparent !important;
        border-bottom-color: transparent !important;
      }
      .ms-drag-ghost {
        position: fixed;
        top: 0;
        left: 0;
        pointer-events: none !important;
        will-change: transform, opacity;
        transform-origin: 0 0;
      }
      .ms-drag-ghost-inner {
        position: relative;
        width: 100%;
        height: 100%;
        border-radius: 10px 10px 10px 10px;
        border: 2px solid rgba(0, 0, 0, 0.22);
        box-shadow: 0 10px 24px rgba(15, 23, 42, 0.28), 0 0 0 2px rgba(255, 255, 255, 0.5);
        display: flex;
        align-items: center;
        padding: 0 12px;
        box-sizing: border-box;
        color: #ffffff;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-size: 12px;
        font-weight: 700;
        text-shadow: 0 1px 1px rgba(0, 0, 0, 0.25);
        transform-origin: center center;
        animation: msGhostGrowIn 230ms cubic-bezier(0.22, 1.35, 0.36, 1) forwards;
      }
      .ms-drag-ghost-inner.is-svg {
        background: transparent !important;
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        overflow: visible !important;
        width: auto !important;
        height: auto !important;
        filter: drop-shadow(0 10px 18px rgba(15, 23, 42, 0.28));
      }
      .ms-drag-ghost-inner.is-svg::before {
        display: none !important;
      }
      .ms-drag-ghost-svg {
        display: block;
        overflow: visible;
        pointer-events: none;
      }
      .ms-drag-ghost-inner::before {
        content: "";
        position: absolute;
        top: -2px;
        left: 14px;
        width: 24px;
        height: 5px;
        border-radius: 0 0 4px 4px;
        background: rgba(255, 255, 255, 0.28);
      }
      .ms-drag-ghost-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 100%;
      }
      .ms-drag-ghost-by {
        position: absolute;
        left: 0;
        top: -20px;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        color: #ffffff;
        white-space: nowrap;
        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);
        border: 1px solid rgba(255, 255, 255, 0.85);
      }
      .ms-drag-ghost.is-shrinking .ms-drag-ghost-inner {
        animation: msGhostShrinkOut 185ms cubic-bezier(0.4, 0, 0.8, 0.6) forwards;
      }
      @keyframes msGhostGrowIn {
        0% { transform: scale(0.14); opacity: 0; }
        68% { transform: scale(1.08); opacity: 1; }
        100% { transform: scale(1.01); opacity: 0.96; }
      }
      @keyframes msGhostShrinkOut {
        0% { transform: scale(1); opacity: 0.96; }
        100% { transform: scale(0.12); opacity: 0; }
      }
      .ms-block-snap-glow {
        filter: drop-shadow(0 0 8px rgba(76, 151, 255, 0.9));
      }

      /* Ensure Blockly & menu-bar dropdowns always stay clickable & properly layered */
      .blocklyDropDownDiv,
      .blocklyWidgetDiv {
        z-index: 100005 !important;
        pointer-events: auto !important;
      }
      [class*="menu-bar_menu-bar_"] {
        background-color: #855cd6 !important;
        overflow: visible !important;
      }
      [class*="menu-bar_menu-bar-menu_"] {
        background: transparent !important;
        border: none !important;
        z-index: 100004 !important;
      }
      [class*="menu_menu_"] {
        background-color: #855cd6 !important;
        color: #ffffff !important;
        border: 1px solid rgba(0, 0, 0, 0.16) !important;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22) !important;
        z-index: 100004 !important;
      }
      [class*="menu_menu-item_"] {
        background: transparent !important;
        color: #ffffff !important;
      }
      [class*="menu_menu-item_"]:hover,
      [class*="menu_hoverable_"]:hover {
        background-color: rgba(0, 0, 0, 0.16) !important;
      }

      /* Dark Mode inside Xcratch Editor & Preview Players (TurboWarp / Scratch Addons palette) */
      html.ms-theme-dark,
      html.ms-theme-dark body,
      body.ms-theme-dark {
        background: #111111 !important;
        color: #eeeeee !important;
      }
      html.ms-theme-dark [class*="gui_page-wrapper"],
      html.ms-theme-dark [class*="gui_body-wrapper"],
      html.ms-theme-dark [class*="gui_editor-wrapper"] {
        background-color: #111111 !important;
      }
      html.ms-theme-dark [class*="menu-bar_menu-bar_"] {
        background-color: #6c46b8 !important;
        border-bottom: 1px solid #57369a !important;
        overflow: visible !important;
      }
      html.ms-theme-dark [class*="menu-bar_menu-bar-menu_"] {
        background: transparent !important;
        border: none !important;
        z-index: 100004 !important;
      }
      html.ms-theme-dark [class*="menu_menu_"] {
        background-color: #6c46b8 !important;
        color: #ffffff !important;
        border: 1px solid rgba(255, 255, 255, 0.16) !important;
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45) !important;
        z-index: 100004 !important;
      }
      html.ms-theme-dark [class*="menu_menu-item_"] {
        background: transparent !important;
        color: #ffffff !important;
      }
      html.ms-theme-dark [class*="menu_menu-item_"]:hover,
      html.ms-theme-dark [class*="menu_hoverable_"]:hover {
        background-color: rgba(0, 0, 0, 0.24) !important;
      }
      html.ms-theme-dark [class*="stage-header_stage-header-wrapper"],
      html.ms-theme-dark [class*="controls_controls-container"] {
        background-color: #181818 !important;
        color: #eeeeee !important;
      }
      html.ms-theme-dark [class*="gui_tab"] {
        background-color: #1e1e1e !important;
        color: #a6adbb !important;
        border-color: #333333 !important;
      }
      html.ms-theme-dark [class*="gui_tab"][class*="gui_is-selected"] {
        background-color: #282828 !important;
        color: #4d97ff !important;
      }
      html.ms-theme-dark .blocklySvg,
      html.ms-theme-dark .blocklyWorkspace {
        background-color: #1a1a1a !important;
      }
      html.ms-theme-dark .blocklyMainBackground {
        fill: #1e1e1e !important;
      }
      html.ms-theme-dark .blocklyToolboxDiv {
        background-color: #181818 !important;
        border-right: 1px solid #333333 !important;
      }
      html.ms-theme-dark .scratchCategoryMenu,
      html.ms-theme-dark .scratchCategoryMenuRow,
      html.ms-theme-dark .scratchCategoryMenuItem {
        background-color: #181818 !important;
      }
      html.ms-theme-dark .scratchCategoryMenuItemLabel {
        color: #eeeeee !important;
      }
      html.ms-theme-dark .scratchCategoryMenuRow.categorySelected,
      html.ms-theme-dark .scratchCategoryMenuItem.categorySelected,
      html.ms-theme-dark .scratchCategoryMenuItem:hover {
        background-color: #282828 !important;
      }
      html.ms-theme-dark .blocklyFlyoutBackground {
        fill: #222222 !important;
        fill-opacity: 0.96 !important;
      }
      html.ms-theme-dark .blocklyFlyoutLabelText {
        fill: #d4d8e2 !important;
      }
      html.ms-theme-dark .blocklyFlyoutButtonBackground {
        fill: #282828 !important;
        stroke: #444444 !important;
      }
      html.ms-theme-dark .blocklyFlyoutButton:hover .blocklyFlyoutButtonBackground {
        fill: #333333 !important;
      }
      html.ms-theme-dark .blocklyFlyoutButton .blocklyText {
        fill: #f1f5f9 !important;
      }
      html.ms-theme-dark .blocklyZoom {
        filter: invert(0.86) hue-rotate(180deg);
        opacity: 0.9;
      }
      html.ms-theme-dark .blocklyScrollbarHandle {
        fill: #475569 !important;
      }
      html.ms-theme-dark [class*="gui_blocks-wrapper"] {
        border-color: #334155 !important;
      }
      html.ms-theme-dark [class*="stage-header_stage-button"],
      html.ms-theme-dark [class*="stage-header_stage-size-toggle-group"] {
        background-color: #1e293b !important;
        border-color: #334155 !important;
      }
      html.ms-theme-dark [class*="stage-header_stage-button"] img {
        filter: brightness(0) invert(0.92);
      }
      html.ms-theme-dark [class*="target-pane_target-pane"],
      html.ms-theme-dark [class*="sprite-selector_sprite-selector"],
      html.ms-theme-dark [class*="stage-selector_stage-selector"],
      html.ms-theme-dark [class*="sprite-info_sprite-info"],
      html.ms-theme-dark [class*="asset-panel_wrapper"],
      html.ms-theme-dark [class*="selector_wrapper"],
      html.ms-theme-dark [class*="sound-editor_sound-editor"],
      html.ms-theme-dark [class*="paint-editor_editor-container"] {
        background-color: #111827 !important;
        color: #e2e8f0 !important;
        border-color: #334155 !important;
      }
      html.ms-theme-dark [class*="stage-selector_header"] {
        background-color: #1e293b !important;
        border-color: #334155 !important;
      }
      html.ms-theme-dark [class*="stage-selector_header-title"] {
        color: #f1f5f9 !important;
      }
      html.ms-theme-dark [class*="stage-selector_label"] {
        color: #cbd5e1 !important;
      }
      html.ms-theme-dark [class*="stage-selector_count"] {
        color: #94a3b8 !important;
      }
      html.ms-theme-dark [class*="sprite-info_radio"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #e2e8f0 !important;
      }
      html.ms-theme-dark [class*="sprite-selector-item_sprite-selector-item"],
      html.ms-theme-dark [class*="selector_list-item"] {
        background-color: #1e293b !important;
        color: #e2e8f0 !important;
        border-color: #334155 !important;
      }
      html.ms-theme-dark [class*="sprite-selector-item_is-selected"],
      html.ms-theme-dark [class*="selector_is-selected"] {
        background-color: #1d4ed8 !important;
        border-color: #60a5fa !important;
      }
      html.ms-theme-dark [class*="sprite-info_sprite-info"] input,
      html.ms-theme-dark [class*="input_input-form"] {
        background-color: #0f172a !important;
        color: #f8fafc !important;
        border-color: #475569 !important;
      }
      html.ms-theme-dark [class*="backpack_backpack-header"],
      html.ms-theme-dark [class*="backpack_backpack-list"] {
        background-color: #1e293b !important;
        color: #e2e8f0 !important;
        border-color: #334155 !important;
      }
      html.ms-theme-dark [class*="modal_modal-content"],
      html.ms-theme-dark [class*="library_library-scroll-grid"] {
        background-color: #0f172a !important;
        color: #e2e8f0 !important;
      }
      html.ms-theme-dark #ms-non-scratch-section {
        border-top-color: #334155;
        color: #e2e8f0;
      }
      html.ms-theme-dark .ms-ns-title,
      html.ms-theme-dark .ms-ns-card-name {
        color: #f8fafc;
      }
      html.ms-theme-dark .ms-ns-card-desc,
      html.ms-theme-dark .ms-ns-gate p {
        color: #94a3b8;
      }
      html.ms-theme-dark .ms-ns-gate,
      html.ms-theme-dark .ms-ns-card,
      html.ms-theme-dark .ms-ns-btn,
      html.ms-theme-dark .ms-ns-tab {
        background-color: #1e293b;
        border-color: #334155;
        color: #e2e8f0;
      }
      html.ms-theme-dark .ms-ns-btn-primary,
      html.ms-theme-dark .ms-ns-tab.active {
        background-color: #4c97ff;
        border-color: #4c97ff;
        color: #ffffff;
      }

      /* Completely Transformed Maker 3D Game Engine Theme (?maker=1) */
      html.ms-maker-mode,
      html.ms-maker-mode body,
      body.ms-maker-mode {
        background: #070b12 !important;
        color: #e2e8f0 !important;
      }
      html.ms-maker-mode [class*="menu-bar_menu-bar_"] {
        display: none !important;
      }
      html.ms-maker-mode [class*="gui_body-wrapper_"] {
        height: 100vh !important;
        top: 0 !important;
        background: #070b12 !important;
      }
      @media (min-width: 900px) {
        html.ms-maker-mode [class*="gui_flex-wrapper_"] {
          flex-direction: row-reverse !important;
        }
      }
      html.ms-maker-mode [class*="gui_stage-and-target-wrapper_"] {
        background: #0b111b !important;
        border-right: 1px solid #1e293b !important;
        padding: 6px 8px !important;
      }
      html.ms-maker-mode [class*="gui_editor-wrapper_"] {
        background: #0d1421 !important;
      }
      html.ms-maker-mode [class*="stage-header_stage-header-wrapper_"] {
        background: #111827 !important;
        border-bottom: 1px solid #1e293b !important;
      }
      html.ms-maker-mode [class*="gui_tab_"] {
        background: #111827 !important;
        color: #94a3b8 !important;
        border-color: #1e293b !important;
        border-radius: 4px 4px 0 0 !important;
      }
      html.ms-maker-mode [class*="gui_tab_"][class*="gui_is-selected_"] {
        background: #0f1c2e !important;
        color: #22d3ee !important;
        box-shadow: inset 0 -2px 0 #06b6d4 !important;
      }
      html.ms-maker-mode .blocklySvg,
      html.ms-maker-mode .blocklyWorkspace {
        background-color: #090f19 !important;
      }
      html.ms-maker-mode .blocklyMainBackground {
        fill: #090f19 !important;
      }
      html.ms-maker-mode .blocklyToolboxDiv {
        background: #0c1320 !important;
        border-right: 1px solid #1e293b !important;
      }
      html.ms-maker-mode .scratchCategoryMenu,
      html.ms-maker-mode .scratchCategoryMenuRow,
      html.ms-maker-mode .scratchCategoryMenuItem {
        background: #0c1320 !important;
      }
      html.ms-maker-mode .scratchCategoryMenuItemLabel {
        color: #cbd5e1 !important;
      }
      html.ms-maker-mode .scratchCategoryMenuItem.categorySelected,
      html.ms-maker-mode .scratchCategoryMenuItem:hover {
        background: #132238 !important;
      }
      html.ms-maker-mode .blocklyFlyoutBackground {
        fill: #0f172a !important;
        fill-opacity: 0.96 !important;
      }
      html.ms-maker-mode .blocklyFlyoutLabelText {
        fill: #67e8f9 !important;
      }
      html.ms-maker-mode [class*="target-pane_target-pane_"],
      html.ms-maker-mode [class*="sprite-selector_sprite-selector_"],
      html.ms-maker-mode [class*="stage-selector_stage-selector_"],
      html.ms-maker-mode [class*="sprite-info_sprite-info_"],
      html.ms-maker-mode [class*="backpack_backpack-header_"] {
        background: #0e1523 !important;
        color: #e2e8f0 !important;
        border-color: #1e293b !important;
        border-radius: 4px !important;
      }
      html.ms-maker-mode [class*="sprite-selector-item_sprite-selector-item_"] {
        background: #152033 !important;
        color: #e2e8f0 !important;
        border-color: #24334d !important;
        border-radius: 4px !important;
      }
      html.ms-maker-mode [class*="sprite-selector-item_is-selected_"] {
        background: #0e7490 !important;
        border-color: #22d3ee !important;
      }
      html.ms-maker-mode [class*="sprite-info_sprite-info_"] input,
      html.ms-maker-mode [class*="input_input-form_"] {
        background: #070b12 !important;
        color: #f8fafc !important;
        border-color: #334155 !important;
        border-radius: 4px !important;
      }
    </style>
    <script>window.MULTISCRATCH_BRIDGE_CONFIG = { apiBase: '/api' };</script>
    <script defer="defer" src="gui.js"></script>
    <script defer="defer" src="/maker-engine.js?v=3.4.0"></script>
    <script defer="defer" src="/collab-bridge.js?v=3.4.0"></script>
  </head>
  <body>
    <script id="scratch-link-extension-script"></script>
  </body>
</html>
`;

export function createXcratchProxyRouter(cacheDir = process.env.XCRATCH_CACHE_DIR || path.join(process.cwd(), '.xcratch-cache')) {
    const resolvedCacheDir = path.resolve(cacheDir);
    fs.mkdirSync(resolvedCacheDir, { recursive: true });

    const inFlight = new Map();
    const router = express.Router();

    router.use((_req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        next();
    });

    router.get(['/', '/index.html'], (req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(CUSTOM_INDEX_HTML);
    });

    async function fetchAndCache(relPath, targetFilePath) {
        const upstreamUrl = new URL(relPath, UPSTREAM_BASE).toString();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 90000);
        try {
            const response = await fetch(upstreamUrl, {
                signal: controller.signal,
                headers: {
                    'User-Agent': 'MultiScratch-XcratchProxy/1.0'
                }
            });
            if (!response.ok) {
                return { status: response.status, buffer: null };
            }
            const arrayBuf = await response.arrayBuffer();
            const buffer = Buffer.from(arrayBuf);
            fs.mkdirSync(path.dirname(targetFilePath), { recursive: true });
            const tmpPath = `${targetFilePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
            fs.writeFileSync(tmpPath, buffer);
            fs.renameSync(tmpPath, targetFilePath);
            return { status: 200, buffer };
        } finally {
            clearTimeout(timer);
        }
    }

    router.get('/*', async (req, res) => {
        try {
            const rawRel = req.path.replace(/^\/+/, '');
            if (!rawRel) {
                res.setHeader('Content-Type', 'text/html; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                return res.send(CUSTOM_INDEX_HTML);
            }

            const decodedRel = decodeURIComponent(rawRel);
            const resolvedPath = path.resolve(resolvedCacheDir, decodedRel);
            if (!resolvedPath.startsWith(resolvedCacheDir + path.sep)) {
                return res.status(403).send('Forbidden');
            }

            if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
                res.setHeader('Content-Type', getMimeType(resolvedPath));
                res.setHeader('Cache-Control', 'public, max-age=86400');
                return res.sendFile(resolvedPath);
            }

            const normalizedRel = decodedRel.replace(/\\/g, '/');
            let promise = inFlight.get(normalizedRel);
            if (!promise) {
                promise = fetchAndCache(normalizedRel, resolvedPath).finally(() => {
                    inFlight.delete(normalizedRel);
                });
                inFlight.set(normalizedRel, promise);
            }

            const result = await promise;
            if (result.status !== 200 || !result.buffer) {
                return res.status(result.status || 502).send('Upstream asset unavailable');
            }

            res.setHeader('Content-Type', getMimeType(resolvedPath));
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.send(result.buffer);
        } catch (err) {
            return res.status(502).send(`Xcratch proxy error: ${err.message}`);
        }
    });

    return router;
}
