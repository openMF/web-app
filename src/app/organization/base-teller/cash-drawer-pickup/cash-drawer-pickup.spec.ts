import { OrganizationService } from 'app/organization/organization.service';
import { ChangeDetectorRef } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FormBuilder } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import english from 'assets/translations/en-US.json';
import { CashDrawerPickupComponent } from './cash-drawer-pickup.component';
import { CashDrawerPickupService } from './cash-drawer-pickup.service';
import { PickupConfirmDialogComponent } from './pickup-confirm-dialog.component';
import { PickupChecksDialogComponent } from './pickup-checks-dialog.component';
import { PickupCheck, PickupContext, PickupRecord, PickupRequest } from './cash-drawer-pickup.models';
import { pickupError } from './pickup-error';
import { PickupSummaryComponent } from './pickup-summary.component';

const check = {
  source: 'DEPOSIT',
  id: 7,
  date: '2026-10-15',
  bank: 'Test bank',
  reference: 'check-ref',
  client: 'Client',
  currencyCode: 'AAA',
  amount: '2.25',
  status: 'PENDING_COLLECTION'
};
const cashier = {
  cashierId: 1,
  staffId: 11,
  cashierName: 'Source',
  tellerId: 4,
  tellerName: 'Base',
  officeId: 3,
  officeName: 'Office',
  closed: false
};
const context: PickupContext = {
  businessDate: '2026-10-15',
  sourceCashiers: [cashier],
  destinations: [{ ...cashier, cashierId: 2, cashierName: 'Head', staffId: 12 }],
  permissions: [
    'READ',
    'CREATE',
    'REPRINT'
  ],
  currencies: [
    { currencyCode: 'AAA', decimalPlaces: 2, denominations: [] },
    { currencyCode: 'BBB', decimalPlaces: 0, denominations: [] }
  ],
  sourceInventory: [
    {
      cashierId: 1,
      currencyCode: 'AAA',
      denominations: [
        { denominationId: 'note', type: 'NOTE', value: '0.10', availableQuantity: 4 },
        { denominationId: 'coin', type: 'COIN', value: '0.05', availableQuantity: 5 }
      ]
    },
    {
      cashierId: 1,
      currencyCode: 'BBB',
      denominations: [{ denominationId: 'other', type: 'BILL', value: '50', availableQuantity: 3 }]
    }
  ]
};
const request: PickupRequest = {
  cashierId: 1,
  destinationCashierId: 2,
  idempotencyKey: 'stable-key',
  currencies: [{ currencyCode: 'AAA', cashDenominations: [{ denominationId: 'note', quantity: 1 }], checks: [] }]
};
const preview: PickupRecord = {
  status: 'PREVIEW',
  businessDate: context.businessDate,
  officeId: 3,
  officeName: 'Office',
  sourceCashierId: 1,
  sourceName: 'Source',
  destinationCashierId: 2,
  destinationName: 'Head',
  currencies: []
};
const completed: PickupRecord = { ...preview, id: 9, reference: 'pickup-ref', status: 'COMPLETED' };

