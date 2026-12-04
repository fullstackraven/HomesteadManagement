# Phase 4E: Inventory reconciliation, locations and organization

## Starting point and scope

Starting main is `7c78f97` (PR #24 merged). Phases 1–3 and 4A–4D are incorporated. Baseline verification passed 68 unit tests, 55 Chromium tests, strict TypeScript/unused-code checking and production build. The committed lockfile installed cleanly using a writable temporary cache. No dependency, workflow, dock or Calendar changes are introduced. All data used for verification is synthetic.

## Existing architecture and decisions

Inventory entries, individually tracked members and groups retain their existing identities. Parent categories and optional subcategories are unchanged. Financial records remain authoritative ledger entries; a shared transaction is not replicated for individual recipients. Locations extend the existing free-text field rather than replacing it or reorganizing categories.

Reusable locations are a small optional registry `{id, name}` in the existing metadata record. Assigned items carry an optional `locationId` and their existing display string. Rename and removal update all affected strings and references atomically. Names must be unique after trimming and case folding. No new IndexedDB table or database version is required. This avoids manufacturing relationships for old free-text locations: existing text stays unassigned until an explicit item or batch save selects a registered name.

Assignments work on ordinary items, containers and individual units. Existing batch creation and selected batch actions offer location selection. Location changes never alter quantities, lifecycle status, money, category placement or origin relationships. Removing an assigned location requires explicit reassignment or clearing, a reviewed list of affected records, confirmation and current record snapshots. Stale assignments reject the entire operation.

## Catalog and duplicate audit

The audit scans all 674 built-in entries, including all 146 sports entries. It found zero collisions under the implemented exact/normalized-name and small explicit synonym rules. This is a software name audit, not proof that every possible functional overlap is absent. Hunting versus recreational firearms, deer versus ladder stands, specialized versus general protective gear and workshop versus precision tools remain ambiguous or meaningfully distinct. They are not automatically combined.

The review page groups possible normalized-name and known-synonym overlaps, shows category, custom/default status, archived/Not Applicable state and serials, and links to the actual records. Distinct group members, individual livestock, group containers and sets with distinct known serial numbers are excluded from automatic name suggestions. A matching name is never treated as proof of shared physical identity. Existing archived/excluded equivalents and missing-default suppression are visible for review. No catalog name, stable ID, deletion marker or personal record changes automatically.

## Merge preview and integrity

Merge is a standalone, draft-protected workflow for compatible standalone equipment and supplies. Individual animals, members and group containers cannot be merged. Separate units may instead remain independent or use the existing individual-group workflow.

The preview includes source/destination identity, tracking modes, quantities, notes, placement, conflicting fields, purchase/sale/service histories, Calendar associations, all retained values, and resulting coverage/entry counts. Quantity has no default decision. Users must keep one count or explicitly confirm that counts represent separate physical units before adding them. Unknown counts cannot be summed; incompatible measurement units cannot be silently converted. Conflicting values require a choice. Notes are retained together. Known quantity determines ownership for quantity-tracked entries.

Both record snapshots are frozen when the preview opens; parent-profile refreshes cannot replace the reviewed source. Both snapshots and related histories are checked in the same write transaction. A changed or removed item, import/reset replacement, changed history or invalid placement rejects the save without discarding the preview. The source remains archived with its stable identity. Purchase/service/Calendar associations move according to the established merge policy. Existing stock-adjusted sales keep their historical names and proceeds but are detached, so their stock effects cannot be replayed against the surviving record. Financial totals do not change. Purchase summaries remain ledger-derived. No individual history is converted into a fabricated aggregate history.

## Explicit catalog restoration

Settings now opens a preview instead of immediately restoring every original default. Missing defaults and intentionally deleted defaults are separate scopes. Individual selections are explicit; bulk selection excludes possible equivalents and archived parents. Warnings identify archived or excluded equivalents. Deletion markers are cleared only for selected restored items. Existing modified, renamed or archived entries remain intact.

Sports defaults follow the same rules as original defaults. An established same-name custom parent is reused for newly restored entries, retaining its identity. Missing parent containers required by selected entries are previewed and created at the end of the configured order. Missing default categories and subcategories can also be restored separately without restoring items. Existing renamed containers keep their IDs and names. An equivalent custom subcategory keeps its identity rather than creating a same-name duplicate. Restoring an empty subcategory never reassigns direct parent-list items. Archived parents must be deliberately restored through the established category controls first.

Restoration verifies its reviewed inventory/container state transactionally. An intervening change rejects the preview. It does not reset personal fields, restore archived items, reassign existing entries or clear unrelated tombstones. Normal startup reconciliation is unchanged.

## Search and filtering

Inventory search adds serials, identifiers, tracking methods, species/breed, purpose/status, origin/current group and locations. Internal UUID matching is exact, preventing a short name fragment such as `02` from selecting unrelated animals whose UUID happens to contain those digits. External tags and serials remain substring-searchable.

A collapsed additional-filter section provides type, tracking method, location, minimum known quantity, current/origin group and relevant livestock filters. Active-filter counts and reset remain visible. Search or advanced filtering reveals relevant groups temporarily without persisting changed expansion preferences. Direct parent-list items remain direct. Matching individuals are accessible in a separate bounded result list (30 initially, incremental expansion), not permanently expanded within category lists. This intentionally updates the former browser assertion that individual records were entirely absent during search; it still asserts they are not duplicated in category rows.

An indexed lookup shared by a committed data object avoids repeated name scans. A local synthetic benchmark searched 5,674 records in approximately 8–18 ms across two first-pass runs (111 matching serial fragments). This measures the selector only, not native-device rendering or a performance guarantee. No broad storage/performance rewrite was made.

## Backup and recovery

Backup schema 17 adds optional reusable locations and item location references. Supported versions 1–16 remain readable. Old records are not assigned fabricated locations. Validation rejects duplicate location IDs/names, invalid references and mismatched display names. Committed database exports, recovery snapshots and import replacement retain the registry and relationships. Database version remains 10; no destructive migration is performed. Older application versions are not claimed to import schema 17; export a valid pre-upgrade backup before downgrading.

Phase 1 stale-write/deletion safeguards, Phase 2 dependencies and offline/update behavior, and Phase 3 treatment/Planner/draft protection remain in force. New editors use the shared dirty-state mechanism; failed mutations retain input. There are no new external requests or services.

## Verification

Final domain verification passed 76 unit tests. Strict TypeScript/unused-code checks, production build and whitespace checks passed. All 59 Chromium Playwright tests passed against the production build, including the four new organization flows, multi-tab conflicts, offline persistence, backup/recovery, and activation from the actual prior Phase 4D production artifacts. Added domain tests cover location lifecycle and stale rollback, conservative suggestions, merge choices/history conflicts, financial/identity preservation, scoped sports restoration, empty-container restoration and old/new backup round trips. Browser tests exercise mobile merge preview in light/dark themes, offline location rename/removal and reload, explicit sports restoration, and a stale merge in two tabs. Existing livestock, treatment, recurrence, backup/recovery, offline and production service-worker tests remain required.

The lockfile is unchanged. The audit reports the same four Moderate build-chain package findings, zero High/Critical findings and zero production findings. The main bundle changed from 668.85 kB (202.01 kB gzip) to 697.00 kB (208.92 kB gzip). The production precache still contains 15 assets, totaling 812.86 KiB (785.37 KiB at baseline). The existing Vite large-chunk advisory remains. There is no separate lint script; TypeScript enables unused-local and unused-parameter checks.

### Interface evidence

- [Mobile merge preview](phase-4e/merge-preview-mobile.png)
- [Dark mobile merge preview](phase-4e/merge-preview-dark-mobile.png)
- [Reusable locations on mobile](phase-4e/locations-mobile.png)
- [Explicit sports restoration](phase-4e/catalog-restore.png)

### Limitations and physical iPhone checklist

No physical iPhone verification is claimed. Chromium narrow-screen testing is not equivalent to an installed iOS PWA. A desktop WebKit launch was attempted but its browser executable is not installed in this environment. Native checks remain: installation/offline launch, group and individual navigation, selection and batch location changes, long names, merge preview scrolling, date/keyboard behavior in existing profiles, safe areas and dock clearance, swipe actions, unsaved-change confirmation, backup download/restoration and user-controlled update activation.

Duplicate suggestions use a conservative finite synonym list, not unrestricted semantic inference. Relationships with ambiguous physical identity require user judgment. Merge is intentionally unavailable for animals or identified members; histories must not be collapsed. This phase does not add automatic unit conversion, maintenance-expenditure reporting, cloud synchronization or a generalized inventory hierarchy. No merge or deployment is authorized by this work.
