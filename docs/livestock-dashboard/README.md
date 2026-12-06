# Dedicated Livestock dashboard

Stage L1 starts from main at `3583b7d`, which incorporates the unified group workspace.

Inventory and Livestock share the Inventory dock destination. They have independent routes, search, filtering and scroll state. Animal and group links open in the relevant management area. Existing group workspaces, lifecycle forms, treatment recording and Calendar scheduling continue to operate on the same records.

Equipment coverage keeps its existing denominator rules for equipment and supplies. The Livestock dashboard counts active animals using the existing population calculation. Individually tracked groups contribute their members, and quantity-tracked groups contribute their current quantity. Species without active animals remain available without increasing the active species count. Upcoming care uses pending entries from the existing Calendar scheduler within the next 30 days.

No database migration or backup format change is required. The broader animal profile and care redesigns remain outside Stage L1.

## Mobile screenshots

These captures use synthetic data in Chromium at 375 px in light mode and 390 px in dark mode. Physical iPhone PWA behavior was not verified.

| View | Light | Dark |
| --- | --- | --- |
| Equipment Inventory | [Screenshot](equipment-light.png) | [Screenshot](equipment-dark.png) |
| Livestock dashboard | [Screenshot](dashboard-light.png) | [Screenshot](dashboard-dark.png) |
| Expanded species | [Screenshot](species-light.png) | [Screenshot](species-dark.png) |
| Existing group workspace | [Screenshot](group-light.png) | [Screenshot](group-dark.png) |
