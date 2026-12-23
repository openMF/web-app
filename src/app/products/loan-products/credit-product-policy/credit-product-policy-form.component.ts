/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, DestroyRef, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, FormControl, FormGroupDirective, NgForm } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatTableModule } from '@angular/material/table';
import { Subscription, startWith } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  BonusForm,
  CreditLineLimitForm,
  CreditPolicyForm,
  CreditPolicyTemplate,
  FeeForm,
  GraceForm,
  NativeContext,
  OptionName,
  POLICY_FIELD_OPTIONS,
  POLICY_SECTIONS,
  PolicyIssue,
  PolicySection,
  bonusGroup,
  creditLineLimitGroup,
  feeGroup,
  interestPaymentGrace,
  sectionOf,
  syncGracePolicies
} from './credit-product-policy.model';
import { CreditPolicyReferences } from './credit-product-policy.service';

/** Backend field path of a form control, e.g. `fees[1].chargeId`. */
export function controlPath(control: AbstractControl): string {
  let path = '';
  let current = control;
  while (current.parent) {
    const parent = current.parent;
    const part =
      parent instanceof FormArray
        ? `[${parent.controls.indexOf(current)}]`
        : Object.keys(parent.controls).find((key) => (parent.controls as Record<string, unknown>)[key] === current);
    path = !path || path.startsWith('[') ? part + path : `${part}.${path}`;
    current = parent;
  }
  return path;
}
function rootIssues(control: AbstractControl): PolicyIssue[] {
  let root = control;
  while (root.parent) root = root.parent;
  return root.errors?.['policy'] || [];
}
/** Shows a field in error when the policy validator reports an issue for its exact backend path. */
export class CreditPolicyErrorMatcher implements ErrorStateMatcher {
  isErrorState(control: FormControl | null, form: FormGroupDirective | NgForm | null): boolean {
    if (!control || !(control.dirty || control.touched || form?.submitted)) return false;
    const path = controlPath(control);
    return control.invalid || rootIssues(control).some((issue) => issue.field === path);
  }
}
/** Issues reported for a group or row as a whole rather than for one field. */
const GROUP_ISSUE = /^(?:interestRate|term|downPayment|renewal|vat|collateral|fees|bonuses|gracePolicies(?:\[\d+\])?)$/;

interface Option {
  id: number;
  label: string;
  missing?: boolean;
}

@Component({
  selector: 'mifosx-credit-product-policy-form',
  templateUrl: './credit-product-policy-form.component.html',
  styleUrls: ['./credit-product-policy.component.scss'],
  providers: [{ provide: ErrorStateMatcher, useClass: CreditPolicyErrorMatcher }],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatExpansionModule,
    MatTableModule
  ]
})
export class CreditProductPolicyFormComponent implements OnChanges {
  /** The policy form; disabled for read-only users and published versions. */
  @Input({ required: true }) form: CreditPolicyForm;
  @Input({ required: true }) template: CreditPolicyTemplate;
  @Input() references: CreditPolicyReferences | null = null;
  /** Native snapshot that names saved references and carries the native tax group rate. */
  @Input() nativeContext: NativeContext | null = null;
  @Input() readOnly = false;
  /** Prefix for element ids, so a published version can be shown beside the draft. */
  @Input() idPrefix = 'credit-policy';
  private builder = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  private subscription?: Subscription;
  readonly sections = POLICY_SECTIONS;
  readonly feeColumns = [
    'category',
    'code',
    'chargeId',
    'recurrence',
    'annualFinancing',
    'allowedTreatments',
    'defaultTreatment',
    'vatApplicable',
    'vatAmountMode',
    'actions'
  ];
  readonly bonusColumns = [
    'code',
    'type',
    'maximumPercentage',
    'requiresAuthorization',
    'actions'
  ];
  readonly limitColumns = [
    'creditLine',
    'maximumFinancedPrincipal',
    'actions'
  ];
  feeRows: FeeForm[] = [];
  bonusRows: BonusForm[] = [];
  limitRows: CreditLineLimitForm[] = [];

