/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe, PercentPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { ExternalIdentifierComponent } from 'app/shared/external-identifier/external-identifier.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import {
  FixedDepositAccount,
  addDays,
  daysBetween,
  depositGrowth,
  depositStage,
  depositStart,
  interestShare,
  nextStep,
  toDay
} from './deposit-growth';
import { EarlyClosureComponent } from './early-closure/early-closure.component';
import { GrowthChartComponent } from './growth-chart/growth-chart.component';

/** How a fixed deposit grows, what closing it early would pay, and its terms. */
@Component({
  selector: 'mifosx-general-tab',
  templateUrl: './general-tab.component.html',
  styleUrls: ['./general-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    DateFormatPipe,
    EarlyClosureComponent,
    ExternalIdentifierComponent,
    GrowthChartComponent,
    PercentPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GeneralTabComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly settingsService = inject(SettingsService);
  private readonly authenticationService = inject(AuthenticationService);

  readonly account = toSignal(
    this.route.parent.data.pipe(map((data) => data['fixedDepositsAccountData'] as FixedDepositAccount)),
    { requireSync: true }
  );

  readonly today = computed(() => addDays(this.settingsService.businessDate, 0));
  readonly currencyCode = computed(() => this.account().currency.code);
  readonly stage = computed(() => depositStage(this.account().status));
  readonly isPlanned = computed(() => this.stage() === 'pending' || this.stage() === 'approved');
  readonly isClosed = computed(() => this.stage() === 'closed' || this.stage() === 'closedEarly');
  readonly next = computed(() => nextStep(this.stage()));
  readonly growth = computed(() => depositGrowth(this.account(), this.today()));
  readonly interestShare = computed(() => (this.isClosed() ? null : interestShare(this.account())));
  readonly expectedInterest = computed(() => (this.account().maturityAmount ?? 0) - this.account().depositAmount);

  /** Days of the term, null when a date is missing. */
  readonly term = computed(() => {
    const start = depositStart(this.account());
    const end = toDay(this.account().maturityDate);
    if (!start || !end) {
      return null;
    }
    const total = daysBetween(start, end);
    return {
      total,
      day: Math.min(Math.max(daysBetween(start, this.today()), 0), total),
      left: daysBetween(this.today(), end)
    };
  });

  readonly daysHeld = computed(() => {
    const start = depositStart(this.account());
    const closed = toDay(this.account().timeline.closedOnDate);
    return start && closed ? daysBetween(start, closed) : null;
  });

  /** Days the user can still close an active deposit early on, null without the permission or an estimate. */
  readonly earlyRange = computed(() => {
    const end = toDay(this.account().maturityDate);
    const isEarly = this.stage() === 'active' && end && daysBetween(this.today(), end) > 0;
    const canEstimate = !!this.growth()?.expected;
    return isEarly && canEstimate && this.mayCloseEarly() ? { from: this.today(), until: addDays(end, -1) } : null;
  });

  /** Starts at today again for another account. */
  readonly closeDate = linkedSignal({
    source: () => ({ id: this.account().id, today: this.today() }),
    computation: ({ today }) => today
  });

  /** Takes a day from the chart. Days outside the range are ignored. */
  pickCloseDate(date: Date): void {
    const range = this.earlyRange();
    if (range && daysBetween(range.from, date) >= 0 && daysBetween(date, range.until) >= 0) {
      this.closeDate.set(date);
    }
  }

  private mayCloseEarly(): boolean {
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return (
      !environment.productionModeEnableRBAC ||
      permissions.includes('ALL_FUNCTIONS') ||
      permissions.includes('PREMATURECLOSE_FIXEDDEPOSITACCOUNT')
    );
  }

  /** Opens the action page the same way as the account menu does. */
  openAction(name: string): void {
    this.router.navigate(
      [
        '../actions',
        name
      ],
      { relativeTo: this.route }
    );
  }
}
