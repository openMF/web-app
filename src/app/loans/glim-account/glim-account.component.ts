/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import {
  MatTableDataSource,
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';

import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
import { StatusLookupPipe } from 'app/pipes/status-lookup.pipe';
import { StatusLabelPipe } from 'app/pipes/status-label.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * GSIM Accounts Overview component.
 */
@Component({
  selector: 'mifosx-glim-account',
  templateUrl: './glim-account.component.html',
  styleUrls: ['./glim-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    NgClass,
    StatusLookupPipe,
    StatusLabelPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GlimAccountComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  dialog = inject(MatDialog);

  /** Columns to be displayed in GLIM overview table. */
  displayedColumns: string[] = [
    'loanId',
    'clientId',
    'clientName',
    'loanAccountNumber',
    'clientPrincipalLoan',
    'groupPrincipalLoan',
    'status',
    'actions'
  ];
  /** Data source for charge overview table. */
  dataSource: MatTableDataSource<any>;
  /** Charge Overview data */
  glimOverviewData: any;

  /** Paginator for charge overview table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;

  /**
   * Retrieves the charge overview data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {MatDialog} dialog Dialog reference.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { glimData: any }) => {
      this.glimOverviewData = data.glimData;
    });
  }

  ngOnInit(): void {
    this.setLoanClientChargeOverview();
  }

  /**
   * Set GLIM Overview.
   */
  setLoanClientChargeOverview() {
    this.dataSource = new MatTableDataSource(this.glimOverviewData);
  }

  /**
   * Stops the propagation to view pages.
   * @param $event
   */
  routeEdit($event: MouseEvent) {
    $event.stopPropagation();
  }
}
