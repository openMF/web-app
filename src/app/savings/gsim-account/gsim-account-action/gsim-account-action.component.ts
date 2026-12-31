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
import { MatCheckbox } from '@angular/material/checkbox';
import { MatProgressBar } from '@angular/material/progress-bar';

/** rxjs Imports */
import { finalize } from 'rxjs/operators';

/** Custom Imports */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from 'app/organization/organization.service';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { SettingsService } from 'app/settings/settings.service';
import { financialRestrictionError } from 'app/savings/shared/financial-restriction-error';
import { PaymentTypeOption } from 'app/shared/models/general.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  FineractDate,
  GsimAccount,
  GsimActionOutcome,
  GsimCommand,
  GsimMember,
  membersFor
} from '../gsim-account.model';
import { GsimAccountService } from '../gsim-account.service';

/** What the form of a command asks for. */
interface GsimActionForm {
  /** Translation key of the form's heading. */
  title: string;
  /** Label of the date and its name in the request; undoing an approval takes no date. */
  date?: { label: string; field: string };
  /** Whether the form takes an amount per member. */
  amounts?: boolean;
  /** Whether the form offers a payment type. */
  paymentType?: boolean;
  /** Whether the form offers to withdraw the balance. */
  withdrawBalance?: boolean;
  /** Whether Fineract reads a note. Activation does not. */
  note: boolean;
}

const ACTION_FORMS: Record<GsimCommand, GsimActionForm> = {
  approve: {
    title: 'labels.menus.Approve',
    date: { label: 'labels.inputs.Approved On Date', field: 'approvedOnDate' },
    note: true
  },
  reject: {
    title: 'labels.menus.Reject',
    date: { label: 'labels.inputs.Rejected On Date', field: 'rejectedOnDate' },
    note: true
  },
  undoapproval: { title: 'labels.menus.Undo Approval', note: true },
  activate: {
    title: 'labels.menus.Activate',
    date: { label: 'labels.inputs.Activated On Date', field: 'activatedOnDate' },
    note: false
  },
  gsimDeposit: {
    title: 'labels.menus.Deposit',
    date: { label: 'labels.inputs.Transaction Date', field: 'transactionDate' },
    amounts: true,
    paymentType: true,
    note: true
  },
  close: {
    title: 'labels.menus.Close',
    date: { label: 'labels.inputs.Closed On Date', field: 'closedOnDate' },
    withdrawBalance: true,
    paymentType: true,
    note: true
  }
};

/**
 * Accepts amounts the currency can hold. Others would be rounded, so the members would not add up to the total.
 * @param {number} decimals Decimal places of the currency.
 */
function maxDecimalsValidator(decimals: number): ValidatorFn {
  return ({ value }: AbstractControl<number | null>) =>
    value === null || Number(value.toFixed(decimals)) === value ? null : { maxDecimals: { decimals } };
}

/** What a command sent, so the page can check what it changed. */
export interface GsimActionResult {
  outcome: GsimActionOutcome;
  /** Amount deposited per member savings account. Empty for the other commands. */
  deposits: Map<number, number>;
}

/**
 * Form that runs one command on a whole GSIM account.
 */
