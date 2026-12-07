/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Accounting } from 'app/core/utils/accounting';
import { SettingsService } from 'app/settings/settings.service';
import { ProductsService } from 'app/products/products.service';
import { ProductPolicyService } from './product-policy.service';
import { ProductEditorComponent } from './product-editor.component';
import { PolicyWorkflowComponent } from './policy-workflow.component';
import { productEditorGuard } from './product-editor.guard';
import {
  CreateSavingProductComponent,
  CoreCreateSavingProductComponent
} from '../create-saving-product/create-saving-product.component';
import {
  EditSavingProductComponent,
  CoreEditSavingProductComponent
} from '../edit-saving-product/edit-saving-product.component';
import { policy, capabilities } from './product-policy.fixtures';
import { PolicyCharge, normalizedPolicy } from './product-policy.model';
import { FeeChargeResult } from './monthly-fee-charge-dialog.component';

const configuration = { savingsProductId: 42, revision: 7, status: 'DRAFT', operational: false, policy, capabilities };
const charge = (id: number, overrides: Partial<PolicyCharge> = {}): PolicyCharge => ({
  id,
  name: 'Fee ' + id,
  amount: '10.000000',
  active: true,
  penalty: false,
  currency: { code: 'MXN', decimalPlaces: 2 },
  chargeAppliesTo: { id: 2 },
  chargeTimeType: { id: 2 },
  chargeCalculationType: { id: 1 },
  ...overrides
});
describe('Savings product editor orchestration', () => {
  let editor: ProductEditorComponent, api: any, products: any, router: any, permissions: string[], dialog: any;
  let closed: Subject<FeeChargeResult | undefined>;
  const closeDialog = (result?: FeeChargeResult) => {
    closed.next(result);
    closed.complete();
  };
  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    dialog = {
      open: jest.fn(() => {
        closed = new Subject();
        return { afterClosed: () => closed };
      })
    };
    api = {
      template: jest.fn(() => of(capabilities)),
      charges: jest.fn(() => of([])),
      configuration: jest.fn(() => of({ ...configuration, revision: null, status: 'UNCONFIGURED', policy: null })),
      save: jest.fn((_id, revision, savedPolicy) => {
        api.configuration.mockReturnValue(of({ ...configuration, revision: revision + 1, policy: savedPolicy }));
        return of({ revision: revision + 1 });
      })
    };
    products = { createSavingProduct: jest.fn(() => of({ resourceId: 42 })), updateSavingProduct: jest.fn() };
    router = { navigate: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ProductPolicyService, useValue: api },
        { provide: ProductsService, useValue: products },
        { provide: Router, useValue: router },
        { provide: MatDialog, useValue: dialog },
        { provide: ActivatedRoute, useValue: {} },
        { provide: TranslateService, useValue: { instant: (s: string) => s } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions, userId: 1 }) } },
        { provide: Accounting, useValue: { getAccountingRulesForSavings: (): string[] => [] } }
      ]
    });
    editor = TestBed.runInInjectionContext(() => new ProductEditorComponent());
    editor.template = {};
    const fb = new FormBuilder();
    editor.details = {
      savingProductDetailsForm: fb.group({ name: ['Product'], shortName: ['NEW'] }),
      savingProductDetails: { name: 'Product', shortName: 'NEW' }
    } as any;
    editor.currency = {
      savingProductCurrencyForm: fb.group({ currencyCode: ['MXN'], digitsAfterDecimal: [2] }),
      savingProductCurrency: { currencyCode: 'MXN', digitsAfterDecimal: 2 }
    } as any;
    editor.terms = {
      savingProductTermsForm: fb.group({ nominalAnnualInterestRate: [0] }),
      savingProductTerms: { nominalAnnualInterestRate: 0 }
    } as any;
    editor.settings = {
      savingProductSettingsForm: fb.group({ minRequiredOpeningBalance: [0] }),
      savingProductSettings: { minRequiredOpeningBalance: 0 }
    } as any;
    editor.accounting = {
      savingProductAccountingForm: fb.group({ accountingRule: [1] }),
      savingProductAccounting: { accountingRule: 1, advancedAccountingRules: false }
    } as any;
    editor.charges = {
      pristine: true,
      savingProductCharges: { charges: [{ id: 5, name: 'Preserved charge' }] }
    } as any;
    editor.ngOnInit();
    editor.ngAfterViewInit();
    editor.policy.patchValue(policy);
    editor.policy.markAsDirty();
    editor.workflow = { loaded: true, pending: false } as any;
  });
  it('requires confirmation before clearing an incompatible saved matrix on a mode change', () => {
    editor.policy.controls.interestMode.setValue('TIERED');
    editor.changeInterestMode('TIERED');
    const matrix = {
      calculationMethod: 'UNAPPROVED',
      brackets: [{ lowerBalance: '0', upperBalance: null as string | null, annualRatePercent: '1' }]
    } as const;
    editor.policy.controls.interestMatrix.setValue(matrix as any);
    jest.spyOn(window, 'confirm').mockReturnValueOnce(false);
    editor.policy.controls.interestMode.setValue('FIXED');
    editor.changeInterestMode('FIXED');
    expect(editor.policy.controls.interestMode.value).toBe('TIERED');
    expect(editor.policy.controls.interestMatrix.value).toEqual(matrix);
    jest.spyOn(window, 'confirm').mockReturnValueOnce(true);
    editor.policy.controls.interestMode.setValue('FIXED');
    editor.changeInterestMode('FIXED');
    expect(editor.policy.controls.interestMatrix.value).toBeNull();
    expect(editor.policy.controls.accountDesignation.value).toBe(policy.accountDesignation);
  });
  it('blocks old parent saves and policy submission while an advanced editor has unsaved input', () => {
    editor.interest = { dirty: true, saving: false } as any;
    expect(editor.saveDisabled).toBe(true);
    expect(editor.dirty).toBe(true);
    editor.save();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('creates the core product, obtains initial revision from the server and saves the exact returned ID', () => {
    editor.save();
    expect(products.createSavingProduct).toHaveBeenCalledTimes(1);
    expect(api.configuration).toHaveBeenCalledWith(42);
    expect(api.save).toHaveBeenCalledWith(42, 0, policy);
    expect(router.navigate).toHaveBeenCalledWith([
      '/products/saving-products',
      42,
      'edit'
    ]);
    expect(products.createSavingProduct.mock.calls[0][0]).toMatchObject({ charges: [{ id: 5 }], accountingRule: 1 });
    expect(products.createSavingProduct.mock.calls[0][0]).not.toHaveProperty('advancedAccountingRules');
  });
  it('waits for authoritative readback after a partial PUT response before resetting the form', () => {
    editor.template = { id: 42, currency: { code: 'MXN', decimalPlaces: 2 }, nominalAnnualInterestRate: 0 };
    editor.configuration = configuration as any;
    api.save.mockReturnValue(of({ revision: 8 }));
    const readback = new Subject();
    api.configuration.mockReturnValue(readback);
    editor.save();
    expect(api.configuration).toHaveBeenCalledWith(42);
    expect(editor.busy).toBe(true);
    expect(editor.policy.dirty).toBe(true);
    expect(editor.notice).not.toBe('SavingsEditor.DraftSaved');
    const authoritativePolicy = { ...policy, accountDesignation: 'Server configuration' };
    readback.next({ ...configuration, revision: 8, policy: authoritativePolicy });
    readback.complete();
    expect(editor.configuration.revision).toBe(8);
    expect(editor.policy.getRawValue()).toEqual(authoritativePolicy);
    expect(editor.policy.pristine).toBe(true);
    expect(editor.busy).toBe(false);
  });
  it('preserves input when a successful PUT cannot be read back', () => {
    editor.template = { id: 42, currency: { code: 'MXN', decimalPlaces: 2 }, nominalAnnualInterestRate: 0 };
    editor.configuration = configuration as any;
    api.save.mockReturnValue(of({ revision: 8 }));
    api.configuration.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    editor.save();
    expect(editor.configuration.revision).toBe(7);
    expect(editor.policy.getRawValue()).toEqual(policy);
    expect(editor.policy.dirty).toBe(true);
    expect(editor.notice).not.toBe('SavingsEditor.DraftSaved');
    expect(editor.error).toBe('SavingsEditor.RequestFailed');
  });
  it('retains a created ID after policy failure and retries only that resource', () => {
    api.save.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    editor.save();
    expect(editor.createdId).toBe(42);
    expect(editor.notice).toBe('SavingsEditor.PartialFailure');
    expect(editor.policy.dirty).toBe(true);
    editor.save();
    expect(products.createSavingProduct).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledTimes(2);
  });
  it('blocks duplicate submits while the core request is pending', () => {
    const request = new Subject();
    products.createSavingProduct.mockReturnValue(request);
    editor.save();
    editor.save();
    expect(products.createSavingProduct).toHaveBeenCalledTimes(1);
    request.next({ resourceId: 42 });
    request.complete();
  });
  it('edits only a policy using its loaded revision and preserves core settings', () => {
    editor.template = {
      id: 42,
      currency: { code: 'MXN', decimalPlaces: 2 },
      minRequiredOpeningBalance: 0,
      nominalAnnualInterestRate: 0
    };
    editor.configuration = configuration as any;
    editor.save();
    expect(api.save).toHaveBeenCalledWith(42, 7, policy);
    expect(products.createSavingProduct).not.toHaveBeenCalled();
    expect(products.updateSavingProduct).not.toHaveBeenCalled();
    expect(editor.configuration.revision).toBe(8);
  });
  it('keeps user input and blocks writes on 409 without silently fetching a replacement revision', () => {
    editor.configuration = configuration as any;
    editor.template = { id: 42, currency: { code: 'MXN', decimalPlaces: 2 }, nominalAnnualInterestRate: 0 };
    api.save.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    editor.save();
    expect(editor.conflict).toBe(true);
    expect(editor.policy.getRawValue()).toMatchObject(policy);
    expect(editor.saveDisabled).toBe(true);
    expect(api.configuration).not.toHaveBeenCalled();
  });
  it('handles native staged creation without inventing an ID or creating a policy', () => {
    products.createSavingProduct.mockReturnValue(of({ commandId: 123 }));
    editor.save();
    expect(api.save).not.toHaveBeenCalled();
    expect(editor.conflict).toBe(true);
    expect(editor.createdId).toBeNull();
  });
  it('blocks read-only users and pending drafts', () => {
    permissions = ['READ_SAVINGS_PRODUCT_POLICY'];
    editor.save();
    expect(products.createSavingProduct).not.toHaveBeenCalled();
    permissions = ['ALL_FUNCTIONS'];
    editor.workflow = { loaded: true, pending: true } as any;
    expect(editor.saveDisabled).toBe(true);
  });
  it('lists only eligible native charges with their exact configured amounts', () => {
    api.charges.mockReturnValue(
      of([
        charge(77),
        charge(78, { chargeAppliesTo: { id: 1 } }),
        charge(79, { active: false }),
        charge(80, { chargeCalculationType: { id: 2 } }),
        charge(81, { penalty: true }),
        charge(82, { currency: { code: 'USD', decimalPlaces: 2 } }),
        charge(83, { chargeTimeType: { id: 7 } })
      ])
    );
    editor.loadFees();
    expect(editor.fees.map((fee) => fee.id)).toEqual([77]);
    expect(editor.feeLabel(editor.fees[0])).toBe('Fee 77 · MXN 10.00');
  });
  it('explains an empty catalog and offers creation only to authorized editors of a writable policy', () => {
    expect(editor.feesLoaded).toBe(true);
    expect(editor.fees).toEqual([]);
    expect(editor.canCreateFee).toBe(true);
    permissions = [
      'UPDATE_SAVINGS_PRODUCT_POLICY',
      'READ_CHARGE'
    ];
    expect(editor.canCreateFee).toBe(false);
    editor.createFee();
    expect(dialog.open).not.toHaveBeenCalled();
    permissions = ['ALL_FUNCTIONS'];
    editor.workflow = { loaded: true, pending: true } as any;
    expect(editor.canCreateFee).toBe(false);
    editor.workflow = { loaded: true, pending: false } as any;
    editor.policy.disable();
    expect(editor.canCreateFee).toBe(false);
  });
  it('keeps the editor usable when only the fee catalog fails', () => {
    api.charges.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    editor.policy.markAsPristine();
    editor.load();
    expect(editor.loaded).toBe(true);
    expect(editor.error).toBe('');
    expect(editor.feeError?.key).toBe('SavingsEditor.FeesDenied');
    api.charges.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    editor.loadFees();
    expect(editor.feeError?.key).toBe('SavingsEditor.FeesFailed');
  });
  it('refreshes only the catalog after creation and selects the authoritative new fee', () => {
    editor.policy.controls.feeApplicable.setValue(true);
    editor.policy.markAsPristine();
    const unrelated = editor.policy.getRawValue();
    const core = editor.coreForms.map((form) => form.getRawValue());
    api.charges.mockClear();
    api.charges.mockReturnValue(of([charge(77)]));
    editor.createFee();
    closeDialog({ status: 'created', chargeId: 77 });
    expect(api.charges).toHaveBeenCalledTimes(1);
    expect(api.template).toHaveBeenCalledTimes(1);
    expect(editor.policy.controls.feeChargeId.value).toBe(77);
    expect(editor.policy.dirty).toBe(true);
    expect(editor.policy.valid).toBe(true);
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreatedSelected', params: { name: 'Fee 77' } });
    expect(editor.policy.getRawValue()).toEqual({ ...unrelated, feeChargeId: 77 });
    expect(editor.coreForms.map((form) => form.getRawValue())).toEqual(core);
    editor.save();
    expect(api.save).toHaveBeenCalledWith(42, 0, { ...policy, feeApplicable: true, feeChargeId: 77 });
    // The policy reference never becomes a native product charge.
    expect(products.createSavingProduct.mock.calls[0][0].charges).toEqual([{ id: 5 }]);
  });
  it('reports maker-checker creation as pending without selecting or fabricating an ID', () => {
    editor.policy.controls.feeApplicable.setValue(true);
    api.charges.mockClear();
    editor.createFee();
    closeDialog({ status: 'pending', commandId: 9 });
    expect(editor.policy.controls.feeChargeId.value).toBeNull();
    expect(api.charges).not.toHaveBeenCalled();
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreationPending', params: { command: 9 } });
  });
  it('separates a created fee from a failed refresh and retries only the catalog', () => {
    editor.policy.controls.feeApplicable.setValue(true);
    const input = editor.policy.getRawValue();
    api.charges.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    editor.createFee();
    closeDialog({ status: 'created', chargeId: 77 });
    expect(editor.feeError).toMatchObject({ key: 'SavingsEditor.FeeCreatedRefreshFailed', params: { id: 77 } });
    expect(editor.policy.getRawValue()).toEqual(input);
    editor.createFee();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    api.charges.mockReturnValue(of([charge(77)]));
    editor.refreshFees();
    expect(editor.feeError).toBeNull();
    expect(editor.policy.controls.feeChargeId.value).toBe(77);
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreatedSelected', params: { name: 'Fee 77' } });
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });
  it('keeps the configured fee when creation is cancelled, uncertain or yields an ineligible charge', () => {
    api.charges.mockReturnValue(of([charge(76)]));
    editor.loadFees();
    editor.policy.patchValue({ feeApplicable: true, feeChargeId: 76 });
    api.charges.mockClear();
    editor.createFee();
    closeDialog();
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreationCancelled' });
    expect(api.charges).not.toHaveBeenCalled();
    editor.createFee();
    closeDialog({ status: 'uncertain', name: 'Lost fee' });
    expect(editor.unresolvedFee).toBe('Lost fee');
    expect(api.charges).toHaveBeenCalledTimes(1);
    // An unknown outcome survives the dialog and refreshes: no new fee until it is resolved.
    editor.refreshFees();
    expect(api.charges).toHaveBeenCalledTimes(2);
    expect(editor.unresolvedFee).toBe('Lost fee');
    editor.createFee();
    expect(dialog.open).toHaveBeenCalledTimes(2);
    editor.confirmFeeNotCreated();
    expect(editor.unresolvedFee).toBeNull();
    expect(editor.policy.controls.feeChargeId.value).toBe(76);
    api.charges.mockReturnValue(
      of([
        charge(76),
        charge(90, { active: false })
      ])
    );
    editor.createFee();
    closeDialog({ status: 'created', chargeId: 90 });
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreatedNotSelected', params: { id: 90 } });
    expect(editor.policy.controls.feeChargeId.value).toBe(76);
  });
  it('resolves an unknown outcome when the catalog shows the attempted fee, without selecting it', () => {
    editor.policy.controls.feeApplicable.setValue(true);
    api.charges.mockReturnValue(of([charge(76)]));
    editor.createFee();
    closeDialog({ status: 'uncertain', name: 'Fee 77' });
    expect(editor.unresolvedFee).toBe('Fee 77');
    api.charges.mockReturnValue(
      of([
        charge(76),
        charge(77)
      ])
    );
    editor.refreshFees();
    expect(editor.unresolvedFee).toBeNull();
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreationFound', params: { name: 'Fee 77' } });
    expect(editor.policy.controls.feeChargeId.value).toBeNull();
  });
  it('applies a created fee confirmed during a save only after the save resets the form', () => {
    editor.template = { id: 42, currency: { code: 'MXN', decimalPlaces: 2 }, nominalAnnualInterestRate: 0 };
    editor.workflow = { loaded: true, pending: false } as any;
    const saved = { ...configuration, policy: { ...policy, feeApplicable: true, feeChargeId: 76 } };
    api.configuration.mockReturnValue(of(saved));
    api.charges.mockReturnValue(of([charge(76)]));
    editor.policy.markAsPristine();
    editor.load();
    const saving = new Subject<{ revision: number }>();
    api.save.mockReturnValue(saving);
    editor.policy.markAsDirty();
    editor.save();
    expect(editor.busy).toBe(true);
    api.charges.mockReturnValue(
      of([
        charge(76),
        charge(77)
      ])
    );
    editor.createFee();
    closeDialog({ status: 'created', chargeId: 77 });
    expect(editor.policy.controls.feeChargeId.value).toBe(76);
    expect(editor.createdFeeId).toBe(77);
    api.configuration.mockReturnValue(of({ ...saved, revision: 8 }));
    saving.next({ revision: 8 });
    saving.complete();
    expect(editor.busy).toBe(false);
    expect(editor.policy.controls.feeChargeId.value).toBe(77);
    expect(editor.policy.dirty).toBe(true);
    expect(editor.createdFeeId).toBeNull();
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreatedSelected', params: { name: 'Fee 77' } });
  });
  it('never dirties the form with a deferred selection when a new product leaves for its edit page', () => {
    api.charges.mockReturnValue(of([charge(76)]));
    editor.loadFees();
    editor.policy.patchValue({ feeApplicable: true, feeChargeId: 76 });
    const saving = new Subject<{ revision: number }>();
    api.save.mockReturnValue(saving);
    editor.save();
    api.charges.mockReturnValue(
      of([
        charge(76),
        charge(77)
      ])
    );
    editor.createFee();
    closeDialog({ status: 'created', chargeId: 77 });
    api.configuration.mockReturnValue(
      of({ ...configuration, revision: 1, policy: { ...policy, feeApplicable: true, feeChargeId: 76 } })
    );
    saving.next({ revision: 1 });
    saving.complete();
    expect(router.navigate).toHaveBeenCalledWith([
      '/products/saving-products',
      42,
      'edit'
    ]);
    expect(editor.policy.controls.feeChargeId.value).toBe(76);
    expect(editor.policy.dirty).toBe(false);
  });
  it('never applies a created fee to a policy that became pending review', () => {
    editor.policy.controls.feeApplicable.setValue(true);
    api.charges.mockReturnValue(of([charge(77)]));
    editor.createFee();
    editor.workflow = { loaded: true, pending: true } as any;
    closeDialog({ status: 'created', chargeId: 77 });
    expect(editor.policy.controls.feeChargeId.value).toBeNull();
    expect(editor.feeNotice).toEqual({ key: 'SavingsEditor.FeeCreatedNotSelected', params: { id: 77 } });
  });
  it('ignores stale catalog responses after a newer refresh', () => {
    const first = new Subject<PolicyCharge[]>(),
      second = new Subject<PolicyCharge[]>();
    api.charges.mockReturnValueOnce(first).mockReturnValueOnce(second);
    editor.loadFees();
    editor.loadFees();
    second.next([charge(77)]);
    second.complete();
    first.next([charge(1)]);
    expect(editor.fees.map((fee) => fee.id)).toEqual([77]);
    expect(editor.feesLoading).toBe(false);
  });
  it('keeps a configured fee on edit and flags one that lost eligibility without replacing it', () => {
    editor.template = { id: 42, currency: { code: 'MXN', decimalPlaces: 2 }, nominalAnnualInterestRate: 0 };
    api.configuration.mockReturnValue(
      of({ ...configuration, policy: { ...policy, feeApplicable: true, feeChargeId: 77 } })
    );
    api.charges.mockReturnValue(of([charge(77)]));
    editor.policy.markAsPristine();
    editor.load();
    expect(editor.policy.controls.feeChargeId.value).toBe(77);
    expect(editor.unavailableFee).toBeNull();
    expect(editor.policy.valid).toBe(true);
    api.charges.mockReturnValue(of([charge(77, { active: false, name: 'Retired fee' })]));
    editor.loadFees();
    expect(editor.policy.controls.feeChargeId.value).toBe(77);
    expect(editor.unavailableFee).toEqual({ id: 77, name: 'Retired fee' });
    expect(editor.policy.errors?.feeChargeId).toBe('SavingsEditor.FeeRequired');
    editor.policy.markAsDirty();
    expect(editor.saveDisabled).toBe(true);
  });
  it('clears only the fee reference when the fee is turned off', () => {
    api.charges.mockReturnValue(of([charge(77)]));
    editor.loadFees();
    editor.policy.patchValue({ feeApplicable: true, feeChargeId: 77 });
    editor.policy.controls.feeApplicable.setValue(false);
    expect(editor.policy.controls.feeChargeId.value).toBeNull();
    expect(normalizedPolicy(editor.policy)).toEqual({ ...policy, feeApplicable: false, feeChargeId: null });
  });
  it('changes only nominal rate and policy interest mode when explicitly selecting no interest', () => {
    const core = editor.currency.savingProductCurrencyForm.getRawValue();
    editor.zeroInterest();
    expect(editor.terms.savingProductTermsForm.get('nominalAnnualInterestRate').value).toBe(0);
    expect(editor.policy.controls.interestMode.value).toBe('NONE');
    expect(editor.currency.savingProductCurrencyForm.getRawValue()).toEqual(core);
  });
});

