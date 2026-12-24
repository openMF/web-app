/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Code, codeCategory, codeName, matchesSearch } from './code-presentation';

function code(name: string, systemDefined = true): Code {
  return { id: 1, name, systemDefined };
}

describe('code presentation', () => {
  it.each([
    [
      'Gender',
      'Gender'
    ],
    [
      'LoanPurpose',
      'Loan Purpose'
    ],
    [
      'ADDRESS_TYPE',
      'Address Type'
    ],
    [
      'MARITAL STATUS',
      'Marital Status'
    ],
    [
      'Entity to Entity Access Types',
      'Entity to Entity Access Types'
    ],
    [
      'working_capital_loan_repayment_classification',
      'Working Capital Loan Repayment Classification'
    ],
    [
      'GROUPROLE',
      'Group Role'
    ],
    [
      'YesNo',
      'Yes / No'
    ]
  ])('shows the system code %s as "%s"', (name, expected) => {
    expect(codeName(code(name))).toBe(expected);
  });

  it('keeps the name of a code someone created', () => {
    expect(codeName(code('PRODUCT NAME', false))).toBe('PRODUCT NAME');
    expect(codeName(code('HouseType', false))).toBe('HouseType');
  });

  it.each([
    [
      'ClientType',
      'clients'
    ],
    [
      'COUNTRY',
      'address'
    ],
    [
      'CenterClosureReason',
      'groups'
    ],
    [
      'WriteOffReasons',
      'loans'
    ],
    [
      'working_capital_loan_disbursement_classification',
      'workingCapital'
    ],
    [
      'DebitTransactionFreezeReasons',
      'savings'
    ],
    [
      'AssetAccountTags',
      'accounting'
    ],
    [
      'PaymentType',
      'other'
    ],
    [
      'SomethingNew',
      'other'
    ]
  ])('puts the system code %s in %s', (name, category) => {
    expect(codeCategory(code(name))).toBe(category);
  });

  it('does not guess what a code someone created is used for', () => {
    expect(codeCategory(code('Gender', false))).toBe('other');
  });

  it('finds every word of a search in any order', () => {
    expect(matchesSearch('Loan Purpose LoanPurpose', 'purpose LOAN')).toBe(true);
    expect(matchesSearch('Loan Purpose LoanPurpose', 'loan gender')).toBe(false);
    expect(matchesSearch('Loan Purpose', '  ')).toBe(true);
  });
});
