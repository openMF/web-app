/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpEvent, HttpHeaders, HttpParams } from '@angular/common/http';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';

/** rxjs Imports */
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

export type LoanAccountPath = 'loans' | 'working-capital-loans';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { LoanApprovedAmountHistory } from './models/loan-approved-amount.model';
import { LoanAtDate, LoanBalanceSummary } from './models/loan-at-date.model';
import { LoanChargeAmortizationSchedule, LoanDeferredCharge } from './models/loan-charge-amortization.model';
import { PostDatedCheck, PostDatedCheckRequest, PostDatedCheckUpdate } from './models/post-dated-check.model';
import { PeriodPaymentRateChange } from './models/working-capital-loan-account.model';
import { BreachSchedule } from './models/working-capital-loan-account.model';
import { WorkingCapitalTransactionTemplateCommand } from './models/working-capital/working-capital-loan-account.model';
import { isSemiMonthly } from 'app/shared/loan/semi-monthly/semi-monthly';
import {
  WorkingCapitalBreachAction,
  WorkingCapitalBreachActionRequest,
  WorkingCapitalBreachCommandRequest,
  WorkingCapitalMarkAsFraudRequest,
  WorkingCapitalBreachToggleRequest,
  WorkingCapitalNearBreachActionRequest,
  WorkingCapitalNearBreachActions
} from './models/working-capital/working-capital-loan-account.model';
import { parseExactJson } from 'app/products/saving-products/product-editor/interest-rate.model';
import {
  CREDIT_COMMERCIAL_PORTFOLIO_MAX_QUERY_LENGTH,
  CREDIT_ORIGINATION_DASHBOARD_MAX_LIMIT,
  CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET,
  CreditCommercialPortfolioQuery,
  CreditOriginationDashboardQuery
} from './models/credit-origination-dashboard.model';

/**
 * Loans service.
 */
/**
 * The Working Capital transaction template commands whose quoted amount moves with the transaction date.
 *
 * Only what the loan owes is scoped to the date, so these are the commands reading an outstanding figure. The rest are
 * left out because their amount cannot vary with it: `creditBalanceRefund` quotes the overpayment and `recoveryPayment`
 * what is still recoverable, both of which come from what has been paid rather than what is owed; `disburse` quotes the
 * approved principal; and `discountFee` / `discountFeeAdjustment` quote no amount at all.
 */
const DATE_AWARE_WORKING_CAPITAL_TEMPLATE_COMMANDS: ReadonlySet<WorkingCapitalTransactionTemplateCommand> = new Set([
  'repayment',
  'goodwillCredit',
  'chargeOff',
  'prepayLoan'
]);

import { LoanPortfolioPage, LoanPortfolioQuery } from './models/loan-portfolio.model';
import { JlgBatchResponse } from './bulk-jlg-loans/bulk-jlg-loans.model';

/** Origination screens show their own error states, keep shared session cleanup and always read current data. */
export function localCreditOriginationContext(): HttpContext {
  return new HttpContext()
    .set(HANDLE_HTTP_ERROR_LOCALLY, true)
    .set(HANDLE_SESSION_EXPIRY, true)
    .set(BYPASS_HTTP_CACHE, true);
}

/** For figures a screen reads itself: it shows its own error, and the figures are never older than the request. */
function localUncachedContext(): HttpContext {
  return new HttpContext()
    .set(HANDLE_HTTP_ERROR_LOCALLY, true)
    .set(HANDLE_SESSION_EXPIRY, true)
    .set(BYPASS_HTTP_CACHE, true);
}

