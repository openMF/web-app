# Operations dashboard

Read-only workspace for pending onboarding and loan tasks, shown as the last (lazy) tab of the home Dashboard. Analytics stays the landing tab.

## Data sources

| Queue                  | Endpoint                                   | Permissions                             |
| ---------------------- | ------------------------------------------ | --------------------------------------- |
| Prospect registrations | `GET /v2/prospects`                        | `READ_PROSPECT`                         |
| Client activation      | `GET /v2/onboarding/cases?view=enrollment` | `READ_CLIENT`, `READ_ENROLLMENT_STATUS` |
| Loan approval          | `GET /v2/credit-applications?status=100`   | `READ_LOAN`                             |
| Disbursement           | `GET /v2/credit-applications?status=200`   | `READ_LOAN`                             |
| Activity and history   | `GET /audits` (entity `LOAN`)              | `READ_AUDIT`, `READ_LOAN`               |

The `/v2/*` endpoints come from a back-end plugin, not Fineract core. All queue reads handle errors locally (`HANDLE_HTTP_ERROR_LOCALLY` / `skipErrorHandler`), so a missing plugin shows the inline "failed to load" state and no global alert.

Each queue loads 25 rows per page. Counts, filters and age sorting cover the loaded pages only. The one exception is the loan approval count, which is the server total.

## Aging

Only loan approvals have an age, taken from `submittedOnDate` and the business date: 1–5 days, 6–10 days, over 10 days. The other queues show "Unknown" because the API gives no reliable stage start date.

## Deep links

The Onboarding and Commercial boards link to `/dashboard?operationsTask=<key>`, which opens this tab and selects the task. Valid keys are `prospect:<id>`, `enrollment:<clientId>:ACTIVATION`, `loan:<id>:approval` and `loan:<id>:disbursement`. A loan or activation task that isn't on a loaded page is looked up by ID. Prospects have no ID lookup yet.

## Not implemented

These need back-end contracts first and are tracked as follow-ups to WEB-1481: global prospect counts and aging, the 10-day rule and escalation, portfolio, PAR 30 and collections metrics, task ownership and assignment, and task actions.
