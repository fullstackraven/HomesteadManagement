# Homestead Management

Homestead Management is a private, single-user equipment checklist and maintenance PWA. It starts with 528 unreviewed equipment entries in 20 categories. Ownership, costs, quantities, service schedules and notes are entered by the user. The app stores inventory in IndexedDB on the current browser or installed web app. The static host serves the app files.

## Use the app

- **Inventory** opens first. Check an item to mark it Owned and uncheck it to mark it Needed. Use **New List** to create a category or **Add Item** inside an expanded list to enter equipment with just a name, priority, status and optional quantity. The list’s three-dot menu handles renaming, reordering, archiving and safe removal. Tap an equipment name for full details, purchase planning or merging. Search covers names, categories, brands, models, locations and notes.
- **Overview** summarizes coverage, ownership, known costs and service dates. The maintenance preview shows up to five records, with any remainder behind a disclosure. Recommended Equipment starts collapsed and can be disabled.
- **Purchases** shows items explicitly added with **Add Purchase** or through equipment details. You can plan more units of an item you already own. Checking or unchecking inventory leaves its purchase plan unchanged. Pinned items appear first in their priority groups. Recording a purchase sets ownership, date, unit price and total quantity owned. A partial purchase stays planned when you enter a total below the desired quantity. Removing a plan preserves the equipment and ownership.
- **Settings** controls appearance, inventory visibility, categories, backups and recovery. Archiving a category hides its checklist grouping by default. Its equipment keeps its individual statuses and continues to count while active.

Coverage divides owned items by active applicable items. An item's priority and status are independent. Purchase estimates use the estimated unit cost times the difference between desired and owned quantity. When desired quantity is blank, the estimate represents one potential unit. Replacement estimates use known owned quantities and known replacement unit costs. Unknown inputs are identified separately. Monetary fields are in USD.

## Install on iPhone

1. Open the published application in Safari.
2. Tap Share, choose **Add to Home Screen**, enable **Open as Web App** if shown and tap **Add**.
3. Open Homestead from the Home Screen while connected so it can finish caching the application. Reopen it there for day-to-day use.
4. If you already kept inventory in Safari and it does not appear in the installed app, export a backup in Safari and import it from the Home Screen app.

The installed app can open, edit inventory, record purchases and service, and export backups offline after caching. A release prompts for an update after its assets are ready. Save any active equipment edit before applying the update.

## Back up and restore

1. In **Settings → Data management**, choose **Export JSON backup**. A file named like `HomesteadManagement-Backup-2026-11-28.json` downloads.
2. Find it in Safari Downloads or Files. Save or move it to a folder you own, such as iCloud Drive if enabled. The app records when it starts the export. Check Files to confirm where the browser saved it.
3. To restore, choose **Import JSON backup** and select the file. Review equipment, category and service counts before choosing **Replace current inventory**.
4. After replacement, **Download recovery snapshot** exports the pre-import inventory retained in IndexedDB. Keep external copies because that same storage can be cleared or evicted.

JSON is the complete portable backup. CSV and clipboard exports support reference and shopping lists. Removing browser data, uninstalling where the operating system clears that app’s data, storage eviction and device loss can remove local records. Persistent storage is requested where browser policies allow it. Inventory stays local, including when using GitHub Pages. Keep personal exports out of Git and issue attachments.

## Develop and test

Use Node.js 22 and npm.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npm run e2e
```

Open the URL printed by Vite at `/HomesteadManagement/`. The Playwright suite serves the production build under the same base path and takes viewport screenshots in `test-results/`. Set `HOMESTEAD_CHROMIUM` to use a system Chromium executable. For a manual production preview, run `npm run preview`.

## Architecture

- **UI and navigation** — React, TypeScript, Vite, Lucide and CSS variables. Hash destinations keep direct links and refreshes compatible with the static host.
- **Persistence** — Dexie wraps versioned IndexedDB tables for items, categories, service entries, metadata and the latest recovery snapshot. Related updates run in transactions. The first initialization seeds once. Catalog updates use stable IDs and require an explicit versioned migration or a user action.
- **Catalog and business rules** — `src/catalog.ts` holds distinct named entries by category and priority. IDs use immutable category, priority and entry positions. Append entries to a group to preserve existing IDs. `src/model.ts` handles coverage, purchase totals and calendar scheduling.
- **Import and export** — `src/backup.ts` validates the schema version, required fields and record relationships before transactional replacement. Restore default catalog adds missing entries while preserving current edits. Version 2 backups include purchase intent. Version 1 backups and IndexedDB records, including recovery snapshots, retain their existing data and start with no purchase plans. Use Add Purchase to deliberately add any items you still plan to buy.
- **Offline** — Vite PWA generates the manifest and a Workbox service worker under the project scope. The worker precaches the app shell and static assets. IndexedDB remains the inventory source. Future features can add routes and Dexie tables through new schema versions.

## GitHub Pages

The target repository is `fullstackraven/HomesteadManagement` on branch `main`, with GitHub Pages set to **GitHub Actions** in **Settings → Pages**. The source may be public. Use an empty repository when publishing this initial history.

The workflow runs unit tests, builds with strict TypeScript checking, runs Chromium Playwright tests, uploads the build, deploys the `github-pages` environment and checks the public shell, manifest and worker. Pull requests run verification. The manifest, worker and assets all use `/HomesteadManagement/`. Valid direct page URLs include `/HomesteadManagement/#inventory`, `#overview`, `#purchases` and `#settings`.

If the repository already exists and you have push access, you can publish this checkout with:

```sh
git remote add origin https://github.com/fullstackraven/HomesteadManagement.git
git push -u origin main
```

Choose **GitHub Actions** as the Pages source and rerun the workflow from **Actions** if it started before Pages was enabled.

After deployment, open the application and refresh directly on each destination. In a fresh browser, wait for the service worker to activate, switch offline and reload. Verify home-screen installation separately on an iPhone.
