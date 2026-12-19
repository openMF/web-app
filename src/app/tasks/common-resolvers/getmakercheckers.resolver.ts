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
import { catchError, map, Observable, of } from 'rxjs';

/** Custom Services */
import { CheckerInboxCountService } from '../checker-inbox-count.service';
import type { MakerCheckerRecord } from '../checker-inbox-and-tasks-tabs/checker-inbox/checker-inbox-audit';
import { MakerCheckerReadFailure, makerCheckerReadFailure, TasksService } from '../tasks.service';

/** The initial inbox read, tagged with the session scope it was made for. */
export interface ResolvedMakerCheckers {
  scope: string;
  rows: MakerCheckerRecord[];
  /** Why the read failed; the rows then say nothing about what is pending. */
  failure?: MakerCheckerReadFailure;
}

/**
 * Maker Checker Data data resolver.
 */
@Injectable()
export class GetMakerCheckers {
  private counts = inject(CheckerInboxCountService);
  private tasksService = inject(TasksService);

  /**
   * Returns the maker checker data. A failed read still opens the inbox, which then shows the
   * load error instead of an empty inbox; the error interceptor has already reported it.
   * @returns {Observable<ResolvedMakerCheckers>}
   */
  resolve(): Observable<ResolvedMakerCheckers> {
    const scope = this.counts.scope();
    return this.tasksService.getMakerCheckerData().pipe(
      map((rows: MakerCheckerRecord[]): ResolvedMakerCheckers => ({ scope, rows })),
      catchError((error: unknown) => of({ scope, rows: [], failure: makerCheckerReadFailure(error) }))
    );
  }
}
