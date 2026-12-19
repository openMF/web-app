/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';

/** rxjs Imports */
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

/** Custom Services */
import { OrganizationService } from '../organization.service';

/**
 * Offices data resolver for Manage Employees.
 *
 * The offices are only used to group the employees, so a user who cannot read offices
 * still sees the employees, each grouped under their own office name, without an error alert.
 */
@Injectable()
export class EmployeesOfficesResolver {
  private organizationService = inject(OrganizationService);

  /**
   * Returns the offices data, or an empty list if the offices cannot be retrieved.
   * @returns {Observable<any>}
   */
  resolve(): Observable<any> {
    return this.organizationService.getOffices(true).pipe(catchError(() => of([])));
  }
}
