/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { EstimatedInstallment, RepaymentEstimate } from '../repayment-estimate';

/** Widest column in percent of the chart, so a loan with a few installments keeps slim columns. */
const MAX_COLUMN_WIDTH = 3.4;

/** With more installments than this the columns touch. */
const MAX_SEPARATE_COLUMNS = 90;

/** Installments moved with Page Up and Page Down. */
const PAGE = 12;

const PARTS = [
  'principal',
  'interest',
  'fees'
] as const;

/** Round axis values from zero to at least the highest payment. */
export function axisTicks(highest: number): number[] {
  const rough = (highest || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [
      1,
      2,
      2.5,
      5,
      10
    ].find((factor) => factor * power >= rough) * power;
  const count = Math.ceil(Number(((highest || 1) / step).toFixed(6)));
  return Array.from({ length: count + 1 }, (_, index) => Number((index * step).toPrecision(12)));
}

/** One column per installment, split into principal, interest and fees, with the picked one written out. */
@Component({
  selector: 'mifosx-repayment-chart',
  templateUrl: './repayment-chart.component.html',
  styleUrls: ['./repayment-chart.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RepaymentChartComponent {
  private readonly settingsService = inject(SettingsService);

  readonly estimate = input.required<RepaymentEstimate>();
  readonly currencyCode = input.required<string>();
  readonly digits = input('1.2-2');

  /** Kept while the terms change, as long as the installment still exists. */
  readonly pickedIndex = linkedSignal<number, number>({
    source: () => this.estimate().installments.length,
    computation: (count, previous) => Math.min(previous?.value ?? 0, count - 1)
  });

  readonly picked = computed<EstimatedInstallment>(() => this.estimate().installments[this.pickedIndex()]);
  readonly ticks = computed(() => axisTicks(Math.max(...this.estimate().installments.map(({ total }) => total))));
  readonly hasFees = computed(() => this.estimate().installments.some(({ fees }) => fees > 0));
  readonly slot = computed(() => 100 / this.estimate().installments.length);
  readonly isSeparate = computed(() => this.estimate().installments.length <= MAX_SEPARATE_COLUMNS);

  /** One path per part, so that a loan with hundreds of installments stays quick to draw. */
  readonly columns = computed(() => {
    const { installments } = this.estimate();
    const slot = this.slot();
    const width = this.isSeparate() ? Math.min(slot * 0.72, MAX_COLUMN_WIDTH) : slot;
    const highest = this.ticks().at(-1);
    const bases = installments.map(() => 0);
    return PARTS.map((part) => ({
      part,
      path: installments
        .map((installment, index) => {
          const height = (installment[part] / highest) * 100;
          if (!height) {
            return '';
          }
          const bottom = 100 - bases[index];
          bases[index] += height;
          const left = index * slot + (slot - width) / 2;
          return `M${left.toFixed(3)},${bottom.toFixed(3)}h${width.toFixed(3)}v${(-height).toFixed(3)}h${(-width).toFixed(3)}z`;
        })
        .join('')
    }));
  });

  topOf(tick: number): number {
    return 100 - (tick / this.ticks().at(-1)) * 100;
  }

  tickLabel(tick: number): string {
    return new Intl.NumberFormat(this.settingsService.language?.code, {
      notation: this.ticks().at(-1) >= 10000 ? 'compact' : 'standard',
      maximumFractionDigits: 2
    }).format(tick);
  }

  point(event: MouseEvent): void {
    const plot = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.moveTo(Math.floor(((event.clientX - plot.left) / plot.width) * this.estimate().installments.length));
  }

  onKey(event: KeyboardEvent): void {
    const index = this.pickedIndex();
    const target = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageDown: index - PAGE,
      PageUp: index + PAGE,
      Home: 0,
      End: this.estimate().installments.length - 1
    }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      this.moveTo(target);
    }
  }

  private moveTo(index: number): void {
    this.pickedIndex.set(Math.min(Math.max(index, 0), this.estimate().installments.length - 1));
  }
}
