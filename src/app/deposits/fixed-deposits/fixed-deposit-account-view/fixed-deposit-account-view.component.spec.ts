/**
 * Copyright since 2025 Mifos Initiative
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
import { FixedDepositsService } from '../fixed-deposits.service';
import { FixedDepositAccountViewComponent } from './fixed-deposit-account-view.component';

describe('FixedDepositAccountViewComponent', () => {
  function componentFor(withHoldTax: boolean) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              fixedDepositsAccountData: {
                clientId: 1,
                status: { value: 'Active', id: 300 },
                currency: { code: 'USD' },
                taxGroup: { id: 1 },
                withHoldTax: withHoldTax
              },
              savingsDatatables: []
            })
          }
        },
        { provide: Router, useValue: { url: '/clients/1/fixed-deposits-accounts/2' } },
        { provide: FixedDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    return TestBed.runInInjectionContext(() => new FixedDepositAccountViewComponent());
  }

  it.each([
    [
      true,
      'Disable Withhold Tax'
    ],
    [
      false,
      'Enable Withhold Tax'
    ]
  ])('checks the withhold tax permission for %s', (withHoldTax, name) => {
    const component = componentFor(withHoldTax);

    component.setConditionalButtons();

    const option = component.buttonConfig.options.find((item) => item.name === name);
    // the page saves this through the savings account endpoint
    expect(option?.taskPermissionName).toBe('UPDATEWITHHOLDTAX_SAVINGSACCOUNT');
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  it('ignores a dismissed delete dialog without throwing', fakeAsync(() => {
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (err) => unhandledErrors.push(err);
    const deleteFixedDepositsAccount = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ fixedDepositsAccountData: { id: 2, clientId: 1, status: { id: 300 } }, savingsDatatables: [] })
          }
        },
        { provide: Router, useValue: { url: '/clients/1/fixed-deposits-accounts/2', navigate: jest.fn() } },
        { provide: FixedDepositsService, useValue: { deleteFixedDepositsAccount } },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new FixedDepositAccountViewComponent());

    (component as any).deleteFixedDepositsAccount();
    flush();

    expect(unhandledErrors).toEqual([]);
    expect(deleteFixedDepositsAccount).not.toHaveBeenCalled();
  }));
});

describe('FixedDepositAccountViewComponent notes tab', () => {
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
        FixedDepositAccountViewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              fixedDepositsAccountData: {
                accountNo: '000000001',
                clientAccountNo: '000000001',
                clientId: 1,
                clientName: 'Test Client',
                depositAmount: 1600,
                depositProductName: 'Test Fixed Deposit',
                currency: { code: 'USD' },
                status: { id: 300, code: 'savingsAccountStatusType.active', value: 'Active' },
                summary: { accountBalance: 100 },
                taxGroup: { id: 1 },
                withHoldTax: false
              },
              savingsDatatables: []
            })
          }
        },
        { provide: FixedDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faBars);
    const fixture = TestBed.createComponent(FixedDepositAccountViewComponent);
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

  it('shows the acquisition status tab once, only with every permission of the acquisition board', async () => {
    const permissions = [
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT',
      'READ_ENROLLMENT_STATUS'
    ];
    expect((await renderTabs(permissions)).filter((tab) => tab === 'acquisition.title')).toHaveLength(1);
    for (const missing of permissions) {
      expect(await renderTabs(permissions.filter((permission) => permission !== missing))).not.toContain(
        'acquisition.title'
      );
    }
  });
});

describe('FixedDepositAccountViewComponent dialog actions', () => {
  let component: FixedDepositAccountViewComponent;
  let dialogOpenMock: jest.Mock;
  let executeFixedDepositsAccountCommandMock: jest.Mock;
  let executeSavingsAccountUpdateCommandMock: jest.Mock;
  let navigateByUrlMock: jest.Mock;
  let navigateMock: jest.Mock;

  beforeEach(() => {
    dialogOpenMock = jest.fn();
    executeFixedDepositsAccountCommandMock = jest.fn(() => of({}));
    executeSavingsAccountUpdateCommandMock = jest.fn(() => of({}));
    navigateByUrlMock = jest.fn(() => Promise.resolve(true));
    navigateMock = jest.fn(() => Promise.resolve(true));

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              fixedDepositsAccountData: {
                id: 2,
                clientId: 1,
                status: { value: 'Active', id: 300 },
                currency: { code: 'USD' }
              },
              savingsDatatables: []
            })
          }
        },
        {
          provide: Router,
          useValue: {
            url: '/clients/1/fixed-deposits-accounts/2',
            navigateByUrl: navigateByUrlMock,
            navigate: navigateMock
          }
        },
        {
          provide: FixedDepositsService,
          useValue: {
            executeFixedDepositsAccountCommand: executeFixedDepositsAccountCommandMock
          }
        },
        {
          provide: SavingsService,
          useValue: {
            executeSavingsAccountUpdateCommand: executeSavingsAccountUpdateCommandMock
          }
        },
        { provide: MatDialog, useValue: { open: dialogOpenMock } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });

    component = TestBed.runInInjectionContext(() => new FixedDepositAccountViewComponent());
  });

  afterEach(() => {
    config.onUnhandledError = null;
    jest.clearAllMocks();
  });

  it.each<[
      string,
      unknown
    ]>([
    [
      'Calculate Interest',
      undefined
    ],
    [
      'Post Interest',
      undefined
    ],
    [
      'Enable Withhold Tax',
      undefined
    ],
    [
      'Disable Withhold Tax',
      undefined
    ],
    [
      'Calculate Interest',
      null
    ],
    [
      'Post Interest',
      null
    ],
    [
      'Enable Withhold Tax',
      null
    ],
    [
      'Disable Withhold Tax',
      null
    ]
  ])('ignores %s dialog dismissed with %s without throwing or calling services', (action, dialogResult) => {
    fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      dialogOpenMock.mockReturnValue({ afterClosed: () => of(dialogResult) });

      component.doAction(action);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(executeFixedDepositsAccountCommandMock).not.toHaveBeenCalled();
      expect(executeSavingsAccountUpdateCommandMock).not.toHaveBeenCalled();
      expect(navigateByUrlMock).not.toHaveBeenCalled();
    })();
  });

  it.each<[
      string,
      string
    ]>([
    [
      'Calculate Interest',
      'calculateInterest'
    ],
    [
      'Post Interest',
      'postInterest'
    ]
  ])('executes %s command and reloads when dialog is confirmed', (action, command) => {
    fakeAsync(() => {
      dialogOpenMock.mockReturnValue({ afterClosed: () => of({ confirm: true }) });

      component.doAction(action);
      flush();

      expect(executeFixedDepositsAccountCommandMock).toHaveBeenCalledWith(2, command, {});
      expect(navigateByUrlMock).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      expect(navigateMock).toHaveBeenCalledWith(['/clients/1/fixed-deposits-accounts/2']);
    })();
  });

  it.each<[
      string,
      boolean
    ]>([
    [
      'Enable Withhold Tax',
      true
    ],
    [
      'Disable Withhold Tax',
      false
    ]
  ])('executes %s command and reloads when dialog is confirmed', (action, withHoldTax) => {
    fakeAsync(() => {
      dialogOpenMock.mockReturnValue({ afterClosed: () => of({ confirm: true }) });

      component.doAction(action);
      flush();

      expect(executeSavingsAccountUpdateCommandMock).toHaveBeenCalledWith(2, 'updateWithHoldTax', {
        withHoldTax
      });
      expect(navigateByUrlMock).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      expect(navigateMock).toHaveBeenCalledWith(['/clients/1/fixed-deposits-accounts/2']);
    })();
  });
});

describe('FixedDepositAccountViewComponent of a group', () => {
  it('reloads through the page of the group', () => {
    const navigateByUrl = jest.fn(() => Promise.resolve(true));
    const account = { groupId: 13, status: { id: 300, value: 'Active' }, charges: [] as unknown[] };
    const data = of({ fixedDepositsAccountData: account, savingsDatatables: [] });
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data, parent: { data } } },
        {
          provide: Router,
          useValue: { url: '/groups/13/fixed-deposits-accounts/2', navigateByUrl, navigate: jest.fn() }
        },
        { provide: FixedDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new FixedDepositAccountViewComponent());

    (component as any).reload({});

    expect(navigateByUrl).toHaveBeenCalledWith('/groups/13/fixed-deposits-accounts', { skipLocationChange: true });
  });
});
