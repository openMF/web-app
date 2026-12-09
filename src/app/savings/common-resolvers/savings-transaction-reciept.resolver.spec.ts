/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { SavingsTransactionRecieptResolver } from './savings-transaction-reciept.resolver';

describe('SavingsTransactionRecieptResolver', () => {
  let resolver: SavingsTransactionRecieptResolver;
  let reportsService: { getPentahoRunReportData: jest.Mock };
  let settingsService: {
    tenantIdentifier: string | null;
    language: { code?: string } | null;
    dateFormat: string;
  };
  let mockResponse: HttpResponse<ArrayBuffer>;

  beforeEach(() => {
    mockResponse = new HttpResponse({ body: new ArrayBuffer(8), status: 200 });
    reportsService = {
      getPentahoRunReportData: jest.fn(() => of(mockResponse))
    };
    settingsService = {
      tenantIdentifier: 'custom_tenant',
      language: { code: 'es' },
      dateFormat: 'yyyy-MM-dd'
    };

    TestBed.configureTestingModule({
      providers: [
        SavingsTransactionRecieptResolver,
        { provide: ReportsService, useValue: reportsService },
        { provide: SettingsService, useValue: settingsService }
      ]
    });

    resolver = TestBed.inject(SavingsTransactionRecieptResolver);
  });

  const routeWithId = (id?: string) =>
    ({
      paramMap: convertToParamMap(id !== undefined ? { id } : {})
    }) as ActivatedRouteSnapshot;

  it('requests Savings Transaction Receipt using configured tenant, language, and date format', async () => {
    const result = await firstValueFrom(resolver.resolve(routeWithId('456')));

    expect(result).toBe(mockResponse);
    expect(reportsService.getPentahoRunReportData).toHaveBeenCalledWith(
      'Savings Transaction Receipt',
      { 'output-type': 'PDF', R_transactionId: '456' },
      'custom_tenant',
      'es',
      'yyyy-MM-dd'
    );
  });

  it('falls back to environment tenant, default locale, and default date format when settings are missing', async () => {
    settingsService.tenantIdentifier = null;
    settingsService.language = null;
    settingsService.dateFormat = '';

    await firstValueFrom(resolver.resolve(routeWithId('789')));

    expect(reportsService.getPentahoRunReportData).toHaveBeenCalledWith(
      'Savings Transaction Receipt',
      { 'output-type': 'PDF', R_transactionId: '789' },
      environment.fineractPlatformTenantId,
      'en',
      'dd MMMM yyyy'
    );
  });

  it('passes an empty transaction id string when the id route parameter is absent', async () => {
    await firstValueFrom(resolver.resolve(routeWithId()));

    expect(reportsService.getPentahoRunReportData).toHaveBeenCalledWith(
      'Savings Transaction Receipt',
      { 'output-type': 'PDF', R_transactionId: '' },
      'custom_tenant',
      'es',
      'yyyy-MM-dd'
    );
  });
});
