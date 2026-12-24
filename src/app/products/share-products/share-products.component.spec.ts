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
import { ShareProductsComponent, SEARCH_DEBOUNCE_MS, STACKED_LAYOUT_QUERY } from './share-products.component';
import { ShareProduct } from './share-product-presentation';

const PRODUCTS: ShareProduct[] = [
  {
    id: 1,
    name: 'Member Shares',
    shortName: 'MS',
    description: 'For founding members',
    currency: { code: 'USD', name: 'US Dollar' },
    totalShares: 500000,
    totalSharesIssued: 400000,
    unitPrice: 1000,
    shareCapital: 400000000,
    minimumShares: 5,
    nominalShares: 10,
    maximumShares: 2000,
    allowDividendCalculationForInactiveClients: true,
    lockinPeriod: 1,
    lockPeriodTypeEnum: { id: 3, value: 'Years' },
    minimumActivePeriod: 30,
    minimumActivePeriodForDividendsTypeEnum: { id: 0, value: 'Days' },
    accountingRule: { id: 2, value: 'CASH BASED' }
  },
  {
    id: 2,
    name: 'alpha Shares',
    shortName: 'AS',
    currency: { code: 'KES', name: 'Kenyan Shilling' },
    totalShares: 100,
    totalSharesIssued: 100,
    unitPrice: 20,
    shareCapital: 2000,
    nominalShares: 1,
    allowDividendCalculationForInactiveClients: false,
    // What Fineract returns for a product without a lock-in period.
    lockPeriodTypeEnum: { id: 4, value: 'Invalid' },
    accountingRule: { id: 1, value: 'NONE' }
  },
  {
    id: 3,
    name: 'Short Shares',
    shortName: 'SS',
    currency: { code: 'USD', name: 'US Dollar' },
    totalShares: 5000,
    totalSharesIssued: 5000,
    unitPrice: 5,
    shareCapital: 25000,
    minimumShares: 1,
    nominalShares: 1,
    maximumShares: 1,
    allowDividendCalculationForInactiveClients: false,
    lockinPeriod: 45,
    lockPeriodTypeEnum: { id: 0, value: 'Days' },
    accountingRule: { id: 1, value: 'NONE' }
  }
];

const EXTRAS: Pick<ShareProduct, 'marketPrice' | 'charges'> = {
  marketPrice: [
    { id: 2, fromDate: [
        2026,
        8,
        2
      ], shareValue: 1100 },
    { id: 1, fromDate: [
        2026,
        1,
        15
      ], shareValue: 1050 }
  ],
  charges: [
    {
      id: 4,
      name: 'Joining fee',
      amount: 50,
      currency: { code: 'USD' },
      chargeCalculationType: { id: 1, value: 'Flat' },
      chargeTimeType: { id: 13, value: 'Share Account Activate' }
    },
    {
      id: 5,
      name: 'Purchase fee',
      amount: 2.5,
      currency: { code: 'USD' },
      chargeCalculationType: { id: 2, value: '% Amount' },
      chargeTimeType: { id: 14, value: 'Share Purchase' }
    }
  ]
};

