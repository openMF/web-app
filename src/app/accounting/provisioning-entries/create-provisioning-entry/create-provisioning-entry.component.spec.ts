/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountingService } from '../../accounting.service';
import { CreateProvisioningEntryComponent } from './create-provisioning-entry.component';

describe('CreateProvisioningEntryComponent', () => {
  let fixture: ComponentFixture<CreateProvisioningEntryComponent>;
  let createProvisioningEntry: jest.Mock;
  let formatDate: jest.Mock;
  let navigate: jest.Spied<Router['navigate']>;

  /** The request Create Provisioning Entry sends for 30 December 2026. */
  const entryFor30December = {
    date: '30 December 2026',
    createjournalentries: false,
    locale: 'en',
    dateFormat: 'dd MMMM yyyy'
  };

  beforeEach(async () => {
    createProvisioningEntry = jest.fn();
    formatDate = jest.fn(() => '30 December 2026');
    await TestBed.configureTestingModule({
      imports: [
        CreateProvisioningEntryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideAnimationsAsync(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { params: {} }, pathFromRoot: [] } },
        { provide: AccountingService, useValue: { createProvisioningEntry } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2027, 0, 1), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(CreateProvisioningEntryComponent);
    fixture.detectChanges();
    fixture.componentInstance.provisioningEntryForm.controls.date.setValue(new Date(2026, 11, 30));
    fixture.detectChanges();
  });

  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

  it('creates one provisioning entry when Submit is clicked again before Fineract answers', () => {
    const created = new Subject<any>();
    createProvisioningEntry.mockReturnValue(created);

    submitButton().click();
    submitButton().click();
    fixture.detectChanges();

    expect(createProvisioningEntry).toHaveBeenCalledTimes(1);
    expect(createProvisioningEntry).toHaveBeenCalledWith(entryFor30December);
    expect(submitButton().disabled).toBe(true);

    created.next({ resourceId: 7 });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toEqual([
      '../view',
      7
    ]);
  });

  it('sends nothing more after the entry was created, while the page opens it', () => {
    createProvisioningEntry.mockReturnValue(of({ resourceId: 7 }));

    submitButton().click();
    fixture.componentInstance.submit();

    expect(createProvisioningEntry).toHaveBeenCalledTimes(1);
  });

  it('lets the user send the entry again after Fineract refuses it', () => {
    const refused = new Subject<any>();
    createProvisioningEntry.mockReturnValueOnce(refused).mockReturnValueOnce(of({ resourceId: 7 }));

    submitButton().click();
    // Render the pending state first, so only the error handler can enable Submit again.
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);
    refused.error(new Error('Refused'));
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);

    submitButton().click();

    expect(createProvisioningEntry).toHaveBeenCalledTimes(2);
    expect(createProvisioningEntry.mock.calls[1][0]).toEqual(entryFor30December);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('leaves Submit usable when the request cannot be built', () => {
    formatDate.mockImplementationOnce(() => {
      throw new Error('Cannot format the date');
    });

    expect(() => fixture.componentInstance.submit()).toThrow('Cannot format the date');
    expect(fixture.componentInstance.isSubmitting()).toBe(false);
    expect(createProvisioningEntry).not.toHaveBeenCalled();

    createProvisioningEntry.mockReturnValue(new Subject<any>());
    submitButton().click();

    expect(createProvisioningEntry).toHaveBeenCalledTimes(1);
    expect(createProvisioningEntry).toHaveBeenCalledWith(entryFor30December);
  });
});
