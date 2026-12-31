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
import { Observable } from 'rxjs';

/** Custom Services */
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';

/**
 * Savings Transaction Reciept resolver.
 */
@Injectable()
export class SavingsTransactionRecieptResolver {
  private reportsService = inject(ReportsService);
  private settingsService = inject(SettingsService);

  /**
   * Returns the Savings Transaction Reciept
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<unknown>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<unknown> {
    const transactionId = route.paramMap.get('id') ?? '';
    const data = {
      'output-type': 'PDF',
      R_transactionId: transactionId
    };
    const tenantIdentifier = this.settingsService.tenantIdentifier || environment.fineractPlatformTenantId;
    const locale = this.settingsService.language?.code || 'en';
    const dateFormat = this.settingsService.dateFormat || 'dd MMMM yyyy';
    return this.reportsService.getPentahoRunReportData(
      'Savings Transaction Receipt',
      data,
      tenantIdentifier,
      locale,
      dateFormat
    );
  }
}
