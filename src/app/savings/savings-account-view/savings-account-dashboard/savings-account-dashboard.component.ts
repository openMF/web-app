/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ChangeDetectorRef,
  ViewChild,
  ElementRef,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { MatCard, MatCardHeader, MatCardContent, MatCardTitle } from '@angular/material/card';
import { MatTooltip } from '@angular/material/tooltip';
import { Chart, registerables } from 'chart.js';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { SavingsService } from 'app/savings/savings.service';
import { SavingsAccountTransaction } from 'app/savings/models/savings-account-transaction.model';
import { EMPTY, Observable, Subject } from 'rxjs';
import { catchError, startWith, switchMap, tap } from 'rxjs/operators';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

Chart.register(...registerables);

/** How many of the latest transactions the balance trend shows. */
const BALANCE_TREND_TRANSACTIONS = 100;

/**
 * Savings Account Dashboard Component
 * Displays graphical analysis and metrics for a specific savings account
 */
@Component({
  selector: 'mifosx-savings-account-dashboard',
  standalone: true,
  templateUrl: './savings-account-dashboard.component.html',
  styleUrls: ['./savings-account-dashboard.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatCard,
    MatCardHeader,
    MatCardContent,
    MatCardTitle,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsAccountDashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private translate = inject(TranslateService);
  private themingService = inject(ThemingService);
  private savingsService = inject(SavingsService);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('balanceTrendChart', { static: false }) balanceTrendChartCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('txnSplitChart', { static: false }) txnSplitChartCanvas!: ElementRef<HTMLCanvasElement>;

  balanceTrendChartType: 'line' | 'bar' = 'line';
  txnSplitChartType: 'doughnut' | 'pie' = 'doughnut';

  private balanceTrendChart: any = null;
  private txnSplitChart: any = null;
  private isViewInitialized = false;
  private themeRedrawTimer: any = null;

  /** Savings data */
  savingsAccountData: any;

  /** Metrics */
  currentBalance: number = 0;
  availableBalance: number = 0;
  totalDeposits: number = 0;
  totalWithdrawals: number = 0;
  interestEarned: number = 0;
  currencyCode: string = '';
  currencySymbol: string = '';
  accountNo: string = '';
  productName: string = '';
  activatedOn: string = '';
  interestRate: number = 0;

  /** Recent transactions */
  recentTransactions: any[] = [];

  /** Balance trend data */
  balanceDates: string[] = [];
  balanceValues: number[] = [];
  /** Tells an account without transactions apart from transactions that are loading or could not be loaded. */
  trendStatus: 'loading' | 'loaded' | 'failed' = 'loading';
  private readonly retryTrend$ = new Subject<void>();

  ngOnInit(): void {
    this.route.parent?.data
      .pipe(
        switchMap((data: { savingsAccountData: any }) => {
          if (!data.savingsAccountData) {
            return EMPTY;
          }
          this.savingsAccountData = data.savingsAccountData;
          this.calculateMetrics();
          if (this.isViewInitialized) {
            this.createTxnSplitChart();
          }
          // Do not leave the trend of another account if the request fails.
          this.processTransactions([], false);
          if (this.isViewInitialized) {
            this.createBalanceTrendChart();
          }
          return this.retryTrend$.pipe(
            startWith(undefined),
            switchMap(() => this.loadLatestTransactions())
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isViewInitialized && this.savingsAccountData) {
        this.createBalanceTrendChart();
        this.createTxnSplitChart();
      }
    });

    this.themingService.theme.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isViewInitialized && this.savingsAccountData) {
        if (this.themeRedrawTimer) {
          clearTimeout(this.themeRedrawTimer);
        }
        this.themeRedrawTimer = setTimeout(() => {
          this.themeRedrawTimer = null;
          this.createBalanceTrendChart();
          this.createTxnSplitChart();
        }, 50);
      }
    });
  }

  ngAfterViewInit(): void {
    this.isViewInitialized = true;
    if (this.savingsAccountData) {
      this.createBalanceTrendChart();
      this.createTxnSplitChart();
    }
  }

  calculateMetrics(): void {
    if (!this.savingsAccountData) return;

    const summary = this.savingsAccountData.summary || {};
    this.currentBalance = summary.accountBalance || 0;
    // availableBalance is 0 when all of the money is on hold. Fall back only when it is missing.
    this.availableBalance = summary.availableBalance ?? summary.accountBalance ?? 0;
    this.totalDeposits = summary.totalDeposits || 0;
    this.totalWithdrawals = summary.totalWithdrawals || 0;
    this.interestEarned = summary.totalInterestEarned || 0;
    this.currencyCode = this.savingsAccountData.currency?.code || 'USD';
    this.currencySymbol = this.savingsAccountData.currency?.displaySymbol || '$';
    this.accountNo = this.savingsAccountData.accountNo || '';
    this.productName = this.savingsAccountData.savingsProductName || '';
    this.interestRate = this.savingsAccountData.nominalAnnualInterestRate || 0;

    const timeline = this.savingsAccountData.timeline;
    if (timeline?.activatedOnDate) {
      const d = timeline.activatedOnDate;
      if (Array.isArray(d) && d.length >= 3) {
        this.activatedOn = `${d[2]}/${d[1]}/${d[0]}`;
      }
    }
  }

  retryTrend(): void {
    this.retryTrend$.next();
  }

  /** Loads the latest transactions, newest first, and draws the balance trend from them. */
  private loadLatestTransactions(): Observable<unknown> {
    this.trendStatus = 'loading';
    this.cdr.markForCheck();
    return this.savingsService
      .searchSavingsTransactions(this.savingsAccountData.id, { pageIndex: 0, pageSize: BALANCE_TREND_TRANSACTIONS })
      .pipe(
        tap((page) => {
          this.trendStatus = 'loaded';
          this.processTransactions(page.content, page.total > page.content.length);
          if (this.isViewInitialized) {
            this.createBalanceTrendChart();
          }
          this.cdr.markForCheck();
        }),
        // ErrorHandlerInterceptor already alerts the user. The metrics do not need the transactions.
        catchError(() => {
          this.trendStatus = 'failed';
          this.cdr.markForCheck();
          return EMPTY;
        })
      );
  }

  /**
   * @param transactions Latest transactions, newest first.
   * @param hasOlder Whether the account has transactions before these, so the trend does not start at zero.
   */
  processTransactions(transactions: SavingsAccountTransaction[], hasOlder: boolean): void {
    // Recent transactions (last 8)
    this.recentTransactions = transactions.slice(0, 8);

    this.balanceDates = [];
    this.balanceValues = [];

    // Fineract sends 0 as the running balance of an undone transaction.
    const balanceRows = transactions.filter((txn) => !txn.reversed);

    // Prepend activation date with 0 balance to draw a trend line if transactions exist
    if (balanceRows.length > 0 && !hasOlder) {
      const timeline = this.savingsAccountData?.timeline;
      if (timeline?.activatedOnDate) {
        const d = timeline.activatedOnDate;
        if (Array.isArray(d) && d.length >= 3) {
          this.balanceDates.push(`${d[2]}/${d[1]}`);
          this.balanceValues.push(0);
        }
      }
    }

    // Balance trend — walk transactions in chronological order
    const chronological = [...balanceRows].reverse();
    chronological.forEach((txn: any) => {
      if (txn.date && txn.runningBalance !== undefined) {
        const date = txn.date;
        let dateStr = '';
        if (Array.isArray(date) && date.length >= 3) {
          dateStr = `${date[2]}/${date[1]}`;
        } else {
          dateStr = String(date);
        }
        this.balanceDates.push(dateStr);
        this.balanceValues.push(txn.runningBalance);
      }
    });
  }

  getTransactionTypeLabel(txn: any): string {
    if (!txn?.transactionType) return '';
    return txn.transactionType.value || '';
  }

  isDebit(txn: any): boolean {
    if (!txn?.transactionType) return false;
    return (
      txn.transactionType.withdrawal === true ||
      txn.transactionType.feeDeduction === true ||
      txn.transactionType.overdraftInterest === true ||
      txn.transactionType.withholdTax === true
    );
  }

  formatTxnDate(txn: any): string {
    if (!txn?.date) return '';
    const d = txn.date;
    if (Array.isArray(d) && d.length >= 3) {
      const months = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec'
      ];
      return `${d[2]} ${months[d[1] - 1]} ${d[0]}`;
    }
    return String(d);
  }

  changeBalanceTrendChartType(type: 'line' | 'bar'): void {
    if (this.balanceTrendChartType === type) return;
    this.balanceTrendChartType = type;
    this.createBalanceTrendChart();
  }

  changeTxnSplitChartType(type: 'doughnut' | 'pie'): void {
    if (this.txnSplitChartType === type) return;
    this.txnSplitChartType = type;
    this.createTxnSplitChart();
  }

  createBalanceTrendChart(): void {
    if (!this.balanceTrendChartCanvas) return;

    if (this.balanceTrendChart) {
      this.balanceTrendChart.destroy();
    }

    const canvas = this.balanceTrendChartCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = document.body.classList.contains('dark-theme');
    const isBar = this.balanceTrendChartType === 'bar';

    // Create gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, 250);
    gradient.addColorStop(0, isDark ? 'rgba(59, 130, 246, 0.35)' : 'rgba(37, 99, 235, 0.22)');
    gradient.addColorStop(1, 'rgba(37, 99, 235, 0.00)');

    this.balanceTrendChart = new Chart(ctx, {
      type: isBar ? 'bar' : 'line',
      data: {
        labels: this.balanceDates,
        datasets: [
          {
            label: this.translate.instant('labels.inputs.Balance') || 'Balance',
            data: this.balanceValues,
            backgroundColor: isBar ? '#2563eb' : gradient,
            borderColor: isDark ? '#3b82f6' : '#2563eb',
            borderWidth: isBar ? 0 : 3,
            borderRadius: isBar ? 4 : 0,
            fill: !isBar,
            tension: 0.4,
            pointRadius: isBar || this.balanceValues.length > 20 ? 0 : 5,
            pointHoverRadius: 7,
            pointBackgroundColor: isDark ? '#3b82f6' : '#2563eb',
            pointBorderColor: isDark ? '#1e2124' : '#ffffff',
            pointBorderWidth: 2,
            pointHoverBorderColor: isDark ? '#1e2124' : '#ffffff',
            pointHoverBorderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(15, 23, 42, 0.9)',
            padding: 12,
            titleFont: { size: 13, weight: 'bold' },
            bodyFont: { size: 12 },
            callbacks: {
              label: (context: any) => {
                const value = context.parsed.y || 0;
                return `${this.currencySymbol}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: isDark ? '#94a3b8' : '#64748b',
              font: { size: 10, weight: '500' },
              maxRotation: 0,
              minRotation: 0,
              autoSkip: true,
              maxTicksLimit: 8
            }
          },
          y: {
            beginAtZero: true,
            grid: {
              color: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
              drawBorder: false,
              borderDash: [
                4,
                4
              ]
            },
            ticks: {
              color: isDark ? '#94a3b8' : '#64748b',
              font: { size: 10, weight: '500' },
              callback: (value: any) => {
                return `${this.currencySymbol}${Number(value).toLocaleString()}`;
              }
            }
          }
        }
      }
    });
  }

  createTxnSplitChart(): void {
    if (!this.txnSplitChartCanvas) return;

    if (this.txnSplitChart) {
      this.txnSplitChart.destroy();
    }

    const canvas = this.txnSplitChartCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = document.body.classList.contains('dark-theme');
    const isPie = this.txnSplitChartType === 'pie';

    const depositLabel = this.translate.instant('labels.inputs.Total Deposits') || 'Deposits';
    const withdrawalLabel = this.translate.instant('labels.inputs.Total Withdrawals') || 'Withdrawals';
    const interestLabel = this.translate.instant('labels.inputs.Interest Earned') || 'Interest Earned';

    this.txnSplitChart = new Chart(ctx, {
      type: isPie ? 'pie' : 'doughnut',
      data: {
        labels: [
          depositLabel,
          withdrawalLabel,
          interestLabel
        ],
        datasets: [
          {
            data: [
              this.totalDeposits,
              this.totalWithdrawals,
              this.interestEarned
            ],
            backgroundColor: [
              '#2563eb',
              '#f43f5e',
              '#8b5cf6'
            ],
            borderWidth: isPie ? 0 : 4,
            borderColor: isDark ? '#1e2124' : '#ffffff',
            borderRadius: isPie ? 0 : 6,
            hoverBorderWidth: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: isPie ? 0 : '65%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              padding: 20,
              font: { size: 11, weight: '500' },
              color: isDark ? '#e2e8f0' : '#64748b',
              usePointStyle: true,
              pointStyle: 'circle',
              generateLabels: (chart: any) => {
                const data = chart.data;
                if (data.labels.length && data.datasets.length) {
                  return data.labels.map((label: string, i: number) => {
                    const value = data.datasets[0].data[i];
                    return {
                      text: `${label}: ${this.currencySymbol}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      fillStyle: data.datasets[0].backgroundColor[i],
                      fontColor: isDark ? '#e2e8f0' : '#64748b',
                      hidden: false,
                      index: i
                    };
                  });
                }
                return [];
              }
            }
          },
          tooltip: {
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(15, 23, 42, 0.9)',
            padding: 12,
            titleFont: { size: 14, weight: 'bold' },
            bodyFont: { size: 13 },
            callbacks: {
              label: (context: any) => {
                const label = context.label || '';
                const value = context.parsed || 0;
                return `${label}: ${this.currencySymbol}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
              }
            }
          }
        }
      },
      plugins: isPie
        ? []
        : [
            {
              id: 'centerText',
              beforeDraw: (chart: any) => {
                const { ctx: c, chartArea } = chart;
                if (!chartArea) return;
                const width = chartArea.right - chartArea.left;
                const height = chartArea.bottom - chartArea.top;
                c.restore();

                const valFontSize = Math.round(height * 0.11);
                c.font = `600 ${valFontSize}px 'DM Sans', sans-serif`;
                c.textBaseline = 'bottom';
                c.textAlign = 'center';
                const text = `${this.currencySymbol}${this.currentBalance.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
                const textX = chartArea.left + width / 2;
                const textY = chartArea.top + height / 2;
                c.fillStyle = isDark ? '#ffffff' : '#0f172a';
                c.fillText(text, textX, textY - 2);

                const labelFontSize = Math.round(height * 0.05);
                c.font = `700 ${labelFontSize}px 'DM Sans', sans-serif`;
                c.textBaseline = 'top';
                c.fillStyle = isDark ? '#94a3b8' : '#64748b';
                const netBalanceLabel = (
                  this.translate.instant('labels.heading.Net Balance') || 'NET BALANCE'
                ).toUpperCase();
                c.fillText(netBalanceLabel, textX, textY + 8);

                c.save();
              }
            }
          ]
    });
  }

  ngOnDestroy(): void {
    if (this.themeRedrawTimer) {
      clearTimeout(this.themeRedrawTimer);
      this.themeRedrawTimer = null;
    }
    if (this.balanceTrendChart) {
      this.balanceTrendChart.destroy();
      this.balanceTrendChart = null;
    }
    if (this.txnSplitChart) {
      this.txnSplitChart.destroy();
      this.txnSplitChart = null;
    }
  }
}
