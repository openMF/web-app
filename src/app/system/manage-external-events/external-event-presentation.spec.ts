/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import { externalEventCategory, externalEventName, matchesSearch } from './external-event-presentation';

describe('externalEventCategory', () => {
  it.each([
    [
      'LoanApprovedBusinessEvent',
      'loans'
    ],
    [
      'LoanProductCreateBusinessEvent',
      'loans'
    ],
    [
      'LoanTransactionMakeRepaymentPostBusinessEvent',
      'loanTransactions'
    ],
    [
      'LoanAccrualTransactionCreatedBusinessEvent',
      'loanTransactions'
    ],
    [
      'WorkingCapitalLoanDisbursalTransactionBusinessEvent',
      'workingCapital'
    ],
    [
      'SavingsDepositBusinessEvent',
      'savings'
    ],
    [
      'FixedDepositAccountCreateBusinessEvent',
      'savings'
    ],
    [
      'RecurringDepositAccountCreateBusinessEvent',
      'savings'
    ],
    [
      'ShareAccountApproveBusinessEvent',
      'shares'
    ],
    [
      'ClientCreateBusinessEvent',
      'clients'
    ],
    [
      'GroupsCreateBusinessEvent',
      'groups'
    ],
    [
      'CentersCreateBusinessEvent',
      'centers'
    ],
    [
      'DocumentCreatedBusinessEvent',
      'documents'
    ],
    [
      'SomethingNewBusinessEvent',
      'other'
    ]
  ])('lists %s under %s', (type, category) => {
    expect(externalEventCategory(type)).toBe(category);
  });
});

describe('externalEventName', () => {
  it('leaves out the ending every event has', () => {
    expect(externalEventName('LoanApprovedBusinessEvent', 'Loan Approved Business Event')).toBe('Loan Approved');
  });

  it('splits the type into words when there is no translation', () => {
    expect(externalEventName('WorkingCapitalLoanBreachUndoResetBusinessEvent', null)).toBe(
      'Working Capital Loan Breach Undo Reset'
    );
  });

  it('splits a translation that is one long word', () => {
    expect(externalEventName('LoanAcceptTransferBusinessEvent', 'PrêtAccepterTransferBusinessEvent')).toBe(
      'Prêt Accepter Transfer'
    );
  });

  it('keeps other translations as they are', () => {
    const translation = 'Evento de negocio: préstamo — reembolso (previo)';
    expect(externalEventName('LoanRefundPreBusinessEvent', translation)).toBe(translation);
  });
});

describe('matchesSearch', () => {
  it('finds the words in any order and case', () => {
    expect(matchesSearch('Loan Charge Refund', 'refund LOAN')).toBe(true);
  });

  it('needs every word', () => {
    expect(matchesSearch('Loan Charge Refund', 'loan approved')).toBe(false);
  });

  it('matches everything when nothing is searched', () => {
    expect(matchesSearch('Loan Charge Refund', '  ')).toBe(true);
  });
});
