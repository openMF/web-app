/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { LoanAccountActionsComponent } from './loan-account-actions/loan-account-actions.component';
import { LoansAccountButtonConfiguration } from './loan-accounts-button-config';

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

/**
 * The menu must offer exactly what the Working Capital backend accepts for each status. Repayment,
 * Goodwill Credit, Payout Refund and Add Loan Charge share one rule there
 * (`REPAYMENT_LIKE_TXN_ALLOWED_LOAN_STATUSES` plus the charge validator): Active, Closed
 * (obligations met) and Overpaid. Everything else is narrower, and offering it would surface a
 * button that the backend rejects.
 */
describe('LoansAccountButtonConfiguration - Working Capital', () => {
  function namesFor(status: string): string[] {
    return new LoansAccountButtonConfiguration(true, status, null).singleButtons.map((button) => button.name);
  }

  function optionNamesFor(status: string): string[] {
    return new LoansAccountButtonConfiguration(true, status, null).options.map((option) => option.name);
  }

  const sharedActions = [
    'Add Loan Charge',
    'Make Repayment',
    'Goodwill Credit',
    'Payout Refund'
  ];

  it('offers every action the backend accepts on a closed loan', () => {
    expect(namesFor('Closed (obligations met)')).toEqual(sharedActions);
  });

  it('offers the same actions plus the credit balance refund on an overpaid loan', () => {
    expect(namesFor('Overpaid')).toEqual([
      ...sharedActions,
      'Credit Balance Refund'
    ]);
  });

  it('keeps the credit balance refund out of a closed loan, which carries no credit balance', () => {
    expect(namesFor('Closed (obligations met)')).not.toContain('Credit Balance Refund');
  });

  it.each([
    'Closed (obligations met)',
    'Overpaid'
  ])('does not offer an action the backend restricts to an active loan on %s', (status) => {
    const offered = [
      ...namesFor(status),
      ...optionNamesFor(status)
    ];
    [
      'Write Off',
      'Charge-Off',
      'Discount Fee',
      'Disburse',
      'Undo Disbursal'
    ].forEach((action) => expect(offered).not.toContain(action));
  });

  it.each([
    'Closed (obligations met)',
    'Overpaid'
  ])('does not offer a written-off only action on %s', (status) => {
    const offered = [
      ...namesFor(status),
      ...optionNamesFor(status)
    ];
    expect(offered).not.toContain('Recovery Payment');
    expect(offered).not.toContain('Undo Write-off');
  });

  it('still offers the recovery actions on a written off loan', () => {
    expect(namesFor('Closed (written off)')).toEqual([
      'Recovery Payment',
      'Undo Write-off'
    ]);
  });

  it('gates the shared actions with the Working Capital permissions', () => {
    const config = new LoansAccountButtonConfiguration(true, 'Closed (obligations met)', null);
    const permissionOf = (name: string) =>
      config.singleButtons.find((button) => button.name === name)?.taskPermissionName;

    expect(permissionOf('Make Repayment')).toBe('REPAYMENT_WORKINGCAPITALLOAN');
    expect(permissionOf('Add Loan Charge')).toBe('CREATE_WORKINGCAPITALLOANCHARGE');
    expect(permissionOf('Payout Refund')).toBe('PAYOUTREFUND_WORKINGCAPITALLOAN');
    expect(permissionOf('Goodwill Credit')).toBe('GOODWILLCREDIT_WORKINGCAPITALLOAN');
  });

  describe('permission of the actions both products share', () => {
    /** Permission of each action the menu offers, whether as a button or in the More menu. */
    function permissionsFor(isWorkingCapital: boolean, status: string): Record<string, unknown> {
      const config = new LoansAccountButtonConfiguration(isWorkingCapital, status, null);
      return Object.fromEntries(
        [
          ...config.singleButtons,
          ...config.options
        ].map((action) => [
          action.name,
          action.taskPermissionName
        ])
      );
    }

    it('checks the Working Capital permissions on a Working Capital loan', () => {
      expect(permissionsFor(true, 'Submitted and pending approval')).toMatchObject({
        Approve: 'APPROVE_WORKINGCAPITALLOAN',
        'Modify Application': 'UPDATE_WORKINGCAPITALLOAN',
        Reject: 'REJECT_WORKINGCAPITALLOAN',
        Delete: 'DELETE_WORKINGCAPITALLOAN'
      });
      expect(permissionsFor(true, 'Approved')).toMatchObject({
        Disburse: 'DISBURSE_WORKINGCAPITALLOAN',
        'Undo Approval': 'APPROVALUNDO_WORKINGCAPITALLOAN'
      });
      expect(permissionsFor(true, 'Active')).toMatchObject({
        'Undo Disbursal': 'DISBURSALUNDO_WORKINGCAPITALLOAN'
      });
    });

    it('checks the term loan permissions on a term loan', () => {
      expect(permissionsFor(false, 'Submitted and pending approval')).toMatchObject({
        Approve: 'APPROVE_LOAN',
        'Modify Application': 'UPDATE_LOAN',
        Reject: 'REJECT_LOAN',
        Delete: 'DELETE_LOAN'
      });
      expect(permissionsFor(false, 'Approved')).toMatchObject({
        Disburse: 'DISBURSE_LOAN',
        'Undo Approval': 'APPROVALUNDO_LOAN'
      });
      expect(permissionsFor(false, 'Active')).toMatchObject({
        'Undo Disbursal': 'DISBURSALUNDO_LOAN'
      });
    });
  });

  it('leaves the term loan menu untouched, with its own refund actions and permissions', () => {
    const termLoan = new LoansAccountButtonConfiguration(false, 'Closed (obligations met)', null);

    expect(termLoan.singleButtons.map((button) => button.name)).toEqual([
      'Goodwill Credit',
      'Interest Payment Waiver',
      'Payout Refund',
      'Merchant Issued Refund'
    ]);
    // The term loan uses its own permission for the refund, not the Working Capital one.
    expect(termLoan.singleButtons.find((button) => button.name === 'Payout Refund')?.taskPermissionName).toBe(
      'PAYOUTREFUND_LOAN'
    );
    expect(termLoan.singleButtons.map((button) => button.taskPermissionName)).toEqual([
      'GOODWILLCREDIT_LOAN',
      'INTERESTPAYMENTWAIVER_LOAN',
      'PAYOUTREFUND_LOAN',
      'MERCHANTISSUEDREFUND_LOAN'
    ]);
  });
});

