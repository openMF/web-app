/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ChargesTabComponent } from './charges-tab.component';
import { environment } from 'environments/environment';

describe('Recurring Deposits ChargesTabComponent template', () => {
  /**
   * Renders the charges table in Spanish and returns the text of one charge cell.
   * @param penalty Whether the recurring deposit account charge is a penalty.
   * @param column The table column to read, Fee/Penalty by default.
   */
  async function renderInSpanish(penalty: boolean, column = 'feeOrPenalty'): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                recurringDepositsAccountData: {
                  status: { value: 'Closed' },
                  charges: [
                    {
                      id: 1,
                      name: 'Late Deposit Fee',
                      penalty,
                      isActive: true,
                      amountOutstanding: 0,
                      currency: { code: 'USD' },
                      chargeTimeType: { value: 'Specified due date' },
                      chargeCalculationType: { value: 'Flat' }
                    }
                  ]
                }
              })
            }
          }
        }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        catalogs: {
          Penalty: 'Penalización',
          Fee: 'Comisión',
          'Specified due date': 'Fecha de Vencimiento',
          Flat: 'Monto fijo'
        },
        inputs: { Unassigned: 'No asignado' }
      }
    });
    translate.use('es');

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector(`td.mat-column-${column}`).textContent.trim();
  }

  it('translates the fee type', async () => {
    expect(await renderInSpanish(false)).toBe('Comisión');
  });

  it('translates the penalty type', async () => {
    expect(await renderInSpanish(true)).toBe('Penalización');
  });

  it.each([
    { column: 'paymentDueAt', spanish: 'Fecha de Vencimiento', english: 'Specified due date' },
    { column: 'repeatsOn', spanish: 'No asignado', english: 'Unassigned' },
    { column: 'calculationType', spanish: 'Monto fijo', english: 'Flat' }
  ])('translates the $column value', async ({ column, spanish, english }) => {
    const text = await renderInSpanish(false, column);
    expect(text).toBe(spanish);
    expect(text).not.toContain(english);
  });
});

describe('Recurring Deposits ChargesTabComponent inactivate action', () => {
  let originalRbacEnabled: boolean;

  beforeEach(() => {
    originalRbacEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbacEnabled;
  });

  /**
   * Renders the charges table and returns the actions cell of its charge row.
   * @param chargeTimeType The charge time type of the recurring deposit account charge.
   * @param status The status of the recurring deposit account.
   * @param permissions The permissions of the logged in user.
   */
  async function renderActions(
    chargeTimeType: string,
    status = 'Active',
    permissions = ['ALL_FUNCTIONS']
  ): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                recurringDepositsAccountData: {
                  status: { value: status },
                  charges: [
                    {
                      id: 1,
                      name: 'Account Maintenance Fee',
                      penalty: false,
                      isActive: true,
                      amountOutstanding: 25,
                      currency: { code: 'USD' },
                      chargeTimeType: { value: chargeTimeType },
                      chargeCalculationType: { value: 'Flat' }
                    }
                  ]
                }
              })
            }
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('td.mat-column-actions');
  }

  it.each([
    'Monthly Fee',
    'Annual Fee',
    'Weekly Fee'
  ])('shows the inactivate button for a %s', async (chargeTimeType) => {
    const actions = await renderActions(chargeTimeType);
    expect(actions.querySelector('i.fa-ban')).not.toBeNull();
  });

  it('hides the inactivate button for a charge that is not recurring', async () => {
    const actions = await renderActions('Specified due date');
    expect(actions.querySelector('i.fa-ban')).toBeNull();
  });

  it('hides the inactivate button when the account is not active', async () => {
    const actions = await renderActions('Monthly Fee', 'Approved');
    expect(actions.querySelector('i.fa-ban')).toBeNull();
  });

  it('shows the inactivate button with only the inactivate permission', async () => {
    const actions = await renderActions('Monthly Fee', 'Active', ['INACTIVATE_SAVINGSACCOUNTCHARGE']);
    expect(actions.querySelector('i.fa-ban')).not.toBeNull();
  });

  it('hides the inactivate button without the inactivate permission', async () => {
    const actions = await renderActions('Monthly Fee', 'Active', ['READ_SAVINGSACCOUNT']);
    expect(actions.querySelector('i.fa-ban')).toBeNull();
  });
});