describe('pickup HTTP contract', () => {
  let service: CashDrawerPickupService;
  let http: HttpTestingController;
  let authenticated: BehaviorSubject<boolean>;
  const path = '/v2/base-teller/cash-drawer-pickups';
  beforeEach(() => {
    authenticated = new BehaviorSubject(true);
    TestBed.configureTestingModule({ providers: [
        { provide: AuthenticationService, useValue: { isAuthenticated$: authenticated.asObservable() } },
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(CashDrawerPickupService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('preserves pending pickup within a session and clears it on authentication loss', () => {
    const pending = { request, preview };
    service.pendingPickup = pending;
    authenticated.next(true);
    expect(service.pendingPickup).toBe(pending);
    authenticated.next(false);
    expect(service.pendingPickup).toBeUndefined();
    // A subsequent login must not resurrect the previous user's request/key.
    authenticated.next(true);
    expect(service.pendingPickup).toBeUndefined();
  });

  it('loads backend context and exact source-scoped checks', () => {
    service.context().subscribe((c) => expect(c.sourceCashiers[0].cashierName).toBe('Source'));
    http.expectOne(path + '/context').flush(JSON.stringify(context));
    service.checks(1).subscribe((c) => expect(c[0].id).toBe(7));
    const r = http.expectOne(path + '/checks?cashierId=1');
    expect(r.request.method).toBe('GET');
    r.flush(JSON.stringify([check]));
  });
  it('previews only selection input and preserves monetary decimals', () => {
    service.preview(request).subscribe((r) => expect(r.currencies[0].cash).toBe('0.123456789012345678'));
    const r = http.expectOne(path + '/preview');
    expect(r.request.body).toEqual(request);
    r.flush('{"currencies":[{"cash":0.123456789012345678}]}');
  });
  it('sends authorization only to create and retrieves historical receipts independently', () => {
    service.create(request, 'head-user', 'transient-test-secret').subscribe();
    const r = http.expectOne(path);
    expect(r.request.body).toEqual({
      ...request,
      authorizationUsername: 'head-user',
      authorizationCredential: 'transient-test-secret'
    });
    r.flush(JSON.stringify(completed));
    expect(request).not.toHaveProperty('authorizationCredential');
    service.retrieve(9).subscribe();
    http.expectOne(path + '/9').flush(JSON.stringify(completed));
    service.receipt(9).subscribe();
    http.expectOne(path + '/9/receipt').flush(JSON.stringify(completed));
  });
});

describe('pickup workflow', () => {
  let component: CashDrawerPickupComponent;
  let service: {
    context: jest.Mock;
    checks: jest.Mock;
    preview: jest.Mock;
    receipt: jest.Mock;
    pendingPickup?: { request: PickupRequest; preview: PickupRecord };
    decimalPlaces: Record<string, number>;
  };
  let dialog: { open: jest.Mock };
  let permissions: string[];
  const create = (loaded: unknown = context) => {
    service.context.mockReturnValue(of(loaded));
    component = TestBed.runInInjectionContext(() => new CashDrawerPickupComponent());
    component.ngOnInit();
  };
  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    service = {
      context: jest.fn(() => of(context)),
      checks: jest.fn(() => of([check])),
      preview: jest.fn(() => of(preview)),
      receipt: jest.fn(() => of(completed)),
      decimalPlaces: {}
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) };
    TestBed.configureTestingModule({ providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } },
        FormBuilder,
        { provide: CashDrawerPickupService, useValue: service },
        { provide: MatDialog, useValue: dialog },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ] });
    create();
  });
  it('loads the source, destination, business date, currencies, and available denominations', () => {
    expect(component.sourceName).toBe('Source');
    expect(component.destinations[0].cashierName).toBe('Head');
    expect(component.context?.businessDate).toBe(context.businessDate);
    expect(component.rows.map((r) => r.currencyCode)).toEqual([
      'AAA',
      'BBB'
    ]);
    expect(component.rows[0].denominations[0].availableQuantity).toBe(4);
    expect(service.checks).toHaveBeenCalledWith(1);
  });
  it('calculates exact display totals separately by currency, bills, and coins', () => {
    const [
      a,
      b
    ] = component.rows;
    a.quantities.at(0).setValue(3);
    a.quantities.at(1).setValue(2);
    b.quantities.at(0).setValue(1);
    component.selected = [check];
    expect(component.amount(a, 0)).toBe('0.30');
    expect(component.total(a, 'BILL')).toBe('0.30');
    expect(component.total(a, 'COIN')).toBe('0.10');
    expect(component.total(a)).toBe('0.40');
    expect(component.total(a, 'CHECK')).toBe('2.25');
    expect(component.total(a, 'TOTAL')).toBe('2.65');
    expect(component.total(b)).toBe('50');
  });
  it.each([
    -1,
    1.5,
    5,
    NaN
  ])('rejects invalid or unavailable quantity %s', (quantity) => {
    component.rows[0].quantities.at(0).setValue(quantity);
    expect(component.canContinue).toBe(false);
    component.finish();
    expect(service.preview).not.toHaveBeenCalled();
  });
  it('round trips selected checks without modifying backend status', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of([check]) });
    component.selectChecks();
    expect(component.selected).toEqual([check]);
    expect(check.status).toBe('PENDING_COLLECTION');
  });
  it('previews selection with an idempotency key and blocks double continue', () => {
    const pending = new Subject<PickupRecord>();
    service.preview.mockReturnValue(pending);
    component.rows[0].quantities.at(0).setValue(2);
    component.selected = [check];
    component.finish();
    component.finish();
    expect(service.preview).toHaveBeenCalledTimes(1);
    expect(service.preview.mock.calls[0][0]).toEqual({
      cashierId: 1,
      destinationCashierId: 2,
      idempotencyKey: expect.any(String),
      currencies: [
        {
          currencyCode: 'AAA',
          cashDenominations: [{ denominationId: 'note', quantity: 2 }],
          checks: [{ source: 'DEPOSIT', id: 7 }]
        }
      ]
    });
    pending.next(preview);
    expect(dialog.open).toHaveBeenCalledWith(
      PickupConfirmDialogComponent,
      expect.objectContaining({ disableClose: true })
    );
  });
  it('shows authoritative success and reloads source inventory and checks', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(completed) });
    component.rows[0].quantities.at(0).setValue(1);
    component.finish();
    expect(component.result).toEqual(completed);
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(service.checks).toHaveBeenCalledTimes(2);
    expect(component.rows[0].quantities.at(0).value).toBe(0);
  });
  it('keeps the selection and says nothing moved when the confirmation closes without an authorization', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of('unauthorized') });
    component.rows[0].quantities.at(0).setValue(2);
    component.selected = [check];
    component.finish();
    expect(component.awaitingAuthorization).toBe(true);
    expect(component.result).toBeUndefined();
    expect(service.pendingPickup).toBeUndefined();
    expect(service.context).toHaveBeenCalledTimes(1);
    expect(component.rows[0].quantities.at(0).value).toBe(2);
    expect(component.selected).toEqual([check]);
    expect(component.canContinue).toBe(true);
    component.refresh();
    expect(component.awaitingAuthorization).toBe(false);
  });
  it('reloads the drawer when the confirmation closes with a selection that is no longer valid', () => {
    component.rows[0].quantities.at(0).setValue(2);
    component.finish();
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(component.awaitingAuthorization).toBe(false);
    expect(component.rows[0].quantities.at(0).value).toBe(0);
  });
  it('retrieves receipt on every print and reprint', fakeAsync(() => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    component.result = completed;
    component.printReceipt();
    tick();
    component.printReceipt();
    tick();
    expect(service.receipt).toHaveBeenNthCalledWith(1, 9);
    expect(service.receipt).toHaveBeenNthCalledWith(2, 9);
    expect(print).toHaveBeenCalledTimes(2);
    print.mockRestore();
  }));
  it('refreshes stale state when preview fails', () => {
    service.preview.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { userMessageGlobalisationCode: 'error.msg.base.teller.pickup.check.ineligible' }
      }))
    );
    component.selected = [check];
    component.finish();
    expect(component.error).toBe('cashPickup.staleChecks');
    expect(service.context).toHaveBeenCalledTimes(2);
    expect(dialog.open).not.toHaveBeenCalled();
  });
  it('retains an unresolved request/key on exit, prevents a new pickup, and resumes without preview', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of('pending') });
    component.rows[0].quantities.at(0).setValue(2);
    component.finish();
    const saved = service.pendingPickup!;
    expect(saved.request).toBe(service.preview.mock.calls[0][0]);
    expect(saved.preview).toBe(preview);
    expect(saved.request).not.toHaveProperty('authorizationCredential');
    expect(component.busy).toBe(false);
    expect(component.canContinue).toBe(false);
    component.finish();
    component.reload();
    component.selectChecks();
    expect(service.preview).toHaveBeenCalledTimes(1);
    expect(service.context).toHaveBeenCalledTimes(1);
    // The root service retains selection across route-component recreation.
    const reopened = TestBed.runInInjectionContext(() => new CashDrawerPickupComponent());
    reopened.ngOnInit();
    expect(reopened.pendingPickup).toBe(saved);
    dialog.open.mockReturnValue({ afterClosed: () => of(completed) });
    reopened.resume();
    expect(dialog.open).toHaveBeenLastCalledWith(
      PickupConfirmDialogComponent,
      expect.objectContaining({ data: { request: saved.request, preview, uncertain: true } })
    );
    expect(service.preview).toHaveBeenCalledTimes(1);
    expect(service.pendingPickup).toBeUndefined();
    expect(reopened.result).toEqual(completed);
  });

  it('requires backend CREATE and REPRINT permissions', () => {
    component.context = { ...context, permissions: ['READ'] };
    component.selected = [check];
    component.result = completed;
    expect(component.canContinue).toBe(false);
    component.printReceipt();
    expect(service.receipt).not.toHaveBeenCalled();
  });

  describe('readiness', () => {
    const second = { ...cashier, cashierId: 5, staffId: 15, cashierName: 'Second', tellerName: 'Annex' };
    const head = context.destinations[0];
    const otherOfficeHead = { ...head, cashierId: 6, officeId: 8, cashierName: 'Elsewhere' };
    const twoSources: PickupContext = {
      ...context,
      sourceCashiers: [
        cashier,
        second
      ],
      // The backend merges the eligible destinations of every source; a source may itself be funded.
      destinations: [
        head,
        second,
        otherOfficeHead
      ],
      sourceInventory: [
        ...context.sourceInventory,
        { cashierId: 5, currencyCode: 'AAA', denominations: [{ ...context.sourceInventory[0].denominations[0] }] }
      ]
    };
    const zeroInventory: PickupContext = {
      ...context,
      sourceInventory: context.sourceInventory.map((inventory) => ({
        ...inventory,
        denominations: inventory.denominations.map((line) => ({ ...line, availableQuantity: 0 }))
      }))
    };
    const links = () => component.configurationLinks.map((link) => link.route);

    it('explains a missing eligible source without offering any drawer or loading inventory', () => {
      service.checks.mockClear();
      create({ ...context, sourceCashiers: [], destinations: [] });
      expect(component.readiness).toBe('noSource');
      expect(component.form.controls.cashierId.value).toBeNull();
      expect(component.rows).toEqual([]);
      expect(service.checks).not.toHaveBeenCalled();
      expect(component.canContinue).toBe(false);
      expect(links()).toEqual([
        '/appusers',
        '/organization/tellers'
      ]);
    });

    it('offers configuration only to users who can change it', () => {
      permissions = [
        'READ_BASE_TELLER_CASH_DRAWER_PICKUP',
        'CREATE_BASE_TELLER_CASH_DRAWER_PICKUP',
        'READ_TELLER',
        'READ_BASE_TELLER_CASH_ALLOCATION'
      ];
      create({ ...context, sourceCashiers: [] });
      expect(component.configurationLinks).toEqual([]);
      create({ ...context, destinations: [] });
      expect(component.configurationLinks).toEqual([]);
      permissions = [
        'READ_BASE_TELLER_CASH_ALLOCATION',
        'CREATE_BASE_TELLER_CASH_ALLOCATION'
      ];
      create({ ...context, destinations: [] });
      expect(links()).toEqual(['/organization/base-teller/cash-allocations']);
    });

    it('requires the cashier-assignment permissions for the teller link', () => {
      permissions = [
        'READ_TELLER',
        'ALLOCATECASHIER_TELLER'
      ];
      create({ ...context, sourceCashiers: [] });
      expect(links()).toEqual([]);
      permissions = [
        'READ_TELLER',
        'CREATE_CASHIERS_FOR_TELLER',
        'UPDATECASHIERALLOCATION_TELLER'
      ];
      create({ ...context, sourceCashiers: [] });
      expect(links()).toEqual(['/organization/tellers']);
    });

    it('lets ALL_FUNCTIONS_READ satisfy read permissions only', () => {
      permissions = ['ALL_FUNCTIONS_READ'];
      create({ ...context, sourceCashiers: [] });
      expect(links()).toEqual([]);
      permissions = [
        'ALL_FUNCTIONS_READ',
        'UPDATE_USER',
        'CREATE_CASHIERS_FOR_TELLER',
        'UPDATECASHIERALLOCATION_TELLER'
      ];
      create({ ...context, sourceCashiers: [] });
      expect(links()).toEqual([
        '/appusers',
        '/organization/tellers'
      ]);
      permissions = [
        'ALL_FUNCTIONS_READ',
        'CREATE_BASE_TELLER_CASH_ALLOCATION'
      ];
      create({ ...context, destinations: [] });
      expect(links()).toEqual(['/organization/base-teller/cash-allocations']);
    });

    it('explains a missing funded destination for the selected source', () => {
      create({ ...context, destinations: [] });
      expect(component.form.controls.cashierId.value).toBe(1);
      expect(component.readiness).toBe('noDestination');
      expect(component.canContinue).toBe(false);
      expect(links()).toEqual(['/organization/base-teller/cash-allocations']);
    });

    it('selects by cashier id, keeps destinations in the source office, and excludes the source itself', () => {
      create(twoSources);
      expect(component.form.controls.cashierId.value).toBe(1);
      expect(component.destinations.map((d) => d.cashierId)).toEqual([
        2,
        5
      ]);
      expect(component.form.controls.destinationCashierId.value).toBeNull();
      component.form.controls.cashierId.setValue(5);
      expect(component.sourceName).toBe('Second');
      expect(component.destinations.map((d) => d.cashierId)).toEqual([2]);
      // Exactly one eligible destination is chosen automatically after a source change too.
      expect(component.form.controls.destinationCashierId.value).toBe(2);
      expect(service.checks).toHaveBeenLastCalledWith(5);
    });

    it('resets destination, quantities, and checks when the source changes', () => {
      create(twoSources);
      component.form.controls.destinationCashierId.setValue(5);
      component.rows[0].quantities.at(0).setValue(2);
      component.selected = [check];
      component.form.controls.cashierId.setValue(5);
      expect(component.form.controls.destinationCashierId.value).toBe(2);
      expect(component.rows[0].quantities.at(0).value).toBe(0);
      expect(component.selected).toEqual([]);
    });

    it('recovers on refresh once configuration is complete, without starting a pickup', () => {
      create({ ...context, sourceCashiers: [], destinations: [] });
      expect(component.readiness).toBe('noSource');
      service.context.mockReturnValue(of(context));
      component.refresh();
      expect(component.readiness).toBeUndefined();
      expect(component.form.getRawValue()).toEqual({ cashierId: 1, destinationCashierId: 2 });
      expect(component.canContinue).toBe(false);
      component.rows[0].quantities.at(0).setValue(1);
      expect(component.canContinue).toBe(true);
      expect(service.preview).not.toHaveBeenCalled();
    });

    it('keeps a still-eligible source on refresh and replaces one that is no longer eligible', () => {
      create(twoSources);
      component.form.controls.cashierId.setValue(5);
      component.rows[0].quantities.at(0).setValue(1);
      component.selected = [check];
      service.context.mockReturnValue(of(twoSources));
      component.refresh();
      expect(component.form.getRawValue()).toEqual({ cashierId: 5, destinationCashierId: 2 });
      expect(component.rows[0].quantities.at(0).value).toBe(0);
      expect(component.selected).toEqual([]);
      service.context.mockReturnValue(of({ ...twoSources, sourceCashiers: [cashier] }));
      component.refresh();
      // The destination is revalidated against the replacement source and kept while still eligible.
      expect(component.form.getRawValue()).toEqual({ cashierId: 1, destinationCashierId: 2 });
      service.context.mockReturnValue(
        of({
          ...twoSources,
          destinations: [
            second,
            otherOfficeHead
          ]
        })
      );
      component.refresh();
      expect(component.form.getRawValue()).toEqual({ cashierId: 1, destinationCashierId: 5 });
    });

    it('reports a failed context as an error, not as an empty configuration, and clears it after recovery', () => {
      service.context.mockReturnValue(throwError(() => ({ status: 0 })));
      component.refresh();
      expect(component.context).toBeUndefined();
      expect(component.readiness).toBeUndefined();
      expect(component.contextError).toBe('cashPickup.network');
      expect(component.canContinue).toBe(false);
      service.context.mockReturnValue(throwError(() => ({ status: 403 })));
      component.refresh();
      expect(component.contextError).toBe('cashPickup.forbidden');
      service.context.mockReturnValue(throwError(() => ({ status: 503, error: 'Service Unavailable' })));
      component.refresh();
      expect(component.contextError).toBe('cashPickup.readiness.contextUnavailable');
      service.context.mockReturnValue(of(context));
      component.refresh();
      expect(component.contextError).toBe('');
      expect(component.readiness).toBeUndefined();
    });

    it.each([
      [
        'missing source list',
        { ...context, sourceCashiers: undefined }
      ],
      [
        'string identifiers',
        { ...context, sourceCashiers: [{ ...cashier, cashierId: '1' }] }
      ],
      [
        'missing currencies',
        { ...context, currencies: null }
      ],
      [
        'negative availability',
        {
          ...context,
          sourceInventory: [
            {
              ...context.sourceInventory[1],
              denominations: [{ ...context.sourceInventory[1].denominations[0], availableQuantity: -1 }]
            }
          ]
        }
      ],
      [
        'non-JSON object',
        'unexpected'
      ]
    ])('rejects a malformed context (%s)', (_label, malformed) => {
      create(malformed);
      expect(component.context).toBeUndefined();
      expect(component.contextError).toBe('cashPickup.readiness.invalidContext');
      expect(component.readiness).toBeUndefined();
      expect(component.rows).toEqual([]);
      expect(component.canContinue).toBe(false);
    });

    it('distinguishes missing denominations from zero availability when nothing is collectible', () => {
      service.checks.mockReturnValue(of([]));
      create({
        ...zeroInventory,
        currencies: [
          context.currencies[0],
          { ...context.currencies[1], denominations: [] }
        ],
        sourceInventory: [
          zeroInventory.sourceInventory[0],
          { ...zeroInventory.sourceInventory[1], denominations: [] }
        ]
      });
      expect(component.readiness).toBe('noInventory');
      expect(component.uncataloguedCurrencies).toBe('AAA, BBB');
      expect(links()).toEqual([
        '/organization/base-teller/cash-allocations',
        '/organization/base-teller/denomination-catalog'
      ]);
      // Configured denominations at zero are valid inventory: no catalog guidance or link.
      create({
        ...zeroInventory,
        currencies: context.currencies.map((currency, i) => ({
          ...currency,
          denominations: zeroInventory.sourceInventory[i].denominations as never
        }))
      });
      expect(component.readiness).toBe('noInventory');
      expect(component.uncataloguedCurrencies).toBe('');
      expect(links()).toEqual(['/organization/base-teller/cash-allocations']);
      expect(component.canContinue).toBe(false);
    });

    it('does not claim empty inventory before checks are known', () => {
      service.checks.mockReturnValue(new Subject());
      create(zeroInventory);
      expect(component.readiness).toBeUndefined();
      service.checks.mockReturnValue(throwError(() => ({ status: 500 })));
      create(zeroInventory);
      expect(component.readiness).toBeUndefined();
      expect(component.error).toBe('cashPickup.unavailable');
    });

    it('allows a check-only pickup when no cash is available', () => {
      create(zeroInventory);
      expect(component.readiness).toBeUndefined();
      expect(component.canContinue).toBe(false);
      component.selected = [check];
      expect(component.canContinue).toBe(true);
      component.finish();
      expect(service.preview.mock.calls[0][0].currencies).toEqual([
        { currencyCode: 'AAA', cashDenominations: [], checks: [{ source: 'DEPOSIT', id: 7 }] }
      ]);
    });

    it('ignores a checks response that arrives after the source changed', () => {
      const first = new Subject<PickupCheck[]>();
      const later = new Subject<PickupCheck[]>();
      service.checks.mockReturnValueOnce(first).mockReturnValueOnce(later);
      create(twoSources);
      component.form.controls.cashierId.setValue(5);
      first.next([check]);
      expect(component.checks).toEqual([]);
      const secondCheck = { ...check, id: 8 };
      later.next([secondCheck]);
      expect(component.checks).toEqual([secondCheck]);
      expect(component.checksLoaded).toBe(true);
    });

    it('keeps Continue disabled until every prerequisite is met', () => {
      create(twoSources);
      component.rows[0].quantities.at(0).setValue(1);
      expect(component.canContinue).toBe(false);
      component.form.controls.destinationCashierId.setValue(6);
      expect(component.canContinue).toBe(false);
      component.form.controls.destinationCashierId.setValue(2);
      expect(component.canContinue).toBe(true);
    });

    it('cancels a pending checks request on refresh so its failure cannot restore a stale error', () => {
      const stale = new Subject<PickupCheck[]>();
      service.checks.mockReturnValueOnce(stale);
      create();
      expect(stale.observed).toBe(true);
      const reloaded = new Subject<PickupContext>();
      service.context.mockReturnValueOnce(reloaded);
      component.refresh();
      // Cancelled as soon as the reload starts, not only once the new context arrives.
      expect(stale.observed).toBe(false);
      stale.error({ status: 500 });
      expect(component.error).toBe('');
      reloaded.next(context);
      reloaded.complete();
      expect(component.error).toBe('');
      expect(component.checks).toEqual([check]);
    });

    it('never discards an unresolved pickup on refresh', () => {
      const pending = { request, preview };
      service.pendingPickup = pending;
      service.context.mockClear();
      component.error = 'cashPickup.retryHint';
      component.refresh();
      expect(service.context).not.toHaveBeenCalled();
      expect(service.pendingPickup).toBe(pending);
      expect(component.error).toBe('cashPickup.retryHint');
      service.pendingPickup = undefined;
    });
  });
});

