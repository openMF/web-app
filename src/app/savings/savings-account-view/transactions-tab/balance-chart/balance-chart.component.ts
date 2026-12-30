/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { SettingsService } from 'app/settings/settings.service';
import { DayBalance, axisTicks } from '../statement';

interface AxisDate {
  date: Date;
  left: number;
  format: string;
}

/** Most dates named below the chart. */
const MAX_DATES = 6;

/** From this value on, the axis shortens its amounts, e.g. 20K. */
const COMPACT_FROM = 10000;

/** The balance as a line that steps at each day with transactions. Picking a day selects its last transaction. */
@Component({
  selector: 'mifosx-balance-chart',
  templateUrl: './balance-chart.component.html',
  styleUrls: ['./balance-chart.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BalanceChartComponent {
  private settingsService = inject(SettingsService);

  /** At least two days, oldest first. */
  readonly days = input.required<DayBalance[]>();
  readonly currencyCode = input('USD');
  readonly selectedId = input<number | null>(null);
  readonly picked = output<number>();

  /** Day under the pointer or reached with the arrow keys. */
  readonly active = signal<number | null>(null);

  readonly ticks = computed(() => axisTicks(this.days().map(({ balance }) => balance)));

  readonly points = computed(() => {
    const days = this.days();
    const start = days[0].date.getTime();
    const span = days.at(-1).date.getTime() - start || 1;
    return days.map((day) => ({
      day,
      x: ((day.date.getTime() - start) / span) * 100,
      y: this.heightOf(day.balance)
    }));
  });

  readonly line = computed(() =>
    this.points()
      .map(({ x, y }, index) => (index === 0 ? `M${x},${100 - y}` : `H${x}V${100 - y}`))
      .join('')
  );

  readonly area = computed(() => {
    const zero = 100 - this.heightOf(0);
    return `${this.line()}V${zero}H0Z`;
  });

  readonly dates = computed<AxisDate[]>(() => this.axisDates());

  readonly selectedIndex = computed(() => {
    const id = this.selectedId();
    const index = id === null ? -1 : this.days().findIndex(({ transactionIds }) => transactionIds.includes(id));
    return index < 0 ? null : index;
  });

  /** The day that is marked on the line: the one pointed at, else the selected one, else the latest. */
  readonly marked = computed(() => {
    const points = this.points();
    const index = this.active() ?? this.selectedIndex() ?? points.length - 1;
    return points[Math.min(index, points.length - 1)];
  });

  readonly hint = computed(() => (this.active() === null ? null : this.marked()));

  heightOf(balance: number): number {
    const ticks = this.ticks();
    const low = ticks[0];
    return ((balance - low) / (ticks.at(-1) - low || 1)) * 100;
  }

  tickLabel(tick: number): string {
    const isCompact = Math.max(...this.ticks().map(Math.abs)) >= COMPACT_FROM;
    return new Intl.NumberFormat(this.settingsService.language?.code, {
      notation: isCompact ? 'compact' : 'standard',
      maximumFractionDigits: 2
    }).format(tick);
  }

  point(event: MouseEvent): void {
    const plot = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = ((event.clientX - plot.left) / plot.width) * 100;
    const points = this.points();
    let nearest = 0;
    points.forEach((point, index) => {
      if (Math.abs(point.x - x) < Math.abs(points[nearest].x - x)) {
        nearest = index;
      }
    });
    this.active.set(nearest);
  }

  focus(): void {
    this.active.update((active) => active ?? this.selectedIndex() ?? this.days().length - 1);
  }

  move(event: KeyboardEvent): void {
    const last = this.days().length - 1;
    const current = this.active() ?? this.selectedIndex() ?? last;
    const target = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last }[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    this.active.set(Math.min(Math.max(target, 0), last));
  }

  /** Picks the day at the click, as a finger has already left the chart when the click of its tap arrives. */
  click(event: MouseEvent): void {
    // A click made by assistive technology has no position, so it picks the marked day.
    if (event.detail > 0) {
      this.point(event);
    }
    this.pick();
  }

  pick(event?: Event): void {
    event?.preventDefault();
    this.picked.emit(this.marked().day.transactionIds.at(-1));
  }

  /** The first days of evenly spaced months, or the first and last day when there are not two of those. */
  private axisDates(): AxisDate[] {
    const days = this.days();
    const start = days[0].date;
    const end = days.at(-1).date;
    const span = end.getTime() - start.getTime() || 1;
    const months: Date[] = [];
    for (
      let month = new Date(start.getFullYear(), start.getMonth() + 1, 1);
      month <= end;
      month = new Date(month.getFullYear(), month.getMonth() + 1, 1)
    ) {
      months.push(month);
    }
    if (months.length < 2) {
      return [
        { date: start, left: 0, format: 'dd MMM yyyy' },
        { date: end, left: 100, format: 'dd MMM yyyy' }
      ];
    }
    const every = Math.ceil(months.length / MAX_DATES);
    return months
      .filter((_, index) => index % every === 0)
      .map((date) => ({
        date,
        left: ((date.getTime() - start.getTime()) / span) * 100,
        format: 'MMM yyyy'
      }));
  }
}
