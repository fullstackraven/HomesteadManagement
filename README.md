# Homestead Management

Property & farm management.

Homestead Management is a private, single-user inventory, transaction, Calendar and livestock PWA. It starts with 674 unreviewed inventory entries in 21 categories. Ownership, costs, quantities, service schedules and notes are entered by the user. The app stores inventory in IndexedDB on the current browser or installed web app. The static host serves the app files.

## Use the app

- **Inventory** opens first. Check an item to mark it Owned and uncheck it to mark it Needed. Use **New List** to create a category or **Add Item** inside an expanded list to enter equipment with just a name, priority, status and optional quantity. Choose **Edit** to reorder active lists by their handles. With a handle focused, press Space, use the arrow keys, then press Space to drop. Choose **Done** to save or **Cancel** to discard the draft. Filters and expanded lists return when you leave Edit. The list’s three-dot menu handles renaming, archiving and safe removal. Swipe left on a list header to reveal Archive and Delete. Archive can be reversed by showing archived categories and choosing Restore. Deleting an empty list requires confirmation, and populated lists require an equipment destination. Tap an equipment name for full details, purchase planning or merging. Search covers names, categories, brands, models, locations and notes.
- **Overview** summarizes Inventory coverage and status, current-year recorded spending, outstanding purchase estimates and actionable Calendar dates. The Calendar preview gives overdue events first, then today and the following 30 days. Completed events, historical purchases and tentative projections do not count toward Calendar attention. A completion-based schedule counts only its current due occurrence. Select a metric or preview item to open the corresponding page, filter or event.
- **Transactions** has **Planned**, **Purchases**, and **Sales** views. Use **Add** to plan future stock, record an actual purchase, or record a sale. Historical reporting defaults to the current local year, with monthly, prior-year, and all-time options. Plans stay visible regardless of period. Net expenditure subtracts known sales revenue from known purchase spending. The interface marks incomplete records separately.
- **Sales** can link to an inventory item or stand alone. Enter a unit price and quantity to calculate the proceeds. Choose whether to reduce current stock. Historical sales often need no current adjustment. Correcting an adjusted transaction applies the difference to today's stock. Deletion can reverse the adjustment explicitly. Restore the item or resolve a stock or life-cycle conflict before retrying a reversal.
- **Inventory types** separate equipment, supplies, and livestock from their categories. Existing items keep their fields and default to Equipment & assets. Supplies can track a stock unit and replenishment threshold. Readiness coverage includes applicable equipment and supplies. Livestock has separate entry and animal counts.
- **Livestock** is available from Inventory actions with **Add livestock**, which reuses or creates the Livestock category. Choose Individual or Group, then open the saved animal to record health, weight, breeding, or life-cycle activity. Stock adjustments are optional on nonfinancial history records. Purchases and sales use the Transactions ledgers. Enter any treatment quantities, withdrawal dates and delivery estimates manually. Linked Calendar care can use existing recurrence options, and an appointment completion can also create one health record on its actual date. Use **Review livestock schedules** after an individual leaves to cancel any outstanding care.
- **Calendar** opens at the local date. Select a day for its agenda, filter by event type, or check the chronological Upcoming list. **New Event** adds a standalone or equipment-linked task. **Schedule maintenance** sets an equipment record’s next service date directly.
- **Settings** controls appearance, inventory preferences, backups and recovery. Archiving a category hides its checklist grouping by default. Its equipment keeps its individual statuses and continues to count while active.

Overview and Inventory count every non-archived, applicable inventory record, including livestock. This excludes Not Applicable records from the Active count. An applicable historical livestock record can still count as one entry after the animal leaves. Only currently owned, active livestock with a positive quantity count as owned entries or contribute to the animal and species totals. A flock is one entry, regardless of its population. Equipment coverage divides owned equipment and supply entries by all active applicable equipment and supply entries. An item's priority and status are independent. Purchase estimates use the estimated unit cost times the difference between desired and owned quantity. When desired quantity is blank, the estimate represents one potential unit. Replacement estimates use known owned quantities and known replacement unit costs. Unknown inputs are identified separately. Monetary fields are in USD.

### Organize livestock

Expand **Livestock** and choose **Add subcategory** to create an empty group. Subcategories are independent of species and tracking method. Use a group's menu to add livestock, rename, move it up or down, or delete it and reassign its animals. You can also create or select a subcategory in the animal editor or move an existing animal through its menu. Assignments are optional.

**Show inactive livestock** reveals departed animals and remembers your choice. Searches use animal and subcategory names and temporarily reveal collapsed matches. Backup version 9 includes subcategories, assignments and display preferences. Older backups retain livestock as uncategorized. Inventory CSV exports include subcategory names.

## Transactions and purchase planning

Actual spending adds known transaction totals for the selected month, year or all time. Planned spending uses estimated unit costs and outstanding quantities across all plans. Both totals use integer cents. Replacement values are separate. Incomplete legacy transactions preserve their known dates and prices and are excluded from known spending totals until you supply missing quantities or prices in the Purchases view.

For owned equipment, choose **Record spending only** when the purchase is already included in current stock. Choose **Add purchased units to inventory** for additional stock. Partial purchases leave the remaining quantity planned. Editing or deleting a transaction leaves inventory quantity alone unless you explicitly reconcile it. Transaction history remains visible after equipment is archived, merged or deleted.