describe('pickup authorization', () => {
  let component: PickupConfirmDialogComponent;
  let pending: Subject<PickupRecord>;
  let create: jest.Mock;
  let close: jest.Mock;
  beforeEach(() => {
    pending = new Subject();
    create = jest.fn(() => pending);
    close = jest.fn();
    TestBed.configureTestingModule({ providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } },
        FormBuilder,
        { provide: MAT_DIALOG_DATA, useValue: { request, preview } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: CashDrawerPickupService, useValue: { create } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ username: 'teller' }) } }
      ] });
    component = TestBed.runInInjectionContext(() => new PickupConfirmDialogComponent());
  });
  it('blocks new pickups but keeps an uncertain request recoverable with its original key', () => {
    component.data.blocked = () => true;
    component.form.setValue({ username: 'head', credential: 'transient-test-secret' });
    component.confirm();
    expect(create).not.toHaveBeenCalled();
    component.uncertain = true;
    component.confirm();
    expect(create).toHaveBeenCalledWith(request, 'head', 'transient-test-secret');
  });
  it('requires both authorization fields', () => {
    component.confirm();
    expect(create).not.toHaveBeenCalled();
    component.form.controls.username.setValue('head');
    component.confirm();
    expect(create).not.toHaveBeenCalled();
  });
  it('rejects the signed-in user before sending their password, and trims the username', () => {
    component.form.setValue({ username: ' teller ', credential: 'transient-test-secret' });
    component.confirm();
    expect(component.form.controls.username.hasError('selfAuthorization')).toBe(true);
    expect(create).not.toHaveBeenCalled();
    component.form.controls.username.setValue(' head ');
    component.confirm();
    expect(create).toHaveBeenCalledWith(request, 'head', 'transient-test-secret');
  });
  it('reports a missing authorization when closed before or after a refusal', () => {
    component.cancel();
    expect(close).toHaveBeenLastCalledWith('unauthorized');
    component.form.setValue({ username: 'head', credential: 'bad' });
    component.confirm();
    pending.error({ status: 403, error: { userMessageGlobalisationCode: 'authorization.invalid' } });
    component.cancel();
    expect(close).toHaveBeenLastCalledWith('unauthorized');
  });
  it('clears credentials immediately, prevents duplicate create and pending cancellation', () => {
    component.form.setValue({ username: 'head', credential: 'transient-test-secret' });
    component.confirm();
    component.confirm();
    component.cancel();
    expect(create).toHaveBeenCalledTimes(1);
    expect(component.form.controls.credential.value).toBe('');
    expect(close).not.toHaveBeenCalled();
    pending.next(completed);
    expect(close).toHaveBeenCalledWith(completed);
  });
  it('never stores or logs the authorization value', () => {
    const storage = jest.spyOn(Storage.prototype, 'setItem');
    const logs = [
      jest.spyOn(console, 'log'),
      jest.spyOn(console, 'error'),
      jest.spyOn(console, 'warn')
    ];
    component.form.setValue({ username: 'head', credential: 'transient-test-secret' });
    component.confirm();
    pending.next(completed);
    component.ngOnDestroy();
    expect(storage).not.toHaveBeenCalled();
    logs.forEach((log) => {
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    });
    storage.mockRestore();
    expect(component.form.controls.credential.value).toBe('');
    expect(component.data.request).not.toHaveProperty('authorizationCredential');
  });
  it('allows fresh authorization after invalid authorization without saving the password', () => {
    component.form.setValue({ username: 'head', credential: 'bad' });
    component.confirm();
    pending.error({ status: 400, error: { userMessageGlobalisationCode: 'authorization.invalid' } });
    expect(component.error).toBe('cashPickup.invalidAuthorization');
    expect(component.stale).toBe(false);
    expect(component.form.controls.credential.value).toBe('');
    create.mockReturnValue(of(completed));
    component.form.controls.credential.setValue('fresh');
    component.confirm();
    expect(create).toHaveBeenLastCalledWith(request, 'head', 'fresh');
  });
  it('retries an unknown outcome with the identical key and selection', () => {
    component.form.setValue({ username: 'head', credential: 'secret' });
    component.confirm();
    pending.error({ status: 0 });
    expect(component.uncertain).toBe(true);
    create.mockReturnValue(of(completed));
    component.form.controls.credential.setValue('new-secret');
    component.confirm();
    expect(create.mock.calls[0][0]).toBe(create.mock.calls[1][0]);
  });
  it('keeps an earlier unknown outcome locked when retry authorization fails', () => {
    component.form.setValue({ username: 'head', credential: 'secret' });
    component.confirm();
    pending.error({ status: 0 });
    create.mockReturnValue(
      throwError(() => ({ status: 400, error: { userMessageGlobalisationCode: 'authorization.invalid' } }))
    );
    component.form.controls.credential.setValue('bad-retry');
    component.confirm();
    component.cancel();
    expect(component.uncertain).toBe(true);
    expect(close).toHaveBeenCalledWith('pending');
  });

  it('preserves uncertain status when reopening and clears entered credentials on exit', () => {
    component.data.uncertain = true;
    const reopened = TestBed.runInInjectionContext(() => new PickupConfirmDialogComponent());
    expect(reopened.uncertain).toBe(true);
    reopened.form.setValue({ username: 'head', credential: 'never-retain' });
    reopened.cancel();
    expect(close).toHaveBeenCalledWith('pending');
    expect(reopened.form.controls.credential.value).toBe('');
    delete component.data.uncertain;
  });

  it('requires a new preview after a stale check or insufficient inventory', () => {
    component.form.setValue({ username: 'head', credential: 'secret' });
    component.confirm();
    pending.error({ status: 400, error: { userMessageGlobalisationCode: 'check.ineligible' } });
    expect(component.stale).toBe(true);
    component.form.controls.credential.setValue('secret');
    component.confirm();
    expect(create).toHaveBeenCalledTimes(1);
    component.cancel();
    expect(close).toHaveBeenCalledWith(undefined);
  });
});

