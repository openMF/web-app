/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';

/** rxjs Imports */
import { EMPTY, Observable, defer } from 'rxjs';
import { expand, last, map, tap } from 'rxjs/operators';

/** Custom Services */
import { LoanRate } from 'app/shared/loan/loan-rates/loan-rate';
import { SettingsService } from 'app/settings/settings.service';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';

/** Most rows Fineract returns in one page of a list. */
export const FINERACT_MAX_PAGE_SIZE = 100;

/** Most times to load the pages of a list, while rows are missing. */
export const FETCH_ALL_PAGES_ATTEMPTS = 3;

/** A page of a list, as Fineract returns it. */
interface PagedResponse<T = any> {
  totalFilteredRecords?: number;
  pageItems?: T[];
}

/**
 * Products service.
 */
@Injectable({
  providedIn: 'root'
})
export class ProductsService {
  private http = inject(HttpClient);
  private settingsService = inject(SettingsService);

  /**
   * @returns {Observable<any>} Loan products data
   */
  getLoanProducts(productType: string, fields?: string): Observable<any> {
    const params = fields ? new HttpParams().set('fields', fields) : undefined;
    return this.http.get(`/${productType}`, { params });
  }

  /**
   * @returns {Observable<any>} Loan Products basis details data.
   */
  getLoanProductsBasicDetails(): Observable<any> {
    return this.http.get('/loanproducts/basic-details');
  }

  createLoanProduct(productType: string, loanProduct: any): Observable<any> {
    return this.http.post(`/${productType}`, loanProduct);
  }

  getLoanProductsTemplate(productType: string): Observable<any> {
    return this.http.get(`/${productType}/template`);
  }

  getLoanProduct(productType: string, loanProductId: string, template: boolean = false): Observable<any> {
    const httpParams = new HttpParams().set('template', template.toString());
    return this.http.get(`/${productType}/${loanProductId}`, { params: httpParams });
  }

  updateLoanProduct(productType: string, loanProductId: string, loanProduct: any): Observable<any> {
    return this.http.put(`/${productType}/${loanProductId}`, loanProduct);
  }

  /**
   * @returns {Observable<any>} Saving products data
   */
  getSavingProducts(): Observable<any> {
    return this.http.get('/savingsproducts');
  }

  createSavingProduct(savingProduct: string): Observable<any> {
    return this.http.post('/savingsproducts', savingProduct);
  }

  getSavingProductsTemplate(): Observable<any> {
    return this.http.get('/savingsproducts/template');
  }

  getSavingProduct(savingProductId: string, template: boolean = false): Observable<any> {
    const httpParams = new HttpParams().set('template', template.toString());
    return this.http.get(`/savingsproducts/${savingProductId}`, { params: httpParams });
  }

  updateSavingProduct(savingProductId: string, savingProduct: any): Observable<any> {
    return this.http.put(`/savingsproducts/${savingProductId}`, savingProduct);
  }

  /**
   * Fineract returns the share products a page at a time, so every page is loaded.
   * @returns {Observable<any>} Share products data
   */
  getShareProducts(): Observable<any> {
    return this.fetchAllPages((offset, limit, fresh) =>
      this.http.get<PagedResponse>('/products/share', {
        params: new HttpParams().set('offset', offset).set('limit', limit),
        context: new HttpContext().set(BYPASS_HTTP_CACHE, fresh)
      })
    );
  }

  createShareProduct(shareProduct: string): Observable<any> {
    return this.http.post('/products/share', shareProduct);
  }

  getShareProductsTemplate(): Observable<any> {
    return this.http.get('/products/share/template');
  }

  getShareProduct(shareProductId: string, template: boolean = false): Observable<any> {
    const httpParams = new HttpParams().set('template', template.toString());
    return this.http.get(`/products/share/${shareProductId}`, { params: httpParams });
  }

