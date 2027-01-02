/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Layer 3 — Page Object barrel.
 *
 * Re-exports every concrete page object so specs can import them
 * through a single, stable entry point:
 *
 *     import { ClientsListPage, CreateClientPage } from '../pages';
 *
 * The barrel keeps spec files insulated from page-object file moves
 * and lets the React counterpart export an identically-shaped module
 * — making the cross-framework portability swap a path-only change.
 *
 * Re-exporting the supporting types (e.g. `GeneralStepData`) lets
 * specs build typed payloads without reaching into individual page
 * object files.
 */

export { BasePage } from './BasePage';

/**
 * Angular Material overlay helpers. Exported from the pages barrel so
 * new page objects reach for the shared implementation rather than
 * re-deriving the trigger → overlay click sequence. The React port
 * exports the same names from its own Radix-based module, so page
 * objects swap by changing this barrel only.
 */
export {
  selectOption,
  selectFilteredOption,
  fillDateField,
  fillIfVisible,
  confirmDialog,
  type SelectOptionOptions
} from './material-form-helpers';

export { LoginPage } from './login.page';
export { ClientsListPage } from './clients-list.page';
export {
  CreateClientPage,
  type LegalForm,
  type GeneralStepData,
  type FamilyMemberData,
  type AddressData
} from './create-client.page';
export { ClientViewPage } from './client-view.page';
export { CloseClientPage } from './close-client.page';
export { ActivateClientPage } from './client-actions/activate-client.page';
export { RejectClientPage } from './client-actions/reject-client.page';
export { WithdrawClientPage } from './client-actions/withdraw-client.page';
export { ReactivateClientPage } from './client-actions/reactivate-client.page';
export { TransferClientPage } from './client-actions/transfer-client.page';

// ── Client charge page objects ─────────────────────────────────────

export { AddChargePage } from './charges/add-charge.page';
export { ClientChargesPage } from './charges/client-charges.page';
export { ChargeViewPage } from './charges/charge-view.page';

// ── Loan account page objects ──────────────────────────────────────

export { CreateLoanAccountPage } from './loans/create-loan-account.page';
export { LoanAccountViewPage } from './loans/loan-account-view.page';
export { LoanAccountActionPage, type LoanAccountAction } from './loans/loan-account-action.page';

// ── Savings account page objects ───────────────────────────────────

export { CreateSavingsAccountPage } from './savings/create-savings-account.page';
export { SavingsAccountViewPage } from './savings/savings-account-view.page';
export { SavingsAccountActionPage, type SavingsAccountAction } from './savings/savings-account-action.page';
export { SavingsTransactionPage, type SavingsTransactionType } from './savings/savings-transaction.page';

// ── Group page objects ─────────────────────────────────────────────

export { CreateGroupPage } from './groups/create-group.page';
export { GroupViewPage } from './groups/group-view.page';
export { ManageGroupMembersPage, MANAGE_MEMBERS_ACTION } from './groups/manage-group-members.page';

// ── Client KYC page objects ────────────────────────────────────────

export { ClientIdentifiersPage } from './kyc/client-identifiers.page';
export { ClientNotesPage } from './kyc/client-notes.page';
export { FamilyMembersPage, type FamilyMemberFormData } from './kyc/family-members.page';

// ── Reports page objects ───────────────────────────────────────────

export { ReportsCatalogPage } from './reports/reports-catalog.page';
export { RunReportPage, type RunReportTarget } from './reports/run-report.page';

// ── Accounting page objects ────────────────────────────────────────

export { ChartOfAccountsPage } from './accounting/chart-of-accounts.page';
export { CreateGlAccountPage, type GlAccountFormData } from './accounting/create-gl-account.page';
export { JournalEntryTransactionPage } from './accounting/journal-entry-transaction.page';
