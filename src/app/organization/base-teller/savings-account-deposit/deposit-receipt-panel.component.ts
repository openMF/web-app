/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  effect,
  inject,
  input,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { Observable, Subscription, finalize } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { resolveLocale } from '../workspace/teller-workspace.view';
import { BaseTellerMultiDepositService } from './base-teller-multi-deposit.service';
import { DepositReceiptExportService, DepositReceiptField } from './deposit-receipt-export.service';
import {
  BaseTellerDepositReceipt,
  ReceiptOutcome,
  SessionReceipt,
  clearingLabels,
  currencyPlaces,
  depositStatusLabels,
  formatDecimal,
  formatInstant,
  receiptOutcome,
  receiptOutcomeLabels,
  sessionReceiptStatusLabels
} from './deposit-checks.models';
import { AllocationStatus, allocationLabels, sessionAmount } from './multi-deposit.models';

type ReceiptSource = { kind: 'deposit'; receiptNumber: string } | { kind: 'session'; sessionId: number };
type LoadState = 'loading' | 'ready' | 'missing' | 'denied' | 'error';

const PRINTING_CLASS = 'deposit-receipt-printing';

/**
 * Read-only receipt for one Base Teller deposit or a whole cash session. Every value comes from the persisted
 * receipt; printing, downloading and reprinting never send a financial request.
 */
