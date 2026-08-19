# Portfolio

[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Konva](https://img.shields.io/badge/Konva-canvas_editor-0D83CD)](https://konvajs.org)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-green.svg)](LICENSE)

**English** · [简体中文](README.zh-CN.md)

A modular, self-hostable portfolio site with a built-in visual canvas editor. Every
module is a free-form canvas you can arrange by dragging — and all of your personal
content lives in three JSON files, completely separate from the code.

**Demo:** see [Deployment](#deployment) below — this is a static site, so any static
host works.

## Why this exists

Most portfolio templates make you edit React components to change your own content.
This one doesn't. You edit your content **in the browser**, by dragging things around,
then export three JSON files and commit them. The `/src` directory stays untouched.

## Features

**Editing**
- Keyboard shortcuts for everything: undo/redo, copy/paste/duplicate, select all,
  arrow-key nudging (1px, or 10px with Shift), `Ctrl+S` to export — press `?` for
  the full list. All of them stand down automatically while you are typing in a
  text field
- Free-form canvas per module — drag, resize, and layer text and image elements
- Smart alignment guides with real snapping, on both move **and** resize
- Undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`) with a 50-step history
- Multi-select via `Shift`-click or marquee drag; move or delete a whole group at once
- Built-in image cropper: circle, square, rectangle, or free-form polygon, plus rotation
- Owner/visitor mode split — visitors get a read-only view with no editing UI at all

**Media**
- Automatic image compression with WebP output where supported, JPEG/PNG fallback
- Per-purpose size budgets (avatars compress harder than full-width canvas images)
- Before/after feedback so compression is never a black box (`3.2MB → 420KB`)
- Animated GIFs actually animate on the canvas (decoded frame by frame — see
  [Known limitations](#known-limitations))

**Presentation**
- Backgrounds: theme-following, solid colour, image, six code-generated animated presets, an
  uploaded video/GIF, or a photo searched from Unsplash
  (see [Unsplash integration](#unsplash-integration))
- Unsplash wallpapers load at **your screen's actual resolution** — the URL is
  built from `urls.raw` at a bucketed width (1280/1920/2560/3840) chosen from
  `innerWidth × devicePixelRatio`, so a 4K monitor no longer gets a 1080px image
  stretched 2.4×. Bucketed rather than exact, so CDN caching still works
- **Favourite wallpapers** you like and reuse them later, without searching again.
  Stored locally *and* exported with your config, so they survive a new machine
- **Adjustable module transparency** with a frosted-glass backdrop, so the
  background shows through the cards. Text and borders stay fully opaque, and
  there is a hard readability floor (30%)
- Animated backgrounds respect `prefers-reduced-motion` and pause when the tab is hidden
- Responsive across phone / tablet / desktop by scaling each canvas proportionally
  rather than re-flowing individual elements. Phones get a plain vertical stack
  instead of the grid — simpler and impossible to get wrong
- **Dark mode**, three-state (system / light / dark), with no flash of white on
  reload. Every colour comes from one set of semantic CSS tokens; contrast ratios
  are computed, not eyeballed (see `src/contrast.ts`)
- Accessible by default: visible focus rings, focus trapping and restoration in
  dialogs, `prefers-reduced-motion` support, and a screen-reader text alternative
  for canvas content — which is otherwise an opaque bitmap to assistive tech and
  search engines alike

**Resilience**
- A top-level error boundary, so a component crash shows a real page with a
  refresh button instead of a blank screen
- Config files are validated and repaired on load: missing fields get defaults,
  one broken module is skipped rather than taking down the other six, and a
  totally unparseable file falls back to built-in defaults with a console warning
- `layout.json` carries a `version` field with a migration path for older files

## Tech stack

| | |
|---|---|
| Framework | React 18.3 + TypeScript (`strict`) |
| Build | Vite 8 |
| Styling | Tailwind CSS 4 |
| Canvas | Konva.js + react-konva |
| Grid layout | react-grid-layout (`Responsive` + `WidthProvider`) |
| Lint | oxlint |
| Backend | **None** — fully static |

## Getting started

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>.

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run oxlint |

## Unsplash integration

Edit mode → **🎨 更换背景** → **图库** lets you search Unsplash and use any
photo as the site background. This is optional: **without a key everything else
still works**, the panel still opens, and the search area simply explains how to
get one.

### Setting up your own key

1. Register a free application at <https://unsplash.com/developers>.
2. Copy its **Access Key** (not the Secret Key).
3. Create `.env.local` in the project root:
   ```
   VITE_UNSPLASH_ACCESS_KEY=your_access_key_here
   ```
4. Restart `npm run dev`.

`.env.local` is gitignored — never commit a real key. A template lives in
`.env.example`.

> Note that `VITE_`-prefixed variables are inlined into the client bundle, so the
> Access Key is visible to anyone who opens your site. That is fine: Unsplash
> Access Keys are designed as public client identifiers (read-only access to
> public photos, rate-limited per application). **Never** put a Secret Key in a
> `VITE_` variable.

### Attribution rules you must not remove

Unsplash's API terms are strict, and violating them gets applications banned.
This project already implements all of them, but if you modify the code, keep
them intact:

| Rule | How it is implemented |
|---|---|
| Photos must be hotlinked to the URLs Unsplash returns — never downloaded, re-hosted, or converted to base64 | `background.value` stores the remote `urls.regular`; this path deliberately skips the compression pipeline used by uploaded images |
| Ping `links.download_location` whenever a photo is used | `trackDownload()` in `src/unsplash.ts`, called on selection |
| Credit must link to **both** the photographer and Unsplash | `src/components/UnsplashAttribution.tsx` renders `Photo by <name> on Unsplash` with two links, in **both** owner and visitor mode |
| Both links must carry `utm_source` / `utm_medium` | `withUtm()` in `src/unsplash.ts` |

The free tier allows **50 requests per hour**, which is why search input is
debounced by 500 ms and results are cached in memory per keyword and page.

## Customising it after forking

You only ever need to touch the three files in `/config`:

| File | Contains |
|---|---|
| `config/profile.json` | Your name, headline, contact details, site background |
| `config/content.json` | Projects, education, work experience |
| `config/layout.json` | Where each module sits on the grid, and how big it is |

There are two ways to edit them:

**In the browser (recommended).** During local development, open <http://localhost:5173/edit>.
In production, use the gear button to enter `/edit`; Nginx Basic Auth protects that route before
the owner editor loads. Drag elements around, edit text, swap images, change the background. Each module
has its own **保存 (Save)** button. **保存并退出 (Save and exit)** stores a local preview
draft first; its optional three-file download checkbox is off by default. For a real release,
tick it (or use **导出 / Export**), replace the files in `/config`, commit, and deploy.

> A local preview draft affects only this browser. Writing files back to disk is deliberately
> left as a manual step — this is a static site with no backend, so the browser cannot (and
> should not) write into your repository.

**By hand.** The JSON files are small and readable; editing them directly works fine,
and is often quicker for a first pass right after forking.

For production, configure Nginx Basic Auth for `/edit` as described in
[docs/DEPLOY.md](docs/DEPLOY.md). The frontend never stores the editor password.

## Deployment

`npm run build` produces a fully static `dist/` directory. Deploy it anywhere that
serves static files — GitHub Pages, Netlify, Vercel, Cloudflare Pages, or your own
nginx. No server-side runtime is required.

If you deploy under a sub-path (e.g. GitHub Pages project sites), pass the base
path at build time — no code change needed:

```bash
BASE_PATH=/your-repo-name/ npm run build
```

Full instructions — nginx config, cache headers, HTTPS, and the two things you
**must** do after deploying — are in [docs/DEPLOY.md](docs/DEPLOY.md) (written in
Chinese). A manual verification checklist lives in
[docs/MANUAL_TEST_CHECKLIST.md](docs/MANUAL_TEST_CHECKLIST.md).

## Known limitations

These are deliberate trade-offs, documented rather than hidden:

- **`/edit` protection is deployment-owned.** The local development server does not show a
  password prompt; production must configure Nginx Basic Auth as documented in
  [docs/DEPLOY.md](docs/DEPLOY.md). Even after authentication, changes must be exported and
  manually committed because a static site cannot write to its own repository.
- **Animated GIF playback needs `ImageDecoder`** (WebCodecs), currently Chromium-only.
  Elsewhere GIFs fall back to a static first frame. The usual `<img>` + `drawImage`
  approach does not work: `drawImage` always returns frame 1 even while the `<img>`
  visibly animates.
- **Images are embedded as base64** in the JSON, so heavy use of large images will grow
  your config files and may hit the browser's `localStorage` quota.
- **Video/GIF backgrounds are not transcoded**, only size-capped at 20 MB.
- **Tablet and phone grid layouts are derived from the desktop layout**, not separately
  editable — editing the grid is a desktop-first task by design.

A fuller status write-up lives in [PROJECT_STATUS.md](PROJECT_STATUS.md).

## License

**The source code is licensed under the [Apache License 2.0](LICENSE).**
Copyright 2026 Baiwen Zhao.

### Code vs. personal content — please read before you fork

The Apache license covers **code only**. It does not, and cannot, grant you rights to
my personal information, my writing about my own work, or photographs of me. Those two
things live in the same repository but are licensed very differently:

| What | License |
| --- | --- |
| Everything under `src/`, `public/`, build config, docs | Apache License 2.0 — use it, modify it, ship it commercially |
| Everything under `config/` — `profile.json`, `content.json`, and the personal data inside them: my name, bio, contact details, education and work history, project descriptions | **All rights reserved.** Not covered by the Apache license |
| All personal photographs, avatars, and project screenshots — including images embedded as base64 inside the `config/` JSON files, and any image files under `public/` | **All rights reserved.** Not covered by the Apache license |

If you fork this project, **replace the contents of `config/` with your own** before
you publish anything. The three JSON files are designed to make exactly that easy —
see [Customising it after forking](#customising-it-after-forking). Reusing my
personal content or my photos on a site of your own is not permitted by the Apache
license and is not something I'm granting here.

Third-party dependencies keep their own licenses; see `package.json` and the
`node_modules` metadata for details.

### What Apache 2.0 asks of you when you modify the code

Apache 2.0 is permissive, but unlike MIT it has two obligations that are easy to miss:

1. **Mark the files you change.** Section 4(b) requires that modified files carry
   prominent notices stating that you changed them. In practice: add a short line at
   the top of any source file you modify, for example
   `// Modified 2026 by <your name>: <one-line summary of the change>`.
2. **Keep the notices you received.** Section 4(a) and 4(d) require you to retain the
   `LICENSE` file, all existing copyright, patent, trademark, and attribution notices
   in the source, and — if a `NOTICE` file is present — to carry its attribution text
   forward into your distribution. This project currently ships **no `NOTICE` file**;
   if one is added later, that requirement kicks in for it too.

Neither obligation stops you from using this commercially or keeping your own changes
closed-source.
