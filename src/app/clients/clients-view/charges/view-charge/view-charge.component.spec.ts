/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Params, provideRouter } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDollarSign, faTrash } from '@fortawesome/free-solid-svg-icons';
import { ClientsService } from 'app/clients/clients.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ViewChargeComponent } from './view-charge.component';

describe('ViewChargeComponent template', () => {
  it('translates the charge time type, calculation type and transaction type', async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        { provide: ClientsService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { decimals: 2 } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              clientChargeData: {
                id: 1,
                clientId: 1,
                name: 'Client Fee',
                currency: { name: 'US Dollar' },
                chargeTimeType: { value: 'Specified due date' },
                chargeCalculationType: { value: 'Flat' },
                clientTransactionDatas: [
                  { id: 5, officeName: 'Head Office', type: { value: 'PAY_CHARGE' }, amount: 10, reversed: false }
                ]
              }
            })
          }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDollarSign, faTrash);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        catalogs: { 'Specified due date': 'Fecha de Vencimiento', Flat: 'Monto fijo', PAY_CHARGE: 'Pagar Comisión' }
      }
    });
    translate.use('es');

    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Fecha de Vencimiento');
    expect(text).toContain('Monto fijo');
    expect(text).not.toContain('Specified due date');
    expect(text).toContain('Pagar Comisión');
    expect(text).not.toContain('PAY_CHARGE');
  });
});

