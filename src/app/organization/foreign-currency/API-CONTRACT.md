# WEB-1264 REST contract and capabilities

The administrative rate endpoints follow WEB-1863 BE-01, savings-plugin commit `a21969d` (see "Branch rate publication"). For everything else the source of truth is savings-plugin commit `7e38b329b34d9bf0f5cc0586248d55110e022cb8`, especially `FxData`, `FxValidation`, `FxRateService`, `FxTellerService`, `FxRatesApiResource`, `FxTellerApiResource`, and migration `078-create-foreign-currency-drafts.xml`. The supplied backend implementation report and `target/web1264-evidence/verification.json` were absent; source, current builds, and current requests were inspected instead.

All paths below are relative to `/fineract-provider/api`. Basic authentication and the `Fineract-Platform-TenantId` header use the existing application interceptors. The backend authorizes office hierarchy, operator, customer, and drawer; the UI never supplies an authoritative teller/branch override.

| Method and resource                         | Parameters/body                                                                                            | Response                                                                                                   | Required authority                                            | Mutation / capability                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| GET `/v2/foreign-currency/rates/context`    | None                                                                                                       | `FxRateContext`                                                                                            | `READ_BASE_TELLER_FX_RATE`                                    | Read; enabled                                                                 |
| GET `/v2/foreign-currency/rates`            | Optional `officeId`, ISO `effectiveDate`, `status` (`DRAFT` or `PUBLISHED`), `offset >= 0`, `limit 1..100` | `FxDraft[]`, effective date and ID descending                                                              | `READ_BASE_TELLER_FX_RATE`                                    | Read; enabled                                                                 |
| GET `/v2/foreign-currency/rates/{id}`       | Persisted draft ID                                                                                         | `FxDraft`                                                                                                  | `READ_BASE_TELLER_FX_RATE`                                    | Read; enabled                                                                 |
| GET `/v2/foreign-currency/rates/{id}/audit` | Persisted draft ID                                                                                         | `FxAudit[]`, all revisions through selected version for same office/date/pair                              | `READ_BASE_TELLER_FX_RATE`                                    | Read; enabled; no separate audit authority exists                             |
| POST `/v2/foreign-currency/rates/preview`   | `FxRateRequest` without token                                                                              | `FxRatePreview`, previous/proposed branches and operator-bound `previewToken`                              | `CREATE_BASE_TELLER_FX_RATE` or `PUBLISH_BASE_TELLER_FX_RATE` | Read-only review; enabled                                                     |
| POST `/v2/foreign-currency/rates`           | Exact reviewed `FxRateRequest` plus returned `previewToken`                                                | Newly persisted `FxDraft[]`                                                                                | `CREATE_BASE_TELLER_FX_RATE`                                  | Writes immutable DRAFT revisions and DRAFT_CONFIRMED audit rows only; enabled |
| POST `/v2/foreign-currency/rates/publish`   | Exact reviewed `FxRateRequest` plus returned `previewToken`                                                | `FxPublication`: `PUBLISHED` with revisions and branch activations, or `PENDING_APPROVAL` with `commandId` | `PUBLISH_BASE_TELLER_FX_RATE`                                 | Publishes every branch of the request or none; see "Branch rate publication"  |
| GET `/audits/{commandId}`                   | Native Fineract resource                                                                                   | `processingResult` of a request that waits for approval                                                    | `READ_AUDIT`                                                  | Read; only used by users who have it                                          |

`ALL_FUNCTIONS` is accepted by method security. These FX method annotations do **not** accept `ALL_FUNCTIONS_READ` alone. Navigation, direct-route guards, and action checks match the explicit FX authorities even if the application's general RBAC display flag is disabled. Native client read also accepts its existing native read authority semantics. Teller transactions are described in [their own section](#teller-purchases-and-sales-web-1863).

All endpoints can return 401 for unauthenticated requests, 403 for authorization failures, and 5xx for infrastructure errors. Actual FX domain validation uses **403**, not the hypothetical 422 codes from the task. Unknown routes return 404. In particular, out-of-scope branches and missing/inaccessible draft IDs return domain-rule 403. Frontend fallback handling additionally covers 404, 409, 422, offline status 0 and request timeouts without exposing developer messages, SQL, or stack traces.

