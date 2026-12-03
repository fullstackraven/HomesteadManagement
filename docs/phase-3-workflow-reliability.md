# Phase 3 workflow reliability

The implementation starts from `72e2c66751231f231da32572c683c02cf1c49212`, the merge of PR #18. PR #17 is an ancestor. The December 3 audit report and observation fixtures identify the three workflows addressed here. Local verification uses synthetic records and isolated browser contexts.

## Documented livestock treatment

The event editor offers **Require a documented treatment** for livestock care linked to an animal or group. Existing reminders retain their original behavior. The completion circle for a designated occurrence opens a standalone recording form. It accepts a newly documented treatment or a deliberately selected, unlinked record for the same livestock identity. Dates, amounts, administration methods and withdrawal dates come from the user or the selected record.

The database validates the series snapshot and the scheduled date, then commits the health history and occurrence in one transaction. For an existing treatment it validates the selected record snapshot before association. Concurrent submissions cannot create another completion for the same occurrence. The operation leaves stock and financial records alone. A user who confirms reopening retains the health record and can associate it again. Editing the linked treatment date uses the existing health-history correction, including the ordering checks for completion-based recurrence. A completed documented treatment prevents deletion of its health record until the association has been explicitly removed by reopening the reminder.

The optional event field is supported on series and occurrence snapshots. The IndexedDB version, backup format version and dependency lockfile stay the same. Backup validation requires a health-history association for a completed occurrence designated as documented treatment. Older reminders lack that designation and continue to load. Group treatment is recorded at group level.

## Planner status contract

Calendar is authoritative for any annual recommendation with a linked occurrence. For a given year, the Planner displays the first applicable completed occurrence, otherwise the earliest scheduled occurrence, otherwise a skipped occurrence. Projected occurrences cannot be resolved. The first occurrence uses the explicitly linked seasonal year. Later occurrences use their scheduled date for the seasonal year, including when an override moves the displayed date across a year boundary.

| Action | Outcome |
| --- | --- |
| Schedule | Existing transactional creation rejects another linked occurrence for the same recommendation and year. |
| Complete or skip | Calendar writes the chosen occurrence. Planner presents the derived outcome on reload and immediately after committed mutations. |
| Act from Planner | The same Calendar operation runs against the exact displayed series snapshot. Its status and removal of any superseded standalone annual row commit together. |
| Reopen | The representative occurrence is reopened if the native recurrence or treatment rules allow it. Other occurrences can become representative afterward. |
| Reschedule | Stable occurrence identity and assigned year are retained for occurrence overrides. |
| Delete | A removed occurrence drops from the choices. Completed exceptions survive supported series deletions. |
| Browse another year | Prior annual records and linked occurrence history remain accessible. |
| Review a legacy conflict | The detail shows both statuses. The user can retain Calendar status or apply the saved Planner status to the displayed scheduled occurrence. There is no bulk automatic reconciliation. |

A skipped occurrence can leave the annual row Scheduled if another occurrence in that year is pending. The Planner labels actions as acting on the linked occurrence. Skipped and completed rows retain navigation to that occurrence.

## Unsaved changes

Shared draft detection compares form controls and selected domain identifiers against their initial or committed values. Application navigation, guarded form exits and the initiating tab’s update action use the same browser confirmation. Registered pending writes block that navigation. Failed saves retain form state. A service worker activation reloads its initiating tab only if the draft snapshot still matches the state authorized at activation. Other tabs keep their live editor and decide separately whether to reload.

Drafts are held in memory. Native unload prompts depend on browser policy and user interaction. The installed iPhone app can be suspended or terminated without a reliable unload event. WebKit and native iPhone are outside the browser verification here. Internal controls that replace inline editors have representative coverage rather than an exhaustive navigation matrix. There is no new draft persistence store or cross-tab draft transmission.

## Verification

The final production build passed 54 unit tests and all 50 Chromium Playwright tests, including the update from the actual Phase 2 production artifacts. The updated suite verifies browser Back refusal, dirty update refusal, cross-tab draft retention, offline treatment completion after restart, the linked Planner skip, backups, and Phase 1 concurrency. Strict TypeScript, unused-code checks, the production build and Git whitespace checks passed. Existing assertions were retained. Tests that explicitly cancel a dirty editor now acknowledge the confirmation.

- Clean lockfile install with Node 24.22.3 and npm 11.19.1.
- Full dependency audit returned four Moderate build-chain package findings, zero High and Critical. The production-only audit returned zero.
- The first baseline browser run had two page-loading failures while a production build was replacing the preview assets. The baseline was also built separately to supply the actual previous worker and assets for the update regression.
- TypeScript strict and unused-code checks run as part of the production build. The existing Vite bundle size advisory remains.
- Targeted tests use synthetic treatment records, a legacy Planner conflict, and a Calendar draft. They cover treatment rollback, repeated submissions, association and reopening, backup validation, explicit synchronization and canceled or confirmed dock navigation.

### Baseline observations

The clean baseline passed 51 unit tests and separately passed all 47 Chromium tests. On that build, isolated synthetic fixtures reproduced a completed livestock reminder with no health history and a skipped annual Planner row with a still-pending linked Calendar occurrence. A production Chromium reproduction also confirmed that dock navigation dropped the modified name without prompting.

### Browser coverage limits

The WebKit browser download completed, but the host lacks its GTK, Graphene, HarfBuzz ICU, Manette, Hyphen and GLES runtime libraries. Chromium was used for desktop and narrow-screen workflows, including both themes. The discard prompt uses the browser’s native confirmation, so the browser controls its button text and visual presentation.

### Interface evidence

- [Routine livestock care completed in one tap](phase-3/routine-livestock-completion-dark.png)

- [Standalone group treatment form](phase-3/group-treatment-mobile.png)
- [Calendar occurrence skipped from the Planner](phase-3/linked-calendar-skip-mobile.png)
- [Calendar draft after canceling navigation](phase-3/calendar-unsaved-draft.png)
- [Calendar editor in light mode](phase-3/calendar-editor-light.png) and [dark mode](phase-3/calendar-editor-dark.png)

### Remaining review

The shared guard tracks pending saves for registered forms. It does not coordinate unrelated background writes or persist drafts through an operating-system termination. Some inline editor replacement paths, browser Forward and external unload remain outside the automated test matrix. Separately edited Planner preferences and personal notes retain their existing database overwrite semantics across tabs. The treatment form uses the existing treatment activity category and notes for purpose, and records the animal or group identity without adding a historical group-size snapshot. These limits do not change the scope of Calendar recurrence, group-member management, or the underlying data model.
