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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
import { MatTooltip } from '@angular/material/tooltip';
import { MatCard, MatCardContent } from '@angular/material/card';
import { StatusLookupPipe } from '../../pipes/status-lookup.pipe';
import { StatusLabelPipe } from '../../pipes/status-label.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

interface SavingAccount {
  accountNo: string;
  savingsProductName?: string;
  status: {
    code: string;
    value: string;
  };
  summary?: {
    accountBalance: number;
  };
}

interface ChildGsimAccount {
  id: number;
  displayName: string;
  accountNo: string;
  productName: string;
  clientId?: number;
  status: {
    code: string;
    value: string;
    active: boolean;
    submittedAndPendingApproval: boolean;
    approved: boolean;
  };
}

interface GroupData {
  groupName?: string;
}

/**
 * GSIM Accounts Overview component.
 */
@Component({
  selector: 'mifosx-gsim-account',
  templateUrl: './gsim-account.component.html',
  styleUrls: ['./gsim-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    NgClass,
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    MatCard,
    MatCardContent,
    StatusLookupPipe,
    StatusLabelPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GsimAccountComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);

  /** Columns to be displayed in charge overview table. */
  displayedColumns: string[] = [
    'clientDetails',
    'savingsAccount',
    'products',
    'balance',
    'Actions'
  ];
  /** Data source for charge overview table. */
  dataSource: MatTableDataSource<ChildGsimAccount>;
  /** Charge Overview data */
  gsimOverviewData: ChildGsimAccount[];

  savingAccountData: SavingAccount | null = null;

  groupsData: GroupData | null = null;

  groupId: string;

  /** Paginator for charge overview table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;

  /**
   * Retrieves the charge overview data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {MatDialog} dialog Dialog reference.
   */
  constructor() {
    // Get groupId from route params
    this.route.parent?.parent?.params.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.groupId = params['groupId'];
    });

    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { gsimData: any; savingAccountData: any; groupsData: any }) => {
        this.gsimOverviewData = data.gsimData[0].childGSIMAccounts;
        this.savingAccountData = data.savingAccountData;
        this.groupsData = data.groupsData;
      });
  }

  ngOnInit(): void {
    this.setLoanClientChargeOverview();
  }

  /**
   * Set Client Charge Overview.
   */
  setLoanClientChargeOverview() {
    this.dataSource = new MatTableDataSource(this.gsimOverviewData);
    // this.dataSource.paginator = this.paginator;
  }

  /**
   * Stops the propagation to view pages.
   * @param $event Mouse Event
   */
  routeEdit($event: MouseEvent) {
    $event.stopPropagation();
  }

  /**
   * Navigates to the savings account transactions page if the account is active,
   * otherwise navigates to the client detail page.
   * @param row Member account row data
   */
  onRowClick(row: ChildGsimAccount) {
    if (row.status?.active) {
      // Savings accounts only have routes under a client, group or center
      this.router.navigate([
        '/groups',
        this.groupId,
        'savings-accounts',
        row.id,
        'transactions'
      ]);
      return;
    }

    // Prefer explicit clientId if available from API, otherwise parse from displayName format "(clientId) clientName"
    const clientId = row.clientId ?? row.displayName?.match(/^\((\d+)\)/)?.[1];
    if (clientId) {
      this.router.navigate([
        '/clients',
        clientId
      ]);
    } else {
      this.router.navigate([
        '/groups',
        this.groupId
      ]);
    }
  }
}
