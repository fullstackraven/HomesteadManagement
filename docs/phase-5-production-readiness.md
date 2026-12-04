# Phase 5 production readiness

Main started at `f985cf4a24107861576883e3c0c8fc69586d172f`. Merge history includes PRs #17–25, covering Phases 1–3 and all five Phase 4 workstreams. I reviewed the December 3 audit and evidence archive and the implementation reports in this directory. All verification used synthetic data.

The baseline clean lockfile install, 76 unit tests, strict TypeScript and production build passed. Chromium passed all 59 browser tests against the baseline production preview. Node was 24.22.3 and npm was 11.19.1. The install used a writable temporary cache. The build retains the Vite chunk-size advisory. TypeScript checks unused locals and parameters. There is no separate lint script.

## Corrections

- Transactions reports recorded maintenance separately using the same period filter and integer-cent aggregation as purchases and sales. Service-only years appear in the period selector. Detached historical service records still count. Unknown costs remain unknown, and any subtotal with missing amounts shows the count of records missing costs. Purchases less sales excludes service costs because the existing ledger cannot identify overlap. There are no generated financial transactions or assumed combined totals.
- Choosing the source last-service date during a merge could erase a destination date stored only on the item. The merge now preserves whichever legacy date is displaced as a service history entry, with unknown cost, unless an existing history entry already covers it. The write stays inside the merge transaction. The regression verifies both dates and a valid backup.
- The twelve-piglet fixture now closes and reopens the source database, exports the committed snapshot, imports it into an isolated database, closes and reopens that database, and compares the full state. The fixture covers twelve stable origin identities, 8/2/2 intended purposes, three selected treatment recipients, one $800 sale, two internal transfers, two processing departures, two remaining active animals, and reversals.

## Phase 4 and data integrity

The existing tracking, livestock and organization suites verify simple ownership, recorded balances, conversion, member identities, container exclusion, purpose versus lifecycle, permanent origin, transfers, duplicate submission rejection, stale selections and rollback. Browser tests exercise group and individual workflows offline, batch sale, location reconciliation and merge preview. The full twelve-piglet scenario runs against isolated IndexedDB fixtures. Browser tests cover representative steps rather than that entire sequence as one interaction.

Phase 1 tests cover stale and deleted edits, cross-tab Calendar snapshots, committed backup export, recovery and failed replacement. Legacy database and backup fixtures exercise migrations and reconciliation. Current export and restore retain records and relationships across inventory, livestock, finance, service, Calendar, Planner, locations, preferences and tombstones. IndexedDB stays at version 10 and backup schema stays at 17. No rewrite of tracking, recurrence, backup validation, service worker, dock or Planner was needed.

## Audit findings

| Finding | Status | Evidence and boundary |
| --- | --- | --- |
| DI-01 | Resolved | Existing-record edits require a live snapshot in storage. Cross-tab deletion regression checks the export tombstone. |
| DI-02 | Resolved | Transactional snapshot checks reject stale inventory edits. Two-tab tests cover attempts to save and merge after an intervening edit. |
| DI-03 | Resolved | Normal export uses a committed database read and validates before download. Settings labels the timestamp as download initiation. |
| DI-04 | Addressed with limitations | Inventory actions use constrained fields and domain methods. Direct table operations remain in existing category and test paths. |
| INV-01 | Addressed with limitations | Phase 4E shows possible equivalents, including archived/excluded records, and offers deliberate restore. Existing startup suppression is retained. |
| INV-02 | Resolved | Merge requires explicit quantity and conflict decisions, checks history, and reports resulting coverage. Identified members remain separate. |
| INV-03 | Resolved | Sports defaults participate in scoped restore. Tests verify tombstones, placement and reuse of a custom parent. |
| CAL-01 | Resolved | Compact preview has a bounded agenda that includes recurring occurrences. Calendar browser test exercises the agenda. |
| CAL-02 | Resolved | Transactional occurrence and series snapshots reject stale actions. Two-tab and recurrence regressions cover supported scopes. |
| CAL-03 | Resolved | Overview and Calendar provide overdue navigation with occurrence-specific controls, covered by the agenda regression. |
| MAINT-01 | Resolved | Documented service uses the existing service recording transaction. Routine reminders intentionally retain direct completion. |
| FIN-01 | Resolved | Separate period-filtered service subtotal, known/unknown distinctions and no combined assumption. Unit and browser regression cover exact cents and a service-only year. |
| LIVE-01 | Resolved | Explicit documented treatment uses an atomic treatment and occurrence transaction. Existing routine reminders are unchanged. Offline and batch treatment tests cover actual recipients. |
| PLAN-01 | Resolved | Linked annual status and Calendar actions reconcile. The legacy conflict workflow requires user choice. Skip is covered in the browser suite. |
| PWA-01 | Addressed with limitations | Shared draft confirmation guards supported app navigation and user-controlled update. Browser lifecycle termination remains platform limited. |
| PWA-02 | Resolved | Settings displays build commit and date from Vite build metadata. |
| SEC-01 | Addressed with limitations | Fresh audit finds zero High, Critical or production findings. Four Moderate build dependency entries remain visible. |
| PERF-01 | Addressed with limitations | Repeated synthetic measurements below quantify full-read scaling. Selectors and bounded list behavior do not justify broad optimization. |
| MOB-01 | Addressed with limitations | Narrow and desktop Chromium regressions passed at baseline. Native safe-area, keyboard and installed behavior still require a physical device. |
| DB-01 | Intentionally deferred | Storage remains large. Strict unused-code checks pass. Phase 5 keeps the history correction in the existing merge transaction and avoids a broad refactor. |

