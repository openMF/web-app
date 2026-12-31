/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { Amounts, Installment, STATE_LABELS, axisTicks, daysBetween } from '../schedule';

interface Segment {
  kind: 'paid' | 'waived' | 'written-off' | 'overdue' | 'left';
  height: number;
}

interface Slot {
  installment: Installment;
  segments: Segment[];
  showMonth: boolean;
  showYear: boolean;
}

interface LegendItem {
  kind: Segment['kind'];
  labelKey: string;
}

/** Months are named below the columns up to this many of them, longer schedules only name the years. */
const MAX_MONTH_LABELS = 24;

/** From this many installments the columns get narrow. */
const MANY_INSTALLMENTS = 24;

/** One column per installment: its height is the amount due, its filled part what has been paid. */
@Component({
  selector: 'mifosx-installment-timeline',
  templateUrl: './installment-timeline.component.html',
  styleUrls: ['./installment-timeline.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InstallmentTimelineComponent {
  readonly installments = input.required<Installment[]>();
  readonly selected = input<number | null>(null);
  /** Marks today between the installments. Null when the loan is not collecting. */
  readonly today = input<Date | null>(null);
  readonly picked = output<number>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('timeline');
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  readonly stateLabels = STATE_LABELS;
  readonly hint = signal<{ installment: Installment; left: number } | null>(null);

  readonly ticks = computed(() => axisTicks(Math.max(0, ...this.installments().map(({ due }) => due))));
  readonly top = computed(() => this.ticks().at(-1) ?? 0);
  readonly narrow = computed(() => this.installments().length > MANY_INSTALLMENTS);

  readonly slots = computed<Slot[]>(() => {
    const installments = this.installments();
    const labels = this.axisLabels(installments);
    return installments.map((installment, index) => ({
      installment,
      segments: this.segmentsOf(installment),
      ...labels[index]
    }));
  });

  /** Number of the first installment due today or later. */
  readonly todayBefore = computed(() => {
    const today = this.today();
    return today ? (this.installments().find(({ dueDate }) => daysBetween(today, dueDate) >= 0)?.number ?? null) : null;
  });

  readonly legend = computed<LegendItem[]>(() => {
    const kinds = new Set(this.slots().flatMap(({ segments }) => segments.map(({ kind }) => kind)));
    const items: LegendItem[] = [
      { kind: 'paid', labelKey: 'labels.inputs.Paid' },
      { kind: 'overdue', labelKey: 'labels.inputs.Overdue' },
      { kind: 'waived', labelKey: 'labels.inputs.Waived' },
      { kind: 'written-off', labelKey: 'labels.inputs.Written Off' },
      { kind: 'left', labelKey: 'labels.inputs.Outstanding' }
    ];
    return items.filter(({ kind }) => kinds.has(kind));
  });

  /** The single installment Tab moves to. The arrow keys reach the others. */
  readonly tabStop = computed(
    () => this.selected() ?? this.todayBefore() ?? this.installments().at(-1)?.number ?? null
  );

  constructor() {
    // Long schedules scroll sideways: bring the selected installment, or today, into view.
    afterRenderEffect(() => {
      const target = this.selected() ?? this.todayBefore();
      const scroller = this.scroller().nativeElement;
      const slot = target === null ? null : this.slotElement(target);
      if (!slot) {
        return;
      }
      const start = slot.offsetLeft;
      const end = start + slot.offsetWidth;
      if (start < scroller.scrollLeft || end > scroller.scrollLeft + scroller.clientWidth) {
        scroller.scrollLeft = start - scroller.clientWidth / 2;
      }
    });
  }

  showHint(installment: Installment, slot: EventTarget | null): void {
    if (!(slot instanceof HTMLElement)) {
      return;
    }
    const host = this.host().nativeElement.getBoundingClientRect();
    const column = slot.getBoundingClientRect();
    const middle = column.left + column.width / 2 - host.left;
    // Half the width of the hint, so it stays inside the card.
    const half = Math.min(120, host.width / 2);
    this.hint.set({ installment, left: Math.min(Math.max(middle, half), host.width - half) });
  }

  move(event: KeyboardEvent, index: number): void {
    const last = this.installments().length - 1;
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    const { number } = this.installments()[Math.min(Math.max(target, 0), last)];
    this.picked.emit(number);
    this.slotElement(number)?.focus();
  }

  private slotElement(number: number): HTMLElement | null {
    return this.scroller().nativeElement.querySelector<HTMLElement>(`[data-installment="${number}"]`);
  }

  private segmentsOf(installment: Installment): Segment[] {
    const share = (amount: number) => (this.top() > 0 ? (amount / this.top()) * 100 : 0);
    const amounts: [
      Segment['kind'],
      keyof Amounts
    ][] = [
      [
        'paid',
        'paid'
      ],
      [
        'waived',
        'waived'
      ],
      [
        'written-off',
        'writtenOff'
      ],
      [
        installment.state === 'OVERDUE' ? 'overdue' : 'left',
        'outstanding'
      ]
    ];
    return amounts
      .map(
        ([
          kind,
          key
        ]) => ({ kind, height: share(installment[key]) })
      )
      .filter(({ height }) => height > 0);
  }

  private axisLabels(installments: Installment[]): Pick<Slot, 'showMonth' | 'showYear'>[] {
    const monthOf = ({ dueDate }: Installment) => dueDate.getFullYear() * 12 + dueDate.getMonth();
    const nameMonths = new Set(installments.map(monthOf)).size <= MAX_MONTH_LABELS;
    const starts = (index: number) => index === 0 || monthOf(installments[index]) !== monthOf(installments[index - 1]);
    return installments.map((installment, index) => {
      const previous = installments[index - 1];
      // Two labels on neighboring narrow columns would overlap, so the later one wins.
      const crowded = this.narrow() && index + 1 < installments.length && starts(index + 1);
      return {
        showMonth: nameMonths && starts(index) && !crowded,
        showYear: !previous || previous.dueDate.getFullYear() !== installment.dueDate.getFullYear()
      };
    });
  }
}
