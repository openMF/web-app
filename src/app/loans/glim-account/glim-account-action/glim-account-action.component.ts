/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormArray, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { MatProgressBar } from '@angular/material/progress-bar';

/** rxjs Imports */
import { forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';

/** Custom Imports */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { OrganizationService } from 'app/organization/organization.service';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { PaymentTypeOption } from 'app/shared/models/general.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  FineractDate,
  GlimAccount,
  GlimActionOutcome,
  GlimCommand,
  GlimMember,
  membersFor
} from '../glim-account.model';
import { GlimAccountService } from '../glim-account.service';

/** What the form of a command asks for. */
interface GlimActionForm {
  /** Translation key of the form's heading. */
  title: string;
  /** Label of the date and its name in the request; the undo commands take no date. */
  date?: { label: string; field: string };
  /** Label of the amount per member; the other commands act on the loans as they are. */
  amount?: string;
  /** Whether the form offers a payment type. */
  paymentType?: boolean;
}

const ACTION_FORMS: Record<GlimCommand, GlimActionForm> = {
  approve: {
    title: 'labels.menus.Approve',
    date: { label: 'labels.inputs.Approved On Date', field: 'approvedOnDate' },
    amount: 'labels.inputs.Approved Amount'
  },
  reject: {
    title: 'labels.menus.Reject',
    date: { label: 'labels.inputs.Rejected On Date', field: 'rejectedOnDate' }
  },
  undoapproval: { title: 'labels.menus.Undo Approval' },
  disburse: {
    title: 'labels.menus.Disburse',
    date: { label: 'labels.inputs.Disbursed On', field: 'actualDisbursementDate' },
    paymentType: true
  },
  undodisbursal: { title: 'labels.menus.Undo Disbursal' },
  glimrepayment: {
    title: 'labels.menus.Make Repayment',
    date: { label: 'labels.inputs.Transaction Date', field: 'transactionDate' },
    amount: 'labels.inputs.Transaction Amount',
    paymentType: true
  }
};

/**
 * Accepts amounts the currency can hold. Others would be rounded, so the members would not add up to the group total.
 * @param {number} decimals Decimal places of the currency.
 */
function maxDecimalsValidator(decimals: number): ValidatorFn {
  return ({ value }: AbstractControl<number | null>) =>
    value === null || Number(value.toFixed(decimals)) === value ? null : { maxDecimals: { decimals } };
}

/**
 * Form that runs one command on a whole GLIM account.
 */
