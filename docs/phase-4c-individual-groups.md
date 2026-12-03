# Phase 4C design

Development is stacked on the Phase 4B branch at `d09f43e` while PR #21 is in CI. Keep the work isolated from that PR and rebase on the final merged Phase 4B revision before submitting Phase 4C against main.

## Record identity and balances

Reuse existing inventory items as individual identities. Existing equipment collections already use item IDs and a parent reference. A livestock quantity group should retain its original item ID and its existing treatment, breeding, financial and Calendar associations when converted. Individual units should start with their own IDs and empty histories. Never copy group-level ledger or health events onto the resulting members.

An individually tracked livestock container will have a structural marker rather than a stored active quantity. A member's current management relationship will be optional and distinct from its optional permanent origin relationship. A converted group establishes a management association. An existing quantity group does not establish that its animals shared a birth litter or acquisition. Explicit origin assignment will be required. A container can have many members. Containers cannot be nested and individual members cannot act as containers.

Active population will continue to derive from active animal records. Use member identities for the converted container and its individual balances. The original container contributes zero animals. Scope changes to management assignments should retain origin references and record group transfers. Deletion should preserve relationship history through archival. No Phase 4D purpose assignments, batch departures, pricing allocations or treatments belong in this conversion step.

## First implementation slice

The conversion planner below accepts an active group with a known quantity and returns an explicit member preview. It preserves known shared species, breed and location. It leaves per-animal facts, provenance and history blank. Conversion must re-read the expected group in a transaction, validate the same count and preview, then commit the container and each member together. That storage operation, management and origin references, backup versioning, and the group interface are subsequent pieces of this workstream. The preview is currently exercised through domain tests.
