/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import {
  faArrowLeft,
  faArrowRight,
  faCheck,
  faCheckCircle,
  faExclamationTriangle,
  faList,
  faPencilAlt,
  faTimesCircle
} from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { MakeAccountTransfersComponent } from './make-account-transfers.component';
import { AccountTransfersService } from '../account-transfers.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';

describe('MakeAccountTransfersComponent', () => {
  it('limits a transfer from an overpaid loan to the overpaid amount', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ accountTransferTemplate: { fromAccount: { amtForTransfer: 250 } } }),
            snapshot: { queryParams: { accountType: 'fromloans', loanId: '1' } }
          }
        },
        { provide: Router, useValue: {} },
        { provide: AccountTransfersService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: TranslateService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new MakeAccountTransfersComponent());

    expect(component.amountExceedsBalanceValidator(new FormControl(250))).toBeNull();
    expect(component.amountExceedsBalanceValidator(new FormControl(250.01))).toEqual({ amountExceedsBalance: true });
  });

  it('says how much can be transferred in the amount error, and keeps {{balance}} in every language', () => {
    // The limit is not the account balance: for savings it adds the unused overdraft, and for a loan it is the overpaid amount.
    const dir = join(process.cwd(), 'src/assets/translations');
    const message = (file: string) =>
      JSON.parse(readFileSync(join(dir, file), 'utf8')).errors['validation.msg.savingsproduct.insufficient.balance'];

    expect(message('en-US.json')).toBe('Insufficient balance. You can transfer up to {{balance}}.');
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      expect({ file, text: message(file) }).toEqual({ file, text: expect.stringContaining('{{balance}}') });
      expect({ file, text: message(file) }).not.toEqual({ file, text: expect.stringContaining('${{balance}}') });
    }
  });

  describe('interbank beneficiary lookup', () => {
    const first = '0123456789';
    const second = '9876543210';
    const account = { partyId: first, destinationFspId: 'bankA', firstName: 'Alice' };
    let component: MakeAccountTransfersComponent;
    let lookup: jest.Mock;
    let send: jest.Mock;
    let phone: FormControl;
    const originalUUID = crypto.randomUUID;
    afterEach(() => {
      crypto.randomUUID = originalUUID;
    });

    beforeEach(() => {
      crypto.randomUUID = () => '00000000-0000-4000-8000-000000000000';
      lookup = jest.fn();
      send = jest.fn(() => of({ transactionId: 'test' }));
      TestBed.configureTestingModule({
        providers: [
          { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({ accountTransferTemplate: { fromAccount: { balance: 100 }, currency: { code: 'USD' } } }),
              snapshot: { queryParams: { accountType: 'fromsavings', interbank: 'true' } }
            }
          },
          { provide: Router, useValue: { currentNavigation: jest.fn() } },
          { provide: AccountTransfersService, useValue: { getAccountByNumber: lookup, sendInterbankTransfer: send } },
          { provide: SettingsService, useValue: {} },
          { provide: ClientsService, useValue: {} },
          { provide: Dates, useValue: {} },
          { provide: TranslateService, useValue: {} }
        ]
      });
      component = TestBed.runInInjectionContext(() => new MakeAccountTransfersComponent());
      component.ngOnInit();
      component.transferStepper = { next: jest.fn() } as any;
      component.transferDetailsForm.patchValue({
        transferDate: new Date(2026, 11, 30),
        transferAmount: 10,
        transferDescription: 'Test'
      });
      phone = component.beneficiaryForm.controls.phoneNumber as FormControl;
      phone.setValue(first);
    });

    it('blocks a late result after the number changes, even if the original number is retyped', () => {
      const pending = new Subject();
      lookup.mockReturnValue(pending);
      component.searchAccountByNumber();
      phone.setValue(second);
      phone.setValue(first);
      pending.next(account);
      expect(component.interbankTransferForm).toBe(false);
      expect(component.beneficiaryForm.invalid).toBe(true);
      expect(component.isLoading).toBe(false);
      component.submit();
      expect(send).not.toHaveBeenCalled();
    });

    it('sends only the newly verified party when searches resolve out of order', () => {
      const pending = new Subject();
      lookup.mockReturnValueOnce(pending).mockReturnValueOnce(of({ partyId: second, destinationFspId: 'bankB' }));
      component.searchAccountByNumber();
      phone.setValue(second);
      component.searchAccountByNumber();
      pending.next(account);
      component.submit();
      expect(JSON.parse(send.mock.calls[0][0]).to).toEqual({ idType: 'MSISDN', idValue: second, fspId: 'bankB' });
    });

    it('clears verified details on edit and allows retry after a failed lookup', () => {
      const failed = new Subject();
      lookup.mockReturnValueOnce(of(account)).mockReturnValueOnce(failed).mockReturnValueOnce(of(account));
      component.searchAccountByNumber();
      expect(component.beneficiaryForm.valid).toBe(true);
      phone.setValue('');
      expect(component.beneficiaryForm.value).toMatchObject({
        toBank: '',
        toAccountId: '',
        toClientId: '',
        toAccountType: ''
      });
      phone.setValue(first);
      component.searchAccountByNumber();
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      failed.error(new Error('lookup failed'));
      log.mockRestore();
      expect(component.isLoading).toBe(false);
      component.submit();
      expect(send).not.toHaveBeenCalled();
      component.searchAccountByNumber();
      expect(component.interbankTransferForm).toBe(true);
    });

    it.each([
      { ...account, partyId: second },
      { ...account, destinationFspId: '' }
    ])('explains an unverified result and clears the message on edit: %j', (result) => {
      lookup.mockReturnValue(of(result));
      component.searchAccountByNumber();
      component.submit();
      expect(send).not.toHaveBeenCalled();
      expect(component.interbankTransferForm).toBe(false);
      expect(component.isLoading).toBe(false);
      expect(component.beneficiaryVerificationFailed).toBe(true);
      phone.setValue(second);
      expect(component.beneficiaryVerificationFailed).toBe(false);
    });

    it('clears the verification message when retrying the same number', () => {
      lookup.mockReturnValueOnce(of(null)).mockReturnValueOnce(of(account));
      component.searchAccountByNumber();
      expect(component.beneficiaryVerificationFailed).toBe(true);
      component.searchAccountByNumber();
      expect(component.beneficiaryVerificationFailed).toBe(false);
      expect(component.interbankTransferForm).toBe(true);
    });
  });

  describe('destination fields', () => {
    const clientX = { id: 1, displayName: 'X' };
    const clientY = { id: 2, displayName: 'Y' };
    let requests: Subject<any>[];
    let params: any[];
    let getFilteredClients: jest.Mock;
    let component: MakeAccountTransfersComponent;

    beforeEach(() => {
      requests = [];
      params = [];
      getFilteredClients = jest.fn(() => of({ pageItems: [] }));
      const newAccountTranferResource = (_id: any, _type: any, formValue: any) => {
        params.push(formValue);
        requests.push(new Subject());
        return requests[requests.length - 1];
      };
      TestBed.configureTestingModule({
        providers: [
          { provide: ChangeDetectorRef, useValue: { markForCheck: () => {} } },
          {
            provide: ActivatedRoute,
            useValue: { data: of({ accountTransferTemplate: {} }), snapshot: { queryParams: {} } }
          },
          { provide: Router, useValue: {} },
          { provide: AccountTransfersService, useValue: { newAccountTranferResource } },
          { provide: SettingsService, useValue: {} },
          { provide: ClientsService, useValue: { getFilteredClients } },
          { provide: Dates, useValue: {} },
          { provide: TranslateService, useValue: {} }
        ]
      });
      component = TestBed.runInInjectionContext(() => new MakeAccountTransfersComponent());
      component.ngOnInit();
      component.ngAfterViewInit();
      component.beneficiaryForm.patchValue({ toOfficeId: 1 });
      component.beneficiaryForm.patchValue({ toClientId: clientX });
      component.beneficiaryForm.patchValue({ toAccountType: 2 });
      component.beneficiaryForm.patchValue({ toAccountId: 10 });
    });

    it('clears the client and the account when the office changes', () => {
      component.beneficiaryForm.patchValue({ toOfficeId: 2 });

      expect(component.beneficiaryForm.value).toEqual({
        toOfficeId: 2,
        toClientId: '',
        toAccountType: '',
        toAccountId: ''
      });
      expect(component.beneficiaryForm.valid).toBe(false);
    });

    it('clears the account and reloads options when another client is picked', () => {
      const before = requests.length;
      component.beneficiaryForm.patchValue({ toClientId: clientY });

      expect(component.beneficiaryForm.value.toAccountType).toBe('');
      expect(component.beneficiaryForm.value.toAccountId).toBe('');
      expect(requests.length).toBe(before + 1);
      expect(params[params.length - 1]).toEqual({ toOfficeId: 1, toClientId: 2 });
    });

    it('clears the account when the account type changes', () => {
      component.beneficiaryForm.patchValue({ toAccountType: 1 });

      expect(component.beneficiaryForm.value.toAccountId).toBe('');
    });

    it('searches all clients of the selected office, also those in a group', () => {
      component.beneficiaryForm.patchValue({ toOfficeId: 3 });
      component.beneficiaryForm.patchValue({ toClientId: 'Yo' });

      expect(getFilteredClients).toHaveBeenLastCalledWith('displayName', 'ASC', false, 'Yo', 3);
    });

    it('does not search clients until an office is selected', () => {
      component.beneficiaryForm.patchValue({ toOfficeId: '' });
      component.beneficiaryForm.patchValue({ toClientId: 'Yo' });

      expect(getFilteredClients).not.toHaveBeenCalled();
    });

    it('ignores late search results from the previous office', () => {
      const stale = new Subject<any>();
      getFilteredClients.mockReturnValueOnce(stale);
      component.beneficiaryForm.patchValue({ toClientId: 'Yo' });
      component.beneficiaryForm.patchValue({ toOfficeId: 2 });
      component.beneficiaryForm.patchValue({ toClientId: 'Yo' });
      stale.next({ pageItems: [clientY] });

      expect(component.clientsData).toEqual([]);
    });

    it('ignores a late response after the client is cleared', () => {
      component.changeEvent();
      const stale = requests[requests.length - 1];
      component.beneficiaryForm.patchValue({ toClientId: '' });
      stale.next({ toAccountOptions: [{ id: 10 }] });

      expect(component.toAccountData).toEqual([]);
    });

    it('keeps only the latest options response', () => {
      component.changeEvent();
      const stale = requests[requests.length - 1];
      component.changeEvent();
      stale.next({ toAccountOptions: [{ id: 10 }] });

      expect(component.toAccountData).toEqual([]);
    });

    it('ignores a late response for the previous client', () => {
      component.changeEvent();
      const stale = requests[requests.length - 1];
      component.beneficiaryForm.patchValue({ toClientId: clientY });
      stale.next({ toAccountOptions: [{ id: 10 }] });

      expect(component.toAccountData).toEqual([]);
    });
  });

  describe('makeTransfer', () => {
    let route: any;
    let navigate: jest.Mock;
    let alert: jest.Mock;
    let createAccountTransfer: jest.Mock;
    let component: MakeAccountTransfersComponent;

    beforeEach(() => {
      route = {
        data: of({ accountTransferTemplate: { fromClient: { id: 3, officeId: 1 } } }),
        snapshot: { queryParams: {} }
      };
      navigate = jest.fn();
      alert = jest.fn();
      createAccountTransfer = jest.fn();
      TestBed.configureTestingModule({
        providers: [
          { provide: ChangeDetectorRef, useValue: { markForCheck: () => {} } },
          { provide: ActivatedRoute, useValue: route },
          { provide: Router, useValue: { navigate } },
          { provide: AccountTransfersService, useValue: { createAccountTransfer } },
          { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
          { provide: ClientsService, useValue: {} },
          { provide: Dates, useValue: { formatDate: () => '21 December 2026' } },
          { provide: TranslateService, useValue: { instant: (key: string) => key } },
          { provide: AlertService, useValue: { alert } }
        ]
      });
      component = TestBed.runInInjectionContext(() => new MakeAccountTransfersComponent());
      component.ngOnInit();
      component.transferStepper = { next: jest.fn() } as any;
    });

    it('does not report success when the transfer is held for approval', () => {
      createAccountTransfer.mockReturnValue(of({ commandId: 7, resourceId: null, rollbackTransaction: true }));

      component.makeTransfer();

      expect(component.transferSuccess).toBe(false);
      expect(component.transferComplete).toBe(false);
      // Submit stays disabled while the app leaves the page, so the command is not sent twice
      expect(component.isLoading).toBe(true);
      expect(component.transferStepper.next).not.toHaveBeenCalled();
      expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
      expect(navigate).toHaveBeenCalledWith(['../..'], { relativeTo: route });
    });

    it('reports success when the transfer is made', () => {
      createAccountTransfer.mockReturnValue(of({ resourceId: 42 }));

      component.makeTransfer();

      expect(component.transferSuccess).toBe(true);
      expect(component.transferReferenceId).toBe(42);
      expect(component.transferStepper.next).toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('on the page', () => {
    const client = { id: 14, displayName: 'Ana Silva', officeId: 1 };
    let reply: Subject<any>;
    let createAccountTransfer: jest.Mock;
    let fixture: ComponentFixture<MakeAccountTransfersComponent>;
    let component: MakeAccountTransfersComponent;

    const render = () => fixture.detectChanges();
    const stepHeader = (index: number): HTMLElement => fixture.nativeElement.querySelectorAll('mat-step-header')[index];
    const submitButton = (): HTMLButtonElement =>
      Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((button) =>
        button.textContent.includes('labels.buttons.Submit')
      );

    beforeEach(() => {
      reply = new Subject<any>();
      createAccountTransfer = jest.fn(() => reply);
      const office = { id: 1, name: 'Head Office' };
      const type = { id: 2, value: 'Savings Account' };
      const template = {
        fromClient: client,
        fromOffice: office,
        fromAccountType: type,
        fromAccount: { id: 52, accountNo: '000000052', productName: 'BT Product' },
        currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
        toOfficeOptions: [office],
        toAccountTypeOptions: [type],
        toAccountOptions: [{ id: 53, accountNo: '000000053', productName: 'BT Product' }]
      };
      TestBed.configureTestingModule({
        imports: [
          MakeAccountTransfersComponent,
          TranslateModule.forRoot()
        ],
        providers: [
          provideRouter([]),
          provideNativeDateAdapter(),
          provideNoopAnimations(),
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({ accountTransferTemplate: template }),
              snapshot: { queryParams: { accountType: 'fromsavings', savingsId: '52', interbank: 'false' } }
            }
          },
          {
            provide: AuthenticationService,
            useValue: { getCredentials: () => ({ permissions: ['CREATE_ACCOUNTTRANSFER'] }) }
          },
          {
            provide: AccountTransfersService,
            useValue: { createAccountTransfer, newAccountTranferResource: () => of(template) }
          },
          {
            provide: SettingsService,
            useValue: { businessDate: new Date(2026, 11, 31), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
          },
          { provide: ClientsService, useValue: {} },
          { provide: Dates, useValue: { formatDate: () => '31 December 2026' } }
        ]
      });
      TestBed.inject(FaIconLibrary).addIcons(
        faArrowLeft,
        faArrowRight,
        faCheck,
        faCheckCircle,
        faExclamationTriangle,
        faList,
        faPencilAlt,
        faTimesCircle
      );
      fixture = TestBed.createComponent(MakeAccountTransfersComponent);
      component = fixture.componentInstance;
      component.balance = 100;
      render();
      component.beneficiaryForm.patchValue({ toOfficeId: 1, toClientId: client, toAccountType: 2, toAccountId: 53 });
      component.transferStepper.next();
      component.transferDetailsForm.patchValue({ transferAmount: 12.34, transferDescription: 'Rent' });
      render();
    });

    it('lets the officer go back to Beneficiary Selection before Submit', () => {
      stepHeader(0).click();
      render();

      expect(component.transferStepper.selectedIndex).toBe(0);
    });

    it('stays on Transfer Details while the transfer is sent, so the answer does not offer Submit again', () => {
      submitButton().click();
      render();
      stepHeader(0).click();
      render();

      expect(component.transferStepper.selectedIndex).toBe(1);

      reply.next({ savingsId: 52, resourceId: 11 });
      render();

      expect(component.transferStepper.selectedIndex).toBe(2);

      stepHeader(0).click();
      render();

      expect(component.transferStepper.selectedIndex).toBe(2);
    });

    it.each([
      [
        'is made',
        (answer: Subject<any>) => answer.next({ savingsId: 52, resourceId: 11 })
      ],
      [
        'is refused',
        (answer: Subject<any>) => answer.error({ error: { defaultUserMessage: 'Insufficient balance' } })
      ]
    ])('keeps Transfer Details closed when the transfer %s while the officer is on Transfer Status', (_, answer) => {
      submitButton().click();
      render();
      stepHeader(2).click();
      render();

      expect(component.transferStepper.selectedIndex).toBe(2);

      answer(reply);
      render();
      stepHeader(1).click();
      render();

      expect(component.transferStepper.selectedIndex).toBe(2);
    });
  });
});
