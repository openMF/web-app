/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { CentersService } from '../centers.service';
import { EditCenterComponent } from './edit-center.component';

describe('EditCenterComponent', () => {
  let fixture: ComponentFixture<EditCenterComponent>;
  let executeEditCenter: jest.Mock;

  const pendingCenter = {
    id: 7,
    name: 'North Center',
    staffId: 1,
    externalId: 'north-center',
    status: { id: 100, value: 'Pending' },
    staffOptions: [{ id: 1, displayName: 'Officer, Loan' }]
  };

  async function openEditPage(businessDate: Date): Promise<void> {
    executeEditCenter = jest.fn(() => of({}));
    await TestBed.configureTestingModule({
      imports: [
        EditCenterComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ centerData: pendingCenter }) } },
        { provide: CentersService, useValue: { executeEditCenter } },
        {
          provide: SettingsService,
          useValue: { businessDate, language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        }
      ]
    }).compileComponents();
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(EditCenterComponent);
    fixture.detectChanges();
  }

  function rename(name: string): void {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="name"]');
    input.value = name;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  const confirmButton = (): HTMLButtonElement => fixture.nativeElement.querySelector('button[color="primary"]');

  it('does not send an activation date when a pending center is renamed', async () => {
    await openEditPage(new Date());

    rename('South Center');
    confirmButton().click();

    expect(executeEditCenter).toHaveBeenCalledWith(7, {
      name: 'South Center',
      staffId: 1,
      externalId: 'north-center',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
  });

  it('lets a pending center be saved when the business date is behind today', async () => {
    await openEditPage(new Date(2026, 9, 20));

    rename('South Center');

    expect(confirmButton().disabled).toBe(false);
  });
});
