/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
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
import { RecurringDepositProductsComponent, SEARCH_DEBOUNCE_MS } from './recurring-deposit-products.component';
import { RecurringDepositProduct } from './recurring-deposit-product-presentation';

const months = { id: 2, value: 'Months' };
const years = { id: 3, value: 'Years' };
const weeks = { id: 1, value: 'Weeks' };

const PRODUCTS: RecurringDepositProduct[] = [
  {
    id: 1,
    name: 'Monthly Saver',
    shortName: 'MS',
    description: 'For salaried savers',
    currency: { code: 'INR', name: 'Indian Rupee' },
    depositAmount: 5000,
    minDepositAmount: 1000,
    maxDepositAmount: 1000000,
    minDepositTerm: 12,
    minDepositTermType: months,
    isMandatoryDeposit: true,
    allowWithdrawal: false,
    adjustAdvanceTowardsFuturePayments: true,
    interestCompoundingPeriodType: { id: 1, value: 'Daily' },
    interestPostingPeriodType: { id: 4, value: 'Monthly' },
    interestCalculationType: { id: 1, value: 'Daily Balance' },
    interestCalculationDaysInYearType: { id: 365, value: '365 Days' },
    preClosurePenalApplicable: false,
    withHoldTax: false,
    accountingRule: { id: 1, value: 'NONE' }
  },
  {
    id: 2,
    name: 'alpha Recurring',
    shortName: 'AR',
    currency: { code: 'KES', name: 'Kenyan Shilling' },
    depositAmount: 10000,
    minDepositAmount: 10000,
    maxDepositAmount: 10000,
    minDepositTerm: 3,
    minDepositTermType: months,
    maxDepositTerm: 5,
    maxDepositTermType: years,
    inMultiplesOfDepositTerm: 3,
    inMultiplesOfDepositTermType: months,
    isMandatoryDeposit: false,
    allowWithdrawal: true,
    adjustAdvanceTowardsFuturePayments: false,
    lockinPeriodFrequency: 1,
    lockinPeriodFrequencyType: weeks,
    preClosurePenalApplicable: true,
    preClosurePenalInterest: 2,
    preClosurePenalInterestOnType: { id: 1, value: 'Whole Term' },
    withHoldTax: true,
    taxGroup: { name: 'VAT' },
    accountingRule: { id: 2, value: 'CASH BASED' }
  },
  {
    id: 3,
    name: 'Short Recurring',
    shortName: 'SR',
    currency: { code: 'INR', name: 'Indian Rupee' },
    depositAmount: 100,
    minDepositTerm: 6,
    minDepositTermType: weeks,
    isMandatoryDeposit: true,
    allowWithdrawal: true,
    lockinPeriodFrequency: 4,
    lockinPeriodFrequencyType: weeks,
    accountingRule: { id: 1, value: 'NONE' }
  }
];

const CHART = {
  id: 7,
  name: 'Standard rates',
  fromDate: [
    2026,
    6,
    22
  ],
  chartSlabs: [
    { periodType: months, fromPeriod: 1, toPeriod: 6, annualInterestRate: 5 },
    { periodType: months, fromPeriod: 7, amountRangeFrom: 1000, amountRangeTo: 5000, annualInterestRate: 6.5 }
  ]
};

