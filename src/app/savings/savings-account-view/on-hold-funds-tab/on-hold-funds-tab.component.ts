/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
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
  MatNoDataRow
} from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { Observable, Subject, catchError, map, merge, of, switchMap, tap } from 'rxjs';

/** Custom Imports */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { maskClientName } from 'app/home/dashboard/onboarding-board/onboarding-pipeline.model';
import { OnHoldFundsPage, onHoldFundTypeLabel } from 'app/savings/models/on-hold-fund.model';
import { SavingsService } from 'app/savings/savings.service';
import { YesnoPipe } from 'app/pipes/yesno.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';

const PAGE_SIZE_OPTIONS = [
  10,
  25,
  50
];

const LOAN_READ_PERMISSIONS = [
  'ALL_FUNCTIONS',
  'ALL_FUNCTIONS_READ',
  'READ_LOAN'
];

/**
 * On Hold Funds tab of a savings account: when savings were put on hold or released to guarantee a loan,
 * and for which loan.
 */
@Component({
  selector: 'mifosx-on-hold-funds-tab',
  templateUrl: './on-hold-funds-tab.component.html',
  styleUrls: ['./on-hold-funds-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatPaginator,
    MatProgressBar,
    YesnoPipe,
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
    MatNoDataRow
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OnHoldFundsTabComponent {
  private route = inject(ActivatedRoute);
  private savingsService = inject(SavingsService);

  /** Without this permission the server refuses the loan page, so its account number is shown without a link. */
  readonly canReadLoans = (inject(AuthenticationService).getCredentials()?.permissions ?? []).some((permission) =>
    LOAN_READ_PERMISSIONS.includes(permission)
  );
  readonly typeLabel = onHoldFundTypeLabel;
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  readonly displayedColumns = [
    'date',
    'type',
    'amount',
    'loan',
    'borrower',
    'reversed'
  ];

  readonly currencyCode = signal<string | undefined>(undefined);
  readonly pageIndex = signal(0);
  readonly pageSize = signal(PAGE_SIZE_OPTIONS[0]);
  readonly loading = signal(true);
  /** Null when the last request failed, so an error is not mistaken for an account without holds. */
  readonly page = signal<OnHoldFundsPage | null>(null);
  readonly loadFailed = computed(() => !this.loading() && !this.page());

  private savingsAccountId: string | number;
  private readonly reload$ = new Subject<void>();

  constructor() {
    // The tab is reused when the user goes to another account, so start again from its first page.
    const account$ = this.route.parent.data.pipe(
      tap(({ savingsAccountData }) => {
        this.savingsAccountId = savingsAccountData.id;
        this.currencyCode.set(savingsAccountData.currency?.code);
        this.pageIndex.set(0);
        this.page.set(null);
      })
    );
    merge(account$, this.reload$)
      .pipe(
        tap(() => this.loading.set(true)),
        // switchMap drops the answer to an older request when the user changes the page again before it arrives.
        switchMap(() => this.loadPage()),
        takeUntilDestroyed()
      )
      .subscribe((page) => {
        this.page.set(page);
        this.loading.set(false);
      });
  }

  changePage(event: PageEvent): void {
    // Another page size moves the rows between pages, so start again from the first one.
    this.pageIndex.set(event.pageSize === this.pageSize() ? event.pageIndex : 0);
    this.pageSize.set(event.pageSize);
    this.reload$.next();
  }

  /** Hides the name of the borrower when the deployment hides client data. */
  borrowerName(name?: string): string | undefined {
    return name && environment.complianceHideClientData ? maskClientName(name) : name;
  }

  retry(): void {
    this.reload$.next();
  }

  private loadPage(): Observable<OnHoldFundsPage | null> {
    return this.savingsService.getOnHoldFunds(this.savingsAccountId, this.pageIndex(), this.pageSize()).pipe(
      map((page) => page ?? null),
      catchError(() => of(null))
    );
  }
}
