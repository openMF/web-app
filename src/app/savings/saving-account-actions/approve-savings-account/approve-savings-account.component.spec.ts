/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsService } from 'app/savings/savings.service';
import { ApproveSavingsAccountComponent } from './approve-savings-account.component';

describe('ApproveSavingsAccountComponent', () => {
  let component: ApproveSavingsAccountComponent;
  let fixture: ComponentFixture<ApproveSavingsAccountComponent>;
  let savingsService: { executeSavingsAccountCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  const accountId = '5';
  const approvedOnDate = new Date(2026, 0, 2);

  beforeEach(async () => {
    savingsService = { executeSavingsAccountCommand: jest.fn(() => of({ resourceId: 5 })) };
    router = { navigate: jest.fn(() => Promise.resolve(true)) };
    pendingApproval = { handle: jest.fn(() => false) };

    await TestBed.configureTestingModule({
      imports: [
        ApproveSavingsAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { params: { savingAccountId: accountId } } } },
        { provide: Router, useValue: router },
        { provide: SavingsService, useValue: savingsService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        {
          provide: SettingsService,
          useValue: { businessDate: approvedOnDate, language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '02 January 2026') } },
        provideNativeDateAdapter(),
        provideNoopAnimations()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ApproveSavingsAccountComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should approve the account and open its transactions', () => {
    component.approveSavingsAccountForm.patchValue({ approvedOnDate });

    component.submit();

    expect(savingsService.executeSavingsAccountCommand).toHaveBeenCalledWith(accountId, 'approve', {
      approvedOnDate: '02 January 2026',
      note: '',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    expect(pendingApproval.handle).toHaveBeenCalledWith({ resourceId: 5 });
    expect(router.navigate).toHaveBeenCalledWith(['../../transactions'], {
      relativeTo: TestBed.inject(ActivatedRoute)
    });
  });

  it('should report an approval that maker-checker held for a checker', () => {
    const response = { commandId: 14, resourceId: 5, rollbackTransaction: true };
    savingsService.executeSavingsAccountCommand.mockReturnValue(of(response));
    component.approveSavingsAccountForm.patchValue({ approvedOnDate });

    component.submit();

    expect(pendingApproval.handle).toHaveBeenCalledWith(response);
  });
});