describe('check selection dialog', () => {
  it('supports selecting and unselecting distinct source/id checks', () => {
    const close = jest.fn();
    const checks = [
      check,
      { ...check, source: 'OPENING' }
    ];
    TestBed.configureTestingModule({ providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } },
        FormBuilder,
        { provide: MAT_DIALOG_DATA, useValue: { checks, selected: [check], sourceName: 'Source' } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: CashDrawerPickupService, useValue: { decimalPlaces: {} } }
      ] });
    const component = TestBed.runInInjectionContext(() => new PickupChecksDialogComponent());
    expect(component.selections.value).toEqual([
      true,
      false
    ]);
    component.selections.at(0).setValue(false);
    component.selections.at(1).setValue(true);
    component.accept();
    expect(close).toHaveBeenCalledWith([checks[1]]);
  });
});

describe('safe pickup errors', () => {
  it.each([
    [
      'authorization.invalid',
      'invalidAuthorization'
    ],
    [
      'inventory.insufficient',
      'insufficient'
    ],
    [
      'check.duplicate',
      'staleChecks'
    ],
    [
      'destination.invalid',
      'invalidDestination'
    ],
    [
      'source.forbidden',
      'invalidSource'
    ],
    [
      'idempotency.conflict',
      'duplicate'
    ],
    [
      'catalog.invalid',
      'invalidCatalog'
    ],
    [
      'quantity.invalid',
      'invalidQuantity'
    ],
    [
      'selection.empty',
      'emptySelection'
    ]
  ])('maps %s', (code, label) => {
    expect(
      pickupError({
        status: 400,
        error: JSON.stringify({
          errors: [{ userMessageGlobalisationCode: code, developerMessage: 'SQL and credential must not appear' }]
        })
      })
    ).toBe('cashPickup.' + label);
  });
  it('uses safe messages for malformed bodies, conflicts, and forbidden requests', () => {
    expect(pickupError({ status: 500, error: '<Java exception>' })).toBe('cashPickup.unavailable');
    expect(pickupError({ status: 403 })).toBe('cashPickup.forbidden');
    expect(pickupError({ status: 409 })).toBe('cashPickup.conflict');
    expect(pickupError({ status: 0 })).toBe('cashPickup.network');
  });
  it('matches whole backend codes so unrelated codes never read as pickup validation errors', () => {
    const code = (userMessageGlobalisationCode: string) =>
      pickupError({ status: 404, error: { userMessageGlobalisationCode } });
    expect(code('error.msg.base.teller.pickup.source.forbidden')).toBe('cashPickup.invalidSource');
    expect(code('error.msg.resource.not.found')).toBe('cashPickup.unavailable');
    expect(code('error.msg.base.teller.pickup.inventory.overflow')).toBe('cashPickup.unavailable');
    expect(
      pickupError({ status: 403, error: { userMessageGlobalisationCode: 'error.msg.not.authorized.resource' } })
    ).toBe('cashPickup.forbidden');
  });
});

