/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder, FormControl } from '@angular/forms';
import { SimpleChange } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  CreditProductPolicyFormComponent,
  CreditPolicyErrorMatcher,
  controlPath
} from './credit-product-policy-form.component';
import {
  CreditPolicyForm,
  createCreditPolicyForm,
  creditPolicyValidator,
  patchCreditPolicyForm,
  toCreditPolicy
} from './credit-product-policy.model';
import { creditPolicy, nativeContext, references, template } from './credit-product-policy.fixtures';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

describe('CreditProductPolicyFormComponent', () => {
  let fixture: ComponentFixture<CreditProductPolicyFormComponent>;
  let component: CreditProductPolicyFormComponent;
  let form: CreditPolicyForm;
  const builder = new FormBuilder();

  const text = () => fixture.nativeElement.textContent as string;
  const testId = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  function create(options: { readOnly?: boolean; withPolicy?: boolean } = {}) {
    form = createCreditPolicyForm(builder);
    form.setValidators(creditPolicyValidator(() => ({ currencyCode: 'MXN', currencyDigits: 2 })));
    patchCreditPolicyForm(form, builder, options.withPolicy === false ? null : creditPolicy(), {
      currencyCode: 'MXN',
      name: 'Auto MXN'
    });
    if (options.readOnly) form.disable({ emitEvent: false });
    fixture = TestBed.createComponent(CreditProductPolicyFormComponent);
    component = fixture.componentInstance;
    component.form = form;
    component.template = template();
    component.references = references();
    component.nativeContext = nativeContext();
    component.readOnly = !!options.readOnly;
    component.ngOnChanges({ form: new SimpleChange(null, form, true) });
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        CreditProductPolicyFormComponent,
        TranslateModule.forRoot()
      ],
      providers: [provideNoopAnimations()]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });

  it('presents the six configuration sections with the stored policy', () => {
    create();
    [
      'General product configuration',
      'Amortization and interest',
      'Grace period policies',
      'Down payment and renewal',
      'Fees and recurring costs',
      'VAT, collateral and bonuses'
    ].forEach((title) => expect(text()).toContain(title));
    expect(testId('credit-policy-currency').textContent).toContain('MXN');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="credit-policy-fee-row"]').length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="credit-policy-bonus-row"]').length).toBe(1);
    expect(text()).toContain('Amortization schedules are not generated here.');
  });

  it('shows the VAT rate only from the validated native tax group, never an assumed rate', () => {
    create();
    expect(testId('credit-policy-tax-rate').textContent).toContain('16.000000');
    form.controls.vat.controls.taxGroupId.setValue(4);
    fixture.detectChanges();
    expect(testId('credit-policy-tax-rate').textContent).not.toContain('16');
    component.nativeContext = { ...nativeContext(), taxGroup: null };
    form.controls.vat.controls.taxGroupId.setValue(3);
    fixture.detectChanges();
    expect(component.nativeTaxRate).toBeNull();
  });

  it('offers only active native charges in the product currency and keeps unavailable saved references visible', () => {
    create();
    const row = form.controls.fees.at(0);
    expect(component.chargeOptions(row).map((option) => option.id)).toEqual([
      11,
      12
    ]);
    row.controls.chargeId.setValue(99);
    expect(component.chargeOptions(row).pop()).toEqual({ id: 99, label: '#99', missing: true });
    component.references = { ...references(), charges: [] };
    row.controls.chargeId.setValue(11);
    expect(component.chargeOptions(row)).toEqual([{ id: 11, label: 'Opening commission', missing: true }]);
  });

  it('offers renewal and collateral products in the same currency, excluding the product itself', () => {
    create();
    expect(component.renewalProductOptions.map((option) => option.id)).toEqual([8]);
    expect(component.collateralProductOptions.map((option) => option.id)).toEqual([21]);
    expect(component.taxGroupOptions.map((option) => option.id)).toEqual([
      3,
      4
    ]);
  });

  it('names catalogs that could not be loaded instead of offering fabricated references', () => {
    create();
    component.references = { ...references(), taxGroups: null, savingsProducts: null };
    fixture.detectChanges();
    expect(component.unavailableCatalogs).toEqual([
      'taxGroups',
      'savingsProducts'
    ]);
    expect(text()).toContain('Some native catalogs could not be loaded');
    expect(text()).toContain('tax groups');
  });

  it('keeps one grace policy per selected amortization method and derives interest-payment grace', () => {
    create({ withPolicy: false });
    expect(text()).toContain('Select PF and/or PD to configure their grace policies.');
    form.controls.supportedAmortizationTypes.setValue([
      'PF',
      'PD'
    ]);
    fixture.detectChanges();
    expect(form.controls.gracePolicies.length).toBe(2);
    expect(text()).toContain('Grace for Fixed payments (PF)');
    expect(text()).toContain('Grace for Decreasing payments (PD)');
    const pf = form.controls.gracePolicies.at(0);
    pf.patchValue({ graceMode: 'ZERO_PAYMENT', principalGracePeriods: 2 });
    expect(component.interestGrace(pf)).toBe(2);
    pf.patchValue({ graceMode: 'INTEREST_ONLY' });
    expect(component.interestGrace(pf)).toBe(0);
    form.controls.supportedAmortizationTypes.setValue(['PD']);
    fixture.detectChanges();
    expect(form.controls.gracePolicies.length).toBe(1);
    expect(form.controls.gracePolicies.at(0).controls.amortizationType.value).toBe('PD');
  });

  it('describes the selected grace mode and asks for a deferred-interest treatment only for zero-payment grace', () => {
    create();
    expect(text()).toContain('Nothing is due during grace; the deferred interest is recovered as configured below.');
    expect(text()).toContain('Deferred interest is spread evenly over the remaining installments.');
    expect(text()).toContain('During grace the customer pays interest (and VAT) only; principal starts afterwards.');
    expect(text()).toContain('Only zero-payment grace defers interest.');
  });

  it('writes changes in the remaining PD grace input to the PD payload after PF is removed', () => {
    create();
    form.controls.supportedAmortizationTypes.setValue(['PD']);
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('fieldset.grace-policy');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Grace for Decreasing payments (PD)');
    const input: HTMLInputElement = rows[0].querySelector('input[formControlName="principalGracePeriods"]');
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(toCreditPolicy(form).gracePolicies).toEqual([
      expect.objectContaining({ amortizationType: 'PD', graceMode: 'INTEREST_ONLY', principalGracePeriods: 2 })
    ]);
  });

  it('adds and removes fee and bonus rows', () => {
    create();
    component.addFee();
    component.addBonus();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="credit-policy-fee-row"]').length).toBe(3);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="credit-policy-bonus-row"]').length).toBe(2);
    expect(form.controls.fees.dirty).toBe(true);
    component.removeFee(0);
    component.removeBonus(1);
    fixture.detectChanges();
    expect(form.controls.fees.at(0).controls.code.value).toBe('GPS_RENEWAL');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="credit-policy-bonus-row"]').length).toBe(1);
  });

  it('hides editing actions in read-only mode', () => {
    create({ readOnly: true });
    expect(text()).not.toContain('Add Fee');
    expect(text()).not.toContain('Remove Fee');
    expect(text()).not.toContain('Add Bonus');
    expect(component.showIssues).toBe(false);
    expect(component.unavailableCatalogs).toEqual([]);
  });

  it('maps controls to backend field paths for inline errors', () => {
    create();
    const charge = form.controls.fees.at(1).controls.chargeId;
    expect(controlPath(charge)).toBe('fees[1].chargeId');
    expect(controlPath(form.controls.interestRate.controls.defaultAnnualRate)).toBe('interestRate.defaultAnnualRate');
    expect(controlPath(form.controls.gracePolicies.at(0))).toBe('gracePolicies[0]');
    const matcher = new CreditPolicyErrorMatcher();
    charge.setValue(11);
    charge.markAsTouched();
    expect(matcher.isErrorState(charge as FormControl, null)).toBe(true);
    expect(matcher.isErrorState(form.controls.fees.at(0).controls.chargeId as FormControl, null)).toBe(false);
    expect(component.issue('fees[1].chargeId')).toBe('creditProductPolicy.issues.FeeChargeDuplicate');
  });

  it('labels every field and icon-free action for assistive technologies', () => {
    create();
    const fields: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('mat-form-field'));
    expect(fields.length).toBeGreaterThan(20);
    fields.forEach((field) => expect(field.querySelector('mat-label')?.textContent.trim()).toBeTruthy());
    const panels: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('mat-expansion-panel'));
    expect(panels.length).toBe(6);
    panels.forEach((panel) => expect(panel.querySelector('mat-panel-title')?.textContent.trim()).toBeTruthy());
    const tableCheckboxes: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('td mat-checkbox'));
    expect(tableCheckboxes.length).toBe(3);
    tableCheckboxes.forEach((checkbox) =>
      expect(checkbox.querySelector('input').getAttribute('aria-label')).toBeTruthy()
    );
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    buttons.forEach((button) => expect(button.textContent.trim() || button.getAttribute('aria-label')).toBeTruthy());
    const legends: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('fieldset legend'));
    expect(legends.map((legend) => legend.textContent.trim())).toEqual([
      'Grace for Fixed payments (PF)',
      'Grace for Decreasing payments (PD)'
    ]);
  });
});
