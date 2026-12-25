/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanProduct } from './models/loan-product.model';
import {
  accountingRuleLabel,
  dateTime,
  loanProductStatus,
  matchesSearch,
  singlePeriodLabel
} from './loan-product-presentation';

describe('loan product presentation', () => {
  it('reads the status', () => {
    expect(loanProductStatus({ status: 'loanProduct.active' } as LoanProduct)).toBe('ACTIVE');
    expect(loanProductStatus({ status: 'loanProduct.inActive' } as LoanProduct)).toBe('INACTIVE');
  });

  it('names the accounting rules of both product types', () => {
    const label = (id: number | string) => accountingRuleLabel({ accountingRule: { id } } as LoanProduct);
    expect(label(1)).toBe('labels.accounting.NONE');
    expect(label(3)).toBe('labels.accounting.Accrual (periodic)');
    expect(label('ACC_DEF_REV_AM')).toBe('labels.accounting.ACC_DEF_REV_AM');
    expect(label('SOMETHING_NEW')).toBeNull();
    expect(accountingRuleLabel({} as LoanProduct)).toBeNull();
  });

  it('has a label for one of a period, whatever its case', () => {
    expect(singlePeriodLabel('Months')).toBe('labels.buttons.Month');
    expect(singlePeriodLabel('DAYS')).toBe('labels.buttons.Day');
    expect(singlePeriodLabel('Semi Monthly')).toBeNull();
  });

  it('reads dates as arrays or text', () => {
    const date = new Date(2025, 9, 5).getTime();
    expect(
      dateTime([
        2025,
        10,
        5
      ])
    ).toBe(date);
    expect(dateTime('2025-10-05T00:00:00')).toBe(date);
    expect(dateTime('not a date')).toBe(0);
    expect(dateTime(undefined)).toBe(0);
  });

  it('matches every word of a search in any order', () => {
    expect(matchesSearch('Home Loan HL01', 'hl01 home')).toBe(true);
    expect(matchesSearch('Home Loan HL01', 'home car')).toBe(false);
    expect(matchesSearch('Home Loan HL01', '  ')).toBe(true);
  });
});