describe('LoansAccountButtonConfiguration - menu entries and their pages', () => {
  /** Entries that LoansViewComponent.loanAction() handles without opening the actions page. */
  const handledWithoutPage = [
    'Recover From Guarantor',
    'Delete',
    'Modify Application',
    'Transfer Funds',
    'Undo Re-Age',
    'Undo Re-Amortize',
    'Undo Charge-Off',
    'Mark as Fraud',
    'Unmark as Fraud'
  ];

  const statuses = [
    'Submitted and pending approval',
    'Approved',
    'Active',
    'Overpaid',
    'Closed (obligations met)',
    'Closed (written off)'
  ];

  function menuNamesFor(isWorkingCapital: boolean, status: string): string[] {
    const config = new LoansAccountButtonConfiguration(isWorkingCapital, status, null);
    return [
      ...config.singleButtons,
      ...config.options,
      ...config.optionsPayment
    ].map((item) => item.name);
  }

  /** The action names that the actions page can show. */
  function pageNames(): string[] {
    TestBed.configureTestingModule({
      imports: [LoanAccountActionsComponent],
      providers: [
        { provide: LoanProductService, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: { data: of({}), params: of({ action: 'Close' }), snapshot: { queryParamMap: new Map() } }
        }
      ]
    }).overrideComponent(LoanAccountActionsComponent, { set: { template: '', imports: [] } });
    return Object.keys(TestBed.createComponent(LoanAccountActionsComponent).componentInstance.actions);
  }

  it.each(statuses)('opens a page for every menu entry of a term loan that is %s', (status) => {
    const pages = pageNames();

    const withoutPage = menuNamesFor(false, status).filter(
      (name) => !handledWithoutPage.includes(name) && !pages.includes(name)
    );

    expect(withoutPage).toEqual([]);
  });

  it.each(statuses)('opens a page for every menu entry of a working capital loan that is %s', (status) => {
    const pages = pageNames();

    const withoutPage = menuNamesFor(true, status).filter(
      (name) => !handledWithoutPage.includes(name) && !pages.includes(name)
    );

    expect(withoutPage).toEqual([]);
  });

  it.each([
    'Submitted and pending approval',
    'Approved',
    'Active'
  ])('offers Loan Screen Reports on a term loan that is %s', (status) => {
    expect(menuNamesFor(false, status)).toContain('Loan Screen Reports');
  });
});