@Component({
  selector: 'mifosx-deposit-receipt-panel',
  templateUrl: './deposit-receipt-panel.component.html',
  styleUrls: ['./deposit-receipt-panel.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatProgressSpinner
  ],
  // Print isolation has to reach the page outside this component; every rule is namespaced.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'deposit-receipt-panel' }
})
export class DepositReceiptPanelComponent {
  private readonly workflow = inject(BaseTellerMultiDepositService);
  private readonly exporter = inject(DepositReceiptExportService);
  private readonly translate = inject(TranslateService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(ElementRef<HTMLElement>);

  /** One deposit's receipt, read by receipt number. */
  readonly receiptNumber = input<string | null>(null);
  /** The consolidated receipt of a cash session. Ignored when `receiptNumber` is set. */
  readonly sessionId = input<number | null>(null);
  /** A receipt the server just returned for `receiptNumber`; reprints always read the stored copy again. */
  readonly initial = input<BaseTellerDepositReceipt | null>(null);

  readonly state = signal<LoadState>('loading');
  readonly deposit = signal<BaseTellerDepositReceipt | null>(null);
  readonly session = signal<SessionReceipt | null>(null);
  readonly reprinted = signal(false);
  readonly exporting = signal(false);
  readonly exportFailed = signal(false);

  readonly clearingLabels = clearingLabels;
  readonly depositStatusLabels = depositStatusLabels;
  readonly receiptOutcomeLabels = receiptOutcomeLabels;
  readonly sessionStatusLabels = sessionReceiptStatusLabels;
  readonly stateMessages: Record<'missing' | 'denied' | 'error', string> = {
    missing: extract('depositReceipts.missing'),
    denied: extract('depositReceipts.denied'),
    error: extract('depositReceipts.error')
  };

  constructor() {
    // A new source (another deposit, another session) or a newer server copy replaces what is shown.
    effect(() => {
      const source = this.source();
      const initial = this.initial();
      untracked(() => {
        this.loading?.unsubscribe();
        this.reprinted.set(false);
        this.deposit.set(null);
        this.session.set(null);
        if (source?.kind === 'deposit' && initial?.receiptNumber === source.receiptNumber) {
          this.deposit.set(initial);
          this.state.set('ready');
          this.cdr.markForCheck();
        } else if (source) {
          this.load();
        } else {
          this.state.set('error');
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      this.host.nativeElement.ownerDocument.defaultView?.removeEventListener('afterprint', this.endPrint);
      this.endPrint();
    });
  }

  private source(): ReceiptSource | null {
    const receiptNumber = this.receiptNumber();
    const sessionId = this.sessionId();
    if (receiptNumber) return { kind: 'deposit', receiptNumber };
    return sessionId != null && Number.isSafeInteger(sessionId) ? { kind: 'session', sessionId } : null;
  }

  get locale(): string {
    return resolveLocale(this.translate.currentLang || this.translate.defaultLang);
  }

  get outcome(): ReceiptOutcome | null {
    const receipt = this.deposit();
    return receipt ? receiptOutcome(receipt) : null;
  }

  /** The balance after the deposit, shown only once the native posting is confirmed; otherwise null. */
  get creditedBalance(): string | null {
    const receipt = this.deposit();
    return this.outcome === 'posted' && receipt?.resultingBalance != null ? this.money(receipt.resultingBalance) : null;
  }

  /** A persisted check deposit that has not cleared must never read as a posted credit. */
  get pendingCollection(): boolean {
    const session = this.session();
    return (
      this.outcome === 'pending' || (!!session && (sessionAmount(session.summary.pendingCheckDeposits, 6) ?? 0n) > 0n)
    );
  }

  get identifier(): string {
    return this.deposit()?.receiptNumber ?? this.session()?.receiptNumber ?? '';
  }

  money(value: unknown, currency = this.currency): string {
    return (
      formatDecimal(value, currency, this.locale) ?? (value == null || value === '' ? '—' : `${value} ${currency}`)
    );
  }

  instant(value: unknown): string {
    return formatInstant(value, this.locale) ?? '—';
  }

  get currency(): string {
    return this.deposit()?.currencyCode ?? this.session()?.currencyCode ?? '';
  }

  /** Display total of two server-reported posted figures; it is not an account balance. */
  get postedTotal(): string {
    const summary = this.session()?.summary;
    const places = currencyPlaces(this.currency, this.locale);
    if (!summary || places == null) return '—';
    const cash = sessionAmount(summary.cashDeposits, places);
    const checks = sessionAmount(summary.postedCheckDeposits, places);
    if (cash == null || checks == null) return '—';
    const digits = (cash + checks).toString().padStart(places + 1, '0');
    return this.money(places ? digits.slice(0, -places) + '.' + digits.slice(-places) : digits);
  }

  lineLabel(status: string): string {
    return allocationLabels[status as AllocationStatus] ?? status;
  }

  get sessionLines() {
    return (this.session()?.deposits ?? []).filter((line) => line.lineStatus !== 'PENDING_COLLECTION');
  }

  get pendingLines() {
    return (this.session()?.deposits ?? []).filter((line) => line.lineStatus === 'PENDING_COLLECTION');
  }

  private loading?: Subscription;

  load(reprint = false): void {
    const source = this.source();
    this.loading?.unsubscribe();
    if (!source) return;
    this.state.set('loading');
    this.exportFailed.set(false);
    const request: Observable<BaseTellerDepositReceipt | SessionReceipt> =
      source.kind === 'deposit'
        ? this.workflow.depositReceipt(source.receiptNumber)
        : this.workflow.sessionReceipt(source.sessionId);
    this.loading = request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.cdr.markForCheck())
      )
      .subscribe({
        next: (receipt) => {
          if (!this.accept(receipt)) {
            this.state.set('error');
            return;
          }
          this.state.set('ready');
          if (reprint) {
            this.reprinted.set(true);
            this.cdr.detectChanges();
            this.print();
          }
        },
        error: (error: unknown) => {
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          const body = error instanceof HttpErrorResponse ? JSON.stringify(error.error ?? '') : '';
          this.state.set(
            status === 404 || body.includes('receipt.not.found') ? 'missing' : status === 403 ? 'denied' : 'error'
          );
        }
      });
  }

  /** Reads the stored receipt again before printing. It never posts or regenerates a transaction. */
  reprint(): void {
    if (this.state() === 'loading' || this.exporting()) return;
    this.load(true);
  }

  /**
   * Browser printing only: the page has no printer SDK, so the operating system dialog chooses the printer. Only this
   * panel is printed while the namespaced print class is set.
   */
  print(): void {
    if (this.state() !== 'ready' || this.exporting()) return;
    const host = this.host.nativeElement as HTMLElement;
    const document = host.ownerDocument;
    const view = document.defaultView;
    if (!view) return;
    document
      .querySelectorAll('.deposit-receipt-panel.print-active')
      .forEach((node) => node.classList.remove('print-active'));
    host.classList.add('print-active');
    document.body.classList.add(PRINTING_CLASS);
    view.addEventListener('afterprint', this.endPrint, { once: true });
    view.print();
  }

  private readonly endPrint = () => {
    const host = this.host.nativeElement as HTMLElement;
    host.classList.remove('print-active');
    if (!host.ownerDocument.querySelector('.deposit-receipt-panel.print-active'))
      host.ownerDocument.body.classList.remove(PRINTING_CLASS);
  };

  async download(): Promise<void> {
    if (this.state() !== 'ready' || this.exporting()) return;
    this.exporting.set(true);
    this.exportFailed.set(false);
    try {
      const t = (key: string) => this.translate.instant(key);
      await this.exporter.download(
        t(this.session() ? 'depositReceipts.sessionTitle' : 'depositReceipts.depositTitle'),
        this.headlineAmount,
        this.fields(),
        this.identifier
      );
    } catch {
      this.exportFailed.set(true);
    } finally {
      this.exporting.set(false);
      this.cdr.markForCheck();
    }
  }

  get headlineAmount(): string {
    const deposit = this.deposit();
    if (deposit) return this.money(deposit.amount);
    return this.postedTotal;
  }

  /** One field list for the PDF; the screen renders the same data with tables. */
  fields(): DepositReceiptField[] {
    const t = (key: string, params?: object) => this.translate.instant(key, params);
    const deposit = this.deposit();
    const session = this.session();
    const fields: DepositReceiptField[] = [];
    if (this.reprinted()) fields.push({ label: t('depositReceipts.copy'), value: t('depositReceipts.reprintNotice') });
    if (this.pendingCollection)
      fields.push({ label: t('depositReceipts.status'), value: t('depositChecks.collectionNotice') });
    if (deposit) {
      fields.push(
        { label: t('depositReceipts.receiptNumber'), value: deposit.receiptNumber },
        {
          label: t('depositReceipts.status'),
          value: `${t(depositStatusLabels[deposit.status] ?? deposit.status)} · ${t(receiptOutcomeLabels[this.outcome!])}`
        },
        { label: t('depositReceipts.customer'), value: deposit.customerName ?? String(deposit.clientId) },
        {
          label: t('depositReceipts.account'),
          value: [
            deposit.savingsAccountNo,
            deposit.savingsProductName
          ]
            .filter(Boolean)
            .join(' · ')
        },
        {
          label: t('depositReceipts.method'),
          value: t(deposit.fundingType === 'CHECK' ? 'labels.inputs.Check' : 'labels.inputs.Cash')
        },
        { label: t('depositReceipts.amount'), value: `${this.money(deposit.amount)} ${deposit.currencyCode}` },
        ...(deposit.checks ?? []).map((check, index) => ({
          label: t('depositReceipts.checkLine', { index: index + 1 }),
          value: [
            check.checkType,
            check.bank,
            check.checkNumber,
            this.money(check.amount),
            t(clearingLabels[check.clearingStatus] ?? check.clearingStatus),
            check.clearingAuthorizedByUsername
              ? t('depositReceipts.authorizedBy', { user: check.clearingAuthorizedByUsername })
              : ''
          ]
            .filter(Boolean)
            .join(' · ')
        })),
        ...(deposit.denominations ?? []).map((line) => ({
          label: t('depositReceipts.denomination', { value: this.money(line.value) }),
          value: String(line.quantity)
        })),
        {
          label: t('depositReceipts.resultingBalance'),
          value: this.creditedBalance ?? t('depositReceipts.balanceNotCredited')
        },
        {
          label: t('depositReceipts.nativeReference'),
          value: deposit.savingsTransactionId ? String(deposit.savingsTransactionId) : t('depositReceipts.noNative')
        },
        { label: t('depositReceipts.operator'), value: deposit.operatorName ?? '—' },
        {
          label: t('depositReceipts.teller'),
          value: [
            deposit.officeName,
            deposit.tellerId ? `#${deposit.tellerId}` : '',
            deposit.cashierId ? `#${deposit.cashierId}` : ''
          ]
            .filter(Boolean)
            .join(' · ')
        },
        { label: t('depositReceipts.recordedAt'), value: this.instant(deposit.createdOnUtc) },
        { label: t('depositReceipts.completedAt'), value: this.instant(deposit.completedOnUtc) }
      );
      if (deposit.failureMessage) fields.push({ label: t('depositReceipts.failure'), value: deposit.failureMessage });
    }
    if (session) {
      const s = session.summary;
      fields.push(
        { label: t('depositReceipts.receiptNumber'), value: session.receiptNumber },
        { label: t('depositReceipts.status'), value: t(sessionReceiptStatusLabels[session.receiptStatus]) },
        { label: t('depositReceipts.businessDate'), value: session.businessDate },
        {
          label: t('depositReceipts.customer'),
          value: `${session.customer.displayName} · ${session.customer.accountNo}`
        },
        {
          label: t('depositReceipts.teller'),
          value: `${session.cashier.cashierName} · ${session.cashier.tellerName} · ${session.operatorUsername}`
        },
        { label: t('depositReceipts.initialCash'), value: this.money(s.initialTender) },
        { label: t('depositReceipts.additionalCash'), value: this.money(s.additionalTender) },
        { label: t('depositReceipts.cashReceived'), value: this.money(s.totalCashReceived) },
        { label: t('depositReceipts.cashDeposits'), value: this.money(s.cashDeposits) },
        { label: t('depositReceipts.postedChecks'), value: this.money(s.postedCheckDeposits) },
        { label: t('depositReceipts.pendingChecks'), value: this.money(s.pendingCheckDeposits) },
        { label: t('depositReceipts.postedTotal'), value: this.postedTotal },
        { label: t('depositReceipts.changeReturned'), value: this.money(s.changeReturned) },
        { label: t('depositReceipts.remainingCash'), value: this.money(s.remainingCash) },
        ...session.deposits.map((line, index) => ({
          label: t('depositReceipts.depositLine', { index: index + 1 }),
          value: [
            line.deposit?.savingsAccountNo,
            line.deposit?.fundingType
              ? t(line.deposit.fundingType === 'CHECK' ? 'labels.inputs.Check' : 'labels.inputs.Cash')
              : '',
            line.deposit ? this.money(line.deposit.amount) : '',
            t(this.lineLabel(line.lineStatus)),
            line.deposit?.receiptNumber ?? line.operationId,
            line.deposit?.savingsTransactionId ? `#${line.deposit.savingsTransactionId}` : ''
          ]
            .filter(Boolean)
            .join(' · ')
        })),
        { label: t('depositReceipts.reconciliation'), value: session.reconciliationStatus },
        ...session.blockers.map((blocker) => ({ label: blocker.code, value: blocker.message }))
      );
    }
    return fields;
  }

  private accept(receipt: BaseTellerDepositReceipt | SessionReceipt): boolean {
    const source = this.source();
    if (!source) return false;
    if (source.kind === 'deposit') {
      const deposit = receipt as BaseTellerDepositReceipt;
      if (deposit?.receiptNumber !== source.receiptNumber || !deposit.currencyCode) return false;
      this.deposit.set(deposit);
      return true;
    }
    const session = receipt as SessionReceipt;
    if (!session?.summary || !Array.isArray(session.deposits) || !session.customer || !session.cashier) return false;
    this.session.set(session);
    return true;
  }
}
