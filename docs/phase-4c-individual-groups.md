# Phase 4C individual and group management

Phase 4C started on a branch stacked on PR #21, then rebased onto its merge commit on main, `13402ec`. Phase 4B's individual equipment records, quantity adjustments and committed backup behavior remain the foundation. There are no dependency changes.

## Data model and conversion

Existing inventory items serve as both group containers and independently identifiable members. Each individual has a stable item ID and its existing standalone inventory profile. A member's optional management group is the existing `collectionId` relationship. Its optional permanent origin has a separate group ID and kind. Management transfers append a history entry and preserve origin, item history, stock and financial totals. Groups cannot be nested. Members can exist independently. Archive preserves identities that are referenced by groups or ancestry.

The original livestock quantity group keeps its ID, purchase, service, health, breeding and Calendar associations when converted. The operation validates the saved item snapshot, preserves the recorded count, adds members and clears the container's stored quantity in one transaction. It assigns management membership. It cannot infer that the animals belong to a particular birth litter or acquisition batch. A zero-count group can be enabled as an empty group. Conversion and each batch support up to 100 units, with editable numbered names in a preview. Larger existing quantity groups retain their count and preceding workflow.

Batch entry inherits the group's type and species and lets the user select shared placement, breed, dates, location and notes where applicable. It can explicitly assign an origin group of the same type and species. Group-level costs, doses, medical history, serials and animal attributes are kept at their original level of specificity. Equipment can store an acquisition date without triggering a purchase. Independent animal profiles let the user select existing individual dam and sire records when known. Unknown lineage remains blank. The validator rejects cycles and missing parents.

The converted container contributes zero physical units or animals. Inventory and Overview derive livestock population from the individually active members and existing quantity groups. Inventory checklist coverage counts the equipment group once. The standalone group view shows current and historical members, status, group history and independent profiles. It presents 50 matching rows at a time. Selection can include one member or all active filtered members. Batch movement verifies every selected record before writing. Labels describe the selection scope.

## Compatibility and limits

IndexedDB uses the existing items table and requires no structural migration. Schema 14 backups validate managed and origin groups, unit counts, transfer history and explicit parent links. Previous supported backup versions remain readable. Older app builds cannot read schema 14. CSV inventory exports identify both management and origin groups.

A group stays the operational home of its existing Calendar reminders, and existing Phase 3 group treatment retains group-level history. This workstream adds no individual treatment, sale allocation or lifecycle batch. Those actions and the full piglet lifecycle scenario belong to Phase 4D. Advanced searches across group members, locations and inventory reconciliation belong to Phase 4E. Historical type and species labels remain editable as record corrections, while new assignments require a compatible group.

The existing physical iPhone checklist applies. Verify mobile group creation, conversion preview, an offline reload, individual identity navigation, filtered selection, keyboard interaction, backup restoration and update activation on a physical device.

## Verification

- Clean lockfile install succeeded. The exact Phase 4B baseline at `13402ec` passed 58 unit tests and built successfully. The pre-implementation browser run passed all 53 existing Chromium tests.
- The final implementation passed 64 unit tests, all 54 Chromium Playwright tests, strict TypeScript, unused-code checking, the production build and Git whitespace checks. Browser coverage included offline conversion, origin preservation through a filtered group move, stale operations, backup restore and worker activation from the exact Phase 4B build.
- The unchanged lockfile reports four Moderate build-chain findings, zero High or Critical findings and zero production findings. Workbox precached 15 entries totaling 761.61 KiB. The existing Vite main-chunk advisory remains.
- A synthetic Node run with 8,754 inventory rows, including 80 groups and 8,000 members, derived the inventory metrics in 13 ms and parsed and validated the backup in 257 ms. This was a single local measurement and did not measure device rendering.
- WebKit could not launch because of missing host libraries. Physical iPhone verification remains pending.

[Livestock conversion preview](phase-4c/livestock-conversion-mobile.png) and [equipment member selection in dark mode](phase-4c/equipment-group-dark-mobile.png).
