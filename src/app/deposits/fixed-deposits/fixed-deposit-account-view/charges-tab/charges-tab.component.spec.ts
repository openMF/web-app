/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { fakeAsync, flush, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { config, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ChargesTabComponent } from './charges-tab.component';

describe('Fixed Deposits ChargesTabComponent', () => {
  let component: ChargesTabComponent;
  let dialog: { open: jest.Mock };
  let savingsService: {
    executeSavingsAccountChargesCommand: jest.Mock;
    editSavingsAccountCharge: jest.Mock;
    deleteSavingsAccountCharge: jest.Mock;
  };
  let router: { url: string; navigateByUrl: jest.Mock; navigate: jest.Mock };
  let dateUtils: { formatDate: jest.Mock };

  const createComponent = () => {
    dialog = { open: jest.fn() };
    savingsService = {
      executeSavingsAccountChargesCommand: jest.fn().mockReturnValue(of({})),
      editSavingsAccountCharge: jest.fn().mockReturnValue(of({})),
      deleteSavingsAccountCharge: jest.fn().mockReturnValue(of({}))
    };
    router = {
      url: '/clients/1/fixed-deposits-accounts/3/charges',
      navigateByUrl: jest.fn().mockResolvedValue(true),
      navigate: jest.fn().mockResolvedValue(true)
    };
    dateUtils = { formatDate: jest.fn().mockReturnValue('26 December 2026') };

    TestBed.configureTestingModule({
      imports: [ChargesTabComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                fixedDepositsAccountData: {
                  id: 3,
                  clientId: 1,
                  charges: []
                }
              })
            }
          }
        },
        { provide: SavingsService, useValue: savingsService },
        { provide: MatDialog, useValue: dialog },
        { provide: Router, useValue: router },
        { provide: Dates, useValue: dateUtils },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy'
          }
        }
      ]
    })
      .overrideTemplate(ChargesTabComponent, '')
      .compileComponents();

    const fixture = TestBed.createComponent(ChargesTabComponent);
    component = fixture.componentInstance;
    return fixture;
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe('dialog dismissed with undefined', () => {
    let unhandledErrors: unknown[];

    beforeEach(() => {
      unhandledErrors = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      createComponent();
      dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    it('does not throw or call the API in payCharge', fakeAsync(() => {
      expect(() => component.payCharge(10)).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    }));

    it('does not throw or call the API in waiveCharge', fakeAsync(() => {
      expect(() => component.waiveCharge(10)).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    }));

    it('does not throw or call the API in inactivateCharge', fakeAsync(() => {
      expect(() => component.inactivateCharge(10)).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    }));

    it('does not throw or call the API in editCharge', fakeAsync(() => {
      expect(() => component.editCharge({ id: 10, amount: 25 })).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(savingsService.editSavingsAccountCharge).not.toHaveBeenCalled();
    }));

    it('does not throw or call the API in deleteCharge', fakeAsync(() => {
      expect(() => component.deleteCharge(10)).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(savingsService.deleteSavingsAccountCharge).not.toHaveBeenCalled();
    }));
  });

  describe('dialog cancelled', () => {
    beforeEach(() => {
      createComponent();
    });

    it('does not call the API when waiveCharge is cancelled', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: false }) });
      component.waiveCharge(10);
      expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    });

    it('does not call the API when inactivateCharge is cancelled', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: false }) });
      component.inactivateCharge(10);
      expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    });

    it('does not call the API when deleteCharge is cancelled', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: false }) });
      component.deleteCharge(10);
      expect(savingsService.deleteSavingsAccountCharge).not.toHaveBeenCalled();
    });
  });

  describe('dialog confirmed', () => {
    beforeEach(() => {
      createComponent();
    });

    it('pays the charge and reloads when payCharge is confirmed', async () => {
      const dueDate = new Date(2026, 11, 26);
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { amount: 50, dueDate } } }) });

      component.payCharge(10);

      expect(dateUtils.formatDate).toHaveBeenCalledWith(dueDate, 'dd MMMM yyyy');
      expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledWith(
        3,
        'paycharge',
        { amount: 50, dueDate: '26 December 2026', dateFormat: 'dd MMMM yyyy', locale: 'en' },
        10
      );
      expect(router.navigateByUrl).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      await router.navigateByUrl.mock.results[0].value;
      expect(router.navigate).toHaveBeenCalledWith([router.url]);
    });

    it('waives the charge and reloads when waiveCharge is confirmed', async () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });

      component.waiveCharge(10);

      expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledWith(3, 'waive', {}, 10);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      await router.navigateByUrl.mock.results[0].value;
      expect(router.navigate).toHaveBeenCalledWith([router.url]);
    });

    it('inactivates the charge and reloads when inactivateCharge is confirmed', async () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });

      component.inactivateCharge(10);

      expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledWith(3, 'inactivate', {}, 10);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      await router.navigateByUrl.mock.results[0].value;
      expect(router.navigate).toHaveBeenCalledWith([router.url]);
    });

    it('edits the charge and reloads when editCharge is confirmed', async () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { amount: 75 } } }) });

      component.editCharge({ id: 10, amount: 25 });

      expect(savingsService.editSavingsAccountCharge).toHaveBeenCalledWith(
        3,
        { amount: 75, dateFormat: 'dd MMMM yyyy', locale: 'en' },
        10
      );
      expect(router.navigateByUrl).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      await router.navigateByUrl.mock.results[0].value;
      expect(router.navigate).toHaveBeenCalledWith([router.url]);
    });

    it('deletes the charge and reloads when deleteCharge is confirmed', async () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.deleteCharge(10);

      expect(savingsService.deleteSavingsAccountCharge).toHaveBeenCalledWith(3, 10);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
        skipLocationChange: true
      });
      await router.navigateByUrl.mock.results[0].value;
      expect(router.navigate).toHaveBeenCalledWith([router.url]);
    });
  });
});

describe('Fixed Deposits ChargesTabComponent with maker-checker', () => {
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
          useValue: { parent: { data: of({ fixedDepositsAccountData: { id: 3, clientId: 1, charges: [] } }) } }
        },
        {
          provide: Router,
          useValue: { url: '/clients/1/fixed-deposits-accounts/3/charges', navigateByUrl, navigate }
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
    expect(navigateByUrl).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', { skipLocationChange: true });
    await navigateByUrl.mock.results[0].value;
    expect(navigate).toHaveBeenCalledWith(['/clients/1/fixed-deposits-accounts/3/charges']);
  });
});

describe('ChargesTabComponent of a group', () => {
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
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ChargesTabComponent());

    (component as any).reload({});

    expect(navigateByUrl).toHaveBeenCalledWith('/groups/13/fixed-deposits-accounts', { skipLocationChange: true });
  });
});
