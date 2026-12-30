/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { config, of } from 'rxjs';

import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faBars } from '@fortawesome/free-solid-svg-icons';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';

import { SavingsService } from 'app/savings/savings.service';
import { RecurringDepositsService } from '../recurring-deposits.service';
import { RecurringDepositsAccountViewComponent } from './recurring-deposits-account-view.component';

describe('RecurringDepositsAccountViewComponent', () => {
  it.each([
    'Active',
    'Matured'
  ])(
    'does not offer Apply Annual Fees on a %s account, which Fineract has no recurring deposit command for',
    (status) => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({
                recurringDepositsAccountData: {
                  clientId: 1,
                  status: { value: status },
                  charges: [{ name: 'Annual fee - INR' }]
                },
                savingsDatatables: []
              })
            }
          },
          { provide: Router, useValue: { url: '/clients/1/recurring-deposits-accounts/2' } },
          { provide: RecurringDepositsService, useValue: {} },
          { provide: SavingsService, useValue: {} },
          { provide: MatDialog, useValue: {} },
          { provide: TranslateService, useValue: { instant: (key: string) => key } }
        ]
      });
      const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

      component.setConditionalButtons();

      expect(component.buttonConfig.options.map((option) => option.name)).not.toContain('Apply Annual Fees');
    }
  );

  afterEach(() => {
    config.onUnhandledError = null;
  });

  it('ignores a dismissed delete dialog without throwing', fakeAsync(() => {
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (err) => unhandledErrors.push(err);
    const deleteRecurringDepositsAccount = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              recurringDepositsAccountData: { id: 2, clientId: 1, status: { id: 300 } },
              savingsDatatables: []
            })
          }
        },
        { provide: Router, useValue: { url: '/clients/1/recurring-deposits-accounts/2', navigate: jest.fn() } },
        { provide: RecurringDepositsService, useValue: { deleteRecurringDepositsAccount } },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

    (component as any).deleteRecurringDepositsAccount();
    flush();

    expect(unhandledErrors).toEqual([]);
    expect(deleteRecurringDepositsAccount).not.toHaveBeenCalled();
  }));

  it.each([
    'calculateInterest',
    'postInterest',
    'enableWithHoldTax',
    'disableWithHoldTax'
  ])('ignores a dismissed %s confirmation dialog without throwing', (method) =>
    fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      const executeRecurringDepositsAccountCommand = jest.fn(() => of({}));
      const executeSavingsAccountUpdateCommand = jest.fn(() => of({}));
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({
                recurringDepositsAccountData: { id: 2, clientId: 1, status: { id: 300 } },
                savingsDatatables: []
              })
            }
          },
          { provide: Router, useValue: { url: '/clients/1/recurring-deposits-accounts/2', navigate: jest.fn() } },
          { provide: RecurringDepositsService, useValue: { executeRecurringDepositsAccountCommand } },
          { provide: SavingsService, useValue: { executeSavingsAccountUpdateCommand } },
          { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) } },
          { provide: TranslateService, useValue: { instant: (key: string) => key } }
        ]
      });
      const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

      (component as any)[method]();
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(executeRecurringDepositsAccountCommand).not.toHaveBeenCalled();
      expect(executeSavingsAccountUpdateCommand).not.toHaveBeenCalled();
    })()
  );

  it.each([
    { method: 'calculateInterest', service: 'rd', command: 'calculateInterest', payload: {} },
    { method: 'postInterest', service: 'rd', command: 'postInterest', payload: {} },
    { method: 'enableWithHoldTax', service: 'savings', command: 'updateWithHoldTax', payload: { withHoldTax: true } },
    { method: 'disableWithHoldTax', service: 'savings', command: 'updateWithHoldTax', payload: { withHoldTax: false } }
  ])('executes $method when confirmed', ({ method, service, command, payload }) => {
    const executeRecurringDepositsAccountCommand = jest.fn(() => of({}));
    const executeSavingsAccountUpdateCommand = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              recurringDepositsAccountData: { id: 2, clientId: 1, status: { id: 300 } },
              savingsDatatables: []
            })
          }
        },
        {
          provide: Router,
          useValue: {
            url: '/clients/1/recurring-deposits-accounts/2',
            navigateByUrl: jest.fn(() => Promise.resolve(true)),
            navigate: jest.fn()
          }
        },
        { provide: RecurringDepositsService, useValue: { executeRecurringDepositsAccountCommand } },
        { provide: SavingsService, useValue: { executeSavingsAccountUpdateCommand } },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of({ confirm: true }) })) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

    (component as any)[method]();

    if (service === 'rd') {
      expect(executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(2, command, payload);
      expect(executeSavingsAccountUpdateCommand).not.toHaveBeenCalled();
    } else {
      expect(executeSavingsAccountUpdateCommand).toHaveBeenCalledWith(2, command, payload);
      expect(executeRecurringDepositsAccountCommand).not.toHaveBeenCalled();
    }
  });
});

