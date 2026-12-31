/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatFooterCell,
  MatFooterCellDef,
  MatFooterRow,
  MatFooterRowDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { EMPTY } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { RepaymentSchedule } from 'app/loans/models/loan-account.model';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { RepaymentScheduleTabComponent } from '../repayment-schedule-tab.component';
import { InstallmentPanelComponent } from './installment-panel/installment-panel.component';
import { InstallmentTimelineComponent } from './installment-timeline/installment-timeline.component';
import {
  Installment,
  InstallmentFilter,
  LoanDisbursements,
  LoanStatusFlags,
  STATE_ICONS,
  STATE_LABELS,
  ScheduleRow,
  addUp,
  amountsOf,
  filterEntries,
  groupByYear,
  installmentsOf,
  isGroupedByYear,
  loanPhase,
  matchesFilter,
  readSchedule,
  summarize,
  yearToOpen
} from './schedule';

interface ScheduleRouteData {
  loanDetailsData?: LoanDisbursements & {
    repaymentSchedule?: RepaymentSchedule;
    currency?: { code: string };
    status?: LoanStatusFlags;
  };
}

type ScheduleView = 'SUMMARY' | 'BREAKDOWN';

/** Repayment Schedule tab of a loan: what is late, what is next, and each installment in detail. */
@Component({
  selector: 'mifosx-schedule-overview',
  templateUrl: './schedule-overview.component.html',
  styleUrls: ['./schedule-overview.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    FaIconComponent,
    FormatNumberPipe,
    InstallmentPanelComponent,
    InstallmentTimelineComponent,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatCell,
    MatCellDef,
    MatChipListbox,
    MatChipOption,
    MatColumnDef,
    MatFooterCell,
    MatFooterCellDef,
    MatFooterRow,
    MatFooterRowDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatTable,
    RepaymentScheduleTabComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ScheduleOverviewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly settingsService = inject(SettingsService);
  private readonly dates = inject(Dates);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly fullTable = viewChild(RepaymentScheduleTabComponent);

  private readonly data = toSignal<ScheduleRouteData>(this.route.parent?.data ?? EMPTY);

  readonly schedule = computed(() => this.data()?.loanDetailsData?.repaymentSchedule ?? null);
  readonly currencyCode = computed(() => this.data()?.loanDetailsData?.currency?.code ?? '');
  readonly phase = computed(() => loanPhase(this.data()?.loanDetailsData?.status));

  readonly entries = computed(() =>
    readSchedule(
      this.schedule(),
      this.phase(),
      this.settingsService.businessDate,
      (value) => this.dates.parseDate(value),
      this.data()?.loanDetailsData
    )
  );
  readonly installments = computed(() => installmentsOf(this.entries()));
  readonly summary = computed(() => summarize(this.entries()));
  readonly totals = computed(() => addUp(this.entries().map(amountsOf)));
  readonly today = computed(() => (this.phase() === 'OPEN' ? this.settingsService.businessDate : null));

  readonly view = signal<ScheduleView>('SUMMARY');
  readonly filter = signal<InstallmentFilter>('ALL');

  readonly filters = computed(() => {
    const options: { value: InstallmentFilter; labelKey: string }[] = [
      { value: 'ALL', labelKey: 'labels.inputs.All' },
      { value: 'OVERDUE', labelKey: 'labels.inputs.Overdue' },
      { value: 'UPCOMING', labelKey: 'labels.text.Upcoming' },
      { value: 'PAID', labelKey: 'labels.inputs.Paid' }
    ];
    return options
      .map((option) => ({
        ...option,
        count: this.installments().filter((installment) => matchesFilter(installment, option.value)).length
      }))
      .filter(({ value, count }) => value === 'ALL' || count > 0);
  });

  /** The filter in use. A repayment can empty the chosen one, which then falls back to all installments. */
  readonly activeFilter = computed(() =>
    this.filters().some(({ value }) => value === this.filter()) ? this.filter() : 'ALL'
  );

  private readonly filtered = computed(() => filterEntries(this.entries(), this.activeFilter()));
  readonly filteredTotals = computed(() => addUp(this.filtered().map(amountsOf)));

  private readonly expandedYears = linkedSignal<ReadonlySet<number>>(() => {
    const year = yearToOpen(this.entries());
    return new Set(year === null ? [] : [year]);
  });

  readonly rows = computed<ScheduleRow[]>(() =>
    this.activeFilter() === 'ALL' && isGroupedByYear(this.entries())
      ? groupByYear(this.entries(), this.expandedYears())
      : this.filtered()
  );

  readonly selectedNumber = signal<number | null>(null);
  readonly selectedIndex = computed(() =>
    this.installments().findIndex(({ number }) => number === this.selectedNumber())
  );
  readonly selected = computed<Installment | null>(() => this.installments()[this.selectedIndex()] ?? null);

  readonly stateLabels = STATE_LABELS;
  readonly stateIcons = STATE_ICONS;

  /** The balance gives way to the open panel, which shows it as well. */
  readonly columns = computed(() => [
    'number',
    'dueDate',
    'status',
    'due',
    'paid',
    'outstanding',
    ...(this.selected() ? [] : ['balance'])
  ]);
  readonly yearColumns = computed(() => [
    'year',
    'yearDue',
    'yearPaid',
    'yearOutstanding',
    ...(this.selected() ? [] : ['yearBalance'])
  ]);

  readonly isYear = (_: number, row: ScheduleRow): boolean => row.kind === 'YEAR';
  readonly isEntry = (_: number, row: ScheduleRow): boolean => row.kind !== 'YEAR';

  trackRow(index: number, row: ScheduleRow): string {
    switch (row.kind) {
      case 'YEAR':
        return `year-${row.year}`;
      case 'INSTALLMENT':
        return `installment-${row.installment.number}`;
      default:
        return `disbursement-${index}`;
    }
  }

  toggleYear(year: number): void {
    this.expandedYears.update((years) => {
      const next = new Set(years);
      if (!next.delete(year)) {
        next.add(year);
      }
      return next;
    });
  }

  /** Opens an installment from its row, or closes it when it is already open. */
  toggleInstallment(row: ScheduleRow): void {
    if (row.kind === 'INSTALLMENT') {
      const { number } = row.installment;
      this.selectedNumber.update((current) => (current === number ? null : number));
      this.revealPanel();
    }
  }

  /** Opens an installment from the chart or the panel, and makes sure the table shows it. */
  showInstallment(number: number): void {
    const installment = this.installments().find((item) => item.number === number);
    if (!installment) {
      return;
    }
    if (!matchesFilter(installment, this.activeFilter())) {
      this.filter.set('ALL');
    }
    this.expandedYears.update(
      (years) =>
        new Set([
          ...years,
          installment.dueDate.getFullYear()
        ])
    );
    this.selectedNumber.set(number);
  }

  /** Lists the overdue installments and opens the oldest one. */
  showOverdue(installment: Installment): void {
    this.view.set('SUMMARY');
    this.filter.set('OVERDUE');
    this.showInstallment(installment.number);
  }

  step(offset: -1 | 1): void {
    const target = this.installments()[this.selectedIndex() + offset];
    if (target) {
      this.showInstallment(target.number);
    }
  }

  closePanel(): void {
    const number = this.selectedNumber();
    this.selectedNumber.set(null);
    // The close button is gone now, so the focus goes back to the row.
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`tr[data-row="${number}"]`)?.focus(), {
      injector: this.injector
    });
  }

  exportToPDF(): void {
    this.fullTable()?.exportToPDF();
  }

  /** On narrow screens the panel is above the table, so a row further down opens it out of sight. */
  private revealPanel(): void {
    afterNextRender(
      () => {
        const element = this.host.nativeElement;
        const panel = element.querySelector('.details');
        const table = element.querySelector('.table-card');
        if (panel && table && panel.getBoundingClientRect().bottom < table.getBoundingClientRect().top) {
          panel.scrollIntoView({ block: 'nearest' });
        }
      },
      { injector: this.injector }
    );
  }
}
