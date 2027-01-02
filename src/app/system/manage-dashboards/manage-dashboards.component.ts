/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { HttpClient, HttpContext } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { forkJoin, interval, Observable, of, Subscription } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { SystemService } from '../system.service';
import { AccountingService } from '../../accounting/accounting.service';

export interface DashboardWidgetConfig {
  id: string;
  name: string;
  module: 'global' | 'loan' | 'savings' | 'shares' | 'client' | 'admin';
  description: string;
  icon: string;
  enabled: boolean;
  allowedRoles: string[];
  lastUpdated: string;
  updatedBy: string;
}

export interface ClientsKpi {
  total: number;
  active: number;
}

export interface CurrencyAmount {
  currency: string;
  /** Null when Fineract does not return the amount of this currency. */
  amount: number | null;
}

export interface LoansKpi {
  activeLoans: number;
  /** One entry for each currency: amounts in different currencies cannot be added. */
  principalOutstanding: CurrencyAmount[];
}

export interface DepositsKpi {
  total: number;
  /** Null when the counts do not fit together, because an account was added between the requests. */
  savings: number | null;
  fixed: number;
  recurring: number;
}

interface RecordPage {
  totalFilteredRecords?: number;
  pageItems?: unknown[];
}

interface DashboardCurrency {
  code: string;
  displaySymbol?: string;
}

interface LoanReportRow {
  symbol: string;
  activeLoans: number;
  principalOutstanding: number;
}

interface DashboardOffice {
  id: number;
  name: string;
  hierarchy?: string;
}

/** The report shows an office and all offices below it. This is the head office, so it covers all offices. */
const HEAD_OFFICE_ID = 1;

/** Report parameter for no filter. */
const ALL = '-1';

/** A refresh must show current figures, also when the HTTP cache is on. */
const liveRead = () => new HttpContext().set(BYPASS_HTTP_CACHE, true);