describe('ShareProductsComponent', () => {
  let fixture: ComponentFixture<ShareProductsComponent>;
  let component: ShareProductsComponent;
  let productsService: { getShareProduct: jest.Mock };
  let routeData: BehaviorSubject<{ shareProducts: { pageItems: ShareProduct[]; totalFilteredRecords?: number } }>;
  let permissions: string[];
  let wizard: Record<string, boolean>;

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.share-products-row'));
  const names = () => rows().map((row) => row.querySelector('.share-products-name')!.textContent!.trim());
  const row = (name: string) => rows()[names().indexOf(name)];
  const text = (node: Element | null) => node!.textContent!.replace(/\s+/g, ' ').trim();
  const detail = () => element().querySelector<HTMLElement>('.share-products-detail');
  const fact = (label: string) => {
    const term = Array.from(detail()!.querySelectorAll('dt')).find((dt) => text(dt) === label);
    return term ? text(term.nextElementSibling) : null;
  };
  const featureChip = (index: number) =>
    element().querySelectorAll<HTMLElement>('.share-products-filters button')[index];

  function createComponent(products: ShareProduct[] = PRODUCTS, totalFilteredRecords?: number): void {
    routeData = new BehaviorSubject({ shareProducts: { pageItems: products, totalFilteredRecords } });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ShareProductsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    wizard = {};
    productsService = { getShareProduct: jest.fn(() => of({ id: 1, ...EXTRAS })) };
    TestBed.configureTestingModule({
      imports: [
        ShareProductsComponent,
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
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
  });

  const search = (value: string) => {
    component.searchControl.setValue(value);
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
  };
  const entries = () =>
    Array.from(detail()!.querySelectorAll('.share-products-entry')).map((entry) =>
      Array.from(entry.querySelectorAll('span')).map((part) => text(part))
    );

  it('shows the total and the main terms of each product', () => {
    createComponent();
    expect(text(element().querySelector('.share-products-summary-count'))).toBe('labels.inputs.Total: 3');
    const member = text(row('Member Shares'));
    [
      'MS',
      '1,000.00 USD',
      '500,000',
      'labels.inputs.Shares to be Issued: 400,000',
      '400,000,000.00 USD',
      '5 – 2,000',
      'labels.inputs.Default: 10',
      '1 labels.buttons.Year',
      'labels.accounting.Cash'
    ].forEach((term) => expect(member).toContain(term));
  });

  it('says how many products are shown when Fineract counts more than were loaded', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: { text: { 'Showing share products of total': 'Showing {{shown}} of {{total}} share products' } }
    });
    translate.use('en');
    createComponent(PRODUCTS, 4);
    expect(text(element().querySelector('.share-products-summary-count'))).toBe('labels.inputs.Total: 4');
    expect(text(element().querySelector('.share-products-summary-warning'))).toBe('Showing 3 of 4 share products');
    expect(rows()).toHaveLength(3);
  });

  it('shows no warning when every product was loaded', () => {
    createComponent(PRODUCTS, 3);
    expect(element().querySelector('.share-products-summary-warning')).toBeNull();
  });

  it('leaves out what repeats the total or the limits, and an unset lock-in period', () => {
    createComponent();
    const alpha = text(row('alpha Shares'));
    expect(alpha).not.toContain('labels.inputs.Shares to be Issued');
    expect(alpha).not.toContain('Invalid');
    expect(text(row('Short Shares').querySelector('.mat-column-sharesPerClient'))).toBe('1');
  });

  it('shows no limit on shares per client that a product leaves unset', () => {
    createComponent([
      PRODUCTS[1],
      { ...PRODUCTS[0], maximumShares: undefined },
      { ...PRODUCTS[2], name: 'Capped Shares', minimumShares: undefined, nominalShares: 2, maximumShares: 50 }
    ]);
    const sharesPerClient = (name: string) => text(row(name).querySelector('.mat-column-sharesPerClient'));
    expect(sharesPerClient('alpha Shares')).toBe('labels.inputs.Default: 1');
    expect(sharesPerClient('Member Shares')).toBe('labels.text.Min 5 labels.inputs.Default: 10');
    expect(sharesPerClient('Capped Shares')).toBe('labels.text.Max 50 labels.inputs.Default: 2');
  });

  it('searches the name, short name, description and currency', fakeAsync(() => {
    createComponent();
    search('founding');
    expect(names()).toEqual(['Member Shares']);
    search('kenyan');
    expect(names()).toEqual(['alpha Shares']);
    search('ss usd');
    expect(names()).toEqual(['Short Shares']);
  }));

  it('filters by lock-in and dividends for inactive clients, with counts', () => {
    createComponent();
    const counts = Array.from(element().querySelectorAll('.share-products-chip-count')).map((count) => text(count));
    expect(counts).toEqual([
      '3',
      '2',
      '1'
    ]);
    featureChip(1).click();
    fixture.detectChanges();
    expect(names().sort()).toEqual([
      'Member Shares',
      'Short Shares'
    ]);
    featureChip(2).click();
    fixture.detectChanges();
    expect(names()).toEqual(['Member Shares']);
    // Clicking the selected chip selects All again.
    featureChip(2).click();
    fixture.detectChanges();
    expect(component.featureControl.value).toBe('ALL');
    expect(rows()).toHaveLength(3);
  });

  it('filters by currency and accounting rule, and the counts follow', () => {
    createComponent();
    expect(component.currencies()).toEqual([
      'KES',
      'USD'
    ]);
    component.currencyControl.setValue('KES');
    fixture.detectChanges();
    expect(names()).toEqual(['alpha Shares']);
    expect(component.featureCounts().get('LOCK_IN')).toBe(0);
    component.currencyControl.setValue('');
    component.accountingControl.setValue('2');
    fixture.detectChanges();
    expect(names()).toEqual(['Member Shares']);
  });

  it('keeps the accounting filter when the language changes', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { labels: { accounting: { Cash: 'Cash', NONE: 'None' } } });
    translate.setTranslation('fr', { labels: { accounting: { Cash: 'Espèces', NONE: 'Aucun' } } });
    translate.use('en');
    createComponent();
    const selected = () => text(element().querySelector('.share-products-select-wide .mat-mdc-select-value'));
    component.accountingControl.setValue('2');
    fixture.detectChanges();
    expect(selected()).toBe('Cash');
    translate.use('fr');
    fixture.detectChanges();
    expect(names()).toEqual(['Member Shares']);
    expect(selected()).toBe('Espèces');
  });

  it('hides the currency and accounting filters when every product shares them', () => {
    createComponent([PRODUCTS[0]]);
    expect(element().querySelectorAll('.share-products-select')).toHaveLength(0);
  });

  it('offers to clear the filters when nothing matches', fakeAsync(() => {
    createComponent();
    search('nothing like this');
    const message = element().querySelector('.share-products-message')!;
    expect(text(message)).toContain('labels.inputs.No records match the selected filter');
    message.querySelector('button')!.click();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
  }));

  it('says so when there are no products', () => {
    createComponent([]);
    const message = element().querySelector('.share-products-message')!;
    expect(text(message)).toContain('labels.text.No data found');
    expect(message.querySelector('button')).toBeNull();
  });

  it('sorts amounts as numbers and lock-in periods by their length', () => {
    createComponent();
    component.sort.sort({ id: 'unitPrice', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'Short Shares',
      'alpha Shares',
      'Member Shares'
    ]);
    component.sort.sort({ id: 'lockIn', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'alpha Shares',
      'Short Shares',
      'Member Shares'
    ]);
  });

  describe('details panel', () => {
    it('shows the terms, market prices in date order, and charges of the clicked product', () => {
      createComponent();
      row('Member Shares').click();
      fixture.detectChanges();
      expect(productsService.getShareProduct).toHaveBeenCalledWith('1');
      expect(text(detail()!.querySelector('.share-products-detail-title'))).toBe('Member Shares');
      expect(fact('labels.inputs.Shares to be Issued')).toBe('400,000');
      expect(fact('labels.inputs.Maximum Shares per Client')).toBe('2,000');
      expect(fact('labels.inputs.Minimum Active Period')).toBe('30 Days');
      expect(fact('labels.inputs.Allow dividends for inactive clients')).toBe('labels.buttons.Yes');
      expect(fact('labels.inputs.Currency')).toBe('US Dollar (USD)');
      expect(entries()).toEqual([
        [
          'labels.inputs.From Date',
          '15 January 2026',
          '1,050.00 USD'
        ],
        [
          'labels.inputs.From Date',
          '02 August 2026',
          '1,100.00 USD'
        ],
        [
          'Joining fee',
          'Share Account Activate',
          '50.00 USD'
        ],
        [
          'Purchase fee',
          'Share Purchase',
          '2.5%'
        ]
      ]);
    });

    it('leaves out what a product does not have', () => {
      productsService.getShareProduct.mockReturnValue(of({ id: 2, marketPrice: [], charges: [] }));
      createComponent();
      row('alpha Shares').click();
      fixture.detectChanges();
      expect(fact('labels.inputs.Lock-in Period')).toBeNull();
      expect(fact('labels.inputs.Maximum Shares per Client')).toBeNull();
      expect(entries()).toEqual([]);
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
        row('alpha Shares').click();
        fixture.detectChanges();
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView.mock.contexts[0]).toBe(detail());
      });

      it('leaves the page where it is beside the table', () => {
        stacked(false);
        createComponent();
        row('alpha Shares').click();
        fixture.detectChanges();
        expect(detail()).not.toBeNull();
        expect(scrollIntoView).not.toHaveBeenCalled();
      });
    });

    it('makes room for the panel by hiding columns that it repeats', () => {
      createComponent();
      expect(component.displayedColumns()).toEqual(
        expect.arrayContaining([
          'capitalValue',
          'accountingRule'
        ])
      );
      component.toggleDetails(1);
      expect(component.displayedColumns()).not.toContain('capitalValue');
      expect(component.displayedColumns()).not.toContain('accountingRule');
    });

    it('closes when the same product is clicked again, and loads each product once', () => {
      createComponent();
      row('alpha Shares').click();
      fixture.detectChanges();
      row('alpha Shares').click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
      row('alpha Shares').click();
      fixture.detectChanges();
      expect(productsService.getShareProduct).toHaveBeenCalledTimes(1);
      expect(entries()).toHaveLength(4);
    });

    it('offers to try again when loading fails', () => {
      productsService.getShareProduct.mockReturnValueOnce(throwError(() => new Error('failed')));
      createComponent();
      row('Member Shares').click();
      fixture.detectChanges();
      const alert = detail()!.querySelector('[role=alert]')!;
      expect(text(alert)).toContain('labels.text.Failed to load');
      alert.querySelector('button')!.click();
      fixture.detectChanges();
      expect(entries()).toHaveLength(4);
    });

    it('drops a late response for the product shown before', () => {
      const late = new Subject<ShareProduct>();
      productsService.getShareProduct.mockReturnValueOnce(late);
      createComponent();
      component.toggleDetails(1);
      component.toggleDetails(2);
      expect(late.observed).toBe(false);
      expect(component.extras()).toEqual(EXTRAS);
    });

    it('opens the existing View and Edit pages', () => {
      createComponent();
      const navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      row('alpha Shares').click();
      fixture.detectChanges();
      detail()!
        .querySelectorAll<HTMLElement>('.share-products-detail-actions button')
        .forEach((button) => button.click());
      expect(navigateByUrl.mock.calls.map(([url]) => url.toString())).toEqual([
        '/2',
        '/2/edit'
      ]);
    });
  });

  it('keeps the configuration wizard steps', () => {
    createComponent();
    component.nextStep();
    expect(wizard['showFixedDepositProducts']).toBe(true);
    component.previousStep();
    expect(wizard['showShareProducts']).toBe(true);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/products']);
  });

  it('hides Create and Edit without the permissions', () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_SHAREPRODUCT'];
    createComponent();
    expect(text(element())).not.toContain('labels.buttons.Create Share Product');
    expect(element().querySelector('.share-products-actions-cell button')).toBeNull();
  });
});
