/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { DecimalPipe } from '@angular/common';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ClientsService } from 'app/clients/clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AlertService } from 'app/core/alert/alert.service';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { defer, Observable, of, Subject, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsTransactionGeneralTabComponent } from './savings-transaction-general-tab.component';

describe('SavingsTransactionGeneralTabComponent', () => {
  /** Opens the general tab for the given savings transaction. */
  const createComponent = (
    transaction: any,
    savingsAccountData: any = { status: { active: true } },
    stubs: { savingsService?: any; router?: any; dialog?: any; alertService?: any } = {}
  ) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SavingsService, useValue: stubs.savingsService ?? {} },
        { provide: ClientsService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: (): null => null } },
        {
          provide: Dates,
          useValue: { parseDate: (value: any) => new Date(value), formatDate: () => '10 December 2026' }
        },
        { provide: Router, useValue: stubs.router ?? {} },
        { provide: MatDialog, useValue: stubs.dialog ?? {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: AlertService, useValue: stubs.alertService ?? { alert: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountTransaction: transaction }),
            parent: { snapshot: { params: { savingAccountId: '214' }, data: { savingsAccountData } } }
          }
        }
      ]
    });
    return TestBed.runInInjectionContext(() => new SavingsTransactionGeneralTabComponent());
  };

  it('offers Undo on a deposit', () => {
    expect(createComponent({ reversed: false, transactionType: { deposit: true } }).allowUndo()).toBe(true);
  });

  it('does not offer Undo on an amount on hold', () => {
    expect(createComponent({ reversed: false, transactionType: { amountHold: true } }).allowUndo()).toBe(false);
  });

  it('does not offer Undo on the release of an amount on hold', () => {
    expect(createComponent({ reversed: false, transactionType: { amountRelease: true } }).allowUndo()).toBe(false);
  });

  it('offers Release Amount on an amount on hold that is not released', () => {
    const hold = { reversed: false, releaseTransactionId: 0, transactionType: { amountHold: true } };
    expect(createComponent(hold).allowRelease()).toBe(true);
  });

  it('does not offer Release Amount on an amount on hold that is already released', () => {
    const hold = { reversed: false, releaseTransactionId: 21, transactionType: { amountHold: true } };
    expect(createComponent(hold).allowRelease()).toBe(false);
  });

  it('offers Release Amount on an amount on hold that was undone, because its money is still held', () => {
    const hold = { reversed: true, releaseTransactionId: 0, transactionType: { amountHold: true } };
    expect(createComponent(hold).allowRelease()).toBe(true);
  });

  it('does not offer Release Amount on an undone hold that was released later', () => {
    const hold = { reversed: true, releaseTransactionId: 50, transactionType: { amountHold: true } };
    expect(createComponent(hold).allowRelease()).toBe(false);
  });

  it('does not offer Release Amount on the copy of a hold that Fineract adds for a reverse', () => {
    const copy = { reversed: false, isReversal: true, releaseTransactionId: 0, transactionType: { amountHold: true } };
    expect(createComponent(copy).allowRelease()).toBe(false);
  });

  it('does not offer Release Amount on other transactions', () => {
    const deposit = { reversed: false, releaseTransactionId: 0, transactionType: { deposit: true } };
    expect(createComponent(deposit).allowRelease()).toBe(false);
  });

  it('allows editing a deposit', () => {
    expect(createComponent({ reversed: false, transactionType: { deposit: true } }).allowEdit()).toBe(true);
  });

  it('allows editing a withdrawal', () => {
    expect(createComponent({ reversed: false, transactionType: { withdrawal: true } }).allowEdit()).toBe(true);
  });

  it('does not allow editing a reversed transaction', () => {
    expect(createComponent({ reversed: true, transactionType: { deposit: true } }).allowEdit()).toBe(false);
  });

  it('does not allow editing a transfer', () => {
    const transfer = { reversed: false, transfer: { id: 1 }, transactionType: { withdrawal: true } };
    expect(createComponent(transfer).allowEdit()).toBe(false);
  });

  it('does not allow editing an interest posting', () => {
    expect(createComponent({ reversed: false, transactionType: { interestPosting: true } }).allowEdit()).toBe(false);
  });

  it('does not allow editing when the savings account is closed', () => {
    const deposit = { reversed: false, transactionType: { deposit: true } };
    const closedAccount = { status: { active: false, closed: true } };
    expect(createComponent(deposit, closedAccount).allowEdit()).toBe(false);
  });

  describe('when maker-checker holds the command', () => {
    const deposit = { id: 9, date: '2026-12-10', reversed: false, transactionType: { deposit: true } };
    const heldResponse = { commandId: 51, resourceId: 214, rollbackTransaction: true };
    let savingsService: { executeSavingsAccountTransactionsCommand: jest.Mock };
    let router: { navigate: jest.Mock };
    let alertService: { alert: jest.Mock };
    let dialog: { open: jest.Mock };

    beforeEach(() => {
      savingsService = { executeSavingsAccountTransactionsCommand: jest.fn(() => of(heldResponse)) };
      router = { navigate: jest.fn() };
      alertService = { alert: jest.fn() };
      dialog = { open: jest.fn(() => ({ afterClosed: () => of({ confirm: true }) })) };
    });

    it('says the undo was sent for approval', () => {
      const component = createComponent(deposit, undefined, { savingsService, router, dialog, alertService });

      component.undoTransaction();

      expect(savingsService.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
        '214',
        'undo',
        expect.any(Object),
        9
      );
      expect(alertService.alert).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'Pending Approval', message: 'labels.text.Request sent for approval' })
      );
      expect(router.navigate).toHaveBeenCalled();
    });

    it('says the release of a held amount was sent for approval', () => {
      const component = createComponent(deposit, undefined, { savingsService, router, dialog, alertService });

      component.releaseAmount();

      expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    });

    it('shows no message for an undo that ran', () => {
      savingsService.executeSavingsAccountTransactionsCommand.mockReturnValue(of({ resourceId: 214 }));
      const component = createComponent(deposit, undefined, { savingsService, router, dialog, alertService });

      component.undoTransaction();

      expect(alertService.alert).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalled();
    });
  });
});

