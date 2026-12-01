# Sports inventory and universal subcategories

A fresh catalog adds 146 unreviewed, non-livestock entries. The [versioned manifest](../src/sportsCatalog.ts) lists every name, assignment, priority and supply classification. No sample quantities, prices, dates, transactions or maintenance records are created.

| Subcategory | Entries |
| --- | ---: |
| Fishing Equipment | 29 |
| Game Hunting Equipment | 32 |
| Archery Equipment | 31 |
| Shooting Range Equipment | 22 |
| Firearm Maintenance & Secure Storage | 19 |
| Game Processing & Meat Handling | 5 |
| Outdoor Safety, Navigation & Accessories | 8 |

The Essential priority is reserved for selected activity-specific safety and secure-storage items. Recommended covers core equipment for an activity a household chooses to pursue. Other entries start at Future priority. Items can be reprioritized or marked Not Applicable. Durable items and replenishable supplies both follow existing equipment coverage rules.

## Duplicate audit

The existing catalog was checked for names, variants, combined entries and equivalent uses. All 146 supplied candidates were retained. The following items and functional equivalents remain in their original categories.

| Existing category | Items kept out of the new manifest |
| --- | --- |
| Woods, Trails & Firewood | Trail cameras and GPS or offline property maps |
| Home & Emergency Preparedness | Flashlights, headlamps, spare batteries, battery banks, emergency drinking water and the comprehensive first aid kit |
| Personal Safety & Outdoor Work Gear | Safety glasses, general hearing protection, waterproof farm boots, work gloves, rain gear, winter workwear, tick repellent, tick tools, outdoor first aid, two-way radios and trauma kits |
| Butchering & Meat Processing | Boning and butcher knives, sharpeners, cutting boards, food scale, thermometer, sanitizer, food handling and cut-resistant gloves, bags and labels, vacuum sealer and bags, grinder, saw, ice chests, sausage stuffer, slicer, and the gambrel and lifting system. Equivalent game knife kits, bone saws, coolers, hoists and packaging supplies were also left out. |
| Water, Drainage & Irrigation | Emergency water containers |
| Property Management & Organization | Property boundary map |
| Consumables & Reserve Supplies | Freezer paper, battery reserve and first aid replenishment supplies |

Specialized entries were retained where they may represent separate possessions. A fillet knife serves a different purpose from the original butcher knife. Shooting hearing protection can be distinct from general protection. Dedicated firearm-safe humidity control and precision drivers do not replace general workshop supplies. Archery targets differ by construction and intended use. A rod-and-reel combo can be a separate ultralight setup. Count dual-purpose firearms, ammunition and stands only once. Use the more specific entry where one possession satisfies two checklist labels.

## Reconciliation and backup compatibility

The original positional identifiers are unchanged. The appended category has a fixed ID, each group has a fixed key and each default item has a fixed positional ID. A one-time transaction adds missing records and records reconciliation in existing metadata. It respects archived parents and item tombstones. Existing items matching a default by normalized name, common singular/plural variation or an explicit alias such as Gun safe suppress that default. Ambiguous names stay separate. Matching records keep their original category and all user data. A completed reconciliation is recorded even when items were suppressed, so later renames, moves or deletions do not reseed them.

On restoration the same reconciliation applies to backups that predate the marker. JSON schema 11 preserves that marker alongside all groups and assignments. Old backups are supported, and missing or cross-category assignments are cleared with a repair notice. No IndexedDB schema migration is required.

All inventory categories use the same parent-scoped groups. Items retain their IDs when assigned, moved or unassigned. Deleting a populated group reassigns its items atomically. Standard groups show owned and applicable entry counts, while Livestock continues to show active animal counts. Groups do not contribute to global counts.