  updateShareProduct(shareProductId: string, shareProduct: any): Observable<any> {
    return this.http.put(`/products/share/${shareProductId}`, shareProduct);
  }

  getDividends(shareProductId: string): Observable<any> {
    return this.http.get(`/shareproduct/${shareProductId}/dividend`);
  }

  /**
   * Create Dividend.
   * @param shareProductId Share Product Id.
   * @param dividendData Dividend Data.
   * @returns {Observable<any>}
   */
  createDividend(shareProductId: string, dividendData: any): Observable<any> {
    return this.http.post(`/shareproduct/${shareProductId}/dividend`, dividendData);
  }

  getDividendData(shareProductId: any, dividendId: any): Observable<any> {
    const httpParams = new HttpParams()
      .set('dateFormat', this.settingsService.dateFormat)
      .set('limit', '10')
      .set('locale', this.settingsService.language.code)
      .set('offset', '0');
    return this.http.get(`/shareproduct/${shareProductId}/dividend/${dividendId}`, { params: httpParams });
  }

  approveDividend(shareProductId: any, dividendId: any, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', 'approve');
    return this.http.put(`/shareproduct/${shareProductId}/dividend/${dividendId}`, data, { params: httpParams });
  }

  /**
   * @returns {Observable<any>} Recurring deposit products data
   */
  getRecurringDepositProducts(): Observable<any> {
    return this.http.get('/recurringdepositproducts');
  }

  /**
   * @param {string} recurringDepositProductId Product Id of recurring Deposit
   * @param {boolean} template Template
   * @return {Observable<any>} Recurring Deposit Product Details
   */
  getRecurringDepositProduct(recurringDepositProductId: string, template: boolean = false): Observable<any> {
    const httpParams = new HttpParams().set('template', template.toString());
    return this.http.get(`/recurringdepositproducts/${recurringDepositProductId}`, { params: httpParams });
  }

  getRecurringDepositProductsTemplate(): Observable<any> {
    return this.http.get('/recurringdepositproducts/template');
  }

  /**
   * @param {boolean} bypassCache Whether to read the charges from the server even when they are cached.
   * @returns {Observable<any>} Charges data.
   */
  getCharges(bypassCache = false): Observable<any> {
    return this.http.get('/charges', {
      context: new HttpContext().set(BYPASS_HTTP_CACHE, bypassCache)
    });
  }

  getChargesTemplate(): Observable<any> {
    return this.http.get('/charges/template');
  }

  /**
   * @param {string} chargeId Charge ID of charge.
   * @returns {Observable<any>} Charge.
   */
  getCharge(selectedCharge: string, template: boolean = false): Observable<any> {
    const httpParams = new HttpParams().set('template', template.toString());
    return this.http.get(`/charges/${selectedCharge}`, { params: httpParams });
  }

  /**
   * @param chargeId Charge Id to be updated.
   * @param charges  Charge Data to be updated.
   */
  updateCharge(chargeId: string, charges: any): Observable<any> {
    return this.http.put(`/charges/${chargeId}`, charges);
  }

  /**
   * @param {string} chargeId  Charge ID of Charge to be deleted.
   * @returns {Observable<any>}
   */
  deleteCharge(chargeId: string): Observable<any> {
    return this.http.delete(`/charges/${chargeId}`);
  }

  /**
   * @param {any} charge Charge to be created.
   * @returns {Observable<any>}
   */
  createCharge(charge: any): Observable<any> {
    return this.http.post('/charges', charge);
  }

  /**
   * @returns {Observable<any>} Fixed deposit products data
   */
  getFixedDepositProducts(): Observable<any> {
    return this.http.get('/fixeddepositproducts');
  }

  createFixedDepositProduct(fixedDepositProduct: string): Observable<any> {
    return this.http.post('/fixeddepositproducts', fixedDepositProduct);
  }

  getFixedDepositProductsTemplate(): Observable<any> {
    return this.http.get('/fixeddepositproducts/template');
  }

