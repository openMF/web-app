# WEB-1421 Base Teller AML

The frontend supports the savings-plugin AML preview and escalation contract from backend commit `c5680ae`. The plugin accepts previews in `HOLD` mode. Its `REQUIRED` mode rejects startup until native Fineract can enforce AML at the posting boundary.

## Screening and authorization

| Contract under `/v2/base-teller/aml`                | Purpose                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /screenings`                                  | Screens a deposit, cash withdrawal, or credit payment using the operation, client, account, method, payment type, precise amount, currency, transaction date, and intent key. Requires `CREATE_BASE_TELLER_AML`, the transaction's native and plugin permissions, and a valid teller assignment. |
| `GET /screenings/{id}`                              | Reads current screening status for the originating operator. Requires `READ_BASE_TELLER_AML`.                                                                                                                                                                                                    |
| `GET /screenings/{id}/escalation`                   | Reads the operator's persisted form status.                                                                                                                                                                                                                                                      |
| `POST /screenings/{id}/escalation`                  | An independent reviewer with `REVIEW_BASE_TELLER_AML` issues the form. The deposit page exposes a reviewer action that accepts the screening reference.                                                                                                                                          |
| `GET /screenings/{id}/escalation/form`              | Retrieves the issued PDF after backend authorization. The client verifies its SHA-256 before preview, download, and printing.                                                                                                                                                                    |
| `POST /screenings/{id}/escalation/verify-signature` | Sends existing signature evidence for backend verification. Requires `VERIFY_SIGNATURE_BASE_TELLER_AML` and an authorized independent reviewer.                                                                                                                                                  |

The plugin resolves customer type and related parties, including legal representatives. It owns list classifications, compliance decisions, and the MXN cash-deposit thresholds. The Angular application displays the returned escalation decision and the returned signature verification status. The existing withdrawal service exposes cash and keeps check withdrawal unavailable.

The teller status response supplies a verdict, reason code, reference, timestamps and escalation requirement. Teller-facing list classifications, institution-approved notices, delivery status and acknowledgment APIs require a backend contract. Detailed evidence and delivery records remain permission-restricted in the plugin. The UI reads the teller-facing status and presents the reason codes.

## Posting hold

Savings deposits currently post through native `/v1/savingsaccounts/{id}/transactions?command=deposit`. The plugin `/v2/base-teller/deposits` and its withdrawal and credit endpoints are separate paths. Preview success has no effect on posting eligibility. New deposits, withdrawals, credit payments, check clearing, savings openings, and returned-check cash settlement remain held in this frontend.

Enabling posting requires native enforcement and a verified contract that atomically binds a current screening, required review and verified signatures to the exact transaction at execution. Covered paths need authoritative transaction lookup by the original request reference after ambiguous outcomes. The existing deposit recovery still checks native ledger evidence. Historical uncertain withdrawals retain their request reference for reconciliation without a replay.

## Verification

The Angular Jest and Playwright tests use synthetic evidence and exercise the shipping hold. Existing Jest tests for the retained transaction and receipt code use an isolated test override. The local Fineract Jersey serializer was exercised against the plugin records, including exact decimal request handling and epoch-seconds response timestamps. An isolated Fineract runtime in `HOLD` mode accepted the screening payload, returned `UNAVAILABLE` for missing approved policy, returned the persisted result to the originating operator, and denied lookup by another operator.

Live institution-provider verification remains dependent on configured policy, related-party data, synchronized sources, notification delivery and a signature verifier.
