/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator, Page } from '@playwright/test';

import { BasePage } from '../BasePage';
import { LOAN_ACCOUNT_VIEW_SELECTORS } from '../../config/selectors';
import { ROUTES } from '../../config/routes';
import { BEHAVIOR } from '../../config/behavior';

/**
 * LoanAccountViewPage — Page Object for the loan account general view
 * (`/#/clients/:cid/loans-accounts/:lid/general`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `LOAN_ACCOUNT_VIEW_SELECTORS`
 *   - routes:    `ROUTES.loanAccountView(clientId, loanId)`
 *   - behavior:  `BEHAVIOR.overlayDismissNeeded`
 *
 * ── Why `chooseAction()` searches three menus ───────────────────────
 *
 * `LoansAccountButtonConfiguration` spreads actions across a top-level
 * menu plus nested "Payments" and "More" submenus, and which bucket an
 * action lands in changes with account status. `Approve` is top-level
 * when pending; `Write Off` is under "More" when active. Encoding that
 * table into specs would make them break whenever the app reshuffles
 * its menu, so `chooseAction()` probes top-level, then Payments, then
 * More, and callers just name the action.
 */
export class LoanAccountViewPage extends BasePage {
  readonly url: string;

  /**
   * @param page - The Playwright Page instance.
   * @param clientId - Owning client id.
   * @param loanId - Loan account id.
   */
  constructor(
    page: Page,
    private readonly clientId: number,
    private readonly loanId: number
  ) {
    super(page);
    this.url = ROUTES.loanAccountView(clientId, loanId);
  }

  // ── Locators ───────────────────────────────────────────────────────

  /** The account actions (hamburger) menu trigger. */
  get actionsButton(): Locator {
    return this.page.locator(LOAN_ACCOUNT_VIEW_SELECTORS.actionsButton);
  }

  /** The nested "More" submenu trigger. */
  get moreMenuItem(): Locator {
    return this.page.getByRole('menuitem', { name: LOAN_ACCOUNT_VIEW_SELECTORS.moreSubmenuTrigger });
  }

  /** The nested "Payments" submenu trigger. */
  get paymentsMenuItem(): Locator {
    return this.page.getByRole('menuitem', { name: LOAN_ACCOUNT_VIEW_SELECTORS.paymentsSubmenuTrigger });
  }

  /** A menu item addressed by its visible label. */
  actionMenuItem(name: string): Locator {
    return this.page.getByRole('menuitem', { name, exact: true });
  }

  /** The colour-coded status dot; its tooltip carries the status text. */
  get statusBadge(): Locator {
    return this.page.locator(LOAN_ACCOUNT_VIEW_SELECTORS.statusBadge);
  }

  /** Success/error snackbar container. */
  get successSnackbar(): Locator {
    return this.page.locator(LOAN_ACCOUNT_VIEW_SELECTORS.successSnackbar);
  }

  /** The Material overlay backdrop. */
  get overlayBackdrop(): Locator {
    return this.page.locator(LOAN_ACCOUNT_VIEW_SELECTORS.overlayBackdrop);
  }

  /** A tab in the account-view navigation, by accessible name. */
  tab(name: string): Locator {
    return this.page.getByRole(LOAN_ACCOUNT_VIEW_SELECTORS.tabRole, { name });
  }

  /** Heading that carries the account number and the loan status. */
  get statusHeading(): Locator {
    return this.page.getByRole('heading', { name: LOAN_ACCOUNT_VIEW_SELECTORS.statusHeading });
  }

  /**
   * Totals row of the repayment schedule: due, paid and outstanding
   * amounts over all installments. Visible after {@link gotoSchedule}.
   */
  get scheduleTotalRow(): Locator {
    return this.page.getByRole('row', { name: LOAN_ACCOUNT_VIEW_SELECTORS.scheduleTotalRow });
  }

  /**
   * A row of the transactions table, by transaction type. Visible after
   * {@link gotoTransactions}.
   *
   * @param transactionType - Type as shown in the table, e.g.
   *   `'Disbursement'` or `'Repayment'`.
   */
  transactionRow(transactionType: string): Locator {
    return this.page
      .locator(LOAN_ACCOUNT_VIEW_SELECTORS.transactionRow)
      .filter({ has: this.page.getByRole('cell', { name: transactionType, exact: true }) });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the loan general view is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(new RegExp(`/clients/${this.clientId}/loans-accounts/${this.loanId}/general`));
    await this.waitForVisible(this.actionsButton, 30000);
  }

