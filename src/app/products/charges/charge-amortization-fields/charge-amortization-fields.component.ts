/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { StringEnumOptionData } from 'app/shared/models/option-data.model';
import {
  AMORTIZATION_CALCULATION_EFFECTIVE_RATE,
  AMORTIZATION_PERIOD_FULL_LOAN_TERM,
  AMORTIZATION_PERIOD_NONE,
  AMORTIZATION_PERIOD_NUMBER_OF_DAYS,
  ChargeAmortizationFormGroup,
  ChargeAmortizationOptions
} from '../models/charge-amortization';

/** Amortization settings of the create and edit charge forms. */
@Component({
  selector: 'mifosx-charge-amortization-fields',
  templateUrl: './charge-amortization-fields.component.html',
  styleUrls: ['./charge-amortization-fields.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ChargeAmortizationFieldsComponent {
  /** Amortization group of the charge form. */
  @Input({ required: true }) form: ChargeAmortizationFormGroup;
  /** Charge template with the amortization options. */
  @Input({ required: true }) template: ChargeAmortizationOptions;

  get isAmortized(): boolean {
    return this.form.controls.periodType.value !== AMORTIZATION_PERIOD_NONE;
  }

  get usesDays(): boolean {
    return this.form.controls.periodType.value === AMORTIZATION_PERIOD_NUMBER_OF_DAYS;
  }

  /** Effective rate is available only over the full loan term. */
  get calculationTypeOptions(): StringEnumOptionData[] {
    const options = this.template.amortizationCalculationTypeOptions ?? [];
    return this.form.controls.periodType.value === AMORTIZATION_PERIOD_FULL_LOAN_TERM
      ? options
      : options.filter((option) => option.id !== AMORTIZATION_CALCULATION_EFFECTIVE_RATE);
  }
}
