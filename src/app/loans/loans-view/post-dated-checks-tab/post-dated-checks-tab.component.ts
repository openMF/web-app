/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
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
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { Observable, Subject, catchError, map, of, switchMap } from 'rxjs';

/** Custom Imports */
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  PostDatedCheckDialogComponent,
  PostDatedCheckDialogData,
  PostDatedCheckDialogMode
} from 'app/loans/custom-dialog/post-dated-check-dialog/post-dated-check-dialog.component';
import {
  PostDatedCheck,
  PostDatedCheckRequest,
  PostDatedCheckUpdate,
  isPostDatedCheckOpen,
  paidInstallmentNumbers,
  postDatedCheckStatusKey,
  sortPostDatedChecks
} from 'app/loans/models/post-dated-check.model';

/**
 * Post-Dated Checks tab of the loan account view: the checks recorded at disbursement,
 * one per installment, with actions to edit, bounce and delete them.
 */
@Component({
  selector: 'mifosx-post-dated-checks-tab',
  templateUrl: './post-dated-checks-tab.component.html',
  styleUrls: ['./post-dated-checks-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTooltip,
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
    MatNoDataRow,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PostDatedChecksTabComponent {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);
  private translateService = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  readonly statusKey = postDatedCheckStatusKey;

  /** Loan account details, resolved by the parent loan view. */
  loanDetails: any = {};
  checks: PostDatedCheck[] = [];
  /** Set when the checks could not be read, so the list is not mistaken for a loan without checks. */
  loadFailed = false;
  /** Installments the repayment schedule shows as paid off; their checks are no longer changed. */
  private paidInstallments = new Set<number>();
  /** Each request re-reads the checks; a newer request cancels the read still pending. */
  private readonly refresh$ = new Subject<void>();
  /**
   * Counts the lists resolved by the route. A read started before the latest one is dropped, also
   * when the user left the loan and came back to it.
   */
  private visit = 0;
  displayedColumns: string[] = [
    'installmentId',
    'installmentDate',
    'name',
    'accountNo',
    'checkNo',
    'amount',
    'status',
    'actions'
  ];

  /**
   * Loan on screen. Read from the current route each time: the tab can be reused for another loan,
   * and route data equal to the previous loan's (two failed reads) does not emit again.
   */
  get loanId(): string {
    return this.route.snapshot.paramMap.get('loanId') || this.route.parent.snapshot.paramMap.get('loanId');
  }

  /**
   * Post-dated checks belong to loans only. A Working Capital loan opened at this address has an id
   * from another sequence, so nothing is read or changed for it. Read from the current route each
   * time, as the tab can be reused for a loan of the other product.
   */
  get supported(): boolean {
    return (
      LoanProductService.fromQueryParam(this.route.snapshot.queryParamMap?.get('productType')) ===
      LOAN_PRODUCT_TYPE.LOAN
    );
  }

  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { loanPostDatedChecks: PostDatedCheck[] | null }) => {
        this.visit++;
        this.showChecks(data.loanPostDatedChecks);
        this.cdr.markForCheck();
      });
    this.route.parent.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { loanDetailsData: any }) => {
      this.loanDetails = data.loanDetailsData || {};
      this.paidInstallments = paidInstallmentNumbers(this.loanDetails.repaymentSchedule?.periods);
      this.cdr.markForCheck();
    });
    this.refresh$
      .pipe(
        switchMap(() => {
          const loanId = this.loanId;
          const visit = this.visit;
          return this.loansService.getPostDatedChecks(loanId).pipe(
            map((checks) => ({ loanId, visit, checks })),
            catchError(() => of({ loanId, visit, checks: null }))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ loanId, visit, checks }) => {
        // Only the loan and the visit still on screen, and only for a loan product.
        if (loanId === this.loanId && visit === this.visit && this.supported) {
          this.showChecks(checks);
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Whether the check can still be edited, bounced or deleted: it is pending and its installment
   * is not paid off yet.
   */
  isOpen(check: PostDatedCheck): boolean {
    return isPostDatedCheckOpen(check) && !this.paidInstallments.has(check.installmentId);
  }

  /** Reads the checks again, after a failed read. */
  retry(): void {
    this.refreshChecks();
  }

  /** Changes the bank name, account number or amount of a check. */
  editCheck(check: PostDatedCheck): void {
    this.openCheckDialog('edit', check, (result: PostDatedCheckUpdate) =>
      this.loansService.updatePostDatedCheck(this.loanId, check.id, { ...result, locale: this.locale })
    );
  }

  /** Marks a check as bounced and records the check that replaces it. */
  bounceCheck(check: PostDatedCheck): void {
    this.openCheckDialog('bounce', check, (result: PostDatedCheckRequest) =>
      this.loansService.bouncePostDatedCheck(this.loanId, check.id, { ...result, locale: this.locale })
    );
  }

  deleteCheck(check: PostDatedCheck): void {
    const loanId = this.loanId;
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: {
        deleteContext: `${this.translateService.instant('labels.inputs.Check Number')}: ${check.checkNo}`
      }
    });
    dialogRef.afterClosed().subscribe((response?: { delete?: boolean }) => {
      // A dialog left open while another loan was opened belongs to the previous loan.
      if (response?.delete && loanId === this.loanId) {
        this.send(this.loansService.deletePostDatedCheck(loanId, check.id));
      }
    });
  }

  /** Shows a list read from Fineract, or the error state when the read failed (`null`). */
  private showChecks(checks: PostDatedCheck[] | null | undefined): void {
    this.loadFailed = checks === null;
    this.checks = sortPostDatedChecks(checks);
  }

  private get locale(): string {
    return this.settingsService.language.code;
  }

  private openCheckDialog<T>(
    mode: PostDatedCheckDialogMode,
    check: PostDatedCheck,
    send: (result: T) => Observable<unknown>
  ): void {
    const data: PostDatedCheckDialogData = { mode, check, currency: this.loanDetails.currency };
    const loanId = this.loanId;
    const dialogRef = this.dialog.open(PostDatedCheckDialogComponent, { data, width: '28rem' });
    dialogRef.afterClosed().subscribe((result?: T) => {
      // A dialog left open while another loan was opened belongs to the previous loan.
      if (result && loanId === this.loanId) {
        this.send(send(result));
      }
    });
  }

  /**
   * Sends a command, then re-reads the checks. A command held for a checker is reported as such.
   * The checks are re-read after an error too: the command may have been applied even though its
   * response was lost.
   */
  private send(command: Observable<unknown>): void {
    command.subscribe({
      next: (response) => {
        this.pendingApproval.handle(response);
        this.refreshChecks();
      },
      error: () => this.refreshChecks()
    });
  }

  private refreshChecks(): void {
    if (this.supported) {
      this.refresh$.next();
    }
  }
}
