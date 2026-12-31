/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CodeValue, Currency } from 'app/shared/models/general.model';
import { OptionData } from 'app/shared/models/option-data.model';

export interface LoanTransactionType {
  id: number;
  code: string;
  value: string;

  disbursement: boolean;
  repaymentAtDisbursement: boolean;
  repayment: boolean;
  merchantIssuedRefund: boolean;
  payoutRefund: boolean;
  goodwillCredit: boolean;
  interestPaymentWaiver: boolean;
  interestRefund: boolean;
  feeRefund: boolean;
  chargeRefund: boolean;
  contra: boolean;
  waiveInterest: boolean;
  waiveCharges: boolean;
  accrual: boolean;
  writeOff: boolean;
  recoveryRepayment: boolean;
  initiateTransfer: boolean;
  approveTransfer: boolean;
  withdrawTransfer: boolean;
  rejectTransfer: boolean;
  chargePayment: boolean;
  refund: boolean;
  refundForActiveLoans: boolean;
  creditBalanceRefund: boolean;
  chargeAdjustment: boolean;
  chargeback: boolean;
  chargeoff: boolean;
  downPayment: boolean;
  reAge: boolean;
  reAmortize: boolean;
  capitalizedIncome: boolean;
  capitalizedIncomeAdjustment: boolean;
  capitalizedIncomeAmortization: boolean;
  capitalizedIncomeAmortizationAdjustment: boolean;
  contractTermination: boolean;
  buyDownFee: boolean;
  buyDownFeeAdjustment: boolean;
  buyDownFeeAmortizationAdjustment: boolean;
  discountFee: boolean;
  deferredCharge?: boolean;
  deferredChargeAmortization?: boolean;
  deferredChargeAmortizationAdjustment?: boolean;
}

export interface LoanTransactionTemplate {
  loanId: number;
  externalLoanId: string;
  type: LoanTransactionType;
  date: number[];
  currency: Currency;
  amount: number;
  netDisbursalAmount: number;
  manuallyReversed: boolean;
  reAgeReasonOptions: CodeValue[];
  periodFrequencyOptions: string[];
  reAgeInterestHandlingOptions: OptionData[];
}
