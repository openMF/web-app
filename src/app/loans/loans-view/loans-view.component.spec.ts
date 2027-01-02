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
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faBars, faCheck, faCopy, faEdit, faPlus, faTimes } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ErrorHandlerService } from 'app/core/error-handler/error-handler.service';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { environment } from 'environments/environment';
import { LoansViewComponent } from './loans-view.component';

describe('LoansViewComponent', () => {
  const originalFlag = environment.enableNpaAccounting;
  const loanDetailsData = {
    loanProductName: 'Test loan',
    status: { active: false, value: 'Submitted and pending approval' },
    currency: { code: 'USD' },
    transactions: [] as any[]
  };

  let routeData$: BehaviorSubject<any>;
  let datatables$: Subject<any[]>;
  let arrearsConfiguration$: Subject<any>;
  let loansServiceStub: any;
  let systemServiceStub: any;
  let permissions: string[];

  /**
   * Resets the TestBed so each view starts with its own product configuration.
   * @param productType Which product the LoanProductService stub reports; defaults to a plain loan product.
   */
  function configureLoanView(
    productType: { isLoanProduct: boolean; isWorkingCapital: boolean } = {
      isLoanProduct: true,
      isWorkingCapital: false
    }
  ): void {
    const routeStub = {
      data: routeData$,
      params: new BehaviorSubject({ loanId: '1' }),
      snapshot: {
        params: { loanId: '1' },
        queryParamMap: convertToParamMap({})
      }
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DecimalPipe,
        provideNoopAnimations(),
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: SystemService, useValue: systemServiceStub },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: productType.isLoanProduct,
            isWorkingCapital: productType.isWorkingCapital,
            productType: { value: productType.isWorkingCapital ? 'working-capital' : 'loan' },
            loanAccountPath: productType.isWorkingCapital ? 'working-capital-loans' : 'loans',
            initialize: jest.fn()
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy' } },
        { provide: ErrorHandlerService, useValue: { handleError: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
  }

  function createComponent(productType?: Parameters<typeof configureLoanView>[0]): LoansViewComponent {
    configureLoanView(productType);
    return TestBed.runInInjectionContext(() => new LoansViewComponent());
  }

  /**
   * Seeds the resolved route data with an active loan, which is the only status
   * whose action menu carries Prepay Loan and Add Interest Pause.
   */
  function seedActiveLoan(overrides: Record<string, unknown> = {}): void {
    routeData$.next({
      loanDetailsData: {
        ...loanDetailsData,
        status: { active: true, value: 'Active' },
        ...overrides
      }
    });
  }

  /**
   * Flattens the assembled action menu to the button names, which is all these tests assert on.
   * @param component The component whose button configuration to read.
   * @returns The action names in menu order, or an empty list when no menu was built.
   */
  function buttonNames(component: LoansViewComponent): string[] {
    return (component.buttonConfig?.singleButtons ?? []).map((button: { name: string }) => button.name);
  }

  beforeEach(() => {
    permissions = [];
    routeData$ = new BehaviorSubject({ loanDetailsData });
    datatables$ = new Subject<any[]>();
    arrearsConfiguration$ = new Subject<any>();
    loansServiceStub = {
      getLoanDataTables: jest.fn(() => datatables$),
      getEntityDataTableChecks: jest.fn(() => of({ pageItems: [] }))
    };
    systemServiceStub = {
      getConfigurationByName: jest.fn(() => arrearsConfiguration$)
    };
  });

  afterEach(() => {
    environment.enableNpaAccounting = originalFlag;
  });

  it.each([
    { enabled: false, authorized: true, visible: false },
    { enabled: true, authorized: true, visible: true },
    { enabled: true, authorized: false, visible: false }
  ])('renders NPA Accounting=$visible when enabled=$enabled and authorized=$authorized', async (scenario) => {
    environment.enableNpaAccounting = scenario.enabled;
    permissions = [
      'READ_LOAN',
      'READ_GLACCOUNT',
      'READ_ANPA_ACCOUNTING'
    ];
    if (scenario.authorized) {
      permissions.push('READ_JOURNALENTRY');
    }
    configureLoanView();
    await TestBed.compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faBars, faCheck, faCopy, faEdit, faPlus, faTimes);
    const fixture = TestBed.createComponent(LoansViewComponent);
    fixture.detectChanges();

    const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]'), (tab) =>
      tab.textContent.trim()
    );
    expect(tabs).toContain('labels.inputs.General');
    expect(tabs).toContain('labels.inputs.Account Details');
    expect(tabs.includes('labels.anpa.title')).toBe(scenario.visible);
  });

  it.each([
    { name: 'a disbursed loan', disbursed: true, workingCapital: false, visible: true },
    { name: 'a loan that is not disbursed', disbursed: false, workingCapital: false, visible: false },
    { name: 'a disbursed Working Capital loan', disbursed: true, workingCapital: true, visible: false }
  ])('Balance on Date tab for $name: $visible', ({ disbursed, workingCapital, visible }) => {
    const timeline = disbursed ? { actualDisbursementDate: '2026-11-01' } : {};
    routeData$.next({ loanDetailsData: { ...loanDetailsData, timeline, balance: {} } });
    configureLoanView({ isLoanProduct: !workingCapital, isWorkingCapital: workingCapital });
    TestBed.inject(FaIconLibrary).addIcons(faBars, faCheck, faCopy, faEdit, faPlus, faTimes);
    const fixture = TestBed.createComponent(LoansViewComponent);
    fixture.detectChanges();

    const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]'), (tab) =>
      tab.textContent.trim()
    );
    expect(tabs.includes('labels.heading.Balance on Date')).toBe(visible);
  });

  it.each([
    {
      name: 'a loan with amortized fees',
      summary: { totalDeferredChargeIncome: 50 },
      workingCapital: false,
      visible: true
    },
    {
      name: 'a loan without amortized fees',
      summary: { totalDeferredChargeIncome: 0 },
      workingCapital: false,
      visible: false
    },
    { name: 'a server without the feature', summary: {}, workingCapital: false, visible: false },
    { name: 'a loan without a summary', summary: undefined, workingCapital: false, visible: false },
    { name: 'a Working Capital loan', summary: { totalDeferredChargeIncome: 50 }, workingCapital: true, visible: false }
  ])('Charge Amortization tab for $name: $visible', ({ summary, workingCapital, visible }) => {
    routeData$.next({ loanDetailsData: { ...loanDetailsData, summary, balance: {} } });
    configureLoanView({ isLoanProduct: !workingCapital, isWorkingCapital: workingCapital });
    TestBed.inject(FaIconLibrary).addIcons(faBars, faCheck, faCopy, faEdit, faPlus, faTimes);
    const fixture = TestBed.createComponent(LoansViewComponent);
    fixture.detectChanges();

    const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]'), (tab) =>
      tab.textContent.trim()
    );
    expect(tabs.includes('labels.heading.Charge Amortization')).toBe(visible);
  });

  it('does not wait for datatables or the arrears configuration before consuming route-resolved loan details', () => {
    const component = createComponent();

    expect(component.loanDetailsData).toEqual(loanDetailsData);
    expect(component.datatablesReady).toBe(false);
    expect(loansServiceStub.getLoanDataTables).toHaveBeenCalledWith('m_loan');
    expect(systemServiceStub.getConfigurationByName).toHaveBeenCalledWith('loan-arrears-delinquency-display-data');
  });

  it('populates deferred datatables and arrears configuration independently when each request completes', () => {
    const component = createComponent();
    const datatables = [{ registeredTableName: 'loan_extra' }];

    arrearsConfiguration$.next({ value: 2 });

    expect(component.loanDisplayArrearsDelinquency).toBe(2);
    expect(component.datatablesReady).toBe(false);

    datatables$.next(datatables);

    expect(component.loanDatatables).toEqual(datatables);
    expect(component.datatablesReady).toBe(true);
  });

  it('shows the datatable tabs when their list arrives after the page is drawn', () => {
    permissions = ['READ_loan_extra'];
    routeData$.next({ loanDetailsData: { ...loanDetailsData, loanProductId: 1 } });
    const checks$ = new Subject<any>();
    loansServiceStub.getEntityDataTableChecks.mockReturnValue(checks$);
    configureLoanView();
    TestBed.inject(FaIconLibrary).addIcons(faBars, faCheck, faCopy, faEdit, faPlus, faTimes);
    const fixture = TestBed.createComponent(LoansViewComponent);
    const tabs = () => {
      fixture.detectChanges();
      return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]'), (tab) =>
        tab.textContent.trim()
      ).join();
    };
    fixture.detectChanges();

    datatables$.next([{ registeredTableName: 'loan_extra' }]);
    datatables$.complete();
    expect(tabs()).not.toMatch(/loan.extra/i);

    checks$.next({ pageItems: [] });
    checks$.complete();
    expect(tabs()).toMatch(/loan.extra/i);
  });

  it('hides the past due days when the setting for arrears only arrives after the page is drawn', () => {
    routeData$.next({ loanDetailsData: { ...loanDetailsData, delinquent: { pastDueDays: 90 } } });
    configureLoanView();
    TestBed.inject(FaIconLibrary).addIcons(faBars, faCheck, faCopy, faEdit, faPlus, faTimes);
    const fixture = TestBed.createComponent(LoansViewComponent);
    fixture.detectChanges();
    fixture.detectChanges(); // The tab bar marks the page once more after the first draw.
    expect(fixture.nativeElement.textContent).toContain('labels.inputs.Past Due Days');

    arrearsConfiguration$.next({ value: 1 });
    arrearsConfiguration$.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('labels.inputs.Past Due Days');
  });

  describe('approved amount actions', () => {
    const optionNames = (component: LoansViewComponent): string[] =>
      (component.buttonConfig?.options ?? []).map((option: { name: string }) => option.name);

    it('offers both amount changes under More on an active loan', () => {
      seedActiveLoan();

      expect(optionNames(createComponent())).toEqual(
        expect.arrayContaining([
          'Modify Approved Amount',
          'Modify Available Disbursement Amount'
        ])
      );
    });

    it('offers both amount changes under More on an approved loan', () => {
      routeData$.next({
        loanDetailsData: { ...loanDetailsData, status: { waitingForDisbursal: true, value: 'Approved' } }
      });

      expect(optionNames(createComponent())).toEqual(
        expect.arrayContaining([
          'Modify Approved Amount',
          'Modify Available Disbursement Amount'
        ])
      );
    });

    it('withholds them before approval and on Working Capital loans', () => {
      routeData$.next({
        loanDetailsData: {
          ...loanDetailsData,
          status: { pendingApproval: true, value: 'Submitted and pending approval' }
        }
      });
      expect(optionNames(createComponent())).not.toContain('Modify Approved Amount');

      seedActiveLoan();
      expect(optionNames(createComponent({ isLoanProduct: false, isWorkingCapital: true }))).not.toContain(
        'Modify Approved Amount'
      );
    });
  });

  describe('action menu on an active loan', () => {
    it('offers Prepay Loan whether or not the product recalculates interest', () => {
      seedActiveLoan({ isInterestRecalculationEnabled: false });
      expect(buttonNames(createComponent())).toContain('Prepay Loan');

      seedActiveLoan({ isInterestRecalculationEnabled: true });
      expect(buttonNames(createComponent())).toContain('Prepay Loan');
    });

    it('offers Add Interest Pause only when the loan recalculates interest', () => {
      seedActiveLoan({ isInterestRecalculationEnabled: true });
      expect(buttonNames(createComponent())).toContain('Add Interest Pause');

      seedActiveLoan({ isInterestRecalculationEnabled: false });
      expect(buttonNames(createComponent())).not.toContain('Add Interest Pause');
    });

    it('withholds Add Interest Pause when the loan details omit the interest recalculation flag', () => {
      seedActiveLoan();

      expect(buttonNames(createComponent())).not.toContain('Add Interest Pause');
    });

    it('offers Refund Advance Payment only when something was paid in advance', () => {
      seedActiveLoan({ clientId: 2, paidInAdvance: { paidInAdvance: 500 } });
      const button = createComponent().buttonConfig.singleButtons.find(({ name }) => name === 'Refund Advance Payment');
      expect(button?.taskPermissionName).toEqual([
        'REFUNDBYCASH_LOAN',
        'REFUNDBYTRANSFER_ACCOUNTTRANSFER'
      ]);

      seedActiveLoan({ clientId: 2, paidInAdvance: { paidInAdvance: 0 } });
      expect(buttonNames(createComponent())).not.toContain('Refund Advance Payment');

      seedActiveLoan({ clientId: 2 });
      expect(buttonNames(createComponent())).not.toContain('Refund Advance Payment');
    });

    it('asks for the cash permission to refund a group loan, which cannot be transferred', () => {
      seedActiveLoan({ paidInAdvance: { paidInAdvance: 500 } });
      const button = createComponent().buttonConfig.singleButtons.find(({ name }) => name === 'Refund Advance Payment');

      expect(button?.taskPermissionName).toBe('REFUNDBYCASH_LOAN');
    });

    it('leaves the Working Capital action menu to its own configuration', () => {
      seedActiveLoan({ isInterestRecalculationEnabled: false });

      const names = buttonNames(createComponent({ isLoanProduct: false, isWorkingCapital: true }));

      // Working Capital declares Prepay Loan itself, so it appears exactly once
      // and never picks up the loan-product entry or Add Interest Pause.
      expect(names.filter((name) => name === 'Prepay Loan')).toHaveLength(1);
      expect(names).not.toContain('Add Interest Pause');
    });
  });

  describe('actions that Fineract only has for term loans', () => {
    const workingCapitalLoan = { isLoanProduct: false, isWorkingCapital: true };

    function menuNames(component: LoansViewComponent): string[] {
      const options = component.buttonConfig.options.map(({ name }: { name: string }) => name);
      return [
        ...options,
        ...buttonNames(component)
      ];
    }

    it.each([
      'Submitted and pending approval',
      'Approved',
      'Active'
    ])('are not offered on a Working Capital loan that is %s', (value) => {
      routeData$.next({ loanDetailsData: { ...loanDetailsData, status: { value } } });

      const names = menuNames(createComponent(workingCapitalLoan));

      expect(names).not.toContain('Assign Loan Officer');
      expect(names).not.toContain('Withdrawn by Client');
    });

    it('are still offered on a term loan', () => {
      const names = menuNames(createComponent());

      expect(names).toContain('Assign Loan Officer');
      expect(names).toContain('Withdrawn by Client');
    });

    it.each([
      { product: 'a Working Capital loan', productType: workingCapitalLoan, path: 'working-capital-loans' },
      { product: 'a term loan', productType: { isLoanProduct: true, isWorkingCapital: false }, path: 'loans' }
    ])('deletes $product through /$path', ({ productType, path }) => {
      loansServiceStub.deleteLoanAccount = jest.fn(() => new Subject());
      const component = createComponent(productType);
      component.loanId = 1;
      (TestBed.inject(MatDialog).open as jest.Mock).mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.loanAction('Delete');

      expect(loansServiceStub.deleteLoanAccount).toHaveBeenCalledWith(path, 1);
    });
  });

  it('names the client as the borrower of a JLG loan opened from its group', () => {
    const component = createComponent();
    routeData$.next({
      loanDetailsData: {
        ...loanDetailsData,
        clientName: 'Asha Rao',
        group: { id: 2, name: 'Lotus Group', accountNo: '000000002' }
      }
    });
    // The route's loan is already shown, so ngOnInit does not reload it.
    component.loanId = 1;
    component.ngOnInit();

    expect(component.entityType).toBe('Client');
  });
});
