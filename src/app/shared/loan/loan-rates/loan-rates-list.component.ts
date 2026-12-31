/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/** Custom Imports */
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanRate, sumRates } from './loan-rate';

/**
 * Lists the rates of a loan or a loan product with their percentages.
 */
@Component({
  selector: 'mifosx-loan-rates-list',
  templateUrl: './loan-rates-list.component.html',
  styleUrl: './loan-rates-list.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanRatesListComponent {
  @Input({ required: true }) rates: LoanRate[] = [];
  /** Interest rate of the loan. A note is shown when the rates no longer add up to it. */
  @Input() interestRate: number | null = null;

  get total(): number {
    return sumRates(this.rates);
  }

  get notApplied(): boolean {
    return this.interestRate != null && Number(this.interestRate) !== this.total;
  }
}
