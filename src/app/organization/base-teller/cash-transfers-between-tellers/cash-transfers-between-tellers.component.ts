/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormBuilder, FormControl, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { _ as extract } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { fromUnits, toUnits } from '../cash-exchange/cash-exchange.models';
import {
  AvailableCurrency,
  AvailableDenomination,
  CashTransferContext,
  CashTransferRecord,
  CashTransferRequest,
  isBalanced,
  isCompletedTransfer,
  PendingCashTransfer
} from './cash-transfer.models';
import { CashTransferService } from './cash-transfer.service';
import { cashTransferError, hasCashTransferError, isRefusal } from './cash-transfer-error';
import { CashTransferSummaryComponent } from './transfer-summary.component';
import { CONFIGURATION_LINKS, ConfigurationLink, requires } from '../workspace/teller-configuration-links';
import { WithdrawalMoneyPipe } from '../withdrawals/withdrawal-money.pipe';
const integerQuantity = (control: AbstractControl) =>
  Number.isSafeInteger(control.value) && control.value >= 0 ? null : { quantity: true };
interface CurrencyRow extends AvailableCurrency {
  quantities: FormArray<FormControl<number>>;
}
interface SelectedLine extends AvailableDenomination {
  decimalPlaces: number;
  quantity: number;
}
/** A refused selection, put back once the inventory of the same drawer and day is loaded again. */
interface Selection {
  sourceCashierId: number;
  businessDate: string;
  destinationCashierId: number | null;
  lines: SelectedLine[];
}
/**
 * Setup a failed context needs, selected only by the backend's source code: `staff` when the login has no staff
 * link (source.forbidden), `drawer` when its staff member lacks exactly one open, funded drawer (source.assignment).
 */
