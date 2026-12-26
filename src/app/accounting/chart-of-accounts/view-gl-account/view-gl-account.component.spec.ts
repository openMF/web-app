/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faLock, faLockOpen, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { config, of, Subject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AccountingService } from '../../accounting.service';
import { ViewGlAccountComponent } from './view-gl-account.component';

/** Renders the page below a parent, as the app does, so only a page marked for check is refreshed. */
@Component({
  template: '<mifosx-view-gl-account></mifosx-view-gl-account>',
  imports: [ViewGlAccountComponent]
})
class HostComponent {}

describe('ViewGlAccountComponent', () => {
  const held = { commandId: 3, rollbackTransaction: true };

  let fixture: ComponentFixture<HostComponent>;
  let responses: Subject<any>;
  let dialogResult: any;
  let alertService: { alert: jest.Mock };
  let accountingService: { updateGlAccount: jest.Mock; deleteGlAccount: jest.Mock };
  let navigate: jest.SpyInstance;

  function setup(disabled: boolean) {
    responses = new Subject<any>();
    alertService = { alert: jest.fn() };
    accountingService = {
      updateGlAccount: jest.fn(() => responses),
      deleteGlAccount: jest.fn(() => responses)
    };
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              glAccountAndChartOfAccountsTemplate: {
                id: 9,
                name: 'Cash',
                glCode: '10100',
                disabled,
                type: { id: 1, value: 'ASSET' },
                usage: { id: 1, value: 'DETAIL' }
              }
            })
          }
        },
        { provide: AccountingService, useValue: accountingService },
        { provide: AlertService, useValue: alertService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResult) }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faLock, faLockOpen, faPlus, faTrash);
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  }

  const button = (label: string) =>
    [...fixture.nativeElement.querySelectorAll('button')].find((element: HTMLButtonElement) =>
      element.textContent.includes(`labels.buttons.${label}`)
    ) as HTMLButtonElement;

  function click(label: string) {
    button(label).click();
    fixture.detectChanges();
  }

  /** Answers the request and lets Angular refresh the page as it does after a request. */
  function respond(response: any) {
    responses.next(response);
    fixture.detectChanges();
  }

  it('shows Enable as soon as the account is disabled', () => {
    setup(false);
    click('Disable');
    respond({ resourceId: 9, changes: { disabled: true } });

    expect(accountingService.updateGlAccount).toHaveBeenCalledWith(9, { disabled: true });
    expect(button('Enable')).toBeTruthy();
    expect(button('Disable')).toBeUndefined();
  });

  it('shows Disable as soon as the account is enabled', () => {
    setup(true);
    click('Enable');
    respond({ resourceId: 9, changes: { disabled: false } });

    expect(accountingService.updateGlAccount).toHaveBeenCalledWith(9, { disabled: false });
    expect(button('Disable')).toBeTruthy();
    expect(button('Enable')).toBeUndefined();
  });

  it('keeps the state and tells the user when the change waits for approval', () => {
    setup(false);
    click('Disable');
    respond(held);

    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(button('Disable')).toBeTruthy();
  });

  it('opens the chart of accounts after a delete', () => {
    setup(false);
    dialogResult = { delete: true };
    click('Delete');
    respond({ resourceId: 9 });

    expect(navigate).toHaveBeenCalledWith(['/accounting/chart-of-accounts']);
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('stays on the account and tells the user when the delete waits for approval', () => {
    setup(false);
    dialogResult = { delete: true };
    click('Delete');
    respond(held);

    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does nothing when the delete dialog is closed with Escape', async () => {
    setup(false);
    dialogResult = undefined;
    // RxJS reports an error of a subscriber later, so it has to be caught here.
    const onUnhandledError = jest.fn();
    config.onUnhandledError = onUnhandledError;
    click('Delete');
    await new Promise((resolve) => setTimeout(resolve));
    config.onUnhandledError = null;

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(accountingService.deleteGlAccount).not.toHaveBeenCalled();
  });
});