The ledger drives Calendar purchase events and equipment’s latest dated purchase summary. Editing a dated purchase in equipment details updates the latest linked transaction. Entering a date for the first time creates an incomplete transaction with unknown quantity. Use Purchases to remove a dated transaction or complete its financial details.

## Calendar and history

Calendar derives purchases, sales, and livestock history from their source records and service events from equipment schedules and service records. Expected deliveries and linked livestock care also appear as actionable events. Date corrections move the matching Calendar entry, and deleting a transaction removes that entry. Completing a scheduled equipment service records its date, cost, hours and notes in service history and advances the next service by the equipment’s interval. Legacy service dates appear without invented details.

Manual events can repeat weekly, monthly, quarterly, semiannually, annually, or at a custom day or month interval. Set an optional last date or occurrence count. The Calendar generates dates as you browse, and Upcoming shows a limited selection without storing future occurrence rows.

- **Scheduled date** is the default. Dates stay anchored to the start of the series, even when tasks are completed early, late, or left open. Month-based rules use the last valid day in shorter months and return to the original day when possible.
- **Actual completion date** has one confirmed pending occurrence. Later dates are projections. Record the actual completion date, including a past date, to advance the schedule. You can correct a recorded date. Corrections preserve subsequent completion records and must keep the history in order. Equipment service intervals use independent projections from the current next service date.
- **Edit event** can update one occurrence, split the schedule at that event, or update the whole series. Completed occurrences retain their event details and dates. Overrides and exclusions follow occurrence positions when a rule changes. A moved occurrence retains its chosen date as long as its position remains in the schedule.
- **Delete event** can exclude one occurrence, end the schedule from that occurrence onward, or discontinue the whole series after confirmation. Completed history is retained. Use **Skip occurrence** when you want the skipped task to remain visible on its date.

Manual tasks with an optional equipment link remain independent of the equipment service schedule.

Archiving equipment hides pending linked maintenance and retains history. Merging equipment reassigns calendar and history links. Deleting equipment drops its derived next service date. Manual events and historical records keep their dates and equipment name with the link removed.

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
- **Import and export** — `src/backup.ts` validates the schema version, required fields and record relationships before transactional replacement. Restore default catalog adds missing entries while preserving current edits. Version 11 includes universal subcategories and sports catalog reconciliation alongside the Seasonal Planner, livestock subcategories, sales, typed inventory and livestock records alongside the purchase ledger and recurring Calendar series. Versions 1–10 remain importable. IndexedDB versions 6–9 add sales, item types, livestock and subcategories without recreating the database. Backups and recovery snapshots include all local ledgers and histories. The upgrade carries forward dated equipment purchases and earlier history, with unknown quantities retained as incomplete. The upgrade keeps pending existing events as independent roots and completed legacy events as history. It preserves the old completion-based behavior for legacy Maintenance schedules. Legacy records have no reliable series links, so the upgrade does not group them by title. Version 2 and later purchase plans are preserved.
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

## Seasonal Planner

Open **Calendar → Seasonal Planner**, use the Overview shortcut, or navigate to `#seasonal-planner`. The guide works offline. External reference pages require a connection.

The 240 original recommendations cover 12 seasonal periods and 12 activity areas. Their seasonal organization is inspired by Ann Larkin Hansen’s *The Backyard Homestead Seasonal Planner*. Content was written independently. `src/seasonal/guidanceRows.ts` stores original text and stable IDs. `guidance.ts` resolves source keys to specific Extension, USDA NRCS, and National Center for Home Food Preservation pages. Reference-backed entries use those articles for crop timing, animal care, equipment safety, habitat, and safe preservation principles. Local observation, organization, and planning prompts can be unlinked. When changing content, retain existing IDs, verify article relevance, check the season and classification, and increment the library version when publishing a content revision.

The seasonal year begins December 1 of the previous calendar year and ends November 30 of the named year. The estimated period uses local calendar dates and bounded offsets around regional spring and fall frost profiles. These approximate, temperate Northern Hemisphere presets are planning aids. Enter local recurring frost dates as MM-DD, override the current period manually, or temporarily browse all areas regardless of the enabled-area settings.

Calendar events are created only when you save the existing Calendar form. Linked Calendar occurrences supply scheduled and completed statuses. An open scheduled activity is managed in Calendar. Manual completion, skip, and restoration apply only to the viewed seasonal year. Deleting an open Calendar event returns its activity to Not started unless a manual state exists. Existing recurring Calendar behavior governs future occurrences.

Backup schema 10 stores Seasonal Planner preferences, custom tasks, hidden recommendations, personal notes, annual states, and links from Calendar events. The bundled guidance is versioned separately. IndexedDB stores planner data alongside existing application metadata, and older backups open with an empty personal planner. Recovery snapshots are upgraded without altering inventory. Missing custom-task inventory links are cleared during import. Unknown recommendation IDs can be restored for future library compatibility.

The Penn State equipment and honey-bee pages appeared in indexed results, but direct requests during development returned HTTP 403. Those citations were checked against indexed excerpts and available previews. Local recommendations without a specific source are observational or organizational prompts.
