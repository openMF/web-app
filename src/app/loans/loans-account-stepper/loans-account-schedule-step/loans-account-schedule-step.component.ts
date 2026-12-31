/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { LoansService } from 'app/loans/loans.service';
import { RepaymentSchedule } from 'app/loans/models/loan-account.model';
import { SettingsService } from 'app/settings/settings.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { RepaymentScheduleTabComponent } from '../../loans-view/repayment-schedule-tab/repayment-schedule-tab.component';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { monthEndDueDateLabel, monthEndDueDateStrategyId } from 'app/shared/loan/month-end-due-date/month-end-due-date';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-loans-account-schedule-step',
  templateUrl: './loans-account-schedule-step.component.html',
  styleUrls: ['./loans-account-schedule-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    RepaymentScheduleTabComponent,
    MatStepperPrevious,
    MatStepperNext
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoansAccountScheduleStepComponent {
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);

  /** Currency Code */
  @Input() currencyCode: string;
  /** Loans Account Template */
  @Input() loansAccountTemplate: Record<string, unknown>;
  /** Loans Account Product Template */
  @Input() loansAccountProductTemplate: {
    calendarOptions?: unknown;
    product?: { monthEndDueDateStrategy?: unknown };
  };
  /** Loans Account Data */
  @Input() loansAccount: Record<string, unknown>;

  repaymentScheduleDetails: RepaymentSchedule | null = null;

  loanId: string | null = null;

  private readonly destroyRef = inject(DestroyRef);
  private scheduleRequest?: Subscription;

  constructor() {
    this.loanId = this.route.snapshot.params['loanId'];
  }

  /**
   * The rule of this loan for a due date in a month without its day, when it is not the product's. The
   * calculation always follows the product, so its dates can differ from the saved schedule.
   */
  get overriddenMonthEndDueDateLabel(): string | null {
    const productStrategy = this.loansAccountProductTemplate?.product?.monthEndDueDateStrategy;
    return this.loansAccount?.['monthEndDueDateStrategy'] === monthEndDueDateStrategyId(productStrategy)
      ? null
      : monthEndDueDateLabel(this.loansAccount);
  }

  showRepaymentInfo(): void {
    // An answer that is still on its way belongs to older terms and must not replace the new schedule.
    this.scheduleRequest?.unsubscribe();
    this.repaymentScheduleDetails = null;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const payload = this.loansService.buildLoanRequestPayload(
      this.loansAccount,
      this.loansAccountTemplate,
      this.loansAccountProductTemplate.calendarOptions,
      locale,
      dateFormat
    );
    delete payload['enableInstallmentLevelDelinquency'];
    delete payload['externalId'];
    // The calculation refuses this field; the template tells the user when that matters.
    delete payload['monthEndDueDateStrategy'];

    this.scheduleRequest = this.loansService
      .calculateLoanSchedule(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: RepaymentSchedule) => {
        this.repaymentScheduleDetails = response;
        this.cdr.markForCheck();
      });
  }
}
