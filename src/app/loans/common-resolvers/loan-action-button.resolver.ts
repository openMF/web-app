/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';

/** rxjs Imports */
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { LoansService } from '../loans.service';
import { OrganizationService } from 'app/organization/organization.service';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { ProductsService } from 'app/products/products.service';
import {
  MODIFY_APPROVED_AMOUNT_ACTION,
  MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION,
  LoanApprovedAmountHistory
} from '../models/loan-approved-amount.model';
import { ClientsService } from 'app/clients/clients.service';
import { AdvanceRefundData, REFUND_ADVANCE_PAYMENT_ACTION } from '../models/loan-advance-refund.model';
import {
  BUY_BACK_LOAN_ACTION,
  SELL_LOAN_ACTION,
  SELL_TO_INTERMEDIARY_ACTION
} from '../models/external-asset-owner.model';
import { ExternalAssetOwnerService } from '../services/external-asset-owner.service';
import { ModifyLoanAmountData } from '../loans-view/loan-account-actions/modify-loan-amount/modify-loan-amount.component';

/**
 * Loans notes data resolver.
 */
@Injectable()
export class LoanActionButtonResolver {
  private loansService = inject(LoansService);
  private organizationService = inject(OrganizationService);
  private loanProductService = inject(LoanProductService);
  private productService = inject(ProductsService);
  private clientsService = inject(ClientsService);
  private externalAssetOwnerService = inject(ExternalAssetOwnerService);

