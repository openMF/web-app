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
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  untracked,
  viewChild
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { ReportOptions } from '../reports/treasury-report.models';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryLimitReasonsComponent } from '../shared/treasury-limit-reasons.component';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import {
  TreasuryFilter,
  TreasuryOperationsFiltersComponent,
  treasuryFilterForm
} from '../shared/treasury-operations-filters.component';
import {
  TreasuryOperationsTableComponent,
  TreasuryRow,
  cell,
  columns
} from '../shared/treasury-operations-table.component';
import { PeriodProblem, periodProblem } from '../shared/treasury-period';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryTableQuery } from '../shared/treasury-table-query';
import { Page, TreasuryUser } from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import { auditDetails, auditLink, auditStatusGroup } from './audit-entry';
import { AUDIT_FILTERS, AuditEntry, AuditOptions } from './treasury-audit.models';

const COLUMNS = columns(
  ['event'],
  [
    'recordedAt',
    undefined,
    'recordedAt'
  ],
  [
    'actor',
    undefined,
    'actor'
  ],
  ['source'],
  [
    'eventType',
    undefined,
    'eventType'
  ],
  ['dimension'],
  ['resource'],
  ['resourceReference'],
  ['correlationReference'],
  ['previousStatus'],
  ['newStatus'],
  ['reason']
);

/** Treasury Operations > Audit Log: every recorded event, which nothing here can change (WEB-1704). */
@Component({
  selector: 'mifosx-treasury-audit',
  templateUrl: './treasury-audit.component.html',
  styleUrl: '../shared/_treasury-operations.scss',
  imports: [
    DateFormatPipe,
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatProgressBar,
    RouterLink,
    TranslatePipe,
    TreasuryLabelPipe,
    TreasuryLimitReasonsComponent,
    TreasuryMoneyPipe,
    TreasuryOperationsFiltersComponent,
    TreasuryOperationsTableComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryAuditComponent {
  private readonly api = inject(TreasuryService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = toSignal(this.translate.onLangChange);

  /** Branches, limits and what this user may see. The list also works without them. */
  readonly access = new TreasurySection<ReportOptions>(this.destroyRef);
  readonly options = new TreasurySection<AuditOptions>(this.destroyRef);
  readonly entries = new TreasurySection<Page<AuditEntry>>(this.destroyRef);
  readonly query = new TreasuryTableQuery(AUDIT_FILTERS, [
    'recordedAt',
    'eventType',
    'actor'
  ]);
  readonly form = treasuryFilterForm(
    inject(FormBuilder),
    AUDIT_FILTERS.map((key) => ({ key }))
  );
  readonly columns = COLUMNS;

  readonly filters = computed<TreasuryFilter[]>(() => {
    const options = this.options.value();
    return [
      { key: 'fromDate' },
      { key: 'toDate' },
      { key: 'reference' },
      { key: 'actorId', label: 'treasury.fields.actor', choices: this.actors() },
      { key: 'eventType', group: 'event', options: options?.eventTypes ?? [] },
      { key: 'dimension', group: 'dimension', options: options?.dimensions ?? [] },
      { key: 'resource', group: 'resource', options: options?.resources ?? [] },
      { key: 'resourceId' }
    ];
  });
  private readonly actors = computed(() => {
    const actors = (this.options.value()?.actors ?? []).map((actor) => ({
      value: String(actor.id),
      label: personName(actor)
    }));
    // Somebody without an event in this period is still what the list is filtered by.
    const { actorId } = this.query.state().filters;
    return actorId && !actors.some(({ value }) => value === actorId) ? [
          ...actors,
          { value: actorId, label: `#${actorId}` }
        ] : actors;
  });

  private readonly fromDate = computed(() => this.query.state().filters.fromDate);
  private readonly toDate = computed(() => this.query.state().filters.toDate);
  private readonly ready = computed(() => !!this.access.value() || !!this.access.failure());
  private readonly period = computed(() =>
    periodProblem(this.fromDate(), this.toDate(), this.access.value()?.maximumDays)
  );
  readonly problem = computed<PeriodProblem | null>(() => {
    const { resource, resourceId } = this.query.state().filters;
    return this.period() ?? (resourceId && !resource ? { key: 'treasury.audit.resourceNeeded' } : null);
  });

  readonly rows = computed<TreasuryRow[]>(() => {
    this.language();
    return (this.entries.value()?.pageItems ?? []).map((entry) => this.row(entry));
  });
  readonly selected = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((params) => params.get('selected'))), {
    initialValue: null
  });
  readonly event = computed(() => {
    const entry = this.entries.value()?.pageItems.find(({ id }) => id === this.selected());
    return entry
      ? {
          entry,
          ...auditDetails(entry),
          statusGroup: auditStatusGroup(entry),
          link: auditLink(entry, this.access.value()?.canReadInstitution === true),
          office: this.access.value()?.offices.find(({ id }) => id === entry.officeId)?.name ?? entry.officeId
        }
      : null;
  });
  private readonly shownId = computed(() => this.event()?.entry.id);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    this.query.connect(this.form);
    this.access.load(this.api.getReportOptions());
    effect(() => {
      const period = { fromDate: this.fromDate(), toDate: this.toDate() };
      if (this.ready() && !this.period()) {
        untracked(() => this.options.load(this.api.getAuditOptions(period)));
      }
    });
    effect(() => {
      this.query.filters();
      // Events of other filters must not stand below the new ones, also when these cannot be loaded.
      untracked(() => this.entries.clear());
    });
    effect(() => {
      this.query.state();
      if (this.ready() && !this.problem()) {
        untracked(() => this.loadEntries());
      }
    });
    // The details open below a long table, so whoever opened them is taken there. Once: when the same
    // event comes back with other filters, the focus stays where the user is typing.
    let focused: string | null = null;
    afterRenderEffect(() => {
      const selected = this.selected();
      const panel = this.panel();
      if (!selected) {
        focused = null;
      } else if (panel && this.shownId() === selected && focused !== selected) {
        focused = selected;
        panel.nativeElement.focus();
      }
    });
  }

  refresh(): void {
    if (!this.access.value()) {
      this.access.load(this.api.getReportOptions());
    }
    if (!this.problem()) {
      this.options.load(this.api.getAuditOptions(this.query.state().filters));
      this.loadEntries();
    }
  }

  private loadEntries(): void {
    const { filters, page } = this.query.state();
    this.entries.loadPage(this.api.getAuditEntries(filters, page), page, (error) => {
      if (!error) {
        this.query.leaveEmptyPage(this.entries.value()!);
      }
    });
  }

  private row(entry: AuditEntry): TreasuryRow {
    const status = auditStatusGroup(entry);
    return {
      id: entry.id,
      cells: {
        event: cell.select(entry.id),
        recordedAt: cell.time(entry.recordedAt),
        actor: cell.text(entry.actor ? personName(entry.actor) : this.translate.instant('treasury.detail.system')),
        source: cell.code(entry.source, 'eventSource'),
        eventType: cell.code(entry.eventType, 'event'),
        dimension: cell.code(entry.dimension, 'dimension'),
        resource: cell.code(entry.resource, 'resource'),
        resourceReference: cell.text(
          entry.masked ? this.translate.instant('treasury.detail.withheld') : (entry.reference ?? entry.resourceId)
        ),
        correlationReference: cell.text(entry.correlationReference),
        previousStatus: cell.code(entry.previousStatus, status),
        newStatus: cell.code(entry.newStatus, status),
        reason: cell.text(entry.reason)
      }
    };
  }
}

function personName({ username, displayName }: TreasuryUser): string {
  return displayName ? `${displayName} (${username})` : username;
}
