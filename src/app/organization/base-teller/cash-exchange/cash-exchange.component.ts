/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { Subscription, finalize, take, timeout } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import { canConfigureDenominationCatalog } from '../denomination-catalog/denomination-catalog.guard';
import { resolveLocale } from '../workspace/teller-workspace.view';
import { CashExchangeService } from './cash-exchange.service';
import {
  ExchangeContext,
  ExchangeInventory,
  ExchangeRecord,
  ExchangeRequest,
  InventoryLine,
  formatUnits,
  fromUnits,
  toUnits
} from './cash-exchange.models';
import {
  CashExchangeConfirmDialogComponent,
  CashExchangeConfirmation,
  CashExchangeConfirmData
} from './cash-exchange-confirm-dialog.component';

const quantityValidator = (control: AbstractControl) =>
  Number.isSafeInteger(control.value) && control.value >= 0 ? null : { quantity: true };

type Side = 'received' | 'delivered';
type HttpFailure = { status?: number; error?: unknown };

/** Plugin globalisation codes, `error.msg.base.teller.cash.exchange.<code>`, mapped to actionable feedback. */
const ERROR_CODES: Record<string, string> = {
  'inventory.insufficient': extract('cashExchange.insufficient'),
  'inventory.unknown': extract('cashExchange.inventoryUnknown'),
  'inventory.overflow': extract('cashExchange.overflow'),
  'amount.overflow': extract('cashExchange.overflow'),
  'drawer.closed': extract('cashExchange.drawerClosed'),
  'multi.deposit.session.active': extract('cashExchange.sessionActive'),
  'denomination.configuration.invalid': extract('cashExchange.configurationInvalid'),
  'denomination.unsupported': extract('cashExchange.denominationChanged'),
  'denomination.duplicate': extract('cashExchange.invalidQuantity'),
  'denominations.required': extract('cashExchange.invalidQuantity'),
  'quantity.invalid': extract('cashExchange.invalidQuantity'),
  'amount.mismatch': extract('cashExchange.notBalanced'),
  'cashier.forbidden': extract('cashExchange.invalidTeller'),
  'office.required': extract('cashExchange.forbidden'),
  'currency.required': extract('cashExchange.invalidCurrency'),
  'currency.unsupported': extract('cashExchange.invalidCurrency'),
  'idempotency.conflict': extract('cashExchange.duplicate')
};
const ERROR_PREFIX = 'error.msg.base.teller.cash.exchange.';
/** Rejections proving that the drawer or catalog changed after its inventory was loaded. */
const INVENTORY_CHANGED = new Set(
  [
    'inventory.insufficient',
    'inventory.unknown',
    'drawer.closed',
    'multi.deposit.session.active',
    'denomination.unsupported',
    'denomination.configuration.invalid'
  ].map((code) => ERROR_CODES[code])
);
/** A stalled receipt request must not keep Finish disabled; the receipt alone can be fetched again. */
const RECEIPT_DEADLINE_MS = 30000;