describe('pickup rendered screen', () => {
  const render = async (
    loaded: Observable<unknown>,
    permissions = ['ALL_FUNCTIONS'],
    staffId?: number,
    checks: Observable<PickupCheck[]> = of([check])
  ) => {
    TestBed.configureTestingModule({
      imports: [
        CashDrawerPickupComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: OrganizationService,
          useValue: { getOfficeProfile: (officeId: number) => of({ officeId, status: 'ACTIVE' }) }
        },
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: CashDrawerPickupService,
          useValue: { context: () => loaded, checks: () => checks, decimalPlaces: {} }
        },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions, staffId }) } }
      ]
    });
    const fixture = TestBed.createComponent(CashDrawerPickupComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };
  it('renders missing-source guidance with no drawer options or currency tables', async () => {
    const fixture = await render(of({ ...context, sourceCashiers: [], destinations: [] }));
    const screen = fixture.nativeElement as HTMLElement;
    const panel = screen.querySelector('[data-testid="pickup-readiness-noSource"]')!;
    expect(panel.textContent).toContain('cashPickup.readiness.noSource.title');
    expect(panel.textContent).toContain('cashPickup.readiness.noSource.guidance');
    // Fineract reports no staffId for this user, so the missing staff link is stated explicitly.
    expect(panel.textContent).toContain('cashPickup.readiness.noSource.noStaff');
    expect(panel.querySelector('[role="status"]')).not.toBeNull();
    expect(Array.from(panel.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([
      '/appusers',
      '/organization/tellers'
    ]);
    expect(screen.querySelectorAll('mat-table')).toHaveLength(0);
    expect(screen.querySelector('[data-testid="pickup-readiness-noDestination"]')).toBeNull();
  });
  it('does not claim a missing staff link for a staff-linked user', async () => {
    const fixture = await render(of({ ...context, sourceCashiers: [], destinations: [] }), ['ALL_FUNCTIONS'], 11);
    const panel = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="pickup-readiness-noSource"]')!;
    expect(panel.textContent).toContain('cashPickup.readiness.noSource.guidance');
    expect(panel.textContent).not.toContain('cashPickup.readiness.noSource.noStaff');
  });
  it('asks users without configuration permissions to contact an administrator', async () => {
    const fixture = await render(of({ ...context, destinations: [] }), ['READ_BASE_TELLER_CASH_DRAWER_PICKUP']);
    const panel = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="pickup-readiness-noDestination"]'
    )!;
    expect(panel.textContent).toContain('cashPickup.readiness.contactAdministrator');
    expect(panel.querySelectorAll('a')).toHaveLength(0);
  });
  it('renders a failed context as an alert with refresh, never as an empty form', async () => {
    const fixture = await render(throwError(() => ({ status: 500 })));
    const screen = fixture.nativeElement as HTMLElement;
    expect(screen.querySelector('[data-testid="pickup-context-error"] [role="alert"]')?.textContent).toContain(
      'cashPickup.readiness.contextUnavailable'
    );
    expect(screen.querySelector('form')).toBeNull();
    expect(screen.querySelector('[data-testid^="pickup-readiness-"]')).toBeNull();
  });
  it('renders backend source/destination, currency tables, availability, and quantity errors', async () => {
    const fixture = await render(of(context));
    const screen = fixture.nativeElement as HTMLElement;
    expect(screen.querySelector('[data-testid^="pickup-readiness-"]')).toBeNull();
    expect(screen.textContent).toContain('Source');
    expect(screen.textContent).toContain('Head');
    expect(screen.querySelectorAll('mat-table')).toHaveLength(2);
    expect(screen.querySelectorAll('mat-row')).toHaveLength(3);
    const input = screen.querySelector('[data-denomination="note"]') as HTMLInputElement;
    expect(input.max).toBe('4');
    expect(input.getAttribute('data-currency')).toBe('AAA');
    input.value = '5';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(fixture.componentInstance.canContinue).toBe(false);
    expect(screen.querySelector('mat-error')?.textContent).toContain('cashPickup.invalidQuantity');
  });
  const enterQuantity = (fixture: Awaited<ReturnType<typeof render>>) => {
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-denomination="note"]'
    ) as HTMLInputElement;
    input.value = '1';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const continueButton = (fixture: Awaited<ReturnType<typeof render>>) =>
    (fixture.nativeElement as HTMLElement).querySelector('button[type="submit"]') as HTMLButtonElement;
  it('keeps Continue disabled while checks load and enables it once they arrive', async () => {
    const checks = new Subject<PickupCheck[]>();
    const fixture = await render(of(context), ['ALL_FUNCTIONS'], undefined, checks);
    enterQuantity(fixture);
    expect(continueButton(fixture).disabled).toBe(true);
    checks.next([check]);
    checks.complete();
    fixture.detectChanges();
    expect(continueButton(fixture).disabled).toBe(false);
  });
  it('keeps Continue disabled when the context grants no create permission', async () => {
    const fixture = await render(of({ ...context, permissions: ['READ'] }));
    enterQuantity(fixture);
    expect(continueButton(fixture).disabled).toBe(true);
  });
});

