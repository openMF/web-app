/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { AccountingService } from '../accounting.service';
import { ProvisioningEntriesComponent } from './provisioning-entries.component';

describe('ProvisioningEntriesComponent', () => {
  let fixture: ComponentFixture<ProvisioningEntriesComponent>;
  let recreateProvisioningEntries: jest.Mock;

  // The API sends createdDate as [year, month, day].
  const provisioningEntries = [
    { id: 1, createdUser: 'september', createdDate: [
        2026,
        9,
        1
      ], journalEntry: false },
    { id: 2, createdUser: 'december', createdDate: [
        2026,
        12,
        20
      ], journalEntry: false },
    { id: 3, createdUser: 'february', createdDate: [
        2026,
        2,
        15
      ], journalEntry: false },
    { id: 4, createdUser: 'last-year', createdDate: [
        2025,
        11,
        30
      ], journalEntry: false }
  ];

  const createdByColumn = () =>
    Array.from(fixture.nativeElement.querySelectorAll('td.mat-column-createdUser') as NodeListOf<HTMLElement>).map(
      (cell) => cell.textContent.trim()
    );

  const clickCreatedOnHeader = () => {
    fixture.nativeElement.querySelector('th.mat-column-createdDate .mat-sort-header-container').click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    recreateProvisioningEntries = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        ProvisioningEntriesComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        DatePipe,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: AccountingService, useValue: { createProvisioningEntry: jest.fn(), recreateProvisioningEntries } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { name: 'English', code: 'en' } }
        },
        {
          provide: ActivatedRoute,
          useValue: { data: of({ provisioningEntries: { pageItems: provisioningEntries } }) }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ProvisioningEntriesComponent);
    fixture.detectChanges();
  });

  it('should show the created on date in the date format from the settings', () => {
    const cells = Array.from(fixture.nativeElement.querySelectorAll('td') as NodeListOf<HTMLElement>).map((cell) =>
      cell.textContent.trim()
    );

    expect(cells).toContain('20 December 2026');
    expect(cells).not.toContain('2026,12,20');
  });

  it('should sort by created on date from oldest to newest', () => {
    clickCreatedOnHeader();

    expect(createdByColumn()).toEqual([
      'last-year',
      'february',
      'september',
      'december'
    ]);
  });

  it('should sort by created on date from newest to oldest', () => {
    clickCreatedOnHeader();
    clickCreatedOnHeader();

    expect(createdByColumn()).toEqual([
      'december',
      'september',
      'february',
      'last-year'
    ]);
  });

  it('should still sort the created by column by name', () => {
    fixture.nativeElement.querySelector('th.mat-column-createdUser .mat-sort-header-container').click();
    fixture.detectChanges();

    expect(createdByColumn()).toEqual([
      'december',
      'february',
      'last-year',
      'september'
    ]);
  });

  describe('Recreate', () => {
    const recreateButtons = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('td.mat-column-recreateProvisioning button'));

    it('recreates the entry once when Recreate is clicked again before Fineract answers', () => {
      const recreated = new Subject<any>();
      recreateProvisioningEntries.mockReturnValue(recreated);
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      recreateButtons()[0].click();
      recreateButtons()[0].click();
      fixture.detectChanges();

      expect(recreateProvisioningEntries).toHaveBeenCalledTimes(1);
      expect(recreateProvisioningEntries).toHaveBeenCalledWith(1);
      // No entry can be recreated while another one is.
      expect(recreateButtons().every((button) => button.disabled)).toBe(true);

      recreated.next({ resourceId: 1 });

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.mock.calls[0][0]).toEqual([
        'view',
        1
      ]);
    });

    it('lets the user recreate the entry again after Fineract refuses it', () => {
      const refused = new Subject<any>();
      recreateProvisioningEntries.mockReturnValueOnce(refused).mockReturnValueOnce(new Subject<any>());

      recreateButtons()[0].click();
      // Render the pending state first, so only the error handler can enable Recreate again.
      fixture.detectChanges();
      expect(recreateButtons()[0].disabled).toBe(true);
      refused.error(new Error('Refused'));
      fixture.detectChanges();
      expect(recreateButtons()[0].disabled).toBe(false);

      recreateButtons()[0].click();

      expect(recreateProvisioningEntries).toHaveBeenCalledTimes(2);
    });
  });
});
