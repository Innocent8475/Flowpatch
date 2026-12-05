<div align="center">

<img src="public/icons/icon-192.png" width="72" alt="" />

# Flowpatch

**Connect files. Define rules. Find differences. Produce clean data.**

Compare, clean and reconcile CSV and Excel files in your browser. Nothing is uploaded.

[**Open the app →**](https://YOUR-USERNAME.github.io/flowpatch/)

[![Test and deploy](https://github.com/YOUR-USERNAME/flowpatch/actions/workflows/deploy.yml/badge.svg)](https://github.com/YOUR-USERNAME/flowpatch/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)

![Dashboard](docs/screenshots/dashboard.png)

</div>

## Features

- **Import** CSV, TSV, XLSX and XLS, with preview, delimiter, encoding, sheet, header row and cell range
- **Inspect** data in a virtualised table, with column profiling and quality warnings
- **Build** repeatable workflows from 17 operations or 8 templates
- **Compare** on one or more columns, with numeric tolerance and optional approximate matches
- **Review** every change before it reaches the final dataset
- **Export** CSV or multi-sheet XLSX, with history
- **Repeat** with new files, then compare one run with the next
- **Install** as an app that works offline, on desktop or phone
- **Back up** and restore everything as one file

## Screenshots

| Workflow builder | Review changes |
|---|---|
| ![Builder](docs/screenshots/builder.png) | ![Results](docs/screenshots/results.png) |
| **Column profiling** | **Dark theme** |
| ![Profile](docs/screenshots/profile.png) | ![Dark](docs/screenshots/dark.png) |

<p align="center">
  <img src="docs/screenshots/mobile-dashboard.png" width="240" alt="Dashboard on a phone" />
  <img src="docs/screenshots/mobile-results.png" width="240" alt="Results on a phone" />
</p>

## Try it in a minute

Dashboard → **Try the sample** → **Run** → select the changed rows → **Use updated** → **Export**.

To repeat with new files: Sources → ⋯ → **Replace file**, then run the same workflow.

## Run locally

Needs Node 22.12 or newer.

```bash
npm install
npm run dev        # development
npm test           # engine tests
npm run build      # type check and production build into dist/
npm run preview    # serve the build (also tests install and offline)
```

## Deploy to GitHub Pages

1. Create a public repository named `flowpatch`.
2. Fill in the links: `node scripts/set-repo.mjs <your-username>`
3. Push:
   ```bash
   git init -b main
   git add .
   git commit -m "Flowpatch 0.2.0"
   git remote add origin https://github.com/<your-username>/flowpatch.git
   git push -u origin main
   ```
4. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
5. If the first run failed because Pages was not enabled yet, re-run it under **Actions**.

## Install as an app

Open the hosted app, then use **Install** in the header or your browser menu. On iPhone or iPad: Share → **Add to Home Screen**.

## Privacy

Files are parsed, processed and stored in your browser (IndexedDB). There is no server and no analytics. Imported formulas are never executed. Clearing site data removes your work, so download a backup of anything you need.

## Project layout

```
src/engine/      pure TypeScript: parsing, profiling, operations, runner, review, export
src/workers/     runs the engine off the main thread
src/services/    worker client, storage adapter, backup
src/stores/      Pinia store
src/components/  DataTable, Select, dialogs, cards
src/views/       one per screen
tests/           engine tests
```

To add an operation, create one in `src/engine/ops/` (fields + `execute`) and list it in `src/engine/registry.ts`. The builder form, runner and results pick it up.

## Limits

- Data is held in memory. The default file limit is 25 MB.
- "Similar" duplicate matching is capped at 4,000 rows.
- Data stays on one device. There is no sync.

## Built with

Vue 3, TypeScript, Vite, Pinia, Vue Router, Tailwind CSS, TanStack Virtual, Papa Parse, ExcelJS, SheetJS (via [`@e965/xlsx`](https://www.npmjs.com/package/@e965/xlsx), for XLS only), idb, vite-plugin-pwa, [Iconsax](https://iconsax.io) icons, Inter.

## License

[MIT](LICENSE). Dependencies, icons and fonts keep their own licenses.
