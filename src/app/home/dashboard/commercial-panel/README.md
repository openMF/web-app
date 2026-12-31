# Commercial portfolio dashboard

The Commercial panel is a lazy, read-only tab of the home dashboard. It follows every credit application in origination: [WEB-1479](https://github.com/openMF/web-app/pull/4344) introduced it, [WEB-1670](https://github.com/openMF/web-app/pull/4584) and [WEB-1693](https://github.com/openMF/web-app/pull/4631) connected it to the full portfolio, and WEB-1840 adds the regulatory follow-up of version 1.3. It uses the existing Mifos theme and leaves the other dashboard tabs in place.

## Data

The savings plugin provides every figure. The panel does not calculate a score, a rule or a total; it checks that the totals add up and shows a value as unavailable when they do not.

| Read                                                                                                                             | Purpose                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v2/credit-applications/commercial-portfolio`                                                                               | KPIs, stage funnel, regulatory totals and one page of applications, all for the same filters and the user's office hierarchy                                       |
| `GET /v2/credit-applications/commercial-portfolio/applications/{id}/history` and `.../prospects/{applicationId}/history`         | Recorded events of the selected application                                                                                                                        |
| `GET /v2/credit-applications/{id}/origination-board/file-index` and `.../prospects/{applicationId}/origination-board/file-index` | Document index of the selected application. The server records who opened it, so the panel requests it only when the user presses the button, never from a refresh |

The panel supports older servers:

- A plugin without the WEB-1840 fields still fills the portfolio. The regulatory cards, the application type and the file index say that the server does not report them.
- A plugin without the portfolio endpoint shows the applications inactive for more than ten days, from `GET /v2/credit-applications/origination-dashboard`.
- A plugin without either endpoint opens the original prospect view, for users who can read prospects.

Only a missing endpoint opens an older view. A refused, failed or malformed response does not.

## Rules the panel follows

- **Unknown is not a result.** An application without a reported type is not shown as new, and a file that no source reports is neither complete nor missing.
- **A regulatory block is not inactivity.** Blocked and paused applications stay in the table, the funnel and the totals, whatever their traffic light.
- **Points before the final score** are labelled as accumulated or projected.
- **Identity** arrives masked from the server. The panel receives no complete `idHash`.
- **Navigation.** The Application ID opens the individual board: the one of the loan, for users who can read clients, or the one of the CRM application while there is no loan.

The panel refreshes every 30 seconds while the tab is visible, keeps the filters and the selection, and never starts a refresh while another one is running. If a refresh fails, the last data stays visible and is marked as not current. If the server refuses access, the data is cleared.

## Not available yet

- **SLA compliance** has no approved definition. The ten-day rule is a separate figure and does not replace it.
- **The encrypted customer file** has no verified route or access contract.
- **Twenty CRM data** needs a projection adapter in the plugin deployment. Without it, the values that come from the CRM are not reported.

## Verification

```sh
npx tsc --noEmit -p src/tsconfig.app.json
npm run test:typecheck
npm run lint
npm test -- --maxWorkers=2 src/app/home/dashboard src/app/loans/loans-view/credit-origination-status
npm run playwright -- --config playwright.commercial.config.ts --workers=1
npm run translations:extract
npm run build
```

The browser suite uses intercepted responses with synthetic data.
