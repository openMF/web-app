/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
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
import {
  FixedDepositProductsComponent,
  SEARCH_DEBOUNCE_MS,
  STACKED_LAYOUT_QUERY
} from './fixed-deposit-products.component';
import { FixedDepositProduct } from './fixed-deposit-product-presentation';

const months = { id: 2, value: 'Months' };
const years = { id: 3, value: 'Years' };
const weeks = { id: 1, value: 'Weeks' };
const days = { id: 0, value: 'Days' };

const PRODUCTS: FixedDepositProduct[] = [
  {
    id: 1,
    name: 'Twelve Month Deposit',
    shortName: 'TMD',
    description: 'For savers',
    currency: { code: 'INR', name: 'Indian Rupee' },
    depositAmount: 5000,
    minDepositAmount: 1000,
    maxDepositAmount: 1000000,
    minDepositTerm: 12,
    minDepositTermType: months,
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
    name: 'alpha Deposit',
    shortName: 'AD',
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
    name: 'Short Deposit',
    shortName: 'SD',
    currency: { code: 'INR', name: 'Indian Rupee' },
    depositAmount: 100,
    minDepositTerm: 6,
    minDepositTermType: weeks,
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

describe('FixedDepositProductsComponent', () => {
  let fixture: ComponentFixture<FixedDepositProductsComponent>;
  let component: FixedDepositProductsComponent;
  let productsService: { getFixedDepositProduct: jest.Mock };
  let routeData: BehaviorSubject<{ fixedDepositProducts: FixedDepositProduct[] }>;
  let permissions: string[];

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.fixed-deposit-products-row'));
  const names = () => rows().map((row) => row.querySelector('.fixed-deposit-products-name')!.textContent!.trim());
  const row = (name: string) => rows()[names().indexOf(name)];
  const text = (node: Element | null) => node!.textContent!.replace(/\s+/g, ' ').trim();
  const detail = () => element().querySelector<HTMLElement>('.fixed-deposit-products-detail');
  const fact = (label: string) => {
    const term = Array.from(detail()!.querySelectorAll('dt')).find((dt) => text(dt) === label);
    return term ? text(term.nextElementSibling) : null;
  };
  const featureChip = (index: number) =>
    element().querySelectorAll<HTMLElement>('.fixed-deposit-products-filters button')[index];

  function createComponent(products: FixedDepositProduct[] = PRODUCTS): void {
    routeData = new BehaviorSubject({ fixedDepositProducts: products });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(FixedDepositProductsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    productsService = { getFixedDepositProduct: jest.fn(() => of({ id: 1, activeChart: CHART })) };
    TestBed.configureTestingModule({
      imports: [
        FixedDepositProductsComponent,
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
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
  });

  it('shows the total and the main terms of each product', () => {
    createComponent();
    expect(text(element().querySelector('.fixed-deposit-products-summary-count'))).toBe('labels.inputs.Total: 3');

    const twelve = text(row('Twelve Month Deposit'));
    [
      'TMD',
      '5,000.00 INR',
      '1,000.00 – 1,000,000.00',
      'labels.text.Min 12 Months',
      'labels.accounting.NONE'
    ].forEach((term) => expect(twelve).toContain(term));

    const alpha = text(row('alpha Deposit'));
    [
      '10,000.00 KES',
      '3 Months – 5 Years',
      '1 labels.buttons.Week',
      'labels.accounting.Cash'
    ].forEach((term) => expect(alpha).toContain(term));
    // The same minimum and maximum are shown once, not as a range.
    expect(alpha).not.toContain('10,000.00 – 10,000.00');
  });

  it('searches the name, short name, description and currency', fakeAsync(() => {
    createComponent();
    component.searchControl.setValue('savers');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['Twelve Month Deposit']);

    component.searchControl.setValue('kenyan');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Deposit']);

    component.searchControl.setValue('sd inr');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['Short Deposit']);
  }));

  it('filters by lock-in and penal interest, with counts', () => {
    createComponent();
    const counts = () =>
      Array.from(element().querySelectorAll('.fixed-deposit-products-chip-count')).map((count) => text(count));
    expect(counts()).toEqual([
      '3',
      '2',
      '1'
    ]);

    featureChip(1).click();
    fixture.detectChanges();
    expect(names().sort()).toEqual([
      'Short Deposit',
      'alpha Deposit'
    ]);

    featureChip(2).click();
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Deposit']);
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
      'Short Deposit',
      'Twelve Month Deposit'
    ]);
    expect(component.featureCounts().get('LOCK_IN')).toBe(1);

    component.currencyControl.setValue('');
    expect(component.accountingRules()).toEqual([
      { key: '2', label: 'labels.accounting.Cash' },
      { key: '1', label: 'labels.accounting.NONE' }
    ]);
    component.accountingControl.setValue('2');
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Deposit']);
  });

  it('keeps the accounting rule filter when the language changes', () => {
    createComponent();
    component.accountingControl.setValue('2');
    fixture.detectChanges();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { labels: { accounting: { Cash: 'Espèces' } } });
    translate.use('fr');
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Deposit']);
    expect(text(row('alpha Deposit'))).toContain('Espèces');
  });

  it('hides the currency and accounting filters when every product shares them', () => {
    createComponent([PRODUCTS[0]]);
    expect(element().querySelectorAll('.fixed-deposit-products-select')).toHaveLength(0);
  });

  it('offers to clear the filters when nothing matches', fakeAsync(() => {
    createComponent();
    component.searchControl.setValue('nothing like this');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    const message = element().querySelector('.fixed-deposit-products-message')!;
    expect(text(message)).toContain('labels.inputs.No records match the selected filter');
    message.querySelector('button')!.click();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
  }));

  it('says so when there are no products', () => {
    createComponent([]);
    const message = element().querySelector('.fixed-deposit-products-message')!;
    expect(text(message)).toContain('labels.text.No data found');
    expect(message.querySelector('button')).toBeNull();
  });

  it('sorts terms of different units by their length', () => {
    createComponent();
    component.sort.sort({ id: 'depositPeriod', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'Short Deposit',
      'alpha Deposit',
      'Twelve Month Deposit'
    ]);
  });

  describe('details panel', () => {
    it('shows the terms, interest settings and interest rate chart of the clicked product', () => {
      createComponent();
      row('alpha Deposit').click();
      fixture.detectChanges();

      expect(productsService.getFixedDepositProduct).toHaveBeenCalledWith('2');
      expect(text(detail()!.querySelector('.fixed-deposit-products-detail-title'))).toBe('alpha Deposit');
      expect(fact('labels.inputs.Deposit Term In multiple of')).toBe('3 Months');
      expect(fact('labels.inputs.Penal Interest')).toBe('2% Whole Term');
      expect(fact('labels.inputs.Withhold Tax Group')).toBe('VAT');
      expect(fact('labels.inputs.Currency')).toBe('Kenyan Shilling (KES)');

      const slabs = Array.from(detail()!.querySelectorAll('.fixed-deposit-products-slab')).map((slab) =>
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

    it('shows the chart start date in the language of the page', () => {
      createComponent();
      row('alpha Deposit').click();
      fixture.detectChanges();
      (TestBed.inject(SettingsService) as unknown as { language: { code: string } }).language = { code: 'fr' };
      TestBed.inject(TranslateService).use('fr');
      fixture.detectChanges();
      expect(fact('labels.inputs.From Date')).toBe('22 juin 2026');
    });

    it('shows a chart period that starts or ends at 0', () => {
      productsService.getFixedDepositProduct.mockReturnValue(
        of({
          id: 2,
          activeChart: {
            ...CHART,
            chartSlabs: [
              { periodType: days, fromPeriod: 0, toPeriod: 90, annualInterestRate: 4 },
              { periodType: days, fromPeriod: 0, toPeriod: 0, annualInterestRate: 3 }
            ]
          }
        })
      );
      createComponent();
      row('alpha Deposit').click();
      fixture.detectChanges();
      const periods = Array.from(detail()!.querySelectorAll('.fixed-deposit-products-slab')).map((slab) =>
        text(slab.querySelector('span'))
      );
      expect(periods).toEqual([
        '0 Days – 90 Days',
        '0 Days'
      ]);
    });

    it('leaves out what a product does not have', () => {
      createComponent();
      row('Short Deposit').click();
      fixture.detectChanges();
      expect(fact('labels.inputs.Maximum Deposit Term')).toBeNull();
      expect(fact('labels.inputs.Penal Interest')).toBeNull();
      expect(fact('labels.inputs.Interest Posting Period')).toBeNull();
    });

    it('makes room for the panel by hiding the accounting rule column', () => {
      createComponent();
      const table = element().querySelector('.fixed-deposit-products-table')!;
      expect(table.classList).not.toContain('fixed-deposit-products-table-with-detail');
      row('alpha Deposit').click();
      fixture.detectChanges();
      expect(table.classList).toContain('fixed-deposit-products-table-with-detail');
      expect(element().querySelectorAll('.mat-column-accountingRule').length).toBeGreaterThan(0);
    });

    it('keeps the focus on the row that opened the panel', () => {
      createComponent();
      const opened = row('alpha Deposit');
      opened.focus();
      opened.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      expect(detail()).not.toBeNull();
      expect(row('alpha Deposit')).toBe(opened);
      expect(document.activeElement).toBe(opened);
    });

    describe('below the table, on narrow screens', () => {
      const matchMedia = window.matchMedia;
      let scrollIntoView: jest.Mock;

      beforeEach(() => {
        scrollIntoView = jest.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
      });

      afterEach(() => {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
        window.matchMedia = matchMedia;
      });

      const stacked = (matches: boolean) =>
        (window.matchMedia = jest.fn(
          (query: string) =>
            ({
              matches: matches && query === STACKED_LAYOUT_QUERY,
              media: query,
              addListener: jest.fn(),
              removeListener: jest.fn(),
              addEventListener: jest.fn(),
              removeEventListener: jest.fn()
            }) as unknown as MediaQueryList
        ));

      it('brings the panel into view', () => {
        stacked(true);
        createComponent();
        row('alpha Deposit').click();
        fixture.detectChanges();
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView.mock.contexts[0]).toBe(detail());
      });

      it('leaves the page where it is beside the table', () => {
        stacked(false);
        createComponent();
        row('alpha Deposit').click();
        fixture.detectChanges();
        expect(detail()).not.toBeNull();
        expect(scrollIntoView).not.toHaveBeenCalled();
      });
    });

    it('closes when the same product is clicked again, and loads each chart once', () => {
      createComponent();
      row('alpha Deposit').click();
      fixture.detectChanges();
      row('alpha Deposit').click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
      row('alpha Deposit').click();
      fixture.detectChanges();
      expect(productsService.getFixedDepositProduct).toHaveBeenCalledTimes(1);
    });

    it('says so when a product has no interest rate chart', () => {
      productsService.getFixedDepositProduct.mockReturnValue(of({ id: 3 }));
      createComponent();
      row('Short Deposit').click();
      fixture.detectChanges();
      expect(text(detail()!.querySelector('.fixed-deposit-products-chart-message'))).toBe('labels.text.No data found');
    });

    it('offers to try again when the chart fails to load', () => {
      productsService.getFixedDepositProduct.mockReturnValueOnce(throwError(() => new Error('failed')));
      createComponent();
      row('alpha Deposit').click();
      fixture.detectChanges();
      const alert = detail()!.querySelector('[role=alert]')!;
      expect(text(alert)).toContain('labels.text.Failed to load');
      alert.querySelector('button')!.click();
      fixture.detectChanges();
      expect(detail()!.querySelectorAll('.fixed-deposit-products-slab')).toHaveLength(2);
    });

    it('drops a late chart of the product shown before', () => {
      const late = new Subject<FixedDepositProduct>();
      productsService.getFixedDepositProduct.mockReturnValueOnce(late);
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
      row('alpha Deposit').click();
      fixture.detectChanges();
      const [
        view,
        edit
      ] = Array.from(detail()!.querySelectorAll<HTMLElement>('.fixed-deposit-products-detail-actions button'));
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
    permissions = ['READ_FIXEDDEPOSITPRODUCT'];
    createComponent();
    expect(text(element())).not.toContain('labels.buttons.Create Fixed Deposit Product');
    expect(element().querySelector('.fixed-deposit-products-actions-cell button')).toBeNull();
  });
});
