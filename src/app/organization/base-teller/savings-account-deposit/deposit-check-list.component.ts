/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  FormGroupDirective,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { MatCheckbox } from '@angular/material/checkbox';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatTableModule } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { BaseTellerService, CreditPaymentBank } from '../base-teller.service';
import { formatUnits } from '../cash-exchange/cash-exchange.models';
import { resolveLocale } from '../workspace/teller-workspace.view';
import {
  BANK_CATALOG_PERMISSION,
  CHECK_LIMITS,
  CheckClearingStatus,
  DepositCheckRequest,
  checkIdentity,
  checkTotalUnits,
  clearingLabels,
  clearingStatuses
} from './deposit-checks.models';
import { hasTellerPermission } from './multi-deposit.guard';
import { sessionAmount } from './multi-deposit.models';

export type BankCatalogState = 'loading' | 'ready' | 'empty' | 'denied' | 'error';

/** What the parent may submit. `checks` is a detached copy; the list stays editable until posting succeeds. */
export interface CheckListValue {
  checks: DepositCheckRequest[];
  totalUnits: bigint | null;
  declaredUnits: bigint | null;
  clearingStatus: CheckClearingStatus | null;
  ready: boolean;
  issue: string | null;
}

type CheckControls = {
  checkType: FormControl<string>;
  bank: FormControl<string>;
  checkNumber: FormControl<string>;
  amount: FormControl<string>;
  clearingStatus: FormControl<CheckClearingStatus>;
  accountNumber: FormControl<string>;
  routingCode: FormControl<string>;
};
type CheckRow = FormGroup<CheckControls>;

const IDENTIFIER = /^[A-Za-z0-9-]+$/;
const PRINTABLE = /^[^\p{Cc}]*\S[^\p{Cc}]*$/u;

/**
 * WEB-1566 check capture: a local list of checks for one deposit. Nothing is posted from here; the parent submits the
 * list once the teller confirms the final review.
 */