describe('RecurringDepositsAccountViewComponent notes tab', () => {
  let originalRbacEnabled: boolean;

  beforeEach(() => {
    originalRbacEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbacEnabled;
  });

  async function renderTabs(permissions: string[]): Promise<string[]> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        RecurringDepositsAccountViewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              recurringDepositsAccountData: {
                accountNo: '000000003',
                clientAccountNo: '000000001',
                clientId: 1,
                clientName: 'Test Client',
                depositAmount: 1600,
                depositPeriod: 12,
                depositProductName: 'Test Recurring Deposit',
                currency: { code: 'USD' },
                status: { id: 300, code: 'savingsAccountStatusType.active', value: 'Active' },
                summary: { accountBalance: 100 },
                charges: []
              },
              savingsDatatables: []
            })
          }
        },
        { provide: RecurringDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faBars);
    const fixture = TestBed.createComponent(RecurringDepositsAccountViewComponent);
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll('nav a') as NodeListOf<HTMLElement>).map((link) =>
      link.textContent.trim()
    );
  }

  it('shows the notes tab to a user who can read savings notes', async () => {
    expect(await renderTabs(['READ_SAVINGNOTE'])).toContain('labels.inputs.Notes');
  });

  it('hides the notes tab from a user who can not read savings notes', async () => {
    expect(await renderTabs(['READ_SAVINGSACCOUNT'])).not.toContain('labels.inputs.Notes');
  });
});

describe('RecurringDepositsAccountViewComponent of a group', () => {
  it('reloads through the page of the group', () => {
    const navigateByUrl = jest.fn(() => Promise.resolve(true));
    const account = { groupId: 13, status: { id: 300, value: 'Active' }, charges: [] as unknown[] };
    const data = of({ recurringDepositsAccountData: account, savingsDatatables: [] });
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data, parent: { data } } },
        {
          provide: Router,
          useValue: { url: '/groups/13/recurring-deposits-accounts/2', navigateByUrl, navigate: jest.fn() }
        },
        { provide: RecurringDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

    (component as any).reload({});

    expect(navigateByUrl).toHaveBeenCalledWith('/groups/13/recurring-deposits-accounts', { skipLocationChange: true });
  });

  it('offers the actions of an active account', () => {
    const account = { groupId: 13, status: { id: 300, value: 'Active' }, taxGroup: { id: 1 }, withHoldTax: true };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ recurringDepositsAccountData: account, savingsDatatables: [] }) }
        },
        { provide: Router, useValue: { url: '/groups/13/recurring-deposits-accounts/2' } },
        { provide: RecurringDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

    component.setConditionalButtons();

    expect(component.entityType).toBe('Group');
    expect(component.buttonConfig.singleButtons.map((button) => button.name)).toContain('Close');
    expect(component.buttonConfig.options.map((option) => option.name)).toContain('Disable Withhold Tax');
  });
});
