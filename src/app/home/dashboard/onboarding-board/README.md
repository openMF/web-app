# Onboarding Board developer notes

## Dashboard tabs and bookmarks

The dashboard opens on **Dashboard**, followed by **Onboarding Board**, **Commercial Panel**, and **Origination**. Origination requires `READ_LOAN` when frontend RBAC is enabled.

Onboarding Board opens the WEB-1671 Financial Panel with Prospects, Credits, Collections, and the ten-day rule. The panel uses the existing `/v2/financial-panel` summary, tasks, history and time-and-motion report APIs. Summary counts and aging come from the server. The panel refreshes once a minute while the tab and browser page are visible. Panel requests require `READ_FINANCIAL_PANEL`. The server applies section, staff and office-hierarchy permissions.

Bookmarks and Commercial Panel links use `/dashboard?operationsTask=<taskKey>`. The dashboard selects Onboarding Board, including after reload. Switching away clears the task parameter. Unavailable or unauthorized task lookups keep the details area clear until the user selects a task.

| Bookmark key                                                | Destination                                                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LOAN-{id}`, `loan:{id}:approval`, `loan:{id}:disbursement` | The authorized loan task, using its current lifecycle stage.                                                                                                    |
| `REGISTRATION-{id}`, `prospect:{id}`                        | The authorized prospect registration.                                                                                                                           |
| `CRM-{applicationId}`                                       | The CRM application or the loan linked by verified CRM write-back.                                                                                              |
| `enrollment:{id}:ACTIVATION`                                | The existing client file link when the user has both `READ_CLIENT` and `READ_ENROLLMENT_STATUS`. The link is available independently of financial-panel access. |

## Pending accounts and enrollment consultation

Open **Pending clients and savings accounts** to reach the existing client activation and savings account pages. Each source loads only when this section is opened and the corresponding read grant is present. Savings rows are limited to submitted and approved applications. Client and group savings links use the owner on the account record. Records without a valid owner have no navigation link. This section shows account status and has no lifecycle aging.

Enrollment evidence is an optional, collapsed consultation below the tasks. It requires the savings plugin, not standard Apache Fineract. Set `MIFOS_ENABLE_ENROLLMENT_PIPELINE=true` in a deployed environment, or `window.env.enableEnrollmentPipeline=true` in the local runtime configuration, only where that plugin is installed. The flag defaults to false in development and production. No enrollment request runs until the enabled consultation is opened; it is not an authorization boundary.

The existing `TasksService.getEnrollmentCases` calls `GET /v2/onboarding/cases?view=enrollment` with only `view`, `clientId`, `limit` and `offset`. Errors are handled locally, including an inline unavailable message for 404 responses, without a duplicate global alert. The server remains responsible for tenant and office-hierarchy authorization. Frontend checks require both READ_CLIENT and READ_ENROLLMENT_STATUS, or the applicable all-functions read grant.

## Supported evidence and limits

This consultation is a read-only client enrollment projection, not the complete WEB-1480 prospect workflow. It includes active clients. Its single count, search and office filter apply only to the loaded page; the server total is separately labelled. Client IDs are not treated as prospect IDs or folios.

| Stage                                 | Mapping                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KYC                                   | Recorded `derivedKycStatus` from a verification: approved, pending, in progress, in review, or declined/rejected.                                             |
| PLD                                   | Approved AML evidence only when present, APPROVED and successful. NOT_APPROVED does not establish a PLD alert or block.                                       |
| Biometric                             | Approved face-match evidence only when present, APPROVED and successful.                                                                                      |
| Account level, card, internal control | Unknown: no authoritative assignment, card decision or final-review decision exists in the projection. Activation and generic KYC levels are not equivalents. |

Verification updates are recorded timestamps, not stage-entry times or generated audit events. The status summary is not a historical timeline. Needs Attention shows only recorded KYC review/rejection decisions on the loaded page. Notes and enrollment-status actions use the existing authorized client routes; the board sends no compliance decisions, notifications or escalations.

Portfolio-wide onboarding/aging/PLD metrics, current-stage aging, overdue identification, executive/account-level/status filters, N1/N2/N3 chips and issued/no-card decisions require additional authoritative contracts. Unsupported summary cards and filter controls are omitted.

## Tests

Synthetic Jest fixtures cover permissions, scope changes, debounce/selection races, timestamps, identity validation, canonical duplicate IDs, nullable owner names and client/group task routes. Mocked Playwright tests cover Financial Panel bookmarks, synchronization, pagination, history, report download and the enrollment deployment opt-in, including lazy requests, inline errors, themes and authorized navigation.

```sh
npm test -- --runInBand --coverage=false --testPathPattern='/onboarding-board/|/commercial-panel/|/dashboard.component.spec.ts$|/dashboard-translations.spec.ts$|/tasks.service.spec.ts$|/clients-view/enrollment-status/'
npm run playwright -- --config playwright.onboarding.config.ts --workers=1
npm run playwright -- --config playwright.operations.config.ts --workers=1
npm run lint
npm run build
```