@Component({
  selector: 'mifosx-glim-account-action',
  templateUrl: './glim-account-action.component.html',
  styleUrl: './glim-account-action.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GlimAccountActionComponent implements OnInit {
  private glimAccountService = inject(GlimAccountService);
  private loansService = inject(LoansService);
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);

  /** Account the command runs on. */
  readonly account = input.required<GlimAccount>();
  /** Command to run. */
  readonly command = input.required<GlimCommand>();
  /** Emits when the command was answered, or when its outcome is unknown. */
  readonly completed = output<GlimActionOutcome>();
  /** Emits when the user leaves the form without running the command. */
  readonly cancelled = output<void>();

  readonly config = computed(() => ACTION_FORMS[this.command()]);
  /** Member loans the command acts on. */
  readonly members = computed(() => membersFor(this.command(), this.account().members));
  /** True while the command runs; the form is locked so it can't be sent twice. */
  readonly isSubmitting = signal(false);
  /** True while the amounts due are read for a repayment. */
  readonly isLoadingDues = signal(false);
  readonly paymentTypes = signal<PaymentTypeOption[]>([]);

  /** Dates allowed. */
  minDate = new Date(2000, 0, 1);
  maxDate = this.settingsService.businessDate;

  readonly form = new FormGroup({
    date: new FormControl<Date | null>(null),
    expectedDisbursementDate: new FormControl<Date | null>(null),
    paymentTypeId: new FormControl<number | null>(null),
    note: new FormControl(''),
    /** One amount per member, in the order of `members`. */
    amounts: new FormArray<FormControl<number | null>>([])
  });

  ngOnInit() {
    const { date, amount, paymentType } = this.config();
    if (date) {
      this.minDate = this.earliestDate();
      this.form.controls.date.addValidators(Validators.required);
      this.form.controls.date.setValue(this.settingsService.businessDate);
    }
    if (amount) {
      const validators: ValidatorFn[] = this.isApproval ? [
            Validators.required,
            Validators.min(10 ** -this.decimals)
          ] : [Validators.min(0)];
      validators.push(maxDecimalsValidator(this.decimals));
      for (const member of this.members()) {
        this.form.controls.amounts.push(new FormControl(this.isApproval ? member.principal : null, validators));
      }
    }
    if (this.isApproval) {
      this.form.controls.expectedDisbursementDate.addValidators(Validators.required);
      this.form.controls.expectedDisbursementDate.setValue(this.expectedDisbursementDate());
    }
    if (paymentType) {
      this.organizationService
        .getPaymentTypes()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((paymentTypes: PaymentTypeOption[]) => this.paymentTypes.set(paymentTypes));
    }
    if (this.command() === 'glimrepayment') {
      this.loadAmountsDue();
    }
  }

  get isApproval(): boolean {
    return this.command() === 'approve';
  }

  /** Decimal places of the loan currency. */
  private get decimals(): number {
    return this.account().currency?.decimalPlaces ?? 2;
  }

  /** Sum of the amounts entered. */
  get total(): number {
    const sum = this.form.controls.amounts.controls.reduce((total, amount) => total + (amount.value ?? 0), 0);
    // Adding decimals leaves float noise, such as 0.1 + 0.2 = 0.30000000000000004.
    return Number(sum.toFixed(this.decimals));
  }

  /** Whether the form can be sent. A repayment needs an amount for at least one member. */
  get canSubmit(): boolean {
    if (this.form.invalid || this.isSubmitting() || this.isLoadingDues() || this.members().length === 0) {
      return false;
    }
    return this.command() !== 'glimrepayment' || this.total > 0;
  }

  /** Runs the command. */
  submit() {
    if (!this.canSubmit) {
      return;
    }
    const data = this.buildRequest();
    this.isSubmitting.set(true);
    this.form.disable();
    this.glimAccountService
      .executeCommand(this.account().glimId, this.command(), data)
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => this.completed.emit(this.pendingApproval.handle(response) ? 'queued' : 'done'),
        error: (error: HttpErrorResponse) => {
          // Only a 4xx says the command was refused. A lost connection, a server failure or a success with an
          // unreadable body doesn't tell whether it ran.
          if (error.status >= 400 && error.status < 500) {
            this.form.enable();
          } else {
            this.completed.emit('unknown');
          }
        }
      });
  }

  /**
   * Request body of the command. Fineract reads the approval and the repayment per member, each entry with its own
   * date format, and applies every other request as it is to each member loan.
   */
  private buildRequest(): object {
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const { date, expectedDisbursementDate, paymentTypeId, note, amounts } = this.form.getRawValue();
    const { date: dateField } = this.config();
    const common = {
      ...(dateField ? { [dateField.field]: this.dateUtils.formatDate(date, dateFormat), dateFormat, locale } : {}),
      ...(paymentTypeId ? { paymentTypeId } : {}),
      ...(note?.trim() ? { note: note.trim() } : {})
    };
    const entries = this.members().map((member, index) => ({ loanId: member.loanId, amount: amounts[index] ?? 0 }));

    switch (this.command()) {
      case 'approve':
        return {
          approvalFormData: entries.map(({ loanId, amount }) => ({
            ...common,
            loanId,
            approvedLoanAmount: amount,
            expectedDisbursementDate: this.dateUtils.formatDate(expectedDisbursementDate, dateFormat)
          })),
          glimPrincipal: this.approvedPrincipal(),
          locale
        };
      case 'glimrepayment':
        return {
          formDataArray: entries
            .filter(({ amount }) => amount > 0)
            .map(({ loanId, amount }) => ({ ...common, loanId, transactionAmount: amount })),
          locale
        };
      default:
        // A disbursement sends no amount: Fineract would disburse it to every member. Without one, each loan is
        // disbursed for the principal it was approved for.
        return common;
    }
  }

  /** Principal of the group once this approval ran: the amounts entered and the members approved earlier. */
  private approvedPrincipal(): number {
    const entered = new Set(this.members().map((member) => member.loanId));
    const sum = this.account()
      .members.filter((member) => !entered.has(member.loanId))
      .reduce((total, member) => total + member.principal, this.total);
    return Number(sum.toFixed(this.decimals));
  }

  /**
   * Starts each repayment at what the member owes. An amount that can't be read has to be filled in, with 0 to skip
   * the member, so nobody is left out unnoticed.
   */
  private loadAmountsDue() {
    this.isLoadingDues.set(true);
    forkJoin(
      this.members().map((member) =>
        this.loansService.getLoanActionTemplate(String(member.loanId), 'repayment').pipe(
          map((template: { amount?: number }) => template?.amount ?? null),
          catchError(() => of(null))
        )
      )
    )
      .pipe(
        finalize(() => this.isLoadingDues.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((amounts) =>
        amounts.forEach((amount, index) => {
          const control = this.form.controls.amounts.at(index);
          if (control.pristine) {
            control.setValue(amount);
          }
          if (amount === null) {
            control.addValidators(Validators.required);
            control.updateValueAndValidity();
            control.markAsTouched();
          }
        })
      );
  }

  /** Earliest date the command can have: the latest date on which a member loan reached its current state. */
  private earliestDate(): Date {
    const reached = (member: GlimMember): FineractDate | undefined => {
      switch (this.command()) {
        case 'disburse':
          return member.timeline.approvedOnDate;
        case 'glimrepayment':
          return member.timeline.actualDisbursementDate;
        default:
          return member.timeline.submittedOnDate;
      }
    };
    return this.latest(this.members().map(reached)) ?? this.minDate;
  }

  /** Disbursement date planned in the application, or the business date when that has passed. */
  private expectedDisbursementDate(): Date {
    const businessDate = this.settingsService.businessDate;
    const planned = this.latest(this.members().map((member) => member.timeline.expectedDisbursementDate));
    return planned && planned > businessDate ? planned : businessDate;
  }

  private latest(dates: (FineractDate | undefined)[]): Date | undefined {
    return dates
      .filter((date) => !!date)
      .map((date) => this.dateUtils.parseDate(date))
      .sort((first, second) => second.getTime() - first.getTime())[0];
  }
}