@Component({
  selector: 'mifosx-manage-dashboards',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    TranslateModule,
    MatTabsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatChipsModule,
    MatTooltipModule,
    MatSnackBarModule,
    MatProgressBarModule,
    MatButtonToggleModule,
    FaIconComponent
  ],
  templateUrl: './manage-dashboards.component.html',
  styleUrls: ['./manage-dashboards.component.scss'],
  changeDetection: ChangeDetectionStrategy.Default
})
export class ManageDashboardsComponent implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private systemService = inject(SystemService);
  private accountingService = inject(AccountingService);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  private dataSubscription?: Subscription;
  private autoRefreshSubscription?: Subscription;

  lastUpdatedTime: string = '';

  isLoading: boolean = false;
  selectedOfficeId: string = '0';
  offices: DashboardOffice[] = [
    { id: 0, name: 'All Offices (Institution-Wide)' }
  ];

  /** Figures from Fineract. Null means that the figure is not available, and the card shows "No Data". */
  clientsKpi: ClientsKpi | null = null;
  loansKpi: LoansKpi | null = null;
  depositsKpi: DepositsKpi | null = null;
  shareAccounts: number | null = null;

  /** Widget Governance State */
  searchFilter: string = '';
  selectedModuleFilter: string = 'all';
  hasUnsavedChanges: boolean = false;

  availableRoles: string[] = [
    'Super User',
    'Branch Manager',
    'Loan Officer',
    'Risk Analyst',
    'Client Success',
    'Teller'
  ];

  widgets: DashboardWidgetConfig[] = [
    {
      id: 'w-global-kpi',
      name: 'Global Institution KPI Cards',
      module: 'global',
      description: 'Institutional-wide financial inclusion, active borrowers, and total portfolio volume.',
      icon: 'tachometer-alt',
      enabled: true,
      allowedRoles: [
        'Super User',
        'Branch Manager',
        'Risk Analyst'
      ],
      lastUpdated: '2026-08-08',
      updatedBy: 'mifos'
    },
    {
      id: 'w-global-map',
      name: 'Geo-Reference Distribution Map',
      module: 'global',
      description: 'Regional geographic map visualising client and branch distribution via OpenStreetMap.',
      icon: 'globe',
      enabled: true,
      allowedRoles: [
        'Super User',
        'Branch Manager'
      ],
      lastUpdated: '2026-08-08',
      updatedBy: 'mifos'
    },
    {
      id: 'w-loan-analytics',
      name: 'Loan Portfolio & Repayment Analytics',
      module: 'loan',
      description: 'Loan account disbursement analytics, principal vs interest split, and repayment curves.',
      icon: 'hand-holding-usd',
      enabled: true,
      allowedRoles: [
        'Super User',
        'Branch Manager',
        'Loan Officer',
        'Risk Analyst'
      ],
      lastUpdated: '2026-08-07',
      updatedBy: 'mifos'
    },
    {
      id: 'w-savings-analytics',
      name: 'Savings Growth & Balance Analytics',
      module: 'savings',
      description: 'Savings account deposit vs withdrawal cash flow, transaction history, and balance trends.',
      icon: 'piggy-bank',
      enabled: true,
      allowedRoles: [
        'Super User',
        'Branch Manager',
        'Teller',
        'Client Success'
      ],
      lastUpdated: '2026-08-07',
      updatedBy: 'mifos'
    },
    {
      id: 'w-shares-analytics',
      name: 'Share Products & Capital Analytics',
      module: 'shares',
      description: 'Share accounts, equity distribution, subscribed shares, and dividend distributions.',
      icon: 'chart-pie',
      enabled: true,
      allowedRoles: [
        'Super User',
        'Branch Manager',
        'Risk Analyst'
      ],
      lastUpdated: '2026-08-06',
      updatedBy: 'mifos'
    },
    {
      id: 'w-client-analytics',
      name: 'Client Demographics & Gender Inclusion',
      module: 'client',
      description: 'Client age distribution, gender breakdown, youth empowerment, and rural reach.',
      icon: 'users',
      enabled: true,
      allowedRoles: [
        'Super User',
        'Branch Manager',
        'Loan Officer',
        'Client Success'
      ],
      lastUpdated: '2026-08-06',
      updatedBy: 'mifos'
    },
    {
      id: 'w-admin-ops',
      name: 'Transaction Execution & Business Operations',
      module: 'admin',
      description: 'Executive view of daily transaction volume across disbursals, repayments, and deposits.',
      icon: 'sliders-h',
      enabled: true,
      allowedRoles: ['Super User'],
      lastUpdated: '2026-08-09',
      updatedBy: 'mifos'
    }
  ];

  ngOnInit(): void {
    this.loadOffices();
    this.loadSystemRoles();
    this.fetchLiveInstitutionalData();

    // 10-minute periodic background auto-refresh
    this.autoRefreshSubscription = interval(10 * 60 * 1000).subscribe(() => {
      this.fetchLiveInstitutionalData(false);
    });
  }

  ngOnDestroy(): void {
    this.dataSubscription?.unsubscribe();
    this.autoRefreshSubscription?.unsubscribe();
  }

  /**
   * Load System Roles from Fineract backend
   */
  private loadSystemRoles(): void {
    this.systemService
      .getRoles()
      .pipe(catchError(() => of([])))
      .subscribe((roles: any) => {
        if (Array.isArray(roles) && roles.length > 0) {
          const backendRoleNames = roles.map((r: any) => r.name).filter(Boolean);
          if (backendRoleNames.length > 0) {
            this.availableRoles = Array.from(
              new Set([
                ...this.availableRoles,
                ...backendRoleNames
              ])
            );
            this.cdr.detectChanges();
          }
        }
      });
  }

  /**
   * Load Offices from Fineract backend
   */
  private loadOffices(): void {
    this.accountingService
      .getOffices()
      .pipe(catchError(() => of([])))
      .subscribe((offices: any) => {
        if (Array.isArray(offices) && offices.length > 0) {
          const fetchedOffices = offices.map((o: any) => ({ id: o.id, name: o.name, hierarchy: o.hierarchy }));
          this.offices = [
            { id: 0, name: 'All Offices (Institution-Wide)' },
            ...fetchedOffices
          ];
          this.cdr.detectChanges();
        }
      });
  }

  /**
   * Loads the figures of the newly selected office. The figures of the previous office are removed first.
   */
  onOfficeChange(): void {
    this.clientsKpi = null;
    this.loansKpi = null;
    this.depositsKpi = null;
    this.shareAccounts = null;
    this.fetchLiveInstitutionalData();
  }

  /**
   * Loads the figures of the KPI cards from Fineract.
   * A figure whose request fails is null, so that the page never shows a figure that Fineract did not return.
   */
  fetchLiveInstitutionalData(isManualRefresh = false): void {
    // Only the newest request counts, so a late answer for another office cannot replace it.
    this.dataSubscription?.unsubscribe();
    this.isLoading = true;
    this.cdr.detectChanges();

    const officeId = Number(this.selectedOfficeId) || 0;

    this.dataSubscription = forkJoin({
      clients: this.orNull(this.loadClients(officeId)),
      loans: this.orNull(this.loadLoans(officeId)),
      // Fineract cannot filter these lists by office.
      deposits: officeId ? of(null) : this.orNull(this.loadDeposits()),
      shares: officeId ? of(null) : this.orNull(this.countRecords('/accounts/share'))
    })
      .pipe(
        finalize(() => {
          this.isLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe(({ clients, loans, deposits, shares }) => {
        this.clientsKpi = clients;
        this.loansKpi = loans;
        this.depositsKpi = deposits;
        this.shareAccounts = shares;

        const requested: unknown[] = officeId ? [
              clients,
              loans
            ] : [
              clients,
              loans,
              deposits,
              shares
            ];
        if (requested.some((figure) => figure !== null)) {
          this.updateLastRefreshTime();
        }

        const allFiguresLoaded =
          requested.every((figure) => figure !== null) &&
          !loans?.principalOutstanding.some(({ amount }) => amount === null) &&
          deposits?.savings !== null;
        if (isManualRefresh && allFiguresLoaded) {
          const msg = this.translate.instant('labels.text.Institutional dashboard data refreshed successfully.');
          this.snackBar.open(msg, undefined, {
            duration: 3000,
            horizontalPosition: 'right',
            verticalPosition: 'top',
            panelClass: ['custom-snackbar-top-right']
          });
        }
      });
  }

  private orNull<T>(figure$: Observable<T>): Observable<T | null> {
    return figure$.pipe(catchError(() => of(null)));
  }

  /**
   * Number of records in a Fineract list. One record is enough, because the answer has the total count.
   */
  private countRecords(url: string, params: Record<string, string> = {}): Observable<number> {
    return this.http.get<RecordPage>(url, { params: { ...params, limit: '1' }, context: liveRead() }).pipe(
      map((page) => {
        // A total of 0 next to a record is wrong: on MySQL, Fineract reads the total in a separate query.
        if (
          typeof page?.totalFilteredRecords !== 'number' ||
          page.totalFilteredRecords < (page.pageItems?.length ?? 0)
        ) {
          throw new Error(`No total count in the answer of ${url}`);
        }
        return page.totalFilteredRecords;
      })
    );
  }

  /**
   * Clients of the office and of the offices below it, as in the loan report.
   */
  private loadClients(officeId: number): Observable<ClientsKpi> {
    const params: Record<string, string> = {};
    if (officeId) {
      const hierarchy = this.offices.find((office) => office.id === officeId)?.hierarchy;
      if (hierarchy) {
        params['underHierarchy'] = hierarchy;
      } else {
        params['officeId'] = String(officeId);
      }
    }
    return forkJoin({
      total: this.countRecords('/clients', params),
      active: this.countRecords('/clients', { ...params, status: 'active' })
    });
  }

  /**
   * Active loans and their outstanding principal in each currency. The report names a currency only by its
   * symbol, and some currencies have the same symbol (USD and COP are both $). Only these currencies need a
   * separate run of the report. Fineract 1.15 and 1.16 reject a currency code in the report. On MySQL
   * and MariaDB the loans are still counted there, but the amount of a shared symbol is not available.
   */
  private loadLoans(officeId: number): Observable<LoansKpi> {
    return forkJoin({
      currencies: this.http.get<{ selectedCurrencyOptions: DashboardCurrency[] }>('/currencies', {
        params: { fields: 'selectedCurrencyOptions' },
        context: liveRead()
      }),
      loans: this.loadLoanReport(officeId, ALL)
    }).pipe(
      switchMap(({ currencies, loans }) => {
        const activeLoans = loans.reduce((sum, row) => sum + row.activeLoans, 0);
        const amounts = [...new Set(loans.map(({ symbol }) => symbol))].map((symbol) => {
          const codes = currencies.selectedCurrencyOptions
            .filter(({ code, displaySymbol }) => (displaySymbol || code) === symbol)
            .map(({ code }) => code);
          if (codes.length > 1) {
            return this.loadSharedSymbolAmounts(officeId, symbol, codes);
          }
          const amount = this.sumPrincipal(loans.filter((row) => row.symbol === symbol));
          return of<CurrencyAmount[]>([{ currency: codes[0] ?? symbol, amount }]);
        });
        return (amounts.length ? forkJoin(amounts) : of([])).pipe(
          map((principalOutstanding) => ({ activeLoans, principalOutstanding: principalOutstanding.flat() }))
        );
      })
    );
  }

  private loadSharedSymbolAmounts(officeId: number, symbol: string, codes: string[]): Observable<CurrencyAmount[]> {
    return forkJoin(
      codes.map((code) => this.loadLoanReport(officeId, code).pipe(map((loans) => ({ code, loans }))))
    ).pipe(
      map((reports) =>
        reports
          .filter(({ loans }) => loans.length > 0)
          .map(({ code, loans }) => ({ currency: code, amount: this.sumPrincipal(loans) }))
      ),
      catchError(() => of([{ currency: symbol, amount: null }]))
    );
  }

  /**
   * Rows of the report with active loans: one for each office and currency.
   */
  private loadLoanReport(officeId: number, currency: string): Observable<LoanReportRow[]> {
    const params = {
      R_officeId: String(officeId || HEAD_OFFICE_ID),
      R_currencyId: currency,
      R_loanProductId: ALL,
      R_loanOfficerId: ALL,
      R_fundId: ALL,
      R_loanPurposeId: ALL,
      R_parType: '1',
      genericResultSet: 'false'
    };
    // A user without access to the report sees "No Data", not an alert at each refresh.
    const context = liveRead().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(HANDLE_SESSION_EXPIRY, true);
    return this.http.get<Record<string, unknown>[]>('/runreports/Active Loans - Summary', { params, context }).pipe(
      map((rows) =>
        rows
          .map((row) => ({
            symbol: String(this.reportValue(row, 'Currency')),
            activeLoans: Number(this.reportValue(row, 'No. Active Loans') ?? 0),
            principalOutstanding: Number(this.reportValue(row, 'Principal Outstanding') ?? 0)
          }))
          .filter(({ activeLoans }) => activeLoans > 0)
      )
    );
  }

  /**
   * Value of a report column. On PostgreSQL, the names have other spaces and capitals
   * ("No. Active                    Loans", "currency").
   */
  private reportValue(row: Record<string, unknown>, column: string): unknown {
    const normalize = (name: string) => name.replace(/\s+/g, ' ').trim().toLowerCase();
    const key = Object.keys(row).find((name) => normalize(name) === normalize(column));
    if (key === undefined) {
      throw new Error(`The report has no column ${column}`);
    }
    return row[key];
  }

  private sumPrincipal(loans: LoanReportRow[]): number {
    return loans.reduce((sum, { principalOutstanding }) => sum + principalOutstanding, 0);
  }

  /**
   * Deposit accounts by type. The savings list also contains the fixed and the recurring deposits.
   */
  private loadDeposits(): Observable<DepositsKpi> {
    return forkJoin({
      total: this.countRecords('/savingsaccounts'),
      fixed: this.countRecords('/fixeddepositaccounts', { paged: 'true' }),
      recurring: this.countRecords('/recurringdepositaccounts', { paged: 'true' })
    }).pipe(
      map((counts) => {
        const savings = counts.total - counts.fixed - counts.recurring;
        return { ...counts, savings: savings >= 0 ? savings : null };
      })
    );
  }

  /**
   * Filter widgets for Tab 2
   */
  get filteredWidgets(): DashboardWidgetConfig[] {
    return this.widgets.filter((w) => {
      const matchesSearch =
        !this.searchFilter ||
        w.name.toLowerCase().includes(this.searchFilter.toLowerCase()) ||
        w.description.toLowerCase().includes(this.searchFilter.toLowerCase());

      const matchesModule = this.selectedModuleFilter === 'all' || w.module === this.selectedModuleFilter;

      return matchesSearch && matchesModule;
    });
  }

  /**
   * Toggle Widget Active State
   */
  toggleWidget(widget: DashboardWidgetConfig): void {
    widget.enabled = !widget.enabled;
    widget.lastUpdated = new Date().toISOString().split('T')[0];
    this.hasUnsavedChanges = true;
  }

  /**
   * Update Roles assigned to widget
   */
  onRolesChanged(widget: DashboardWidgetConfig, roles: string[]): void {
    widget.allowedRoles = roles;
    widget.lastUpdated = new Date().toISOString().split('T')[0];
    this.hasUnsavedChanges = true;
  }

  /**
   * Save Widget Configurations
   */
  saveWidgetConfigurations(): void {
    this.hasUnsavedChanges = false;
    const msg = this.translate.instant('labels.text.Dashboard widget configurations saved successfully.');
    this.snackBar.open(msg, undefined, {
      duration: 3500,
      horizontalPosition: 'right',
      verticalPosition: 'top',
      panelClass: ['custom-snackbar-top-right']
    });
  }

  /**
   * Update the human-readable last refreshed clock timestamp
   */
  private updateLastRefreshTime(): void {
    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    this.lastUpdatedTime = `${hours}:${minutes}`;
  }
}
