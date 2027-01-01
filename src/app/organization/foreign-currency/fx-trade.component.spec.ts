/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { FxCustomer, FxDenomination, FxOperation, FxTellerContext } from './foreign-currency.models';
import { ForeignCurrencyService } from './foreign-currency.service';
import { FxTellerComponent } from './fx-teller.component';
import { FxQuote, FxTrade, FxTradePreview, FxTradeRequest } from './fx-trade.models';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));
const cashier = {
  cashierId: 3,
  staffId: 4,
  cashierName: 'Synthetic Cashier',
  closed: false,
  tellerId: 2,
  tellerName: 'Window 3',
  officeId: 1,
  officeName: 'Synthetic Matriz'
};
const teller = (): FxTellerContext => ({
  operatorId: 5,
  businessDate: '2026-12-21',
  cashier,
  currencies: [
    { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
    { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 }
  ],
  nationalCurrency: 'MXN',
  rateDrafts: [],
  permissions: [
    'READ_BASE_TELLER_FX',
    'CREATE_BASE_TELLER_FX_SALE',
    'CREATE_BASE_TELLER_FX_PURCHASE'
  ],
  capabilities: {
    publicationEnabled: true,
    executionEnabled: true,
    checksSupported: false,
    vouchersSupported: false,
    blockers: []
  },
  rateActivation: {
    status: 'CURRENT',
    activatedRevision: 4,
    publishedRevision: 4,
    activePurchaseRate: '17.8000',
    activeSaleRate: '18.6000',
    restartRequired: false
  }
});
const customer: FxCustomer = {
  id: 11,
  number: '000000011',
  displayName: 'Synthetic Sofia',
  officeId: 1,
  active: true
};
const usd = [
  100,
  50,
  20,
  10,
  5
];
const mxn = [
  500,
  200,
  100,
  20
];
const mxnCoins = [
  10,
  2,
  1
];
const denomination =
  (currencyCode: string, type: string) =>
  (value: number): FxDenomination => ({
    id: `${currencyCode}-${value}`,
    currencyCode,
    type,
    value: value.toFixed(2),
    availableQuantity: 50
  });
const catalog: Record<string, FxDenomination[]> = {
  USD: usd.map(denomination('USD', 'BANKNOTE')),
  MXN: [
    ...mxn.map(denomination('MXN', 'BANKNOTE')),
    ...mxnCoins.map(denomination('MXN', 'COIN'))
  ]
};
const SALE = {
  amount: '350.00',
  rate: '18.6000',
  total: '6510.00',
  USD: { 100: 3, 20: 2, 10: 1 },
  MXN: { 500: 12, 200: 2, 100: 1, 10: 1 }
};
const PURCHASE = {
  amount: '485.00',
  rate: '17.8000',
  total: '8633.00',
  USD: { 100: 4, 50: 1, 20: 1, 10: 1, 5: 1 },
  MXN: { 500: 17, 100: 1, 20: 1, 10: 1, 2: 1, 1: 1 }
};
const scenario = (operation: FxOperation) => (operation === 'SALE' ? SALE : PURCHASE);
const rate = (operation: FxOperation) => ({
  rateId: 7,
  activationId: 8,
  version: 4,
  appliedRate: scenario(operation).rate,
  publishedAt: '2026-12-21T15:00:00Z',
  activatedAt: '2026-12-21T15:02:00Z'
});
const rounding = { exactAmount: '0', decimalPlaces: 2, mode: 'HALF_UP' };
const quote = (operation: FxOperation, usdAmount: string): FxQuote => ({
  operation,
  businessDate: '2026-12-21',
  cashier,
  rate: rate(operation),
  baseCurrency: 'USD',
  usdAmount,
  usdDirection: operation === 'SALE' ? 'OUTFLOW' : 'INFLOW',
  quoteCurrency: 'MXN',
  quoteAmount: scenario(operation).total,
  quoteDirection: operation === 'SALE' ? 'INFLOW' : 'OUTFLOW',
  rounding,
  maximumUsdAmount: '5000.00'
});
function preview(operation: FxOperation, request: FxTradeRequest): FxTradePreview {
  const { amount, total } = scenario(operation);
  const sale = operation === 'SALE';
  const leg = (currencyCode: 'USD' | 'MXN', inflow: boolean, denominationTotal: string) => ({
    currencyCode,
    direction: inflow ? ('INFLOW' as const) : ('OUTFLOW' as const),
    denominationTotal,
    denominations: Object.entries(scenario(operation)[currencyCode]).map(
      ([
        value,
        quantity
      ]) => ({
        id: `${currencyCode}-${value}`,
        currencyCode,
        type: 'BANKNOTE',
        value: `${value}.00`,
        quantity,
        amount: `${Number(value) * quantity}.00`
      })
    )
  });
  const movement = (currencyCode: string, inflow: string, outflow: string) => ({
    currencyCode,
    cashInflow: inflow,
    checkInflow: '0.00',
    voucherInflow: '0.00',
    totalInflow: inflow,
    cashOutflow: outflow,
    checkOutflow: '0.00',
    voucherOutflow: '0.00',
    totalOutflow: outflow
  });
  return {
    operation,
    status: 'READY',
    executable: true,
    previewToken: 'a'.repeat(64),
    expiresAt: '2026-12-21T16:00:00Z',
    customer,
    ...(sale ? {} : { identification: { identifierId: 21, type: 'Voter ID', maskedReference: '********5678' } }),
    reference: request.reference,
    cashier,
    operatorId: 5,
    businessDate: '2026-12-21',
    rate: rate(operation),
    baseCurrency: 'USD',
    usdAmount: amount,
    quoteCurrency: 'MXN',
    quoteAmount: total,
    rounding,
    usdCash: leg('USD', !sale, amount),
    quoteCash: leg('MXN', sale, total),
    generalTransaction: [
      movement('MXN', sale ? total : '0.00', sale ? '0.00' : total),
      movement('USD', sale ? '0.00' : amount, sale ? amount : '0.00')
    ]
  };
}
const completed = (operation: FxOperation, request: FxTradeRequest): FxTrade => ({
  ...preview(operation, request),
  id: 9,
  folio: operation === 'SALE' ? 'V-000001' : 'C-000001',
  status: 'COMPLETED',
  institution: 'Synthetic Institution',
  operatorName: 'synthetic.teller',
  executedAt: '2026-12-21T16:42:00Z',
  postings: [],
  policyVersion: 1
});
const rule = (suffix: string, prefix = 'error.msg.base.teller.fx.') =>
  new HttpErrorResponse({
    status: 403,
    error: JSON.stringify({ errors: [{ userMessageGlobalisationCode: prefix + suffix }] })
  });
const lost = () => throwError(() => new HttpErrorResponse({ status: 0 }));

describe('Foreign currency purchase and sale', () => {
  let fixture: ComponentFixture<FxTellerComponent>;
  let api: { [K in keyof ForeignCurrencyService]?: jest.Mock };
  let permissions: string[];
  let print: jest.Mock;

  const page = (): HTMLElement => fixture.nativeElement;
  const text = (element: Element | null = page()) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const settle = async (ms = 0) => {
    fixture.detectChanges();
    await jest.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };
  const button = (name: string, root: ParentNode = document) => {
    const found = Array.from(root.querySelectorAll('button')).find(
      (candidate) => text(candidate).includes(name) || candidate.getAttribute('aria-label') === name
    );
    if (!found) throw new Error(`No button "${name}"`);
    return found;
  };
  const click = async (name: string, root?: ParentNode) => {
    button(name, root).click();
    await settle(50);
  };
  const type = (element: HTMLInputElement, value: string) => {
    element.value = value;
    element.dispatchEvent(new Event('input'));
  };
  const field = (selector: string) => page().querySelector<HTMLInputElement>(selector)!;
  const quantity = (label: string) =>
    Array.from(page().querySelectorAll<HTMLInputElement>('input[type=number]')).find(
      (input) => input.getAttribute('aria-label') === `Quantity of ${label}`
    )!;
  const dialog = () => document.querySelector('mifosx-fx-general-transaction-dialog')!;
  const panel = (currency: string) =>
    Array.from(page().querySelectorAll('mifosx-fx-cash-panel')).find((candidate) =>
      text(candidate.querySelector('h3')).endsWith(currency)
    )!;

  async function open() {
    fixture = TestBed.createComponent(FxTellerComponent);
    await settle();
  }
  async function start(operation: FxOperation) {
    await open();
    await click(operation === 'SALE' ? 'Foreign Currency Sale' : 'Foreign Currency Purchase');
  }
  async function identify(operation: FxOperation) {
    type(field('input[type=search]'), 'sofia');
    await settle(400);
    await click('Synthetic Sofia');
    type(field('input.amount'), scenario(operation).amount);
    await settle(400);
    if (operation === 'PURCHASE') {
      page().querySelector<HTMLElement>('mat-select')!.click();
      await settle(50);
      document.querySelector<HTMLElement>('mat-option')!.click();
      type(field('input[formcontrolname=reference]'), 'Synthetic remittance');
      await settle(50);
    }
  }
  async function capture(operation: FxOperation) {
    for (const currency of [
      'USD',
      'MXN'
    ] as const) for (const [
        value,
        pieces
      ] of Object.entries(scenario(operation)[currency])) type(quantity(`${value} ${currency}`), String(pieces));
    await settle();
  }
  async function review(operation: FxOperation) {
    await start(operation);
    await identify(operation);
    await click('Continue to breakdown');
    await capture(operation);
    await click('Review transaction');
  }

  beforeEach(() => {
    jest.useFakeTimers();
    const stored = new Map<string, string>();
    (sessionStorage.getItem as jest.Mock).mockImplementation((key: string) => stored.get(key) ?? null);
    (sessionStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) => stored.set(key, value));
    (sessionStorage.removeItem as jest.Mock).mockImplementation((key: string) => stored.delete(key));
    print = jest.fn();
    window.print = print;
    permissions = [
      'READ_BASE_TELLER_FX',
      'CREATE_BASE_TELLER_FX_SALE',
      'CREATE_BASE_TELLER_FX_PURCHASE',
      'REPRINT_BASE_TELLER_FX',
      'READ_CLIENT',
      'READ_CLIENTIDENTIFIER'
    ];
    api = {
      getTellerContext: jest.fn(() => of(teller())),
      searchCustomers: jest.fn(() => of({ pageItems: [customer], totalFilteredRecords: 1 })),
      getCustomerIdentifiers: jest.fn(() =>
        of([
          {
            id: 21,
            documentType: { id: 1, name: 'Voter ID' },
            documentKey: '000012345678',
            status: 'clientIdentifierStatusType.active'
          }
        ])
      ),
      getDenominations: jest.fn((code: string) => of(catalog[code])),
      quote: jest.fn((operation: FxOperation, amount: string) => of(quote(operation, amount))),
      preview: jest.fn((operation: FxOperation, request: FxTradeRequest) => of(preview(operation, request))),
      execute: jest.fn((operation: FxOperation, request: FxTradeRequest) => of(completed(operation, request))),
      findTrade: jest.fn(),
      getReceipt: jest.fn(() => of(completed('SALE', {} as FxTradeRequest)))
    };
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        FxTellerComponent
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 5, permissions }) } },
        {
          provide: SettingsService,
          useValue: { baseServerUrl: 'https://synthetic.test', tenantIdentifier: 'default' }
        },
        { provide: ForeignCurrencyService, useValue: api }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });
  afterEach(() => {
    fixture?.destroy();
    jest.useRealTimers();
  });

  describe('options', () => {
    it('offers both operations with the rates activated in the session', async () => {
      await open();
      expect(text(page().querySelector('.session'))).toMatch(
        /Synthetic Matriz.*Synthetic Cashier.*Window 3.*18\.6000.*17\.8000/
      );
      const [
        sale,
        purchase
      ] = Array.from(page().querySelectorAll<HTMLButtonElement>('.options button'));
      expect(text(sale)).toContain('Sale rate 18.6000 MXN per US dollar');
      expect(text(purchase)).toContain('Purchase rate 17.8000 MXN per US dollar');
      expect([
        sale.disabled,
        purchase.disabled
      ]).toEqual([
        false,
        false
      ]);
    });

    it('asks for a new session when a newer rate was published, and keeps trading at the pinned one', async () => {
      const context = teller();
      api.getTellerContext!.mockReturnValue(
        of({
          ...context,
          rateActivation: {
            ...context.rateActivation,
            status: 'RESTART_REQUIRED',
            publishedRevision: 5,
            restartRequired: true
          }
        })
      );
      await open();
      expect(text()).toContain('Sign out and sign in again to activate it');
      expect(button('Foreign Currency Sale').disabled).toBe(false);
    });

    it('does not trade without an activated rate and never shows the published one', async () => {
      const context = teller();
      context.rateActivation = { status: 'NOT_ACTIVATED', publishedRevision: 5, restartRequired: true };
      context.capabilities = { ...context.capabilities, executionEnabled: false, blockers: ['FX_RATE_NOT_ACTIVATED'] };
      api.getTellerContext!.mockReturnValue(of(context));
      await open();
      expect(text()).toContain('No exchange rate is active in this session');
      expect(text()).toContain('Exchange rate activated in this session');
      expect(text(button('Foreign Currency Sale'))).toContain('Sale rate —');
      expect(button('Foreign Currency Sale').disabled).toBe(true);
      expect(button('Foreign Currency Purchase').disabled).toBe(true);
    });

    it('stays unavailable with an older backend and shows every blocker, known or not', async () => {
      const { rateActivation, ...context } = teller();
      api.getTellerContext!.mockReturnValue(
        of({
          ...context,
          nationalCurrency: undefined,
          capabilities: {
            ...context.capabilities,
            executionEnabled: false,
            blockers: [
              'NATIONAL_CURRENCY_NOT_VERIFIED',
              'SOMETHING_NEW'
            ]
          }
        })
      );
      await open();
      expect(text()).toContain('National currency approval');
      expect(text()).toContain('SOMETHING_NEW');
      expect(button('Foreign Currency Sale').disabled).toBe(true);
    });

    it('offers only the operation the teller may register', async () => {
      permissions = permissions.filter((permission) => permission !== 'CREATE_BASE_TELLER_FX_PURCHASE');
      await open();
      expect(button('Foreign Currency Sale').disabled).toBe(false);
      expect(button('Foreign Currency Purchase').disabled).toBe(true);
      expect(text(button('Foreign Currency Purchase'))).toContain('You need permission');
    });

    it.each([
      [
        true,
        [
          'READ_BASE_TELLER_CASH_ALLOCATION',
          'CREATE_BASE_TELLER_CASH_ALLOCATION'
        ]
      ],
      [
        false,
        []
      ]
    ])('explains a missing drawer and links to provisioning only when allowed: %s', async (linked, extra) => {
      permissions = [
        ...permissions,
        ...extra
      ];
      api.getTellerContext!.mockReturnValue(throwError(() => rule('cashier.assignment')));
      await open();
      expect(text(page().querySelector('[role=alert]'))).toContain('active, open, funded drawer');
      expect(!!page().querySelector('a[href="/organization/base-teller/cash-allocations"]')).toBe(linked);
      expect(page().querySelector('.options')).toBeNull();
    });
  });

  describe('customer and amount', () => {
    it('searches by name after a pause and drops an answer that is no longer wanted', async () => {
      await start('SALE');
      const slow = new Subject();
      api.searchCustomers!.mockReturnValueOnce(slow);
      type(field('input[type=search]'), 'sof');
      await settle(100);
      expect(api.searchCustomers).not.toHaveBeenCalled();
      await settle(400);
      expect(api.searchCustomers).toHaveBeenLastCalledWith('name', 'sof', 0, 10);
      type(field('input[type=search]'), 'sofia');
      await settle();
      expect(slow.observed).toBe(false);
      await settle(400);
      expect(api.searchCustomers).toHaveBeenLastCalledWith('name', 'sofia', 0, 10);
      expect(text()).toContain('Customers found: 1');
    });

    it('looks a number up first and falls back to the name', async () => {
      await start('SALE');
      type(field('input[type=search]'), '000000011');
      await settle(400);
      expect(api.searchCustomers!.mock.calls).toEqual([
        [
          'clientNumber',
          '000000011',
          0,
          10
        ]
      ]);
      api.searchCustomers!.mockClear();
      api.searchCustomers!.mockReturnValueOnce(of({ pageItems: [], totalFilteredRecords: 0 }));
      type(field('input[type=search]'), 'Shop 24');
      await settle(400);
      expect(api.searchCustomers!.mock.calls.map(([kind]) => kind)).toEqual([
        'clientNumber',
        'name'
      ]);
    });

    it('asks the backend for other pages', async () => {
      api.searchCustomers!.mockReturnValue(of({ pageItems: [customer], totalFilteredRecords: 25 }));
      await start('SALE');
      type(field('input[type=search]'), 'synthetic');
      await settle(400);
      page().querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')!.click();
      await settle(50);
      expect(api.searchCustomers).toHaveBeenLastCalledWith('name', 'synthetic', 10, 10);
    });

    it('does not accept an inactive customer', async () => {
      api.searchCustomers!.mockReturnValue(
        of({ pageItems: [{ ...customer, active: false }], totalFilteredRecords: 1 })
      );
      await start('SALE');
      type(field('input[type=search]'), 'sofia');
      await settle(400);
      expect(button('Synthetic Sofia').disabled).toBe(true);
    });

    it('shows the quote of the backend, and a dash instead of a zero while there is none', async () => {
      await start('SALE');
      expect(text(page().querySelector('mifosx-fx-trade-summary'))).toBe(
        'southCash in · MXN —Applied rate—northCash out · USD —'
      );
      type(field('input.amount'), '350.00');
      await settle(400);
      expect(api.quote).toHaveBeenCalledWith('SALE', '350.00');
      expect(text(page().querySelector('mifosx-fx-trade-summary'))).toBe(
        'southCash in · MXN 6,510.00Applied rate18.6000northCash out · USD 350.00'
      );
      type(field('input.amount'), '351');
      await settle();
      expect(text(page().querySelector('mifosx-fx-trade-summary'))).not.toContain('6,510.00');
    });

    it.each([
      '',
      '0',
      '-5',
      '1.005',
      'abc'
    ])('blocks the amount "%s" before asking for a quote', async (amount) => {
      await start('SALE');
      type(field('input.amount'), amount);
      await settle(400);
      expect(api.quote).not.toHaveBeenCalled();
      expect(button('Continue to breakdown').disabled).toBe(true);
    });

    it('explains why there is no quote and asks again on demand', async () => {
      api.quote!.mockReturnValueOnce(throwError(() => rule('rate.not.activated')));
      await start('SALE');
      type(field('input.amount'), '350.00');
      await settle(400);
      expect(text()).toContain('No exchange rate is active in this session');
      expect(button('Continue to breakdown').disabled).toBe(true);
      await click('Retry');
      expect(text(page().querySelector('mifosx-fx-trade-summary'))).toContain('6,510.00');
    });

    it('requires an identification of the selected customer for a purchase, but not for a sale', async () => {
      await start('PURCHASE');
      await identify('PURCHASE');
      expect(api.getCustomerIdentifiers).toHaveBeenCalledWith(customer.id);
      expect(text(page().querySelector('mat-select'))).toContain('Voter ID •••• 5678');
      expect(text()).not.toContain('000012345678');
      expect(button('Continue to breakdown').disabled).toBe(false);

      type(field('input[type=search]'), 'other');
      await settle(400);
      await click('Synthetic Sofia');
      expect(button('Continue to breakdown').disabled).toBe(true);
    });

    it('says what is missing when a purchase cannot be identified', async () => {
      api.getCustomerIdentifiers!.mockReturnValue(of([]));
      await start('PURCHASE');
      type(field('input[type=search]'), 'sofia');
      await settle(400);
      await click('Synthetic Sofia');
      expect(text()).toContain('no valid registered identification');

      permissions = permissions.filter((permission) => permission !== 'READ_CLIENTIDENTIFIER');
      api.getCustomerIdentifiers!.mockClear();
      await click('Synthetic Sofia');
      expect(text()).toContain('permission to read client identifications');
      expect(api.getCustomerIdentifiers).not.toHaveBeenCalled();
    });
  });

  describe('denomination breakdown', () => {
    it('updates the totals with every keystroke and only reviews two exact breakdowns', async () => {
      await start('PURCHASE');
      await identify('PURCHASE');
      await click('Continue to breakdown');
      await capture('PURCHASE');
      for (const value of [
        10,
        2,
        1
      ]) type(quantity(`${value} MXN`), '0');
      await settle();
      expect(text(panel('USD'))).toContain('Balanced');
      expect(text(panel('MXN'))).toContain('Remaining amount: MXN 13.00');
      expect(text(panel('MXN'))).toContain('8,620.00 of 8,633.00');
      expect(text(page().querySelector('.review'))).toContain('Remaining amount: MXN 13.00');
      expect(button('Review transaction').disabled).toBe(true);

      for (const value of [
        10,
        2,
        1
      ]) await click(`Add one ${value} MXN`);
      expect(text(panel('MXN'))).toContain('8,633.00 of 8,633.00');
      expect(button('Review transaction').disabled).toBe(false);

      await click('Remove one 1 MXN');
      expect(button('Review transaction').disabled).toBe(true);
    });

    it('keeps everything captured when going back and forth', async () => {
      await start('PURCHASE');
      await identify('PURCHASE');
      await click('Continue to breakdown');
      await capture('PURCHASE');
      await click('Back');
      expect(field('input.amount').value).toBe('485.00');
      expect(field('input[formcontrolname=reference]').value).toBe('Synthetic remittance');
      expect(field('input[type=search]').value).toBe('sofia');
      expect(button('Synthetic Sofia').getAttribute('aria-pressed')).toBe('true');
      await click('Continue to breakdown');
      expect(quantity('500 MXN').value).toBe('17');
      // WEB-1697: the inputs on screen still drive the totals after the drawer was read again.
      type(quantity('500 MXN'), '16');
      await settle();
      expect(text(panel('MXN'))).toContain('Remaining amount: MXN 500.00');
    });

    it('shows the pieces in the drawer and refuses more of them, only for outgoing cash', async () => {
      api.getDenominations!.mockImplementation((code: string) =>
        of(catalog[code].map((entry) => ({ ...entry, availableQuantity: entry.id === 'USD-100' ? 2 : 50 })))
      );
      await start('SALE');
      await identify('SALE');
      await click('Continue to breakdown');
      await capture('SALE');
      expect(text(panel('USD'))).toContain('In drawer: 2');
      expect(text(panel('MXN'))).not.toContain('In drawer');
      expect(text(panel('USD'))).toContain('does not hold enough pieces');
      expect(button('Review transaction').disabled).toBe(true);
    });

    it.each([
      [
        'no configured denominations',
        () => of([]),
        'No configured denominations available'
      ],
      [
        'an unconfirmed inventory',
        () => throwError(() => rule('inventory.unknown', 'error.msg.base.teller.cash.exchange.')),
        'cannot be confirmed'
      ],
      [
        'a closed drawer',
        () => throwError(() => rule('drawer.closed', 'error.msg.base.teller.cash.exchange.')),
        'already closed'
      ],
      [
        'a drawer without opening funds',
        () => throwError(() => rule('drawer.currency.not.opened')),
        'no opening funds'
      ],
      [
        'too little cash',
        () => of(catalog.USD.map((entry) => ({ ...entry, availableQuantity: 1 }))),
        'does not hold enough cash'
      ]
    ])('tells %s apart', async (_case, denominations: () => Observable<unknown>, message) => {
      api.getDenominations!.mockImplementation((code: string) =>
        code === 'USD' ? denominations() : of(catalog[code])
      );
      await start('SALE');
      await identify('SALE');
      await click('Continue to breakdown');
      expect(text(panel('USD'))).toContain(message);
      expect(button('Review transaction').disabled).toBe(true);
    });
  });

  describe('general transaction', () => {
    it.each([
      [
        'SALE',
        'Cash 6,510.00 0.00 0.00 350.00',
        'Total 6,510.00 0.00 0.00 350.00'
      ],
      [
        'PURCHASE',
        'Cash 0.00 8,633.00 485.00 0.00',
        'Total 0.00 8,633.00 485.00 0.00'
      ]
    ] as const)('reviews a %s from the preview of the backend', async (operation, cash, total) => {
      await review(operation);
      const { amount } = scenario(operation);
      expect(api.preview).toHaveBeenCalledTimes(1);
      const [
        kind,
        request
      ] = api.preview!.mock.calls[0];
      expect(kind).toBe(operation);
      expect(request).toEqual({
        clientId: customer.id,
        ...(operation === 'PURCHASE' ? { identifierId: 21, reference: 'Synthetic remittance' } : {}),
        quoteCurrency: 'MXN',
        usdAmount: amount,
        rateId: 7,
        usdDenominations: expect.arrayContaining([
          { denominationId: 'USD-100', quantity: scenario(operation).USD[100] }
        ]),
        quoteDenominations: expect.arrayContaining([
          { denominationId: 'MXN-500', quantity: scenario(operation).MXN[500] }
        ])
      });
      const rows = Array.from(dialog().querySelectorAll('tbody tr, tfoot tr')).map((row) => text(row));
      expect(rows).toEqual([
        cash,
        'Checks 0.00 0.00 0.00 0.00',
        'Vouchers 0.00 0.00 0.00 0.00',
        total
      ]);
      expect(text(dialog())).toContain('General Transaction');
      expect(text(dialog())).toContain('Synthetic Sofia');
      expect(text(dialog()).includes('Synthetic remittance')).toBe(operation === 'PURCHASE');
      expect(text(dialog().querySelector('.reconciliation')).match(/Balanced/g)).toHaveLength(2);
      expect(api.execute).not.toHaveBeenCalled();
    });

    it('goes back with everything captured and reviews again with a new preview and key', async () => {
      await review('SALE');
      await click('Return to breakdown', dialog());
      expect(document.querySelector('mifosx-fx-general-transaction-dialog')).toBeNull();
      expect(quantity('500 MXN').value).toBe('12');
      // 200 + 200 + 100 becomes one more 500.
      type(quantity('500 MXN'), '13');
      type(quantity('200 MXN'), '0');
      type(quantity('100 MXN'), '0');
      await settle();
      await click('Review transaction');
      expect(api.preview).toHaveBeenCalledTimes(2);
      await click('Finalize and print receipt', dialog());
      expect(api.execute!.mock.calls[0][1].quoteDenominations).toContainEqual({
        denominationId: 'MXN-500',
        quantity: 13
      });
    });

    it('refuses a preview that is not executable or belongs to another request', async () => {
      api.preview!.mockImplementation((operation: FxOperation, request: FxTradeRequest) =>
        of({ ...preview(operation, request), executable: false })
      );
      await review('SALE');
      expect(document.querySelector('mifosx-fx-general-transaction-dialog')).toBeNull();
      expect(text(page().querySelector('[role=alert]'))).toContain('Review it again');
    });

    it('explains a refused preview, reads rate and drawer again and keeps the breakdown', async () => {
      api.preview!.mockReturnValueOnce(throwError(() => rule('rate.stale')));
      await review('SALE');
      await settle(50);
      expect(text(page().querySelector('[role=alert]'))).toContain('The exchange rate changed');
      expect(api.quote).toHaveBeenCalledTimes(2);
      expect(api.getDenominations).toHaveBeenCalledTimes(4);
      expect(quantity('500 MXN').value).toBe('12');
      expect(button('Review transaction').disabled).toBe(false);
    });

    it('locks the captured cash while the backend validates it', async () => {
      const pending = new Subject<FxTradePreview>();
      api.preview!.mockReturnValueOnce(pending);
      await review('SALE');
      expect(page().querySelector('fieldset')!.disabled).toBe(true);
      expect(button('Back').disabled).toBe(true);
      expect(button('Review transaction').disabled).toBe(true);
    });
  });

  describe('execution', () => {
    it.each([
      [
        'SALE',
        'Sale registered',
        'V-000001',
        'Deliver to the customerUSD 350.00Received from the customerMXN 6,510.00'
      ],
      [
        'PURCHASE',
        'Purchase registered',
        'C-000001',
        'Deliver to the customerMXN 8,633.00Received from the customerUSD 485.00'
      ]
    ] as const)('registers the reviewed %s once and prints its receipt', async (operation, title, folio, cash) => {
      const pending = new Subject<FxTrade>();
      api.execute!.mockReturnValueOnce(pending);
      await review(operation);
      const finalize = button('Finalize and print receipt', dialog());
      finalize.click();
      finalize.click();
      await settle();
      expect(finalize.disabled).toBe(true);
      expect(button('Return to breakdown', dialog()).disabled).toBe(true);
      expect(text()).not.toContain(title);
      expect(print).not.toHaveBeenCalled();

      expect(api.execute).toHaveBeenCalledTimes(1);
      const [
        kind,
        request
      ] = api.execute!.mock.calls[0];
      expect(kind).toBe(operation);
      expect(request).toMatchObject({
        ...api.preview!.mock.calls[0][1],
        previewToken: 'a'.repeat(64),
        idempotencyKey: expect.stringMatching(/^[A-Za-z0-9._:-]{1,100}$/)
      });
      pending.next(completed(operation, request));
      pending.complete();
      await settle(50);

      expect(text(page().querySelector('.result'))).toContain(title);
      expect(text(page().querySelector('.result'))).toContain(folio);
      expect(text(page().querySelector('.result dl'))).toBe(cash);
      expect(print).toHaveBeenCalledTimes(1);
      const receipt = text(page().querySelector('mifosx-transaction-history-receipt'));
      for (const printed of [
        'Synthetic Institution',
        'Synthetic Matriz',
        'Synthetic Cashier · Window 3',
        'synthetic.teller',
        'Synthetic Sofia',
        `Folio${folio}`,
        `USD amount $${scenario(operation).amount} USD`,
        `Applied rate ${scenario(operation).rate}`
      ]) expect(receipt).toContain(printed);
      expect(receipt).not.toContain('Reprint');
      expect(receipt.includes('********5678')).toBe(operation === 'PURCHASE');
      expect(receipt.includes('Synthetic remittance')).toBe(operation === 'PURCHASE');
    });

    it('recovers the committed trade after the connection was lost, without sending it again', async () => {
      api.execute!.mockImplementationOnce(lost);
      api.findTrade!.mockImplementation(() => of(completed('SALE', {} as FxTradeRequest)));
      await review('SALE');
      await click('Finalize and print receipt', dialog());
      expect(api.findTrade).toHaveBeenCalledWith(api.execute!.mock.calls[0][1].idempotencyKey);
      expect(api.execute).toHaveBeenCalledTimes(1);
      expect(text()).toContain('Sale registered');
    });

    it('repeats a trade that was not registered with the same request and key', async () => {
      api.execute!.mockImplementationOnce(lost);
      api.findTrade!.mockImplementation(() => throwError(() => rule('transaction.not.found')));
      await review('SALE');
      await click('Finalize and print receipt', dialog());
      expect(text(dialog())).toContain('You can safely try again');
      await click('Finalize and print receipt', dialog());
      expect(api.execute!.mock.calls[1]).toEqual(api.execute!.mock.calls[0]);
      expect(text()).toContain('Sale registered');
    });

    it('keeps that key when the teller goes back and reviews again', async () => {
      api.execute!.mockImplementationOnce(lost);
      api.findTrade!.mockImplementation(() => throwError(() => rule('transaction.not.found')));
      await review('SALE');
      await click('Finalize and print receipt', dialog());
      await click('Return to breakdown', dialog());
      await click('Review transaction');
      await click('Finalize and print receipt', dialog());
      expect(api.preview).toHaveBeenCalledTimes(2);
      expect(api.execute!.mock.calls[1][1].idempotencyKey).toBe(api.execute!.mock.calls[0][1].idempotencyKey);
      expect(text()).toContain('Sale registered');
    });

    it('offers nothing but the status check while the outcome is unknown', async () => {
      api.execute!.mockImplementationOnce(lost);
      api.findTrade!.mockImplementation(lost);
      await review('SALE');
      await click('Finalize and print receipt', dialog());
      await settle(10000);
      expect(text(dialog())).toContain('could not be confirmed');
      expect(
        Array.from(dialog().querySelectorAll('button'))
          .filter((candidate) => !candidate.disabled)
          .map((candidate) => text(candidate))
      ).toEqual(['syncCheck status']);
      expect(text()).not.toContain('Sale registered');

      api.findTrade!.mockImplementation(() => of(completed('SALE', {} as FxTradeRequest)));
      await click('Check status', dialog());
      expect(text()).toContain('Sale registered');
      expect(api.execute).toHaveBeenCalledTimes(1);
    });

    it('returns to the breakdown with the reason when the trade is refused', async () => {
      api.execute!.mockReturnValueOnce(throwError(() => rule('inventory.insufficient')));
      await review('SALE');
      await click('Finalize and print receipt', dialog());
      await settle(50);
      expect(document.querySelector('mifosx-fx-general-transaction-dialog')).toBeNull();
      expect(text(page().querySelector('[role=alert]'))).toContain('does not hold enough pieces');
      expect(quantity('500 MXN').value).toBe('12');
      expect(text()).not.toContain('Sale registered');
    });
  });

  describe('receipt', () => {
    async function finish() {
      await review('SALE');
      await click('Finalize and print receipt', dialog());
    }
    const receipt = () => text(page().querySelector('mifosx-transaction-history-receipt'));

    it('reprints the persisted receipt, marked as a reprint, without registering anything', async () => {
      await finish();
      expect(text(page().querySelector('.result'))).not.toContain('Reprint');
      // Closing the print dialog, by printing or by cancelling, ends the same way.
      window.dispatchEvent(new Event('afterprint'));
      await settle();
      await click('Reprint Receipt');
      expect(api.getReceipt).toHaveBeenCalledWith(9);
      expect(receipt()).toContain('Reprint — copy of the original receipt');
      expect(print).toHaveBeenCalledTimes(2);
      expect(api.execute).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event('afterprint'));
      await settle();
      expect(receipt()).not.toContain('Reprint');
    });

    it('hides the reprint without its permission but can still print the original', async () => {
      permissions = permissions.filter((permission) => permission !== 'REPRINT_BASE_TELLER_FX');
      await finish();
      window.dispatchEvent(new Event('afterprint'));
      await settle();
      expect(() => button('Reprint Receipt')).toThrow();
      await click('Print Receipt');
      expect(print).toHaveBeenCalledTimes(2);
    });

    it('keeps the registered trade on screen when its reprint cannot be loaded', async () => {
      api.getReceipt!.mockImplementation(lost);
      await finish();
      window.dispatchEvent(new Event('afterprint'));
      await settle();
      await click('Reprint Receipt');
      expect(text(page().querySelector('.result'))).toContain('The transaction remains registered');
      expect(print).toHaveBeenCalledTimes(1);
    });

    it('starts the next trade empty', async () => {
      await finish();
      await click('New transaction');
      await click('Foreign Currency Purchase');
      expect(field('input.amount').value).toBe('');
      expect(field('input[type=search]').value).toBe('');
    });
  });

  describe('after a reload', () => {
    beforeEach(() => {
      sessionStorage.setItem(
        'mifosFxTrade:' +
          JSON.stringify([
            'https://synthetic.test',
            'default',
            5
          ]),
        JSON.stringify({ operation: 'SALE', idempotencyKey: 'interrupted' })
      );
    });

    it('shows the receipt of the interrupted trade without printing or sending it', async () => {
      api.findTrade!.mockImplementation(() => of(completed('SALE', {} as FxTradeRequest)));
      await open();
      expect(api.findTrade).toHaveBeenCalledWith('interrupted');
      expect(text()).toContain('Sale registered');
      expect(print).not.toHaveBeenCalled();
      expect(api.execute).not.toHaveBeenCalled();
    });

    it('does not start another trade until the interrupted one is known', async () => {
      api.findTrade!.mockImplementation(lost);
      await open();
      await settle(10000);
      expect(text()).toContain('could not be confirmed');
      expect(button('Foreign Currency Sale').disabled).toBe(true);
      api.findTrade!.mockImplementation(() => throwError(() => rule('transaction.not.found')));
      await click('Check status');
      expect(text()).toContain('was not registered');
      expect(button('Foreign Currency Sale').disabled).toBe(false);
    });
  });
});
