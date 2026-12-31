/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { ClientSavingsAccount, ClientsService } from 'app/clients/clients.service';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { ClientPayChargesComponent } from './client-pay-charges.component';

/** An account that can pay a USD charge, unless a field says otherwise. */
function savingsAccount(id: number, fields: Partial<ClientSavingsAccount> = {}): ClientSavingsAccount {
  return {
    id,
    accountNo: `00000000${id}`,
    productName: 'Basic Savings',
    currency: { code: 'USD' },
    accountBalance: 100,
    availableBalance: 80,
    status: { active: true },
    subStatus: { block: false, blockDebit: false },
    depositType: { id: 100 },
    ...fields
  };
}

describe('ClientPayChargesComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 20);

  function createComponent(overrides?: {
    transactionData?: object;
    clientsService?: Partial<ClientsService>;
    router?: Partial<Router>;
    cdr?: { markForCheck: jest.Mock };
    savingsAccounts?: ClientSavingsAccount[];
  }) {
    const clientsService = {
      payClientCharge: jest.fn().mockReturnValue(of({ resourceId: 1 })),
      getClientSavingsAccounts: jest.fn().mockReturnValue(of(overrides?.savingsAccounts ?? [])),
      ...overrides?.clientsService
    };
    const router = {
      navigate: jest.fn(),
      ...overrides?.router
    };
    const route = {
      data: of({
        transactionData: overrides?.transactionData ?? {
          clientId: 2,
          id: 1,
          amount: 5,
          amountOutstanding: 5,
          currency: { code: 'USD' }
        }
      })
    };
    const cdr = overrides?.cdr ?? { markForCheck: jest.fn() };
    const pendingApproval = { notify: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ClientsService, useValue: clientsService },
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: Dates, useValue: { formatDate: jest.fn().mockReturnValue('20 October 2026') } },
        { provide: SettingsService, useValue: { businessDate, language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ChangeDetectorRef, useValue: cdr },
        { provide: AlertService, useValue: { alert: jest.fn() } }
      ]
    });
    jest.spyOn(TestBed.inject(PendingApprovalService), 'notify').mockImplementation(pendingApproval.notify);
    const component = TestBed.runInInjectionContext(() => new ClientPayChargesComponent());
    component.ngOnInit();
    return { component, clientsService, router, route, cdr, pendingApproval };
  }

  it('starts the payment on the business date, the latest date Fineract accepts', () => {
    const { component } = createComponent();

    expect(component.transactionForm.value.transactionDate).toBe(businessDate);
    expect(component.maxDate).toBe(businessDate);
  });

  it('suggests what is still owed after a partial payment, not the whole fee', () => {
    const { component } = createComponent({
      transactionData: { clientId: 2, id: 1, amount: 100, amountPaid: 40, amountOutstanding: 60 }
    });

    expect(component.transactionForm.value.amount).toBe(60);
  });

  it('marks the form invalid when amount is 0 or negative and allows small positive decimals', () => {
    const { component } = createComponent();

    component.transactionForm.controls['amount'].setValue(0);
    expect(component.transactionForm.invalid).toBe(true);
    expect(component.transactionForm.controls['amount'].hasError('positiveAmount')).toBe(true);

    component.transactionForm.controls['amount'].setValue(-10);
    expect(component.transactionForm.invalid).toBe(true);
    expect(component.transactionForm.controls['amount'].hasError('positiveAmount')).toBe(true);

    component.transactionForm.controls['amount'].setValue(0.005);
    expect(component.transactionForm.valid).toBe(true);
  });

  it('prevents duplicate calls while isSubmitting is true', () => {
    const pending$ = new Subject<any>();
    const payClientCharge = jest.fn().mockReturnValue(pending$);
    const { component } = createComponent({ clientsService: { payClientCharge } });

    component.submit();
    expect(component.isSubmitting).toBe(true);
    component.submit();

    expect(payClientCharge).toHaveBeenCalledTimes(1);
  });

  it('resets isSubmitting and marks for check on API error', () => {
    const payClientCharge = jest
      .fn()
      .mockReturnValue(throwError(() => ({ error: { defaultUserMessage: 'Payment rejected' } })));
    const { component, cdr } = createComponent({ clientsService: { payClientCharge } });

    component.submit();

    expect(component.isSubmitting).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it('navigates back to general on successful submit', () => {
    const { component, router, route } = createComponent();

    component.submit();

    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../../..',
        'general'
      ],
      { relativeTo: route }
    );
  });

  it('goes to the general tab and reports a payment held for approval', () => {
    const payClientCharge = jest.fn().mockReturnValue(of({ commandId: 7, rollbackTransaction: true }));
    const { component, router, route, pendingApproval } = createComponent({ clientsService: { payClientCharge } });

    component.submit();

    expect(pendingApproval.notify).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../../..',
        'general'
      ],
      { relativeTo: route }
    );
  });

  it('does not report a payment that ran as held for approval', () => {
    const { component, pendingApproval } = createComponent();

    component.submit();

    expect(pendingApproval.notify).not.toHaveBeenCalled();
  });

  describe('pay from savings', () => {
    const cashPayload = { amount: 5, transactionDate: '20 October 2026', dateFormat: 'dd MMMM yyyy', locale: 'en' };

    it('sends only the amount and date, and requests no accounts, when the charge is not paid from savings', () => {
      const { component, clientsService } = createComponent({ savingsAccounts: [savingsAccount(1)] });

      component.submit();

      expect(clientsService.payClientCharge).toHaveBeenCalledWith(2, 1, cashPayload);
      expect(clientsService.getClientSavingsAccounts).not.toHaveBeenCalled();
    });

    it('sends the chosen account without the checkbox value', () => {
      const { component, clientsService } = createComponent({
        savingsAccounts: [
          savingsAccount(1),
          savingsAccount(2)
        ]
      });

      component.transactionForm.controls.payFromSavings.setValue(true);
      expect(clientsService.getClientSavingsAccounts).toHaveBeenCalledWith(2);
      component.transactionForm.controls.savingsAccountId.setValue(2);
      component.submit();

      expect(clientsService.payClientCharge).toHaveBeenCalledWith(2, 1, { ...cashPayload, savingsAccountId: 2 });
    });

    it('leaves the account out again when the checkbox is cleared', () => {
      const { component, clientsService } = createComponent({ savingsAccounts: [savingsAccount(1)] });

      component.transactionForm.controls.payFromSavings.setValue(true);
      component.transactionForm.controls.payFromSavings.setValue(false);
      component.submit();

      expect(clientsService.payClientCharge).toHaveBeenCalledWith(2, 1, cashPayload);
    });

    it('offers only active, unblocked savings accounts in the currency of the charge', () => {
      const { component } = createComponent({
        savingsAccounts: [
          savingsAccount(1),
          savingsAccount(2, { currency: { code: 'EUR' } }),
          savingsAccount(3, { status: { active: false } }),
          savingsAccount(4, { depositType: { id: 200 } }),
          savingsAccount(5, { depositType: { id: 300 } }),
          savingsAccount(6, { subStatus: { block: true } }),
          savingsAccount(7, { subStatus: { blockDebit: true } }),
          savingsAccount(8)
        ]
      });

      component.transactionForm.controls.payFromSavings.setValue(true);

      expect(component.savingsAccounts?.map((account) => account.id)).toEqual([
        1,
        8
      ]);
      expect(component.transactionForm.value.savingsAccountId).toBeNull();
      expect(component.transactionForm.invalid).toBe(true);
    });

    it('selects the account when it is the only one', () => {
      const { component } = createComponent({ savingsAccounts: [savingsAccount(1)] });

      component.transactionForm.controls.payFromSavings.setValue(true);

      expect(component.transactionForm.value.savingsAccountId).toBe(1);
      expect(component.transactionForm.valid).toBe(true);
    });

    it('ignores the answer to an earlier request once the accounts are requested again', () => {
      const firstRequest = new Subject<ClientSavingsAccount[]>();
      const accounts = [
        savingsAccount(1),
        savingsAccount(2)
      ];
      const getClientSavingsAccounts = jest.fn().mockReturnValueOnce(firstRequest).mockReturnValueOnce(of(accounts));
      const { component } = createComponent({ clientsService: { getClientSavingsAccounts } });
      const { payFromSavings, savingsAccountId } = component.transactionForm.controls;

      payFromSavings.setValue(true);
      payFromSavings.setValue(false);
      expect(firstRequest.observed).toBe(false);
      payFromSavings.setValue(true);
      savingsAccountId.setValue(2);
      firstRequest.next([savingsAccount(1)]);

      expect(component.savingsAccounts).toEqual(accounts);
      expect(savingsAccountId.value).toBe(2);
    });

    it('never falls back to a cash payment when no account can pay', () => {
      const { component, clientsService } = createComponent({ savingsAccounts: [] });

      component.transactionForm.controls.payFromSavings.setValue(true);
      component.submit();

      expect(component.savingsAccounts).toEqual([]);
      expect(clientsService.payClientCharge).not.toHaveBeenCalled();
    });

    it('blocks the payment when the accounts cannot be loaded, and can retry', () => {
      const getClientSavingsAccounts = jest
        .fn()
        .mockReturnValueOnce(throwError(() => ({ status: 500 })))
        .mockReturnValueOnce(of([savingsAccount(1)]));
      const { component, clientsService } = createComponent({ clientsService: { getClientSavingsAccounts } });

      component.transactionForm.controls.payFromSavings.setValue(true);
      component.submit();
      expect(component.savingsAccountsLoadFailed).toBe(true);
      expect(clientsService.payClientCharge).not.toHaveBeenCalled();

      component.loadSavingsAccounts();
      expect(component.savingsAccountsLoadFailed).toBe(false);
      expect(component.transactionForm.value.savingsAccountId).toBe(1);
    });

    it('keeps the form and the account when Fineract rejects the payment', () => {
      const payClientCharge = jest.fn().mockReturnValue(throwError(() => ({ status: 403 })));
      const { component, router } = createComponent({
        savingsAccounts: [savingsAccount(1)],
        clientsService: { payClientCharge }
      });

      component.transactionForm.controls.payFromSavings.setValue(true);
      component.submit();

      expect(component.isSubmitting).toBe(false);
      expect(component.transactionForm.value.savingsAccountId).toBe(1);
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });
});