## Dependency review

Fresh installed and production-only audits report four Moderate build-chain entries and zero production findings. The affected packages are vite-plugin-pwa, Workbox, Glob and Minimatch. The original direct advisory exposure is in build tooling used against repository-controlled patterns and generated assets. Normal PWA imports and application data do not reach that tooling. I evaluated Vite PWA 2.0.0 in a temporary lockfile. It supports Vite 6 and requires Workbox 7.4.1, whose supported Glob range remains ^11.0.1. The candidate audit still reported four Moderate entries. The lockfile, pinned Actions, audit gates and workflow permissions are retained. No overrides were applied.

## Performance

The repeatable domain probe uses Node 24.22.3 and fake IndexedDB on this Linux workspace. It compares 699 items with 68 weekly series against 5,121 items with 500 weekly series, including individually tracked groups. Five samples per repeated operation were used. Initialize and replace are single samples. Times are approximate and subject to shared-runner load.

| Operation | 699 items, ms | 5,121 items, ms |
| --- | ---: | ---: |
| Fresh initialize | 51 | 22 |
| Replace and validate | 81 | 256 |
| Read and sort | 24 | 159 |
| Inventory search | 1 | 7 |
| Group member projection | <1 | <1 |
| Overview inventory metrics | 1 | 3 |
| Expand Calendar month | 2 | 12 |
| Validated backup generation | 25 | 90 |
| Backup parse | 6 | 59 |
| Selected location batch | 12 | 7 |
| Post-write read | 15 | 139 |

A separate Chromium production probe at 390 × 844 measured these median elapsed times across three runs. The probe includes Playwright action and wait overhead and ran on the shared runner during regression verification.

| Browser workflow | 699 items, ms | 5,121 items, ms |
| --- | ---: | ---: |
| Reload to Overview | 396 | 866 |
| Inventory navigation | 279 | 385 |
| Search and render | 129 | 446 |
| Open item and render group view | 190 | 661 |
| Open individual profile | 76 | 259 |

Run the browser probe after starting the production preview and generating the fixtures with the domain probe. `HOMESTEAD_CHROMIUM=/usr/bin/chromium node docs/phase-5/browser-benchmark.mjs` uses the local production preview by default.

Full reads and large backups dominate the domain probe. A concurrent verification run measured 324 ms for a large read and 247 ms for a large post-write read, so the figures are not latency guarantees. No optimization or architecture change was applied. These measurements do not establish physical-device responsiveness.

To recreate the fixtures and measurements, copy the probe to the configured test directory with its imports adjusted and remove the temporary copy afterward.

```sh
sed 's@../../src/@../src/@g' docs/phase-5/benchmark.ts > tests/phase5-benchmark.test.ts
npm test -- tests/phase5-benchmark.test.ts
rm tests/phase5-benchmark.test.ts
cat /tmp/homestead-phase5-benchmark.jsonl
```

## Mobile and release checks

Chromium exercises viewport widths from 375 px through desktop, light/dark appearance, dock layout, touch reorder and swipe, standalone editors, batch selection, backup restore, offline restart and update activation. No reproducible layout defect surfaced in the exercised workflows. WebKit launch using the available browser binary was blocked by missing host libraries, including GTK 4 and Graphene. Physical iPhone verification was not performed.

On a physical iPhone, install from Safari and verify offline launch, safe areas and dock while rotating and opening the keyboard, date and numeric fields, group selection and a batch preview, swipe actions, dirty draft confirmation, backup download and restore, and user-controlled update activation with existing records retained.

The final unit suite passed 78 tests. Strict TypeScript, unused-code checks and production build passed. The build precaches 15 assets totaling 813.53 KiB. All 59 Chromium tests and Git whitespace checks passed. The service worker update regression used the actual Phase 4E production build. The reviewed scope shows no outstanding Critical or High application defect. Production readiness is supported by automated results, with physical iPhone checks remaining before asserting native-device readiness. After those checks, transition to stable use and routine maintenance. This work is delivered for review without production deployment.
