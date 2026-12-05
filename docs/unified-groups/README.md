# Unified group management

Baseline is main commit `1c6a25c`, which includes PR #29.

Group links now use the common inventory navigation. Inventory, search, financial records and Calendar all resolve group entries to the group workspace. Member profiles remain separate. Returning restores the workspace, including its search, purpose filter, selection and scroll position.

Editing, count correction, member creation, conversion and batch operations stay within the workspace. The group details form saves the group record through the existing stale-edit and draft protections. It leaves member details independent. Group activity reuses livestock records, service recording, purchases, sales and the Calendar editor. Active summaries are derived from current members. Historical views show recorded activity and relationships.

Deletion checks the latest group, members and dependencies in one transaction. A clean group can be removed while retaining members, or removed with its members. Origin, ancestry, transfers, livestock records, financial history, services and Calendar links can block permanent removal. The review offers archive when those dependencies must be preserved. Batch renaming updates the same IDs and validates name collisions.

Existing IDs, group relationships and backup schemas remain compatible. Optional member origin records are created only when explicitly selected. Existing group-level and member-level records retain their links. Older groups without recorded original population display their current count.

## Mobile comparisons

Synthetic records at 375 px in light mode and 390 px in dark mode. The baseline deletion screenshots show the previously available swipe actions.

| Screen | Light before | Light after | Dark before | Dark after |
| --- | --- | --- | --- | --- |
| New Group | [Open](before-light-new.png) | [Open](after-light-new.png) | [Open](before-dark-new.png) | [Open](after-dark-new.png) |
| Group workspace | [Open](before-light-workspace.png) | [Open](after-light-workspace.png) | [Open](before-dark-workspace.png) | [Open](after-dark-workspace.png) |
| Member selection | [Open](before-light-selection.png) | [Open](after-light-selection.png) | [Open](before-dark-selection.png) | [Open](after-dark-selection.png) |
| Deletion | [Open](before-light-deletion.png) | [Open](after-light-deletion.png) | [Open](before-dark-deletion.png) | [Open](after-dark-deletion.png) |

Physical iPhone behavior has not been verified. Existing conversion and batch creation limits apply. Legacy equipment quantity tracking has no dedicated group flag, so non-catalog quantity entries continue to use the same counted-inventory representation.
