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
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { AccountingService } from '../accounting.service';
import { ProvisioningEntriesComponent } from './provisioning-entries.component';

describe('ProvisioningEntriesComponent', () => {
  let fixture: ComponentFixture<ProvisioningEntriesComponent>;

  beforeEach(async () => {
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
        { provide: AccountingService, useValue: { createProvisioningEntry: jest.fn() } },
        { provide: PendingApprovalService, useValue: {} },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { name: 'English', code: 'en' } }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              provisioningEntries: {
                pageItems: [
                  {
                    id: 3,
                    createdUser: 'mifos',
                    createdDate: [
                      2026,
                      12,
                      20
                    ],
                    journalEntry: false
                  }
                ]
              }
            })
          }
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
});