describe('Policy authorization state and permissions', () => {
  let workflow: PolicyWorkflowComponent, api: any, permissions: string[];
  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    api = {
      versions: jest.fn(() => of([])),
      active: jest.fn(() => of(null)),
      audit: jest.fn(() => of([])),
      businessDate: jest.fn(() => of('2026-11-03')),
      submit: jest.fn(() => of({})),
      review: jest.fn(() => of({})),
      decide: jest.fn(() => of({}))
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ProductPolicyService, useValue: api },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions, userId: 1 }) } }
      ]
    });
    workflow = TestBed.runInInjectionContext(() => new PolicyWorkflowComponent());
    workflow.configuration = configuration as any;
    workflow.load();
    workflow.form.controls.effectiveDate.setValue('2026-11-04');
  });
  it('submits the current revision and explicit date, then refreshes real history', () => {
    expect(workflow.canSubmit).toBe(true);
    workflow.submit();
    expect(api.submit).toHaveBeenCalledWith(42, 7, '2026-11-04');
    expect(api.versions).toHaveBeenCalledTimes(2);
  });
  it('does not submit unsaved, stale-date, pending or already submitted revisions', () => {
    workflow.unsaved = true;
    expect(workflow.canSubmit).toBe(false);
    workflow.unsaved = false;
    workflow.form.controls.effectiveDate.setValue('2026-11-02');
    expect(workflow.canSubmit).toBe(false);
    workflow.form.controls.effectiveDate.setValue('2026-11-04');
    workflow.versions = [{ version: 7, status: 'REJECTED' } as any];
    expect(workflow.canSubmit).toBe(false);
  });
  it('never labels a future approved version active when active returns 204', () => {
    api.versions.mockReturnValue(of([{ version: 6, status: 'APPROVED', effectiveDate: '2026-11-05' }]));
    workflow.load();
    expect(workflow.active).toBeNull();
    expect(workflow.versions[0].status).toBe('APPROVED');
  });
  it('requires checker permission and excludes the submitting actor', () => {
    const v = { makerId: 1, status: 'PENDING_APPROVAL' } as any;
    expect(workflow.canCheck(v)).toBe(false);
    v.makerId = 2;
    expect(workflow.canCheck(v)).toBe(true);
    permissions = ['READ_SAVINGS_PRODUCT_POLICY'];
    expect(workflow.canCheck(v)).toBe(false);
    expect(workflow.canSubmit).toBe(false);
  });
  it('displays backend self-approval and revision failures without changing input', () => {
    workflow.failed(
      new HttpErrorResponse({ status: 403, error: { defaultUserMessage: 'Contributor may not approve' } })
    );
    expect(workflow.error).toBe('SavingsEditor.Denied');
    expect(workflow.details).toEqual(['Contributor may not approve']);
    workflow.failed(new HttpErrorResponse({ status: 409 }));
    expect(workflow.error).toBe('SavingsEditor.Conflict');
  });
  it('requires rejection reason and uses only the reviewed version', () => {
    workflow.review = { proposed: { savingsProductId: 42, version: 8, makerId: 2, status: 'PENDING_APPROVAL' } } as any;
    workflow.decide(false);
    expect(api.decide).not.toHaveBeenCalled();
    workflow.form.controls.reason.setValue('Invalid configuration');
    workflow.decide(false);
    expect(api.decide).toHaveBeenCalledWith(42, 8, false, 'Invalid configuration');
  });
  it('marks empty rejection reasons touched and still allows approval without a reason', () => {
    workflow.review = { proposed: { savingsProductId: 42, version: 8, makerId: 2, status: 'PENDING_APPROVAL' } } as any;
    workflow.decide(false);
    expect(workflow.form.controls.reason.hasError('required')).toBe(true);
    expect(workflow.form.controls.reason.touched).toBe(true);
    expect(api.decide).not.toHaveBeenCalled();
    workflow.decide(true);
    expect(api.decide).toHaveBeenCalledWith(42, 8, true, '');
    expect(workflow.form.controls.reason.valid).toBe(true);
  });
  it.each([
    'x'.repeat(1001),
    '\u0001'
  ])('still validates optional approval reason content', (reason) => {
    workflow.review = { proposed: { savingsProductId: 42, version: 8, makerId: 2, status: 'PENDING_APPROVAL' } } as any;
    workflow.form.controls.reason.setValue(reason);
    workflow.decide(true);
    expect(api.decide).not.toHaveBeenCalled();
    expect(workflow.form.controls.reason.invalid).toBe(true);
    expect(workflow.form.controls.reason.touched).toBe(true);
  });
  it.each([
    'submit',
    'approve',
    'reject'
  ])('keeps %s busy until its history reload completes', (action) => {
    const mutation = new Subject();
    const history = new Subject();
    api.versions.mockReturnValue(history);
    api.submit.mockReturnValue(mutation);
    api.decide.mockReturnValue(mutation);
    workflow.review = { proposed: { savingsProductId: 42, version: 8, makerId: 2, status: 'PENDING_APPROVAL' } } as any;
    workflow.form.controls.reason.setValue('Independent review');
    workflow.refreshed.subscribe(() =>
      workflow.ngOnChanges({ configuration: new SimpleChange(configuration, { ...configuration }, false) })
    );
    if (action === 'submit') workflow.submit();
    else workflow.decide(action === 'approve');
    mutation.next({});
    expect(workflow.busy).toBe(true);
    expect(api.versions).toHaveBeenCalledTimes(1);
    mutation.complete();
    expect(workflow.busy).toBe(true);
    expect(workflow.loaded).toBe(false);
    expect(api.versions).toHaveBeenCalledTimes(2);
    // A parent refresh and another click cannot start a concurrent load.
    workflow.ngOnChanges({ configuration: new SimpleChange(configuration, { ...configuration }, false) });
    workflow.load();
    workflow.inspect(workflow.review?.proposed);
    expect(api.versions).toHaveBeenCalledTimes(2);
    expect(api.review).not.toHaveBeenCalled();
    history.next([]);
    expect(workflow.busy).toBe(true);
    history.complete();
    expect(workflow.busy).toBe(false);
    expect(workflow.loaded).toBe(true);
  });
});

