/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  QueryList,
  ViewChild,
  ViewChildren,
  computed,
  inject,
  signal
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatStep, MatStepLabel, MatStepper, MatStepperIcon } from '@angular/material/stepper';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService, isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { HasRunningCommand } from '../../glim-account/stay-while-submitting.guard';
import { LoansAccountChargesStepComponent } from '../../loans-account-stepper/loans-account-charges-step/loans-account-charges-step.component';
import { LoansAccountDatatableStepComponent } from '../../loans-account-stepper/loans-account-datatable-step/loans-account-datatable-step.component';
import { LoansAccountDetailsStepComponent } from '../../loans-account-stepper/loans-account-details-step/loans-account-details-step.component';
import { LoansAccountPreviewStepComponent } from '../../loans-account-stepper/loans-account-preview-step/loans-account-preview-step.component';
import { LoansAccountScheduleStepComponent } from '../../loans-account-stepper/loans-account-schedule-step/loans-account-schedule-step.component';
import { LoansAccountTermsStepComponent } from '../../loans-account-stepper/loans-account-terms-step/loans-account-terms-step.component';
import { LoansService } from '../../loans.service';
import { LoanProductBasicDetails } from '../../models/loan-product.model';
import { BulkJlgMembersComponent } from '../bulk-jlg-members/bulk-jlg-members.component';
import { JlgBatchResponse, JlgMember, JlgMemberLoan, toNumber } from '../bulk-jlg-loans.model';

/**
 * Bulk JLG loan application: one joint liability loan for each picked member of a group, created together.
 */
