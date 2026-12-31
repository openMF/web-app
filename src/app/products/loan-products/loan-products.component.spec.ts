/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { environment } from 'environments/environment';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { ProductsService } from '../products.service';
import { LoanProductsComponent, SEARCH_DEBOUNCE_MS } from './loan-products.component';

const LOANS = [
  {
    id: 1,
    name: 'Zebra Loan',
    shortName: 'ZL',
    description: 'For zebras',
    status: 'loanProduct.active',
    currency: { code: 'USD' },
    principal: 10000,
    minPrincipal: 1000,
    maxPrincipal: 50000,
    numberOfRepayments: 12,
    repaymentEvery: 1,
    repaymentFrequencyType: { value: 'Months' },
    interestRatePerPeriod: 12,
    annualInterestRate: 12,
    interestRateFrequencyType: { value: 'Per year' },
    interestType: { value: 'Flat' },
    loanScheduleType: { value: 'Cumulative' },
    accountingRule: { id: 2, value: 'CASH BASED' },
    closeDate: [
      2035,
      10,
      5
    ]
  },
  {
    id: 2,
    name: 'alpha Loan',
    shortName: 'AL',
    status: 'loanProduct.inActive',
    currency: { code: 'KES' },
    principal: 500,
    minPrincipal: 100,
    numberOfRepayments: 4,
    repaymentEvery: 2,
    repaymentFrequencyType: { value: 'Weeks' },
    interestRatePerPeriod: 2,
    annualInterestRate: 24,
    interestRateFrequencyType: { value: 'Per month' },
    loanScheduleType: { value: 'Progressive' },
    closeDate: [
      2025,
      2,
      15
    ]
  },
  {
    id: 3,
    name: 'Business Loan',
    shortName: 'BL',
    status: 'loanProduct.active',
    currency: { code: 'USD' },
    principal: 2000,
    numberOfRepayments: 6,
    repaymentEvery: 1,
    repaymentFrequencyType: { value: 'Semi Monthly' },
    isLinkedToFloatingInterestRates: true,
    loanScheduleType: { value: 'Progressive' }
  }
];

const WORKING_CAPITAL = [
  {
    id: 1,
    name: 'Market Trader',
    shortName: 'MT',
    status: 'loanProduct.active',
    currency: { code: 'KES' },
    principal: 2000,
    periodPaymentRate: 2,
    minPeriodPaymentRate: 1,
    maxPeriodPaymentRate: 3,
    repaymentEvery: 2,
    repaymentFrequencyType: { value: 'Weeks' },
    accountingRule: { id: 'NONE' }
  }
];