## DTOs and validation

Exact TypeScript fields are in `foreign-currency.models.ts`. Monetary JSON response tokens use the existing cash-exchange parser; monetary requests are serialized as exact numeric tokens without converting decimal strings to floating point.

`FxRateRequest`:

```json
{
  "effectiveDate": "2026-10-21",
  "baseCurrency": "USD",
  "quoteCurrency": "EUR",
  "dailyBaseRate": 2.350000000001,
  "branches": [{ "officeId": 18, "expectedVersion": 1, "buyPoints": -1, "sellPoints": 2 }],
  "previewToken": "returned-by-real-preview"
}
```

EUR here is an enabled **draft quote currency**, not an approved national currency or a calculated trading rate. Dates are ISO dates with year >= 1; no effective-date activation policy is invented. The backend accepts 1..100 unique branches, nonnegative expected versions below Long.MAX_VALUE, exact DECIMAL(32,12) values, positive base rate, and signed uninterpreted points. Both currencies must be configured and distinct; base must be USD. The UI reviews every selected branch in one request and uses a token once, right after its confirmation. Confirmation repeats version/token validation under branch locks. Saving a draft never publishes.

## Structured domain errors

All codes start with `error.msg.base.teller.fx.`. Actual suffixes include:

- Requests/storage: `request.required`, `request.invalid`, `request.malformed`, `date.invalid`, `decimal.invalid`, `branches.invalid`, `branch.invalid`, `page.invalid`, `reference.invalid`.
- Scope/context: `branch.forbidden`, `office.required`, `cashier.required`, `cashier.assignment`, `search.invalid`, `customer.inactive`, `customer.not.found`, `identification.required`, `identification.invalid`.
- Rates/currency: `version.conflict`, `preview.stale`, `rate.not.found`, `rate.context`, `rate.stale`, `currency.pair`, `currency.disabled`, `currency.precision`, `amount.precision`.
- Cash: `quantity.invalid`, `denominations.required`, `denomination.invalid`, `denomination.unsupported`, `denomination.configuration`, `denominations.total`, `denominations.usd.total`, `inventory.insufficient`, `inventory.overflow`.
- Guards: `operation.unsupported`; `operation.required` rejects a missing operation internally.

With plugin versions from before WEB-1863, publication and execution capabilities are false. The backend then lists these seven pending policy approvals: national currency; trading-rate convention; branch points formula; rounding/limits; activation/reauthentication; customer identification; accounting/atomic execution. Every blocker and visible FX string has a translation in all 14 locale files, including es-CL.

## Branch rate publication (WEB-1863)

- **Convention.** Rates are MXN per USD and points are signed: effective rate = daily rate + points. `18.2500` with `-0.4500` and `+0.3500` gives `17.8000` and `18.6000`. The page adds exact decimals to show the result while typing; the confirmation shows the values of the server preview.
- **Context.** `branchActivations` and `rateDisplayDecimals` exist since BE-01. Without them the page offers drafts only. `nationalCurrency` is absent, and `publicationEnabled` is false, until USD and MXN are both enabled.
- **Limits.** Publication works for USD/MXN and the current business date only, for 1 to 100 branches that share one daily rate. `expectedVersion` is the newest revision of the branch and date in any status, or 0.
- **Permissions.** A user with `PUBLISH_BASE_TELLER_FX_RATE` but without `CREATE_BASE_TELLER_FX_RATE` can only publish the newest draft unchanged.
- **Maker-checker.** `PENDING_APPROVAL` is not a publication. The page reports it as pending until the published revision appears, or until the audit entry says `Rejected` for users who may read audits.
- **Activation.** `branchActivations` describe the current business date: `NO_PUBLISHED_RATE`, `NO_ACTIVE_SESSION`, `RESTART_PENDING` or `SYNCHRONIZED`, with the published revision and the number of sessions that still have to restart. The revision each session works with is not part of the contract. Only a new sign-in of the teller activates a rate. Reading the status never does.
- **Errors.** Domain errors are 403 with the code in `errors[]`, so a 403 alone does not mean that a permission is missing. New codes: `publication.pair.unsupported`, `publication.date.unsupported`, `publication.draft.required`, `rate.effective.invalid`.
- **Lost answers.** When no answer arrives, the page reports an unconfirmed result and reads the revisions again. It reports success only if the next revision of every branch has exactly the values sent and was created by the same operator.