describe('ViewChargeComponent refresh', () => {
  const charge = (amountWaived: number, amountOutstanding: number) => ({
    id: 1,
    clientId: 1,
    name: 'Client Fee',
    currency: { name: 'US Dollar' },
    chargeTimeType: { value: 'Specified due date' },
    chargeCalculationType: { value: 'Flat' },
    amountWaived,
    amountOutstanding,
    clientTransactionDatas: [
      { id: 5, officeName: 'Head Office', type: { value: 'PAY_CHARGE' }, amount: 10, reversed: false }
    ]
  });
  let reloadedCharge: Subject<any>;

  beforeEach(async () => {
    reloadedCharge = new Subject();
    await TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        {
          provide: ClientsService,
          useValue: {
            waiveClientCharge: () => of({}),
            undoTransaction: () => of({}),
            getSelectedChargeData: () => reloadedCharge
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { decimals: 2 } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        { provide: ActivatedRoute, useValue: { data: of({ clientChargeData: charge(0, 100) }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDollarSign, faTrash);
  });

  function clickAndReload(isTarget: (button: HTMLButtonElement) => boolean) {
    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    buttons.find(isTarget).click();
    fixture.detectChanges();
    // The reloaded charge arrives after the click, like a real HTTP response.
    reloadedCharge.next(charge(100, 0));
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  it('shows the waived and outstanding amounts after waiving the charge', () => {
    const text = clickAndReload((button) => button.textContent.includes('Waive Charge'));
    expect(text).toContain('labels.inputs.Waived100');
    expect(text).toContain('labels.inputs.Outstanding0');
  });

  it('shows the reloaded charge after undoing a transaction', () => {
    const text = clickAndReload((button) => button.classList.contains('del-btn'));
    expect(text).toContain('labels.inputs.Waived100');
    expect(text).toContain('labels.inputs.Outstanding0');
  });
});

describe('ViewChargeComponent WEB-1773 behaviors', () => {
  const baseCharge = (transactions: any[]) => ({
    id: 1,
    clientId: 1,
    name: 'Client Fee',
    currency: { name: 'US Dollar' },
    chargeTimeType: { value: 'Specified due date' },
    chargeCalculationType: { value: 'Flat' },
    amount: 100,
    amountPaid: 0,
    amountWaived: 0,
    amountOutstanding: 100,
    clientTransactionDatas: transactions
  });

  function setup(overrides: {
    charge?: any;
    queryParams?: Params;
    clientsService?: Partial<
      Record<
        'waiveClientCharge' | 'undoTransaction' | 'deleteCharge' | 'getSelectedChargeData' | 'getClientSavingsAccounts',
        any
      >
    >;
    dialogOpen?: jest.Mock;
  }) {
    const dialogOpen = overrides.dialogOpen ?? jest.fn().mockReturnValue({ afterClosed: () => of({ delete: false }) });
    const clientsService = {
      waiveClientCharge: jest.fn().mockReturnValue(of({})),
      undoTransaction: jest.fn().mockReturnValue(of({})),
      deleteCharge: jest.fn().mockReturnValue(of({})),
      getSelectedChargeData: jest.fn().mockReturnValue(of(baseCharge([]))),
      getClientSavingsAccounts: jest.fn().mockReturnValue(of([{ id: 9, accountNo: '000000009' }])),
      ...overrides.clientsService
    };

    TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        { provide: ClientsService, useValue: clientsService },
        { provide: MatDialog, useValue: { open: dialogOpen } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { decimals: 2 } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(overrides.queryParams ?? {}) },
            data: of({
              clientChargeData:
                overrides.charge ??
                baseCharge([
                  { id: 5, officeName: 'Head Office', type: { value: 'PAY_CHARGE' }, amount: 10, reversed: false }
                ])
            })
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faDollarSign, faTrash);

    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, clientsService, dialogOpen };
  }

  it('opens DeleteDialogComponent and only calls deleteCharge when confirmed', () => {
    const dialogOpen = jest
      .fn()
      .mockReturnValueOnce({ afterClosed: () => of({ delete: false }) })
      .mockReturnValueOnce({ afterClosed: () => of({ delete: true }) });
    const { fixture, clientsService } = setup({ dialogOpen });

    const deleteBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>
    ).find((b) => b.textContent?.includes('Delete'));
    expect(deleteBtn).toBeTruthy();

    deleteBtn!.click();
    expect(dialogOpen).toHaveBeenCalledWith(DeleteDialogComponent, {
      data: { deleteContext: 'Client Fee' }
    });
    expect(clientsService.deleteCharge).not.toHaveBeenCalled();

    deleteBtn!.click();
    expect(clientsService.deleteCharge).toHaveBeenCalledWith(1, 1);
  });

  it('disables the undo transaction button when reversed is true and provides an aria-label', () => {
    const { fixture } = setup({
      charge: baseCharge([
        { id: 5, officeName: 'Head Office', type: { value: 'PAY_CHARGE' }, amount: 10, reversed: true }
      ])
    });

    const undoBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('button.del-btn');
    expect(undoBtn).not.toBeNull();
    expect(undoBtn!.disabled).toBe(true);
    expect(undoBtn!.getAttribute('aria-label')).toBeTruthy();
  });

  it('renders empty state when clientTransactionDatas is empty', () => {
    const { fixture } = setup({ charge: baseCharge([]) });
    expect(fixture.nativeElement.textContent).toContain('labels.text.No transactions yet');
  });

  it('handles API errors without throwing on waive, undo, or delete', () => {
    const errorResponse = { error: { defaultUserMessage: 'Action failed' } };
    const { component, clientsService } = setup({
      dialogOpen: jest.fn().mockReturnValue({ afterClosed: () => of({ delete: true }) }),
      clientsService: {
        waiveClientCharge: jest.fn().mockReturnValue(throwError(() => errorResponse)),
        undoTransaction: jest.fn().mockReturnValue(throwError(() => errorResponse)),
        deleteCharge: jest.fn().mockReturnValue(throwError(() => errorResponse))
      }
    });

    expect(() => component.waiveCharge()).not.toThrow();
    expect(() => component.undoTransaction(5)).not.toThrow();
    expect(() => component.deleteCharge()).not.toThrow();
    expect(clientsService.getSelectedChargeData).not.toHaveBeenCalled();
  });

  describe('payments from savings', () => {
    const payment = (id: number, fields = {}) => ({
      id,
      officeName: 'Head Office',
      type: { value: 'PAY_CHARGE' },
      amount: 10,
      reversed: false,
      ...fields
    });
    const savingsPayment = payment(6, { savingsAccountId: 9, savingsTransactionId: 30 });

    it('links each payment made from savings to the account that paid it', () => {
      const { fixture, clientsService } = setup({
        charge: baseCharge([
          payment(5),
          savingsPayment
        ])
      });

      expect(clientsService.getClientSavingsAccounts).toHaveBeenCalledWith(1);
      const cells: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('td.mat-column-savingsAccount'));
      expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
        '',
        '000000009'
      ]);
      expect(cells[1].querySelector('a')?.getAttribute('href')).toBe('/clients/1/savings-accounts/9/general');
    });

    it('points out the payment of the withdrawal that the user came from', () => {
      const charge = baseCharge([
        savingsPayment,
        payment(7, { savingsAccountId: 9, savingsTransactionId: 31 }),
        payment(8)
      ]);
      const { fixture } = setup({ charge, queryParams: { savingsTransactionId: '31' } });

      const rows: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row'));
      expect(rows.map((row) => row.getAttribute('aria-current'))).toEqual([
        null,
        'true',
        null
      ]);
    });

    it('points out no payment when the charge is opened in another way', () => {
      const { fixture } = setup({
        charge: baseCharge([
          savingsPayment,
          payment(8)
        ])
      });

      expect(fixture.nativeElement.querySelector('.requested-payment')).toBeNull();
    });

    it('shows no savings column and requests no accounts for a charge paid without savings', () => {
      const { component, clientsService } = setup({ charge: baseCharge([payment(5)]) });

      expect(component.viewChargeTableColumns).not.toContain('savingsAccount');
      expect(clientsService.getClientSavingsAccounts).not.toHaveBeenCalled();
    });

    it('shows the account id when the account numbers cannot be loaded', () => {
      const { fixture } = setup({
        charge: baseCharge([savingsPayment]),
        clientsService: { getClientSavingsAccounts: jest.fn().mockReturnValue(throwError(() => ({ status: 403 }))) }
      });

      expect(fixture.nativeElement.querySelector('td.mat-column-savingsAccount').textContent.trim()).toBe('9');
    });

    it('reports an undo held for approval and keeps the charge as it is', () => {
      const { component, clientsService } = setup({
        charge: baseCharge([savingsPayment]),
        clientsService: {
          undoTransaction: jest.fn().mockReturnValue(of({ commandId: 8, rollbackTransaction: true }))
        }
      });
      const notify = jest.spyOn(TestBed.inject(PendingApprovalService), 'notify').mockImplementation(() => {});

      component.undoTransaction(6);

      expect(notify).toHaveBeenCalledTimes(1);
      expect(clientsService.getSelectedChargeData).not.toHaveBeenCalled();
    });

    it('reloads the charge after an undo that ran', () => {
      const { component, clientsService } = setup({
        charge: baseCharge([savingsPayment]),
        clientsService: { undoTransaction: jest.fn().mockReturnValue(of({ resourceId: 6 })) }
      });
      const notify = jest.spyOn(TestBed.inject(PendingApprovalService), 'notify').mockImplementation(() => {});

      component.undoTransaction(6);

      expect(notify).not.toHaveBeenCalled();
      expect(clientsService.getSelectedChargeData).toHaveBeenCalledWith(1, 1);
    });
  });
});
