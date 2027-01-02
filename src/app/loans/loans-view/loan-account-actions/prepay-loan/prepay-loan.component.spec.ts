/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { PrepayLoanComponent } from './prepay-loan.component';

describe('PrepayLoanComponent - contract termination', () => {
  const businessDate = new Date(2024, 2, 1);
  const maxFutureDate = new Date(2100, 0, 1);

  /** The payoff quote the contract termination template returns for the business date. */
  const contractTerminationTemplate = {
    actionName: 'Contract Termination',
    currency: { code: 'EUR', displaySymbol: '€' },
    amount: 84.06,
    principalPortion: 83.57,
    interestPortion: 0.49,
    feeChargesPortion: 0,
    penaltyChargesPortion: 0
  };

  /** The quote for 31 March 2024: same principal, interest accrued to the later date. */
  const futureDatedTemplate = {
    ...contractTerminationTemplate,
    amount: 84.53,
    interestPortion: 0.96
  };

  let loansServiceStub: any;
  let routerStub: any;

  /**
   * The action route as the router activates it: `:loanId/actions/:action`, the
   * route the base component walks up to when it navigates to a loan tab.
   */
  function actionRouteStub(): any {
    const loansContainerRoute: any = {};
    const route: any = {
      routeConfig: { path: ':loanId/actions/:action' },
      parent: loansContainerRoute,
      snapshot: { params: { loanId: '1' } }
    };
    route.pathFromRoot = [
      loansContainerRoute,
      route
    ];
    return route;
  }

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, so the tests exercise the real form,
   * date bounds and payload logic without rendering the template.
   * @param dataObject The resolved action template; defaults to the contract termination quote.
   * @returns The initialised component.
   */
  function createComponent(dataObject: any = contractTerminationTemplate): PrepayLoanComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ActivatedRoute, useValue: actionRouteStub() },
        { provide: Router, useValue: routerStub },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: { businessDate, maxFutureDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        // Real date helpers, not constants: the bound and the re-quote below both depend on actual date maths.
        {
          provide: Dates,
          useValue: {
            formatDate: (date: Date, _format: string) => (date instanceof Date ? `${date.getDate()} ${[
                      'January',
                      'February',
                      'March',
                      'April',
                      'May',
                      'June',
                      'July',
                      'August',
                      'September',
                      'October',
                      'November',
                      'December'
                    ][date.getMonth()]} ${date.getFullYear()}` : String(date)),
            parseDate: (value: any) =>
              value instanceof Array ? new Date(value[0], value[1] - 1, value[2]) : new Date(value),
            isBefore: (date1: Date, date2: Date) =>
              Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate()) <
              Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate())
          }
        }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new PrepayLoanComponent());
    component.dataObject = dataObject;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    loansServiceStub = {
      getLoanAccountDetails: jest.fn().mockReturnValue(
        of({ timeline: { actualMaturityDate: [
              2024,
              4,
              1
            ] } })
      ),
      getLoanContractTerminationTemplate: jest.fn().mockReturnValue(of(futureDatedTemplate)),
      getLoanPrepayLoanActionTemplate: jest.fn().mockReturnValue(of(contractTerminationTemplate)),
      loanActionButtons: jest.fn().mockReturnValue(of({})),
      submitLoanActionButton: jest.fn().mockReturnValue(of({}))
    };
    routerStub = { navigate: jest.fn() };
  });

  it('defaults the termination date to the business date', () => {
    const component = createComponent();

    expect(component.contractTermination).toBe(true);
    expect(component.prepayLoanForm.controls.transactionDate.value).toBe(businessDate);
    expect(component.minDate).toBe(businessDate);
  });

  it('bounds the picker one day before the maturity date', () => {
    const component = createComponent();

    expect(loansServiceStub.getLoanAccountDetails).toHaveBeenCalledWith('1');
    expect(component.maturityDate).toEqual(new Date(2024, 3, 1));
    expect(component.maxDate).toEqual(new Date(2024, 2, 31));
  });

  it('keeps the business date selectable when the loan has already matured', () => {
    loansServiceStub.getLoanAccountDetails.mockReturnValue(
      of({ timeline: { actualMaturityDate: [
            2024,
            1,
            1
          ] } })
    );

    const component = createComponent();

    expect(component.maxDate).toBe(businessDate);
  });

  it('leaves the date unbounded when the loan has no maturity date', () => {
    loansServiceStub.getLoanAccountDetails.mockReturnValue(of({ timeline: {} }));

    const component = createComponent();

    expect(component.maturityDate).toBeNull();
    expect(component.maxDate).toBe(maxFutureDate);
  });

  it('re-quotes the payoff when the termination date changes', () => {
    const component = createComponent();

    component.prepayLoanForm.patchValue({ transactionDate: new Date(2024, 2, 31) });

    expect(loansServiceStub.getLoanContractTerminationTemplate).toHaveBeenCalledWith('1', '31 March 2024');
    expect(component.prepayData.amount).toBe(84.53);
    expect(component.prepayData.interestPortion).toBe(0.96);
  });

  it('does not re-quote when the typed date cannot be read', () => {
    const component = createComponent();
    loansServiceStub.getLoanContractTerminationTemplate.mockClear();

    component.prepayLoanForm.patchValue({ transactionDate: null });

    expect(loansServiceStub.getLoanContractTerminationTemplate).not.toHaveBeenCalled();
    expect(component.prepayData.interestPortion).toBe(0.49);
  });

  it('shows the latest date quote even when an earlier response arrives last', () => {
    const firstQuote = new Subject<any>();
    const secondQuote = new Subject<any>();
    loansServiceStub.getLoanContractTerminationTemplate = jest
      .fn()
      .mockReturnValueOnce(firstQuote)
      .mockReturnValueOnce(secondQuote);
    const component = createComponent();

    component.prepayLoanForm.patchValue({ transactionDate: new Date(2024, 2, 20) });
    component.prepayLoanForm.patchValue({ transactionDate: new Date(2024, 2, 31) });
    secondQuote.next(futureDatedTemplate);
    firstQuote.next({ ...contractTerminationTemplate, amount: 84.2, interestPortion: 0.63 });

    expect(component.prepayData.amount).toBe(84.53);
    expect(component.prepayData.interestPortion).toBe(0.96);
  });

  it('posts the termination date with the locale and date format', () => {
    const component = createComponent();
    component.prepayLoanForm.patchValue({
      transactionDate: new Date(2024, 2, 31),
      externalId: 'ct-ext-1',
      note: 'settled early'
    });

    component.submit();

    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(1);
    const [
      loanId,
      command,
      payload
    ] = loansServiceStub.loanActionButtons.mock.calls[0];
    expect(loanId).toBe('1');
    expect(command).toBe('contractTermination');
    expect(payload).toEqual({
      transactionDate: '31 March 2024',
      externalId: 'ct-ext-1',
      note: 'settled early',
      locale: 'en',
      dateFormat: 'dd MMMM yyyy'
    });
    // Back to the loan's general tab, built from the route that holds `:loanId` rather than `../` counting.
    expect(routerStub.navigate).toHaveBeenCalledTimes(1);
    expect(routerStub.navigate).toHaveBeenCalledWith(
      [
        '1',
        'general'
      ],
      { queryParams: { productType: 'loan' }, relativeTo: TestBed.inject(ActivatedRoute).parent }
    );
  });

  it('leaves the prepay flow on the business date bound and asks for no loan details', () => {
    const component = createComponent({ ...contractTerminationTemplate, actionName: 'Prepay Loan' });

    expect(component.contractTermination).toBe(false);
    expect(component.maxDate).toBe(businessDate);
    expect(loansServiceStub.getLoanAccountDetails).not.toHaveBeenCalled();
    expect(loansServiceStub.getLoanContractTerminationTemplate).not.toHaveBeenCalled();
  });

  it('starts the prepay date on the business date, the latest date the picker allows', () => {
    const component = createComponent({ ...contractTerminationTemplate, actionName: 'Prepay Loan' });

    expect(component.prepayLoanForm.value.transactionDate).toBe(businessDate);
    expect(component.prepayLoanForm.value.transactionAmount).toBe(contractTerminationTemplate.amount);
  });

  it('prevents duplicate contract termination submissions while a request is in flight', () => {
    const component = createComponent();
    const inFlight = new Subject<any>();
    loansServiceStub.loanActionButtons.mockReturnValueOnce(inFlight);

    component.submit();
    component.submitContractTermination();

    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    inFlight.next({});
    expect(routerStub.navigate).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
  });

  it('restores isSubmitting on contract termination error and allows retrying', () => {
    const component = createComponent();
    loansServiceStub.loanActionButtons
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(routerStub.navigate).not.toHaveBeenCalled();

    component.submit();
    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(2);
    expect(routerStub.navigate).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate prepay repayment submissions while a request is in flight', () => {
    const component = createComponent({ ...contractTerminationTemplate, actionName: 'Prepay Loan' });
    const inFlight = new Subject<any>();
    loansServiceStub.submitLoanActionButton.mockReturnValueOnce(inFlight);

    component.submit();
    component.submitRepayment();

    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    inFlight.next({});
    expect(routerStub.navigate).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
  });

  it('restores isSubmitting on prepay repayment error and allows retrying', () => {
    const component = createComponent({ ...contractTerminationTemplate, actionName: 'Prepay Loan' });
    loansServiceStub.submitLoanActionButton
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(routerStub.navigate).not.toHaveBeenCalled();

    component.submit();
    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(2);
    expect(routerStub.navigate).toHaveBeenCalledTimes(1);
  });

  it('does not call the API when the prepay form is invalid', () => {
    const component = createComponent({ ...contractTerminationTemplate, actionName: 'Prepay Loan' });
    component.prepayLoanForm.controls['transactionAmount'].setValue('');

    component.submit();
    component.submitRepayment();

    expect(loansServiceStub.submitLoanActionButton).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });

  describe('Submit button permission guard (WEB-2105)', () => {
    let rbacWasEnabled: boolean;

    beforeEach(() => {
      rbacWasEnabled = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
    });

    afterEach(() => {
      environment.productionModeEnableRBAC = rbacWasEnabled;
    });

    it.each([
      { actionName: 'Contract Termination', permissions: ['CONTRACT_TERMINATION_LOAN'], visible: true },
      { actionName: 'Contract Termination', permissions: ['REPAYMENT_LOAN'], visible: false },
      { actionName: 'Prepay Loan', permissions: ['REPAYMENT_LOAN'], visible: true },
      { actionName: 'Prepay Loan', permissions: ['CONTRACT_TERMINATION_LOAN'], visible: false }
    ])(
      'for $actionName renders Submit=$visible when permissions=$permissions',
      async ({ actionName, permissions, visible }) => {
        TestBed.resetTestingModule();
        await TestBed.configureTestingModule({
          imports: [
            PrepayLoanComponent,
            TranslateModule.forRoot()
          ],
          providers: [
            DecimalPipe,
            provideNoopAnimations(),
            provideNativeDateAdapter(),
            { provide: ActivatedRoute, useValue: actionRouteStub() },
            { provide: Router, useValue: routerStub },
            { provide: LoansService, useValue: loansServiceStub },
            {
              provide: LoanProductService,
              useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
            },
            {
              provide: SettingsService,
              useValue: {
                businessDate,
                maxFutureDate,
                dateFormat: 'dd MMMM yyyy',
                language: { code: 'en' },
                decimals: 2
              }
            },
            {
              provide: Dates,
              useValue: {
                formatDate: (date: Date, _format: string) => (date instanceof Date ? `${date.getDate()} ${[
                          'January',
                          'February',
                          'March',
                          'April',
                          'May',
                          'June',
                          'July',
                          'August',
                          'September',
                          'October',
                          'November',
                          'December'
                        ][date.getMonth()]} ${date.getFullYear()}` : String(date)),
                parseDate: (value: any) =>
                  value instanceof Array ? new Date(value[0], value[1] - 1, value[2]) : new Date(value),
                isBefore: (date1: Date, date2: Date) =>
                  Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate()) <
                  Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate())
              }
            },
            { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
          ]
        }).compileComponents();

        const fixture = TestBed.createComponent(PrepayLoanComponent);
        fixture.componentInstance.dataObject = { ...contractTerminationTemplate, actionName };
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('button[color="primary"]') !== null).toBe(visible);
      }
    );
  });
});