  constructor() {
    this.destroyRef.onDestroy(() => this.subscription?.unsubscribe());
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!changes['form']) return;
    this.subscription?.unsubscribe();
    this.subscription = new Subscription();
    // Selecting PF and/or PD keeps exactly one grace policy per supported type; patches never emit this event.
    this.subscription.add(
      this.form.controls.supportedAmortizationTypes.valueChanges.subscribe(() =>
        syncGracePolicies(this.form, this.builder)
      )
    );
    this.subscription.add(this.form.valueChanges.pipe(startWith(null)).subscribe(() => this.refreshRows()));
  }
  /** Table data must be a new array only when rows were added or removed. */
  private refreshRows() {
    const fees = this.form.controls.fees.controls,
      bonuses = this.form.controls.bonuses.controls,
      limits = this.form.controls.creditLineLimits.controls;
    if (fees.length !== this.feeRows.length || fees.some((row, i) => row !== this.feeRows[i])) this.feeRows = [...fees];
    if (bonuses.length !== this.bonusRows.length || bonuses.some((row, i) => row !== this.bonusRows[i]))
      this.bonusRows = [...bonuses];
    if (limits.length !== this.limitRows.length || limits.some((row, i) => row !== this.limitRows[i]))
      this.limitRows = [...limits];
  }

  /** The template's list, or the client's copy of a plugin enum the template does not advertise. */
  options(name: OptionName): readonly string[] {
    return this.template?.options?.[name] || POLICY_FIELD_OPTIONS[name] || [];
  }
  get issues(): PolicyIssue[] {
    return this.form.errors?.['policy'] || [];
  }
  get showIssues(): boolean {
    return this.form.touched && !this.readOnly;
  }
  /** Translation key of the first issue reported for an exact field path. */
  issue(field: string): string {
    const found = this.issues.find((item) => item.field === field);
    return found ? 'creditProductPolicy.issues.' + found.key : '';
  }
  /** Group-level issues of a section; field-level issues are shown beside their field. */
  sectionIssues(section: PolicySection): PolicyIssue[] {
    return this.showIssues
      ? this.issues.filter((item) => sectionOf(item.field) === section && GROUP_ISSUE.test(item.field))
      : [];
  }
  sectionIssueCount(section: PolicySection): number {
    return this.showIssues ? this.issues.filter((item) => sectionOf(item.field) === section).length : 0;
  }

  get grace(): GraceForm[] {
    return this.form.controls.gracePolicies.controls;
  }
  interestGrace(row: GraceForm): number {
    return interestPaymentGrace(row.controls.graceMode.value, row.controls.principalGracePeriods.value);
  }
  get vatEnabled(): boolean {
    return this.form.controls.vat.controls.enabled.value;
  }
  get collateralEnabled(): boolean {
    return this.form.controls.collateral.controls.enabled.value;
  }
  /** An LTV basis applies only to a maximum LTV. */
  get ltvRules(): boolean {
    return !!(this.form.controls.collateral.controls.maximumLoanToValuePercentage.value || '').trim();
  }
  /** Credit lines a limit can cap: those of the policy classification. */
  get classifiedLines(): readonly string[] {
    return this.form.controls.applicability.value;
  }
  /** Liquid collateral rules apply only to a positive percentage. */
  get liquidRules(): boolean {
    const value = (this.form.controls.collateral.controls.liquidCollateralPercentage.value || '').trim();
    return /^\d+(?:\.\d+)?$/.test(value) && !/^0*(?:\.0*)?$/.test(value);
  }
  get currency(): string {
    return this.form.controls.currencyCode.value || this.nativeContext?.product?.currencyCode || '';
  }

  addFee() {
    this.form.controls.fees.push(feeGroup(this.builder));
    this.form.controls.fees.markAsDirty();
  }
  removeFee(index: number) {
    this.form.controls.fees.removeAt(index);
    this.form.controls.fees.markAsDirty();
  }
  addBonus() {
    this.form.controls.bonuses.push(bonusGroup(this.builder));
    this.form.controls.bonuses.markAsDirty();
  }
  removeBonus(index: number) {
    this.form.controls.bonuses.removeAt(index);
    this.form.controls.bonuses.markAsDirty();
  }
  addCreditLineLimit() {
    this.form.controls.creditLineLimits.push(creditLineLimitGroup(this.builder));
    this.form.controls.creditLineLimits.markAsDirty();
  }
  removeCreditLineLimit(index: number) {
    this.form.controls.creditLineLimits.removeAt(index);
    this.form.controls.creditLineLimits.markAsDirty();
  }

  /**
   * Eligible native references in the product currency. A saved reference the catalog no longer offers stays visible
   * and is marked unavailable; it is never replaced silently.
   */
  private withSaved(options: Option[], selected: number[], name: (id: number) => string | undefined): Option[] {
    const missing = selected
      .filter((id) => id != null && !options.some((option) => option.id === id))
      .map((id) => ({ id, label: name(id) || `#${id}`, missing: true }));
    return [
      ...options,
      ...missing
    ];
  }
  chargeOptions(row: FeeForm): Option[] {
    const charges = (this.references?.charges || []).filter(
      (charge) => charge.active && (!this.currency || charge.currency?.code === this.currency)
    );
    return this.withSaved(
      charges.map((charge) => ({
        id: charge.id,
        label: charge.chargeTimeType?.value ? `${charge.name} (${charge.chargeTimeType.value})` : charge.name
      })),
      [row.controls.chargeId.value],
      (id) => this.chargeName(id)
    );
  }
  chargeName(id: number): string | undefined {
    return (
      this.nativeContext?.charges?.find((charge) => charge.chargeId === id)?.name ??
      this.references?.charges?.find((charge) => charge.id === id)?.name
    );
  }
  get taxGroupOptions(): Option[] {
    const selected = this.form.controls.vat.controls.taxGroupId.value;
    return this.withSaved(
      (this.references?.taxGroups || []).map((group) => ({ id: group.id, label: group.name })),
      [selected],
      (id) => (this.nativeContext?.taxGroup?.taxGroupId === id ? this.nativeContext.taxGroup.name : undefined)
    );
  }
  get renewalProductOptions(): Option[] {
    const own = this.nativeContext?.product?.loanProductId;
    return this.withSaved(
      (this.references?.loanProducts || [])
        .filter((product) => product.id !== own && (!this.currency || product.currency?.code === this.currency))
        .map((product) => ({ id: product.id, label: product.name })),
      this.form.controls.renewal.controls.eligibleLoanProductIds.value,
      (id) => this.nativeContext?.renewalLoanProducts?.find((product) => product.productId === id)?.name
    );
  }
  get collateralProductOptions(): Option[] {
    return this.withSaved(
      (this.references?.savingsProducts || [])
        .filter((product) => !this.currency || product.currency?.code === this.currency)
        .map((product) => ({ id: product.id, label: product.name })),
      this.form.controls.collateral.controls.eligibleCollateralSavingsProductIds.value,
      (id) => this.nativeContext?.collateralSavingsProducts?.find((product) => product.productId === id)?.name
    );
  }
  /** The VAT rate is only ever shown from a validated native tax group snapshot. */
  get nativeTaxRate(): string | null {
    const group = this.nativeContext?.taxGroup;
    return group && group.taxGroupId === this.form.controls.vat.controls.taxGroupId.value
      ? group.activePercentage
      : null;
  }
  get unavailableCatalogs(): string[] {
    if (!this.references || this.readOnly) return [];
    return ([
        'charges',
        'taxGroups',
        'loanProducts',
        'savingsProducts'
      ] as const).filter((name) => this.references[name] == null);
  }
  trackRow(_: number, row: unknown) {
    return row;
  }
}
