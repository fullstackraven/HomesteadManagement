# Unified livestock profiles

The correction starts from `d0bd976`, including the completed livestock workspaces from PR #33. Both profiles now follow the approved scrolling order. The identity and details card sit above three quick actions. Health and care, weight, reproduction, finances, history, notes, and management have visible sections. The only local switch on a group profile filters the member list between active and former members.

Both editors use visible field groups and stacked birth and acquisition inputs. Management group assignment uses the existing validated transfer form. An active edit draft must be saved or explicitly discarded before switching to that operation. Where existing records lack a value, the profile omits the optional fact or uses a concise empty state. Previously unrecorded weights remain absent from the primary dashboard.

The pages reuse existing Calendar, livestock record, purchase, sale, and membership forms and storage operations. Scoped finance totals use ledger amounts and recorded allocations, with a dash for incomplete totals. Reversed sales are excluded from revenue. No migration, live fixture, new inventory data field, or change to the Livestock homepage is included.

## Visual review

The screenshots show application output with synthetic records at 375 px in light mode and 390 px in dark mode. Automated responsive checks cover 320, 375, 390, 414, and 430 px. Native iPhone PWA keyboard and safe-area behavior require device verification.

| View | Light | Dark |
| --- | --- | --- |
| Animal without a recorded weight | [Light](no-weight-light.png) | [Dark](no-weight-dark.png) |
| Animal with a recorded weight | [Light](animal-light.png) | [Dark](animal-dark.png) |
| Animal with care and financial history | [Light](populated-profile-light.png) | [Dark](populated-profile-dark.png) |
| Animal edit mode | [Light](animal-edit-light.png) | [Dark](animal-edit-dark.png) |
| Single-purpose group | [Light](laying-hens-light.png) | [Dark](laying-hens-dark.png) |
| Mixed-purpose group | [Light](mixed-purpose-light.png) | [Dark](mixed-purpose-dark.png) |
| Group edit mode | [Light](group-edit-light.png) | [Dark](group-edit-dark.png) |
| Care recording | [Light](treatment-light.png) | [Dark](treatment-dark.png) |
| Weight recording | [Light](weight-form-light.png) | [Dark](weight-form-dark.png) |
| Care scheduling | [Light](schedule-light.png) | [Dark](schedule-dark.png) |
