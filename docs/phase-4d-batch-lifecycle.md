# Phase 4D batch lifecycle

This first implementation slice starts from `dc28ae7`, the Phase 4C merge. It deliberately separates intended use from actual lifecycle status. Individual animals can remain Unassigned or receive a purpose in their profile or through an explicit group selection. Group summaries count active members. The operation requires a current snapshot of every selected animal before changing any member. It writes only the livestock profile and preserves population, origin, group membership, history and ledger records. Old data is interpreted as Unassigned. No IndexedDB migration is required. Backup schema 15 stores and validates the optional purpose, and schema 14 and earlier supported backups remain readable.

## Remaining Phase 4D contract

- Batch sales should extend the existing sales ledger with one actual transaction, explicit member references and an integer-cent total. Individual allocations remain absent unless entered or explicitly requested. Sale reversal must validate the original stock effects and the current members before changing anything.
- Nonfinancial departures should reuse the livestock movement record and its validation. A durable shared operation identity should link members while preserving individual histories and supporting all-or-nothing correction. A managed group transfer is already supported and preserves permanent origin.
- Selected-recipient treatment should reuse the Phase 3 health model and occurrence snapshot. It needs stable recipient identities and explicit individual amounts where applicable. The app must preserve the user-entered record and perform linked completion atomically.
- Equipment batches should reuse individually tracked unit records, existing service history and the validated stock operations. Shared metadata changes, shared acquisition, disposal and maintenance need distinct domain effects.
- The full twelve-piglet scenario will extend the initial assignment fixture through treatment, sale, transfer, processing, reversal and restoration.

## First slice verification

Clean lockfile installation, the Phase 4C baseline build, 64 baseline unit tests and 54 baseline Chromium tests passed. This slice passed 65 unit tests and all 54 Chromium Playwright tests, strict TypeScript and unused-code checks, the production build and whitespace checks. Coverage includes the initial twelve-piglet allocation, rollback on stale selection, backup validation and restoration, explicit confirmation when selected animals have mixed purposes, offline assignment and management transfer, and worker activation from the actual Phase 4C production build.

The unchanged lockfile reports four Moderate build-chain findings, zero High or Critical findings, and zero production findings. Workbox precached 15 entries totaling 764.63 KiB. A separate Chromium smoke check exercised a narrow dark-mode viewport. Physical iPhone verification remains pending.

[Batch purpose editor on mobile](phase-4d/batch-intended-purpose-mobile.png) and [active group counts in dark mode](phase-4d/intended-purpose-dark-mobile.png).

## Completion release

The follow-up release starts at the purpose-assignment merge on main. Group selection opens a standalone batch action form. Livestock actions include one sale, processing, death, transfer out, gifting and selected-recipient treatment. Equipment actions include location, condition, acquisition date, disposal and a service record for each explicitly selected serviced unit. Existing management transfers continue to append group history.

Batch sales store one ledger record with an exact integer-cent total and stable member IDs. Individual prices remain unknown until the user chooses equal or explicit allocation. An equal allocation requires a total divisible into whole cents. Corrections retain the sale identity and recipients and clear allocations when a total changes. Reversal retains the original record as reversed and contributes zero revenue. Each departure uses existing movement records linked by a batch identifier. Reversal validates all affected stock and refuses conflicting later departures or sales before restoring any member. The correction route for an incorrect departure is reversal followed by a corrected entry.

Treatment records retain stable recipient IDs and individually recorded amounts, units and notes. A shared record appears in recipient histories. The Calendar recording form can select individual recipients, and its existing occurrence completion and health record write remain atomic. Corrections preserve recipient identities while allowing recorded details to change. Group-level treatment stays available when individual details are unknown.

Backup schema 16 stores batch sale totals, recipients and movement batch IDs. Older supported formats remain importable. There is no IndexedDB structural migration. New exports preserve one financial sale and individual histories. Inventory lifecycle and intended-purpose fields continue to be independent.

The twelve-piglet unit fixture covers conversion, purpose allocation, selected-recipient treatment, one $800 sale, management transfer, processing, restoration and reversal. Browser verification covers batch sale entry from group selection. Native iPhone verification remains pending.

### Correction and verification limits

Equipment location and condition can be corrected through another selected update or the individual profile. An erroneous disposal uses the individual unit's ownership control to restore that specific unit. Service costs continue to live in service history and do not contribute sale or purchase ledger entries. Shared acquisition records the known date on the selected units. Record the actual spending separately through the established purchase workflow when applicable.

The final implementation passed 66 unit tests, including the twelve-piglet lifecycle and backup restoration fixture. Strict TypeScript and unused-code checking pass in the production build. The existing Vite size advisory remains, and the production worker precaches 15 assets. The existing four Moderate dependency findings remain visible and production dependency auditing is clean. Browser verification and the existing service worker, backup and concurrency regressions are recorded in the pull request. Native iPhone verification remains pending.
