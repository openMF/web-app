/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { TranslateModule } from '@ngx-translate/core';
import { EMPTY, Subscription, catchError, map, of, startWith, switchMap } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { InvestmentAccountState } from './investment-account.state';
import { Evidence, InterestPeriod, InterestSchedule, evidence } from './investment-management.models';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent,
  onOrAfter
} from './investment-management.shared';

export const UPCOMING_PAYMENTS = 3;

@Component({
  selector: 'mifosx-investment-interest-schedule',
  imports: [
    TranslateModule,
    MatButtonModule,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-interest-schedule.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentInterestScheduleComponent {
  readonly state = inject(InvestmentAccountState);
  readonly schedule = signal<Evidence<InterestSchedule>>(evidence());
  readonly period = signal<Evidence<InterestPeriod>>(evidence());
  readonly selected = signal<number | null>(null);
  readonly currency = computed(() => this.state.application().value?.currencyCode ?? '');
  readonly digits = computed(() => this.schedule().value?.convention?.currencyDigits ?? null);
  /** True while the business date may still arrive from BE-06 readiness or BE-08 maturity status. */
  readonly businessDateLoading = computed(() => this.state.interest().loading || this.state.maturity().loading);
  /**
   * Next projected payment dates on or after the tenant business date; never posted or paid amounts. Null while the
   * business date is unknown, so "no upcoming payments" is only stated after filtering against a known date.
   */
  readonly upcoming = computed(() => {
    const businessDate = this.state.businessDate();
    if (!businessDate) return null;
    return (this.schedule().value?.periods ?? [])
      .filter((period) => onOrAfter(period.expectedPaymentDate, businessDate))
      .slice(0, UPCOMING_PAYMENTS);
  });
  private periodRead?: Subscription;

  constructor() {
    toObservable(this.state.epoch)
      .pipe(
        switchMap(() => {
          this.closePeriod();
          const id = this.state.verifiedId();
          if (!id) return EMPTY;
          if (!this.state.can('interest')) return of(evidence<InterestSchedule>({ denied: true }));
          return this.state.inScope(this.state.api.interestSchedule(id)).pipe(
            map((value) => evidence({ value })),
            catchError((error) => of(evidence<InterestSchedule>({ error: investmentError(error) }))),
            startWith(evidence<InterestSchedule>({ loading: true }))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((value) => this.schedule.set(value));
  }

  reload(): void {
    this.state.refresh();
  }

  showPeriod(periodNumber: number): void {
    const id = this.state.verifiedId();
    if (!id) return;
    this.periodRead?.unsubscribe();
    this.selected.set(periodNumber);
    this.period.set(evidence({ loading: true }));
    this.periodRead = this.state.inScope(this.state.api.interestPeriod(id, periodNumber)).subscribe({
      next: (value) => this.period.set(evidence({ value })),
      error: (error) => this.period.set(evidence({ error: investmentError(error) }))
    });
  }

  closePeriod(): void {
    this.periodRead?.unsubscribe();
    this.selected.set(null);
    this.period.set(evidence());
  }
}
