/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, jest } from '@jest/globals';
import { of } from 'rxjs';

import { ForceWithdrawalSetting } from '../models/force-withdrawal-setting.model';
import { SavingAccountActionsComponent } from './saving-account-actions.component';

describe('SavingAccountActionsComponent', () => {
  const open = async (setting: ForceWithdrawalSetting): Promise<HTMLElement> => {
    await TestBed.configureTestingModule({
      imports: [
        SavingAccountActionsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountActionData: { forceWithdrawal: { account: {}, setting } } }),
            snapshot: { params: { name: 'Force Withdrawal', savingAccountId: '42' } }
          }
        }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(SavingAccountActionsComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const retryButton = (page: HTMLElement) =>
    Array.from(page.querySelectorAll('button')).find((button) => button.textContent.includes('Retry'));

  it('explains why Force Withdrawal cannot be used when it is opened by its address', async () => {
    const page = await open({ enabled: false, limit: 0 });

    expect(page.querySelector('[role="alert"]').textContent).toContain('labels.text.Forced withdrawal not available');
    expect(page.querySelector('mifosx-savings-transactions')).toBeNull();
    expect(retryButton(page)).toBeUndefined();
  });

  it('offers to read the Force Withdrawal setting again when that failed', async () => {
    const page = await open({ enabled: false, limit: 0, lookupFailed: true });
    const router = TestBed.inject(Router);
    const address = '/clients/7/savings-accounts/42/actions/Force%20Withdrawal';
    jest.spyOn(router, 'url', 'get').mockReturnValue(address);
    const navigate = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    expect(page.querySelector('[role="alert"]').textContent).toContain(
      'labels.text.Forced withdrawal setting not loaded'
    );
    retryButton(page).click();
    await Promise.resolve();

    expect(navigate).toHaveBeenNthCalledWith(1, '/clients/7/savings-accounts', { skipLocationChange: true });
    expect(navigate).toHaveBeenNthCalledWith(2, address);
  });
});