@Injectable({
  providedIn: 'root'
})
export class LoansService {
  private http = inject(HttpClient);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);

  searchLoanPortfolio(query: LoanPortfolioQuery): Observable<LoanPortfolioPage> {
    return this.http.post<LoanPortfolioPage>('/v2/loans/search', query);
  }

  /**
   * Retrieves the backend-owned credit origination workflow for a loan application.
   * @param creditApplicationId Fineract loan application identifier.
   * @returns The raw board response; callers validate it before display.
   */
  getCreditOriginationBoard(creditApplicationId: number | string, context?: HttpContext): Observable<unknown> {
    return this.http.get<unknown>(`/v2/credit-applications/${creditApplicationId}/origination-board`, {
      context: context ?? localCreditOriginationContext()
    });
  }

  getCreditProspectOriginationBoard(applicationId: string, context?: HttpContext): Observable<unknown> {
    return this.http.get<unknown>(
      `/v2/credit-applications/prospects/${encodeURIComponent(applicationId)}/origination-board`,
      { context: context ?? localCreditOriginationContext() }
    );
  }

  /**
   * Opens the file index of a loan application. The backend records every successful read in the access history,
   * so it is called only when the user asks for it.
   * @param creditApplicationId Fineract loan application identifier.
   */
  getCreditOriginationFileIndex(creditApplicationId: number): Observable<unknown> {
    return this.http.get<unknown>(`/v2/credit-applications/${creditApplicationId}/origination-board/file-index`, {
      context: localCreditOriginationContext()
    });
  }

  /**
   * Opens the file index of a Twenty CRM application without a loan; also recorded in the access history.
   * @param applicationId CRM Application ID, never a Fineract loan identifier.
   */
  getCreditProspectFileIndex(applicationId: string): Observable<unknown> {
    return this.http.get<unknown>(
      `/v2/credit-applications/prospects/${encodeURIComponent(applicationId)}/origination-board/file-index`,
      { context: localCreditOriginationContext() }
    );
  }

  /**
   * Retrieves the office-scoped credit origination dashboard (KPIs, stage distribution, stalled page).
   * Unselected filters are omitted and paging is kept inside the backend's accepted bounds.
   * @param query Optional office, product and customer profile filters and stalled-application paging.
   * @returns The raw dashboard response; callers validate it before display.
   */
  getCreditOriginationDashboard(query: CreditOriginationDashboardQuery, context?: HttpContext): Observable<unknown> {
    let params = new HttpParams()
      .set('offset', Math.min(Math.max(Math.trunc(query.offset), 0), CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET))
      .set('limit', Math.min(Math.max(Math.trunc(query.limit), 1), CREDIT_ORIGINATION_DASHBOARD_MAX_LIMIT));
    if (query.officeId) params = params.set('officeId', query.officeId);
    if (query.productId) params = params.set('productId', query.productId);
    if (query.customerProfile) params = params.set('customerProfile', query.customerProfile);
    return this.http.get<unknown>('/v2/credit-applications/origination-dashboard', {
      params,
      context: context ?? localCreditOriginationContext()
    });
  }

  /**
   * Retrieves one page of the office-scoped commercial portfolio (WEB-1670 BE-01). Every filter applies on the
   * server to the metrics, the stage funnel and the page alike. Unselected filters are omitted; ordering is
   * always by days since the last recorded action.
   * @param query Search, filters, sort direction and paging.
   * @returns The raw portfolio response; callers validate it before display.
   */
  getCreditCommercialPortfolio(query: CreditCommercialPortfolioQuery, context?: HttpContext): Observable<unknown> {
    let params = new HttpParams()
      .set('orderBy', 'daysSinceLastAction')
      .set('sortOrder', query.sortOrder)
      .set('offset', Math.min(Math.max(Math.trunc(query.offset), 0), CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET))
      .set('limit', Math.min(Math.max(Math.trunc(query.limit), 1), CREDIT_ORIGINATION_DASHBOARD_MAX_LIMIT));
    const q = query.q?.trim().slice(0, CREDIT_COMMERCIAL_PORTFOLIO_MAX_QUERY_LENGTH);
    if (q) params = params.set('q', q);
    if (query.officeId) params = params.set('officeId', query.officeId);
    if (query.executiveId) params = params.set('executiveId', query.executiveId);
    if (query.productId) params = params.set('productId', query.productId);
    if (query.customerProfile) params = params.set('customerProfile', query.customerProfile);
    if (query.stage) params = params.set('stage', query.stage);
    if (query.aging) params = params.set('aging', query.aging);
    return this.http.get<unknown>('/v2/credit-applications/commercial-portfolio', { params, context });
  }

  /**
   * Recorded origination history of a Fineract credit application, newest first.
   * @param creditApplicationId Fineract loan application identifier.
   */
  getCreditApplicationHistory(creditApplicationId: number, context?: HttpContext): Observable<unknown> {
    return this.http.get<unknown>(
      `/v2/credit-applications/commercial-portfolio/applications/${encodeURIComponent(String(creditApplicationId))}/history`,
      { context }
    );
  }

  /**
   * Recorded origination history of a Twenty CRM credit application without a Fineract loan.
   * @param applicationId CRM Application ID, never a Fineract loan identifier.
   */
  getCreditProspectHistory(applicationId: string, context?: HttpContext): Observable<unknown> {
    return this.http.get<unknown>(
      `/v2/credit-applications/commercial-portfolio/prospects/${encodeURIComponent(applicationId)}/history`,
      { context }
    );
  }

  /**
   * Flat office list, used to populate the loans list office filter.
   * @returns {Observable<any[]>}
   */
  getOffices(): Observable<any[]> {
    return this.http.get<any[]>('/offices');
  }

  /**
   * Loan product list (id/name), used to populate the loans list product filter.
   * @returns {Observable<any[]>}
   */
  getLoanProducts(): Observable<any[]> {
    return this.http.get<any[]>('/loanproducts');
  }

  /**
   * @param {string} loanId loanId of the loan.
   * @returns {Observable<any>}
   */
  getLoanChargeTemplateResource(loanAccountPath: LoanAccountPath, loanId: string): Observable<any> {
    return this.http.get(`/${loanAccountPath}/${loanId}/charges/template`);
  }

  getLoanActionTemplate(loanId: string, command: string): Observable<any> {
    let httpParams = new HttpParams().set('command', command);
    // Add associations for specific commands that need delinquency data
    if (command === 'disburse' || command === 'disbursetosavings') {
      httpParams = httpParams.set('associations', 'delinquency');
    }

    return this.http.get(`/loans/${loanId}/transactions/template`, { params: httpParams });
  }

  getLoanTransactionActionTemplate(loanId: string, command: string, transactionId: string): Observable<any> {
    const httpParams = new HttpParams().set('command', command).set('transactionId', transactionId);
    return this.http.get(`/loans/${loanId}/transactions/template`, { params: httpParams });
  }

  getLoanPrepayLoanActionTemplate(loanId: string, transactionDate: string): Observable<any> {
    if (!transactionDate) {
      transactionDate = this.dateUtils.formatDate(this.settingsService.businessDate, this.settingsService.dateFormat);
    }
    const httpParams = new HttpParams()
      .set('command', 'prepayLoan')
      .set('transactionDate', transactionDate)
      .set('locale', this.settingsService.language.code)
      .set('dateFormat', this.settingsService.dateFormat);
    return this.http.get(`/loans/${loanId}/transactions/template`, { params: httpParams });
  }

  /** The installments and earlier transactions the Make Repayment page works out the split of a payment from. */
  getRepaymentPlanLoan(loanId: string): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'repaymentSchedule,transactions');
    return this.http.get(`/loans/${loanId}`, { params: httpParams, context: localUncachedContext() });
  }

  /** The amount that closes a loan on a date. */
  getLoanPayoffQuote(loanId: string, date: Date): Observable<any> {
    const httpParams = new HttpParams()
      .set('command', 'prepayLoan')
      .set('transactionDate', this.dateUtils.formatDate(date, this.settingsService.dateFormat))
      .set('locale', this.settingsService.language.code)
      .set('dateFormat', this.settingsService.dateFormat);
    return this.http.get(`/loans/${loanId}/transactions/template`, {
      params: httpParams,
      context: localUncachedContext()
    });
  }

  /** The order in which a loan product splits payments. Only products with the advanced strategy have one. */
  getLoanProductPaymentAllocation(loanProductId: number): Observable<any[]> {
    return this.http
      .get<any>(`/loanproducts/${loanProductId}`, { context: localUncachedContext() })
      .pipe(map((product) => product?.paymentAllocation ?? []));
  }

  getLoanContractTerminationTemplate(loanId: string, transactionDate: string): Observable<any> {
    if (!transactionDate) {
      transactionDate = this.dateUtils.formatDate(this.settingsService.businessDate, this.settingsService.dateFormat);
    }
    const httpParams = new HttpParams()
      .set('command', 'contractTermination')
      .set('transactionDate', transactionDate)
      .set('locale', this.settingsService.language.code)
      .set('dateFormat', this.settingsService.dateFormat);
    return this.http.get(`/loans/${loanId}/transactions/template`, { params: httpParams });
  }

  getLoanForeclosureActionTemplate(loanId: string): Observable<any> {
    const httpParams = new HttpParams()
      .set('command', 'foreclosure')
      .set('locale', this.settingsService.language.code)
      .set('dateFormat', this.settingsService.dateFormat)
      .set(
        'transactionDate',
        this.dateUtils.formatDate(this.settingsService.businessDate, this.settingsService.dateFormat)
      );
    return this.http.get(`/loans/${loanId}/transactions/template`, { params: httpParams });
  }

  /**
   * @param loanId Loan id
   * @param associations Associations to include, e.g. `transactions`
   * @param handleErrorLocally When true, a failed request does not raise the global error alert
   */
  getLoanAccountResource(
    loanId: string,
    associations: string,
    handleErrorLocally = false,
    bypassCache = false
  ): Observable<any> {
    const httpParams = new HttpParams().set('associations', associations);
    return this.http.get(`/loans/${loanId}`, {
      params: httpParams,
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorLocally).set(BYPASS_HTTP_CACHE, bypassCache)
    });
  }

  /**
   * Reads the balances and arrears a loan had at the end of a date. The caller shows a failed request itself.
   * Fineract does not check the date: it answers zeros before the disbursement and projects future dates.
   * @param loanId Loan id
   * @param date Date to look back at
   */
  getLoanAtDate(loanId: number | string, date: Date): Observable<LoanAtDate> {
    const dateFormat = this.settingsService.dateFormat;
    const params = new HttpParams()
      .set('date', this.dateUtils.formatDate(date, dateFormat))
      .set('dateFormat', dateFormat)
      .set('locale', this.settingsService.language.code);
    return this.http.get<LoanAtDate>(`/loans/at-date/${loanId}`, {
      params,
      context: localUncachedContext()
    });
  }

  /**
   * Reads the current balances of a loan, past the HTTP cache. The caller shows a failed request itself.
   * @param loanId Loan id
   */
  getCurrentLoanBalance(loanId: number | string): Observable<{ summary?: LoanBalanceSummary | null }> {
    return this.http.get<{ summary?: LoanBalanceSummary | null }>(`/loans/${loanId}`, {
      context: localUncachedContext()
    });
  }

  getGuarantors(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/guarantors`);
  }

  getGuarantorTemplate(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/guarantors/template`);
  }

  createNewGuarantor(loanId: string, data: any): Observable<any> {
    return this.http.post(`/loans/${loanId}/guarantors`, data);
  }

  /**
   * Fineract deletes a guarantor who pledged savings only through the active pledge. On an approved or
   * active loan it then releases the amount held on the savings account.
   */
  deleteGuarantor(loanId: any, guarantor: { id: any; guarantorFundingDetails?: any[] }): Observable<any> {
    const pledge = guarantor.guarantorFundingDetails?.find(
      (funding: any) => funding.status?.code === 'guarantorFundStatusType.active'
    );
    const params = pledge ? new HttpParams().set('guarantorFundingId', pledge.id) : undefined;
    return this.http.delete(`/loans/${loanId}/guarantors/${guarantor.id}`, { params });
  }

  updateGuarantor(loanId: string, guarantorId: any, data: any): Observable<any> {
    return this.http.put(`/loans/${loanId}/guarantors/${guarantorId}`, data);
  }

  /**
   * Post-dated checks of the loan. Fineract leaves bounced checks out.
   * @param loanId Loan Id
   */
  getPostDatedChecks(loanId: string): Observable<PostDatedCheck[]> {
    return this.http.get<PostDatedCheck[]>(`/loans/${loanId}/postdatedchecks`);
  }

  /**
   * Changes the bank name, account number and amount of a post-dated check.
   * @param loanId Loan Id
   * @param checkId Check Id
   * @param data Changed fields, with `locale`
   */
  updatePostDatedCheck(
    loanId: string,
    checkId: number,
    data: PostDatedCheckUpdate & { locale: string }
  ): Observable<any> {
    const httpParams = new HttpParams().set('editType', 'update');
    return this.http.put(`/loans/${loanId}/postdatedchecks/${checkId}`, data, { params: httpParams });
  }

  /**
   * Marks a post-dated check as bounced and records the check that replaces it.
   * @param loanId Loan Id
   * @param checkId Id of the bounced check
   * @param data Replacement check, with `locale`
   */
  bouncePostDatedCheck(
    loanId: string,
    checkId: number,
    data: PostDatedCheckRequest & { locale: string }
  ): Observable<any> {
    const httpParams = new HttpParams().set('editType', 'bounced');
    return this.http.put(`/loans/${loanId}/postdatedchecks/${checkId}`, data, { params: httpParams });
  }

  /**
   * Deletes a post-dated check.
   * @param loanId Loan Id
   * @param checkId Check Id
   */
  deletePostDatedCheck(loanId: string, checkId: number): Observable<any> {
    return this.http.delete(`/loans/${loanId}/postdatedchecks/${checkId}`);
  }

  deleteLoanAccount(loanAccountPath: LoanAccountPath, loanId: any): Observable<any> {
    return this.http.delete(`/${loanAccountPath}/${loanId}`);
  }

  getDelinquencyTags(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/delinquencytags`);
  }

  getDelinquencyData(loanId: string) {
    const httpParams = new HttpParams().set('associations', 'collection').set('exclude', 'guarantors,futureSchedule');
    return this.http.get(`/loans/${loanId}`, { params: httpParams });
  }

  /**
   * Get Loan Delinquency Data for template usage
   * @param {string} loanId Loan Id
   * @returns {Observable<any>}
   */
  getLoanDelinquencyDataForTemplate(loanId: string): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'delinquency');
    return this.http.get(`/loans/${loanId}`, { params: httpParams });
  }

  getDelinquencyActions(productType: string, loanId: string) {
    return this.http.get(`/${productType}/${loanId}/delinquency-actions`);
  }

  createDelinquencyActions(productType: string, loanId: string, delinquencyActions: any) {
    return this.http.post(`/${productType}/${loanId}/delinquency-actions`, delinquencyActions);
  }

  getDeferredIncomeData(loanId: string) {
    return this.http.get(`/loans/${loanId}/deferredincome`);
  }

  getBuyDownFeeData(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/buydown-fees`);
  }

  /**
   * Balances of the amortized fees of a loan, past the HTTP cache. The caller shows a failed request itself.
   * @param loanId Loan id
   */
  getDeferredCharges(loanId: number | string): Observable<LoanDeferredCharge[] | null> {
    return this.http.get<LoanDeferredCharge[] | null>(`/loans/${loanId}/deferred-charges`, {
      context: localUncachedContext()
    });
  }

  /**
   * Projected and actual fee income per repayment period, past the HTTP cache. The caller shows a failed
   * request itself.
   * @param loanId Loan id
   * @param loanChargeId Loan charge to read the schedule of, or all amortized fees together when left out
   */
  getChargeAmortizationSchedule(
    loanId: number | string,
    loanChargeId?: number
  ): Observable<LoanChargeAmortizationSchedule | null> {
    const fee = loanChargeId === undefined ? '' : `/${loanChargeId}`;
    return this.http.get<LoanChargeAmortizationSchedule | null>(
      `/loans/${loanId}/deferred-charges${fee}/amortization-schedule`,
      { context: localUncachedContext() }
    );
  }

  getWorkingCapitalLoanDelinquencyRangeSchedule(loanId: string) {
    return this.http.get(`/working-capital-loans/${loanId}/delinquency-range-schedule`);
  }

  getBreachActions(loanId: string) {
    return this.http.get(`/working-capital-loans/${loanId}/breach-actions`);
  }

  createBreachAction(loanId: string, payload: WorkingCapitalBreachCommandRequest) {
    return this.http.post(`/working-capital-loans/${loanId}/breach-actions`, payload);
  }

  /**
   * Suspends or resumes breach evaluation for a Working Capital loan.
   *
   * Shares the breach-actions resource with pause and resume, but the payload
   * carries no endDate: disable opens an open-ended window and enable closes
   * the one currently open.
   * @param {string} loanId Loan Id
   * @param {WorkingCapitalBreachToggleRequest} payload Action and business date
   * @returns {Observable<any>}
   */
  toggleWorkingCapitalBreachEvaluation(loanId: string, payload: WorkingCapitalBreachToggleRequest): Observable<any> {
    return this.http.post(`/working-capital-loans/${loanId}/breach-actions`, payload);
  }

  getWorkingCapitalLoanAmortizationSchedule(loanId: string) {
    return this.http.get(`/working-capital-loans/${loanId}/amortization-schedule`);
  }

  getWorkingCapitalLoanBreachSchedule(loanId: string): Observable<BreachSchedule[]> {
    return this.http.get<BreachSchedule[]>(`/working-capital-loans/${loanId}/breach-schedule`);
  }

  getWorkingCapitalLoanNearBreachActions(loanId: string): Observable<WorkingCapitalNearBreachActions[]> {
    return this.http.get<WorkingCapitalNearBreachActions[]>(`/working-capital-loans/${loanId}/near-breach-actions`);
  }

  getWorkingCapitalLoanBreachActions(loanId: string): Observable<WorkingCapitalBreachAction[]> {
    return this.http.get<WorkingCapitalBreachAction[]>(`/working-capital-loans/${loanId}/breach-actions`);
  }

  /**
   * Returns the loan template data with specific condition
   * @param loanId Loan Id
   */
  getLoanTemplate(loanId: string): Observable<any> {
    const httpParams = new HttpParams()
      .set('fields', 'id,loanOfficerId,loanOfficerOptions')
      .set('staffInSelectedOfficeOnly', 'true')
      .set('template', 'true');
    return this.http.get(`/loans/${loanId}`, { params: httpParams });
  }

  /**
   * @param {any} loanCharge to apply on a Loan Account.
   * @returns {Observable<any>}
   */
  createLoanCharge(loanAccountPath: LoanAccountPath, loanId: string, loanCharge: any): Observable<any> {
    return this.http.post(`/${loanAccountPath}/${loanId}/charges`, loanCharge);
  }

  /**
   * Get Loan Account Details
   * @param loanId Loan Id
   */
  getLoanAccountDetails(loanId: string, exactAmounts = false): Observable<any> {
    if (exactAmounts)
      return this.http.get(`/loans/${loanId}`, { responseType: 'text' }).pipe(
        map((text) =>
          parseExactJson(text, [
            'principal',
            'proposedPrincipal'
          ])
        )
      );
    return this.http.get(`/loans/${loanId}`);
  }

  /**
   * Get collateral template.
   * @param {string} loanId Loan Id.
   * @returns {Observable<any>}
   */
  getLoanCollateralTemplate(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/collaterals/template`);
  }

  /**
   * Get collaterals.
   * @param {string} loanId Loan Id.
   * @returns {Observable<any>}
   */
  getLoanCollaterals(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/collaterals`);
  }

  /**
   * Create Loan Collateral.
   * @param {string} loanId Loan Id.
   * @param {any} collateralData Collateral Data.
   * @returns {Observable<any>}
   */
  createLoanCollateral(loanId: string, collateralData: any): Observable<any> {
    return this.http.post(`/loans/${loanId}/collaterals`, collateralData);
  }

  /**
   * Get Loans details with httpParams
   * @param loanId Loan ID
   */
  getLoanAccountAssociationDetails(loanId: string) {
    const httpParams = new HttpParams().set('associations', 'all').set('exclude', 'guarantors,futureSchedule');
    return this.http.get(`/loans/${loanId}`, { params: httpParams });
  }

  getWorkingCapitalLoanDetails(loanId: string, exactAmounts = false): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'all');
    if (exactAmounts)
      return this.http.get(`/working-capital-loans/${loanId}`, { params: httpParams, responseType: 'text' }).pipe(
        map((text) =>
          parseExactJson(text, [
            'principal',
            'proposedPrincipal'
          ])
        )
      );
    return this.http.get(`/working-capital-loans/${loanId}`, { params: httpParams });
  }

  getWorkingCapitalLoanCharges(loanId: string) {
    return this.http.get(`/working-capital-loans/${loanId}/charges`);
  }

  getApproveAssociationsDetails(loanId: any) {
    const httpParams = new HttpParams().set('associations', 'multiDisburseDetails');
    return this.http.get(`/loans/${loanId}`, { params: httpParams });
  }
  /**
   * @param loanId Loan Id
   * @returns The notes for particular loan
   */
  getLoanNotes(loanId: string, context?: HttpContext): Observable<any> {
    return this.http.get(`/loans/${loanId}/notes`, { context });
  }

  /**
   * Adds a note to the particular Loan Id
   * @param loanId Loan ID
   * @param noteData Note Data to be added
   * @returns {Observable<any>}
   */
  createLoanNote(loanId: string, noteData: any): Observable<any> {
    return this.http.post(`/loans/${loanId}/notes`, noteData);
  }

  /**
   * Edits the Loan Note
   * @param loanId Loan ID
   * @param noteId Note ID
   * @param noteData Note Data
   */
  editLoanNote(loanId: string, noteId: string, noteData: any) {
    return this.http.put(`/loans/${loanId}/notes/${noteId}`, noteData);
  }

  /**
   * Deletes the particular Note
   * @param loanId Loan ID
   * @param noteId Note ID
   */
  deleteLoanNote(loanId: string, noteId: string) {
    return this.http.delete(`/loans/${loanId}/notes/${noteId}`);
  }

  /**
   * Used For: Close Action, Prepay Loan Action
   * Returns the response of the action
   * @param loanId Loan Id
   * @param data Data
   * @param command Command
   * @param idempotencyKey Reuse it only to retry this exact request
   */
  submitLoanActionButton(loanId: string, data: any, command: any, idempotencyKey?: string) {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/loans/${loanId}/transactions`, data, {
      params: httpParams,
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {})
    });
  }

  /**
   * Get Re-Age preview with repayment schedule
   * @param loanId Loan Id
   * @param data Re-Age data
   * @returns Observable with repayment schedule preview
   */
  getReAgePreview(loanId: string, data: any): Observable<any> {
    let httpParams = new HttpParams();

    Object.keys(data).forEach((key) => {
      if (data[key] !== null && data[key] !== undefined && data[key] !== '') {
        httpParams = httpParams.set(key, data[key].toString());
      }
    });

    return this.http.get(`/loans/${loanId}/transactions/reage-preview`, { params: httpParams });
  }

  /**
   * Get Re-Amortize preview with repayment schedule
   * @param loanId Loan Id
   * @param data Re-Amortize data
   * @returns Observable with repayment schedule preview
   */
  getReAmortizePreview(loanId: string, data: any): Observable<any> {
    let httpParams = new HttpParams();

    Object.keys(data).forEach((key) => {
      if (data[key] !== null && data[key] !== undefined && data[key] !== '') {
        httpParams = httpParams.set(key, data[key].toString());
      }
    });

    return this.http.get(`/loans/${loanId}/transactions/reamortization-preview`, { params: httpParams });
  }

  getLoanScreenReportsData(): Observable<any> {
    const httpParams = new HttpParams().set('entityId', '1').set('typeId', '0');
    return this.http.get(`/templates`, { params: httpParams });
  }

  /**
   * Get Loan Datatables
   */
  getLoanDataTables(appTable = 'm_loan') {
    const httpParams = new HttpParams().set('apptable', appTable);
    return this.http.get(`/datatables`, { params: httpParams });
  }

  /**
   * Get Loan Datatable
   * @param loanId Loan ID
   * @param datatableName Datatable Name
   */
  getLoanDatatable(loanId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${loanId}`, { params: httpParams });
  }

  /**
   * @param loanId Loan Id of loan to get add datatable entry for.
   * @param datatableName Data Table name.
   * @param data Data.
   * @returns {Observable<any>}
   */
  addLoanDatatableEntry(loanId: string, datatableName: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.post(`/datatables/${datatableName}/${loanId}`, data, { params: httpParams });
  }

  /**
   * @param loanId Loan Id of loan to get add datatable entry for.
   * @param datatableName Data Table name.
   * @param data Data.
   * @returns {Observable<any>}
   */
  editLoanDatatableEntry(loanId: string, datatableName: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.put(`/datatables/${datatableName}/${loanId}`, data, { params: httpParams });
  }

  /**
   * @param loanId Loan Id of loan to get add datatable entry for.
   * @param datatableName Data Table name.
   * @returns {Observable<any>}
   */
  deleteDatatableContent(loanId: string, datatableName: string): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.delete(`/datatables/${datatableName}/${loanId}`, { params: httpParams });
  }

  /**
   * @param {string} loanId Loan Id.
   * @param {any} data Data.
   * @returns {Observable<any>}
   */
  loanActionButtons(loanId: any, command: any, data?: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/loans/${loanId}`, data, { params: httpParams });
  }

  applyWorkingCapitalLoanAccountCommand(loanId: any, command: any, data?: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/working-capital-loans/${loanId}`, data, { params: httpParams });
  }

  /**
   * Marks or unmarks a Working Capital loan as fraud.
   *
   * Uses PUT on a dedicated resource rather than the transactions command
   * endpoint, and sends `fraud` as the only parameter: the backend rejects any
   * extra field, including the locale and dateFormat the other actions send.
   * @param {string} loanId Loan Id
   * @param {boolean} fraud Target value of the fraud flag
   * @returns {Observable<any>}
   */
  markWorkingCapitalLoanAsFraud(loanId: string, fraud: boolean): Observable<any> {
    const payload: WorkingCapitalMarkAsFraudRequest = { fraud };
    return this.http.put(`/working-capital-loans/${loanId}/mark-as-fraud`, payload);
  }

  applyWorkingCapitalLoanActionCommand(
    loanId: string,
    data: any,
    command: string,
    transactionId?: any
  ): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return transactionId
      ? this.http.post(`/working-capital-loans/${loanId}/transactions/${transactionId}`, data, { params: httpParams })
      : this.http.post(`/working-capital-loans/${loanId}/transactions`, data, { params: httpParams });
  }

  addInterestPauseToLoan(loanId: any, data?: any): Observable<any> {
    return this.http.post(`/loans/${loanId}/interest-pauses`, data);
  }

  getInterestPausesOfLoan(loanId: any): Observable<any> {
    return this.http.get(`/loans/${loanId}/interest-pauses`);
  }

  updateInterestPause(loanId: number, variationId: number, data?: any): Observable<any> {
    return this.http.put(`/loans/${loanId}/interest-pauses/${variationId}`, data);
  }

  deleteInterestPause(loanId: number, variationId: number): Observable<any> {
    return this.http.delete(`/loans/${loanId}/interest-pauses/${variationId}`);
  }

  /**
   * @param {string|number} loanId Loan Id.
   * @param {any} foreclosuredata ForeClosure Data
   */
  getForeclosureData(loanId: string | number, foreclosuredata: any) {
    const httpParams = new HttpParams()
      .set('command', foreclosuredata.command)
      .set('dateFormat', foreclosuredata.dateFormat)
      .set('locale', foreclosuredata.locale)
      .set('transactionDate', foreclosuredata.transactionDate);
    return this.http.get(`/loans/${loanId}/transactions/template`, { params: httpParams });
  }

  /**
   * @param {string|number} loanId Loan Id
   * @param {any} data Data
   */
  loanForclosureData(loanId: any, data: any) {
    const httpParams = new HttpParams().set('command', 'foreclosure');
    return this.http.post(`/loans/${loanId}/transactions`, data, { params: httpParams });
  }

  /**
   * Changes the approved amount of an approved or active loan.
   * @param loanId Loan Id.
   * @param amount New approved amount.
   * @param locale Locale the amount is sent in.
   */
  modifyLoanApprovedAmount(loanId: string, amount: number, locale: string): Observable<any> {
    return this.http.put(`/loans/${loanId}/approved-amount`, { amount, locale });
  }

  /**
   * Changes the amount still available to disburse on an approved or active loan.
   * Fineract moves the approved amount by the same difference.
   * @param loanId Loan Id.
   * @param amount New available disbursement amount.
   * @param locale Locale the amount is sent in.
   */
  modifyLoanAvailableDisbursementAmount(loanId: string, amount: number, locale: string): Observable<any> {
    return this.http.put(`/loans/${loanId}/available-disbursement-amount`, { amount, locale });
  }

  /**
   * Gets the changes made to the approved amount of a loan, oldest first.
   * @param loanId Loan Id.
   */
  getLoanApprovedAmountHistory(loanId: string): Observable<LoanApprovedAmountHistory[]> {
    return this.http.get<LoanApprovedAmountHistory[]>(`/loans/${loanId}/approved-amount`);
  }

  /**
   * @param {string|number} loanId Loan Id
   * @param {any} data Data
   */
  editDisbursements(loanId: any, data: any) {
    return this.http.put(`/loans/${loanId}/disbursements/editDisbursements`, data);
  }

  /**
   * Returns the Reschedule Loans Template
   */
  rescheduleLoanTemplate() {
    return this.http.get('/rescheduleloans/template');
  }

  /**
   * Returns the Loan Reschedule request
   */
  loanRescheduleRequests(loanId: any) {
    const httpParams = new HttpParams().set('loanId', loanId);
    return this.http.get('/rescheduleloans', { params: httpParams });
  }

  /**
   * Returns the Loan Reschedule request
   */
  applyCommandLoanRescheduleRequests(rescheduleId: any, command: string, data: any) {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/rescheduleloans/${rescheduleId}`, data, { params: httpParams });
  }

  /**
   * Submits Reschedule Data
   * @param {any} data Data
   */
  submitRescheduleData(data: any) {
    const httpParams = new HttpParams().set('command', 'reschedule');
    return this.http.post('/rescheduleloans', data, { params: httpParams });
  }

  /**
   * Gets Loan Account Template
   * @param {any} clientId Client ID
   * @param {any} productId Product ID
   */
  getLoansAccountTemplateResource(entityId: any, isGroup: boolean, productId?: any): Observable<any> {
    let httpParams = new HttpParams().set('activeOnly', 'true').set('staffInSelectedOfficeOnly', 'true');
    httpParams = productId ? httpParams.set('productId', productId) : httpParams;
    httpParams = isGroup
      ? httpParams.set('groupId', entityId).set('templateType', 'group')
      : httpParams.set('clientId', entityId).set('templateType', 'individual');
    return this.http.get('/loans/template', { params: httpParams });
  }

  /**
   * Gets the template for a JLG loan: a loan to one client that belongs to the group.
   * @param {any} groupId Group ID
   * @param {any} clientId Client ID of a group member
   * @param {any} productId Product ID
   */
  getJlgLoansAccountTemplateResource(groupId: any, clientId: any, productId?: any): Observable<any> {
    let httpParams = new HttpParams()
      .set('activeOnly', 'true')
      .set('staffInSelectedOfficeOnly', 'true')
      .set('templateType', 'jlg')
      .set('groupId', groupId)
      .set('clientId', clientId);
    httpParams = productId ? httpParams.set('productId', productId) : httpParams;
    return this.http.get('/loans/template', { params: httpParams });
  }

  /**
   * Gets the template for JLG loans to several members of a group. With a product, it has the savings accounts and
   * the terms of the borrower cycle of every active member.
   * @param {any} groupId Group ID
   * @param {any} productId Product ID
   */
  getJlgBulkLoansAccountTemplateResource(groupId: any, productId?: any): Observable<any> {
    let httpParams = new HttpParams()
      .set('activeOnly', 'true')
      .set('staffInSelectedOfficeOnly', 'true')
      .set('templateType', 'jlgbulk')
      .set('groupId', groupId);
    httpParams = productId ? httpParams.set('productId', productId) : httpParams;
    return this.http.get('/loans/template', { params: httpParams });
  }

  getWorkingCapitalLoansAccountTemplate(clientId: number, productId?: number): Observable<any> {
    let httpParams = new HttpParams().set('clientId', clientId);
    httpParams = productId ? httpParams.set('productId', productId) : httpParams;
    return this.http.get('/working-capital-loans/template', { params: httpParams });
  }

  getLoansAccountAndTemplateResource(loanId: any): Observable<any> {
    const httpParams = new HttpParams()
      .set('associations', 'charges,collateral,meeting,multiDisburseDetails')
      .set('staffInSelectedOfficeOnly', 'true')
      .set('template', 'true');
    return this.http.get(`/loans/${loanId}`, { params: httpParams });
  }

  /**
   * Creates Loans Account
   * @param {any} loanAccount Loan Account
   */
  createLoansAccount(productType: string, loanAccount: any, idempotencyKey?: string): Observable<any> {
    let headers = new HttpHeaders();
    if (idempotencyKey) {
      headers = headers.set('Idempotency-Key', idempotencyKey);
    }
    return this.http.post(`/${productType}`, loanAccount, { headers });
  }

  getLoanDocuments(loanId: any): Observable<any> {
    return this.http.get(`/loans/${loanId}/documents`);
  }

  downloadLoanDocument(parentEntityId: string, documentId: string) {
    return this.http.get(`/loans/${parentEntityId}/documents/${documentId}/attachment`, { responseType: 'blob' });
  }

  deleteLoanDocument(loanId: any, documentId: any): Observable<any> {
    return this.http.delete(`/loans/${loanId}/documents/${documentId}`);
  }

  loadLoanDocument(loanId: any, data: any): Observable<any> {
    return this.http.post(`/loans/${loanId}/documents`, data);
  }

  /** Opt-in HTTP events; existing single-file callers retain their response contract. */
  uploadLoanDocumentWithProgress(loanId: string, data: FormData): Observable<HttpEvent<unknown>> {
    return this.http.post(`/loans/${loanId}/documents`, data, { observe: 'events', reportProgress: true });
  }

  /** Metadata-only multipart update verified against local Fineract. Never replaces a binary. */
  updateLoanDocumentMetadata(loanId: string, documentId: string, data: FormData): Observable<unknown> {
    return this.http.put(`/loans/${loanId}/documents/${documentId}`, data);
  }

  /**
   * @param clientId Client Id
   * @param clientName Client Name
   * @param fromAccountId Account Id
   * @param locale Locale
   * @param dateFormat Date Format
   * @returns {Observable<any>} Standing Instructions
   */
  getStandingInstructions(
    clientId: string,
    clientName: string,
    fromAccountId: string,
    locale: string,
    dateFormat: string
  ): Observable<any> {
    const httpParams = new HttpParams()
      .set('clientId', clientId)
      .set('clientName', clientName)
      .set('fromAccountId', fromAccountId)
      .set('fromAccountType', '1')
      .set('locale', locale)
      .set('dateFormat', dateFormat)
      .set('limit', '14')
      .set('offset', '0');
    return this.http.get(`/standinginstructions`, { params: httpParams });
  }

  updateLoansAccount(productType: string, loanId: any, loanData: any): Observable<any> {
    return this.http.put(`/${productType}/${loanId}`, loanData);
  }

  getTemplateData(templateId: any, loanId: any): Observable<any> {
    const httpParams = new HttpParams().set('loanId', loanId);
    return this.http.get(`/templates/${templateId}`, { params: httpParams, responseType: 'text' });
  }

  /**
   * Get Loan Charge Aproval template.
   * @param {string} loanId Loan Id.
   * @returns {Observable<any>}
   */
  getLoanApprovalTemplate(loanId: string, exactAmounts = false): Observable<any> {
    const httpParams = new HttpParams().set('templateType', 'approval').set('associations', 'delinquency');
    if (exactAmounts)
      return this.http
        .get(`/loans/${loanId}/template`, { params: httpParams, responseType: 'text' })
        .pipe(map((text) => parseExactJson(text, ['approvalAmount'])));
    return this.http.get(`/loans/${loanId}/template`, { params: httpParams });
  }

  /**
   * Fetches the Working Capital Loan approval template.
   *
   * Approval is the only action still served by this endpoint; every other command, disburse included, goes through
   * getWorkingCapitalLoanTransactionTemplate.
   * @param {string} loanId Loan Id.
   * @param {string} actionName 'approve'.
   * @returns {Observable<any>} The action template.
   */
  getWorkingCapitalLoanActionTemplate(loanId: string, actionName: string): Observable<any> {
    const httpParams = new HttpParams().set('templateType', actionName);
    return this.http.get(`/working-capital-loans/${loanId}/template`, { params: httpParams });
  }

  /**
   * Builds the Working Capital Loan write-off form data.
   *
   * There is no write-off template for Working Capital loans, so the write-off
   * reasons dropdown is populated directly from the "WriteOffReasons" code values.
   * @returns {Observable<any>} An object shaped like a write-off template ({ writeOffReasonOptions }).
   */
  getWorkingCapitalWriteOffTemplate(): Observable<any> {
    return this.http.get<any[]>('/codes').pipe(
      switchMap((codes) => {
        const reasonsCode = codes?.find((code) => code.name === 'WriteOffReasons');
        if (!reasonsCode) {
          return of({ writeOffReasonOptions: [] });
        }
        return this.http.get<any[]>(`/codes/${reasonsCode.id}/codevalues`).pipe(
          map((writeOffReasonOptions) => ({ writeOffReasonOptions })),
          catchError(() => of({ writeOffReasonOptions: [] }))
        );
      }),
      catchError(() => of({ writeOffReasonOptions: [] }))
    );
  }

  /**
   * Fetches the template for one Working Capital Loan command: disburse, repayment, goodwillCredit,
   * creditBalanceRefund, recoveryPayment, discountFee, discountFeeAdjustment, chargeOff or prepayLoan.
   *
   * Despite the endpoint name this also serves disburse, which is a lifecycle action rather than a transaction.
   * Approval is the one command it does not serve; that goes through getWorkingCapitalLoanActionTemplate.
   * @param {string} loanId Loan Id.
   * @param {WorkingCapitalTransactionTemplateCommand} command The command whose template to fetch.
   * @param {string} transactionDate Date to quote the amount for, for the commands that read it; defaults to the
   *   business date. Only what the loan owes is scoped to it - the amount stays net of every payment already made.
   * @returns {Observable<any>} The transaction template.
   */
  getWorkingCapitalLoanTransactionTemplate(
    loanId: string,
    command: WorkingCapitalTransactionTemplateCommand,
    transactionDate?: string
  ): Observable<any> {
    let httpParams = new HttpParams().set('command', command);
    if (DATE_AWARE_WORKING_CAPITAL_TEMPLATE_COMMANDS.has(command)) {
      const quoteDate =
        transactionDate ??
        this.dateUtils.formatDate(this.settingsService.businessDate, this.settingsService.dateFormat);
      httpParams = httpParams
        .set('transactionDate', quoteDate)
        .set('locale', this.settingsService.language.code)
        .set('dateFormat', this.settingsService.dateFormat);
    }
    return this.http.get(`/working-capital-loans/${loanId}/transactions/template`, { params: httpParams });
  }

  guarantorAccountResource(loanId: string, clientId: any): Observable<any> {
    const httpParams = new HttpParams().set('clientId', clientId);
    return this.http.get(`/loans/${loanId}/guarantors/accounts/template`, { params: httpParams });
  }

  /**
   * @param {string} loanId Loan Id
   * @returns {Observable<any>} All charges for the loan
   */
  getLoanCharges(loanId: string): Observable<any> {
    return this.http.get(`/loans/${loanId}/charges`);
  }

  /**
   * Whether the next disbursement can create a down payment fee.
   * Uses the loan's `enableDownPayment` flag, not GET /charges: after `skipDownPaymentFee` the previous
   * fees are inactive and that endpoint omits them, but Fineract still takes charge definitions from all
   * loan charges (including inactive) and creates a fee for the next disbursement.
   * @param {string} loanId Loan Id
   * @returns {Observable<boolean>} Whether down payment is enabled on the loan
   */
  isDownPaymentEnabled(loanId: string): Observable<boolean> {
    return this.getLoanAccountAssociationDetails(loanId).pipe(map((loan: any) => loan?.enableDownPayment === true));
  }

  /**
   * @param {string} accountId loans account Id
   * @param {string} chargeId loans charge Id
   * @returns {Observable<any>}
   */
  getLoansAccountCharge(loanAccountPath: LoanAccountPath, accountId: string, chargeId: string): Observable<any> {
    return this.http.get(`/${loanAccountPath}/${accountId}/charges/${chargeId}`);
  }

  /**
   * @param {string} accountId Loans Account Id
   * @param {string} command Command
   * @param {any} data Data
   * @param {string} chargeId Charge Id
   * @returns {Observable<any>}
   */
  executeLoansAccountChargesCommand(
    loanAccountPath: LoanAccountPath,
    accountId: string,
    command: string,
    data: any,
    chargeId: any
  ): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/${loanAccountPath}/${accountId}/charges/${chargeId}`, data, { params: httpParams });
  }

  /**
   * @param {string} accountId Loans Account Id
   * @param {any} data Charge Data
   * @param {any} chargeId Charge Id
   * @returns {Observable<any>}
   */
  editLoansAccountCharge(
    loanAccountPath: LoanAccountPath,
    accountId: string,
    data: any,
    chargeId: any
  ): Observable<any> {
    return this.http.put(`/${loanAccountPath}/${accountId}/charges/${chargeId}`, data);
  }

  /**
   * @param {string} accountId Loans Account Id
   * @param {any} chargeId Charge Id
   * @returns {Observable<any>}
   */
  deleteLoansAccountCharge(loanAccountPath: LoanAccountPath, accountId: string, chargeId: any): Observable<any> {
    return this.http.delete(`/${loanAccountPath}/${accountId}/charges/${chargeId}`);
  }

  /**
   * @param {string} loanId Loans Account Id
   * @param {string} command Schedule command
   * @returns {Observable<any>}
   */
  applyCommandLoanScheduleVariations(loanId: string, command: string, payload: any): Observable<any> {
    return this.http.post(`/loans/${loanId}/schedule?command=${command}`, payload);
  }

  /**
   * @param {string} productType Loans Product Type
   * @param {string} accountId Loans Account Id
   * @param {string} transactionId Transaction Id
   * @returns {Observable<any>}
   */
  getLoansAccountTransaction(
    productType: 'loans' | 'working-capital-loans',
    accountId: string,
    transactionId: string
  ): Observable<any> {
    return this.http.get(`/${productType}/${accountId}/transactions/${transactionId}`);
  }

  /**
   * @param {string} accountId Loans Account Id
   * @param {string} transactionId Transaction Id
   * @returns {Observable<any>}
   */
  getLoansAccountTransactionTemplate(accountId: string, transactionId: string): Observable<any> {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/loans/${accountId}/transactions/${transactionId}`, { params: httpParams });
  }

  /**
   * @param {string} accountId Loans Account Id
   * @param {string} command Command
   * @param {any} data Data
   * @param {string} transactionId Transaction Id
   * @returns {Observable<any>}
   */
  executeLoansAccountTransactionsCommand(
    accountId: string,
    command: string,
    data: any,
    transactionId?: any
  ): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    if (transactionId) {
      return this.http.post(`/loans/${accountId}/transactions/${transactionId}`, data, { params: httpParams });
    }
    return this.http.post(`/loans/${accountId}/transactions`, data, { params: httpParams });
  }

  getGLIMLoanAccountTemplate(groupId: any): Observable<any> {
    const httpParams = new HttpParams()
      .set('groupId', groupId)
      // Commenting parameter, because it doesn't exist:
      // https://localhost:8443/fineract-provider/swagger-ui/index.html#/Loans/template_10
      //   .set('lendingStrategy', '300')
      .set('templateType', 'jlgbulk');
    return this.http.get('/loans/template', { params: httpParams });
  }

  createGlimAccount(payload: any): Observable<any> {
    return this.http.post('/batches?enclosingTransaction=true', payload);
  }

  /**
   * Creates the JLG loans of several members in one transaction, so either all of them get a loan or none.
   * @param {object[]} requests One batch request per loan.
   */
  createJlgLoans(requests: object[]): Observable<JlgBatchResponse[]> {
    return this.http.post<JlgBatchResponse[]>('/batches?enclosingTransaction=true', requests);
  }

  calculateLoanSchedule(payload: any): Observable<any> {
    return this.http.post('/loans?command=calculateLoanSchedule', payload);
  }

  attachLoanOriginator(
    productType: 'loans' | 'working-capital-loans',
    loanId: string,
    originatorId: string
  ): Observable<any> {
    const emptyBody = {};
    return this.http.post(`/${productType}/${loanId}/originators/${originatorId}`, emptyBody);
  }

  detachLoanOriginator(
    productType: 'loans' | 'working-capital-loans',
    loanId: string,
    originatorId: string
  ): Observable<any> {
    const emptyBody = {};
    return this.http.delete(`/${productType}/${loanId}/originators/${originatorId}`, emptyBody);
  }

  /**
   * @param loansAccount Loan account data used for the request
   * @param loansAccountTemplate Loan account template for getting product default values
   * @param calendarOptions Calendar options
   * @param locale String to send to backend
   * @param dateFormat String with date format to manage dates
   * @returns Object with Loan Account payload data.
   */
  buildLoanRequestPayload(
    loansAccount: any,
    loansAccountTemplate: any,
    calendarOptions: any,
    locale: string,
    dateFormat: string
  ): any {
    const loansAccountData = {
      ...loansAccount,
      charges: (loansAccount.charges ?? [])
        .map((charge: any) => {
          const chargeId = charge.chargeId ?? charge.id;
          if (chargeId == null) {
            return null;
          }
          const mappedCharge: any = {
            chargeId,
            amount: charge.amount
          };
          if (charge.id) {
            mappedCharge.id = charge.id;
          }
          if (charge.dueDate) {
            mappedCharge.dueDate = this.dateUtils.formatDate(charge.dueDate, dateFormat);
          }
          if (charge.feeInterval !== undefined) {
            mappedCharge.feeInterval = charge.feeInterval;
          }
          if (charge.feeOnMonthDay !== undefined) {
            mappedCharge.feeOnMonthDay = charge.feeOnMonthDay;
          }
          return mappedCharge;
        })
        .filter(Boolean),
      disbursementData: loansAccount.disbursementData.map((item: any) => ({
        id: item.id,
        loanChargeId: item.loanChargeId,
        expectedDisbursementDate: this.dateUtils.formatDate(item.expectedDisbursementDate, dateFormat),
        principal: item.principal
      })),
      interestChargedFromDate: this.dateUtils.formatDate(loansAccount.interestChargedFromDate, dateFormat),
      repaymentsStartingFromDate: this.dateUtils.formatDate(loansAccount.repaymentsStartingFromDate, dateFormat),
      submittedOnDate: this.dateUtils.formatDate(loansAccount.submittedOnDate, dateFormat),
      expectedDisbursementDate: this.dateUtils.formatDate(loansAccount.expectedDisbursementDate, dateFormat),
      dateFormat,
      locale
    };

    if (loansAccount.collateral) {
      loansAccountData.collateral = loansAccount.collateral.map((collateralEle: any) => ({
        clientCollateralId: collateralEle.type.collateralId,
        quantity: collateralEle.value
      }));
    }

    if (loansAccountTemplate.clientId && loansAccountTemplate.group?.id) {
      loansAccountData.clientId = loansAccountTemplate.clientId;
      loansAccountData.groupId = loansAccountTemplate.group.id;
      loansAccountData.loanType = 'jlg';
      // Fineract reads collateral only for individual loans and would drop it here without an error.
      delete loansAccountData.collateral;
    } else if (loansAccountTemplate.clientId) {
      loansAccountData.clientId = loansAccountTemplate.clientId;
      loansAccountData.loanType = 'individual';
    } else {
      loansAccountData.groupId = loansAccountTemplate.group.id;
      loansAccountData.loanType = 'group';
    }

    // Semi-monthly loans cannot be linked to a meeting calendar (the backend rejects `calendarId`).
    if (loansAccountData.syncRepaymentsWithMeeting && !isSemiMonthly(loansAccountData.repaymentFrequencyType)) {
      loansAccountData.calendarId = calendarOptions[0].id;
    }
    delete loansAccountData.syncRepaymentsWithMeeting;

    if (loansAccountData.recalculationRestFrequencyDate) {
      loansAccountData.recalculationRestFrequencyDate = this.dateUtils.formatDate(
        loansAccount.recalculationRestFrequencyDate,
        dateFormat
      );
    }

    if (loansAccountData.interestCalculationPeriodType === 0) {
      loansAccountData.allowPartialPeriodInterestCalculation = false;
    }
    if (!(loansAccountData.isFloatingInterestRate === false)) {
      delete loansAccountData.isFloatingInterestRate;
    }
    if (!loansAccountData.multiDisburseLoan) {
      delete loansAccountData.disbursementData;
    }
    delete loansAccountData.isValid;
    // Send the principal as a number: Fineract reads a text amount with the request locale,
    // so "1500.75" would be saved as 150075 in es, de or pt.
    loansAccountData.principal = Number(loansAccountData.principalAmount);
    delete loansAccountData.principalAmount;
    delete loansAccountData.multiDisburseLoan; // this was just added so that disbursement data can be send in the backend
    return loansAccountData;
  }

  /**
   * Returns the Loan Originators data
   */
  getLoanOriginators(loanId: any) {
    return this.http.get(`/loans/${loanId}/originators`);
  }

  /**
   * Get Entity Datatable Checks
   * Used to filter datatables based on product configuration
   * @param {number} offset Page offset
   * @param {number} limit Number of entries
   * @returns {Observable<any>} Entity Datatable Checks data
   */
  getEntityDataTableChecks(offset: number = 0, limit: number = -1): Observable<any> {
    const httpParams = new HttpParams().set('offset', offset.toString()).set('limit', limit.toString());
    return this.http.get('/entityDatatableChecks', { params: httpParams });
  }

  /**
   * Returns the Working Capital Loan Payment Rates data
   */
  getWorkingCapitalPeriodPaymentRates(loanId: any): Observable<PeriodPaymentRateChange[]> {
    return this.http.get<PeriodPaymentRateChange[]>(`/working-capital-loans/${loanId}/rate-changes`);
  }

  /**
   * Add a Working Capital Loan Payment Rates
   */
  addWorkingCapitalPeriodPaymentRate(loanId: any, payload: any) {
    return this.http.put(`/working-capital-loans/${loanId}/payment-rate`, payload);
  }

  /**
   * Returns the Working Capital Loan Transactions data
   */
  getWorkingCapitalTransactions(loanId: string, page: number = 0, size: number = 100) {
    const httpParams = new HttpParams().set('page', page.toString()).set('size', size.toString());
    return this.http.get(`/working-capital-loans/${loanId}/transactions`, { params: httpParams });
  }

  /**
   * Add a Working Capital Loan Near Breach Action
   */
  addWorkingCapitalNearBreachAction(loanId: string, payload: WorkingCapitalNearBreachActionRequest) {
    return this.http.post(`/working-capital-loans/${loanId}/near-breach-actions`, payload);
  }

  /**
   * Add a Working Capital Loan Breach Action
   */
  addWorkingCapitalBreachAction(loanId: string, payload: WorkingCapitalBreachActionRequest) {
    return this.http.post(`/working-capital-loans/${loanId}/breach-actions`, payload);
  }
}
