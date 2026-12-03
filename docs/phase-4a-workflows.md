# Phase 4A practical workflows

Baseline commit `d3f916bbf5e1190257643578f091754c4586315c` incorporates PRs #17, #18 and #19. The implementation uses the audit’s CAL-01, CAL-03, MAINT-01 and PWA-02 findings. It reuses the existing recurrence engine, equipment service archive, Calendar editing surfaces, stale-write checks, and draft guard. The quantity, individual and group, batch lifecycle, and catalog reconciliation workstreams remain sequenced after incorporation of their prerequisites.

## Calendar

The month keeps its compact Upcoming preview and gains a collapsible Overdue preview. The previews and full views are reachable without adding dock destinations. Overview opens the same overdue and upcoming subpages. The agenda URLs are `#calendar-agenda` and `#calendar-overdue`.

Upcoming groups pending occurrences by date in a 7-, 30-, 90-day or custom window. The complete view applies no per-series count limit and displays 40 rows initially. Completion-based projections are labeled and cannot be completed ahead of their actionable occurrence. Overdue excludes projections and uses the same actionable count as Overview. It offers 90-day navigation, direct access to the oldest overdue window and custom ranges. Calendar history, including ledger entries and service records, stays on the month view. Existing row interactions and the existing date and recurrence editor serve all Calendar views.

## Documented equipment service

A maintenance event can explicitly require a service record. Existing events retain their current classification. The maintenance completion action opens a standalone version of the existing service form for the linked equipment. Use the service notes for work performed and parts used. The form accepts actual service date, hours, cost and notes, using the same service history structure and date and interval rules as equipment maintenance. A historical service predating a later service leaves the later schedule current. There is no inferred interval or financial transaction.

The transaction validates the expected occurrence and equipment snapshots, writes service history, updates the equipment schedule where applicable and writes the linked Calendar completion. The completion keeps the service record ID across recurrence edits and equipment relinking. Same-day linked history is represented by one Calendar row, with the service still available in equipment history. A documented completion is protected from ordinary reopen. Correcting an erroneous documented service is outside this workstream, and scheduled equipment reminders continue to use their existing workflow.

No IndexedDB store or index changes. JSON exports use schema 12 so older builds reject files with service links rather than accepting unsupported semantics. The current application accepts earlier supported backups, including schema 11. Validation checks link uniqueness, validity, service date and equipment identity. Existing recovery, backup and committed-snapshot mechanisms are retained.

## Build information

Settings shows the package version, a short Git commit and UTC build date, and the app’s existing update-ready signal. Vite puts the metadata into the offline application bundle. Builds outside a Git checkout display an unknown revision. The app retains its base path and normal service worker process.

## Verification

- Final verification passed 56 unit tests and all 52 Chromium Playwright tests. The browser suite covered narrow and desktop viewports, both themes, offline overdue completion, repeat occurrences, backup restoration, cross-tab conflicts and an update from the actual Phase 3 production build.
- Strict TypeScript and unused-code checks, the production build, and Git whitespace checks passed. Vite reports its existing main-chunk advisory. Workbox generated 15 precache entries totaling 728.37 KiB.
- Chromium showed the compiled Settings build ID after an offline reload. The screenshots show the tested implementation commit `dcb2bf855d8a`.

- Baseline clean install, 54 unit tests, 50 Chromium Playwright tests and production build passed.
- The unchanged lockfile reports four documented Moderate build-chain findings, zero High or Critical findings, and zero production findings.
- WebKit could not launch on this host because its GTK, Graphene, HarfBuzz ICU, Manette, Hyphen and GLES libraries are absent. Physical iPhone verification is pending.

### Physical iPhone PWA checklist

Install from Safari. Launch while offline and open the agenda and overdue views. Confirm the month controls still work and the five dock destinations are present. Check date entry, keyboard access, scroll position and safe-area spacing. Swipe a recurring row and confirm the action scope. Record a synthetic service, reject a draft discard, then reopen and verify persisted service history. Export a backup to Files, restore it in an isolated instance, and verify service and Calendar consistency. Apply an update with a draft present and confirm the choice to continue editing. The later milestones should extend this checklist for group expansion, individual editing, batch creation, multi-selection and batch sales.

### Interface evidence

- [Upcoming agenda in dark mode](phase-4a/upcoming-dark-mobile.png)
- [Overdue agenda after completing one occurrence offline](phase-4a/overdue-mobile.png)
- [Standalone documented-service form](phase-4a/documented-service-mobile.png)
- [Settings build information after offline reload](phase-4a/settings-build-offline-dark.png)
