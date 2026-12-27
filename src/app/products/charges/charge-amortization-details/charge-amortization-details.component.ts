/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { ChargeAmortization, isAmortizedCharge } from '../models/charge-amortization';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Amortization settings of a charge or a loan charge. Shows nothing when the charge is not amortized. */
@Component({
  selector: 'mifosx-charge-amortization-details',
  templateUrl: './charge-amortization-details.component.html',
  styleUrls: ['./charge-amortization-details.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ChargeAmortizationDetailsComponent {
  @Input({ required: true }) charge: ChargeAmortization;

  get isAmortized(): boolean {
    return isAmortizedCharge(this.charge);
  }
}