describe('ClientPayChargesComponent template', () => {
  let rbacWasEnabled: boolean;

  beforeEach(() => {
    rbacWasEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  /** Renders the real form for a user who holds exactly these permissions. */
  function render(permissions: string[], accounts$: Observable<ClientSavingsAccount[]> = of([])) {
    TestBed.configureTestingModule({
      imports: [
        ClientPayChargesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: ClientsService, useValue: { getClientSavingsAccounts: () => accounts$ } },
        { provide: Dates, useValue: {} },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 9, 20), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        {
          provide: ActivatedRoute,
          useValue: { data: of({ transactionData: { clientId: 2, id: 1, currency: { code: 'USD' } } }) }
        }
      ]
    });
    const fixture = TestBed.createComponent(ClientPayChargesComponent);
    fixture.detectChanges();
    return fixture;
  }

  function payFromSavings(accounts$: Observable<ClientSavingsAccount[]>): HTMLElement {
    const fixture = render(['WITHDRAWAL_SAVINGSACCOUNT'], accounts$);
    fixture.nativeElement.querySelector('mat-checkbox input').click();
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('offers Pay from savings only to users who may withdraw from savings', () => {
    expect(render(['PAY_CLIENTCHARGE']).nativeElement.querySelector('mat-checkbox')).toBeNull();
    TestBed.resetTestingModule();
    expect(render(['WITHDRAWAL_SAVINGSACCOUNT']).nativeElement.querySelector('mat-checkbox')).not.toBeNull();
  });

  it('shows the account with its available balance', async () => {
    const fixture = render(['WITHDRAWAL_SAVINGSACCOUNT'], of([savingsAccount(1)]));
    fixture.nativeElement.querySelector('mat-checkbox input').click();
    fixture.detectChanges();
    // The select shows its first value only after a microtask.
    await fixture.whenStable();
    fixture.detectChanges();
    const text = fixture.nativeElement.querySelector('mat-select').textContent;

    expect(text).toContain('000000001 - Basic Savings');
    expect(text).toContain('$80.00');
  });

  it('says when no account can pay the charge', () => {
    const element = payFromSavings(of([]));

    expect(element.textContent).toContain('labels.text.No savings account can pay this charge');
    expect(element.querySelector('mat-select')).toBeNull();
  });

  it('says when the accounts could not be loaded and offers a retry', () => {
    const element = payFromSavings(throwError(() => ({ status: 500 })));

    expect(element.textContent).toContain('labels.text.Savings accounts could not be loaded');
    expect(element.textContent).toContain('labels.buttons.Retry');
  });
});