describe('RecurringDepositProductsComponent', () => {
  let fixture: ComponentFixture<RecurringDepositProductsComponent>;
  let component: RecurringDepositProductsComponent;
  let productsService: { getRecurringDepositProduct: jest.Mock; getRecurringDepositProducts: jest.Mock };
  let settings: { dateFormat: string; language: { code: string }; decimals: string; tenantIdentifier: string };
  let routeData: BehaviorSubject<{ recurringDepositProducts: RecurringDepositProduct[] }>;
  let permissions: string[];

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.recurring-deposit-products-row'));
  const names = () => rows().map((row) => row.querySelector('.recurring-deposit-products-name')!.textContent!.trim());
  const row = (name: string) => rows()[names().indexOf(name)];
  const text = (node: Element | null) => node!.textContent!.replace(/\s+/g, ' ').trim();
  const detail = () => element().querySelector<HTMLElement>('.recurring-deposit-products-detail');
  const fact = (label: string) => {
    const term = Array.from(detail()!.querySelectorAll('dt')).find((dt) => text(dt) === label);
    return term ? text(term.nextElementSibling) : null;
  };
  const featureChip = (index: number) =>
    element().querySelectorAll<HTMLElement>('.recurring-deposit-products-filters button')[index];

  function createComponent(products: RecurringDepositProduct[] = PRODUCTS): void {
    routeData = new BehaviorSubject({ recurringDepositProducts: products });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(RecurringDepositProductsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    productsService = {
      getRecurringDepositProduct: jest.fn(() => of({ id: 1, activeChart: CHART })),
      getRecurringDepositProducts: jest.fn(() => of([]))
    };
    settings = { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2', tenantIdentifier: 'default' };
    TestBed.configureTestingModule({
      imports: [
        RecurringDepositProductsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        {
          provide: ActivatedRoute,
          // A real route, so the links on the page resolve, with the data of the test.
          useFactory: (router: Router) => Object.create(router.routerState.root, { data: { get: () => routeData } }),
          deps: [Router]
        },
        { provide: ProductsService, useValue: productsService },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: SettingsService, useValue: settings },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
  });

  it('shows the total and the main terms of each product', () => {
    createComponent();
    expect(text(element().querySelector('.recurring-deposit-products-summary-count'))).toBe('labels.inputs.Total: 3');

    const monthly = text(row('Monthly Saver'));
    [
      'MS',
      '5,000.00 INR',
      '1,000.00 – 1,000,000.00',
      'labels.text.Min 12 Months',
      'labels.text.Mandatory',
      'labels.accounting.NONE'
    ].forEach((term) => expect(monthly).toContain(term));

    const alpha = text(row('alpha Recurring'));
    [
      '10,000.00 KES',
      '3 Months – 5 Years',
      'labels.text.Voluntary',
      '1 labels.buttons.Week',
      'labels.accounting.Cash'
    ].forEach((term) => expect(alpha).toContain(term));
    // The same minimum and maximum are shown once, not as a range.
    expect(alpha).not.toContain('10,000.00 – 10,000.00');
  });

  it('marks mandatory deposits apart from voluntary ones', () => {
    createComponent();
    const badge = (name: string) =>
      row(name).querySelector('.mat-column-depositType .recurring-deposit-products-badge')!;
    expect(badge('Monthly Saver').classList).toContain('recurring-deposit-products-badge-mandatory');
    expect(badge('alpha Recurring').classList).not.toContain('recurring-deposit-products-badge-mandatory');
  });

  it('searches the name, short name, description and currency', fakeAsync(() => {
    createComponent();
    component.searchControl.setValue('salaried');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['Monthly Saver']);

    component.searchControl.setValue('kenyan');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Recurring']);

    component.searchControl.setValue('sr inr');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['Short Recurring']);
  }));

  it('filters by deposit type and withdrawals, with counts', () => {
    createComponent();
    const counts = () =>
      Array.from(element().querySelectorAll('.recurring-deposit-products-chip-count')).map((count) => text(count));
    expect(counts()).toEqual([
      '3',
      '2',
      '1',
      '2'
    ]);

    featureChip(1).click();
    fixture.detectChanges();
    expect(names().sort()).toEqual([
      'Monthly Saver',
      'Short Recurring'
    ]);

    featureChip(2).click();
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Recurring']);

    featureChip(3).click();
    fixture.detectChanges();
    expect(names().sort()).toEqual([
      'Short Recurring',
      'alpha Recurring'
    ]);
  });

  it('selects All again when the selected chip is clicked', () => {
    createComponent();
    featureChip(1).click();
    fixture.detectChanges();
    featureChip(1).click();
    fixture.detectChanges();
    expect(component.featureControl.value).toBe('ALL');
    expect(rows()).toHaveLength(3);
  });

  it('filters by currency and accounting rule, and the counts follow', () => {
    createComponent();
    expect(component.currencies()).toEqual([
      'INR',
      'KES'
    ]);
    component.currencyControl.setValue('INR');
    fixture.detectChanges();
    expect(names().sort()).toEqual([
      'Monthly Saver',
      'Short Recurring'
    ]);
    expect(component.featureCounts().get('WITHDRAWALS')).toBe(1);
    expect(component.featureCounts().get('VOLUNTARY')).toBe(0);

    component.currencyControl.setValue('');
    component.accountingControl.setValue('labels.accounting.Cash');
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Recurring']);
  });

  it('keeps the accounting rule filter when the language changes', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { labels: { accounting: { NONE: 'None', Cash: 'Cash' } } });
    translate.setTranslation('fr', { labels: { accounting: { NONE: 'Aucun', Cash: 'Espèces' } } });
    translate.use('en');
    createComponent();
    const cash = component.accountingRules().find((rule) => rule.label === 'Cash')!;
    component.accountingControl.setValue(cash.key);
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Recurring']);

    translate.use('fr');
    fixture.detectChanges();
    expect(component.accountingRules()).toContainEqual({ key: cash.key, label: 'Espèces' });
    expect(names()).toEqual(['alpha Recurring']);
  });

  it('hides the currency and accounting filters when every product shares them', () => {
    createComponent([PRODUCTS[0]]);
    expect(element().querySelectorAll('.recurring-deposit-products-select')).toHaveLength(0);
  });

  it('offers to clear the filters when nothing matches', fakeAsync(() => {
    createComponent();
    component.searchControl.setValue('nothing like this');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    const message = element().querySelector('.recurring-deposit-products-message')!;
    expect(text(message)).toContain('labels.inputs.No records match the selected filter');
    message.querySelector('button')!.click();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
  }));

  it('says so when there are no products', () => {
    createComponent([]);
    const message = element().querySelector('.recurring-deposit-products-message')!;
    expect(text(message)).toContain('labels.text.No data found');
    expect(message.querySelector('button')).toBeNull();
  });

  it('sorts terms of different units by their length', () => {
    createComponent();
    component.sort.sort({ id: 'depositPeriod', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'Short Recurring',
      'alpha Recurring',
      'Monthly Saver'
    ]);
  });

  describe('details panel', () => {
    it('shows the terms, recurring settings and interest rate chart of the clicked product', () => {
      createComponent();
      row('alpha Recurring').click();
      fixture.detectChanges();

      expect(productsService.getRecurringDepositProduct).toHaveBeenCalledWith('2');
      expect(text(detail()!.querySelector('.recurring-deposit-products-detail-title'))).toBe('alpha Recurring');
      expect(fact('labels.inputs.Deposit Term In multiple of')).toBe('3 Months');
      expect(fact('labels.inputs.Recurring Deposit Type')).toBe('labels.text.Voluntary');
      expect(fact('labels.inputs.Allow Withdrawals')).toBe('labels.buttons.Yes');
      expect(fact('labels.inputs.Adjust advance payments toward future installments')).toBe('labels.buttons.No');
      expect(fact('labels.inputs.Penal Interest')).toBe('2% Whole Term');
      expect(fact('labels.inputs.Withhold Tax Group')).toBe('VAT');
      expect(fact('labels.inputs.Currency')).toBe('Kenyan Shilling (KES)');

      const slabs = Array.from(detail()!.querySelectorAll('.recurring-deposit-products-slab')).map((slab) =>
        Array.from(slab.querySelectorAll('span')).map((part) => text(part))
      );
      expect(slabs).toEqual([
        [
          '1 labels.buttons.Month – 6 Months',
          '5%'
        ],
        [
          'labels.text.Min 7 Months',
          '1,000.00 – 5,000.00',
          '6.5%'
        ]
      ]);
      expect(fact('labels.inputs.Name')).toBe('Standard rates');
      expect(fact('labels.inputs.From Date')).toBe('22 June 2026');
    });

    it('leaves out what a product does not have', () => {
      createComponent();
      row('Short Recurring').click();
      fixture.detectChanges();
      expect(fact('labels.inputs.Maximum Deposit Term')).toBeNull();
      expect(fact('labels.inputs.Penal Interest')).toBeNull();
      expect(fact('labels.inputs.Interest Posting Period')).toBeNull();
      expect(fact('labels.inputs.Adjust advance payments toward future installments')).toBeNull();
    });

    it('makes room for the panel by hiding the accounting rule column', () => {
      createComponent();
      expect(component.displayedColumns()).toContain('accountingRule');
      component.toggleDetails(1);
      expect(component.displayedColumns()).not.toContain('accountingRule');
    });

    it('closes when the same product is clicked again, and shows the current chart when it is opened again', () => {
      createComponent();
      row('alpha Recurring').click();
      fixture.detectChanges();
      row('alpha Recurring').click();
      fixture.detectChanges();
      expect(detail()).toBeNull();

      productsService.getRecurringDepositProduct.mockReturnValue(
        of({ id: 2, activeChart: { ...CHART, name: 'New rates' } })
      );
      row('alpha Recurring').click();
      fixture.detectChanges();
      expect(fact('labels.inputs.Name')).toBe('New rates');
    });

    it('shows the start of the chart in the new language when it changes', () => {
      createComponent();
      row('alpha Recurring').click();
      fixture.detectChanges();
      expect(fact('labels.inputs.From Date')).toBe('22 June 2026');

      settings.language = { code: 'fr' };
      TestBed.inject(TranslateService).use('fr');
      fixture.detectChanges();
      expect(fact('labels.inputs.From Date')).toBe('22 juin 2026');
    });

    it('shows the rates of terms that start at zero', () => {
      const chartSlabs = [{ periodType: months, fromPeriod: 0, toPeriod: 6, annualInterestRate: 5 }];
      productsService.getRecurringDepositProduct.mockReturnValue(of({ id: 2, activeChart: { ...CHART, chartSlabs } }));
      createComponent();
      row('alpha Recurring').click();
      fixture.detectChanges();
      expect(text(detail()!.querySelector('.recurring-deposit-products-slab-period'))).toBe('0 Months – 6 Months');
    });

    it('reads the products again, not the chart, when the tenant was switched in another tab', () => {
      createComponent();
      settings.tenantIdentifier = 'other';
      productsService.getRecurringDepositProducts.mockReturnValueOnce(throwError(() => new Error('failed')));
      row('alpha Recurring').click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
      expect(rows()).toHaveLength(3);

      productsService.getRecurringDepositProducts.mockReturnValueOnce(of([{ ...PRODUCTS[1], name: 'Other tenant' }]));
      row('alpha Recurring').click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
      expect(names()).toEqual(['Other tenant']);
      expect(productsService.getRecurringDepositProduct).not.toHaveBeenCalled();

      row('Other tenant').click();
      fixture.detectChanges();
      expect(productsService.getRecurringDepositProduct).toHaveBeenCalledWith('2');
    });

    it('says so when a product has no interest rate chart', () => {
      productsService.getRecurringDepositProduct.mockReturnValue(of({ id: 3 }));
      createComponent();
      row('Short Recurring').click();
      fixture.detectChanges();
      expect(text(detail()!.querySelector('.recurring-deposit-products-chart-message'))).toBe(
        'labels.text.No data found'
      );
    });

    it('offers to try again when the chart fails to load', () => {
      productsService.getRecurringDepositProduct.mockReturnValueOnce(throwError(() => new Error('failed')));
      createComponent();
      row('alpha Recurring').click();
      fixture.detectChanges();
      const alert = detail()!.querySelector('[role=alert]')!;
      expect(text(alert)).toContain('labels.text.Failed to load');
      alert.querySelector('button')!.click();
      fixture.detectChanges();
      expect(detail()!.querySelectorAll('.recurring-deposit-products-slab')).toHaveLength(2);
    });

    it('drops a late chart of the product shown before', () => {
      const late = new Subject<RecurringDepositProduct>();
      productsService.getRecurringDepositProduct.mockReturnValueOnce(late);
      createComponent();
      component.toggleDetails(1);
      component.toggleDetails(2);
      expect(late.observed).toBe(false);
      fixture.detectChanges();
      expect(component.chart()).toEqual(CHART);
    });

    it('opens the existing View and Edit pages', () => {
      createComponent();
      const navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      row('alpha Recurring').click();
      fixture.detectChanges();
      const [
        view,
        edit
      ] = Array.from(detail()!.querySelectorAll<HTMLElement>('.recurring-deposit-products-detail-actions button'));
      view.click();
      edit.click();
      expect(navigateByUrl.mock.calls.map(([url]) => url.toString())).toEqual([
        '/2',
        '/2/edit'
      ]);
    });
  });

  it('hides Create and Edit without the permissions', () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_RECURRINGDEPOSITPRODUCT'];
    createComponent();
    expect(text(element())).not.toContain('labels.buttons.Create Recurring Deposit Product');
    expect(element().querySelector('.recurring-deposit-products-actions-cell button')).toBeNull();
  });

  it('ignores dismissal of the next step wizard dialog', fakeAsync(() => {
    createComponent();
    const dialog = fixture.debugElement.injector.get(MatDialog);
    const wizard = TestBed.inject(ConfigurationWizardService);
    const navigateSpy = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    jest.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(undefined) } as any);
    wizard.showRecurringDepositProductsPage = true;

    component.openNextStepDialog();
    tick();

    expect(wizard.showRecurringDepositProductsPage).toBe(true);
    expect(navigateSpy).not.toHaveBeenCalled();
  }));
});
