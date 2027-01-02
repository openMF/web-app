/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';

/** Custom Imports */
import { OrganizationService } from '../organization.service';
import { ScheduledReport } from './scheduled-report.model';

/** Loads the scheduled report of the `id` in the path. */
export const scheduledReportResolver: ResolveFn<ScheduledReport> = (route) =>
  inject(OrganizationService).getScheduledReport(route.paramMap.get('id')!);