describe('Recurring Deposits ChargesTabComponent inactivate command', () => {
  /**
   * Clicks the inactivate button of a monthly fee row and returns the spies it uses.
   * @param dialogResult What the confirmation dialog returns when it is closed.
   */
  async function clickInactivate(
    dialogResult: any
  ): Promise<{ command: jest.Mock; navigateByUrl: jest.Mock; navigate: jest.Mock }> {
    const executeSavingsAccountChargesCommand = jest.fn().mockReturnValue(of({}));
    const navigateByUrl = jest.fn().mockResolvedValue(true);
    const navigate = jest.fn().mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: Router,
          useValue: {
            url: '/charges',
            navigateByUrl,
            navigate
          }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResult) }) } },
        { provide: SavingsService, useValue: { executeSavingsAccountChargesCommand } },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                recurringDepositsAccountData: {
                  id: 3,
                  clientId: 1,
                  status: { value: 'Active' },
                  charges: [
                    {
                      id: 10,
                      name: 'Account Maintenance Fee',
                      penalty: false,
                      isActive: true,
                      amountOutstanding: 25,
                      currency: { code: 'USD' },
                      chargeTimeType: { value: 'Monthly Fee' },
                      chargeCalculationType: { value: 'Flat' }
                    }
                  ]
                }
              })
            }
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('td.mat-column-actions i.fa-ban').closest('button').click();
    return { command: executeSavingsAccountChargesCommand, navigateByUrl, navigate };
  }

  it('sends the inactivate command and reloads the charges when the dialog is confirmed', async () => {
    const { command, navigateByUrl, navigate } = await clickInactivate({ confirm: true });
    expect(command).toHaveBeenCalledWith(3, 'inactivate', {}, 10);
    expect(navigateByUrl).toHaveBeenCalledWith('/clients/1/recurring-deposits-accounts', { skipLocationChange: true });
    expect(navigate).toHaveBeenCalledWith(['/charges']);
  });

  it.each([
    [
      'cancel',
      ''
    ],
    [
      'escape',
      undefined
    ]
  ])('sends no command when the dialog is closed with %s', async (_action, dialogResult) => {
    const { command, navigateByUrl, navigate } = await clickInactivate(dialogResult);
    expect(command).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('Recurring Deposits ChargesTabComponent with maker-checker', () => {
  const held = { commandId: 9, rollbackTransaction: true };
  let handle: jest.Mock;
  let navigateByUrl: jest.Mock;
  let navigate: jest.Mock;

  /**
   * Builds the component with dialogs that are confirmed at once.
   * @param response What Fineract answers to every charge command.
   */
  function createComponent(response: any): ChargesTabComponent {
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    navigateByUrl = jest.fn().mockResolvedValue(true);
    navigate = jest.fn();
    const confirmed = { confirm: true, delete: true, data: { value: { amount: 5, dueDate: new Date(2026, 11, 29) } } };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { parent: { data: of({ recurringDepositsAccountData: { id: 3, clientId: 1, charges: [] } }) } }
        },
        {
          provide: Router,
          useValue: { url: '/clients/1/recurring-deposits-accounts/3/charges', navigateByUrl, navigate }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(confirmed) }) } },
        {
          provide: SavingsService,
          useValue: {
            executeSavingsAccountChargesCommand: () => of(response),
            editSavingsAccountCharge: () => of(response),
            deleteSavingsAccountCharge: () => of(response)
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '29 December 2026' } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    return TestBed.runInInjectionContext(() => new ChargesTabComponent());
  }

  const commands: [
    string,
    (component: ChargesTabComponent) => void
  ][] = [
    [
      'Pay',
      (component) => component.payCharge(7)
    ],
    [
      'Waive',
      (component) => component.waiveCharge(7)
    ],
    [
      'Inactivate',
      (component) => component.inactivateCharge(7)
    ],
    [
      'Edit',
      (component) => component.editCharge({ id: 7, amount: 5 })
    ],
    [
      'Delete',
      (component) => component.deleteCharge(7)
    ]
  ];

  it.each(commands)('says that %s waits for approval and does not reload', (_name, run) => {
    run(createComponent(held));

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it.each(commands)('reloads after %s went through', async (_name, run) => {
    run(createComponent({ resourceId: 7 }));

    expect(navigateByUrl).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/clients/1/recurring-deposits-accounts', { skipLocationChange: true });
    await navigateByUrl.mock.results[0].value;
    expect(navigate).toHaveBeenCalledWith(['/clients/1/recurring-deposits-accounts/3/charges']);
  });
});

describe('ChargesTabComponent of a group', () => {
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
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ChargesTabComponent());

    (component as any).reload({});

    expect(navigateByUrl).toHaveBeenCalledWith('/groups/13/recurring-deposits-accounts', { skipLocationChange: true });
  });
});

