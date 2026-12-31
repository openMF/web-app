/**
 * Copyright since 2026 Mifos Initiative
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

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { SavingsService } from '../../savings.service';
import { ManageSavingsAccountComponent } from './manage-savings-account.component';

describe('ManageSavingsAccountComponent', () => {
  let fixture: ComponentFixture<ManageSavingsAccountComponent>;
  let executeSavingsAccountTransactionsCommand: jest.Mock;
  let executeSavingsAccountCommand: jest.Mock;
  let navigate: jest.SpyInstance;

  /** Opens the page for one of its actions, as the More menu does ('Hold Amount', 'Block Account', ...). */
  const openPage = async (action: string, lienLimit: number | null = null) => {
    executeSavingsAccountTransactionsCommand = jest.fn();
    executeSavingsAccountCommand = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        ManageSavingsAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideAnimationsAsync(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { name: action, savingAccountId: '41' } } }
        },
        {
          provide: SavingsService,
          useValue: { executeSavingsAccountTransactionsCommand, executeSavingsAccountCommand }
        },
        {
          provide: SystemService,
          useValue: {
            getCodes: () =>
              of([
                { id: 1, name: 'SavingsTransactionFreezeReasons' },
                { id: 2, name: 'SavingsAccountBlockReasons' }
              ]),
            getCodeValues: () => of([{ id: 7, name: 'Card' }])
          }
        },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 29), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          // Only a date picked in the form can be formatted; text means it was formatted before.
          useValue: { formatDate: (date: unknown) => (date instanceof Date ? '29 December 2026' : 'formatted twice') }
        }
      ]
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ManageSavingsAccountComponent);
    fixture.componentRef.setInput('lienLimit', lienLimit);
    fixture.detectChanges();
  };

  /** Fills the form the way the user would, then renders it. */
  const fill = (values: Record<string, unknown>) => {
    fixture.componentInstance.manageSavingsAccountForm.patchValue(values);
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };

  const confirmButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

  describe('Hold Amount', () => {
    beforeEach(async () => {
      await openPage('Hold Amount');
      fill({ reasonForBlock: 7, transactionDate: new Date(2026, 11, 29), transactionAmount: 5 });
    });

    it('holds the amount once when Confirm is clicked again before Fineract answers', () => {
      const held = new Subject<any>();
      executeSavingsAccountTransactionsCommand.mockReturnValue(held);

      confirmButton().click();
      confirmButton().click();
      fixture.detectChanges();

      expect(executeSavingsAccountTransactionsCommand).toHaveBeenCalledTimes(1);
      expect(executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith('41', 'holdAmount', {
        reasonForBlock: 7,
        transactionDate: '29 December 2026',
        transactionAmount: 5,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
      expect(confirmButton().disabled).toBe(true);

      held.next({ resourceId: 6232 });

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('lets the user hold the amount again after Fineract refuses it', () => {
      const refused = new Subject<any>();
      executeSavingsAccountTransactionsCommand
        .mockReturnValueOnce(refused)
        .mockReturnValueOnce(of({ resourceId: 6232 }));

      confirmButton().click();
      // Render the pending state first, so only the error handler can enable Confirm again.
      fixture.detectChanges();
      expect(confirmButton().disabled).toBe(true);
      refused.error(new Error('Refused'));
      fixture.detectChanges();
      expect(confirmButton().disabled).toBe(false);

      confirmButton().click();

      expect(executeSavingsAccountTransactionsCommand).toHaveBeenCalledTimes(2);
      expect(executeSavingsAccountTransactionsCommand.mock.calls[1][2]).toEqual(
        executeSavingsAccountTransactionsCommand.mock.calls[0][2]
      );
      expect(executeSavingsAccountTransactionsCommand.mock.calls[1][2].transactionDate).toBe('29 December 2026');
      expect(navigate).toHaveBeenCalledTimes(1);
    });
  });

  describe('Hold as Lien', () => {
    const hold = { reasonForBlock: 7, transactionDate: new Date(2026, 11, 29) };
    const checkbox = (): HTMLElement | null => fixture.nativeElement.querySelector('mat-checkbox');
    const amount = () => fixture.componentInstance.manageSavingsAccountForm.get('transactionAmount');
    const sentHold = () => executeSavingsAccountTransactionsCommand.mock.calls[0][2];

    it('is not offered when the account does not allow liens', async () => {
      await openPage('Hold Amount');
      expect(checkbox()).toBeNull();
    });

    it('is not offered on the block actions', async () => {
      await openPage('Block Account', 500);
      expect(checkbox()).toBeNull();
      expect(fixture.componentInstance.manageSavingsAccountForm.contains('lienAllowed')).toBe(false);
    });

    it('shows the limit and marks the hold as a lien when it is ticked', async () => {
      await openPage('Hold Amount', 500);
      executeSavingsAccountTransactionsCommand.mockReturnValue(of({ resourceId: 1 }));
      expect(checkbox()?.textContent).toContain('500.00');

      fill({ ...hold, transactionAmount: 150, lienAllowed: true });
      confirmButton().click();

      expect(sentHold()).toEqual(expect.objectContaining({ transactionAmount: 150, lienAllowed: true }));
    });

    it('shows a limit with more than two decimals in full, so the shown limit can be held', async () => {
      await openPage('Hold Amount', 500.005);
      expect(checkbox()?.textContent).toContain('500.005');

      fill({ ...hold, transactionAmount: 500.005, lienAllowed: true });
      expect(confirmButton().disabled).toBe(false);
    });

    it('sends a normal hold without the flag when it is not ticked', async () => {
      await openPage('Hold Amount', 500);
      executeSavingsAccountTransactionsCommand.mockReturnValue(of({ resourceId: 1 }));

      fill({ ...hold, transactionAmount: 700 });
      confirmButton().click();

      expect(sentHold()).not.toHaveProperty('lienAllowed');
    });

    it('checks the amount against the limit only while it is ticked', async () => {
      await openPage('Hold Amount', 500);
      fill({ ...hold, transactionAmount: 700 });
      expect(confirmButton().disabled).toBe(false);

      fill({ lienAllowed: true });
      expect(amount()?.getError('outOfRange')).toEqual({ min: null, max: 500 });
      expect(amount()?.touched).toBe(true);
      expect(confirmButton().disabled).toBe(true);

      fill({ transactionAmount: 500 });
      expect(confirmButton().disabled).toBe(false);

      fill({ transactionAmount: 700, lienAllowed: false });
      expect(confirmButton().disabled).toBe(false);
    });
  });

  describe('Block Account', () => {
    beforeEach(async () => {
      await openPage('Block Account');
      fill({ reasonForBlock: 7 });
    });

    it('blocks the account once when Confirm is clicked again before Fineract answers', () => {
      const blocked = new Subject<any>();
      executeSavingsAccountCommand.mockReturnValue(blocked);

      confirmButton().click();
      confirmButton().click();
      fixture.detectChanges();

      expect(executeSavingsAccountCommand).toHaveBeenCalledTimes(1);
      expect(executeSavingsAccountCommand).toHaveBeenCalledWith('41', 'block', { reasonForBlock: 7 });
      expect(confirmButton().disabled).toBe(true);

      blocked.next({ resourceId: 41 });

      expect(navigate).toHaveBeenCalledTimes(1);
    });
  });
});
