/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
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
import { ProductsService } from 'app/products/products.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-view-dividend',
  templateUrl: './view-dividend.component.html',
  styleUrls: ['./view-dividend.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewDividendComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private productsService = inject(ProductsService);
  private router = inject(Router);

  dividendData: any;
  status: any;
  isdividendPosted = false;

  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;
  displayedColumns: string[] = [
    'clientName',
    'shareAccount',
    'dividendAmount',
    'status'
  ];
  dataSource: MatTableDataSource<any>;

  constructor() {
    this.route.data.subscribe((data: { dividendData: any }) => {
      this.dividendData = data.dividendData;
    });
    this.status = this.route.snapshot.queryParams['status'];
    if (this.status && (this.status === 'Dividend Approved' || this.status === 'Dividend Posted')) {
      this.isdividendPosted = true;
    }
  }

  ngOnInit() {
    this.dataSource = new MatTableDataSource(this.dividendData?.pageItems ?? []);
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (dividend: any, property: string) => {
      switch (property) {
        case 'clientName':
          return (dividend.accountData?.clientName ?? '').toLowerCase();
        case 'shareAccount':
          return dividend.accountData?.accountNo ?? '';
        case 'dividendAmount':
          return Number(dividend.amount ?? 0);
        case 'status':
          return (dividend.status?.value ?? '').toLowerCase();
        default:
          return dividend[property];
      }
    };
    this.dataSource.filterPredicate = (dividend: any, filter: string) => {
      const normalized = filter.trim().toLowerCase();
      return (
        (dividend.accountData?.clientName ?? '').toLowerCase().includes(normalized) ||
        (dividend.accountData?.accountNo ?? '').toLowerCase().includes(normalized) ||
        String(dividend.amount ?? '')
          .toLowerCase()
          .includes(normalized) ||
        (dividend.status?.value ?? '').toLowerCase().includes(normalized)
      );
    };
  }

  postDividends() {
    const shareProductId = this.route.parent.parent.snapshot.paramMap.get('productId');
    const dividendId = this.route.snapshot.paramMap.get('dividendId');
    this.productsService
      .approveDividend(shareProductId, dividendId, { productId: shareProductId, dividendId: dividendId })
      .subscribe(() => {
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }

  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }
}
