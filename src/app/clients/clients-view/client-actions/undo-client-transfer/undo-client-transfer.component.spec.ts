/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { UndoClientTransferComponent } from './undo-client-transfer.component';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ClientActionNotifierService } from '../client-action-notifier.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

describe('UndoClientTransferComponent', () => {
  let component: UndoClientTransferComponent;
  let fixture: ComponentFixture<UndoClientTransferComponent>;

  let clientsService: jest.Mocked<ClientsService>;
  let settingsService: SettingsService;
  let dates: jest.Mocked<Dates>;
  let notifier: jest.Mocked<ClientActionNotifierService>;

  const clientId = '456';
  const transferDate = new Date(2025, 10, 1).toISOString();

  const setup = async (clientActionData: string | null = transferDate) => {
    clientsService = {
      executeClientCommand: jest.fn(() => of({}))
    } as any;

    settingsService = {
      language: { code: 'en' },
      dateFormat: 'dd MMMM yyyy'
    } as any;

    dates = {
      formatDate: jest.fn(() => '01 November 2025'),
      parseDate: (value: any) => (Array.isArray(value) ? new Date(value[0], value[1] - 1, value[2]) : new Date(value))
    } as any;

    notifier = { notifyAndNavigate: jest.fn() } as any;

    await TestBed.configureTestingModule({
      imports: [
        UndoClientTransferComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ clientActionData }),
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

    fixture = TestBed.createComponent(UndoClientTransferComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const transferDateInput = () => fixture.nativeElement.querySelector('input[formControlName="transferDate"]');
  const confirmButton = () => fixture.nativeElement.querySelector('button[color="primary"]') as HTMLButtonElement;

  beforeEach(() => setup());

  it('should initialize correctly', () => {
    expect(component.clientId).toBe(clientId);
    expect(component.undoClientTransferForm).toBeDefined();
  });

  it('should call API with withdrawTransfer command on submit', () => {
    component.submit();

    expect(clientsService.executeClientCommand).toHaveBeenCalledWith(clientId, 'withdrawTransfer', expect.any(Object));
  });

  it('should notify and navigate after successful submission', () => {
    component.submit();

    expect(notifier.notifyAndNavigate).toHaveBeenCalledWith(
      'clients.actions.undoTransfer.success',
      TestBed.inject(ActivatedRoute),
      expect.anything()
    );
  });

  it('should not notify and navigate if API call fails', () => {
    clientsService.executeClientCommand.mockReturnValueOnce(throwError(() => new Error('API error')));

    component.submit();

    expect(notifier.notifyAndNavigate).not.toHaveBeenCalled();
  });

  it('should show the date of a transfer in progress', () => {
    expect(transferDateInput()).not.toBeNull();
  });

  // Fineract clears the transfer date when the new office rejects the transfer.
  it('should undo the transfer of a client on hold, which has no transfer date', async () => {
    TestBed.resetTestingModule();
    await setup(null);

    expect(transferDateInput()).toBeNull();
    expect(confirmButton().disabled).toBe(false);

    component.undoClientTransferForm.patchValue({ note: 'Stays in this office' });
    confirmButton().click();

    expect(clientsService.executeClientCommand).toHaveBeenCalledWith(clientId, 'withdrawTransfer', {
      note: 'Stays in this office'
    });
  });
});
