# Inventory and Settings refinement

The review centered on the controls above inventory, the indirect route into group management, the length of Settings, and the fifth card in Transactions. The layout follows the supplied mockups using Homestead Management’s palette, type, icons and navigation.

- Inventory places the filter control beside search. Filter settings live on a standalone page and active chips clear one value at a time. The Add menu brings together New Item, New Group and New List. Inventory stays mounted while an item or group is open so its view can be restored.
- New Group can inherit a list and subcategory. Quantity uses the existing counted entry, while Individual creates a container and numbered member records with the established batch validator in one transaction. Details such as numbering and dates are optional. Existing quantity equipment retains its ordinary counted-entry presentation.
- Group rows open management directly. Members are ordered by name, active members show by default, and former members are available on request. Edit opens the existing profile. Selection reveals the applicable operations under Actions.
- Inventory swipes expose archive and supported deletion. Group members with individual history retain the domain restriction on deletion. Arrow Left on a focused row button exposes the same actions, and Escape closes them.
- Settings groups appearance, preferences, catalog, locations, backup, recovery, updates and application information. Existing import and recovery operations are reused. Disclosure arrows use Lucide icons while keeping native keyboard and expanded-state semantics.
- Transactions displays four summaries. Service records and their costs remain in the equipment history and backup.

## Screenshots

Baseline captures use the previous interface. The baseline group creation image shows the original item editor because creation previously started there. All screenshots use synthetic data.

| Screen | Before | After |
| --- | --- | --- |
| Inventory | [Before](before-inventory.png) | [Light](after-light-inventory.png) · [Dark](after-dark-inventory.png) |
| Transactions | [Before](before-transactions.png) | [Light](after-light-transactions.png) · [Dark](after-dark-transactions.png) |
| Settings | [Before](before-settings.png) | [Light](after-light-settings.png) · [Dark](after-dark-settings.png) |
| Group creation | [Before](before-group-create.png) | [Light](after-light-group-create.png) · [Dark](after-dark-group-create.png) |
| Group management | [Before](before-group-management.png) | [Light](after-light-group-management.png) · [Dark](after-dark-group-management.png) |

The database tables and export schema stay unchanged. Native installed-iPhone keyboard and safe area checks require a physical device.
