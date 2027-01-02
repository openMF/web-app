/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { computed, signal, Signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormControl } from '@angular/forms';
import {
  addDecimal,
  compareDecimal,
  Decimal,
  isZeroDecimal,
  subtractDecimal,
  toDecimal
} from '../base-teller/workspace/teller-decimal';
import { FxDenomination, FxQuantity } from './foreign-currency.models';
import { FxTradeError } from './fx-trade-error';
import { FxDirection } from './fx-trade.models';

const ZERO: Decimal = { units: 0n, scale: 0 };
const wholeQuantity = (control: AbstractControl) =>
  Number.isSafeInteger(control.value) && control.value >= 0 ? null : { quantity: true };

/** One denomination with its captured quantity. `amount` is null while the quantity is not a whole number. */
export interface FxBreakdownRow {
  line: FxDenomination;
  control: FormControl<number | null>;
  value: Decimal;
  amount: Decimal | null;
  /** More pieces were captured than the drawer holds. Only possible for cash that leaves the drawer. */
  exceedsStock: boolean;
}

/**
 * - `waiting`: the amount to reconcile is not known yet.
 * - `insufficient`: the drawer holds less cash than must leave it, whatever the combination.
 * - `stock`: the drawer holds enough cash, but not enough pieces of a captured denomination.
 */
export type FxBreakdownStatus =
  | 'loading'
  | 'failed'
  | 'unconfigured'
  | 'waiting'
  | 'insufficient'
  | 'invalid'
  | 'stock'
  | 'short'
  | 'excess'
  | 'balanced';

/**
 * Bills and coins of one currency, reconciled against the amount the backend quoted. All arithmetic is exact, and the
 * backend validates the same breakdown again when it previews and executes the trade.
 */
export class FxBreakdown {
  private readonly controls = new Map<string, FormControl<number | null>>();
  private readonly quantities = signal<Readonly<Record<string, number | null>>>({});
  private readonly lines = signal<readonly FxDenomination[]>([]);
  readonly loading = signal(true);
  readonly error = signal<FxTradeError | null>(null);
  /** The catalog dropped a denomination that had a quantity, so that quantity is gone. */
  readonly cleared = signal(false);

  constructor(
    private readonly fb: FormBuilder,
    readonly currencyCode: string,
    readonly decimalPlaces: number,
    readonly direction: FxDirection,
    readonly required: Signal<Decimal | null>
  ) {}

  readonly rows = computed<FxBreakdownRow[]>(() => {
    const quantities = this.quantities();
    return this.lines()
      .map((line): FxBreakdownRow => {
        const quantity = quantities[line.id];
        const value = toDecimal(line.value) ?? ZERO;
        const valid = Number.isSafeInteger(quantity) && quantity! >= 0;
        return {
          line,
          control: this.controls.get(line.id)!,
          value,
          amount: valid ? { units: value.units * BigInt(quantity!), scale: value.scale } : null,
          exceedsStock: valid && this.direction === 'OUTFLOW' && quantity! > line.availableQuantity
        };
      })
      .sort((left, right) => compareDecimal(right.value, left.value));
  });
  readonly bills = computed(() => this.rows().filter((row) => row.line.type !== 'COIN'));
  readonly coins = computed(() => this.rows().filter((row) => row.line.type === 'COIN'));
  readonly billsTotal = computed(() => total(this.bills()));
  readonly coinsTotal = computed(() => total(this.coins()));
  readonly captured = computed(() => addDecimal(this.billsTotal(), this.coinsTotal()));
  /** Required minus captured: positive while cash is missing. */
  readonly difference = computed(() => {
    const required = this.required();
    return required ? subtractDecimal(required, this.captured()) : null;
  });
  private readonly available = computed(() =>
    this.rows().reduce(
      (sum, { line, value }) =>
        addDecimal(sum, { units: value.units * BigInt(line.availableQuantity), scale: value.scale }),
      ZERO
    )
  );
  readonly status = computed<FxBreakdownStatus>(() => {
    const required = this.required();
    const difference = this.difference();
    if (this.loading()) return 'loading';
    if (this.error()) return 'failed';
    if (!this.rows().length) return 'unconfigured';
    if (!required || !difference) return 'waiting';
    if (this.direction === 'OUTFLOW' && compareDecimal(this.available(), required) < 0) return 'insufficient';
    if (this.rows().some((row) => row.amount === null)) return 'invalid';
    if (this.rows().some((row) => row.exceedsStock)) return 'stock';
    return isZeroDecimal(difference) ? 'balanced' : difference.units > 0n ? 'short' : 'excess';
  });

  /**
   * Applies the current catalog and stock. A denomination keeps its control, and with it the captured quantity, for as
   * long as its ID means the same bill or coin; inputs therefore never stay bound to a discarded control.
   */
  load(denominations: readonly FxDenomination[]): void {
    const previous = new Map(
      this.lines().map((line) => [
        line.id,
        line
      ])
    );
    let cleared = false;
    for (const line of denominations) {
      const before = previous.get(line.id);
      previous.delete(line.id);
      if (!this.controls.has(line.id)) {
        this.controls.set(line.id, this.control(line.id));
      } else if (before && (before.type !== line.type || !sameValue(before, line))) {
        cleared ||= this.controls.get(line.id)!.value !== 0;
        this.controls.get(line.id)!.reset(0);
      }
    }
    for (const id of previous.keys()) {
      cleared ||= this.controls.get(id)!.value !== 0;
      this.controls.get(id)!.reset(0);
    }
    this.cleared.set(cleared);
    this.lines.set(denominations);
    this.error.set(null);
    this.loading.set(false);
  }

  fail(error: FxTradeError): void {
    this.error.set(error);
    this.loading.set(false);
  }

  /** One piece more or less. An outgoing denomination stops at the pieces in the drawer. */
  step(row: FxBreakdownRow, by: 1 | -1): void {
    if (this.canStep(row, by)) {
      row.control.setValue((row.control.value ?? 0) + by);
      row.control.markAsTouched();
    }
  }

  canStep({ control, line }: FxBreakdownRow, by: 1 | -1): boolean {
    const next = (Number.isSafeInteger(control.value) ? control.value! : 0) + by;
    return (
      next >= 0 &&
      Number.isSafeInteger(next) &&
      (by < 0 || this.direction === 'INFLOW' || next <= line.availableQuantity)
    );
  }

  /** Lines without pieces are left out of the request. */
  request(): FxQuantity[] {
    return this.rows().flatMap(({ line, control }) =>
      control.value ? [{ denominationId: line.id, quantity: control.value }] : []
    );
  }

  private control(id: string): FormControl<number | null> {
    const control = this.fb.control<number | null>(0, wholeQuantity);
    this.quantities.update((quantities) => ({ ...quantities, [id]: 0 }));
    // Completes with the control, which lives as long as this breakdown.
    control.valueChanges.subscribe((value) => this.quantities.update((quantities) => ({ ...quantities, [id]: value })));
    return control;
  }
}

function total(rows: readonly FxBreakdownRow[]): Decimal {
  return rows.reduce((sum, row) => (row.amount ? addDecimal(sum, row.amount) : sum), ZERO);
}

function sameValue(left: FxDenomination, right: FxDenomination): boolean {
  const [
    a,
    b
  ] = [
    toDecimal(left.value),
    toDecimal(right.value)
  ];
  return !!a && !!b && compareDecimal(a, b) === 0;
}
