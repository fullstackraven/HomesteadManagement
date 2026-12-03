# Phase 1 data integrity

Baseline: `a0843d70d57c6b5077d5e548abb462aced1a563d`, the current main at the start of implementation. The isolated audit probes reproduced resurrection with an incompatible deletion marker, stale notes being overwritten, and a nominal recurrence index deleting an occurrence moved after the original view opened.

## Mutation contract

- Use `createItem` for new IDs. An occupied ID or a tombstoned default ID is rejected. Restore Default Catalog remains the separate deliberate operation for the original default catalog.
- Use `editItem` for existing records. It checks that the ID still exists and that the full committed item matches the editor snapshot inside the write transaction. It rejects even independent edits when the item has changed. This avoids a merge that could incorrectly combine stock, maintenance or ledger updates. The form stays open on error so the draft remains available.
- A local replacement token changes atomically with import or reset. Inventory snapshots read from the database carry that token in a weak map, so even a byte-identical reimport invalidates an already-open inventory editor. The token stays in IndexedDB metadata and is omitted from backups. There is no schema migration.
- Row actions use named inventory operations. Stock, service, category assignments, and purchases retain their domain validation. Stale purchase correction/deletion, service scheduling, category and subcategory names, and custom seasonal task saves also reject known conflicting snapshots.
- Calendar UI actions carry a complete series snapshot to the transactional check, alongside the existing scheduled-date check where applicable. An earlier edit, exception, or completion-based change invalidates a stale action. This deliberately favors rejection over partial reconciliation for recurrence scope operations.

## Backup and recovery

Normal export waits on a readonly transaction spanning all inventory tables and metadata. It validates the serialized JSON before requesting a download. The timestamp denotes a requested download and drives reminders as before. The application cannot confirm external file storage.

A live catalog item and its deletion marker cannot coexist in a valid ordinary backup. Settings can preserve inconsistent state in a plainly named diagnostic file and list exact conflicts. After confirmation, live repair removes only those matching markers and keeps the records and history. It validates the repaired view and stores the latest pre-repair source atomically in a separate recovery slot. A conflicting import can likewise be previewed and explicitly restored with the live records kept. The original input file remains untouched. Other validation errors still block restore.

Replacement validates the reconciled payload before writing. A data-write failure rolls back both the inventory and the pre-import recovery snapshot. Invariants covered in tests include stable IDs, no write-through resurrection, valid references, linked history preservation, current purchase summary consistency, and committed exports.

## Verification and follow-up

Baseline run: 43 repository unit tests plus the two isolated audit observations, 44 browser tests, and production build/type checking. A separate observation reproduced stale Calendar removal after a recurrence override. Corrective regression tests include two independent database connections, two browser tabs, stale forms, rollback, contradictory backup recovery, and committed export. See the pull request for the final suite results.

Preference edits remain partial patches. Category removal and subcategory reassignment continue to evaluate current membership inside their transactions. Other audit work is deferred, including broader semantic revisions for all preferences, form draft recovery across navigation, treatment documentation policies, dependency upgrades, and performance changes. Physical iPhone verification was outside this run.
