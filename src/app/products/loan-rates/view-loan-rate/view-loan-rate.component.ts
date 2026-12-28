/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { YesnoPipe } from 'app/pipes/yesno.pipe';
import { LoanRate } from 'app/shared/loan/loan-rates/loan-rate';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * View loan rate component.
 */
@Component({
  selector: 'mifosx-view-loan-rate',
  templateUrl: './view-loan-rate.component.html',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    YesnoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewLoanRateComponent {
  /** Loan rate data. */
  loanRate: LoanRate = inject(ActivatedRoute).snapshot.data['loanRate'];
}
