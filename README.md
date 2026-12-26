# ContextGuard

Unofficial, local-first Chrome Manifest V3 browser extension for ChatGPT context awareness.

> **Foundation Phase 1:** Conversation extraction, private backend access, DOM observation, token estimation, and the product dashboard are **not implemented yet**.

## Prerequisites

- **Node.js** `24.x` (verified with `v24.22.3`)
- **npm** `11.x` (verified with `11.19.1`)
- **Google Chrome** (for loading the unpacked Manifest V3 extension)

## Setup

```bash
npm install
```

## Scripts

- `npm run build` — Build the MV3 extension into `dist/` (`background.js`, self-contained classic IIFE `content.js`, and `manifest.json`).
- `npm run typecheck` — Run strict TypeScript typechecking (`tsc --noEmit`).
- `npm run lint` — Run ESLint across project TypeScript files.
- `npm run format:check` — Verify Prettier formatting.
- `npm test` — Run Vitest unit tests.

## Loading in Chrome (Unpacked Extension)

1. Run `npm run build` to generate `dist/`.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select `D:\contextguard\dist`.

## Current Temporary Diagnostic Behavior

When loaded on `https://chatgpt.com`:

- The content script (`content.js`) verifies the origin is `https://chatgpt.com`, sends a harmless `CONTEXTGUARD_PING` message to the background service worker (`background.js`), and renders a small temporary pill in the bottom-left corner:
  `ContextGuard v0.1.0 (temp) · SW ready · Extraction: off`
- The diagnostic does **not** obstruct the composer, read conversation text, access account details, or make any network requests.
- It will not appear on unrelated websites.