@Component({
  selector: 'mifosx-gsim-account-action',
  templateUrl: './gsim-account-action.component.html',
  styleUrl: './gsim-account-action.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatProgressBar,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GsimAccountActionComponent implements OnInit {
  private gsimAccountService = inject(GsimAccountService);
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);

  /** Account the command runs on. */
  readonly account = input.required<GsimAccount>();
  /** Command to run. */
  readonly command = input.required<GsimCommand>();
  /** Emits when the command was answered, or when its outcome is unknown. */
  readonly completed = output<GsimActionResult>();
  /** Emits when the user leaves the form without running the command. */
  readonly cancelled = output<void>();

  readonly config = computed(() => ACTION_FORMS[this.command()]);
  /** Member accounts the command acts on. */
  readonly members = computed(() => membersFor(this.command(), this.account().members));
  /** True while the command runs; the form is locked so it can't be sent twice. */
  readonly isSubmitting = signal(false);
  /** Savings restriction that made Fineract refuse the last submission, as a translation key. */
  readonly restriction = signal<string | null>(null);
  readonly paymentTypes = signal<PaymentTypeOption[]>([]);

  /** Dates allowed. */
  /** Earliest date the command can have, kept up to date with the members it reaches. */
  readonly minDate = signal(new Date(2000, 0, 1));
  maxDate = this.settingsService.businessDate;

  readonly form = new FormGroup({
    date: new FormControl<Date | null>(null),
    paymentTypeId: new FormControl<number | null>(null),
    withdrawBalance: new FormControl(false, { nonNullable: true }),
    note: new FormControl(''),
    /** One amount per member, in the order of `members`. */
    amounts: new FormArray<FormControl<number | null>>([])
  });

  ngOnInit() {
    const { date, amounts, paymentType } = this.config();
    if (date) {
      this.minDate.set(this.earliestDate(this.members()));
      this.form.controls.date.addValidators(Validators.required);
      this.form.controls.date.setValue(this.settingsService.businessDate);
    }
    if (amounts) {
      const validators = [
        Validators.min(0),
        maxDecimalsValidator(this.decimals)
      ];
      for (let index = 0; index < this.members().length; index++) {
        this.form.controls.amounts.push(new FormControl<number | null>(null, validators));
      }
      // Fineract refuses a deposit without a payment type, as the deposit form of one savings account does.
      this.form.controls.paymentTypeId.addValidators(Validators.required);
      // Only the members paying something bound the date: a member left at 0 gets no deposit.
      this.form.controls.amounts.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        const paying = this.members().filter((member) => this.deposits().has(member.savingsId));
        this.minDate.set(this.earliestDate(paying.length ? paying : this.members()));
        this.form.controls.date.updateValueAndValidity({ emitEvent: false });
      });
    }
    if (this.config().withdrawBalance) {
      // Fineract takes the withdrawal on closure without a payment type, but asking for one records how the balance was paid out.
      this.form.controls.withdrawBalance.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((withdraw) => {
          const paymentTypeId = this.form.controls.paymentTypeId;
          if (withdraw) {
            paymentTypeId.addValidators(Validators.required);
          } else {
            paymentTypeId.removeValidators(Validators.required);
            paymentTypeId.setValue(null);
          }
          paymentTypeId.updateValueAndValidity();
        });
    }
    if (paymentType) {
      this.organizationService
        .getPaymentTypes()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((paymentTypes: PaymentTypeOption[]) => this.paymentTypes.set(paymentTypes));
    }
  }

  get isDeposit(): boolean {
    return this.command() === 'gsimDeposit';
  }

  /** Decimal places of the savings currency. */
  protected get decimals(): number {
    return this.account().currency?.decimalPlaces ?? 2;
  }

  /** Sum of the amounts entered. */
  get total(): number {
    const sum = this.form.controls.amounts.controls.reduce((total, amount) => total + (amount.value ?? 0), 0);
    // Adding decimals leaves float noise, such as 0.1 + 0.2 = 0.30000000000000004.
    return Number(sum.toFixed(this.decimals));
  }

  /** Whether the form can be sent. A deposit needs an amount for at least one member. */
  get canSubmit(): boolean {
    if (this.form.invalid || this.isSubmitting() || this.members().length === 0) {
      return false;
    }
    return !this.isDeposit || this.total > 0;
  }

  /** Runs the command. */
  submit() {
    if (!this.canSubmit) {
      return;
    }
    const deposits = this.deposits();
    const data = this.buildRequest(deposits);
    this.isSubmitting.set(true);
    this.restriction.set(null);
    this.form.disable();
    this.gsimAccountService
      .executeCommand(this.account(), this.command(), data)
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) =>
          this.completed.emit({ outcome: this.pendingApproval.handle(response) ? 'queued' : 'done', deposits }),
        error: (error: HttpErrorResponse) => {
          // Only a 4xx says the command was refused. A lost connection, a server failure or a success with an
          // unreadable body doesn't tell whether it ran.
          if (error.status >= 400 && error.status < 500) {
            // The error handler leaves known savings restrictions on deposits to the form that sent them.
            this.restriction.set(financialRestrictionError(error));
            this.form.enable();
          } else {
            this.completed.emit({ outcome: 'unknown', deposits });
          }
        }
      });
  }

  /** Amount per member savings account; members left at 0 or empty are skipped. */
  private deposits(): Map<number, number> {
    const amounts = this.form.controls.amounts.getRawValue();
    const deposits = new Map<number, number>();
    this.members().forEach((member, index) => {
      if ((amounts[index] ?? 0) > 0) {
        deposits.set(member.savingsId, amounts[index]);
      }
    });
    return deposits;
  }

  /**
   * Request body of the command. Fineract reads the deposit per member, each entry with its own date format, and
   * applies every other request as it is to each member account.
   */
  private buildRequest(deposits: Map<number, number>): object {
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const { date, paymentTypeId, withdrawBalance, note } = this.form.getRawValue();
    const { date: dateField, note: takesNote, withdrawBalance: offersWithdrawal } = this.config();
    const common = {
      ...(dateField ? { [dateField.field]: this.dateUtils.formatDate(date, dateFormat), dateFormat, locale } : {}),
      ...(paymentTypeId && (!offersWithdrawal || withdrawBalance) ? { paymentTypeId } : {}),
      ...(offersWithdrawal ? { withdrawBalance } : {}),
      ...(takesNote && note?.trim() ? { note: note.trim() } : {})
    };
    if (this.isDeposit) {
      return {
        savingsArray: [...deposits].map(
          ([
            childAccountId,
            transactionAmount
          ]) => ({
            ...common,
            childAccountId,
            transactionAmount
          })
        )
      };
    }
    return common;
  }

  /**
   * Earliest date the command can have: the latest date on which one of the member accounts reached its current state.
   * @param {GsimMember[]} members Member accounts the command reaches.
   */
  private earliestDate(members: GsimMember[]): Date {
    const reached = (member: GsimMember): FineractDate | undefined => {
      switch (this.command()) {
        case 'activate':
          return member.timeline.approvedOnDate;
        case 'gsimDeposit':
        case 'close':
          return member.timeline.activatedOnDate;
        default:
          return member.timeline.submittedOnDate;
      }
    };
    const latest = members
      .map(reached)
      .filter((date) => !!date)
      .map((date) => this.dateUtils.parseDate(date))
      .sort((first, second) => second.getTime() - first.getTime())[0];
    return latest ?? new Date(2000, 0, 1);
  }
}
