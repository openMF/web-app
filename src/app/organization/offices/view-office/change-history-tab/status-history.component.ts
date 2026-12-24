/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ActivatedRoute } from '@angular/router';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap, EMPTY, catchError } from 'rxjs';
import { MatPaginatorModule } from '@angular/material/paginator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { OrganizationService } from '../../../organization.service';
import { branchError, StatusChange, reasonLabel } from '../../branch';

@Component({
  selector: 'mifosx-status-history',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatPaginatorModule
  ],
  templateUrl: './status-history.component.html'
})
export class StatusHistoryComponent {
  readonly reasonLabel = reasonLabel;
  private api = inject(OrganizationService);
  pages = new Subject<number>();
  rows = signal<StatusChange[]>([]);
  total = signal(0);
  error = signal('');
  private id: number;
  private setOffice(value: string) {
    this.id = Number(value);
    this.total.set(0);
    this.pages.next(0);
  }

  constructor() {
    const route = inject(ActivatedRoute);
    this.pages
      .pipe(
        switchMap((page) => {
          this.error.set('');
          this.rows.set([]);
          return this.api.getOfficeStatusHistory(this.id, page * 20).pipe(
            catchError((e) => {
              this.error.set(branchError(e));
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((data) => {
        this.rows.set(data.pageItems);
        this.total.set(data.totalFilteredRecords);
      });
    route.parent.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = params.get('officeId');
      if (id) this.setOffice(id);
    });
  }
}