describe.each([
  [
    'create',
    CoreCreateSavingProductComponent,
    CreateSavingProductComponent
  ],
  [
    'edit',
    CoreEditSavingProductComponent,
    EditSavingProductComponent
  ]
] as const)('native %s editor unsaved changes', (_mode, Core, Host) => {
  let core: CoreCreateSavingProductComponent | CoreEditSavingProductComponent;
  let host: CreateSavingProductComponent | EditSavingProductComponent;
  let confirm: jest.SpyInstance;
  let router: { navigate: jest.Mock };
  beforeEach(() => {
    const query = convertToParamMap({ core: '1' });
    const data = { savingProductsTemplate: {}, savingProductAndTemplate: { id: 42 } };
    router = { navigate: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of(data), queryParamMap: of(query), snapshot: { data, queryParamMap: query } }
        },
        {
          provide: ProductsService,
          useValue: {
            createSavingProduct: jest.fn(() => of({ resourceId: 42 })),
            updateSavingProduct: jest.fn(() => of({ resourceId: 42 }))
          }
        },
        { provide: Router, useValue: router },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Accounting, useValue: { getAccountingRulesForSavings: (): string[] => [] } },
        { provide: TranslateService, useValue: { instant: () => 'Discard unsaved changes?' } }
      ]
    });
    core = TestBed.runInInjectionContext(() => new Core());
    const fb = new FormBuilder();
    for (const step of [
      'Details',
      'Currency',
      'Terms',
      'Settings',
      'Accounting'
    ]) {
      (core as any)['savingProduct' + step + 'Step'] = {
        ['savingProduct' + step + 'Form']: fb.group({ value: ['Persisted'] })
      };
    }
    core.savingProductChargesStep = { pristine: true, savingProductCharges: { charges: [] } } as any;
    host = TestBed.runInInjectionContext(() => new Host());
    (host as { core: typeof core }).core = core;
    confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  });
  afterEach(() => confirm.mockRestore());
  const canLeave = (component: unknown): boolean =>
    TestBed.runInInjectionContext(() =>
      productEditorGuard(component as any, {} as any, {} as any, {} as any)
    ) as boolean;
  it.each([
    0,
    1,
    2,
    3,
    4
  ])('protects unsaved core form %s when returning to unified mode', (index) => {
    core.coreForms[index].markAsDirty();
    expect(canLeave(host)).toBe(false);
    expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
    expect(core.coreForms[index].dirty).toBe(true);
    confirm.mockReturnValue(true);
    expect(canLeave(host)).toBe(true);
  });
  it('protects charge-only edits', () => {
    core.savingProductChargesStep.pristine = false;
    expect(canLeave(host)).toBe(false);
  });
  it('allows pristine forms and successful saves without a discard prompt', () => {
    expect(canLeave(host)).toBe(true);
    core.coreForms.forEach((form) => form.markAsDirty());
    core.savingProductChargesStep.pristine = false;
    core.submit();
    expect(core.dirty).toBe(false);
    expect(router.navigate).toHaveBeenCalled();
    expect(canLeave(host)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
  it('retains unified editor protection while a save is running', () => {
    const saving = { editor: { busy: true, dirty: false } };
    expect(canLeave(saving)).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });
});