  /**
   * @param {string} fixedDepositProductId fixed deposit product ID of fixed deposit product.
   * @returns {Observable<any>} Fixed deposit product.
   */
  getFixedDepositProduct(fixedDepositProductId: string): Observable<any> {
    return this.http.get(`/fixeddepositproducts/${fixedDepositProductId}`);
  }

  getFixedDepositProductAndTemplate(fixedDepositProductId: any) {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/fixeddepositproducts/${fixedDepositProductId}`, { params: httpParams });
  }

  updateFixedDepositProduct(fixedDepositProductId: any, fixedDepositProduct: any): Observable<any> {
    return this.http.put(`/fixeddepositproducts/${fixedDepositProductId}`, fixedDepositProduct);
  }

  /**
   * @returns {Observable<any>} Tax Components data
   */
  getTaxComponents(): Observable<any> {
    return this.http.get('/taxes/component');
  }

  /**
   * @param {string} taxComponentId tax Component ID of tax Component.
   * @returns {Observable<any>} Tax Component.
   */
  getTaxComponent(taxComponentId: string): Observable<any> {
    return this.http.get(`/taxes/component/${taxComponentId}`);
  }

  /**
   * @returns {Observable<any>} Tax Components Template data.
   */
  getTaxComponentTemplate(): Observable<any> {
    return this.http.get('/taxes/component/template');
  }

  /**
   * @param {any} taxComponent Tax Component to be created.
   * @returns {Observable<any>}
   */
  createTaxComponent(taxComponent: any): Observable<any> {
    return this.http.post('/taxes/component', taxComponent);
  }

  /*
   * @param {string} taxComponentId tax Component ID of tax Component to be edited.
   * @returns {Observable<any>}
   */
  updateTaxComponent(taxComponentId: string, taxComponent: any): Observable<any> {
    return this.http.put(`/taxes/component/${taxComponentId}`, taxComponent);
  }

  /**
   * @returns {Observable<any>} Tax Groups data
   */
  getTaxGroups(): Observable<any> {
    return this.http.get('/taxes/group');
  }

  /**
   * @param {string} taxGroupId Tax Component ID of Tax Component.
   * @param {string} template Template
   * @returns {Observable<any>} Tax Component.
   */
  getTaxGroup(taxGroupId: string, template: string): Observable<any> {
    const httpParams = new HttpParams().set('template', template);
    return this.http.get(`/taxes/group/${taxGroupId}`, { params: httpParams });
  }

  /**
   * @returns {Observable<any>} Tax Group Template
   */
  getTaxGroupTemplate(): Observable<any> {
    return this.http.get('/taxes/group/template');
  }

  /**
   * @param {any} taxGroup Tax Group
   * @returns {Observable<any>} Tax Group Resource Id
   */
  createTaxGroup(taxGroup: any): Observable<any> {
    return this.http.post('/taxes/group', taxGroup);
  }

  /**
   * @param {any} taxGroupId Tax Group ID
   * @param {any} taxGroup Tax Group
   * @returns {Observable<any>} Changes in the Tax Group
   */
  updateTaxGroup(taxGroupId: any, taxGroup: any): Observable<any> {
    return this.http.put(`/taxes/group/${taxGroupId}`, taxGroup);
  }

  /**
   * @returns {Observable<any>} Delinquency Range data
   */
  getDelinquencyRanges(): Observable<any> {
    return this.http.get('/delinquency/ranges');
  }

  /**
   * @param {any} delinquencyRateId Delinquency Range Id.
   * @returns {Observable<any>} Delinquency Range data.
   */
  getDelinquencyRange(delinquencyRateId: any): Observable<any> {
    return this.http.get(`/delinquency/ranges/${delinquencyRateId}`);
  }

  /**
   * @param {any} payload Delinquency Range data
   * @returns {Observable<any>} Delinquency Range Resource Id
   */
  createDelinquencyRange(payload: any): Observable<any> {
    return this.http.post('/delinquency/ranges', payload);
  }

  /**
   * @param {any} delinquencyRateId Delinquency Range ID
   * @param {any} payload Delinquency Range data
   * @returns {Observable<any>} Changes in the Delinquency Range
   */
  updateDelinquencyRange(delinquencyRateId: any, payload: any): Observable<any> {
    return this.http.put(`/delinquency/ranges/${delinquencyRateId}`, payload);
  }

  /**
   * @param {any} delinquencyRateId Delinquency Range ID
   * @returns {Observable<any>} Changes in the Delinquency Range
   */
  deleteDelinquencyRange(delinquencyRateId: any): Observable<any> {
    return this.http.delete(`/delinquency/ranges/${delinquencyRateId}`);
  }

  /**
   * @returns {Observable<any>} Delinquency Bucket Template data
   */
  getDelinquencyBucketsTemplate(): Observable<any> {
    return this.http.get('/delinquency/buckets/template');
  }

  /**
   * @returns {Observable<any>} Delinquency Bucket data
   */
  getDelinquencyBuckets(): Observable<any> {
    return this.http.get('/delinquency/buckets');
  }

  /**
   * @param {any} delinquencyBucketId Delinquency Bucket Id.
   * @returns {Observable<any>} Delinquency Bucket data.
   */
  getDelinquencyBucket(delinquencyBucketId: any): Observable<any> {
    return this.http.get(`/delinquency/buckets/${delinquencyBucketId}`);
  }

  /**
   * @param {any} payload Delinquency Bucket data
   * @returns {Observable<any>} Delinquency Bucket Resource Id
   */
  createDelinquencyBucket(payload: any): Observable<any> {
    return this.http.post('/delinquency/buckets', payload);
  }

  /**
   * @param {any} delinquencyBucketId Delinquency Bucket ID
   * @param {any} payload Delinquency Bucket data
   * @returns {Observable<any>} Changes in the Delinquency Bucket
   */
  updateDelinquencyBucket(delinquencyBucketId: any, payload: any): Observable<any> {
    return this.http.put(`/delinquency/buckets/${delinquencyBucketId}`, payload);
  }

  /**
   * @param {any} delinquencyBucketId Delinquency Bucket ID
   * @returns {Observable<any>} Changes in the Delinquency Bucket
   */
  deleteDelinquencyBucket(delinquencyBucketId: any): Observable<any> {
    return this.http.delete(`/delinquency/buckets/${delinquencyBucketId}`);
  }

  /**
   * @returns {Observable<any>} Product mixes data
   */
  getProductMixes(): Observable<any> {
    let httpParams = new HttpParams();
    httpParams = httpParams.set('associations', 'productMixes');
    return this.http.get('/loanproducts', { params: httpParams });
  }

  /**
   * @returns {Observable<any>} Floating Rates data.
   */
  getFloatingRates(): Observable<any> {
    return this.http.get('/floatingrates');
  }

  /**
   * @param {any} floatingRate Floating Rate.
   * @returns {Observable<any>}
   */
  createFloatingRate(floatingRate: any): Observable<any> {
    return this.http.post('/floatingrates', floatingRate);
  }

  /**
   * @param {string} floatingRateId Floating Rate ID.
   * @returns {Observable<any>}
   */
  getFloatingRate(floatingRateId: string): Observable<any> {
    return this.http.get(`/floatingrates/${floatingRateId}`);
  }

  /**
   * @param {string} floatingRateId Floating Rate ID.
   * @param {any} floatingRate Changes in Floating Rate.
   * @returns {Observable<any>}
   */
  updateFloatingRate(floatingRateId: string, floatingRate: any): Observable<any> {
    return this.http.put(`/floatingrates/${floatingRateId}`, floatingRate);
  }

  /**
   * @returns {Observable<LoanRate[]>} All loan rates, active or not.
   */
  getLoanRates(): Observable<LoanRate[]> {
    return this.http.get<LoanRate[]>('/rates');
  }

  /**
   * @param {string} rateId Loan rate ID.
   * @returns {Observable<LoanRate>} Loan rate.
   */
  getLoanRate(rateId: string): Observable<LoanRate> {
    return this.http.get<LoanRate>(`/rates/${rateId}`);
  }

  /**
   * @param {any} rate Loan rate to create.
   * @returns {Observable<any>}
   */
  createLoanRate(rate: any): Observable<any> {
    return this.http.post('/rates', rate);
  }

  /**
   * @param {number} rateId Loan rate ID.
   * @param {any} rate Changes in the loan rate.
   * @returns {Observable<any>}
   */
  updateLoanRate(rateId: number, rate: any): Observable<any> {
    return this.http.put(`/rates/${rateId}`, rate);
  }

  /**
   * @param {string} productId Id of the product.
   * @returns {Observable<any>} Product.
   */
  getProductMix(productId: string): Observable<any> {
    return this.http.get(`/loanproducts/${productId}/productmix`);
  }

  /*
   * @returns {Observable<any>} Products mix Template data
   */
  getProductsMixTemplate(): Observable<any> {
    let httpParams = new HttpParams();
    httpParams = httpParams.set('isProductMixTemplate', 'true');
    return this.http.get('/loanproducts/template', { params: httpParams });
  }

  /**
   * @param {string} productMixId product mix ID of product mix.
   * @returns {Observable<any>} Product mix Template data
   */
  getProductMixTemplate(productMixId: string): Observable<any> {
    let httpParams = new HttpParams();
    httpParams = httpParams.set('template', 'true');
    return this.http.get(`/loanproducts/${productMixId}/productmix`, { params: httpParams });
  }

  /**
   * @param {string} productMixId product mix ID of product mix.
   * @param {any} productMix Product mix to be created.
   * @returns {Observable<any>}
   */
  createProductMix(productMix: any, productMixId: string): Observable<any> {
    return this.http.post(`/loanproducts/${productMixId}/productmix`, productMix);
  }

  /**
   * @param {string} productMixId product mix ID of product mix.
   * @param {any} productMix Product mix to be updaated.
   * @returns {Observable<any>}
   */
  updateProductMix(productMix: any, productMixId: string): Observable<any> {
    return this.http.put(`/loanproducts/${productMixId}/productmix`, productMix);
  }

  /**
   * @param {string} productMixId product mix ID of product mix.
   * @returns {Observable<any>}
   */
  deleteProductMix(productMixId: string): Observable<any> {
    return this.http.delete(`/loanproducts/${productMixId}/productmix`);
  }

  /*
   * @param {string} productId Product ID
   * @returns {Observable<any>}
   */
  getAllInterestRateCharts(productId: string): Observable<any> {
    const httpParams = new HttpParams().set('productId', productId);
    return this.http.get(`/interestratecharts`, { params: httpParams });
  }

  createRecurringDepositProduct(recurringDepositProduct: any): Observable<any> {
    return this.http.post('/recurringdepositproducts', recurringDepositProduct);
  }

  getRecurringDepositProductAndTemplate(recurringDepositProductId: any) {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/recurringdepositproducts/${recurringDepositProductId}`, { params: httpParams });
  }

  updateRecurringDepositProduct(recurringDepositProductId: any, recurringDepositProduct: any): Observable<any> {
    return this.http.put(`/recurringdepositproducts/${recurringDepositProductId}`, recurringDepositProduct);
  }

  /**
   * @returns {Observable<any>} Collateral data.
   */
  getCollaterals(): Observable<any> {
    return this.http.get('/collateral-management');
  }

  /**
   * @returns {Observable<any>} Collateral Template.
   */
  getCollateralTemplate(): Observable<any> {
    return this.http.get('/collateral-management/template');
  }

  /**
   * @param {string} collateralId Collateral ID of Collateral.
   * @returns {Observable<any>} Collateral.
   */
  getCollateral(collateralId: string, template: boolean = false): Observable<any> {
    const httpParams = new HttpParams().set('template', template.toString());
    return this.http.get(`/collateral-management/${collateralId}`, { params: httpParams });
  }

  /**
   * @param collateralId Collateral Id to be updated.
   * @param collateral  Collateral Data to be updated.
   */
  updateCollateral(collateralId: string, collateral: any): Observable<any> {
    return this.http.put(`/collateral-management/${collateralId}`, collateral);
  }

  /**
   * @param {string} collateralId  Collateral ID of Collateral to be deleted.
   * @returns {Observable<any>}
   */
  deleteCollateral(collateralId: string): Observable<any> {
    return this.http.delete(`/collateral-management/${collateralId}`);
  }

  /**
   * @param {any} collateral Collateral to be created.
   * @returns {Observable<any>}
   */
  createCollateral(collateral: any): Observable<any> {
    return this.http.post('/collateral-management', collateral);
  }

  /**
   * @param {string} product Product type.
   * @returns {Observable<any>}
   */
  getProductDatatables(product: string): Observable<any> {
    const httpParams = new HttpParams().set('apptable', product);
    return this.http.get(`/datatables`, { params: httpParams });
  }

  /**
   * @param {string} productId Product Id.
   * @returns {Observable<any>}
   */
  getProductDatatable(productId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${productId}`, { params: httpParams });
  }

  /**
   * @param {string} productId Product Id.
   * @param {string} datatableName Datatable name
   * @param {any} data Payload.
   * @returns {Observable<any>}
   */
  addProductDatatableEntry(productId: string, datatableName: string, data: any) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.post(`/datatables/${datatableName}/${productId}`, data, { params: httpParams });
  }

  /**
   * @param {string} productId Product Id.
   * @param {string} datatableName Datatable name
   * @param {any} data Payload.
   * @returns {Observable<any>}
   */
  editProductDatatableEntry(productId: string, datatableName: string, data: any) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.put(`/datatables/${datatableName}/${productId}`, data, { params: httpParams });
  }

  /**
   * @param {string} productId Product Id.
   * @param {string} datatableName Datatable name
   * @returns {Observable<any>}
   */
  deleteDatatableContent(productId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.delete(`/datatables/${datatableName}/${productId}`, { params: httpParams });
  }

  /**
   * @returns {Observable<any>} Working Capital Breach Template data.
   */
  getWorkingCapitalBreachTemplate(): Observable<any> {
    return this.http.get('/working-capital/breach/template');
  }

  /**
   * @returns {Observable<any>} Working Capital Breaches data.
   */
  getWorkingCapitalBreaches(): Observable<any> {
    return this.http.get('/working-capital/breach/breaches');
  }

  /**
   * @returns {Observable<any>} Working Capital Breach data.
   */
  getWorkingCapitalBreach(breachId: string): Observable<any> {
    return this.http.get(`/working-capital/breach/breaches/${breachId}`);
  }

  /**
   * @returns {Observable<any>} Working Capital Breach creation.
   */
  createWrokingCapitalBreach(payload: any): Observable<any> {
    return this.http.post(`/working-capital/breach/breaches`, payload);
  }

  /**
   * @returns {Observable<any>} Working Capital Breach update.
   */
  updateWrokingCapitalBreach(breachId: number, payload: any): Observable<any> {
    return this.http.put(`/working-capital/breach/breaches/${breachId}`, payload);
  }

  /**
   * @returns {Observable<any>} Working Capital Breach delete.
   */
  deleteWrokingCapitalBreach(breachId: number): Observable<any> {
    return this.http.delete(`/working-capital/breach/breaches/${breachId}`);
  }

  /**
   * @returns {Observable<any>} Working Capital Near Breaches data.
   */
  getWorkingCapitalNearBreaches(): Observable<any> {
    return this.http.get('/working-capital/near-breach');
  }

  /**
   * @returns {Observable<any>} Working Capital Near Breach data.
   */
  getWorkingCapitalNearBreach(nearBreachId: string): Observable<any> {
    return this.http.get(`/working-capital/near-breach/${nearBreachId}`);
  }

  /**
   * @returns {Observable<any>} Working Capital Near Breach creation.
   */
  createWrokingCapitalNearBreach(payload: any): Observable<any> {
    return this.http.post(`/working-capital/near-breach`, payload);
  }

  /**
   * @returns {Observable<any>} Working Capital Near Breach update.
   */
  updateWrokingCapitalNearBreach(nearBreachId: number, payload: any): Observable<any> {
    return this.http.put(`/working-capital/near-breach/${nearBreachId}`, payload);
  }

  /**
   * @returns {Observable<any>} Working Capital NearBreach delete.
   */
  deleteWrokingCapitalNearBreach(nearBreachId: number): Observable<any> {
    return this.http.delete(`/working-capital/near-breach/${nearBreachId}`);
  }

  /**
   * Loads every page of a list, until as many rows as Fineract counts are loaded.
   * A list without an order, such as the share products, can repeat a row on a later page and so skip
   * another. The pages are then loaded again, and each row is kept once by its ID, until no row is missing
   * or the attempts run out. The total stays the one Fineract counts, so a caller can tell when rows are missing.
   * @param fetchPage Loads the page that starts at an offset, from the server and not the cache when fresh,
   * as a cached page would repeat the rows that are missing.
   * @param pageSize Rows to ask for in each page.
   * @param attempts Most times to load the pages.
   */
  private fetchAllPages<T extends { id?: number | string }>(
    fetchPage: (offset: number, limit: number, fresh: boolean) => Observable<PagedResponse<T>>,
    pageSize = FINERACT_MAX_PAGE_SIZE,
    attempts = FETCH_ALL_PAGES_ATTEMPTS
  ): Observable<{ pageItems: T[]; totalFilteredRecords: number }> {
    const itemsOf = (response: PagedResponse<T>) => (Array.isArray(response?.pageItems) ? response.pageItems : []);
    const totalOf = (response: PagedResponse<T>) =>
      typeof response?.totalFilteredRecords === 'number' ? response.totalFilteredRecords : null;

    /** Loads the pages once, from the first. */
    const loadPages = (fresh: boolean) => {
      const loadPage = (offset: number) =>
        fetchPage(offset, pageSize, fresh).pipe(map((response) => ({ offset, response })));
      return loadPage(0).pipe(
        expand(({ offset, response }) => {
          const items = itemsOf(response);
          const total = totalOf(response);
          const nextOffset = offset + items.length;
          const hasMore = items.length > 0 && (total !== null ? nextOffset < total : items.length >= pageSize);
          return hasMore ? loadPage(nextOffset) : EMPTY;
        })
      );
    };

    return defer(() => {
      const rows = new Map<number | string, T>();
      const rowsWithoutId: T[] = [];
      let total = 0;

      const load = (attempt: number) =>
        loadPages(attempt > 1).pipe(
          tap(({ response }) => {
            total = Math.max(total, totalOf(response) ?? 0);
            for (const item of itemsOf(response)) {
              if (item?.id != null) {
                rows.set(item.id, item);
              } else if (attempt === 1) {
                // A row without an ID cannot be told apart from itself on a later attempt.
                rowsWithoutId.push(item);
              }
            }
          }),
          last(),
          map(() => attempt)
        );
      const loaded = () => rows.size + rowsWithoutId.length;

      return load(1).pipe(
        expand((attempt) => (loaded() < total && attempt < attempts ? load(attempt + 1) : EMPTY)),
        last(),
        map(() => {
          const pageItems = [
            ...rows.values(),
            ...rowsWithoutId
          ];
          return { pageItems, totalFilteredRecords: Math.max(total, pageItems.length) };
        })
      );
    });
  }
}
