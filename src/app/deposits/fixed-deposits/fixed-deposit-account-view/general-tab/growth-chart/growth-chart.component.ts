/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DepositGrowth, addDays, axisTicks, balanceOn, daysBetween } from '../deposit-growth';

/** Points drawn along the expected curve. */
const CURVE_POINTS = 40;

/** Days moved with Page Up and Page Down. */
const PAGE_DAYS = 30;

/** The balance from the first deposit to maturity: known days as steps, coming days as a dashed curve. */
@Component({
  selector: 'mifosx-growth-chart',
  templateUrl: './growth-chart.component.html',
  styleUrls: ['./growth-chart.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GrowthChartComponent {
  private readonly settingsService = inject(SettingsService);

  readonly growth = input.required<DepositGrowth>();
  readonly currencyCode = input.required<string>();
  /** Day to mark on the line, when an early closure is being looked at. */
  readonly closeDate = input<Date | null>(null);
  /** Whether a day can be picked for an early closure. */
  readonly canPick = input(false);
  readonly picked = output<Date>();

  /** Day under the pointer or reached with the keyboard. Cleared for another growth, which can have a shorter term. */
  readonly active = linkedSignal<DepositGrowth, number | null>({ source: this.growth, computation: () => null });

  readonly ticks = computed(() => {
    const { actual, expected } = this.growth();
    const balances = actual.map(({ balance }) => balance);
    if (expected) {
      balances.push(expected.from.balance, expected.to.balance);
    }
    return axisTicks(balances);
  });

  readonly actualLine = computed(() => {
    const { actual, knownUntil } = this.growth();
    if (actual.length === 0) {
      return '';
    }
    const steps = actual.map(({ day, balance }, index) =>
      index === 0 ? `M${this.leftOf(day)},${this.topOf(balance)}` : `H${this.leftOf(day)}V${this.topOf(balance)}`
    );
    return `${steps.join('')}H${this.leftOf(knownUntil)}`;
  });

  readonly expectedLine = computed(() => {
    const growth = this.growth();
    if (!growth.expected) {
      return '';
    }
    const { from, to } = growth.expected;
    return Array.from({ length: CURVE_POINTS + 1 }, (_, index) => {
      const day = from.day + ((to.day - from.day) * index) / CURVE_POINTS;
      const balance = index === 0 ? from.balance : balanceOn(growth, day).balance;
      return `${index === 0 ? 'M' : 'L'}${this.leftOf(day)},${this.topOf(balance)}`;
    }).join('');
  });

  /** Position of today, only while the deposit is still growing. */
  readonly todayLeft = computed(() => {
    const { expected, knownUntil } = this.growth();
    return expected && knownUntil !== null ? this.leftOf(knownUntil) : null;
  });

  readonly endDate = computed(() => addDays(this.growth().start, this.growth().lastDay));

  readonly closeMark = computed(() => {
    const date = this.closeDate();
    if (!date) {
      return null;
    }
    const day = daysBetween(this.growth().start, date);
    return { left: this.leftOf(day), top: this.topOf(balanceOn(this.growth(), day).balance) };
  });

  /** The day described to the user: the one pointed at, else the last known one. */
  readonly described = computed(() => {
    const growth = this.growth();
    const day = this.active() ?? growth.knownUntil ?? 0;
    const { balance, isExpected } = balanceOn(growth, day);
    return {
      day,
      balance,
      isExpected,
      date: addDays(growth.start, day),
      left: this.leftOf(day),
      top: this.topOf(balance)
    };
  });

  leftOf(day: number): number {
    return (day / this.growth().lastDay) * 100;
  }

  topOf(balance: number): number {
    const ticks = this.ticks();
    return 100 - ((balance - ticks[0]) / (ticks.at(-1) - ticks[0])) * 100;
  }

  /** Shortens large amounts (1.2M), unless that would give neighbouring lines the same label. */
  tickLabel(tick: number): string {
    const ticks = this.ticks();
    const step = ticks[1] - ticks[0];
    const highest = Math.abs(ticks.at(-1));
    const unit = 1000 ** Math.floor(Math.log10(Math.max(highest, 1)) / 3);
    const isCompact = highest >= 10000 && step >= unit / 100;
    return new Intl.NumberFormat(this.settingsService.language?.code, {
      notation: isCompact ? 'compact' : 'standard',
      maximumFractionDigits: 2
    }).format(tick);
  }

  point(event: MouseEvent): void {
    const plot = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.moveTo(Math.round(((event.clientX - plot.left) / plot.width) * this.growth().lastDay));
  }

  focus(): void {
    this.active.update((active) => active ?? this.described().day);
  }

  onKey(event: KeyboardEvent): void {
    const { day } = this.described();
    const target = {
      ArrowLeft: day - 1,
      ArrowDown: day - 1,
      ArrowRight: day + 1,
      ArrowUp: day + 1,
      PageDown: day - PAGE_DAYS,
      PageUp: day + PAGE_DAYS,
      Home: 0,
      End: this.growth().lastDay
    }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      this.moveTo(target);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.pick();
    }
  }

  /** Touch screens send pointerleave before the click, so the day is read from the click itself. */
  tap(event: MouseEvent): void {
    // Clicks made by assistive technology have no position and keep the described day.
    if (event.detail > 0) {
      this.point(event);
    }
    this.pick();
  }

  pick(): void {
    if (this.canPick()) {
      this.picked.emit(this.described().date);
    }
  }

  private moveTo(day: number): void {
    this.active.set(Math.min(Math.max(day, 0), this.growth().lastDay));
  }
}