## Teller purchases and sales (WEB-1863)

The source of truth for this section is savings-plugin commit `71f0720` (BE-02, pull request 214, not merged when this was written). Paths are relative to `/v2/base-teller/foreign-currency`. Null fields are omitted from responses.

| Resource                                    | Use in the UI                                                                       | Required authority                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| GET `/context`                              | Drawer, business date, `capabilities`, `rateActivation` of the signed-in session    | `READ_BASE_TELLER_FX`                                      |
| GET `/customers`                            | `clientNumber` (exact) or `name` (contains), `offset`, `limit 1..100`               | `READ_BASE_TELLER_FX` and client read                      |
| GET `/denominations?currencyCode=`          | Active denominations and the pieces in the drawer                                   | `READ_BASE_TELLER_FX`                                      |
| POST `/sales/quote`, `/purchases/quote`     | `{ usdAmount }`; returns the applied rate and the only MXN amount the UI shows      | `CREATE_BASE_TELLER_FX_SALE` / `_PURCHASE`                 |
| POST `/sales/preview`, `/purchases/preview` | Validates the whole trade; returns the General Transaction table and `previewToken` | `CREATE_BASE_TELLER_FX_SALE` / `_PURCHASE` and client read |
| POST `/sales`, `/purchases`                 | The previewed request plus `previewToken` and `idempotencyKey`; returns the trade   | `CREATE_BASE_TELLER_FX_SALE` / `_PURCHASE` and client read |
| GET `/transactions?idempotencyKey=`         | Outcome of an unanswered execution; 404 `transaction.not.found` = nothing committed | `READ_BASE_TELLER_FX`                                      |
| GET `/transactions/{id}/receipt`            | Persisted receipt for a reprint                                                     | `REPRINT_BASE_TELLER_FX`                                   |
| GET `/clients/{id}/identifiers` (Fineract)  | Registered identifications of the customer of a purchase                            | `READ_CLIENTIDENTIFIER`                                    |

Rules the UI relies on:

- **Direction.** A sale receives MXN and delivers USD at the activated sale rate. A purchase receives USD and delivers MXN at the activated purchase rate. The `generalTransaction` rows are written from the side of the drawer.
- **Rate.** Only `rateActivation.activeSaleRate` and `activePurchaseRate` are shown. `RESTART_REQUIRED` means a newer rate was published; the session keeps trading at its own. Without an activation, or with `capabilities.executionEnabled` false (an older plugin reports neither), both operations stay closed and the `blockers` are listed.
- **Amounts.** The UI never multiplies. It sends `usdAmount` as an exact numeric token and shows the amounts of the quote, the preview and the trade as the backend returned them.
- **Identification.** A purchase sends an `identifierId` of the selected customer and a `reference` of 1 to 100 printable characters. Both are optional for a sale; the UI omits them.
- **Preview.** A preview is executable only with `status: READY`, `executable: true` and a `previewToken`. Any change of an input discards it. It serves one execution.
- **Execution.** One `idempotencyKey` is created per reviewed preview and kept in the session storage, without amounts or customer data, until the outcome is known. After a timeout, a connection loss or a 408, 409, 425, 429 or 5xx answer the UI looks the key up before it says anything. Only `transaction.not.found` allows a repetition, with the same key. That key also stays in use if the teller reviews the trade again, and an `idempotency.conflict` is answered by showing the trade the key committed.
- **Transaction History.** One row `FX_TRANSACTION:<id>` per trade. `inflow` and `outflow` are 0 and there is no single currency; the amounts are in `foreignCurrency`. The backend refuses the reversal of these rows, so none is offered.

Trade errors use the prefix above or `error.msg.base.teller.cash.exchange.` for the rules shared with the drawer (`drawer.closed`, `inventory.unknown`, `multi.deposit.session.active`). They arrive as HTTP 403, so the UI reads the code first and reports a missing permission only when there is none. `fx-trade-error.ts` holds the mapping.
