# Livestock workspaces and care

Stages L2 and L3 build on `129460e`, which contains the Stage L1 dashboard.

Livestock profiles now open in an animal workspace with inline editing, care and weight recording, scheduling, and access to lifecycle and financial records. The equipment editor no longer has a livestock mode. Group membership changes, group edits and deletions reuse the existing storage operations. Group creation still writes the group and its members atomically. Species use the existing names and subcategory relationships and can be entered during animal or group creation.

Care brings together overdue, due-today and upcoming occurrences, recent health and weight records, and withdrawal dates recorded in treatment histories. It uses the Calendar recurrence engine, occurrence editor and treatment completion form. Routine completion updates the same occurrence in both views. Batch weighing saves a measurement per selected animal in one transaction and uses the existing weight-record format. Weight trends use recorded measurements of a single unit. The History view reads existing purchases, sales, departures and management transfers alongside former and archived animals.

There is no schema or backup-format change. The full regression suite covers previous backup formats and existing equipment workflows. Added tests cover animal identity through inline edits, recurring care completion in both directions, retained treatment recipients after a transfer, transactional batch weighing, and backup round trips. The livestock test data is synthetic.

No new veterinary reference data, production forecasts or breeding analytics are included. Withdrawal displays report entered dates and do not establish clearance. Automated validation uses Chromium mobile viewports. Physical installed-iPhone behavior remains unverified.

## Mobile screenshots

| Screen | 375 px light | 390 px dark |
| --- | --- | --- |
| Animals | [Light](animals-light.png) | [Dark](animals-dark.png) |
| Animal workspace | [Light](animal-light.png) | [Dark](animal-dark.png) |
| Inline editing | [Light](animal-edit-light.png) | [Dark](animal-edit-dark.png) |
| Create group | [Light](group-create-light.png) | [Dark](group-create-dark.png) |
| Group workspace | [Light](group-light.png) | [Dark](group-dark.png) |
| Member selection | [Light](selection-light.png) | [Dark](selection-dark.png) |
| Care dashboard | [Light](care-light.png) | [Dark](care-dark.png) |
| Treatment recording | [Light](treatment-light.png) | [Dark](treatment-dark.png) |
| Batch weighing | [Light](batch-weight-light.png) | [Dark](batch-weight-dark.png) |
| History | [Light](history-light.png) | [Dark](history-dark.png) |