describe('SavingsTransactionGeneralTabComponent for a withdrawal of a client', () => {
  /** Renders the buttons of withdrawal 3 while the client charges paid from savings are read. */
  function render(paidCharges$: Observable<Map<number, number>>) {
    TestBed.configureTestingModule({
      imports: [
        SavingsTransactionGeneralTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        DecimalPipe,
        { provide: ClientsService, useValue: { getChargesPaidFromSavings: () => paidCharges$ } },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              savingsAccountTransaction: {
                id: 3,
                amount: 20,
                currency: { code: 'USD' },
                reversed: false,
                transactionType: { value: 'Withdrawal', withdrawal: true }
              }
            }),
            parent: {
              snapshot: {
                params: { savingAccountId: '9' },
                data: { savingsAccountData: { clientId: 100, status: { active: true } } }
              }
            }
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faUndo);
    const fixture = TestBed.createComponent(SavingsTransactionGeneralTabComponent);
    fixture.detectChanges();
    return fixture;
  }

  const buttons = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('.transaction-buttons .mat-mdc-raised-button')).map((button) =>
      button.textContent?.trim()
    );

  it('links to the client charge instead of offering Undo and Edit', () => {
    const paidCharges = new Map([
      [
        3,
        40
      ]
    ]);
    const element: HTMLElement = render(of(paidCharges)).nativeElement;

    expect(buttons(element)).toEqual(['labels.buttons.Undo from Client Charge']);
    expect(element.querySelector('.transaction-buttons a')?.getAttribute('href')).toBe(
      '/clients/100/charges/40?savingsTransactionId=3'
    );
  });

  it('offers Undo and Edit only once the withdrawal is known to have paid no charge', () => {
    const paidCharges$ = new Subject<Map<number, number>>();
    const fixture = render(paidCharges$);
    expect(buttons(fixture.nativeElement)).toEqual([]);

    paidCharges$.next(new Map());
    fixture.detectChanges();

    expect(buttons(fixture.nativeElement)).toEqual([
      'labels.buttons.Edit',
      'labels.buttons.Undo'
    ]);
  });

  it('offers Undo and Edit as before when the client charges cannot be read, says so and can retry', () => {
    let answer$: Observable<Map<number, number>> = throwError(() => ({ status: 500 }));
    const fixture = render(defer(() => answer$));
    const alert = () => fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert().textContent).toContain('labels.text.Client charge of the withdrawal could not be checked');

    expect(buttons(fixture.nativeElement)).toEqual([
      'labels.buttons.Edit',
      'labels.buttons.Undo'
    ]);

    answer$ = of(
      new Map([
        [
          3,
          40
        ]
      ])
    );
    alert().querySelector('button').click();
    fixture.detectChanges();

    expect(alert()).toBeNull();
    expect(buttons(fixture.nativeElement)).toEqual(['labels.buttons.Undo from Client Charge']);
  });
});
