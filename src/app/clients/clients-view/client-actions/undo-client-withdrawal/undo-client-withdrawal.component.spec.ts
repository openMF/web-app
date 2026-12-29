/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { UndoClientWithdrawalComponent } from './undo-client-withdrawal.component';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ClientActionNotifierService } from '../client-action-notifier.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

describe('UndoClientWithdrawalComponent', () => {
  let component: UndoClientWithdrawalComponent;
  let fixture: ComponentFixture<UndoClientWithdrawalComponent>;

  let clientsService: jest.Mocked<ClientsService>;
  let settingsService: { language: { code: string }; dateFormat: string; businessDate: Date };
  let dates: jest.Mocked<Dates>;
  let notifier: jest.Mocked<ClientActionNotifierService>;

  const clientId = '456';
  const businessDate = new Date(2025, 11, 20);

  const setup = async () => {
    clientsService = {
      executeClientCommand: jest.fn(() => of({}))
    } as any;

    settingsService = {
      language: { code: 'en' },
      dateFormat: 'dd MMMM yyyy',
      businessDate
    };

    dates = {
      formatDate: jest.fn(() => '20 March 2026')
    } as any;

    notifier = { notifyAndNavigate: jest.fn(), notify: jest.fn() } as any;

    await TestBed.configureTestingModule({
      imports: [
        UndoClientWithdrawalComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            parent: { snapshot: { params: { clientId } } }
          }
        },
        { provide: ClientsService, useValue: clientsService },
        { provide: SettingsService, useValue: settingsService },
        { provide: Dates, useValue: dates },
        { provide: ClientActionNotifierService, useValue: notifier },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(UndoClientWithdrawalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const fillValidForm = (date: Date | string = new Date(2025, 10, 3)) => {
    component.undoClientWithdrawalForm.patchValue({ reopenedDate: date });
  };

  beforeEach(setup);

  it('should initialize correctly', () => {
    expect(component.clientId).toBe(clientId);
    expect(component.maxDate).toEqual(businessDate);
    expect(component.undoClientWithdrawalForm.valid).toBe(false);
  });

  it('should be invalid when required fields are missing', () => {
    expect(component.undoClientWithdrawalForm.valid).toBe(false);
  });

  it('should be valid when all required fields are provided', () => {
    fillValidForm();
    expect(component.undoClientWithdrawalForm.valid).toBe(true);
  });

  it('should submit and call API with formatted date', () => {
    const date = new Date(2025, 10, 3);
    fillValidForm(date);

    component.submit();

    expect(dates.formatDate).toHaveBeenCalledWith(date, 'dd MMMM yyyy');
    expect(clientsService.executeClientCommand).toHaveBeenCalledWith(
      clientId,
      'undoWithdrawal',
      expect.objectContaining({
        reopenedDate: '20 March 2026',
        locale: 'en',
        dateFormat: 'dd MMMM yyyy'
      })
    );
  });

  it('should not format date if already a string', () => {
    settingsService.dateFormat = 'yyyy-MM-dd';
    fillValidForm('2025-08-14');
    expect(component.undoClientWithdrawalForm.valid).toBe(true);

    component.submit();

    expect(dates.formatDate).not.toHaveBeenCalled();
    expect(clientsService.executeClientCommand).toHaveBeenCalledWith(clientId, 'undoWithdrawal', {
      reopenedDate: '2025-08-14',
      dateFormat: 'yyyy-MM-dd',
      locale: 'en'
    });
  });

  it('should notify and navigate after successful submission', () => {
    fillValidForm();

    component.submit();

    expect(notifier.notifyAndNavigate).toHaveBeenCalledWith(
      'clients.actions.undoWithdrawal.success',
      TestBed.inject(ActivatedRoute),
      expect.anything()
    );
  });

  it('should leave the error to the interceptor and allow a retry if the API call fails', () => {
    clientsService.executeClientCommand.mockReturnValueOnce(throwError(() => new Error('API error')));

    fillValidForm();

    component.submit();

    expect(notifier.notifyAndNavigate).not.toHaveBeenCalled();
    expect(notifier.notify).not.toHaveBeenCalled();
    expect(component.isSubmitting()).toBe(false);
  });

  it('should send the request once when submitted twice', () => {
    const response = new Subject<any>();
    clientsService.executeClientCommand.mockReturnValue(response);
    fillValidForm();

    component.submit();
    component.submit();
    fixture.detectChanges();

    expect(clientsService.executeClientCommand).toHaveBeenCalledTimes(1);
    const confirm = fixture.nativeElement.querySelector('button[color="primary"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    // The page changes a moment after the answer, so a click in between must not send it again
    response.next({});
    response.complete();
    component.submit();

    expect(clientsService.executeClientCommand).toHaveBeenCalledTimes(1);
    expect(notifier.notifyAndNavigate).toHaveBeenCalledTimes(1);
  });

  it('should not notify or navigate when the answer comes after the user left the form', () => {
    const response = new Subject<any>();
    clientsService.executeClientCommand.mockReturnValue(response);
    fillValidForm();
    component.submit();

    fixture.destroy();
    response.next({});

    expect(notifier.notifyAndNavigate).not.toHaveBeenCalled();
  });

  it('should not send the request without a date', () => {
    component.submit();

    expect(clientsService.executeClientCommand).not.toHaveBeenCalled();
  });
});
