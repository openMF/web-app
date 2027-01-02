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
  ElementRef,
  OnInit,
  inject,
  ChangeDetectorRef,
  DestroyRef,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, switchMap, tap } from 'rxjs/operators';
import { FormGroup, FormBuilder, Validators, FormControl } from '@angular/forms';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { Currency, PaymentType } from 'app/shared/models/general.model';
import { PenaltyManagementService } from 'app/loans/services/penalty-management.service';
import { AlertService } from 'app/core/alert/alert.service';
import { TranslateService } from '@ngx-translate/core';
import { InputAmountComponent } from '../../../../shared/input-amount/input-amount.component';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import { WorkingCapitalTransactionTemplateCommand } from 'app/loans/models/working-capital/working-capital-loan-account.model';
import { RepaymentPickerComponent } from './repayment-picker/repayment-picker.component';
import { PickedAmount, RepaymentPlanStore } from './repayment-plan.store';
import { RepaymentSplitComponent } from './repayment-split/repayment-split.component';

/**
 * Loan Make Repayment Component
 */
@Component({
  selector: 'mifosx-make-repayment',
  templateUrl: './make-repayment.component.html',
  styleUrls: ['./make-repayment.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    MatProgressBar,
    MatSlideToggle,
    FormatNumberPipe,
    RepaymentPickerComponent,
    RepaymentSplitComponent
  ],
  providers: [RepaymentPlanStore],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MakeRepaymentComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private dateUtils = inject(Dates);
  private penaltyManagementService = inject(PenaltyManagementService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private alertService = inject(AlertService);
  private translate = inject(TranslateService);
  /** What the loan owes and what the entered amount pays. Only filled when showsPlan is true. */
  protected plan = inject(RepaymentPlanStore);
  private amountField = viewChild(InputAmountComponent, { read: ElementRef });

  /** Payment Type Options */
  paymentTypes: PaymentType[] = [];
  /** Show payment details */
  showPaymentDetails = false;
  /** Waive Penalties toggle */
  waivePenalties = false;
  /** Prevents duplicate submissions */
  isSubmitting = false;
  /** Whether a Working Capital re-quote is in flight after a date change; blocks submitting a stale amount. */
  isQuoteLoading = false;
  /**
   * Whether the last Working Capital re-quote failed, leaving the amount on screen belonging to a different date.
   * Blocks submitting until a re-quote succeeds; picking the date again retries.
   */
  isQuoteStale = false;
  /** Penalties list */
  penalties: any[] = [];
  /** Selected penalty IDs */
  selectedPenalties: number[] = [];
  /** Penalties whose waive Fineract already accepted, so pressing Submit again does not send them twice */
  private waivedPenalties: number[] = [];
  /** How many of waivedPenalties the last reloaded template already knows about */
  private reloadedWaiveCount = 0;
  /** Select all penalties checkbox */
  selectAllPenalties = false;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  /** Repayment Loan Form */
  repaymentLoanForm: FormGroup | null = null;
  currency: Currency | null = null;
  command = '';
  classificationOptions: any[] = [];
  private originalAmount = 0;
  /** The last amount picked from what the loan owes. It only counts while that amount is still in the form. */
  private picked: PickedAmount | null = null;

  /**
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {LoansService} loanService Loan Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    super();
  }

  /**
   * Creates the repayment loan form
   * and initialize with the required values
   */
  ngOnInit() {
    this.command = this.resolveCommandFromActionName(this.dataObject.actionName);
    this.maxDate = this.settingsService.businessDate;
    this.createRepaymentLoanForm();
    this.setRepaymentLoanDetails();
    if (this.dataObject?.currency) {
      this.currency = this.dataObject.currency;
    }
    if (this.loanProductService.isLoanProduct && this.isRepayment()) {
      this.loadPenalties();
    }
    if (this.showsPlan) {
      this.plan.load(this.loanId);
      this.updatePlan();
      this.repaymentLoanForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.updatePlan());
    }
    this.watchWorkingCapitalQuoteDate();
  }

  /** Whether the page shows what the repayment covers. The other actions follow rules of their own. */
  get showsPlan(): boolean {
    return this.loanProductService.isLoanProduct && this.isRepayment();
  }

  /** Fills in an amount picked from what the loan owes, and remembers what it was picked to pay. */
  pickAmount(picked: PickedAmount): void {
    this.picked = picked;
    this.fillAmount(picked.amount);
  }

  private fillAmount(amount: number): void {
    const control = this.repaymentLoanForm.controls['transactionAmount'];
    control.setValue(amount);
    control.markAsDirty();
    this.formatAmount();
  }

  /** The amount field only formats its value when it is left, not when the page fills it in. */
  private formatAmount(): void {
    this.amountField()?.nativeElement.querySelector('input')?.dispatchEvent(new Event('blur'));
  }

  /** Hands the entered amount, date and waived penalties to the plan. */
  private updatePlan(): void {
    if (!this.showsPlan) {
      return;
    }
    const { transactionAmount, transactionDate } = this.repaymentLoanForm.value;
    this.plan.amount.set(Number(transactionAmount) || 0);
    this.plan.date.set(
      transactionDate instanceof Date
        ? new Date(transactionDate.getFullYear(), transactionDate.getMonth(), transactionDate.getDate())
        : null
    );
    this.plan.waived.set(
      this.waivePenalties
        ? this.penalties
            .filter((penalty: any) => this.selectedPenalties.includes(penalty.id))
            .map((penalty: any) => ({
              dueDate: penalty.dueDate,
              amount: penalty.amountOutstanding || penalty.amount || 0
            }))
        : []
    );
  }

  /**
   * The Working Capital transaction template behind each action this component serves. A payout refund is posted as a
   * repayment and has no template of its own, so it quotes the repayment one - exactly as the route resolver already
   * resolves it. An action absent from this map has no Working Capital template and is never re-quoted.
   */
  private static readonly WORKING_CAPITAL_QUOTE_COMMANDS: Readonly<
    Record<string, WorkingCapitalTransactionTemplateCommand>
  > = {
    repayment: 'repayment',
    payoutRefund: 'repayment',
    goodwillCredit: 'goodwillCredit'
  };

  /**
   * Re-quotes the prefilled amount when a Working Capital user changes the transaction date, because that amount is
   * the loan's outstanding principal as of the date chosen.
   *
   * Gated on the product type so term and progressive loans keep their current behaviour of issuing no request at all.
   * Only the amount is patched - the response deliberately does not replace dataObject, which the penalty-waiver
   * recalculation reads from.
   *
   * A failed re-quote leaves the previous date's amount on screen, so it is marked stale and submit is blocked rather
   * than letting that amount be posted against the new date. The distinct check lets the same date through again once
   * that has happened, so picking it a second time retries instead of being swallowed as a duplicate.
   */
  private watchWorkingCapitalQuoteDate(): void {
    const quoteCommand = MakeRepaymentComponent.WORKING_CAPITAL_QUOTE_COMMANDS[this.command];
    if (!this.isWorkingCapital || !quoteCommand) {
      return;
    }
    this.repaymentLoanForm.controls['transactionDate'].valueChanges
      .pipe(
        filter((date): date is Date => !!date),
        map((date: Date) => this.dateUtils.formatDate(date, this.settingsService.dateFormat)),
        distinctUntilChanged((previous: string, current: string) => previous === current && !this.isQuoteStale),
        tap(() => {
          this.isQuoteLoading = true;
          this.cdr.markForCheck();
        }),
        switchMap((quoteDate: string) =>
          this.loanService
            .getWorkingCapitalLoanTransactionTemplate(this.loanId, quoteCommand, quoteDate)
            .pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((template: any) => {
        this.isQuoteLoading = false;
        this.isQuoteStale = !template;
        if (template) {
          this.originalAmount = Number(template.expectedAmount) || 0;
          this.repaymentLoanForm.patchValue({ transactionAmount: this.originalAmount });
        }
        this.cdr.markForCheck();
      });
  }

  get requiredPermission(): string {
    if (this.loanProductService.isWorkingCapital && this.command === 'payoutRefund') {
      return 'PAYOUTREFUND_WORKINGCAPITALLOAN';
    }
    if (this.loanProductService.isWorkingCapital && this.command === 'repayment') {
      return 'REPAYMENT_WORKINGCAPITALLOAN';
    }
    if (this.loanProductService.isWorkingCapital && this.command === 'goodwillCredit') {
      return 'GOODWILLCREDIT_WORKINGCAPITALLOAN';
    }
    const map: Record<string, string> = {
      repayment: 'REPAYMENT_LOAN',
      goodwillCredit: 'GOODWILLCREDIT_LOAN',
      interestPaymentWaiver: 'INTERESTPAYMENTWAIVER_LOAN',
      payoutRefund: 'PAYOUTREFUND_LOAN',
      merchantIssuedRefund: 'MERCHANTISSUEDREFUND_LOAN',
      buyDownFee: 'BUYDOWNFEE_LOAN',
      capitalizedIncome: 'CAPITALIZEDINCOME_LOAN'
    };
    return map[this.command] ?? 'REPAYMENT_LOAN';
  }

  private resolveCommandFromActionName(actionName: string | undefined): string {
    const map: Record<string, string> = {
      'Make Repayment': 'repayment',
      'Capitalized Income': 'capitalizedIncome',
      'Goodwill Credit': 'goodwillCredit',
      'Buy Down Fee': 'buyDownFee',
      'Interest Payment Waiver': 'interestPaymentWaiver',
      'Payout Refund': 'payoutRefund',
      'Merchant Issued Refund': 'merchantIssuedRefund'
    };
    return actionName ? (map[actionName] ?? '') : '';
  }

  /**
   * Creates the create close form.
   */
  createRepaymentLoanForm() {
    this.repaymentLoanForm = this.formBuilder.group({
      transactionDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      externalId: null,
      paymentTypeId: null,
      note: '',
      skipInterestRefund: [false],
      skipFeeRefund: [false]
    });

    this.repaymentLoanForm.addControl('transactionAmount', new FormControl(0, []));
    this.updateTransactionAmountValidators(false);
    if (this.isCapitalizedIncome() || this.isBuyDownFee() || this.isWorkingCapital) {
      this.repaymentLoanForm.addControl('classificationId', new FormControl(null));
    }
  }

  setRepaymentLoanDetails() {
    this.paymentTypes = this.dataObject.paymentTypeOptions;
    this.classificationOptions = this.dataObject.classificationOptions;
    this.originalAmount = Number(this.dataObject.amount ?? this.dataObject.expectedAmount) || 0;
    if (this.repaymentLoanForm) {
      this.repaymentLoanForm.patchValue({
        transactionAmount: this.originalAmount
      });
    }
  }

  /**
   * Add payment detail fields to the UI.
   */
  addPaymentDetails() {
    this.showPaymentDetails = !this.showPaymentDetails;
    if (this.repaymentLoanForm) {
      if (this.showPaymentDetails) {
        this.repaymentLoanForm.addControl('accountNumber', new FormControl(''));
        this.repaymentLoanForm.addControl('checkNumber', new FormControl(''));
        this.repaymentLoanForm.addControl('routingCode', new FormControl(''));
        this.repaymentLoanForm.addControl('receiptNumber', new FormControl(''));
        this.repaymentLoanForm.addControl('bankNumber', new FormControl(''));
      } else {
        this.repaymentLoanForm.removeControl('accountNumber');
        this.repaymentLoanForm.removeControl('checkNumber');
        this.repaymentLoanForm.removeControl('routingCode');
        this.repaymentLoanForm.removeControl('receiptNumber');
        this.repaymentLoanForm.removeControl('bankNumber');
      }
    }
  }

  showDetails(): boolean {
    return this.loanProductService.isWorkingCapital ? false : !this.isCapitalizedIncome() && !this.isBuyDownFee();
  }

  isCapitalizedIncome(): boolean {
    return [
      'capitalizedIncome',
      'capitalizedIncomeAdjustment'
    ].includes(this.command);
  }

  isBuyDownFee(): boolean {
    return [
      'buyDownFee'
    ].includes(this.command);
  }

  isRepayment(): boolean {
    return [
      'repayment'
    ].includes(this.command);
  }

  showInterestRefundCheckbox(): boolean {
    return this.isMerchantIssuedOrPayoutRefund();
  }

  showFeeRefundCheckbox(): boolean {
    // Fee refund is a Progressive Loan (advanced allocation) feature only; WC must stay unchanged.
    return this.loanProductService.isLoanProduct && this.isMerchantIssuedOrPayoutRefund();
  }

  private isMerchantIssuedOrPayoutRefund(): boolean {
    const code = this.dataObject?.type?.code?.toLowerCase() || '';
    return code.includes('merchantissuedrefund') || code.includes('payoutrefund');
  }

  /**
   * Load penalties for the loan
   * Penalties are charges calculated for installments in the payment schedule.
   * Each penalty charge has a dueDate that corresponds to an installment due date.
   */
  loadPenalties() {
    this.penaltyManagementService
      .loadPenalties(this.loanId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (penalties: any[]) => {
          this.penalties = penalties;
          this.cdr.markForCheck();
        },
        error: () => {
          this.penalties = [];
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Toggle waive penalties
   * Following the addPaymentDetails() pattern
   */
  toggleWaivePenalties() {
    this.waivePenalties = !this.waivePenalties;
    if (!this.waivePenalties) {
      // Reset selections when toggling off
      this.selectedPenalties = [];
      this.selectAllPenalties = false;
      this.updateTransactionAmountValidators(false);
      this.recalculateForWaive();
    } else {
      this.recalculateForWaive();
    }
  }

  /**
   * Toggle select all penalties
   * Following the toggleSelects() pattern from loans-active-client-members
   */
  toggleSelectAllPenalties() {
    const result = this.penaltyManagementService.toggleSelectAllPenalties(this.selectAllPenalties, this.penalties);
    this.selectAllPenalties = result.selectAllPenalties;
    this.selectedPenalties = result.selectedPenalties;
    this.recalculateForWaive();
  }

  /**
   * Toggle individual penalty selection
   * Following the toggleSelect() pattern from loans-active-client-members
   */
  togglePenaltySelection(penaltyId: number) {
    const result = this.penaltyManagementService.togglePenaltySelection(
      penaltyId,
      this.selectedPenalties,
      this.penalties
    );
    this.selectedPenalties = result.selectedPenalties;
    this.selectAllPenalties = result.selectAllPenalties;
    this.recalculateForWaive();
  }

  /**
   * Check if penalty is selected
   */
  isPenaltySelected(penaltyId: number): boolean {
    return this.penaltyManagementService.isPenaltySelected(penaltyId, this.selectedPenalties);
  }

  /**
   * Get penalty display key or plain text for translation/output
   * Normalizes common backend values (like MORA / labels.inputs.*) to translation keys
   */
  getPenaltyDisplayKey(penalty: any): string {
    return this.penaltyManagementService.getPenaltyDisplayKey(penalty);
  }

  /**
   * Works out the amount again after the penalties to waive changed. An amount picked from what the loan owes stays
   * picked, so someone paying everything due does not end up paying only the next installment.
   */
  private recalculateForWaive(): void {
    const picked = this.picked?.amount === this.plan.amount() ? this.picked : null;
    this.recalculateTransactionAmount();
    const amount = picked ? this.plan.amountUpTo(picked.upTo) : 0;
    if (amount > 0) {
      this.fillAmount(amount);
    }
    this.picked = picked && { ...picked, amount: this.plan.amount() };
  }

  /**
   * Recalculate transaction amount when penalties are waived
   */
  recalculateTransactionAmount() {
    const baseAmount = this.originalAmount;

    if (!this.waivePenalties || this.selectedPenalties.length === 0) {
      this.updateTransactionAmountValidators(false);
      this.repaymentLoanForm?.patchValue(
        {
          transactionAmount: baseAmount
        },
        { emitEvent: false }
      );
      this.formatAmount();
      this.updatePlan();
      return;
    }

    // Calculate total waived amount
    let totalWaived = 0;
    this.selectedPenalties.forEach((penaltyId: number) => {
      const penalty = this.penalties.find((p: any) => p.id === penaltyId);
      if (penalty) {
        totalWaived += penalty.amountOutstanding || penalty.amount || 0;
      }
    });
    // Fineract's amount is the first installment with something due, and penaltyChargesPortion is the penalty in it.
    // A penalty of a later installment is not in the amount, so the page never takes off more than penaltyChargesPortion.
    const penaltyInAmount = Number(this.dataObject?.penaltyChargesPortion ?? NaN);
    if (!Number.isNaN(penaltyInAmount)) {
      totalWaived = Math.min(totalWaived, penaltyInAmount);
    }

    // Calculate new transaction amount
    const decimalPlaces = this.currency?.decimalPlaces ?? 2;
    const multiplier = Math.pow(10, decimalPlaces);
    const newAmount = Math.max(0, Math.round((baseAmount - totalWaived) * multiplier) / multiplier);

    // Allow zero when fully waived
    this.updateTransactionAmountValidators(this.waivePenalties && newAmount === 0);

    this.repaymentLoanForm?.patchValue(
      {
        transactionAmount: newAmount
      },
      { emitEvent: false }
    );
    this.formatAmount();
    this.updatePlan();
  }

  /**
   * Update transaction amount validators to allow or disallow zero
   */
  private updateTransactionAmountValidators(allowZero: boolean) {
    const validators = [
      Validators.required,
      ...(allowZero ? [] : [Validators.min(0.001)])
    ];
    if (this.isCapitalizedIncome()) {
      validators.push(Validators.max(this.dataObject.amount));
    }
    this.repaymentLoanForm?.controls.transactionAmount.setValidators(validators);
    this.repaymentLoanForm?.controls.transactionAmount.updateValueAndValidity({ emitEvent: false });
  }

  /** Submits the repayment form */
  submit() {
    if (this.repaymentLoanForm?.invalid || this.isSubmitting || this.isQuoteLoading || this.isQuoteStale) {
      return;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();
    if (this.waivedPenalties.length !== this.reloadedWaiveCount) {
      // The reload after the last waive failed, so the amount can be old. Load it again and send nothing yet.
      this.reloadAfterWaive();
      return;
    }

    const repaymentLoanFormData: any = this.repaymentLoanForm?.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate: Date = this.repaymentLoanForm?.value.transactionDate;
    if (repaymentLoanFormData.transactionDate instanceof Date) {
      repaymentLoanFormData.transactionDate = this.dateUtils.formatDate(prevTransactionDate, dateFormat);
    }
    const payload: any = {
      ...repaymentLoanFormData,
      dateFormat,
      locale
    };
    payload['transactionAmount'] = payload['transactionAmount'] * 1;
    if (repaymentLoanFormData.skipInterestRefund) {
      payload.interestRefundCalculation = false;
    }
    delete payload.skipInterestRefund;
    if (repaymentLoanFormData.skipFeeRefund) {
      payload.feeRefundCalculation = false;
    }
    delete payload.skipFeeRefund;

    if (this.loanProductService.isWorkingCapital) {
      if (payload['classificationId'] == null) {
        delete payload['classificationId'];
      }
      // Working capital expects payment data nested in a paymentDetails object
      const paymentDetails: any = 'paymentDetails' in payload ? payload['paymentDetails'] : {};
      if (payload['paymentTypeId'] != null) {
        paymentDetails['paymentTypeId'] = payload['paymentTypeId'];
      }
      delete payload['paymentTypeId'];
      [
        'accountNumber',
        'checkNumber',
        'routingCode',
        'receiptNumber',
        'bankNumber'
      ].forEach((field: string) => {
        if (payload[field]) {
          paymentDetails[field] = payload[field];
        }
        delete payload[field];
      });
      if (Object.keys(paymentDetails).length > 0) {
        payload['paymentDetails'] = paymentDetails;
      }
    }

    if (this.loanProductService.isLoanProduct && this.isRepayment()) {
      // Waive penalties first if selected, then submit repayment
      const penaltiesToWaive = this.waivePenalties
        ? this.selectedPenalties.filter((penaltyId: number) => !this.waivedPenalties.includes(penaltyId))
        : [];
      if (penaltiesToWaive.length > 0) {
        this.penaltyManagementService
          .waivePenalties(this.loanProductService.loanAccountPath, this.loanId, penaltiesToWaive, (penaltyId: number) =>
            this.waivedPenalties.push(penaltyId)
          )
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.submitCommandAction(payload);
            },
            error: () => {
              this.alertService.alert({
                type: 'Warning',
                message: this.translate.instant('Failed to waive penalties. Please try again.')
              });
              this.reloadAfterWaive();
              this.cdr.markForCheck();
            }
          });
      } else {
        this.submitCommandAction(payload);
      }
    } else {
      this.submitCommandAction(payload);
    }
  }

  /**
   * Fineract waived a penalty, but the repayment or another waive did not go through. The amount Fineract expects has
   * changed, and only Fineract knows by how much: a penalty of a later installment was never in the amount. So the
   * template is loaded again, the waived penalties leave the list and the amount is worked out again. Submit stays off
   * until then, so an old amount cannot be sent. With no new waive the template is still current and nothing reloads.
   */
  private reloadAfterWaive() {
    if (this.waivedPenalties.length === this.reloadedWaiveCount) {
      this.isSubmitting = false;
      return;
    }
    this.loanService
      .getLoanActionTemplate(this.loanId, 'repayment')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (template: any) => {
          this.reloadedWaiveCount = this.waivedPenalties.length;
          this.dataObject = { ...this.dataObject, ...template };
          this.originalAmount = Number(template?.amount) || 0;
          this.penalties = this.penalties.filter((penalty: any) => !this.waivedPenalties.includes(penalty.id));
          this.selectedPenalties = this.selectedPenalties.filter(
            (penaltyId: number) => !this.waivedPenalties.includes(penaltyId)
          );
          this.selectAllPenalties =
            this.penalties.length > 0 &&
            this.penalties.every((penalty: any) => this.selectedPenalties.includes(penalty.id));
          this.recalculateTransactionAmount();
          if (this.showsPlan) {
            this.plan.reload();
          }
          this.isSubmitting = false;
          this.cdr.markForCheck();
        },
        error: () => {
          // The values from page load stay. The next Submit tries the reload again before it sends anything.
          this.isSubmitting = false;
          this.cdr.markForCheck();
        }
      });
  }

  private submitCommandAction(payload: any) {
    if (this.loanProductService.isLoanProduct) {
      this.loanService
        .submitLoanActionButton(this.loanId, payload, this.command)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response) => {
            this.gotoLoanView('transactions', response);
          },
          error: () => {
            this.reloadAfterWaive();
            this.cdr.markForCheck();
          }
        });
    } else {
      this.loanService
        .applyWorkingCapitalLoanActionCommand(this.loanId, payload, this.command)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response) => {
            this.gotoLoanView('transactions', response);
          },
          error: () => {
            this.isSubmitting = false;
            this.cdr.markForCheck();
          }
        });
    }
  }
}
