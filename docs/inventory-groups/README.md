# Inventory containers and group management

Baseline `fe40e6432f006febc4b1d76ad72561dfa729d845` includes the previous UI refinement in PR #28.

## Workflow changes

- Inventory lists use the Overview card styling. Expanded items and subcategories stay inside their list card. Collapsed list actions can still be reached by focus or hover, and the header retains swipe actions.
- New Group defaults livestock to individual tracking and equipment or supplies to quantity tracking when there is no more specific tracking context. The category and subcategory can be inherited. Livestock names are suggested from the species, and manual member names remain independent of group names.
- New Group, Add Members, and Track Individually share a live range preview and optional name-by-name editing. New individual groups commit with their members and open directly. Conversion keeps the counted quantity fixed.
- Active members and historical members have separate views. Add Existing uses the existing transfer operation and confirms moves from another group. Counted stock needs individual identities before transfer, which keeps membership compatible with backup validation. Selection delegates to existing purpose, sale, treatment, departure, location, and transfer workflows.
- Equipment quantity controls open the existing adjustment form with the count, increase, or decrease action selected. Livestock count corrections open the existing group profile, which also retains access to livestock arrival and departure records.
- The changes reuse existing transactions and stable IDs. They require no schema migration and create no synthetic acquisition, lineage, or health records.

## Rendered comparisons

Chromium at 375 px in light mode and 390 px in dark mode, with isolated synthetic records.

| Screen | Light before | Light after | Dark before | Dark after |
| --- | --- | --- | --- | --- |
| Collapsed inventory | [Open](before-light-collapsed.png) | [Open](after-light-collapsed.png) | [Open](before-dark-collapsed.png) | [Open](after-dark-collapsed.png) |
| Expanded inventory | [Open](before-light-expanded.png) | [Open](after-light-expanded.png) | [Open](before-dark-expanded.png) | [Open](after-dark-expanded.png) |
| New Group | [Open](before-light-new-group.png) | [Open](after-light-new-group.png) | [Open](before-dark-new-group.png) | [Open](after-dark-new-group.png) |
| Individually tracked group | [Open](before-light-individual.png) | [Open](after-light-individual.png) | [Open](before-dark-individual.png) | [Open](after-dark-individual.png) |
| Member selection | [Open](before-light-selection.png) | [Open](after-light-selection.png) | [Open](before-dark-selection.png) | [Open](after-dark-selection.png) |
| Quantity-tracked equipment | [Open](before-light-quantity.png) | [Open](after-light-quantity.png) | [Open](before-dark-quantity.png) | [Open](after-dark-quantity.png) |


## Limits

Individual batches and conversions retain the existing limit of 100 members per operation. Existing members must satisfy the current transfer rules. Individual parentage can be recorded on member profiles. Quantity-tracked equipment uses the existing counted inventory record type. Native installed-iPhone behavior was outside the Chromium verification.
