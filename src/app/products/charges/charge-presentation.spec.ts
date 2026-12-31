/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Charge } from './models/charge.model';
import {
  amountDigits,
  appliesToIcon,
  isPercentageCharge,
  matchesAppliesTo,
  matchesSearch,
  matchesStatus,
  matchesType,
  monthDayText,
  repeatUnitLabel
} from './charge-presentation';

function charge(values: object = {}): Charge {
  return {
    id: 1,
    name: 'Processing Fee',
    active: true,
    penalty: false,
    amount: 10,
    currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
    chargeAppliesTo: { id: 1, code: 'chargeAppliesTo.loan', value: 'Loan' },
    chargeTimeType: { id: 1, code: 'chargeTimeType.disbursement', value: 'Disbursement' },
    chargeCalculationType: { id: 1, code: 'chargeCalculationType.flat', value: 'Flat' },
    ...values
  } as Charge;
}

const percentage = { chargeCalculationType: { id: 2, code: 'percent', value: '% Amount' } };

describe('charge presentation', () => {
  it('treats every calculation type except flat as a percentage', () => {
    expect(isPercentageCharge(charge())).toBe(false);
    expect(isPercentageCharge(charge(percentage))).toBe(true);
  });

  it('shows money with the decimals of its currency and percentages with only the decimals they need', () => {
    expect(amountDigits(charge())).toBe('1.2-6');
    expect(amountDigits(charge({ currency: { code: 'JPY', name: 'Yen', decimalPlaces: 0 } }))).toBe('1.0-6');
    expect(amountDigits(charge(percentage))).toBe('1.0-6');
  });

  it('writes the due day from both formats Fineract uses', () => {
    expect(monthDayText('--07-22', 'en-US')).toBe('July 22');
    expect(
      monthDayText(
        [
          2,
          29
        ],
        'en-US'
      )
    ).toBe('February 29');
  });

  it('writes nothing without a due day', () => {
    expect(monthDayText(undefined, 'en-US')).toBe('');
    expect(monthDayText('', 'en-US')).toBe('');
  });

  it('repeats weekly fees in weeks and other fees in months', () => {
    expect(repeatUnitLabel(charge({ chargeTimeType: { id: 11 } }))).toBe('labels.catalogs.Weeks');
    expect(repeatUnitLabel(charge({ chargeTimeType: { id: 7 } }))).toBe('labels.catalogs.Months');
  });

  it('repeats overdue fees in the unit of their fee frequency', () => {
    const overdueFee = (value: string) =>
      charge({
        chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment', value: 'Overdue Fees' },
        feeInterval: 2,
        feeFrequency: { id: 1, code: `periodFrequencyType.${value.toLowerCase()}`, value }
      });
    expect(repeatUnitLabel(overdueFee('Weeks'))).toBe('labels.catalogs.Weeks');
    expect(repeatUnitLabel(overdueFee('Days'))).toBe('labels.catalogs.Days');
    expect(repeatUnitLabel(overdueFee('Months'))).toBe('labels.catalogs.Months');
  });

  it('has an icon for an unknown kind of account', () => {
    expect(appliesToIcon(1)).toBe('hand-holding-usd');
    expect(appliesToIcon(99)).toBe('folder');
  });

  it('matches the status, type and kind of account', () => {
    const penalty = charge({ active: false, penalty: true });
    expect(matchesStatus(penalty, 'ALL')).toBe(true);
    expect(matchesStatus(penalty, 'ACTIVE')).toBe(false);
    expect(matchesStatus(penalty, 'INACTIVE')).toBe(true);
    expect(matchesType(penalty, 'PENALTY')).toBe(true);
    expect(matchesType(penalty, 'FEE')).toBe(false);
    expect(matchesAppliesTo(penalty, 1)).toBe(true);
    expect(matchesAppliesTo(penalty, 2)).toBe(false);
  });

  it('matches every word of the search in any order', () => {
    expect(matchesSearch('Processing Fee USD Loan', '')).toBe(true);
    expect(matchesSearch('Processing Fee USD Loan', ' loan  PROCESSING ')).toBe(true);
    expect(matchesSearch('Processing Fee USD Loan', 'loan savings')).toBe(false);
  });
});
