/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountTransfersService } from '../account-transfers.service';
import { EditStandingInstructionsComponent } from './edit-standing-instructions.component';

describe('EditStandingInstructionsComponent', () => {
  let accountTransfersService: { updateStandingInstructionsData: jest.Mock };
  let formatDate: jest.Mock;

  /** What GET /standinginstructions/{id}?associations=template returns, trimmed to the fields the form reads. */
  const standingInstruction = (overrides: any = {}) => ({
    id: 1,
    name: 'Monthly loan repayment',
    fromClient: { id: 2, displayName: 'Client Two' },
    toClient: { id: 2, displayName: 'Client Two' },
    transferType: { value: 'Loan Repayment' },
    priority: { id: 1 },
    status: { id: 1 },
    fromAccountType: { id: 2, value: 'Savings Account' },
    fromAccount: { productName: 'Savings' },
    toOffice: { name: 'Head Office' },
    toAccountType: { value: 'Loan Account' },
    toAccount: { productName: 'Loan' },
    instructionType: { id: 1 },
    amount: 50,
    validFrom: '2026-07-01',
    validTill: '2026-12-31',
    recurrenceType: { id: 1 },
    recurrenceInterval: 1,
    recurrenceFrequency: { id: 2 },
    recurrenceOnDay: 5,
    recurrenceOnMonth: 7,
    ...overrides
  });

  /**
   * Builds the component for the given standing instruction and runs ngOnInit, without rendering the template.
   * @param data The resolved standing instruction.
   * @returns The initialised component.
   */
  function createComponent(data: any): EditStandingInstructionsComponent {
    accountTransfersService = { updateStandingInstructionsData: jest.fn(() => of({})) };
    formatDate = jest.fn((date: Date, format: string) =>
      date instanceof Date ? `${date.getDate()}/${date.getMonth() + 1} ${format}` : null
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        EditStandingInstructionsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        FormBuilder,
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: ActivatedRoute, useValue: { data: of({ standingInstructionsDataAndTemplate: data }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountTransfersService, useValue: accountTransfersService },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditStandingInstructionsComponent());
    component.ngOnInit();
    return component;
  }

  it('should flag a validity end that is before the validity start', () => {
    const component = createComponent(standingInstruction({ validFrom: '2026-07-01', validTill: '2026-06-01' }));

    expect(component.editStandingInstructionsForm.controls.validTill.hasError('beforeStartDate')).toBe(true);
  });

  it('should check the validity end again when the validity start changes', () => {
    const component = createComponent(standingInstruction({ validFrom: '2026-07-01', validTill: '2026-12-31' }));
    const { validFrom, validTill } = component.editStandingInstructionsForm.controls;

    validFrom.setValue(new Date(2027, 0, 15));
    expect(validTill.hasError('beforeStartDate')).toBe(true);

    validFrom.setValue(new Date(2026, 6, 1));
    expect(validTill.hasError('beforeStartDate')).toBe(false);
  });

  it('should show Within Bank when the instruction pays another client', () => {
    const component = createComponent(standingInstruction({ toClient: { id: 3, displayName: 'Client Three' } }));

    expect(component.editStandingInstructionsForm.getRawValue().destination).toBe('Within Bank');
  });

  it('should show Own Account when the instruction pays the same client', () => {
    const component = createComponent(standingInstruction());

    expect(component.editStandingInstructionsForm.getRawValue().destination).toBe('Own Account');
  });

  it('should show the saved day of the month', () => {
    const component = createComponent(standingInstruction());

    const monthDay: Date = component.editStandingInstructionsForm.value.recurrenceOnMonthDay;
    expect(monthDay.getDate()).toBe(5);
    expect(monthDay.getMonth()).toBe(6);
  });

  it('should leave the day of the month empty when none is saved', () => {
    const component = createComponent(standingInstruction({ recurrenceOnDay: 0, recurrenceOnMonth: 0 }));

    expect(component.editStandingInstructionsForm.value.recurrenceOnMonthDay).toBeNull();
  });

  it('should not send the day of the month when it is not changed', () => {
    const component = createComponent(standingInstruction());

    component.submit();

    const data = accountTransfersService.updateStandingInstructionsData.mock.calls[0][1];
    expect(data).not.toHaveProperty('recurrenceOnMonthDay');
    expect(data.monthDayFormat).toBe('dd MMMM');
  });

  it('should send the day of the month when the user changes it', () => {
    const component = createComponent(standingInstruction());
    const control = component.editStandingInstructionsForm.get('recurrenceOnMonthDay');
    control.setValue(new Date(2026, 6, 20));
    control.markAsDirty();

    component.submit();

    const data = accountTransfersService.updateStandingInstructionsData.mock.calls[0][1];
    expect(data.recurrenceOnMonthDay).toBe('20/7 dd MMMM');
  });

  it('should open and save an As per dues instruction, which has no recurrence frequency', () => {
    const dues: any = standingInstruction({
      instructionType: { id: 2 },
      recurrenceType: { id: 2 },
      recurrenceOnDay: 0,
      recurrenceOnMonth: 0
    });
    delete dues.recurrenceFrequency;
    delete dues.recurrenceInterval;
    delete dues.amount;
    const component = createComponent(dues);

    expect(component.editStandingInstructionsForm.getRawValue().name).toBe('Monthly loan repayment');
    expect(component.editStandingInstructionsForm.value.recurrenceType).toBe(2);
    expect(component.editStandingInstructionsForm.valid).toBe(true);

    component.submit();

    const data = accountTransfersService.updateStandingInstructionsData.mock.calls[0][1];
    const sent = JSON.parse(JSON.stringify(data));
    expect(sent).not.toHaveProperty('recurrenceFrequency');
    expect(sent).not.toHaveProperty('recurrenceInterval');
    expect(sent).not.toHaveProperty('amount');
  });

  describe('allow partial transfer', () => {
    const fromLoan = { fromAccountType: { id: 1, value: 'Loan Account' } };

    it('should load the saved value and turn it off again', () => {
      const component = createComponent(standingInstruction({ allowPartialTransfer: true }));
      expect(component.editStandingInstructionsForm.value.allowPartialTransfer).toBe(true);

      component.editStandingInstructionsForm.patchValue({ allowPartialTransfer: false });
      component.submit();

      const data = accountTransfersService.updateStandingInstructionsData.mock.calls[0][1];
      expect(data.allowPartialTransfer).toBe(false);
    });

    it('should be off when nothing is saved, and sent when turned on', () => {
      const component = createComponent(standingInstruction());
      expect(component.editStandingInstructionsForm.value.allowPartialTransfer).toBe(false);

      component.editStandingInstructionsForm.patchValue({ allowPartialTransfer: true });
      component.submit();

      const data = accountTransfersService.updateStandingInstructionsData.mock.calls[0][1];
      expect(data.allowPartialTransfer).toBe(true);
    });

    it('should not be sent for a loan account', () => {
      createComponent(standingInstruction(fromLoan)).submit();

      const data = accountTransfersService.updateStandingInstructionsData.mock.calls[0][1];
      expect(data).not.toHaveProperty('allowPartialTransfer');
    });

    it.each([
      { source: 'savings', overrides: {}, shown: true },
      { source: 'loan', overrides: fromLoan, shown: false }
    ])('should show the option for a $source account: $shown', ({ overrides, shown }) => {
      createComponent(standingInstruction(overrides));
      const fixture = TestBed.createComponent(EditStandingInstructionsComponent);
      fixture.detectChanges();

      const option = fixture.nativeElement.querySelector('[formControlName="allowPartialTransfer"]');
      expect(option !== null).toBe(shown);
    });
  });
});