@Component({
  selector: 'mifosx-create-bulk-jlg-loans',
  templateUrl: './create-bulk-jlg-loans.component.html',
  styleUrl: './create-bulk-jlg-loans.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FormsModule,
    NgTemplateOutlet,
    MatStepper,
    MatStepperIcon,
    MatStep,
    MatStepLabel,
    FaIconComponent,
    FormatNumberPipe,
    LoansAccountDetailsStepComponent,
    LoansAccountTermsStepComponent,
    LoansAccountChargesStepComponent,
    LoansAccountScheduleStepComponent,
    LoansAccountDatatableStepComponent,
    LoansAccountPreviewStepComponent,
    BulkJlgMembersComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateBulkJlgLoansComponent implements HasRunningCommand {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private alertService = inject(AlertService);
  private pendingApproval = inject(PendingApprovalService);

  @ViewChild(LoansAccountDetailsStepComponent, { static: true }) detailsStep: LoansAccountDetailsStepComponent;
  @ViewChild(LoansAccountTermsStepComponent, { static: true }) termsStep: LoansAccountTermsStepComponent;
  @ViewChild(BulkJlgMembersComponent, { static: true }) membersStep: BulkJlgMembersComponent;
  @ViewChild(LoansAccountChargesStepComponent, { static: true }) chargesStep: LoansAccountChargesStepComponent;
  @ViewChildren('dtloan') loanDatatables: QueryList<LoansAccountDatatableStepComponent>;

  /** Template of the group, with its active members. */
  loansAccountTemplate: any;
  /** Template of the chosen product. */
  loansAccountProductTemplate: any = null;
  /** Products offered: working capital loans have no group, so they can not be JLG loans. */
  loanProductsBasicDetails: LoanProductBasicDetails[] = [];
  members: JlgMember[] = [];
  /** Member whose schedule and details are shown. */
  previewMemberId: number | null = null;

  /** True while the applications are sent and not answered yet. */
  readonly isSubmitting = signal(false);
  /** True when Fineract did not say whether the loans were created. They are not sent again from here. */
  readonly outcomeUnknown = signal(false);
  /** True once Fineract accepted the applications. This page stays visible until the group page is loaded. */
  readonly accepted = signal(false);
  /** Whether sending the applications now could create the loans twice. */
  readonly submitBlocked = computed(() => this.isSubmitting() || this.accepted() || this.outcomeUnknown());

  constructor() {
    // The steps build their forms for the product type of the last loan viewed, which may be a working capital loan.
    inject(LoanProductService).initialize(LOAN_PRODUCT_TYPE.LOAN);
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { loansAccountTemplate: any; loanProductsBasicDetails: LoanProductBasicDetails[] }) => {
        this.loansAccountTemplate = data.loansAccountTemplate;
        this.loanProductsBasicDetails = (data.loanProductsBasicDetails ?? []).filter(
          (product) => product.productType === LOAN_PRODUCT_TYPE.LOAN
        );
        this.members = data.loansAccountTemplate?.group?.clientMembers ?? [];
      });
  }

  get group(): { id: number; name: string; centerId?: number } {
    return this.loansAccountTemplate.group;
  }

  get hasMeeting(): boolean {
    return !!this.loansAccountTemplate.calendarOptions?.length;
  }

  get currencyCode(): string {
    return this.loansAccountProductTemplate?.currency?.code ?? '';
  }

  get datatables(): any[] {
    return this.loansAccountProductTemplate?.datatables ?? [];
  }

  setTemplate(template: any): void {
    const previousProductId = this.loansAccountProductTemplate?.product?.id;
    if (previousProductId !== undefined && previousProductId !== template?.product?.id) {
      // The Charges step fills in the charges of a product only while its table is empty.
      this.chargesStep.chargesDataSource = [];
      this.chargesStep.overDueChargesDataSource = [];
    }
    this.loansAccountProductTemplate = template;
  }

  /** Whether the Details and Terms steps are complete for the chosen product. */
  get sharedTermsValid(): boolean {
    return (
      !!this.loansAccountProductTemplate &&
      // After another product is picked, the terms are those of the previous one until its template arrives.
      this.loansAccountProductTemplate.product?.id === this.detailsStep.productSelected?.id &&
      this.detailsStep.loansAccountDetailsForm.valid &&
      this.termsStep.loansAccountTermsForm.valid
    );
  }

  get applicationValid(): boolean {
    return this.sharedTermsValid && this.membersStep.isValid;
  }

  get loans(): JlgMemberLoan[] {
    return this.membersStep.loans;
  }

  get totalPrincipal(): number {
    const decimals = this.loansAccountProductTemplate?.currency?.decimalPlaces ?? 2;
    return Number(this.loans.reduce((total, loan) => total + (loan.principal ?? 0), 0).toFixed(decimals));
  }

  /** Whether every picked member has a linked savings account, which charges paid by account transfer need. */
  get everyLoanLinked(): boolean {
    return this.loans.length > 0 && this.loans.every((loan) => loan.linkAccountId !== null);
  }

  /** Terms as the user sees them, including the ones the form disables. */
  get terms(): any {
    return this.termsStep.loansAccountTermsForm.getRawValue();
  }

  /** The interest rate, or null when a loan can not have its own: it floats, or it adds up the chosen rates. */
  get sharedInterestRate(): number | null {
    return this.termsStep.isFloatingRate || this.termsStep.selectedRates.length > 0
      ? null
      : toNumber(this.terms.interestRatePerPeriod);
  }

  get hasTranches(): boolean {
    return (
      !!this.loansAccountProductTemplate?.multiDisburseLoan &&
      this.termsStep.disbursementData.disbursementData?.length > 0
    );
  }

  get previewLoan(): JlgMemberLoan | undefined {
    return this.loans.find((loan) => loan.member.id === this.previewMemberId) ?? this.loans[0];
  }

  purposeName(loan: JlgMemberLoan): string {
    const purposeId = loan.loanPurposeId ?? this.detailsStep.loansAccountDetails?.loanPurposeId;
    return this.loansAccountProductTemplate?.loanPurposeOptions?.find((purpose: any) => purpose.id === purposeId)?.name;
  }

  /** Template of one member's loan: a client in a group is what makes it a JLG loan. */
  memberTemplate(loan: JlgMemberLoan): any {
    return { ...this.loansAccountTemplate, clientId: loan.member.id, clientName: loan.member.displayName };
  }

  memberProductTemplate(loan: JlgMemberLoan): any {
    return { ...this.loansAccountProductTemplate, clientName: loan.member.displayName };
  }

  /** Everything the steps hold for one member: the shared details, with the terms of this loan. */
  memberLoan(loan: JlgMemberLoan): any {
    const shared = {
      ...this.detailsStep.loansAccountDetails,
      ...this.termsStep.loansAccountTerms,
      ...this.chargesStep.loansAccountCharges,
      ...this.termsStep.disbursementData
    };
    const memberLoan = {
      ...shared,
      principalAmount: loan.principal,
      numberOfRepayments: loan.numberOfRepayments,
      loanTermFrequency: loan.numberOfRepayments * shared.repaymentEvery,
      loanPurposeId: loan.loanPurposeId ?? shared.loanPurposeId,
      externalId: loan.externalId ?? '',
      linkAccountId: loan.linkAccountId ?? '',
      // The standing instruction pays from the linked account.
      createStandingInstructionAtDisbursement: !!(shared.createStandingInstructionAtDisbursement && loan.linkAccountId)
    };
    if (loan.interestRatePerPeriod !== null) {
      memberLoan.interestRatePerPeriod = loan.interestRatePerPeriod;
    }
    return memberLoan;
  }

  /** Changes with the member and the terms of their loan. The external id does not affect the schedule. */
  scheduleKey(loan: JlgMemberLoan): string {
    return JSON.stringify({ ...this.memberLoan(loan), externalId: '', memberId: loan.member.id });
  }

  /** One `POST loans` per picked member, with the same request as a single JLG loan application. */
  buildRequests(): object[] {
    const datatables = this.loanDatatables?.map((datatable) => datatable.payload) ?? [];
    return this.loans.map((loan, index) => {
      const payload = this.loansService.buildLoanRequestPayload(
        this.memberLoan(loan),
        this.memberTemplate(loan),
        this.loansAccountProductTemplate.calendarOptions,
        this.settingsService.language.code,
        this.settingsService.dateFormat
      );
      if (datatables.length > 0) {
        payload.datatables = datatables;
      }
      return {
        requestId: index + 1,
        method: 'POST',
        relativeUrl: 'loans',
        headers: [{ name: 'Content-Type', value: 'application/json' }],
        body: JSON.stringify(payload)
      };
    });
  }

  isCommandRunning(): boolean {
    return this.isSubmitting();
  }

  submit(): void {
    if (!this.applicationValid || this.submitBlocked()) {
      return;
    }
    const loans = this.loans;
    // Built first: if this fails, nothing was sent and the page must not stay locked.
    const requests = this.buildRequests();
    this.isSubmitting.set(true);
    this.loansService
      .createJlgLoans(requests)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (responses) => {
          this.isSubmitting.set(false);
          this.handleResponses(responses ?? [], loans);
        },
        error: (error: HttpErrorResponse) => {
          this.isSubmitting.set(false);
          // Only a 4xx says that nothing was created. After a lost connection or a server failure the loans may exist.
          if (!(error.status >= 400 && error.status < 500)) {
            this.outcomeUnknown.set(true);
          }
        }
      });
  }

  private handleResponses(responses: JlgBatchResponse[], loans: JlgMemberLoan[]): void {
    const refused = responses.find((response) => Number(response.statusCode) !== 200);
    if (refused) {
      // The batch runs in one transaction, so no member got a loan. It answers 200 with the refusal inside.
      this.showRefusal(refused, loans[Number(refused.requestId) - 1]);
      return;
    }
    const pending = responses.map((response) => this.parseBody(response)).find((body) => isPendingApproval(body));
    if (pending) {
      this.accepted.set(true);
      this.pendingApproval.handle(pending, this.groupPage);
      return;
    }
    if (responses.length !== loans.length) {
      this.outcomeUnknown.set(true);
      return;
    }
    this.accepted.set(true);
    this.router.navigate(this.groupPage);
  }

  /** Page of the group, where the application starts and ends. */
  get groupPage(): (string | number)[] {
    return [
      '/groups',
      this.group.id,
      'general'
    ];
  }

  private showRefusal(response: JlgBatchResponse, loan?: JlgMemberLoan): void {
    const body = this.parseBody(response);
    const reasons: string[] = (body?.errors ?? []).map((error: any) => error?.defaultUserMessage).filter(Boolean);
    const message = [...new Set(reasons)].join('\n') || body?.defaultUserMessage || String(response.statusCode);
    this.alertService.alert({
      type: 'error',
      message: loan ? `${loan.member.displayName}: ${message}` : message
    });
  }

  private parseBody(response: JlgBatchResponse): any {
    try {
      return JSON.parse(response.body);
    } catch {
      return null;
    }
  }
}
