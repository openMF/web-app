/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';

/** Custom Services */
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Export Client Savings Transactions Component
 */
@Component({
  selector: 'mifosx-export-transactions',
  templateUrl: './export-transactions.component.html',
  styleUrls: ['./export-transactions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExportTransactionsComponent implements OnInit {
  private sanitizer = inject(DomSanitizer);
  private reportsService = inject(ReportsService);
  private formBuilder = inject(FormBuilder);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Transactions Report Form */
  transactionsReportForm: any;
  /** substitute for resolver */
  hideOutput = true;
  /** trusted resource url for pentaho output */
  pentahoUrl: any;
  /** Report request that is still waiting for its answer */
  private reportRequest?: Subscription;
  /** Blob url of the report on the page, kept so it can be released */
  private reportUrl?: string;
  /** Savings Account Id */
  savingsAccountId: any;

  /**
   * Fetches savings account data from grandparent's `resolve`
   * @param {DomSanitizer} sanitizer DOM Sanitizer
   * @param {ReportsService} reportsService Reports Service
   * @param {FormBuilder} formBuilder Form Builder
   * @param {Dates} dateUtils Date Utils
   * @param {ActivatedRoute} route Activated Route
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.destroyRef.onDestroy(() => this.releaseReport());
    this.route.parent.parent.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { savingsAccountData: any }) => {
        this.savingsAccountId = data.savingsAccountData.accountNo;
      });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createTransactionsReportForm();
  }

  /**
   * Creates the transactions report form.
   */
  createTransactionsReportForm() {
    this.transactionsReportForm = this.formBuilder.group({
      fromDate: [
        '',
        Validators.required
      ],
      toDate: [
        '',
        Validators.required
      ]
    });
  }

  /**
   * Generates client savings transactions report.
   */
  generate() {
    const data = {
      'output-type': 'PDF',
      R_startDate: this.dateUtils.formatDate(
        this.transactionsReportForm.value.fromDate,
        this.settingsService.dateFormat
      ),
      R_endDate: this.dateUtils.formatDate(this.transactionsReportForm.value.toDate, this.settingsService.dateFormat),
      R_savingsAccountId: this.savingsAccountId
    };
    // Only the newest report counts, so a late answer for older dates cannot replace it.
    this.reportRequest?.unsubscribe();
    this.reportRequest = this.reportsService
      .getPentahoRunReportData(
        'Client Saving Transactions',
        data,
        'default',
        this.settingsService.language.code,
        this.settingsService.dateFormat
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res: any) => {
        const contentType = res.headers.get('Content-Type');
        const file = new Blob([res.body], { type: contentType });
        this.releaseReport();
        this.reportUrl = URL.createObjectURL(file);
        this.pentahoUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.reportUrl);
        this.hideOutput = false;
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Releases the report on the page, because the browser keeps a blob in memory until its url is revoked.
   */
  private releaseReport() {
    if (this.reportUrl) {
      URL.revokeObjectURL(this.reportUrl);
      this.reportUrl = undefined;
    }
  }
}