describe('pickup amounts and authorization on screen', () => {
  const words = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  const line = (denominationId: string, type: string, value: string, availableQuantity: number) => ({
    denominationId,
    type,
    value,
    availableQuantity
  });
  /** Six decimals, as the database column and therefore the API return them. */
  const reported: PickupContext = {
    ...context,
    currencies: [
      { currencyCode: 'MXN', decimalPlaces: 2, denominations: [] },
      { currencyCode: 'USD', decimalPlaces: 2, denominations: [] },
      { currencyCode: 'JPY', decimalPlaces: 0, denominations: [] }
    ],
    sourceInventory: [
      {
        cashierId: 1,
        currencyCode: 'MXN',
        denominations: [
          line('mxn-1000', 'BANKNOTE', '1000.000000', 9000),
          line('mxn-05', 'COIN', '0.500000', 8)
        ]
      },
      { cashierId: 1, currencyCode: 'USD', denominations: [line('usd-025', 'COIN', '0.250000', 4)] },
      { cashierId: 1, currencyCode: 'JPY', denominations: [line('jpy-10000', 'BANKNOTE', '10000.000000', 2)] }
    ]
  };
  const record: PickupRecord = {
    ...preview,
    destinationName: 'Gamboa, Rodrigo',
    currencies: [
      {
        currencyCode: 'MXN',
        cash: '1000.000000',
        checks: 0,
        vouchers: 0,
        totalToCollect: '1000.000000',
        cashDenominations: [
          { denominationId: 'mxn-1000', type: 'BANKNOTE', value: '1000.000000', quantity: 1, amount: '1000.000000' }
        ],
        selectedChecks: [{ ...check, currencyCode: 'MXN', amount: '1234.500000' }]
      }
    ]
  };
  const create = jest.fn();
  const close = jest.fn();
  beforeEach(() => {
    create.mockReset();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        {
          provide: OrganizationService,
          useValue: { getOfficeProfile: (officeId: number) => of({ officeId, status: 'ACTIVE' }) }
        },
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: CashDrawerPickupService,
          useValue: { context: () => of(reported), checks: () => of([]), create, decimalPlaces: { MXN: 2 } }
        },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { request, preview: record } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ username: 'teller', permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });

  it('shows denominations, labels, amounts and totals with the decimals of each currency', () => {
    const fixture = TestBed.createComponent(CashDrawerPickupComponent);
    fixture.detectChanges();
    const screen = fixture.nativeElement as HTMLElement;
    const enter = (id: string, quantity: string) => {
      const input = screen.querySelector(`[data-denomination="${id}"]`) as HTMLInputElement;
      input.value = quantity;
      input.dispatchEvent(new Event('input'));
    };
    const rows = () =>
      Array.from(screen.querySelectorAll('mat-row')).map((row) => [
        words(row.querySelector('mat-cell')!),
        words(row.querySelector('mat-label')!),
        words(row.querySelector('mat-cell:last-child')!)
      ]);
    expect(rows()).toEqual([
      [
        '1,000.00',
        'Pickup Quantity · 1,000.00',
        'Amount: 0.00'
      ],
      [
        '0.50',
        'Pickup Quantity · 0.50',
        'Amount: 0.00'
      ],
      [
        '0.25',
        'Pickup Quantity · 0.25',
        'Amount: 0.00'
      ],
      [
        '10,000',
        'Pickup Quantity · 10,000',
        'Amount: 0'
      ]
    ]);
    enter('mxn-1000', '8999');
    enter('mxn-05', '3');
    fixture.detectChanges();
    expect(rows()[0][2]).toBe('Amount: 8,999,000.00');
    expect(words(screen.querySelector('.totals')!)).toBe(
      'Total Bills: 8,999,000.00 Total Coins: 1.50 Total Cash: 8,999,001.50 Total Checks: 0.00 Total To Collect: 8,999,001.50'
    );
    expect(screen.textContent).not.toContain('.000000');
  });

  it('formats the confirmation and the receipt without repeating the currency', () => {
    const fixture = TestBed.createComponent(PickupSummaryComponent);
    fixture.componentRef.setInput('record', record);
    fixture.detectChanges();
    const section = () => words((fixture.nativeElement as HTMLElement).querySelector('section')!);
    expect(section()).toBe('Currency: MXN Cash: 1,000.00 Checks: 0.00 Total To Collect: 1,000.00');
    fixture.componentRef.setInput('details', true);
    fixture.detectChanges();
    expect(section()).toContain('Denomination: 1,000.00 · Pickup Quantity: 1 · Amount: 1,000.00');
    expect(section()).toContain('check-ref · Client · 1,234.50');
    TestBed.inject(TranslateService).use('de-DE');
    fixture.detectChanges();
    expect(section()).toContain('1.234,50');
  });

  it('names the head teller who must authorize, and what to do after a refusal', () => {
    const fixture = TestBed.createComponent(PickupConfirmDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.nativeElement as HTMLElement;
    const confirm = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    const send = (failure: unknown) => {
      create.mockReturnValue(throwError(() => failure));
      fixture.componentInstance.form.setValue({ username: 'head', credential: 'secret' });
      fixture.detectChanges();
      expect(confirm.disabled).toBe(false);
      confirm.form!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    const rejected = 'Nothing was collected. Check the username and password. Only Gamboa, Rodrigo can authorize';
    expect(words(dialog)).toContain('The destination head teller (Gamboa, Rodrigo) must authorize every pickup');
    expect(words(dialog)).toContain("The head teller's own password");
    expect(confirm.disabled).toBe(true);
    const refusal = {
      status: 403,
      error: JSON.stringify({
        errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.pickup.authorization.invalid' }]
      })
    };
    send(refusal);
    expect(words(dialog.querySelector('[role="alert"]')!)).toContain(rejected);
    // Once an answer was lost, a refused retry no longer proves that nothing moved.
    send({ status: 0 });
    send(refusal);
    expect(words(dialog.querySelector('[role="alert"]')!)).toBe('Invalid Authorization');
    expect(words(dialog)).toContain('The outcome is unknown.');
  });
});
