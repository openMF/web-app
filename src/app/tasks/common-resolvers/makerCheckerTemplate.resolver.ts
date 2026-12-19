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
import { catchError, Observable, of } from 'rxjs';

/** Custom Services */
import { CheckerSearchTemplate, TasksService } from '../tasks.service';

/**
 * Maker Checker Template resolver.
 */
@Injectable()
export class MakerCheckerTemplate {
  private tasksService = inject(TasksService);

  /**
   * Returns the maker checker template data. Without it the filters offer only "All",
   * which still lists every pending request, so a failure does not block the inbox.
   * @returns {Observable<CheckerSearchTemplate>}
   */
  resolve(): Observable<CheckerSearchTemplate> {
    return this.tasksService.getMakerCheckerTemplate().pipe(catchError(() => of({})));
  }
}
