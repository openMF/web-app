/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AccountAlias } from 'app/savings/models/account-alias.model';
import { SavingsAliasesService } from 'app/savings/savings-aliases.service';
import { environment } from 'environments/environment';
import { AliasesTabComponent } from './aliases-tab.component';

describe('AliasesTabComponent', () => {
  const phone: AccountAlias = { idType: 'MSISDN', idValue: '+50688871187' };
  const email: AccountAlias = { idType: 'EMAIL', idValue: 'mariela@example.com' };
  const account = (externalId: string | null, active = true) => ({
    savingsAccountData: { id: 1, externalId, status: { active } }
  });
  const fail = (status: number) => () => throwError(() => new HttpErrorResponse({ status }));

  let parentData: BehaviorSubject<any>;
  let service: { getAliases: jest.Mock; findOwner: jest.Mock; removeAlias: jest.Mock };
  let dialog: { open: jest.Mock };
  let snackBar: { open: jest.Mock };
  let alerts: { alert: jest.Mock };
  let permissions: string[];
  let fixture: ComponentFixture<AliasesTabComponent>;
  const rbac = environment.productionModeEnableRBAC;
  const hideClientData = environment.complianceHideClientData;

  const text = () => fixture.nativeElement.textContent as string;
  const rows = () => [...fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')] as HTMLElement[];
  const button = (label: string) =>
    ([...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[]).find((item) =>
      item.textContent.includes(label)
    );
  const addIsDisabled = () => button('savingsAliases.add').getAttribute('aria-disabled') === 'true';
  const closeWith = (result: unknown | Observable<unknown>) =>
    dialog.open.mockReturnValue({ afterClosed: () => (result instanceof Observable ? result : of(result)) });

  function click(label: string): void {
    button(label).click();
    fixture.detectChanges();
  }

  function create(): void {
    TestBed.configureTestingModule({
      imports: [
        AliasesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { parent: { data: parentData } } },
        { provide: SavingsAliasesService, useValue: service },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: AlertService, useValue: alerts }
      ]
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .overrideProvider(MatSnackBar, { useValue: snackBar });
    TestBed.inject(FaIconLibrary).addIcons(faPlus);
    fixture = TestBed.createComponent(AliasesTabComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = [
      'READ_INTERID',
      'CREATE_INTERID',
      'DELETE_INTERID'
    ];
    parentData = new BehaviorSubject(account('SAV-1'));
    service = {
      getAliases: jest.fn(() =>
        of([
          email,
          phone
        ])
      ),
      findOwner: jest.fn(() => of('SAV-1')),
      removeAlias: jest.fn(() => of({ resourceId: 1 }))
    };
    dialog = { open: jest.fn() };
    snackBar = { open: jest.fn() };
    alerts = { alert: jest.fn() };
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbac;
    environment.complianceHideClientData = hideClientData;
  });

  describe('list', () => {
    it('shows the aliases in a fixed order, with a button name that says which one it removes', () => {
      create();
      expect(service.getAliases).toHaveBeenCalledWith('SAV-1');
      expect(rows()[0].textContent).toContain('+50688871187');
      expect(rows()[1].textContent).toContain('mariela@example.com');
      expect(rows()[0].querySelector('button').getAttribute('aria-label')).toBe(
        'labels.buttons.Remove savingsAliases.types.MSISDN +50688871187'
      );
    });

    it('shows a type it does not know as the server names it', () => {
      service.getAliases.mockReturnValue(
        of([
          { idType: 'NEW_TYPE', idValue: 'x' },
          phone
        ])
      );
      create();
      expect(rows()[1].textContent).toContain('NEW_TYPE');
    });

    it('hides the values when the deployment hides client data', () => {
      environment.complianceHideClientData = true;
      create();
      expect(fixture.nativeElement.innerHTML).not.toContain('50688871187');
      expect(rows()[0].textContent).toContain('+***********');
    });

    it('says that there are none', () => {
      service.getAliases.mockReturnValue(of([]));
      create();
      expect(text()).toContain('savingsAliases.empty');
    });

    it('does not show a failed request as an account without aliases, and can retry', () => {
      service.getAliases.mockImplementationOnce(fail(500));
      create();
      expect(text()).toContain('savingsAliases.loadFailed');
      expect(text()).not.toContain('savingsAliases.empty');
      expect(addIsDisabled()).toBe(true);

      click('labels.buttons.Retry');
      expect(text()).not.toContain('savingsAliases.loadFailed');
      expect(rows()).toHaveLength(2);
    });

    it('explains that an external id is needed', () => {
      parentData.next(account(null));
      create();
      expect(text()).toContain('savingsAliases.needsExternalId');
      expect(service.getAliases).not.toHaveBeenCalled();
      expect(button('savingsAliases.add')).toBeUndefined();
      expect(text()).not.toContain('savingsAliases.loadFailed');
    });

    it('lets an alias of a closed account be removed, but not added', () => {
      parentData.next(account('SAV-1', false));
      create();
      expect(text()).toContain('savingsAliases.onlyActive');
      expect(button('savingsAliases.add')).toBeUndefined();
      expect(button('labels.buttons.Remove')).toBeDefined();
    });

    it('offers only what the user may do', () => {
      permissions = ['READ_INTERID'];
      create();
      expect(rows()).toHaveLength(2);
      expect(button('savingsAliases.add')).toBeUndefined();
      expect(button('labels.buttons.Remove')).toBeUndefined();
    });

    it('drops the aliases and the late answer of the previous account', () => {
      const first = new Subject<AccountAlias[]>();
      const second = new Subject<AccountAlias[]>();
      service.getAliases.mockReturnValueOnce(first).mockReturnValueOnce(second);
      create();
      parentData.next(account('SAV-2'));
      first.next([phone]);
      fixture.detectChanges();
      expect(rows()).toHaveLength(0);

      second.next([email]);
      fixture.detectChanges();
      expect(rows()).toHaveLength(1);
      expect(rows()[0].textContent).toContain('mariela@example.com');
    });
  });

  describe('add', () => {
    it('opens the dialog with the types in use and reads the list again', () => {
      closeWith({ response: { resourceId: 3, accountId: 'SAV-1' } });
      create();
      click('savingsAliases.add');
      expect(dialog.open.mock.calls[0][1].data).toEqual({
        externalId: 'SAV-1',
        usedTypes: [
          'MSISDN',
          'EMAIL'
        ]
      });
      expect(snackBar.open.mock.calls[0][0]).toBe('savingsAliases.added');
      expect(service.getAliases).toHaveBeenCalledTimes(2);
    });

    it('reads the list again after Escape, since a save without an answer may have worked', () => {
      closeWith(undefined);
      create();
      click('savingsAliases.add');
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(service.getAliases).toHaveBeenCalledTimes(2);
    });

    it('waits for the new list after a removal, so the removed type can be added again', () => {
      const reloaded = new Subject<AccountAlias[]>();
      closeWith({ delete: true });
      create();
      service.getAliases.mockReturnValueOnce(reloaded);
      click('labels.buttons.Remove');
      expect(addIsDisabled()).toBe(true);
      click('savingsAliases.add');
      expect(dialog.open).toHaveBeenCalledTimes(1);

      reloaded.next([email]);
      fixture.detectChanges();
      expect(addIsDisabled()).toBe(false);
      click('savingsAliases.add');
      expect(dialog.open.mock.calls[1][1].data.usedTypes).toEqual(['EMAIL']);
    });

    it('names the account when another one was loaded behind the dialog', () => {
      const closed = new Subject<unknown>();
      closeWith(closed);
      create();
      click('savingsAliases.add');
      parentData.next(account('SAV-2'));
      closed.next({ response: { resourceId: 3 } });
      expect(snackBar.open.mock.calls[0][0]).toBe('SAV-1: savingsAliases.added');
    });

    it('says that the alias waits for approval', () => {
      closeWith({ response: { commandId: 12, rollbackTransaction: true } });
      create();
      click('savingsAliases.add');
      expect(alerts.alert).toHaveBeenCalledTimes(1);
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('keeps the confirmation and offers a retry when the list fails after a save', () => {
      closeWith({ response: { resourceId: 3 } });
      create();
      service.getAliases.mockImplementationOnce(fail(0));
      click('savingsAliases.add');
      expect(snackBar.open).toHaveBeenCalledTimes(1);
      expect(text()).toContain('savingsAliases.loadFailed');
      expect(rows()).toHaveLength(0);
    });
  });

  describe('remove', () => {
    it('checks the owner, removes the alias and reads the list again', () => {
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      expect(dialog.open.mock.calls[0][1].data.deleteContext).toBe('savingsAliases.types.MSISDN +50688871187');
      expect(service.removeAlias).toHaveBeenCalledWith(phone);
      expect(snackBar.open.mock.calls[0][0]).toBe('savingsAliases.removed');
      expect(service.getAliases).toHaveBeenCalledTimes(2);
    });

    it.each([
      [undefined],
      [''],
      [{ delete: false }]
    ])('does nothing when the dialog closes with %p', (result) => {
      closeWith(result);
      create();
      click('labels.buttons.Remove');
      expect(service.findOwner).not.toHaveBeenCalled();
    });

    it.each([
      [['SAV-2']],
      [
        [
          'SAV-2',
          'SAV-1'
        ]
      ]
    ])('removes nothing when the account changed to %p behind the dialog', (visited) => {
      const closed = new Subject<unknown>();
      closeWith(closed);
      create();
      click('labels.buttons.Remove');
      visited.forEach((externalId) => parentData.next(account(externalId)));
      closed.next({ delete: true });
      fixture.detectChanges();
      expect(service.findOwner).not.toHaveBeenCalled();
      expect(service.removeAlias).not.toHaveBeenCalled();
      expect(button('labels.buttons.Remove').disabled).toBe(false);
      expect(addIsDisabled()).toBe(false);
    });

    it.each([
      [
        'moved',
        () => of('SAV-2')
      ],
      [
        'gone',
        () => of(null)
      ],
      [
        'checkFailed',
        fail(500)
      ],
      [
        'checkFailed',
        fail(0)
      ]
    ])('removes nothing when the lookup says %s', (outcome, lookup) => {
      service.findOwner.mockImplementation(lookup as any);
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      expect(service.removeAlias).not.toHaveBeenCalled();
      expect(text()).toContain(`savingsAliases.removal.${outcome}`);
      expect(service.getAliases).toHaveBeenCalledTimes(2);
    });

    it.each([
      [
        404,
        'gone'
      ],
      [
        403,
        'refused'
      ],
      [
        500,
        'unknown'
      ],
      [
        0,
        'unknown'
      ]
    ])('explains a removal that fails with %s', (status, outcome) => {
      service.removeAlias.mockImplementation(fail(status));
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      expect(text()).toContain(`savingsAliases.removal.${outcome}`);
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(button('labels.buttons.Remove').disabled).toBe(false);
    });

    it('says that the removal waits for approval', () => {
      service.removeAlias.mockReturnValue(of({ commandId: 13, rollbackTransaction: true }));
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      expect(alerts.alert).toHaveBeenCalledTimes(1);
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(text()).not.toContain('savingsAliases.removal');
    });

    it('does not start another removal while one runs', () => {
      service.removeAlias.mockReturnValue(new Subject());
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      expect(button('labels.buttons.Remove').disabled).toBe(true);
      expect(addIsDisabled()).toBe(true);
    });

    it('keeps a new removal running when an old one ends after a return to the account', () => {
      const first = new Subject<object>();
      const second = new Subject<object>();
      service.removeAlias.mockReturnValueOnce(first).mockReturnValueOnce(second);
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      parentData.next(account('SAV-2'));
      parentData.next(account('SAV-1'));
      fixture.detectChanges();
      click('labels.buttons.Remove');
      expect(service.getAliases).toHaveBeenCalledTimes(3);

      first.next({ resourceId: 1 });
      fixture.detectChanges();
      expect(button('labels.buttons.Remove').disabled).toBe(true);
      expect(snackBar.open).not.toHaveBeenCalled();
      // The list may still show the alias that the old removal took away.
      expect(service.getAliases).toHaveBeenCalledTimes(4);

      second.next({ resourceId: 1 });
      fixture.detectChanges();
      expect(button('labels.buttons.Remove').disabled).toBe(false);
      expect(snackBar.open).toHaveBeenCalledTimes(1);
    });

    it('ignores the answer for the previous account', () => {
      const removal = new Subject<object>();
      service.removeAlias.mockReturnValue(removal);
      closeWith({ delete: true });
      create();
      click('labels.buttons.Remove');
      parentData.next(account('SAV-2'));
      removal.next({ resourceId: 1 });
      fixture.detectChanges();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(service.getAliases).toHaveBeenCalledTimes(2);
      expect(button('labels.buttons.Remove').disabled).toBe(false);
    });
  });
});
