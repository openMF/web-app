/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatStepperNext, MatStepperPrevious } from '@angular/material/stepper';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RecurringDepositsAccountSettingsStepComponent } from './recurring-deposits-account-settings-step.component';

describe('RecurringDepositsAccountSettingsStepComponent', () => {
  /** Product limits shared by the product template and the account template. */
  const productTerms = {
    minDepositTerm: 1,
    minDepositTermType: { id: 2, value: 'Months' },
    maxDepositTerm: 60,
    maxDepositTermType: { id: 2, value: 'Months' },
    currency: { code: 'USD', displaySymbol: '$' }
  };

  /** A pending 2-year recurring deposit as GET /recurringdepositaccounts/{id}?template=true returns it. */
  const accountTemplate = {
    ...productTerms,
    // A frequency different from the product minimum, so a mix-up between the two can't pass.
    depositPeriod: 2,
    depositPeriodFrequency: { id: 3, value: 'Years' },
    recurringFrequency: 1,
    recurringFrequencyType: { id: 2, value: 'Months' }
  };

  function createComponent(isNew: boolean): RecurringDepositsAccountSettingsStepComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 9, 1) } },
        { provide: Dates, useValue: { parseDate: (value: number[]) => new Date(value[0], value[1] - 1, value[2]) } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountSettingsStepComponent());
    component.isNew = isNew;
    if (isNew) {
      component.recurringDepositsAccountProductTemplate = productTerms;
    } else {
      component.recurringDepositsAccountTemplate = accountTemplate;
    }
    component.ngOnChanges();
    return component;
  }

  it('keeps the account deposit period when modifying an existing application', () => {
    const form = createComponent(false).recurringDepositAccountSettingsForm;

    expect(form.get('depositPeriod')!.value).toBe(2);
    expect(form.get('depositPeriodFrequencyId')!.value).toBe(3);
  });

  it('starts a new application at the product minimum term', () => {
    const form = createComponent(true).recurringDepositAccountSettingsForm;

    expect(form.get('depositPeriod')!.value).toBe(1);
    expect(form.get('depositPeriodFrequencyId')!.value).toBe(2);
  });

  it('restores the manual schedule and its validators when the meeting option is unticked', () => {
    const component = createComponent(true);
    const form = component.recurringDepositAccountSettingsForm;
    const manual = {
      expectedFirstDepositOnDate: new Date(2026, 11, 15),
      recurringFrequency: 2,
      recurringFrequencyType: 1
    };
    form.patchValue(manual);

    form.get('isCalendarInherited')!.setValue(true);
    for (const name of Object.keys(manual)) {
      expect(component.recurringDepositAccountSettings).not.toHaveProperty(name);
    }

    form.get('isCalendarInherited')!.setValue(false);
    expect(component.recurringDepositAccountSettings).toMatchObject(manual);
    form.get('recurringFrequency')!.reset();
    expect(form.get('recurringFrequency')!.hasError('required')).toBe(true);
  });

  it('uses the new product schedule if the product changes while the fields are hidden', () => {
    const component = createComponent(true);
    const form = component.recurringDepositAccountSettingsForm;
    form.patchValue({ recurringFrequency: 2, recurringFrequencyType: 1 });
    form.get('isCalendarInherited')!.setValue(true);
    component.recurringDepositsAccountProductTemplate = {
      ...productTerms,
      recurringFrequency: 1,
      recurringFrequencyType: { id: 2 }
    };
    component.ngOnChanges();

    form.get('isCalendarInherited')!.setValue(false);
    expect(component.recurringDepositAccountSettings).toMatchObject({
      recurringFrequency: 1,
      recurringFrequencyType: 2
    });
  });

  it('ticks withhold tax for a new account when the product has it on', () => {
    const component = createComponent(true);
    // The template of a new account is loaded before a product is selected, so it always has false.
    component.recurringDepositsAccountTemplate = { withHoldTax: false };
    component.recurringDepositsAccountProductTemplate = {
      ...productTerms,
      withHoldTax: true,
      taxGroup: { id: 1, name: 'Tax Group' }
    };
    component.ngOnChanges();

    expect(component.recurringDepositAccountSettings.withHoldTax).toBe(true);
    expect(component.recurringDepositAccountSettingsForm.get('taxGroupId')!.value).toBe('Tax Group');
  });

  it('does not send withhold tax when the product has no tax group', () => {
    expect(createComponent(true).recurringDepositAccountSettings.withHoldTax).toBeUndefined();
  });

  it.each([
    [
      'a saved account',
      false
    ],
    [
      'a new account',
      true
    ]
  ])('lets the user turn on the tax for %s that has a tax group and the tax off', (_: string, isNew: boolean) => {
    const component = createComponent(isNew);
    const template = { ...accountTemplate, withHoldTax: false, taxGroup: { id: 1, name: 'Tax Group' } };
    component.recurringDepositsAccountTemplate = template;
    component.recurringDepositsAccountProductTemplate = template;
    component.ngOnChanges();

    expect(component.recurringDepositAccountSettings.withHoldTax).toBe(false);

    component.recurringDepositAccountSettingsForm.get('withHoldTax')!.setValue(true);

    expect(component.recurringDepositAccountSettings.withHoldTax).toBe(true);
    expect(component.recurringDepositAccountSettingsForm.get('taxGroupId')!.value).toBe('Tax Group');
  });

  it('sends a typed recurring deposit amount as a number, so 50.25 in German is not saved as 5025', () => {
    const component = createComponent(true);
    // The amount input gives the typed text, with a dot for the cents.
    component.recurringDepositAccountSettingsForm.patchValue({ mandatoryRecommendedDepositAmount: '50.25' });

    expect(component.recurringDepositAccountSettings.mandatoryRecommendedDepositAmount).toBe(50.25);
  });

  it('ticks the group or center meeting box for a saved account that follows the meeting', () => {
    const component = createComponent(false);
    component.recurringDepositsAccountTemplate = { ...accountTemplate, isCalendarInherited: true };
    component.ngOnChanges();

    expect(component.recurringDepositAccountSettings.isCalendarInherited).toBe(true);
    // The meeting sets these, so an empty one must not keep the user from saving.
    expect(component.recurringDepositAccountSettingsForm.get('expectedFirstDepositOnDate')).toBeNull();
    expect(component.recurringDepositAccountSettingsForm.get('recurringFrequency')).toBeNull();
    expect(component.recurringDepositAccountSettingsForm.get('recurringFrequencyType')).toBeNull();
  });

  it('keeps the group or center meeting box ticked when another product is chosen for a new account', () => {
    const component = createComponent(true);
    component.recurringDepositAccountSettingsForm.patchValue({ isCalendarInherited: true });
    component.recurringDepositsAccountProductTemplate = { ...productTerms, isCalendarInherited: false };
    component.ngOnChanges();

    expect(component.recurringDepositAccountSettings.isCalendarInherited).toBe(true);
  });

  it('starts a new account with the group or center meeting box off', () => {
    expect(createComponent(true).recurringDepositAccountSettings.isCalendarInherited).toBe(false);
  });

  it.each([
    { owner: { clientId: 12 }, offered: true },
    { owner: { groupId: 13 }, offered: false }
  ])('offers to follow the meeting: $offered for $owner', ({ owner, offered }) => {
    TestBed.configureTestingModule({
      imports: [
        RecurringDepositsAccountSettingsStepComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 9, 1) } },
        { provide: Dates, useValue: {} }
      ]
    });
    TestBed.overrideComponent(RecurringDepositsAccountSettingsStepComponent, {
      remove: { imports: [
          MatStepperPrevious,
          MatStepperNext
        ] }
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    const fixture = TestBed.createComponent(RecurringDepositsAccountSettingsStepComponent);
    fixture.componentRef.setInput('recurringDepositsAccountTemplate', owner);
    fixture.componentRef.setInput('recurringDepositsAccountProductTemplate', productTerms);
    fixture.detectChanges();

    expect(!!fixture.nativeElement.querySelector('[formControlName="isCalendarInherited"]')).toBe(offered);
    expect(fixture.componentInstance.recurringDepositAccountSettings.isCalendarInherited).toBe(false);
  });
});