interface DialogCloseResult {
  data?: { value: { amount: number; dueDate?: Date } };
  confirm?: boolean;
  delete?: boolean;
}

describe('Recurring Deposits ChargesTabComponent dialog dismiss handling', () => {
  let executeSavingsAccountChargesCommand: jest.Mock;
  let editSavingsAccountCharge: jest.Mock;
  let deleteSavingsAccountCharge: jest.Mock;
  let formatDate: jest.Mock;
  let navigateByUrl: jest.Mock;
  let navigate: jest.Mock;

  function createComponent(dialogResult: DialogCloseResult | undefined): ChargesTabComponent {
    executeSavingsAccountChargesCommand = jest.fn().mockReturnValue(of({ resourceId: 7 }));
    editSavingsAccountCharge = jest.fn().mockReturnValue(of({ resourceId: 7 }));
    deleteSavingsAccountCharge = jest.fn().mockReturnValue(of({ resourceId: 7 }));
    formatDate = jest.fn().mockReturnValue('29 December 2026');
    navigateByUrl = jest.fn().mockResolvedValue(true);
    navigate = jest.fn().mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { parent: { data: of({ recurringDepositsAccountData: { id: 3, clientId: 1, charges: [] } }) } }
        },
        {
          provide: Router,
          useValue: { url: '/clients/1/recurring-deposits-accounts/3/charges', navigateByUrl, navigate }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResult) }) } },
        {
          provide: SavingsService,
          useValue: {
            executeSavingsAccountChargesCommand,
            editSavingsAccountCharge,
            deleteSavingsAccountCharge
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn().mockReturnValue(false) } }
      ]
    });

    return TestBed.runInInjectionContext(() => new ChargesTabComponent());
  }

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  const actions: [
    string,
    (component: ChargesTabComponent) => void
  ][] = [
    [
      'payCharge',
      (component) => component.payCharge(7)
    ],
    [
      'waiveCharge',
      (component) => component.waiveCharge(7)
    ],
    [
      'inactivateCharge',
      (component) => component.inactivateCharge(7)
    ],
    [
      'editCharge',
      (component) => component.editCharge({ id: 7, amount: 50 })
    ],
    [
      'deleteCharge',
      (component) => component.deleteCharge(7)
    ]
  ];

  it.each(actions)('does not throw or call service when %s dialog is dismissed with undefined', (_name, run) => {
    jest.useFakeTimers();
    const component = createComponent(undefined);

    expect(() => {
      run(component);
      jest.runAllTimers();
    }).not.toThrow();
    expect(executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    expect(editSavingsAccountCharge).not.toHaveBeenCalled();
    expect(deleteSavingsAccountCharge).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('pays the charge when payCharge dialog is submitted', () => {
    const dueDate = new Date(2026, 11, 29);
    const component = createComponent({ data: { value: { amount: 100, dueDate } } });

    component.payCharge(7);

    expect(formatDate).toHaveBeenCalledWith(dueDate, 'dd MMMM yyyy');
    expect(executeSavingsAccountChargesCommand).toHaveBeenCalledWith(
      3,
      'paycharge',
      { amount: 100, dueDate: '29 December 2026', dateFormat: 'dd MMMM yyyy', locale: 'en' },
      7
    );
  });

  it('waives the charge when waiveCharge dialog is confirmed', () => {
    const component = createComponent({ confirm: true });

    component.waiveCharge(7);

    expect(executeSavingsAccountChargesCommand).toHaveBeenCalledWith(3, 'waive', {}, 7);
  });

  it('inactivates the charge when inactivateCharge dialog is confirmed', () => {
    const component = createComponent({ confirm: true });

    component.inactivateCharge(7);

    expect(executeSavingsAccountChargesCommand).toHaveBeenCalledWith(3, 'inactivate', {}, 7);
  });

  it('edits the charge when editCharge dialog is submitted', () => {
    const component = createComponent({ data: { value: { amount: 75 } } });

    component.editCharge({ id: 7, amount: 50 });

    expect(editSavingsAccountCharge).toHaveBeenCalledWith(
      3,
      { amount: 75, dateFormat: 'dd MMMM yyyy', locale: 'en' },
      7
    );
  });

  it('deletes the charge when deleteCharge dialog is confirmed', () => {
    const component = createComponent({ delete: true });

    component.deleteCharge(7);

    expect(deleteSavingsAccountCharge).toHaveBeenCalledWith(3, 7);
  });
});