@Component({
  selector: 'mifosx-cash-exchange',
  templateUrl: './cash-exchange.component.html',
  styleUrls: ['./cash-exchange.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIconModule,
    MatProgressBarModule,
    MatProgressSpinnerModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CashExchangeComponent implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly service = inject(CashExchangeService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthenticationService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private inventorySubscription?: Subscription;
  private printAfterCreate = false;
  readonly form;
  context?: ExchangeContext;
  contextLoading = false;
  contextError = '';
  inventory?: ExchangeInventory;
  inventoryLoading = false;
  /** A refresh failed: the rows and quantities on screen are a draft that cannot be submitted. */
  inventoryStale = false;
  inventoryError = '';
  inventoryRetryable = false;
  /** A refresh removed or redefined denominations whose entered quantities were therefore cleared. */
  quantitiesCleared = false;
  result?: ExchangeRecord;
  receipt?: ExchangeRecord;
  busy = false;
  printing = false;
  error = '';
  pendingRequest?: ExchangeRequest;
  readonly sides = [
    'received',
    'delivered'
  ] as const;

  readonly labels = {
    receivedInbound: extract('cashExchange.receivedInbound'),
    deliveredOutbound: extract('cashExchange.deliveredOutbound'),
    inboundCash: extract('cashExchange.inboundCash'),
    outboundCash: extract('cashExchange.outboundCash'),
    receivedTotal: extract('cashExchange.receivedTotal'),
    deliveredTotal: extract('cashExchange.deliveredTotal'),
    print: extract('cashExchange.print'),
    reprint: extract('cashExchange.reprint'),
    invalidQuantity: extract('cashExchange.invalidQuantity')
  };

  private readonly fb: FormBuilder;

  constructor() {
    this.fb = inject(FormBuilder);
    this.form = this.fb.group({
      cashierId: this.fb.control<number | null>(null, Validators.required),
      currencyCode: this.fb.nonNullable.control('', Validators.required),
      received: this.fb.array<ReturnType<typeof this.quantityControl>>([]),
      delivered: this.fb.array<ReturnType<typeof this.quantityControl>>([])
    });
  }

  ngOnInit(): void {
    this.loadContext();
    this.form.controls.cashierId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadInventory('select'));
    this.form.controls.currencyCode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadInventory('select'));
  }

  get loading(): boolean {
    return this.contextLoading || this.inventoryLoading;
  }

  hasPermission(action: 'CREATE' | 'REPRINT'): boolean {
    const permissions = this.auth.getCredentials()?.permissions ?? [];
    return (
      !environment.productionModeEnableRBAC ||
      permissions.includes('ALL_FUNCTIONS') ||
      permissions.includes(`${action}_BASE_TELLER_CASH_EXCHANGE`)
    );
  }

  /** Only catalog administrators get a link to fix a missing denomination configuration. */
  get canConfigureCatalog(): boolean {
    return canConfigureDenominationCatalog(this.auth.getCredentials()?.permissions ?? []);
  }

  /** Only users who can supply a drawer get a link to do so. */
  get canAllocateCash(): boolean {
    const permissions = this.auth.getCredentials()?.permissions ?? [];
    return !environment.productionModeEnableRBAC || permissions.includes('ALL_FUNCTIONS') || [
        'READ_BASE_TELLER_CASH_ALLOCATION',
        'CREATE_BASE_TELLER_CASH_ALLOCATION'
      ].every((permission) => permissions.includes(permission));
  }

  /** The backend confirmed zero pieces of every denomination; an unknown inventory is an error instead. */
  get noStock(): boolean {
    return !!this.inventory?.denominations.length && this.inventory.denominations.every((x) => !x.availableQuantity);
  }

  get selectedCurrency(): string {
    return this.form.controls.currencyCode.value;
  }

  get hasSelection(): boolean {
    return !!this.form.controls.cashierId.value && !!this.form.controls.currencyCode.value;
  }

  loadContext(): void {
    if (this.busy || this.pendingRequest) return;
    this.contextLoading = true;
    this.contextError = '';
    this.service
      .context()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.contextLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (context) => {
          this.context = context;
        },
        error: (error: HttpFailure) => {
          this.contextError = this.errorKey(error, extract('cashExchange.contextFailed'));
        }
      });
  }

  refreshInventory(): void {
    if (this.busy || this.pendingRequest) return;
    if (!this.context?.tellers.length || !this.context.currencies.length) {
      // Nothing can be selected yet, so ask again which drawers and currencies are available.
      this.loadContext();
      return;
    }
    const { cashierId, currencyCode } = this.form.controls;
    if (cashierId.invalid) cashierId.markAsTouched();
    if (currencyCode.invalid) currencyCode.markAsTouched();
    if (cashierId.invalid || currencyCode.invalid) return;
    this.loadInventory('refresh');
  }

  /**
   * `select`: a new drawer or currency, so nothing on screen applies any more.
   * `refresh`: keep the rows and the entered quantities by denomination ID, then revalidate them.
   * `recheck`: a refresh after the backend rejected the exchange; its reason stays on screen.
   * `reset`: after a completed exchange, zero the quantities and reload the authoritative inventory.
   */
  loadInventory(mode: 'select' | 'refresh' | 'recheck' | 'reset' = 'select'): void {
    if (this.busy || this.pendingRequest) return;
    this.inventorySubscription?.unsubscribe();
    this.inventoryError = '';
    this.inventoryRetryable = false;
    this.quantitiesCleared = false;
    // An earlier operation error belongs to the previous drawer or currency.
    if (mode === 'select') this.clearDraftError();
    const { cashierId, currencyCode } = this.form.getRawValue();
    if (mode === 'select' || !cashierId || !currencyCode) this.clearInventory();
    if (mode === 'reset') this.setAllQuantities(0);
    if (!cashierId || !currencyCode) return;
    this.inventoryLoading = true;
    this.inventorySubscription = this.service
      .denominations(cashierId, currencyCode)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.inventoryLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (inventory) => {
          if (this.validInventory(inventory, cashierId, currencyCode)) {
            this.applyInventory(inventory, mode === 'refresh' || mode === 'recheck');
            // The authoritative inventory resolves earlier inventory feedback; a failed load keeps it.
            if (mode !== 'recheck') this.clearDraftError();
          } else {
            this.inventoryFailed(extract('cashExchange.inventoryFailed'), true);
          }
          this.cdr.markForCheck();
        },
        error: (error: HttpFailure) =>
          this.inventoryFailed(this.errorKey(error, extract('cashExchange.inventoryFailed')), this.retryable(error))
      });
  }

  private validInventory(inventory: ExchangeInventory, cashierId: number, currencyCode: string): boolean {
    if (inventory?.cashierId !== cashierId || inventory.currencyCode !== currencyCode) return false;
    const ids = new Set<string>();
    try {
      return inventory.denominations.every((line) => {
        toUnits(line.value, inventory.decimalPlaces);
        const valid =
          !!line.denominationId &&
          !ids.has(line.denominationId) &&
          Number.isSafeInteger(line.availableQuantity) &&
          line.availableQuantity >= 0;
        ids.add(line.denominationId);
        return valid;
      });
    } catch {
      return false;
    }
  }

  private applyInventory(inventory: ExchangeInventory, preserve: boolean): void {
    const previous = new Map<string, { line: InventoryLine; received: number; delivered: number }>();
    if (preserve && this.inventory) {
      this.inventory.denominations.forEach((line, i) =>
        previous.set(line.denominationId, {
          line,
          received: this.form.controls.received.at(i).value,
          delivered: this.form.controls.delivered.at(i).value
        })
      );
    }
    const precision = this.inventory?.decimalPlaces;
    // The rows stay on screen and their inputs bind to the control instances ([formControl]), so they follow these.
    this.form.controls.received.clear();
    this.form.controls.delivered.clear();
    inventory.denominations.forEach((line) => {
      const prior = previous.get(line.denominationId);
      previous.delete(line.denominationId);
      // A quantity follows its denomination ID only while the ID still means the same note or coin.
      const same =
        !!prior &&
        prior.line.type === line.type &&
        precision === inventory.decimalPlaces &&
        toUnits(prior.line.value, inventory.decimalPlaces) === toUnits(line.value, inventory.decimalPlaces);
      if (prior && !same && (prior.received !== 0 || prior.delivered !== 0)) this.quantitiesCleared = true;
      this.form.controls.received.push(this.quantityControl(undefined, same ? prior.received : 0));
      this.form.controls.delivered.push(this.quantityControl(line.availableQuantity, same ? prior.delivered : 0));
    });
    for (const removed of previous.values()) {
      if (removed.received !== 0 || removed.delivered !== 0) this.quantitiesCleared = true;
    }
    if (preserve) {
      // Show at once any kept quantity that no longer fits the refreshed availability.
      this.form.controls.received.markAllAsTouched();
      this.form.controls.delivered.markAllAsTouched();
    }
    this.inventory = inventory;
    this.inventoryStale = false;
  }

  private inventoryFailed(key: string, retryable: boolean): void {
    if (this.inventory?.denominations.length) {
      this.inventoryStale = true;
    } else {
      this.clearInventory();
    }
    this.inventoryError = key;
    this.inventoryRetryable = retryable;
    // The inventory state now shows the same reason.
    if (this.error === key) this.error = '';
    this.cdr.markForCheck();
  }

  private clearInventory(): void {
    this.inventory = undefined;
    this.inventoryStale = false;
    this.form.controls.received.clear();
    this.form.controls.delivered.clear();
  }

  private setAllQuantities(value: number): void {
    for (const side of this.sides) this.form.controls[side].controls.forEach((control) => control.reset(value));
  }

  private quantityControl(max = Number.MAX_SAFE_INTEGER, value = 0) {
    return this.fb.nonNullable.control(value, [
      quantityValidator,
      Validators.max(max)
    ]);
  }

  clear(): void {
    if (this.busy || this.pendingRequest) return;
    this.setAllQuantities(0);
    this.clearDraftError();
    this.quantitiesCleared = false;
  }

  /** Receipt feedback belongs to the completed exchange, which stays on screen, so it is kept. */
  private clearDraftError(): void {
    if (this.error !== extract('cashExchange.receiptFailed')) this.error = '';
  }

  lineUnits(side: Side, index: number): bigint {
    const quantity = this.form.controls[side].at(index)?.value;
    return Number.isSafeInteger(quantity) && quantity >= 0
      ? toUnits(this.inventory!.denominations[index].value, this.inventory!.decimalPlaces) * BigInt(quantity)
      : 0n;
  }

  totalUnits(side: Side): bigint {
    return (this.inventory?.denominations ?? []).reduce((sum, _line, i) => sum + this.lineUnits(side, i), 0n);
  }

  /** Exact plain decimal, as the backend expresses it. */
  total(side: Side): string {
    return fromUnits(this.totalUnits(side), this.inventory?.decimalPlaces ?? 0);
  }

  money(units: bigint, trimZeroFraction = false): string {
    return formatUnits(
      units,
      this.inventory?.decimalPlaces ?? 0,
      this.inventory?.currencyCode ?? '',
      resolveLocale(this.translate.currentLang || this.translate.defaultLang),
      trimZeroFraction
    );
  }

  denominationLabel(line: InventoryLine): string {
    return this.money(toUnits(line.value, this.inventory!.decimalPlaces), true);
  }

  /** Not invalid, rather than valid: the controls are disabled, not wrong, while an exchange is confirmed. */
  get quantitiesValid(): boolean {
    return !this.form.controls.received.invalid && !this.form.controls.delivered.invalid;
  }

  get balanced(): boolean {
    return this.totalUnits('received') > 0n && this.totalUnits('received') === this.totalUnits('delivered');
  }

  /** Monetary balance only; physical availability is a separate quantity rule. */
  get balanceState(): 'invalid' | 'empty' | 'balanced' | 'unbalanced' {
    const received = this.totalUnits('received');
    const delivered = this.totalUnits('delivered');
    if (!this.quantitiesValid) return 'invalid';
    if (received === 0n && delivered === 0n) return 'empty';
    return this.balanced ? 'balanced' : 'unbalanced';
  }

  get difference(): string {
    const received = this.totalUnits('received');
    const delivered = this.totalUnits('delivered');
    return this.money(received > delivered ? received - delivered : delivered - received);
  }

  get canFinish(): boolean {
    return (
      this.hasPermission('CREATE') &&
      !this.busy &&
      !this.loading &&
      !this.pendingRequest &&
      // One receipt job at a time: the next exchange waits, so its own print choice is never dropped.
      !this.printing &&
      !!this.inventory &&
      !this.inventoryStale &&
      !this.inventoryError &&
      this.form.valid &&
      this.balanced
    );
  }

  get tellerName(): string {
    return this.context?.tellers.find((teller) => teller.id === this.form.controls.cashierId.value)?.name ?? '';
  }

  finish(): void {
    if (!this.canFinish) return;
    const { cashierId, currencyCode } = this.form.getRawValue();
    const lines = (side: Side) =>
      this.inventory!.denominations.map((line, i) => ({
        denominationId: line.denominationId,
        quantity: this.form.controls[side].at(i).value
      })).filter((line) => line.quantity > 0);
    const request: ExchangeRequest = {
      cashierId: cashierId!,
      currencyCode,
      receivedDenominations: lines('received'),
      deliveredDenominations: lines('delivered'),
      idempotencyKey:
        globalThis.crypto?.randomUUID?.() ??
        `cash-exchange-${Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16)).join('-')}`
    };
    this.busy = true;
    this.error = '';
    this.form.disable({ emitEvent: false });
    this.service
      .preview(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          const precision = this.inventory!.decimalPlaces;
          let data: CashExchangeConfirmData | undefined;
          try {
            const received = toUnits(preview.receivedAmount, precision);
            const delivered = toUnits(preview.deliveredAmount, precision);
            if (
              preview.balanced &&
              preview.cashierId === request.cashierId &&
              preview.currencyCode === request.currencyCode &&
              toUnits(preview.netMonetaryEffect, precision) === 0n &&
              received === this.totalUnits('received') &&
              delivered === this.totalUnits('delivered')
            ) {
              data = {
                tellerName: this.tellerName,
                preview,
                receivedAmount: this.money(received),
                deliveredAmount: this.money(delivered),
                canPrint: this.hasPermission('REPRINT')
              };
            }
          } catch {
            data = undefined;
          }
          if (!data) {
            this.error = extract('cashExchange.unavailable');
            this.unlock();
            return;
          }
          this.dialog
            .open<CashExchangeConfirmDialogComponent, CashExchangeConfirmData, CashExchangeConfirmation>(
              CashExchangeConfirmDialogComponent,
              { data, width: '560px', maxWidth: '95vw', disableClose: true }
            )
            .afterClosed()
            .pipe(take(1), takeUntilDestroyed(this.destroyRef))
            .subscribe((choice) => {
              if (choice === 'print' || choice === 'skip') {
                this.pendingRequest = request;
                this.printAfterCreate = choice === 'print';
                this.post();
              } else {
                this.unlock();
              }
            });
        },
        error: (error: HttpFailure) => this.rejected(error)
      });
  }

  /** Nothing was stored. If the drawer has changed, its rows are out of date: revalidate the draft against it. */
  private rejected(error: HttpFailure): void {
    this.error = this.errorKey(error);
    this.unlock();
    if (INVENTORY_CHANGED.has(this.error)) this.loadInventory('recheck');
  }

  retry(): void {
    if (this.busy || !this.pendingRequest || !this.hasPermission('CREATE')) return;
    this.busy = true;
    this.post();
  }

  private post(): void {
    this.error = '';
    this.service
      .create(this.pendingRequest!)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.busy = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (result) => {
          this.result = result;
          this.receipt = undefined;
          this.pendingRequest = undefined;
          this.unlock();
          this.loadInventory('reset');
          if (this.printAfterCreate) {
            this.printAfterCreate = false;
            this.printReceipt();
          }
        },
        error: (error: HttpFailure) => {
          const status = error.status ?? 0;
          if (status >= 400 && status < 500 && ![
              408,
              409,
              429
            ].includes(status)) {
            // A definitive rejection: nothing was stored, so the teller may correct the exchange.
            this.pendingRequest = undefined;
            this.printAfterCreate = false;
            this.rejected(error);
          } else {
            // Unknown outcome: keep the exact request and key locked until an idempotent retry resolves it.
            this.error = extract('cashExchange.outcomeUnknown');
          }
        }
      });
  }

  private unlock(): void {
    this.busy = false;
    this.cdr.markForCheck();
    this.form.enable({ emitEvent: false });
  }

  printReceipt(): void {
    // Not while another exchange is in progress: its completion would replace the result this receipt belongs to.
    if (!this.result || this.printing || this.busy || this.pendingRequest || !this.hasPermission('REPRINT')) return;
    const { id, receiptNumber } = this.result;
    this.printing = true;
    this.error = '';
    this.service
      .receipt(id)
      .pipe(
        timeout(RECEIPT_DEADLINE_MS),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.printing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          // Only the requested exchange's receipt is shown and printed.
          if (receipt?.id !== id || receipt.receiptNumber !== receiptNumber) {
            this.error = extract('cashExchange.receiptFailed');
            return;
          }
          this.receipt = receipt;
          this.cdr.detectChanges();
          setTimeout(() => window.print());
        },
        // The exchange is already stored; only the receipt is missing, and it is never re-executed.
        error: () => (this.error = extract('cashExchange.receiptFailed'))
      });
  }

  receiptMoney(value: number | string, currencyCode: string, trimZeroFraction = false): string {
    const precision = this.context?.currencies.find((currency) => currency.code === currencyCode)?.decimalPlaces;
    const scale = precision ?? (String(value).split('.')[1]?.length || 0);
    try {
      return formatUnits(
        toUnits(value, scale),
        scale,
        currencyCode,
        resolveLocale(this.translate.currentLang || this.translate.defaultLang),
        trimZeroFraction
      );
    } catch {
      return `${value} ${currencyCode}`;
    }
  }

  businessDate(record: ExchangeRecord): string {
    return Array.isArray(record.businessDate)
      ? record.businessDate.map((part, i) => (i ? String(part).padStart(2, '0') : part)).join('-')
      : record.businessDate;
  }

  private retryable(error: HttpFailure): boolean {
    const status = error.status ?? 0;
    return status === 0 || status >= 500 || [
        408,
        429
      ].includes(status);
  }

  /** Structured plugin codes first; HTTP 403 is also used for domain rules, so it is not assumed to be a permission. */
  private errorKey(error: HttpFailure, fallback: string = extract('cashExchange.unavailable')): string {
    let body = error?.error;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = undefined;
      }
    }
    const payload = body as
      { errors?: { userMessageGlobalisationCode?: string }[]; userMessageGlobalisationCode?: string } | undefined;
    const codes = [
      payload?.userMessageGlobalisationCode,
      ...(Array.isArray(payload?.errors) ? payload.errors.map((item) => item?.userMessageGlobalisationCode) : [])
    ].filter((code): code is string => typeof code === 'string');
    for (const code of codes) {
      if (code.startsWith(ERROR_PREFIX) && ERROR_CODES[code.slice(ERROR_PREFIX.length)]) {
        return ERROR_CODES[code.slice(ERROR_PREFIX.length)];
      }
    }
    const status = error?.status ?? 0;
    if (status === 0) return extract('cashExchange.network');
    if (status === 409) return extract('cashExchange.conflict');
    if (codes.some((code) => code.startsWith(ERROR_PREFIX))) return fallback;
    if (status === 403) return extract('cashExchange.forbidden');
    return fallback;
  }
}
