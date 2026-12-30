/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TranslateService } from '@ngx-translate/core';
import { ChargeAppliesToCode } from 'app/products/charges/models/charge.model';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { LoanCharge } from '../models/loan-charge.model';

const INSTALLMENT_FEE_TIME_TYPE_ID = 8;

/** Fineract expects the fee for one installment or the percentage, never the calculated total. */
export function loanChargeAmountField(charge: LoanCharge, translate: TranslateService): InputBase {
  const code = charge.chargeCalculationType.code;
  const flatInstallment =
    charge.chargeTimeType?.id === INSTALLMENT_FEE_TIME_TYPE_ID &&
    code === ChargeAppliesToCode.ChargeCalculationTypeFlat;
  const useAmountOrPercentage = flatInstallment || code.includes('.percent.');

  return new InputBase({
    controlName: 'amount',
    label: translate.instant(flatInstallment ? 'labels.inputs.Installment Amount' : 'labels.inputs.Amount'),
    value: useAmountOrPercentage ? (charge.amountOrPercentage ?? '') : (charge.amount ?? charge.amountOrPercentage),
    type: 'number',
    required: true
  });
}
