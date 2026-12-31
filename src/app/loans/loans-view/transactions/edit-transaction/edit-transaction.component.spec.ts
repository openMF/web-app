/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditTransactionComponent } from './edit-transaction.component';

describe('EditTransactionComponent', () => {
  const businessDate = new Date(2026, 5, 10);

  /** A repayment as the transaction template endpoint returns it. */
  const repaymentTemplate = {
    id: 77,
    type: { id: 2, code: 'loanTransactionType.repayment', value: 'Repayment' },
    date: [
      2026,
      6,
      1
    ],
    amount: 150,
    externalId: 'original-external-id',
    // Fineract returns the payment type only inside paymentDetailData, never as a flat paymentTypeId.
    paymentDetailData: { id: 9, paymentType: { id: 1, name: 'Money Transfer' } },
    manuallyReversed: false,
    currency: { code: 'EUR', displaySymbol: '€' },
    paymentTypeOptions: [{ id: 1, name: 'Money Transfer' }]
  };

  /**
   * A Working Capital repayment as the template resolver assembles it: the
   * transaction itself plus the payment type options of the repayment template.
   */
  const workingCapitalRepayment = {
    id: 77,
    type: { id: 2, code: 'loanTransactionType.repayment', value: 'Repayment' },
    transactionDate: [
      2026,
      6,
      1
    ],
    transactionAmount: 150,
    externalId: 'original-external-id',
    reversed: false,
    paymentDetailData: { id: 9, paymentType: { id: 1, name: 'Money Transfer' } },
    currency: { code: 'EUR', displaySymbol: '€' },
    paymentTypeOptions: [{ id: 1, name: 'Money Transfer' }]
  };

  /** The numbers of a payment, saved with the transaction besides its payment type. */
  const savedNumbers = {
    accountNumber: 'ACC-1',
    checkNumber: 'CHQ-2',
    routingCode: 'RTG-3',
    receiptNumber: 'RCP-4',
    bankNumber: 'BNK-5'
  };

  /** Returns the transaction with the numbers saved in its payment detail. */
  const withSavedNumbers = (template: any) => ({
    ...template,
    paymentDetailData: { ...template.paymentDetailData, ...savedNumbers }
  });

  let loansServiceStub: any;
  let routerStub: any;

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, so the
   * tests exercise the real form and payload logic without rendering the template.
   * @param template The resolved transaction template; defaults to a repayment.
   * @param loanStatusCode Status code of the loan the transaction belongs to.
   * @param isWorkingCapital Whether the loan is a Working Capital one.
   * @param adjustMode Route data of the form route; `delta` opens the delta based adjustment.
   * @returns The initialised component.
   */
  function createComponent(
    template: any = repaymentTemplate,
    loanStatusCode = 'loanStatusType.active',
    isWorkingCapital = false,
    adjustMode?: string
  ): EditTransactionComponent {
    TestBed.resetTestingModule();
    // The component sits on `:loanId/transactions/:id/edit`, one level below the
    // route that declares the loan id, which is what the base component walks up
    // to when it navigates to a loan tab.
    const loansContainerRoute: any = {};
    const transactionRoute: any = {
      data: of({ loanDetailsAssociationData: { status: { code: loanStatusCode } } }),
      routeConfig: { path: ':loanId/transactions/:id' },
      parent: loansContainerRoute
    };
    const editRoute: any = {
      data: of({ loansAccountTransactionTemplate: template }),
      routeConfig: { path: 'edit' },
      parent: transactionRoute,
      snapshot: { params: { loanId: '1' }, data: adjustMode ? { adjustMode } : {} }
    };
    editRoute.pathFromRoot = [
      loansContainerRoute,
      transactionRoute,
      editRoute
    ];
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: editRoute },
        { provide: Router, useValue: routerStub },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: !isWorkingCapital,
            isWorkingCapital,
            productType: { value: isWorkingCapital ? 'workingCapital' : 'loan' }
          }
        },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            formatDate: () => '10 June 2026',
            parseDate: (value: any) =>
              Array.isArray(value) ? new Date(value[0], value[1] - 1, value[2]) : new Date(value)
          }
        }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new EditTransactionComponent());
    component.ngOnInit();
    return component;
  }

  /** Returns the request body handed to the loans service by the last submit. */
  function submittedPayload(): any {
    return loansServiceStub.executeLoansAccountTransactionsCommand.mock.calls[0][2];
  }

  /** Returns the request body handed to the Working Capital command by the last submit. */
  function submittedWorkingCapitalPayload(): any {
    return loansServiceStub.applyWorkingCapitalLoanActionCommand.mock.calls[0][1];
  }

  /** Builds a Working Capital component with the form filled in the same way across tests. */
  function createFilledWorkingCapitalComponent(): EditTransactionComponent {
    const component = createComponent(workingCapitalRepayment, 'loanStatusType.active', true);
    component.editTransactionForm.patchValue({
      externalId: ' new-wc-external-id ',
      reversalExternalId: ' rev-1 ',
      note: ' Wrong amount ',
      accountNumber: ' ACC-1234 ',
      receiptNumber: ' R-1 '
    });
    return component;
  }

  beforeEach(() => {
    loansServiceStub = {
      executeLoansAccountTransactionsCommand: jest.fn().mockReturnValue(of({ resourceId: 78 })),
      applyWorkingCapitalLoanActionCommand: jest.fn().mockReturnValue(of({ resourceId: 78 }))
    };
    routerStub = { navigate: jest.fn() };
  });

  it('prefills date, amount and payment type but leaves the external id empty', () => {
    const component = createComponent();

    expect(component.editTransactionForm.controls.transactionAmount.value).toBe(150);
    expect(component.editTransactionForm.controls.paymentTypeId.value).toBe(1);
    // Re-sending the original id would collide with the row kept as reversed.
    expect(component.editTransactionForm.controls.externalId.value).toBeNull();
  });

  it('leaves the payment type empty when the term loan transaction has no payment detail', () => {
    const component = createComponent({ ...repaymentTemplate, paymentDetailData: null });

    expect(component.editTransactionForm.controls.paymentTypeId.value).toBeNull();
  });

  it('posts the adjust command against the transaction being adjusted', () => {
    const component = createComponent();

    component.submit();

    expect(loansServiceStub.executeLoansAccountTransactionsCommand).toHaveBeenCalledWith(
      '1',
      'adjust',
      expect.any(Object),
      77
    );
  });

  it('returns to the transaction list, which sits under the re-resolved loan route', () => {
    const component = createComponent();

    component.submit();

    // Going back to the transaction detail would stay inside the same parent
    // route, leaving the rewritten loan data unresolved.
    expect(routerStub.navigate).toHaveBeenCalledWith(
      [
        '1',
        'transactions'
      ],
      expect.any(Object)
    );
  });

  it('sends only the mandatory parameters when no optional field is filled in', () => {
    const component = createComponent();

    component.submit();

    expect(Object.keys(submittedPayload()).sort()).toEqual([
      'dateFormat',
      'locale',
      'paymentTypeId',
      'transactionAmount',
      'transactionDate'
    ]);
    expect(submittedPayload().transactionAmount).toBe(150);
    expect(submittedPayload().transactionDate).toBe('10 June 2026');
  });

  it('sends the optional fields once filled in, trimmed', () => {
    const component = createComponent();
    component.editTransactionForm.patchValue({
      externalId: ' new-external-id ',
      reversalExternalId: 'reversal-id',
      note: 'Corrected amount after reconciliation'
    });

    component.submit();

    expect(submittedPayload().externalId).toBe('new-external-id');
    expect(submittedPayload().reversalExternalId).toBe('reversal-id');
    expect(submittedPayload().note).toBe('Corrected amount after reconciliation');
  });

  it('drops the payment details the user typed and then collapsed', () => {
    const component = createComponent();
    component.addPaymentDetails();
    component.editTransactionForm.patchValue({ routingCode: 'RC-1', receiptNumber: 'RN-1' });

    component.addPaymentDetails();
    component.submit();

    expect(submittedPayload().routingCode).toBeUndefined();
    expect(submittedPayload().receiptNumber).toBeUndefined();
  });

  it('keeps the payment details while the section stays open', () => {
    const component = createComponent();
    component.addPaymentDetails();
    component.editTransactionForm.patchValue({ routingCode: 'RC-1', bankNumber: 'BN-1' });

    component.submit();

    expect(submittedPayload().routingCode).toBe('RC-1');
    expect(submittedPayload().bankNumber).toBe('BN-1');
  });

  describe('saved payment details', () => {
    it('keeps every saved number when only the amount is changed', () => {
      const component = createComponent(withSavedNumbers(repaymentTemplate));
      component.editTransactionForm.controls.transactionAmount.setValue(120);

      component.submit();

      expect(submittedPayload()).toEqual({
        transactionDate: '10 June 2026',
        transactionAmount: 120,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        paymentTypeId: 1,
        ...savedNumbers
      });
    });

    it('opens the section only when a number is saved', () => {
      const receiptOnly = { ...repaymentTemplate.paymentDetailData, receiptNumber: 'RCP-4' };

      expect(createComponent({ ...repaymentTemplate, paymentDetailData: receiptOnly }).showPaymentDetails).toBe(true);
      expect(createComponent(repaymentTemplate).showPaymentDetails).toBe(false);
      expect(createComponent({ ...repaymentTemplate, paymentDetailData: null }).showPaymentDetails).toBe(false);
    });

    it('goes back to the saved numbers when the section is collapsed', () => {
      const component = createComponent(withSavedNumbers(repaymentTemplate));
      component.editTransactionForm.patchValue({ receiptNumber: 'typed', bankNumber: null });

      component.addPaymentDetails();
      component.submit();

      expect(component.showPaymentDetails).toBe(false);
      expect(submittedPayload()).toEqual(expect.objectContaining(savedNumbers));
    });

    it('sends the numbers the user changed and leaves out the ones they cleared', () => {
      const component = createComponent(withSavedNumbers(repaymentTemplate));
      component.editTransactionForm.patchValue({ receiptNumber: 'RCP-9', checkNumber: '' });

      component.submit();

      expect(submittedPayload().receiptNumber).toBe('RCP-9');
      expect(submittedPayload().accountNumber).toBe('ACC-1');
      expect(submittedPayload()).not.toHaveProperty('checkNumber');
    });

    it('keeps the saved numbers in both adjustments of a Working Capital loan', () => {
      [
        undefined,
        'delta'
      ].forEach((adjustMode) => {
        loansServiceStub.applyWorkingCapitalLoanActionCommand.mockClear();
        const component = createComponent(
          withSavedNumbers(workingCapitalRepayment),
          'loanStatusType.active',
          true,
          adjustMode
        );
        component.editTransactionForm.controls.transactionAmount.setValue(20);

        component.submit();

        expect(submittedWorkingCapitalPayload().paymentDetails).toEqual({ paymentTypeId: 1, ...savedNumbers });
      });
    });
  });

  it('accepts a zero amount, which the adjust command reads as a reversal', () => {
    const component = createComponent();

    component.editTransactionForm.controls.transactionAmount.setValue(0);

    expect(component.editTransactionForm.controls.transactionAmount.valid).toBe(true);
    expect(component.editTransactionForm.valid).toBe(true);
  });

  it('sends a zero amount instead of dropping it', () => {
    const component = createComponent();
    component.editTransactionForm.controls.transactionAmount.setValue(0);

    component.submit();

    expect(submittedPayload().transactionAmount).toBe(0);
  });

  it('rejects a negative amount', () => {
    const component = createComponent();

    component.editTransactionForm.controls.transactionAmount.setValue(-1);

    expect(component.editTransactionForm.controls.transactionAmount.hasError('min')).toBe(true);
    expect(component.editTransactionForm.valid).toBe(false);
  });

  it('warns that the adjustment reopens a closed or overpaid loan', () => {
    expect(createComponent(repaymentTemplate, 'loanStatusType.overpaid').willReopenLoan).toBe(true);
    expect(createComponent(repaymentTemplate, 'loanStatusType.closed.obligations.met').willReopenLoan).toBe(true);
  });

  it('does not warn while the loan is still open', () => {
    expect(createComponent().willReopenLoan).toBe(false);
  });

  it('navigates away instead of offering the form for a reverse-only type', () => {
    createComponent({ ...repaymentTemplate, type: { id: 23, code: 'loanTransactionType.goodwillCredit' } });

    expect(routerStub.navigate).toHaveBeenCalled();
  });

  it('navigates away instead of offering the form for an already reversed transaction', () => {
    createComponent({ ...repaymentTemplate, manuallyReversed: true });

    expect(routerStub.navigate).toHaveBeenCalled();
  });

  describe('Working Capital', () => {
    it('prefills date, amount and payment type from the transaction fields', () => {
      const component = createComponent(workingCapitalRepayment, 'loanStatusType.active', true);

      expect(component.editTransactionForm.controls.transactionDate.value).toEqual(new Date(2026, 5, 1));
      expect(component.editTransactionForm.controls.transactionAmount.value).toBe(150);
      expect(component.editTransactionForm.controls.paymentTypeId.value).toBe(1);
      expect(component.paymentTypeOptions).toEqual([{ id: 1, name: 'Money Transfer' }]);
    });

    it('leaves the payment type empty when the transaction carries no payment detail', () => {
      const component = createComponent({ ...workingCapitalRepayment, paymentDetailData: null }, undefined, true);

      expect(component.editTransactionForm.controls.paymentTypeId.value).toBeNull();
    });

    it('posts the adjust command on the Working Capital resource', () => {
      const component = createComponent(workingCapitalRepayment, 'loanStatusType.active', true);

      component.submit();

      expect(loansServiceStub.applyWorkingCapitalLoanActionCommand).toHaveBeenCalledWith(
        '1',
        expect.any(Object),
        'adjust',
        77
      );
      expect(loansServiceStub.executeLoansAccountTransactionsCommand).not.toHaveBeenCalled();
    });

    it('posts a zero amount so the repayment is just undone', () => {
      const component = createComponent(workingCapitalRepayment, 'loanStatusType.active', true);
      component.editTransactionForm.controls.transactionAmount.setValue(0);

      expect(component.editTransactionForm.valid).toBe(true);
      component.submit();

      expect(submittedWorkingCapitalPayload().transactionAmount).toBe(0);
    });

    it('nests the payment details and sends the external id of the replacement', () => {
      const component = createFilledWorkingCapitalComponent();

      component.submit();

      expect(submittedWorkingCapitalPayload()).toEqual({
        transactionDate: '10 June 2026',
        transactionAmount: 150,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        externalId: 'new-wc-external-id',
        reversalExternalId: 'rev-1',
        note: 'Wrong amount',
        paymentDetails: { paymentTypeId: 1, accountNumber: 'ACC-1234', receiptNumber: 'R-1' }
      });
    });

    it('leaves the payment details out entirely when none is filled in', () => {
      const component = createComponent(
        { ...workingCapitalRepayment, paymentDetailData: null },
        'loanStatusType.active',
        true
      );

      component.submit();

      expect(submittedWorkingCapitalPayload()).toEqual({
        transactionDate: '10 June 2026',
        transactionAmount: 150,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
    });

    it('offers the form for every repayment like type the adjust command accepts', () => {
      [
        22,
        23,
        26
      ].forEach((typeId) => {
        routerStub.navigate.mockClear();
        createComponent({ ...workingCapitalRepayment, type: { id: typeId } }, 'loanStatusType.active', true);

        expect(routerStub.navigate).not.toHaveBeenCalled();
      });
    });

    it('navigates away instead of offering the form for a type the command rejects', () => {
      [
        1,
        9
      ].forEach((typeId) => {
        routerStub.navigate.mockClear();
        createComponent({ ...workingCapitalRepayment, type: { id: typeId } }, 'loanStatusType.active', true);

        expect(routerStub.navigate).toHaveBeenCalled();
      });
    });

    it('navigates away instead of offering the form for an already reversed repayment', () => {
      createComponent({ ...workingCapitalRepayment, reversed: true }, 'loanStatusType.active', true);

      expect(routerStub.navigate).toHaveBeenCalled();
    });
  });

  describe('Working Capital adjust by difference', () => {
    /** Builds the component on the delta route for the given Working Capital transaction. */
    function createDeltaComponent(template: any = workingCapitalRepayment): EditTransactionComponent {
      return createComponent(template, 'loanStatusType.active', true, 'delta');
    }

    it('reads the mode from the route and names the amount after the difference', () => {
      const component = createDeltaComponent();

      expect(component.isDeltaMode).toBe(true);
      expect(component.amountLabel).toBe('Adjustment Amount');
      expect(createComponent(workingCapitalRepayment, 'loanStatusType.active', true).isDeltaMode).toBe(false);
    });

    it('keeps the original amount aside and leaves the difference empty', () => {
      const component = createDeltaComponent();

      // Prefilling the current amount would double the transaction.
      expect(component.originalAmount).toBe(150);
      expect(component.editTransactionForm.controls.transactionAmount.value).toBeNull();
      expect(component.editTransactionForm.controls.transactionDate.value).toEqual(new Date(2026, 5, 1));
      expect(component.editTransactionForm.controls.paymentTypeId.value).toBe(1);
    });

    it('posts the delta based command on the Working Capital resource with the signed difference', () => {
      const component = createDeltaComponent();
      component.editTransactionForm.controls.transactionAmount.setValue(-40);

      component.submit();

      expect(loansServiceStub.applyWorkingCapitalLoanActionCommand).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({ transactionAmount: -40 }),
        'adjust-by-delta',
        77
      );
      expect(loansServiceStub.executeLoansAccountTransactionsCommand).not.toHaveBeenCalled();
    });

    it('sends the external id of the replacement, which the delta based command accepts', () => {
      const component = createDeltaComponent();
      component.editTransactionForm.patchValue({ transactionAmount: 40, externalId: ' new-wc-external-id ' });

      component.submit();

      expect(submittedWorkingCapitalPayload().externalId).toBe('new-wc-external-id');
    });

    it('rejects a zero difference, which the backend refuses as a no-op', () => {
      const component = createDeltaComponent();

      component.editTransactionForm.controls.transactionAmount.setValue(0);

      expect(component.editTransactionForm.controls.transactionAmount.hasError('zeroAmount')).toBe(true);
      expect(component.editTransactionForm.valid).toBe(false);
    });

    it('rejects a decrease larger than the amount, which the backend refuses as an overshoot', () => {
      const component = createDeltaComponent();

      component.editTransactionForm.controls.transactionAmount.setValue(-150.01);

      expect(component.minAmount).toBe(-150);
      expect(component.editTransactionForm.controls.transactionAmount.hasError('min')).toBe(true);
      expect(component.editTransactionForm.valid).toBe(false);
    });

    it('accepts the difference that cancels the amount and flags it as a plain reversal', () => {
      const component = createDeltaComponent();

      component.editTransactionForm.controls.transactionAmount.setValue(-150);

      expect(component.editTransactionForm.controls.transactionAmount.valid).toBe(true);
      expect(component.resultingAmount).toBe(0);
      expect(component.reversesWithoutReplacement).toBe(true);
    });

    it('works out the amount the replacement will carry', () => {
      const component = createDeltaComponent();

      component.editTransactionForm.controls.transactionAmount.setValue(40);

      expect(component.resultingAmount).toBe(190);
      expect(component.reversesWithoutReplacement).toBe(false);
    });

    it('offers the form on every type the delta based command accepts', () => {
      [
        2,
        22,
        23,
        26
      ].forEach((typeId) => {
        routerStub.navigate.mockClear();
        createDeltaComponent({ ...workingCapitalRepayment, type: { id: typeId } });

        expect(routerStub.navigate).not.toHaveBeenCalled();
      });
    });

    it('navigates away instead of offering the form for a type the command rejects', () => {
      createDeltaComponent({ ...workingCapitalRepayment, type: { id: 44 } });

      expect(routerStub.navigate).toHaveBeenCalled();
    });

    it('navigates away instead of offering the form for an already reversed transaction', () => {
      createDeltaComponent({ ...workingCapitalRepayment, reversed: true });

      expect(routerStub.navigate).toHaveBeenCalled();
    });

    it('navigates away on a Term Loan, which has no delta based command', () => {
      createComponent(repaymentTemplate, 'loanStatusType.active', false, 'delta');

      expect(routerStub.navigate).toHaveBeenCalled();
    });
  });
});
