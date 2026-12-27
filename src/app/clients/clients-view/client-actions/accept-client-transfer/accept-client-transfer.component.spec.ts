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
import { AcceptClientTransferComponent } from './accept-client-transfer.component';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ClientActionNotifierService } from '../client-action-notifier.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest } from '@jest/globals';

describe('AcceptClientTransferComponent', () => {
  let component: AcceptClientTransferComponent;
  let fixture: ComponentFixture<AcceptClientTransferComponent>;

  let clientsService: Partial<jest.Mocked<ClientsService>>;
  let settingsService: Partial<SettingsService>;
  let dates: Partial<jest.Mocked<Dates>>;
  let notifier: Partial<jest.Mocked<ClientActionNotifierService>>;

  const clientId = '456';
  const transferDate = new Date(2025, 10, 1).toISOString();

  const setup = async (groups: any[] | null = null) => {
    clientsService = {
      executeClientCommand: jest.fn(() => of({}))
    };

    settingsService = {
      language: { code: 'en' },
      dateFormat: 'dd MMMM yyyy'
    } as SettingsService;

    dates = {
      formatDate: jest.fn(() => '01 November 2025'),
      parseDate: jest.fn((value: any) =>
        Array.isArray(value) ? new Date(value[0], value[1] - 1, value[2]) : new Date(value)
      )
    };

    notifier = {
      notifyAndNavigate: jest.fn(),
      notify: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [
        AcceptClientTransferComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ clientActionData: { transferDate, groups } }),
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

    fixture = TestBed.createComponent(AcceptClientTransferComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const confirmButton = () => fixture.nativeElement.querySelector('button[color="primary"]');

  it('should initialize correctly', async () => {
    await setup();

    expect(component.clientId).toBe(clientId);
    expect(component.acceptClientTransferForm).toBeDefined();
  });

  it('should accept the transfer without a group for a client who is not in a group', async () => {
    await setup();
    expect(fixture.nativeElement.querySelector('mat-select')).toBeNull();
    expect(confirmButton().disabled).toBe(false);

    component.submit();
    expect(clientsService.executeClientCommand).toHaveBeenCalledWith(clientId, 'acceptTransfer', { note: '' });
  });

  it('should need a destination group for a client who is in a group', async () => {
    await setup([{ id: 72, name: 'North Group', active: true }]);
    expect(fixture.nativeElement.querySelector('mat-select')).not.toBeNull();
    expect(confirmButton().disabled).toBe(true);

    component.acceptClientTransferForm.patchValue({ destinationGroupId: 72 });
    fixture.detectChanges();
    expect(confirmButton().disabled).toBe(false);

    component.submit();
    expect(clientsService.executeClientCommand).toHaveBeenCalledWith(clientId, 'acceptTransfer', {
      note: '',
      destinationGroupId: 72
    });
  });

  it('should tell the user when the new office has no active group', async () => {
    await setup([]);
    expect(fixture.nativeElement.textContent).toContain('clients.actions.acceptTransfer.noActiveGroup');
    expect(confirmButton().disabled).toBe(true);
  });

  it('should notify and navigate after successful submission', async () => {
    await setup();
    component.submit();

    expect(notifier.notifyAndNavigate).toHaveBeenCalledWith(
      'clients.actions.acceptTransfer.success',
      TestBed.inject(ActivatedRoute),
      expect.anything()
    );
  });

  it('should stay on the page and not hide the reason if API call fails', async () => {
    await setup();
    (clientsService.executeClientCommand as jest.Mock).mockReturnValueOnce(throwError(() => new Error('API error')));

    component.submit();

    expect(notifier.notify).not.toHaveBeenCalled();
    expect(notifier.notifyAndNavigate).not.toHaveBeenCalled();
  });
});