@Component({
  selector: 'mifosx-deposit-check-list',
  templateUrl: './deposit-check-list.component.html',
  styleUrls: ['./deposit-check-list.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatIcon,
    MatIconButton,
    MatProgressSpinner,
    MatRadioButton,
    MatRadioGroup,
    MatTableModule
  ],
  // The entry form holds the next check, so it is empty by design: Material's default matcher flags its fields only
  // once touched or submitted, where the enclosing step's matcher would flag them whenever the teller left that step.
  providers: [ErrorStateMatcher],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DepositCheckListComponent implements OnInit {
  private readonly baseTeller = inject(BaseTellerService);
  private readonly auth = inject(AuthenticationService);
  private readonly translate = inject(TranslateService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly currency = input.required<string>();
  readonly precision = input.required<number>();
  readonly declaredAmount = input<string | number | null>(null);
  readonly canAuthorizeClearing = input(false);
  readonly locked = input(false);

  readonly limits = CHECK_LIMITS;
  readonly clearingLabels = clearingLabels;
  readonly columns = [
    'sequence',
    'checkType',
    'bank',
    'checkNumber',
    'amount',
    'clearingStatus',
    'actions'
  ];
  readonly banks = signal<CreditPaymentBank[]>([]);
  readonly bankState = signal<BankCatalogState>('loading');
  readonly editingIndex = signal<number | null>(null);

  readonly entry = this.createRow();
  /** Resetting through the directive also clears its submitted flag, so the emptied entry shows no errors. */
  private readonly entryForm = viewChild(FormGroupDirective);
  readonly clearingAcknowledged = new FormControl(false, { nonNullable: true });
  readonly checks = new FormArray<CheckRow>([], (array) => this.listErrors(array as FormArray<CheckRow>));
  private readonly revision = signal(0);

  /** Read by the parent. Recomputed after every list change and whenever an input the validators read changes. */
  readonly value = computed<CheckListValue>(() => {
    this.revision();
    this.declaredAmount();
    this.precision();
    this.bankState();
    this.editingIndex();
    this.canAuthorizeClearing();
    return untracked(() => this.snapshot());
  });

  constructor() {
    // Validators read these inputs, so a change re-validates every row before the value is recomputed.
    effect(() => {
      this.precision();
      this.canAuthorizeClearing();
      this.banks();
      untracked(() => this.revalidate());
    });
    effect(() => {
      const locked = this.locked();
      untracked(() => {
        for (const control of [
          this.entry,
          this.clearingAcknowledged
        ]) {
          if (locked) control.disable({ emitEvent: false });
          else control.enable({ emitEvent: false });
        }
        this.cdr.markForCheck();
      });
    });
  }

  ngOnInit(): void {
    this.entry.controls.clearingStatus.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clearingAcknowledged.reset());
    this.loadBanks();
  }

  get canReadBanks(): boolean {
    return hasTellerPermission(this.auth.getCredentials()?.permissions ?? [], BANK_CATALOG_PERMISSION);
  }

  loadBanks(): void {
    if (!this.canReadBanks) {
      this.bankState.set('denied');
      return;
    }
    this.bankState.set('loading');
    this.baseTeller
      .getCreditPaymentContext({ localErrors: true })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.cdr.markForCheck())
      )
      .subscribe({
        next: (context) => {
          const banks = (context?.banks ?? []).filter(
            (bank) => typeof bank?.code === 'string' && bank.code.trim() && bank.code.length <= CHECK_LIMITS.bank
          );
          this.banks.set(banks);
          this.bankState.set(banks.length ? 'ready' : 'empty');
        },
        error: (error: unknown) => {
          this.banks.set([]);
          this.bankState.set(error instanceof HttpErrorResponse && error.status === 403 ? 'denied' : 'error');
        }
      });
  }

  bankName(code: string): string {
    const bank = this.banks().find((option) => option.code === code);
    return bank ? `${bank.name} · ${bank.code}` : code;
  }

  get selectedClearing(): CheckClearingStatus {
    return this.entry.controls.clearingStatus.value;
  }

  /** Adds the entry to the local list, or saves the row being edited. Nothing is sent to the server. */
  saveCheck(): void {
    this.entry.markAllAsTouched();
    if (this.locked() || !this.canSaveEntry) return;
    const value = this.normalized(this.entry.getRawValue());
    const index = this.editingIndex();
    if (index == null) this.checks.push(this.createRow(value));
    else this.checks.at(index).setValue(value);
    this.resetEntry();
    this.revalidate();
  }

  editCheck(index: number): void {
    if (this.locked() || index < 0 || index >= this.checks.length) return;
    const row = this.checks.at(index).getRawValue();
    this.editingIndex.set(index);
    this.entry.setValue(row);
    this.clearingAcknowledged.setValue(false);
    this.entry.markAsPristine();
    this.revalidate();
  }

  cancelEdit(): void {
    this.resetEntry();
    this.revalidate();
  }

  removeCheck(index: number): void {
    if (this.locked() || index < 0 || index >= this.checks.length) return;
    this.checks.removeAt(index);
    if (this.editingIndex() === index) this.resetEntry();
    else if (this.editingIndex() != null && this.editingIndex()! > index) this.editingIndex.update((i) => i! - 1);
    this.revalidate();
  }

  clearList(): void {
    if (this.locked()) return;
    this.checks.clear();
    this.resetEntry();
    this.revalidate();
  }

  /** Called by the parent after an authoritative posting result; failures keep the list for correction. */
  reset(): void {
    this.checks.clear();
    this.resetEntry();
    this.revalidate();
  }

  get canSaveEntry(): boolean {
    return (
      this.bankState() === 'ready' &&
      this.entry.valid &&
      (this.selectedClearing !== 'CLEARED' || this.clearingAcknowledged.value) &&
      (this.editingIndex() != null || this.checks.length < CHECK_LIMITS.checks)
    );
  }

  get entryDuplicate(): boolean {
    return !!this.entry.errors?.['duplicate'];
  }

  get entryMixed(): boolean {
    return !!this.entry.errors?.['mixedClearing'];
  }

  get totalUnits(): bigint | null {
    return checkTotalUnits(this.rows, this.precision());
  }

  get declaredUnits(): bigint | null {
    const units = sessionAmount(this.declaredAmount(), this.precision());
    return units != null && units > 0n ? units : null;
  }

  get differenceUnits(): bigint | null {
    const total = this.totalUnits;
    const declared = this.declaredUnits;
    return total == null || declared == null ? null : declared - total;
  }

  /** The declared amount and the checks differ; bigint literals are not available in templates. */
  get differenceOpen(): boolean {
    const difference = this.differenceUnits;
    return difference != null && difference !== 0n;
  }

  money(units: bigint | null): string {
    if (units == null || !this.currency()) return '—';
    const sign = units < 0n ? '−' : '';
    const locale = resolveLocale(this.translate.currentLang || this.translate.defaultLang);
    return sign + formatUnits(units < 0n ? -units : units, this.precision(), this.currency(), locale);
  }

  rowMoney(amount: string): string {
    return this.money(sessionAmount(amount, this.precision()));
  }

  get rows(): DepositCheckRequest[] {
    return this.checks.controls.map((row) => this.request(row.getRawValue()));
  }

  /** The first reason the list cannot be submitted, as a translation key. */
  get issue(): string | null {
    if (this.bankState() !== 'ready') return 'depositChecks.issues.catalog';
    if (!this.checks.length) return 'depositChecks.issues.empty';
    if (this.editingIndex() != null) return 'depositChecks.issues.editing';
    if (this.checks.errors?.['mixedClearing']) return 'depositChecks.issues.mixed';
    if (this.checks.errors?.['duplicate']) return 'depositChecks.issues.duplicate';
    if (this.checks.errors?.['tooMany']) return 'depositChecks.issues.tooMany';
    if (this.checks.controls.some((row) => row.invalid)) return 'depositChecks.issues.invalidRow';
    if (this.declaredUnits == null) return 'depositChecks.issues.declared';
    if (this.totalUnits !== this.declaredUnits) return 'depositChecks.issues.mismatch';
    return null;
  }

  private snapshot(): CheckListValue {
    const checks = this.rows;
    const statuses = clearingStatuses(checks);
    const issue = this.issue;
    return {
      checks,
      totalUnits: this.totalUnits,
      declaredUnits: this.declaredUnits,
      clearingStatus: statuses.size === 1 ? [...statuses][0] : null,
      ready: issue == null,
      issue
    };
  }

  /** Re-runs validators that depend on other rows or on inputs, then publishes a new value. */
  private revalidate(): void {
    // A group's updateValueAndValidity does not re-run its children's validators.
    for (const group of [
      ...this.checks.controls,
      this.entry
    ]) {
      Object.values(group.controls).forEach((control) => control.updateValueAndValidity({ emitEvent: false }));
      group.updateValueAndValidity({ emitEvent: false });
    }
    this.checks.updateValueAndValidity({ emitEvent: false });
    this.revision.update((value) => value + 1);
    this.cdr.markForCheck();
  }

  private resetEntry(): void {
    this.editingIndex.set(null);
    const form = this.entryForm();
    if (form) form.resetForm();
    else this.entry.reset();
    this.clearingAcknowledged.reset();
    this.entry.updateValueAndValidity();
  }

  private normalized(value: ReturnType<CheckRow['getRawValue']>): ReturnType<CheckRow['getRawValue']> {
    return {
      ...value,
      checkType: value.checkType.trim(),
      checkNumber: value.checkNumber.trim(),
      amount: value.amount.trim(),
      accountNumber: value.accountNumber.trim(),
      routingCode: value.routingCode.trim()
    };
  }

  private request(value: ReturnType<CheckRow['getRawValue']>): DepositCheckRequest {
    return {
      checkType: value.checkType,
      bank: value.bank,
      checkNumber: value.checkNumber,
      amount: value.amount,
      clearingStatus: value.clearingStatus,
      ...(value.accountNumber ? { accountNumber: value.accountNumber } : {}),
      ...(value.routingCode ? { routingCode: value.routingCode } : {})
    };
  }

  private createRow(value?: ReturnType<CheckRow['getRawValue']>): CheckRow {
    const row = new FormGroup<CheckControls>(
      {
        checkType: new FormControl(value?.checkType ?? '', {
          nonNullable: true,
          validators: [
            Validators.required,
            Validators.maxLength(CHECK_LIMITS.checkType),
            Validators.pattern(PRINTABLE)
          ]
        }),
        bank: new FormControl(value?.bank ?? '', {
          nonNullable: true,
          validators: [
            Validators.required,
            (control) => this.bankError(control)
          ]
        }),
        checkNumber: new FormControl(value?.checkNumber ?? '', {
          nonNullable: true,
          validators: [
            Validators.required,
            Validators.maxLength(CHECK_LIMITS.checkNumber),
            (control) => this.identifierError(control)
          ]
        }),
        amount: new FormControl(value?.amount ?? '', {
          nonNullable: true,
          validators: [
            Validators.required,
            (control) => this.amountError(control)
          ]
        }),
        clearingStatus: new FormControl<CheckClearingStatus>(value?.clearingStatus ?? 'SUBJECT_TO_COLLECTION', {
          nonNullable: true,
          validators: [
            Validators.required,
            (control) => this.clearingError(control)
          ]
        }),
        accountNumber: new FormControl(value?.accountNumber ?? '', {
          nonNullable: true,
          validators: [
            Validators.maxLength(CHECK_LIMITS.accountNumber),
            (control) => this.identifierError(control, true)
          ]
        }),
        routingCode: new FormControl(value?.routingCode ?? '', {
          nonNullable: true,
          validators: [
            Validators.maxLength(CHECK_LIMITS.routingCode),
            (control) => this.identifierError(control, true)
          ]
        })
      },
      value ? null : (group) => this.entryErrors(group as CheckRow)
    );
    return row;
  }

  private bankError(control: AbstractControl): ValidationErrors | null {
    if (!control.value) return null;
    return this.banks().some((bank) => bank.code === control.value) ? null : { unknownBank: true };
  }

  private identifierError(control: AbstractControl, optional = false): ValidationErrors | null {
    const value = String(control.value ?? '').trim();
    if (!value) return optional ? null : { required: true };
    return IDENTIFIER.test(value) ? null : { identifier: true };
  }

  private amountError(control: AbstractControl): ValidationErrors | null {
    const value = String(control.value ?? '').trim();
    if (!value) return null;
    if (!/^\d+(?:\.\d+)?$/.test(value)) return { money: true };
    const units = sessionAmount(value, this.precision());
    if (units == null) return value.split('.')[1]?.length > this.precision() ? { precision: true } : { money: true };
    return units > 0n ? null : { positive: true };
  }

  private clearingError(control: AbstractControl): ValidationErrors | null {
    if (control.value !== 'SUBJECT_TO_COLLECTION' && control.value !== 'CLEARED') return { clearing: true };
    return control.value === 'CLEARED' && !this.canAuthorizeClearing() ? { clearingNotAuthorized: true } : null;
  }

  /** The entry may not duplicate another row or introduce a second clearing status. */
  private entryErrors(group: CheckRow): ValidationErrors | null {
    if (!this.checks) return null;
    const value = group.getRawValue();
    const others = this.checks.controls
      .filter((_, index) => index !== this.editingIndex())
      .map((row) => row.getRawValue());
    const errors: ValidationErrors = {};
    if (value.bank && value.checkNumber.trim() && others.some((row) => checkIdentity(row) === checkIdentity(value)))
      errors['duplicate'] = true;
    if (others.some((row) => row.clearingStatus !== value.clearingStatus)) errors['mixedClearing'] = true;
    return Object.keys(errors).length ? errors : null;
  }

  private listErrors(array: FormArray<CheckRow>): ValidationErrors | null {
    const rows = array.controls.map((row) => row.getRawValue());
    const errors: ValidationErrors = {};
    if (new Set(rows.map(checkIdentity)).size !== rows.length) errors['duplicate'] = true;
    if (clearingStatuses(rows).size > 1) errors['mixedClearing'] = true;
    if (rows.length > CHECK_LIMITS.checks) errors['tooMany'] = true;
    return Object.keys(errors).length ? errors : null;
  }
}