describe('LoanProductsComponent', () => {
  let fixture: ComponentFixture<LoanProductsComponent>;
  let component: LoanProductsComponent;
  let productsService: { getLoanProducts: jest.Mock };
  let queryParamMap: BehaviorSubject<ParamMap>;
  let navigate: jest.SpyInstance;
  let permissions: string[];

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.loan-products-row'));
  const names = () => rows().map((row) => row.querySelector('.loan-products-name')!.textContent!.trim());
  const row = (name: string) => rows()[names().indexOf(name)];
  const text = (node: Element | null) => node!.textContent!.replace(/\s+/g, ' ').trim();
  const detail = () => element().querySelector<HTMLElement>('.loan-products-detail');
  const fact = (label: string) => {
    const term = Array.from(detail()!.querySelectorAll('dt')).find((dt) => text(dt) === label);
    return term ? text(term.nextElementSibling) : null;
  };

  function createComponent(productType?: string): void {
    queryParamMap = new BehaviorSubject(convertToParamMap(productType ? { productType } : {}));
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoanProductsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    productsService = {
      getLoanProducts: jest.fn((path: string) => of(path === 'loanproducts' ? LOANS : WORKING_CAPITAL))
    };
    TestBed.configureTestingModule({
      imports: [
        LoanProductsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        {
          provide: ActivatedRoute,
          // A real route, so the links on the page resolve, with the query params of the test.
          useFactory: (router: Router) =>
            Object.create(router.routerState.root, { queryParamMap: { value: queryParamMap } }),
          deps: [Router]
        },
        { provide: ProductsService, useValue: productsService },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
  });

  /**
   * The list keeps its Loan / Working Capital selector in step with `?productType`, so the view page,
   * Back and shared links land on the same list.
   */
  describe('product type', () => {
    it('starts on Working Capital when the URL asks for it, and loads working capital products', () => {
      createComponent('working-capital');
      expect(component.loanProductSelector.value).toBe('working-capital');
      expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('working-capital-loan-products');
      expect(names()).toEqual(['Market Trader']);
    });

    it('starts on Loan when the URL has no product type', () => {
      createComponent();
      expect(component.loanProductSelector.value).toBe('loan');
      expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('loanproducts');
    });

    it('writes the chosen type to the URL without adding a history entry, and reloads the list', () => {
      createComponent();
      element().querySelectorAll<HTMLElement>('.loan-products-types button')[1].click();
      fixture.detectChanges();
      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { productType: 'working-capital' }, replaceUrl: true })
      );
      expect(names()).toEqual(['Market Trader']);
    });

    it('keeps the type and its rows when its chip is clicked again', () => {
      createComponent('working-capital');
      productsService.getLoanProducts.mockClear();
      element().querySelectorAll<HTMLElement>('.loan-products-types button')[1].click();
      fixture.detectChanges();
      expect(component.loanProductSelector.value).toBe('working-capital');
      expect(productsService.getLoanProducts).not.toHaveBeenCalled();
      expect(names()).toEqual(['Market Trader']);
    });

    it('drops a late response for the previous type, so rows and their links stay on the chosen type', () => {
      const workingCapitalResponse = new Subject<unknown[]>();
      productsService.getLoanProducts.mockReturnValueOnce(workingCapitalResponse);
      createComponent('working-capital');
      component.loanProductSelector.setValue('loan');
      expect(workingCapitalResponse.observed).toBe(false);
      workingCapitalResponse.next(WORKING_CAPITAL);
      fixture.detectChanges();
      expect(rows()).toHaveLength(3);
      expect(component.rowsProductType()).toBe('loan');
    });

    it('follows a new ?productType when the router reuses the list', () => {
      createComponent('working-capital');
      queryParamMap.next(convertToParamMap({ productType: 'loan' }));
      expect(component.loanProductSelector.value).toBe('loan');
      expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('loanproducts');
    });

    it('does not load the list twice when the URL change came from the selector', () => {
      createComponent();
      component.loanProductSelector.setValue('working-capital');
      productsService.getLoanProducts.mockClear();
      queryParamMap.next(convertToParamMap({ productType: 'working-capital' }));
      expect(productsService.getLoanProducts).not.toHaveBeenCalled();
    });

    it('clears what only applies to the other type', () => {
      createComponent();
      component.currencyControl.setValue('USD');
      component.scheduleControl.setValue('Progressive');
      component.toggleDetails(1);
      component.loanProductSelector.setValue('working-capital');
      fixture.detectChanges();
      expect(names()).toEqual(['Market Trader']);
      expect(detail()).toBeNull();
      expect(component.displayedColumns()).not.toContain('interestRate');
    });
  });

  it('shows the main terms of each product', () => {
    createComponent();
    const zebra = text(row('Zebra Loan'));
    [
      'ZL',
      '10,000.00 USD',
      '1,000.00 – 50,000.00',
      '12% Per year',
      'Flat',
      'labels.commons.every labels.buttons.Month',
      '05 October 2035'
    ].forEach((term) => expect(zebra).toContain(term));

    const alpha = text(row('alpha Loan'));
    expect(alpha).toContain('labels.text.Min 100.00');
    expect(alpha).toContain('labels.commons.every 2 Weeks');

    const business = text(row('Business Loan'));
    expect(business).toContain('labels.inputs.Floating Rate');
    expect(business).toContain('6 Semi Monthly');
  });

  it.each([
    [
      'name',
      'alpha Loan,Business Loan,Zebra Loan'
    ],
    [
      'principal',
      'alpha Loan,Business Loan,Zebra Loan'
    ],
    [
      'interestRate',
      'Business Loan,Zebra Loan,alpha Loan'
    ],
    [
      'repayments',
      'alpha Loan,Business Loan,Zebra Loan'
    ],
    [
      'closeDate',
      'Business Loan,alpha Loan,Zebra Loan'
    ],
    [
      'status',
      'alpha Loan,Zebra Loan,Business Loan'
    ]
  ])('sorts by %s', (column, expected) => {
    createComponent();
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', {
      labels: { inputs: { Active: 'Active' }, catalogs: { Inactive: 'Inactive' } }
    });
    translateService.use('en');
    fixture.detectChanges();
    component.sort.sort({ id: column, start: column === 'status' ? 'desc' : 'asc', disableClear: false });
    fixture.detectChanges();
    const sorted = names().join(',');
    expect(sorted).toBe(expected);
  });

  it('searches by name, short name, currency, expiry date and status', fakeAsync(() => {
    createComponent();
    (
      [
        [
          'alpha',
          'alpha Loan'
        ],
        [
          'zl',
          'Zebra Loan'
        ],
        [
          'kes',
          'alpha Loan'
        ],
        [
          '15 february 2025',
          'alpha Loan'
        ],
        [
          'inactive',
          'alpha Loan'
        ]
      ] as const
    ).forEach(
      ([
        search,
        name
      ]) => {
        component.searchControl.setValue(search);
        tick(SEARCH_DEBOUNCE_MS);
        fixture.detectChanges();
        expect(names()).toEqual([name]);
      }
    );
  }));

  it('combines the filters, counts the statuses and offers to clear filters that match nothing', fakeAsync(() => {
    createComponent();
    expect(component.currencies()).toEqual([
      'KES',
      'USD'
    ]);
    component.scheduleControl.setValue('Progressive');
    fixture.detectChanges();
    expect(names()).toEqual([
      'alpha Loan',
      'Business Loan'
    ]);
    expect(component.statusCounts().get('ACTIVE')).toBe(1);
    expect(component.statusCounts().get('INACTIVE')).toBe(1);

    component.currencyControl.setValue('USD');
    component.statusControl.setValue('INACTIVE');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);

    element().querySelector<HTMLElement>('.loan-products-message button')!.click();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
  }));

  it('filters by the Albanian lek, whose code is ALL', () => {
    productsService.getLoanProducts.mockReturnValueOnce(
      of([
        ...LOANS,
        { ...LOANS[0], id: 4, name: 'Lek Loan', currency: { code: 'ALL' } }
      ])
    );
    createComponent();
    expect(rows()).toHaveLength(4);
    expect(component.hasFilters).toBe(false);

    component.currencyControl.setValue('ALL');
    fixture.detectChanges();
    expect(names()).toEqual(['Lek Loan']);
    expect(component.hasFilters).toBe(true);

    component.clearFilters();
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
  });

  it('selects All again when the selected status is cleared', () => {
    createComponent();
    component.statusControl.setValue('ACTIVE');
    component.statusControl.setValue(null as any);
    expect(component.statusControl.value).toBe('ALL');
  });

  it('opens the terms of a product, and closes them', () => {
    createComponent();
    row('Zebra Loan').click();
    fixture.detectChanges();
    expect(detail()!.textContent).toContain('For zebras');
    expect(fact('labels.inputs.Principal')).toBe('10,000.00 USD 1,000.00 – 50,000.00');
    expect(fact('labels.inputs.Repaid every')).toBe('labels.buttons.Month');
    expect(fact('labels.inputs.Accounting Rule')).toBe('labels.accounting.Cash');
    expect(fact('labels.inputs.Fund')).toBeNull();
    expect(fact('labels.inputs.Expiry Date')).toBe('05 October 2035');
    expect(component.displayedColumns()).not.toContain('closeDate');

    row('Zebra Loan').click();
    fixture.detectChanges();
    expect(detail()).toBeNull();
  });

  it('shows the terms that only working capital products have, and links to them', () => {
    createComponent('working-capital');
    rows()[0].click();
    fixture.detectChanges();
    expect(fact('labels.inputs.Period Payment Rate')).toBe('2% 1% – 3%');
    expect(fact('labels.inputs.Repaid every')).toBe('2 Weeks');
    expect(fact('labels.inputs.Nominal Interest Rate')).toBeNull();

    const navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    detail()!
      .querySelectorAll<HTMLElement>('.loan-products-detail-actions button')
      .forEach((button) => button.click());
    expect(navigateByUrl.mock.calls.map(([url]) => url.toString())).toEqual([
      '/1?productType=working-capital',
      '/1/edit?productType=working-capital'
    ]);
  });

  it('shows progress instead of an empty message while loading', () => {
    const response = new Subject<unknown[]>();
    productsService.getLoanProducts.mockReturnValueOnce(response);
    createComponent();
    expect(element().querySelector('mat-progress-bar')).not.toBeNull();
    expect(element().querySelector('.loan-products-message')).toBeNull();

    response.next([]);
    fixture.detectChanges();
    expect(element().querySelector('mat-progress-bar')).toBeNull();
    expect(text(element().querySelector('.loan-products-message'))).toBe('labels.text.No data found');
  });

  it('offers to load the products again when that fails', () => {
    productsService.getLoanProducts.mockReturnValueOnce(throwError(() => new Error('offline')));
    createComponent();
    element().querySelector<HTMLElement>('[role="alert"] button')!.click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
    expect(element().querySelector('[role="alert"]')).toBeNull();
  });

  it('hides the create and edit buttons without permission', () => {
    permissions = ['READ_LOANPRODUCT'];
    environment.productionModeEnableRBAC = true;
    createComponent();
    expect(rows()).toHaveLength(3);
    expect(element().querySelector('.loan-products-summary button')).toBeNull();
    expect(element().querySelector('.loan-products-actions-cell button')).toBeNull();
  });
});
