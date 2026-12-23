/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator, Page } from '@playwright/test';

import { BasePage } from '../BasePage';
import { ROUTES } from '../../config/routes';
import { JOURNAL_ENTRY_TRANSACTION_SELECTORS } from '../../config/selectors';

/**
 * JournalEntryTransactionPage — Page Object for the journal entries of
 * one transaction.
 *
 * `navigate()` opens the page by its address. A user gets here from
 * an account, through "View Journal Entries" in the row menu of a
 * transaction (`LoanAccountViewPage.openJournalEntriesOf()`,
 * `SavingsAccountViewPage.openJournalEntriesOf()`); a spec that follows
 * that link calls {@link waitForLoad} afterwards.
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `JOURNAL_ENTRY_TRANSACTION_SELECTORS`
 *   - routes:    `ROUTES.journalEntryTransaction(transactionId)`
 */
export class JournalEntryTransactionPage extends BasePage {
  readonly url: string;

  /**
   * @param page - The Playwright Page instance.
   * @param ledgerTransactionId - Ledger id of the transaction, `L<id>`
   *   for a loan transaction and `S<id>` for a savings one.
   */
  constructor(
    page: Page,
    private readonly ledgerTransactionId: string
  ) {
    super(page);
    this.url = ROUTES.journalEntryTransaction(ledgerTransactionId);
  }

  // ── Locators ───────────────────────────────────────────────────────

  /** Transaction id in the header, e.g. `#L12`. */
  get transactionId(): Locator {
    return this.page.locator(JOURNAL_ENTRY_TRANSACTION_SELECTORS.transactionId);
  }

  /** Every posting of the transaction. */
  get entryRows(): Locator {
    return this.page.locator(JOURNAL_ENTRY_TRANSACTION_SELECTORS.entryRow);
  }

  /** Postings on the debit side. */
  get debitRows(): Locator {
    return this.page.locator(JOURNAL_ENTRY_TRANSACTION_SELECTORS.debitRow);
  }

  /** Postings on the credit side. */
  get creditRows(): Locator {
    return this.page.locator(JOURNAL_ENTRY_TRANSACTION_SELECTORS.creditRow);
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the entries of this transaction are shown. */
  async waitForLoad(): Promise<void> {
    await this.waitForVisible(this.transactionId, 30000);
    await expect(this.transactionId).toHaveText(`#${this.ledgerTransactionId}`);
    await this.waitForVisible(this.entryRows.first(), 15000);
  }
}