type SourceSetup = 'staff' | 'drawer';
const SETUP_PANEL: Record<SourceSetup | 'unavailable', { title: string; icon: string }> = {
  staff: { title: extract('cashTellerTransfer.staffSetupTitle'), icon: 'manage_accounts' },
  drawer: { title: extract('cashTellerTransfer.drawerSetupTitle'), icon: 'account_balance_wallet' },
  unavailable: { title: extract('cashTellerTransfer.unavailable'), icon: 'info_outline' }
};
/** Existing screens that resolve each state; a login without a staff link must be linked in Users first. */
const SETUP_LINKS: Record<SourceSetup, ConfigurationLink[]> = {
  staff: [
    CONFIGURATION_LINKS.users,
    CONFIGURATION_LINKS.tellers
  ],
  drawer: [CONFIGURATION_LINKS.tellers]
};
/** Reading Cash Drawer Opening and Provisioning lets a user review it; only CREATE lets them open a drawer. */
const canViewDrawerOpening = requires('READ_BASE_TELLER_CASH_ALLOCATION');
@Component({
  selector: 'mifosx-cash-transfers-between-tellers',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTableModule,
    MatIconModule,
    CashTransferSummaryComponent,
    WithdrawalMoneyPipe
  ],
  templateUrl: './cash-transfers-between-tellers.component.html',
  styleUrls: ['./cash-transfers-between-tellers.component.scss']
})
export class CashTransfersBetweenTellersComponent implements OnInit {
  private readonly service = inject(CashTransferService);
  private readonly auth = inject(AuthenticationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  @ViewChild('heading') heading?: ElementRef<HTMLElement>;
  readonly form;
  readonly recoveryReviewed = new FormControl(false, { nonNullable: true });
  readonly columns = [
    'denomination',
    'type',
    'available',
    'quantity',
    'amount'
  ];
  readonly steps = [
    extract('cashTellerTransfer.details'),
    extract('cashTellerTransfer.breakdown'),
    extract('cashTellerTransfer.confirmation'),
    extract('cashTellerTransfer.completed')
  ];
  context?: CashTransferContext;
  rows: CurrencyRow[] = [];
  preview?: CashTransferRecord;
  result?: CashTransferRecord;
  receipt?: CashTransferRecord;
  pending?: PendingCashTransfer;
  step = 0;
  loading = false;
  busy = false;
  printing = false;
  error = '';
  inventoryError = '';
  /** The server declined, so no cash moved. Never set while the outcome of an attempt is unknown. */
  notTransferred = false;
  /** Selected denominations that the refreshed drawer no longer holds in that quantity. */
  shortages: SelectedLine[] = [];
  private selection?: Selection;
  readonly createPermission = 'CREATE_BASE_TELLER_CASH_TRANSFER';
  readonly drawerOpeningRoute = CONFIGURATION_LINKS.provisioning.route;
  private readonly fb: FormBuilder;
  constructor() {
    this.fb = inject(FormBuilder);
    this.form = this.fb.group({
      destinationCashierId: this.fb.control<number | null>(null, [
        Validators.required,
        (control) =>
          this.context && !this.destinations.some((d) => d.cashierId === control.value) ? { destination: true } : null
      ]),
      currencies: this.fb.array<FormArray<FormControl<number>>>([])
    });
  }
  ngOnInit(): void {
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.preview = undefined;
      this.clearMessages();
    });
    try {
      this.pending = this.service.pending;
    } catch {
      this.error = extract('cashTellerTransfer.storage');
      return;
    }
    if (this.pending) {
      this.preview = isBalanced(this.pending.preview) ? this.pending.preview : undefined;
      if (!this.pending.requiresReview) {
        // A request is only still stored when its answer never arrived.
        this.pending = { ...this.pending, uncertain: true };
        this.error = extract('cashTellerTransfer.uncertain');
      }
      if (!this.preview) this.requireRecoveryReview();
      else if (!this.hasPermission('CREATE')) this.requireRecoveryReview(true);
      this.go(2);
    }
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (this.pending) return;
      const id = params.get('transferId');
      this.preview = undefined;
      this.result = undefined;
      this.receipt = undefined;
      this.clearMessages();
      this.inventoryError = '';
      if (id) {
        this.context = undefined;
        this.rows = [];
        this.loadTransfer(Number(id));
      } else {
        this.go(0);
        this.reload();
      }
    });
  }
  get destinations() {
    return (
      this.context?.destinations.filter(
        (d) =>
          d.cashierId !== this.context.source.cashierId &&
          d.staffId !== this.context.source.staffId &&
          d.officeId === this.context.source.officeId &&
          !d.closed
      ) ?? []
    );
  }
  get destination() {
    return this.destinations.find((d) => d.cashierId === this.form.controls.destinationCashierId.value);
  }
  get sourceSetup(): SourceSetup | undefined {
    if (this.inventoryError === 'cashTellerTransfer.staffAssignmentRequired') return 'staff';
    if (this.inventoryError === 'cashTellerTransfer.sourceAssignmentRequired') return 'drawer';
    return undefined;
  }
  get sourceSetupRequired(): boolean {
    return !!this.sourceSetup;
  }
  get setupPanel(): { title: string; icon: string } {
    return SETUP_PANEL[this.sourceSetup ?? 'unavailable'];
  }
  /** Opening a drawer cannot fix a missing staff link, so it is offered only for the drawer state. */
  get canOpenSourceDrawer(): boolean {
    return this.sourceSetup === 'drawer' && CONFIGURATION_LINKS.provisioning.allowed(this.permissions);
  }
  /** Read-only access may review the opening workflow, but is never offered an opening it cannot perform. */
  get canViewSourceDrawer(): boolean {
    return this.sourceSetup === 'drawer' && !this.canOpenSourceDrawer && canViewDrawerOpening(this.permissions);
  }
  /** Administration screens for the setup state, limited to the user's actual grants. */
  get setupLinks(): ConfigurationLink[] {
    return this.sourceSetup ? SETUP_LINKS[this.sourceSetup].filter((link) => link.allowed(this.permissions)) : [];
  }
  private get permissions(): readonly string[] {
    return this.auth.getCredentials()?.permissions ?? [];
  }
  /** The server lists the current grants with the drawer; those stored at login can be out of date. */
  hasPermission(action: 'CREATE' | 'REPRINT'): boolean {
    const permission = action + '_BASE_TELLER_CASH_TRANSFER';
    if (this.context) return this.context.permissions.includes(permission);
    return this.permissions.includes('ALL_FUNCTIONS') || this.permissions.includes(permission);
  }
  /** Loading or printing a transfer needs other permissions, so only a refused transfer names this one. */
  get createPermissionMissing(): boolean {
    return this.error === 'cashTellerTransfer.forbidden' && (this.notTransferred || !!this.pending);
  }
  private clearMessages(): void {
    this.error = '';
    this.notTransferred = false;
    this.shortages = [];
  }
  go(step: number): void {
    this.step = step;
    this.cdr.markForCheck();
    setTimeout(() => this.heading?.nativeElement.focus());
  }
  /** Refresh after configuration: messages from attempts made before the change no longer apply. */
  refresh(): void {
    if (this.loading || this.busy || this.pending) return;
    this.clearMessages();
    this.reload();
  }
  reload(): void {
    if (this.loading || this.busy || this.pending) return;
    this.loading = true;
    this.preview = undefined;
    this.inventoryError = '';
    this.service
      .context()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (context) => {
          this.context = context;
          this.preview = undefined;
          this.form.controls.destinationCashierId.reset(null, { emitEvent: false });
          this.rows = [];
          this.form.controls.currencies.clear({ emitEvent: false });
          try {
            this.rows = context.currencies.map((currency) => {
              currency.denominations.forEach((d) => {
                toUnits(d.denominationValue, currency.decimalPlaces);
                if (!Number.isSafeInteger(d.availableQuantity) || d.availableQuantity < 0)
                  throw new Error('Invalid inventory');
              });
              const quantities = this.fb.array(
                currency.denominations.map((d) =>
                  this.fb.nonNullable.control(0, [
                    integerQuantity,
                    Validators.max(d.availableQuantity)
                  ])
                )
              );
              this.form.controls.currencies.push(quantities, { emitEvent: false });
              return { ...currency, quantities };
            });
            this.restoreSelection();
          } catch {
            this.rows = [];
            this.inventoryError = extract('cashTellerTransfer.configuration');
          }
        },
        error: (error) => {
          this.context = undefined;
          this.rows = [];
          this.inventoryError = cashTransferError(error);
          // Another drawer may be opened for this user, so nothing entered for the old one is kept.
          if (this.sourceSetupRequired) this.selection = undefined;
        }
      });
  }
  /** Puts a refused selection back on the refreshed inventory and marks what no longer fits. */
  private restoreSelection(): void {
    const selection = this.selection;
    this.selection = undefined;
    if (
      !selection ||
      selection.sourceCashierId !== this.context?.source.cashierId ||
      selection.businessDate !== this.context.businessDate
    )
      return;
    const destination = this.form.controls.destinationCashierId;
    if (this.destinations.some((d) => d.cashierId === selection.destinationCashierId))
      destination.setValue(selection.destinationCashierId, { emitEvent: false });
    else destination.markAsTouched();
    this.shortages = selection.lines.flatMap((line) => {
      const row = this.rows.find((r) => r.currencyCode === line.currencyCode);
      const index = row?.denominations.findIndex((d) => d.denominationId === line.denominationId) ?? -1;
      if (row && index >= 0) {
        row.quantities.at(index).setValue(line.quantity, { emitEvent: false });
        row.quantities.at(index).markAsTouched();
      }
      const availableQuantity = row?.denominations[index]?.availableQuantity ?? 0;
      return line.quantity > availableQuantity ? [{ ...line, availableQuantity }] : [];
    });
  }
  amount(row: CurrencyRow, i: number): string {
    const quantity = row.quantities.at(i).value;
    return fromUnits(
      toUnits(row.denominations[i].denominationValue, row.decimalPlaces) *
        BigInt(Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : 0),
      row.decimalPlaces
    );
  }
  total(row: CurrencyRow, type?: 'BILL' | 'COIN'): string {
    return fromUnits(
      row.denominations.reduce(
        (sum, d, i) =>
          !type || (d.denominationType === 'COIN') === (type === 'COIN')
            ? sum + toUnits(this.amount(row, i), row.decimalPlaces)
            : sum,
        0n
      ),
      row.decimalPlaces
    );
  }
  get canContinue(): boolean {
    return (
      !!this.context &&
      this.hasPermission('CREATE') &&
      !this.loading &&
      !this.busy &&
      !this.pending &&
      !this.inventoryError &&
      this.form.valid &&
      !!this.destination &&
      this.rows.some((row) => row.quantities.value.some((quantity) => quantity > 0))
    );
  }
  next(): void {
    if (this.destination && !this.loading) this.go(1);
  }
  back(): void {
    if (!this.busy && !this.pending) {
      this.preview = undefined;
      this.go(Math.max(0, this.step - 1));
    }
  }
  cancel(): void {
    if (!this.busy && !this.pending) {
      this.preview = undefined;
      this.result = undefined;
      this.receipt = undefined;
      this.selection = undefined;
      this.clearMessages();
      this.go(0);
      if (this.route.snapshot.queryParamMap.get('transferId')) {
        void this.router.navigate(['/organization/base-teller/cash-transfers-between-tellers']);
      } else {
        this.reload();
      }
    }
  }
  private request(): CashTransferRequest {
    return {
      destinationCashierId: this.form.controls.destinationCashierId.value!,
      currencies: this.rows
        .map((row) => ({
          currencyCode: row.currencyCode,
          denominations: row.denominations
            .map((d, i) => ({ denominationId: d.denominationId, quantity: row.quantities.at(i).value }))
            .filter((d) => d.quantity > 0)
        }))
        .filter((c) => c.denominations.length > 0)
    };
  }
  continue(): void {
    if (!this.canContinue) return;
    this.busy = true;
    this.clearMessages();
    this.preview = undefined;
    const request = this.request();
    this.form.disable({ emitEvent: false });
    this.service
      .preview(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.unlock())
      )
      .subscribe({
        next: (preview) => {
          if (
            !isBalanced(preview) ||
            preview.status !== 'PREVIEW' ||
            preview.source.cashierId !== this.context?.source.cashierId ||
            preview.destination.cashierId !== request.destinationCashierId
          ) {
            this.error = extract('cashTellerTransfer.unbalanced');
            return;
          }
          this.preview = preview;
          this.go(2);
        },
        error: (error) => {
          if (isRefusal(error.status)) {
            this.refuse(error);
            return;
          }
          this.error = cashTransferError(error);
          this.go(1);
        }
      });
  }
  /** Nothing moved: explain why, keep what was entered and check it against the current inventory. */
  private refuse(error: { status?: number; error?: unknown }): void {
    this.error = cashTransferError(error);
    this.notTransferred = true;
    this.preview = undefined;
    this.selection = this.context && {
      sourceCashierId: this.context.source.cashierId,
      businessDate: this.context.businessDate,
      destinationCashierId: this.form.controls.destinationCashierId.value,
      lines: this.rows.flatMap((row) =>
        row.denominations
          .map((d, i) => ({ ...d, decimalPlaces: row.decimalPlaces, quantity: row.quantities.at(i).value }))
          .filter((line) => line.quantity > 0)
      )
    };
    this.go(1);
    this.unlock();
    this.reload();
  }
  /** While the outcome is unknown the same request may be sent again; other reviews need reconciliation first. */
  get canSubmit(): boolean {
    return this.hasPermission('CREATE') && (!this.pending?.requiresReview || !!this.pending.uncertain);
  }
  get canConfirm(): boolean {
    return (
      !this.busy && this.canSubmit && !!this.preview && isBalanced(this.preview) && (!!this.pending || this.canContinue)
    );
  }
  confirm(): void {
    if (!this.canConfirm) return;
    if (!this.pending) {
      const pending = { request: { ...this.request(), idempotencyKey: crypto.randomUUID() }, preview: this.preview! };
      try {
        this.service.remember(pending);
        this.pending = pending;
      } catch {
        this.error = extract('cashTellerTransfer.storage');
        return;
      }
    }
    this.busy = true;
    this.clearMessages();
    this.form.disable({ emitEvent: false });
    this.service
      .create(this.pending.request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.unlock())
      )
      .subscribe({
        next: (result) => {
          if (
            !isCompletedTransfer(result) ||
            result.source.cashierId !== this.pending?.preview.source.cashierId ||
            result.destination.cashierId !== this.pending?.request.destinationCashierId
          ) {
            this.requireRecoveryReview();
            return;
          }
          this.result = result;
          this.service.clearPending();
          this.pending = undefined;
          this.preview = undefined;
          this.go(3);
          // Read the authoritative state after the create subscription has unlocked.
          this.unlock();
          this.reload();
        },
        error: (error) => {
          // An unresolved conflict needs reconciliation before another transfer can be started.
          if (error.status === 409 && !hasCashTransferError(error, 'idempotency.conflict')) {
            this.requireRecoveryReview();
            return;
          }
          if (!isRefusal(error.status)) {
            this.pending = { ...this.pending!, uncertain: true };
            this.error = extract('cashTellerTransfer.uncertain');
            return;
          }
          if (this.pending?.uncertain) {
            // An earlier attempt was never answered, so this refusal does not prove that no cash moved.
            this.requireRecoveryReview(true);
            this.error = cashTransferError(error);
            return;
          }
          this.service.clearPending();
          this.pending = undefined;
          this.refuse(error);
        }
      });
  }
  /** `uncertain` keeps the same request available to send again, besides discarding it after a review. */
  private requireRecoveryReview(uncertain = false): void {
    if (!this.pending) return;
    this.pending = { ...this.pending, requiresReview: true, uncertain };
    this.recoveryReviewed.reset(false);
    this.error = '';
    try {
      this.service.remember(this.pending);
    } catch {
      this.error = extract('cashTellerTransfer.storage');
    }
  }
  discardPending(): void {
    if (this.busy || !this.pending?.requiresReview || !this.recoveryReviewed.value) return;
    try {
      this.service.clearPending();
    } catch {
      this.error = extract('cashTellerTransfer.storage');
      return;
    }
    this.pending = undefined;
    this.recoveryReviewed.reset(false);
    this.form.enable({ emitEvent: false });
    this.cancel();
  }
  private unlock(): void {
    this.busy = false;
    if (!this.pending) this.form.enable({ emitEvent: false });
    this.cdr.markForCheck();
  }
  private loadTransfer(id: number): void {
    if (!Number.isSafeInteger(id) || id <= 0) {
      this.error = extract('cashTellerTransfer.unavailable');
      return;
    }
    this.loading = true;
    this.service
      .retrieve(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (record) => {
          if (isCompletedTransfer(record, id)) {
            this.result = record;
            this.go(3);
          } else this.error = extract('cashTellerTransfer.unavailable');
        },
        error: (error) => (this.error = cashTransferError(error))
      });
  }
  printReceipt(): void {
    if (!this.result?.id || this.printing || !this.hasPermission('REPRINT')) return;
    const transferId = this.result.id;
    this.printing = true;
    this.receipt = undefined;
    this.error = '';
    this.service
      .receipt(transferId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.printing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          if (!isCompletedTransfer(receipt, transferId) || this.result?.id !== transferId) {
            this.error = extract('cashTellerTransfer.unavailable');
            return;
          }
          this.receipt = receipt;
          this.cdr.detectChanges();
          setTimeout(() => {
            if (this.receipt === receipt && this.result?.id === transferId) window.print();
          });
        },
        error: (error) => (this.error = cashTransferError(error))
      });
  }
}
