/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountTransfersService } from '../account-transfers.service';
import { CreateStandingInstructionsComponent } from './create-standing-instructions.component';

describe('CreateStandingInstructionsComponent', () => {
  let getStandingInstructionsTemplate: jest.Mock;
  let createStandingInstructions: jest.Mock;

  /**
   * Builds the component and runs ngOnInit, without rendering the template.
   * @returns The initialised component.
   */
  function createComponent(): CreateStandingInstructionsComponent {
    getStandingInstructionsTemplate = jest.fn(() => of({}));
    createStandingInstructions = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ standingIntructionsTemplate: { fromClient: { displayName: 'Client Two' } } }),
            snapshot: { queryParams: { officeId: '1', accountType: 'fromsavings' } },
            parent: { snapshot: { params: { clientId: '2' } } }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountTransfersService, useValue: { getStandingInstructionsTemplate, createStandingInstructions } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateStandingInstructionsComponent());
    component.ngOnInit();
    return component;
  }

  it('should flag a validity end that is before the validity start', () => {
    const { validFrom, validTill } = createComponent().createStandingInstructionsForm.controls;

    validFrom.setValue(new Date(2026, 11, 13));
    validTill.setValue(new Date(2026, 11, 1));

    expect(validTill.hasError('beforeStartDate')).toBe(true);
  });

  it('should accept a validity end on or after the validity start', () => {
    const { validFrom, validTill } = createComponent().createStandingInstructionsForm.controls;

    validFrom.setValue(new Date(2026, 11, 13));
    validTill.setValue(new Date(2026, 11, 13));

    expect(validTill.valid).toBe(true);
  });

  it('should check the validity end again when the validity start changes', () => {
    const { validFrom, validTill } = createComponent().createStandingInstructionsForm.controls;
    validFrom.setValue(new Date(2026, 11, 1));
    validTill.setValue(new Date(2026, 11, 10));

    validFrom.setValue(new Date(2026, 11, 20));

    expect(validTill.hasError('beforeStartDate')).toBe(true);
  });

  describe('when the beneficiary details change', () => {
    const oldAccount = { toOfficeId: 1, toClientId: 5, toAccountType: 2, toAccountId: 349 };

    /** Selects a beneficiary and an account, like the user does before changing something. */
    function createWithAccount(): CreateStandingInstructionsComponent {
      const component = createComponent();
      component.createStandingInstructionsForm.patchValue(oldAccount);
      component.toAccountData = [{ id: 349 }];
      return component;
    }

    it('should clear the account when the beneficiary changes', () => {
      const component = createWithAccount();
      const form = component.createStandingInstructionsForm;

      form.controls.toClientId.setValue(6);

      expect(form.value).toMatchObject({ toOfficeId: 1, toClientId: 6, toAccountType: 2, toAccountId: '' });
      expect(form.controls.toAccountId.hasError('required')).toBe(true);
      expect(component.toAccountData).toEqual([]);
    });

    it('should clear the account when the account type changes', () => {
      const form = createWithAccount().createStandingInstructionsForm;

      form.controls.toAccountType.setValue(1);

      expect(form.value).toMatchObject({ toClientId: 5, toAccountId: '' });
    });

    it('should clear the beneficiary and the account when the office changes', () => {
      const form = createWithAccount().createStandingInstructionsForm;

      form.controls.toOfficeId.setValue(3);

      expect(form.value).toMatchObject({ toOfficeId: 3, toClientId: '', toAccountId: '' });
    });

    it('should clear the account and select the own client when the destination is own account', () => {
      const form = createWithAccount().createStandingInstructionsForm;

      form.controls.destination.setValue(1);

      expect(form.value).toMatchObject({ toOfficeId: '1', toClientId: '2', toAccountId: '' });
      expect(getStandingInstructionsTemplate.mock.calls[0][3]).not.toHaveProperty('toAccountId');
    });

    it('should keep the other fields', () => {
      const form = createWithAccount().createStandingInstructionsForm;
      form.patchValue({ name: 'Rent', fromAccountId: 348, amount: 25 });

      form.controls.toClientId.setValue(6);

      expect(form.value).toMatchObject({ name: 'Rent', fromAccountId: 348, amount: 25 });
    });

    it('should ignore a late response for the old beneficiary', () => {
      const component = createWithAccount();
      const oldResponse = new Subject<any>();
      const newResponse = new Subject<any>();
      getStandingInstructionsTemplate.mockReturnValueOnce(oldResponse).mockReturnValueOnce(newResponse);

      component.changeEvent();
      component.createStandingInstructionsForm.controls.toClientId.setValue(6);
      component.changeEvent();
      newResponse.next({ toAccountOptions: [{ id: 350 }] });
      oldResponse.next({ toAccountOptions: [{ id: 349 }] });

      expect(component.toAccountData).toEqual([{ id: 350 }]);
    });

    it('should ignore a late own account response after switching back to other bank', () => {
      const component = createWithAccount();
      const { destination } = component.createStandingInstructionsForm.controls;
      const ownResponse = new Subject<any>();
      const newResponse = new Subject<any>();
      getStandingInstructionsTemplate.mockReturnValueOnce(ownResponse).mockReturnValueOnce(newResponse);

      destination.setValue(1);
      destination.setValue(2);
      newResponse.next({ fromAccountOptions: [{ id: 348 }], toAccountOptions: [] });
      ownResponse.next({ toAccountOptions: [{ id: 364 }] });

      expect(component.toAccountData).toEqual([]);
      expect(component.fromAccountData).toEqual([{ id: 348 }]);
    });
  });

  describe('submission protection', () => {
    it('sends one request until the current submission completes', () => {
      const component = createComponent();
      const pending = new Subject<any>();
      createStandingInstructions.mockReturnValue(pending);

      component.submit();
      component.submit();

      expect(createStandingInstructions).toHaveBeenCalledTimes(1);
      expect(component.isSubmitting).toBe(true);
      pending.next({ resourceId: 1 });
      pending.complete();
      expect(component.isSubmitting).toBe(false);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledTimes(1);
    });

    it('allows retry after a failed request without navigating', () => {
      const component = createComponent();
      const pending = new Subject<any>();
      createStandingInstructions.mockReturnValueOnce(pending);

      component.submit();
      pending.error(new Error('Request failed'));

      expect(component.isSubmitting).toBe(false);
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
      component.submit();
      expect(createStandingInstructions).toHaveBeenCalledTimes(2);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledTimes(1);
    });

    it('disables Submit while an otherwise valid form is being submitted', () => {
      TestBed.configureTestingModule({
        imports: [
          CreateStandingInstructionsComponent,
          TranslateModule.forRoot()
        ],
        providers: [
          provideNativeDateAdapter(),
          provideNoopAnimations(),
          { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
        ]
      });
      createComponent();
      const pending = new Subject<any>();
      createStandingInstructions.mockReturnValue(pending);
      const fixture = TestBed.createComponent(CreateStandingInstructionsComponent);
      fixture.detectChanges();
      const component = fixture.componentInstance;
      component.createStandingInstructionsForm.patchValue({
        name: 'Rent',
        transferType: 1,
        priority: 1,
        status: 1,
        fromAccountType: 2,
        fromAccountId: 101,
        destination: 1,
        toAccountType: 2,
        toAccountId: 102,
        instructionType: 1,
        amount: 25,
        validFrom: new Date(2027, 0, 2),
        validTill: new Date(2027, 11, 31),
        recurrenceType: 1,
        recurrenceInterval: 1,
        recurrenceFrequency: 0
      });
      fixture.componentRef.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(component.createStandingInstructionsForm.valid).toBe(true);
      const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((element: HTMLButtonElement) =>
        element.textContent.includes('labels.buttons.Submit')
      ) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      button.click();
      fixture.detectChanges();
      expect(button.disabled).toBe(true);
      button.click();
      expect(createStandingInstructions).toHaveBeenCalledTimes(1);

      pending.error(new Error('Request failed'));
      fixture.detectChanges();
      expect(button.disabled).toBe(false);
    });
  });

  describe('allow partial transfer', () => {
    const savings = 2;
    const loan = 1;

    it('should be off by default for a savings account', () => {
      const component = createComponent();
      component.createStandingInstructionsForm.patchValue({ fromAccountType: savings });

      component.submit();

      expect(createStandingInstructions.mock.calls[0][0].allowPartialTransfer).toBe(false);
    });

    it('should be sent when it is turned on', () => {
      const component = createComponent();
      component.createStandingInstructionsForm.patchValue({ fromAccountType: savings, allowPartialTransfer: true });

      component.submit();

      expect(createStandingInstructions.mock.calls[0][0].allowPartialTransfer).toBe(true);
    });

    it('should not be sent when the source is changed to a loan account', () => {
      const component = createComponent();
      component.createStandingInstructionsForm.patchValue({ fromAccountType: savings, allowPartialTransfer: true });
      component.createStandingInstructionsForm.patchValue({ fromAccountType: loan });

      component.submit();

      expect(createStandingInstructions.mock.calls[0][0]).not.toHaveProperty('allowPartialTransfer');
    });

    it('should not be sent when the dropdown options are loaded', () => {
      const component = createComponent();
      component.createStandingInstructionsForm.patchValue({ fromAccountType: savings, allowPartialTransfer: true });

      component.changeEvent();

      expect(getStandingInstructionsTemplate.mock.calls[0][3]).toEqual({ fromAccountType: savings });
    });

    it('should still be sent when a dropdown was the last thing changed', () => {
      const component = createComponent();
      component.createStandingInstructionsForm.patchValue({ fromAccountType: savings, allowPartialTransfer: true });

      component.changeEvent();
      component.submit();

      expect(createStandingInstructions.mock.calls[0][0].allowPartialTransfer).toBe(true);
    });

    it('should show the option only for a savings account', () => {
      TestBed.configureTestingModule({
        imports: [
          CreateStandingInstructionsComponent,
          TranslateModule.forRoot()
        ],
        providers: [
          provideNativeDateAdapter(),
          provideNoopAnimations(),
          { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
        ]
      });
      createComponent();
      const fixture = TestBed.createComponent(CreateStandingInstructionsComponent);
      const option = () => fixture.nativeElement.querySelector('[formControlName="allowPartialTransfer"]');

      fixture.detectChanges();
      expect(option()).toBeNull();

      fixture.componentInstance.createStandingInstructionsForm.patchValue({ fromAccountType: savings });
      fixture.componentRef.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(option()).not.toBeNull();

      fixture.componentInstance.createStandingInstructionsForm.patchValue({ fromAccountType: loan });
      fixture.componentRef.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(option()).toBeNull();
    });
  });
});
