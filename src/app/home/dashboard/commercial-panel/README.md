# Commercial portfolio dashboard

The Commercial panel extends the lazy, read-only dashboard introduced by [WEB-1479](https://github.com/openMF/web-app/pull/4344). It uses the existing Mifos theme and leaves the other dashboard tabs in place.

## Verified backend data

The available source contract is the Savings Plugin [WEB-1669 v1.3 backend](https://github.com/AnvayKharb/savings-plugin/tree/WEB-1669-BE01-credit-origination-v13). Its `CreditApplicationApiResource`, `CreditOriginationDashboardRequest`, `CreditOriginationDashboardData`, and `CreditOriginationBoardData` define these reads.

- `GET /v2/credit-applications/origination-dashboard` requires loan read permission and applies the user's office hierarchy. It accepts `officeId`, `productId`, `customerProfile`, `offset`, and `limit`. It returns active applications, the count inactive for more than ten days, the ten-day rule numerator and measured population, finalized score counts by outcome, current-stage distribution, and a page of overdue applications ordered by inactivity descending. The table explicitly identifies this overdue scope. The origination KPI subtracts the Recovery count from the backend active-application aggregate. Score distribution shows the full WEB-1669 active cohort. A zero measured population leaves ten-day compliance unavailable. CRM projection failures can leave the cohort incomplete.
- `GET /v2/credit-applications/{creditApplicationId}/origination-board` and `GET /v2/credit-applications/prospects/{applicationId}/origination-board` provide the selected application's stages, finalized score, and recorded human decisions with actors and timestamps. The list provides outcomes. The selected row can additionally show the numerical score and CRM stage evidence when the board supplies it.
- A linked application with client access can open the existing `/clients/:clientId/loans-accounts/:creditApplicationId/origination-status` route. CRM-only applications can show their read-only details directly in the panel.

Branch, product, and customer profile changes reload the aggregate results and table together and reset pagination. Stale requests are canceled when the query changes. Manual and automatic refreshes share the active query, preserve selection where possible, and skip an in-flight refresh. The dashboard refreshes once a minute while visible and rechecks when the browser tab becomes visible. A failed refresh identifies the last successful data as stale, and access denial clears the data. Missing last-action timestamps keep inactivity unknown.

An older dashboard response or an absent dashboard endpoint can open the original WEB-1479 prospect view for users with prospect read permission. That view still uses `GET /v2/prospects` for debounced prospect search, office filtering, stable pagination, and reported prospect snapshots.

## Full portfolio interface and WEB-1670 BE-01 dependency

The full view supports application/customer search, branch, product, profile, executive, stage and inactivity filters, clickable funnel stages, and inactivity sorting. It renders the six KPIs, stage conversion rates and counts, score outcomes, per-row phase progress, and a CRM audit timeline from its typed source. The UI cancels the previous query immediately when search input changes and waits 300 ms before requesting new results.

`CommercialPortfolioSource` is a frontend view-model boundary. The production provider exposes the overdue scope and only sends verified WEB-1669 request parameters. Tests inject a full-cohort fixture provider in `commercial-portfolio.component.spec.ts` to exercise the full interface, including authoritative fixture scores and conversion rates. The fixture has no production registration or HTTP endpoint. The full-portfolio controls require a source that declares the full scope.

The full commercial portfolio contract was unavailable for this implementation. Stage conversion needs a transition cohort, and the current stage distribution only counts applications presently in each stage. The cycle-time metric needs a completed-origination cohort. The Action Required rate needs authoritative CRM status totals. WEB-1669 explicitly leaves SLA compliance undefined pending business-hour calibration.

A full application page with matching aggregates is required to enable application/customer search, executive and stage filters, selectable aging categories, and server-side aging sort controls in production. The WEB-1669 page covers overdue applications and supports one fixed order. A complete CRM timeline, a dedicated route for an unlinked CRM application, and the encrypted customer file also need verified contracts and access rules. The current board exposes recorded decisions and stage evidence for the selection.

## Verification

```sh
npx tsc --noEmit -p src/tsconfig.app.json
npm run test:typecheck
npx tsc --noEmit -p tsconfig.playwright.json
npm run lint
npm test -- --maxWorkers=2
NG_BUILD_MAX_WORKERS=2 npm run playwright -- --config playwright.commercial.config.ts --workers=1
npm run translations:extract
NG_BUILD_MAX_WORKERS=2 npm run build
```

The browser suite uses intercepted WEB-1479 and WEB-1669 responses. The component suite exercises the full portfolio against the injected fixture, including shared filter scope, aging boundaries, sort order, audit history, and authorized navigation.