  /**
   * Dismisses an open Material overlay so subsequent clicks land.
   * No-op where `BEHAVIOR.overlayDismissNeeded` is false (React).
   */
  async dismissOverlay(): Promise<void> {
    if (!BEHAVIOR.overlayDismissNeeded) {
      return;
    }
    if (await this.overlayBackdrop.isVisible()) {
      await this.overlayBackdrop.click({ force: true });
      await this.overlayBackdrop.waitFor({ state: 'hidden', timeout: 10000 });
    }
  }

  /** Opens the account actions menu. */
  async openActionsMenu(): Promise<void> {
    await this.actionsButton.click();
    await this.page.getByRole('menu').first().waitFor({ state: 'visible', timeout: 10000 });
  }

  /**
   * Opens the requested action, probing the top-level menu and then
   * each nested submenu in turn.
   *
   * @param name - Action label, e.g. `'Approve'`, `'Disburse'`,
   *   `'Undo Approval'`, `'Undo Disbursal'`, `'Reject'`.
   */
  async chooseAction(name: string): Promise<void> {
    await this.openActionsMenu();

    const target = this.actionMenuItem(name);
    if (await target.isVisible().catch(() => false)) {
      await target.click();
      return;
    }

    for (const submenu of [
      this.paymentsMenuItem,
      this.moreMenuItem
    ]) {
      if (!(await submenu.isVisible().catch(() => false))) {
        continue;
      }
      await submenu.click();
      if (await target.isVisible().catch(() => false)) {
        await target.click();
        return;
      }
    }

    throw new Error(
      `LoanAccountViewPage.chooseAction: "${name}" was not found in the top-level menu, Payments, or More. ` +
        `Check the account status — LoansAccountButtonConfiguration only renders actions valid for the current state.`
    );
  }

  /** Activates a tab by its visible label. */
  async gotoTab(name: string): Promise<void> {
    const tab = this.tab(name);
    await this.waitForVisible(tab, 10000);
    await tab.click();
  }

  /**
   * Waits until the loan account is shown on any of its tabs.
   *
   * Approve and Disburse return to the general tab, which
   * {@link waitForLoad} checks. A payment returns to the transactions
   * tab instead, so a spec that only needs "back on the account" waits
   * with this.
   */
  async waitForAnyTab(): Promise<void> {
    await expect(this.page).toHaveURL(
      new RegExp(`/clients/${this.clientId}/loans-accounts/${this.loanId}/(?!actions/)`)
    );
    await this.waitForVisible(this.actionsButton, 30000);
  }

  /**
   * Activates a tab and waits until it reports itself selected.
   *
   * Right after an action the account view is still settling, and a
   * click on a tab can take the focus without switching the tab. So
   * the click is repeated until the tab is selected.
   */
  private async selectTab(name: string): Promise<void> {
    const tab = this.tab(name);
    await expect(async () => {
      await this.gotoTab(name);
      await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 2000 });
    }).toPass({ timeout: 20000 });
  }

  /** Opens the repayment schedule of the loan and waits for its totals. */
  async gotoSchedule(): Promise<void> {
    await this.selectTab(LOAN_ACCOUNT_VIEW_SELECTORS.scheduleTab);
    await this.waitForVisible(this.scheduleTotalRow, 15000);
  }

  /** Opens the transactions of the loan and waits for the first row. */
  async gotoTransactions(): Promise<void> {
    await this.selectTab(LOAN_ACCOUNT_VIEW_SELECTORS.transactionsTab);
    await this.waitForVisible(this.page.locator(LOAN_ACCOUNT_VIEW_SELECTORS.transactionRow).first(), 15000);
  }

  /**
   * Opens the journal entries of a transaction through its row menu.
   * Call {@link gotoTransactions} first.
   *
   * @param transactionType - Type as shown in the table, e.g.
   *   `'Disbursement'` or `'Repayment'`. With several transactions of
   *   the same type the first row is used.
   */
  async openJournalEntriesOf(transactionType: string): Promise<void> {
    const row = this.transactionRow(transactionType).first();
    await this.waitForVisible(row, 15000);
    await row.locator(LOAN_ACCOUNT_VIEW_SELECTORS.transactionMenuButton).click();
    await this.actionMenuItem(LOAN_ACCOUNT_VIEW_SELECTORS.viewJournalEntriesMenuItem).click();
  }
}
