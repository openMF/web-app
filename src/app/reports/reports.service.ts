/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/** Custom Models */
import { ReportParameter } from './common-models/report-parameter.model';
import { SelectOption } from './common-models/select-option.model';
import { ChartData } from './common-models/chart-data.model';

/** Environment Configuration */
import { environment } from '../../environments/environment';

/**
 * Maps legacy UI language tags whose region segment repeats the language code
 * (or uses an incorrect country code) to valid ISO locales accepted by Fineract BIRT reports.
 */
const BIRT_LOCALE_OVERRIDES: Readonly<Record<string, string>> = {
  cs_cs: 'cs_CZ',
  ko_ko: 'ko_KR',
  ne_ne: 'ne_NP',
  sw_sw: 'sw_KE'
};

/**
 * Reports service.
 */
@Injectable({
  providedIn: 'root'
})
export class ReportsService {
  private http = inject(HttpClient);

  /**
   * @returns {Observable<any>} Reports data
   */
  getReports(): Observable<any> {
    return this.http.get('/reports');
  }

  /**
   * @param {string} reportName Report name for which parameters are needed.
   * @returns {Observable<ReportParameter[]>}
   */
  getReportParams(reportName: string): Observable<ReportParameter[]> {
    const httpParams = new HttpParams().set('R_reportListing', `${reportName}`).set('parameterType', 'true');
    return this.http
      .get(`/runreports/FullParameterList`, { params: httpParams })
      .pipe(map((response: unknown) => this.extractRows(response).map((row) => new ReportParameter(row))));
  }

  /**
   * @param {string} inputString URL substring containing object details.
   * @returns {Observable<SelectOption[]>}
   */
  getSelectOptions(inputString: string): Observable<SelectOption[]> {
    const httpParams = new HttpParams().set('parameterType', 'true');
    return this.http
      .get(`/runreports/${inputString}`, { params: httpParams })
      .pipe(map((response: unknown) => this.extractRows(response).map((row) => new SelectOption(row))));
  }

  /**
   * @param {number} reportId Report id for which pentaho parameters are needed.
   * @returns {Observable<any>}
   */
  getPentahoParams(reportId: number): Observable<any> {
    return this.getReportParametersById(reportId);
  }

  /**
   * Run Report Data for Table and SMS.
   * @param {any} reportName report name
   * @param {object} formData Form Data.
   * @returns {Observable<any>}
   */
  getRunReportData(reportName: string, formData: object | null | undefined): Observable<any> {
    const httpParams = this.appendFormParams(new HttpParams(), formData);
    return this.http.get(`/runreports/${reportName}`, { params: httpParams });
  }

  /**
   * Run Report Data for Charts.
   * @param {any} reportName report name
   * @param {object} formData Form Data.
   * @returns {Observable<ChartData>}
   */
  getChartRunReportData(reportName: string, formData: object | null | undefined): Observable<ChartData> {
    const httpParams = this.appendFormParams(new HttpParams(), formData);
    return this.http
      .get(`/runreports/${reportName}`, { params: httpParams })
      .pipe(map((response: unknown) => new ChartData(response)));
  }

  /**
   * Run Report Data for Pentaho.
   * @param {any} reportName report name
   * @param {object} formData Form Data.
   * @returns {Observable<any>}
   */
  getPentahoRunReportData(
    reportName: string,
    formData: object | null | undefined,
    tenantIdentifier: string,
    locale: string,
    dateFormat: string
  ): Observable<any> {
    const httpParams = this.buildBinaryReportParams(formData, tenantIdentifier, locale, dateFormat);
    return this.http.get(`/runreports/${reportName}`, {
      responseType: 'arraybuffer',
      observe: 'response',
      params: httpParams
    });
  }

  /**
   * @param {number} reportId
   * @returns {Observable<any>}
   */
  getBirtParams(reportId: number): Observable<any> {
    return this.getReportParametersById(reportId);
  }

  /**
   * Run Report Data for BIRT.
   * @param {any} reportName
   * @param {object} formData
   * @returns {Observable<any>}
   */
  getBirtRunReportData(
    reportName: string,
    formData: object | null | undefined,
    tenantIdentifier: string,
    locale: string,
    dateFormat: string
  ): Observable<any> {
    let httpParams = this.buildBinaryReportParams(formData, tenantIdentifier, locale, dateFormat);
    // Fineract expects underscore-separated locales for BIRT, even when the UI uses language tags.
    const effectiveLocale = httpParams.get('locale') ?? locale;
    if (effectiveLocale) {
      httpParams = httpParams.set('locale', this.formatBirtLocale(effectiveLocale));
    }
    return this.http.get(`/runreports/${reportName}`, {
      responseType: 'arraybuffer',
      observe: 'response',
      params: httpParams
    });
  }

  private formatBirtLocale(locale: string): string {
    const normalized = locale.trim().replace(/-/g, '_');
    return BIRT_LOCALE_OVERRIDES[normalized.toLowerCase()] ?? normalized;
  }

  private extractRows(response: unknown): unknown[][] {
    const data = (response as { data?: Array<{ row?: unknown[] }> } | null | undefined)?.data;
    if (!Array.isArray(data)) {
      return [];
    }
    return data.map((entry) => entry?.row).filter((row): row is unknown[] => Array.isArray(row));
  }

  private getReportParametersById(reportId: number): Observable<unknown[]> {
    const httpParams = new HttpParams().set('fields', 'reportParameters');
    return this.http.get(`/reports/${reportId}`, { params: httpParams }).pipe(
      map((response: unknown) => {
        const params = (response as { reportParameters?: unknown } | null | undefined)?.reportParameters;
        return Array.isArray(params) ? params : [];
      })
    );
  }

  private appendFormParams(httpParams: HttpParams, formData: object | null | undefined): HttpParams {
    if (!formData || typeof formData !== 'object') {
      return httpParams;
    }
    for (const [
      key,
      value
    ] of Object.entries(formData)) {
      if (value !== null && value !== undefined) {
        httpParams = httpParams.set(key, String(value));
      }
    }
    return httpParams;
  }

  private buildBinaryReportParams(
    formData: object | null | undefined,
    tenantIdentifier: string,
    locale: string,
    dateFormat: string
  ): HttpParams {
    const resolvedTenant = tenantIdentifier || environment.fineractPlatformTenantId || 'default';
    let httpParams = new HttpParams().set('tenantIdentifier', resolvedTenant);
    if (locale !== null && locale !== undefined) {
      httpParams = httpParams.set('locale', String(locale));
    }
    if (dateFormat !== null && dateFormat !== undefined) {
      httpParams = httpParams.set('dateFormat', String(dateFormat));
    }
    return this.appendFormParams(httpParams, formData);
  }
}
