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
import { CheckerDecision, checkerDecisions } from '../shared/treasury-decision';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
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

/** The inbox opens on what waits for a checker; this value of the filter shows every status instead. */
const ANY_STATUS = 'ALL';

/** Batches waiting for a signature, and the requests the user submitted (WEB-1704). */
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
    TreasuryMoneyPipe,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuthorizationInboxComponent {
  private readonly api = inject(TreasuryService);
  private readonly credentials = inject(AuthenticationService).getCredentials();

  readonly transactionTypes = TRANSACTION_TYPES;
  readonly classifications = CLASSIFICATIONS;
  readonly channels = CHANNELS;
  readonly pageSizes = PAGE_SIZES;
  readonly columns = [
    'reference',
    'businessDate',
    'officeName',
    'serviceCode',
    'amount',
    'transactionCount',
    'submittedAt',
    'risk',
    'status',
    'actions'
  ];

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
    [
      'submittedAt',
      'businessDate',
      'reference',
      'amount',
      'transactionCount',
      'serviceCode',
      'officeName',
      'status'
    ]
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

  readonly mine = computed(() => this.table.state().filters.view === 'mine');
  readonly otherStatuses = computed(() => (this.mine() ? [...AUTHORIZATION_STATUSES] : [
          ANY_STATUS,
          ...AUTHORIZATION_STATUSES.filter((status) => status !== 'PENDING_CHECKER')
        ]));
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
    const mine = view === 'mine';
    this.requests.load(
      this.api.getAuthorizations(
        {
          ...query,
          status: status === ANY_STATUS ? undefined : (status ?? (mine ? undefined : 'PENDING_CHECKER')),
          submittedByMe: mine || undefined
        },
        page
      ),
      (error) => error || this.table.leaveEmptyPage(this.requests.value()!)
    );
  }

  clear(): void {
    this.filters.reset({ view: this.filters.controls.view.value });
  }

  decisions(request: AuthorizationRequest): CheckerDecision[] {
    return this.credentials ? checkerDecisions(request, this.credentials) : [];
  }

  isOwn(request: AuthorizationRequest): boolean {
    return request.maker.id === this.credentials?.userId;
  }
}

function text(): FormControl<string> {
  return new FormControl('', { nonNullable: true });
}
