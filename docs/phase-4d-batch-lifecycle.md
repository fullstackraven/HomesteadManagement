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
