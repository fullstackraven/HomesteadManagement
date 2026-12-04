# Phase 4D: Batch operations and lifecycle management

## Baseline and scope

The purpose-assignment milestone was merged in PR #23. This completion release starts at `3eb0b70`, incorporates Phases 1–3 and 4A–4C, and finishes selected livestock and equipment operations. The preceding purpose milestone passed 65 unit and 54 Chromium tests. Dependencies, lockfile, CI permissions and the five-destination navigation are unchanged.

## Architecture and safeguards

Individually tracked units remain inventory records with stable IDs. Current management membership and permanent origin membership remain independent. Group containers do not add physical units or animals. Intended purpose does not alter active status or financial totals.

The group workspace provides explicit active-member selection and a standalone batch form. Every selected record is checked against its committed snapshot inside the transaction. A missing, inactive or stale member rejects the entire operation. Stable operation IDs prevent repeated submission from creating duplicate sale, departure, service or treatment histories. New explicit-save forms use shared unsaved-change protection.

### Livestock sales and departures

One sale creates one ledger record with an exact integer-cent total and stable member references. Allocations remain unknown unless the user chooses equal or explicit allocation. Equal allocations require whole-cent divisibility; explicit allocations must sum exactly. Individual histories label the shared amount as the batch sale total. The sale detail page shows known individual allocations and links to recipients. CSV exports include members and reversal status.

Processing, death, transfer out and gifting reuse movement records linked by a shared batch ID. They do not create financial transactions. Internal management transfers retain transfer history without changing population or permanent origin.

Sale corrections retain identity and recipients and clear allocations for review. Reversal retains the sale as reversed, contributes zero revenue and restores eligible animals. Departure reversal retains its movement records with stock effects reversed. Both reject incompatible subsequent stock or lifecycle history before restoring any member. Correct an erroneous departure by reversing it and recording the corrected action. Genuine later health records remain intact.

### Selected treatments

One shared health record stores explicit recipient IDs, recorded names, individual administered amounts, units and notes. No dosage, veterinary instruction or identical amount is inferred. Recipient histories display the same record even after group changes. Corrections protect recipient identities while allowing recorded details to change. Phase 3 historical treatment safeguards remain in force.

The Calendar documented-treatment form supports explicit individual selection and reuses occurrence-identity validation and the atomic health-record/completion transaction. Group-level documentation remains available when individual details are unknown.

### Equipment actions and correction

Selected equipment supports location, condition, acquisition date, disposal and service. Acquisition records known dates without fabricating spending; actual transactions use the existing purchase workflow. Service creates one history entry per selected serviced unit. Costs are per unit and do not create purchase or sale entries. Disposal retains stock-adjustment history, identity and service records.

Metadata and acquisition dates can be corrected through another selected update or individual profile. An erroneous disposal uses the individual ownership control to restore that unit; the original disposal history remains. A standalone service correction form updates the existing record with snapshot protection. Other service entries remain intact. Interval-derived dates are recalculated while separately scheduled reminders are preserved. Group-transfer correction uses the existing selected transfer workflow and retains previous membership history.

## Database and backup compatibility

No IndexedDB structural migration is required. Backup schema 16 adds optional batch sale data, selected health recipients and movement batch IDs. Previously supported valid formats remain importable. New backups validate individual livestock references, exact allocations, unique IDs and reversed-sale stock flags. Older application releases are not claimed to import schema 16.

Exports retain Phase 1 committed snapshots and validation. Purchases, deletion markers, recovery snapshots, histories and occurrence identities are preserved. No historical group records are automatically converted or reinterpreted.

## Regression evidence

The twelve-piglet fixture covers conversion, twelve stable origin identities, purpose allocation of 8/2/2, explicit treatment recipients, one $800 sale, a two-member breeding transfer, processing, two remaining active animals, backup restoration and reversal. Added tests cover invalid allocations, stale selections, duplicate reversal, correction conflicts, financial and population preservation, and atomic rollback when a later equipment service has a conflicting history ID.

The mobile browser sale scenario records the transaction offline and verifies the one $800 ledger total. Existing tests cover offline group management, documented Calendar treatment, backup recovery, concurrent tabs, stale occurrences, unsaved changes and production worker updates. Service correction is exercised through the equipment profile.

- [Batch sale on mobile](phase-4d/batch-sale-mobile.png)
- [Batch sale in dark mode](phase-4d/batch-sale-dark-mobile.png)
- [Purpose assignment on mobile](phase-4d/batch-intended-purpose-mobile.png)
- [Purpose counts in dark mode](phase-4d/intended-purpose-dark-mobile.png)

## Verification

Final verification: 68 unit tests and all 55 Chromium Playwright tests passed. Strict TypeScript (including unused-code checks), production build and git whitespace checks passed. A final targeted browser rerun covers service correction and sales presentation. The production worker precaches 15 assets totaling 785.37 KiB. Local verification uses Node 24.22.3 and npm 11.19.1; CI retains Node 22. Clean installation succeeded with the committed lockfile and a temporary writable npm cache after the environment's default cache failed. No force or peer-dependency bypass flags were used.

Dependency auditing reports four unchanged Moderate build-chain findings, zero High or Critical findings and zero production findings. Strict TypeScript includes unused-local and unused-parameter checks; no separate lint script exists. The Vite chunk-size advisory remains. No merge or deployment is performed.

## Limitations and native verification

Physical installed-iPhone verification remains pending. Chromium emulation does not establish native compatibility; WebKit system libraries are unavailable in this environment. The complete lifecycle is a database regression fixture; browser tests cover representative workflows rather than every batch permutation. Actual prior Phase 4C production artifacts (`dc28ae7fdc79`) are used for update verification.

Native checks should cover offline launch, group/member selection, batch sale and treatment, date inputs, keyboard and safe areas, swipe controls, draft warnings, backup download/restore and update activation. Acquisition records known dates without allocating unknown historical costs. Genuine treatment history is corrected through the existing explicit health-record workflow, not erased by Calendar status changes.

Phase 4E reconciliation, merge previews, reusable locations and catalog restoration are outside this pull request.
