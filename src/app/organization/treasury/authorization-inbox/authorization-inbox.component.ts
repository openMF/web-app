/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryDecision, checkerDecisions, executiveDecisions } from '../shared/treasury-decision';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryLimitReasonsComponent } from '../shared/treasury-limit-reasons.component';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { PAGE_SIZES, TreasuryTableQuery } from '../shared/treasury-table-query';
import {
  AUTHORIZATION_STATUSES,
  AuthorizationRequest,
  CHANNELS,
  CLASSIFICATIONS,
  Page,
  TRANSACTION_TYPES
} from '../treasury.models';
import { TreasuryService } from '../treasury.service';

/** An inbox opens on what waits for its signature; this value of the filter shows every status instead. */
export const ANY_STATUS = 'ALL';

/** The columns the backend can sort by, newest submission first, with the text of their header. */
const SORT_LABELS: Record<string, string> = {
  submittedAt: 'treasury.fields.submitted',
  businessDate: 'treasury.fields.businessDate',
  reference: 'treasury.fields.request',
  amount: 'treasury.fields.amount',
  transactionCount: 'treasury.fields.transactions',
  serviceCode: 'treasury.fields.service',
  officeName: 'treasury.fields.office',
  status: 'treasury.fields.authorizationStatus'
};

/**
 * Batches waiting for a signature, and the requests the user submitted (WEB-1704). With the route data
 * `executive`, the batches that a checker referred to an executive.
 */
@Component({
  selector: 'mifosx-authorization-inbox',
  templateUrl: './authorization-inbox.component.html',
  styleUrls: ['./authorization-inbox.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatButtonToggleModule,
    MatIcon,
    MatPaginatorModule,
    MatProgressBar,
    MatSortModule,
    MatTableModule,
    TreasuryLabelPipe,
    TreasuryLimitReasonsComponent,
    TreasuryMoneyPipe,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuthorizationInboxComponent {
  private readonly api = inject(TreasuryService);
  private readonly credentials = inject(AuthenticationService).getCredentials();

  readonly executive = inject(ActivatedRoute).snapshot.data['executive'] === true;
  readonly firstStatus = this.executive ? 'PENDING_EXCEPTION' : 'PENDING_CHECKER';
  readonly transactionTypes = TRANSACTION_TYPES;
  readonly classifications = CLASSIFICATIONS;
  readonly channels = CHANNELS;
  readonly pageSizes = PAGE_SIZES;

  readonly table = new TreasuryTableQuery(
    [
      'view',
      'reference',
      'status',
      'businessDate',
      'transactionType',
      'classification',
      'channel',
      'currencyCode',
      'officeId'
    ],
    Object.keys(SORT_LABELS)
  );
  readonly filters = new FormGroup({
    view: text(),
    reference: new FormControl('', {
      nonNullable: true,
      validators: Validators.pattern(/^\s*[A-Za-z0-9._:-]{0,100}\s*$/)
    }),
    status: text(),
    businessDate: new FormControl<Date | null>(null),
    transactionType: text(),
    classification: text(),
    channel: text(),
    currencyCode: text(),
    officeId: text()
  });

  readonly requests = new TreasurySection<Page<AuthorizationRequest>>(inject(DestroyRef));
  readonly currencies = toSignal(this.api.getCurrencyCodes(), { initialValue: null });
  readonly offices = toSignal(this.api.getOffices(), { initialValue: null });
  /** The request the user opened last stays marked, also after a refresh. */
  readonly selected = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => Number(params.get('selected'))))
  );

  /**
   * Whether every row has the status asked for. Rows of an earlier answer stay on the screen while another
   * status is on its way or could not be loaded, so the filter alone does not tell.
   */
  private readonly statusKnown = computed(() => {
    const asked = this.table.state().filters.status ?? this.firstStatus;
    return !!this.requests.value()?.pageItems.every(({ status }) => status === asked);
  });
  /** Every exception is red, so its risk stands next to the limits; its status only where the filter does not tell. */
  readonly columns = computed(() => [
    'reference',
    'businessDate',
    'officeName',
    'serviceCode',
    'amount',
    'transactionCount',
    'submittedAt',
    this.executive ? 'exception' : 'risk',
    ...(this.executive && this.statusKnown() ? [] : ['status']),
    'actions'
  ]);
  /**
   * The sortable headers of the table, for the narrow screens that do not show them. The order in use is
   * always one of them, also when its column is hidden.
   */
  readonly sortOptions = computed(() =>
    [
      ...new Set([
        ...this.columns(),
        this.table.state().page.orderBy
      ])
    ]
      .filter((column) => column in SORT_LABELS)
      .map((column) => ({ column, label: SORT_LABELS[column] }))
  );
  readonly sortDirection = computed(() => (this.table.state().page.sortOrder === 'ASC' ? 'asc' : 'desc'));
  readonly mine = computed(() => !this.executive && this.table.state().filters.view === 'mine');
  readonly otherStatuses = computed(() => {
    const asked = this.table.state().filters.status;
    return this.mine()
      ? [...AUTHORIZATION_STATUSES]
      : [
          ANY_STATUS,
          ...AUTHORIZATION_STATUSES.filter(
            // A batch only gets to an executive once a checker has signed it, but a link can still ask for it.
            (status) => status !== this.firstStatus && (status !== 'PENDING_CHECKER' || status === asked)
          )
        ];
  });
  /** The empty first option stands for the first status, also when a link names that status. */
  readonly sameStatus = (option: string, status: string) =>
    option === status || (!option && status === this.firstStatus && !this.mine());
  readonly filtered = computed(() => Object.keys(this.table.state().filters).some((name) => name !== 'view'));

  constructor() {
    this.table.connect(this.filters);
    // Both views have their own first status, so the choice made in one means nothing in the other.
    this.filters.controls.view.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.filters.controls.status.setValue(''));
    effect(() => {
      this.table.state();
      untracked(() => this.load());
    });
  }

  load(): void {
    const { filters, page } = this.table.state();
    const { view, status, ...query } = filters;
    const mine = !this.executive && view === 'mine';
    const wanted = {
      ...query,
      status: status === ANY_STATUS ? undefined : (status ?? (mine ? undefined : this.firstStatus))
    };
    this.requests.load(
      this.executive
        ? this.api.getExceptions(wanted, page)
        : this.api.getAuthorizations({ ...wanted, submittedByMe: mine || undefined }, page),
      (error) => error || this.table.leaveEmptyPage(this.requests.value()!)
    );
  }

  /** Also for input that filters nothing yet: still being typed, or refused by the form. */
  canClear(): boolean {
    return (
      this.filtered() ||
      this.filters.invalid ||
      Object.entries(this.filters.value).some(
        ([
          name,
          value
        ]) => name !== 'view' && !!value
      )
    );
  }

  clear(): void {
    this.filters.reset({ view: this.filters.controls.view.value });
  }

  decisions(request: AuthorizationRequest): TreasuryDecision[] {
    if (!this.credentials) {
      return [];
    }
    return this.executive ? executiveDecisions(request, this.credentials) : checkerDecisions(request, this.credentials);
  }

  isOwn(request: AuthorizationRequest): boolean {
    return request.maker.id === this.credentials?.userId;
  }
}

function text(): FormControl<string> {
  return new FormControl('', { nonNullable: true });
}