  /**
   * Returns the Loans Notes Data.
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const loanId = route.paramMap.get('loanId') || route.parent.paramMap.get('loanId');
    const loanActionButton = route.paramMap.get('action');
    if (loanActionButton === 'Assign Loan Officer' || loanActionButton === 'Change Loan Officer') {
      return this.loansService.getLoanTemplate(loanId);
    } else if (loanActionButton === 'Make Repayment') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'repayment')
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'repayment');
    } else if (loanActionButton === 'Goodwill Credit') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'goodwillCredit')
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'goodwillCredit');
    } else if (loanActionButton === 'Interest Payment Waiver') {
      return this.loansService.getLoanActionTemplate(loanId, 'interestPaymentWaiver');
    } else if (loanActionButton === 'Payout Refund') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'payoutRefund')
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'repayment');
    } else if (loanActionButton === 'Merchant Issued Refund') {
      return this.loansService.getLoanActionTemplate(loanId, 'merchantIssuedRefund');
    } else if (loanActionButton === 'Credit Balance Refund') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'creditBalanceRefund')
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'creditBalanceRefund');
    } else if (loanActionButton === 'Waive Interest') {
      return this.loansService.getLoanActionTemplate(loanId, 'waiveinterest');
    } else if (loanActionButton === 'Write Off') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'writeoff')
        : this.loansService.getWorkingCapitalWriteOffTemplate();
    } else if (loanActionButton === 'Close') {
      return this.loansService.getLoanActionTemplate(loanId, 'close');
    } else if (loanActionButton === 'Close (as Rescheduled)') {
      return this.loansService.getLoanActionTemplate(loanId, 'close-rescheduled');
    } else if (loanActionButton === 'Reschedule') {
      return this.loansService.rescheduleLoanTemplate();
    } else if (loanActionButton === 'Prepay Loan') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanPrepayLoanActionTemplate(loanId, null)
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'prepayLoan');
    } else if (loanActionButton === 'Add Collateral') {
      return this.loansService.getLoanCollateralTemplate(loanId);
    } else if (loanActionButton === 'Disburse to Savings') {
      return this.loansService.getLoanActionTemplate(loanId, 'disburseToSavings');
    } else if (loanActionButton === 'Recovery Payment') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'recoverypayment')
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'recoveryPayment');
    } else if (loanActionButton === 'View Guarantors') {
      return this.loansService.getGuarantors(loanId).pipe(catchError(() => of([])));
    } else if (loanActionButton === 'Create Guarantor') {
      return this.loansService.getGuarantorTemplate(loanId);
    } else if (loanActionButton === 'Disburse') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, loanActionButton.toLowerCase())
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'disburse');
    } else if (loanActionButton === 'Loan Screen Reports') {
      return this.loansService.getLoanScreenReportsData();
    } else if (loanActionButton === 'Approve') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanApprovalTemplate(loanId)
        : this.loansService.getWorkingCapitalLoanActionTemplate(loanId, loanActionButton.toLowerCase());
    } else if (loanActionButton === 'Add Loan Charge') {
      return this.loansService.getLoanChargeTemplateResource(this.loanProductService.loanAccountPath, loanId);
    } else if (loanActionButton === 'Foreclosure') {
      return this.loansService.getLoanForeclosureActionTemplate(loanId);
    } else if (loanActionButton === 'Charge-Off') {
      return this.loanProductService.isLoanProduct
        ? this.loansService.getLoanActionTemplate(loanId, 'charge-off')
        : this.loansService.getWorkingCapitalLoanTransactionTemplate(loanId, 'chargeOff');
    } else if (loanActionButton === 'Capitalized Income') {
      return this.loansService.getLoanActionTemplate(loanId, 'capitalizedIncome');
    } else if (loanActionButton === 'Contract Termination') {
      return this.loansService.getLoanActionTemplate(loanId, 'contractTermination');
    } else if (loanActionButton === 'Buy Down Fee') {
      return this.loansService.getLoanActionTemplate(loanId, 'buyDownFee');
    } else if (loanActionButton === 'Re-Age') {
      return this.loansService.getLoanActionTemplate(loanId, 'reAge');
    } else if (loanActionButton === 'Re-Amortize') {
      return this.loansService.getLoanActionTemplate(loanId, 'reAmortization');
    } else if (loanActionButton === 'Add Interest Pause') {
      // Loaded here, not from the navigation state, so the page also works after a reload.
      return this.loansService.getLoanAccountDetails(loanId);
    } else if (
      loanActionButton === SELL_LOAN_ACTION ||
      loanActionButton === SELL_TO_INTERMEDIARY_ACTION ||
      loanActionButton === BUY_BACK_LOAN_ACTION
    ) {
      return this.externalAssetOwnerService.retrieveTransferState(loanId);
    } else if (loanActionButton === 'Attach Loan Originator') {
      return this.organizationService.getLoanOriginators();
    } else if (loanActionButton === 'Discount Fee') {
      return this.loansService.getWorkingCapitalTransactions(loanId);
    } else if (loanActionButton === 'Update Near Breach') {
      return this.productService.getWorkingCapitalBreachTemplate();
    } else if (loanActionButton === 'Update Breach') {
      return this.productService.getWorkingCapitalBreachTemplate();
    } else if (
      loanActionButton === MODIFY_APPROVED_AMOUNT_ACTION ||
      loanActionButton === MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION
    ) {
      return this.getModifyLoanAmountData(loanId);
    } else if (loanActionButton === REFUND_ADVANCE_PAYMENT_ACTION) {
      // The refund exists only on /loans. The URL is checked because a direct link reaches this
      // resolver before the product type is set, and a loan of the other type can share the id.
      const productType = LoanProductService.fromQueryParam(route.queryParamMap.get('productType'));
      return productType === LOAN_PRODUCT_TYPE.WORKING_CAPITAL
        ? of<AdvanceRefundData>({ loan: null, savingsAccounts: [] })
        : this.getAdvanceRefundData(loanId);
    } else {
      return undefined;
    }
  }

  /**
   * Loads the loan with its transactions and the savings accounts of its client. A group loan has
   * no client, and an account list that cannot be read is `null`, so the page can still refund cash.
   * @param loanId Loan Id.
   */
  private getAdvanceRefundData(loanId: string): Observable<AdvanceRefundData> {
    return this.loansService.getLoanAccountAssociationDetails(loanId).pipe(
      switchMap((loan: any) =>
        (loan?.clientId != null
          ? this.clientsService.getClientAccountData(String(loan.clientId)).pipe(
              map((accounts: any) => accounts?.savingsAccounts ?? []),
              catchError(() => of(null))
            )
          : of([])
        ).pipe(map((savingsAccounts) => ({ loan, savingsAccounts })))
      )
    );
  }

  /**
   * Loads the loan with its tranches, the over-applied settings of its product and the history of
   * its approved amount. The product and the history are optional: without the product the applied
   * amount is the upper limit and `productUnavailable` is set, so the page can say the limits could
   * not be loaded; without the history the page says it could not be loaded.
   * @param loanId Loan Id.
   */
  private getModifyLoanAmountData(loanId: string): Observable<ModifyLoanAmountData> {
    return this.loansService.getLoanAccountAssociationDetails(loanId).pipe(
      switchMap((loan: any) =>
        forkJoin({
          product: loan?.loanProductId
            ? this.productService
                .getLoanProduct('loanproducts', String(loan.loanProductId))
                .pipe(catchError(() => of(null)))
            : of(null),
          history: this.loansService
            .getLoanApprovedAmountHistory(loanId)
            .pipe(catchError(() => of(null as LoanApprovedAmountHistory[] | null)))
        }).pipe(map(({ product, history }) => ({ loan, product, productUnavailable: product == null, history })))
      )
    );
  }
}
