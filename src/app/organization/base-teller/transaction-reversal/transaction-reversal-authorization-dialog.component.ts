/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription, finalize, forkJoin, takeUntil } from 'rxjs';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TransactionHistoryDetail } from '../transaction-history/transaction-history.models';
import { TransactionHistoryService } from '../transaction-history/transaction-history.service';
import { reversalErrorKey } from './transaction-reversal-errors';
import {
  ReversalCashierUser,
  ReversalIssuedAuthorization,
  TransactionReversalService
} from './transaction-reversal.service';

interface AuthorizationReview {
  transaction: TransactionHistoryDetail;
  cashier: ReversalCashierUser;
}

@Component({
  selector: 'mifosx-transaction-reversal-authorization-dialog',
  templateUrl: './transaction-reversal-authorization-dialog.component.html',
  styles: `
    mat-form-field {
      width: 100%;
    }
    .review {
      margin-block-start: 16px;
    }
    [role='alert'] {
      color: var(--mat-sys-error);
    }
  `,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatProgressSpinnerModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionReversalAuthorizationDialogComponent implements OnInit, OnDestroy {
  private readonly formBuilder = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<TransactionReversalAuthorizationDialogComponent>);
  private readonly history = inject(TransactionHistoryService);
  private readonly service = inject(TransactionReversalService);
  private readonly clipboard = inject(Clipboard);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly closed = this.dialogRef.beforeClosed();
  private lookup?: Subscription;

  readonly form = this.formBuilder.nonNullable.group({
    historyId: [
      '',
      [
        Validators.required,
        Validators.pattern(/^[A-Z][A-Z0-9_]*:[1-9][0-9]*$/)
      ]
    ],
    cashierUserId: [
      '',
      [
        Validators.required,
        Validators.pattern(/^[1-9][0-9]*$/)
      ]
    ]
  });
  readonly initialHistoryId = inject<{ historyId?: string }>(MAT_DIALOG_DATA).historyId;
  review?: AuthorizationReview;
  issued?: ReversalIssuedAuthorization;
  reviewing = false;
  issuing = false;
  copied?: boolean;
  error = '';

  ngOnInit(): void {
    this.form.controls.historyId.setValue(this.initialHistoryId ?? '');
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.resetReview());
    this.closed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.resetReview();
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.resetReview();
  }

  reviewRequest(): void {
    if (this.form.invalid || this.reviewing || this.issuing || this.issued) return;
    const { historyId, cashierUserId } = this.form.getRawValue();
    const userId = Number(cashierUserId);
    if (!Number.isSafeInteger(userId)) {
      this.form.controls.cashierUserId.setErrors({ range: true });
      return;
    }
    this.resetReview();
    this.reviewing = true;
    this.lookup = forkJoin({
      transaction: this.history.getDetail(historyId, { localErrors: true }),
      cashier: this.service.requestingCashier(userId)
    })
      .pipe(
        takeUntil(this.closed),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.reviewing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (review) => (this.review = review),
        error: (error) => (this.error = reversalErrorKey(error))
      });
  }

  issue(): void {
    const review = this.review;
    if (!review || this.reviewing || this.issuing || this.issued) return;
    this.issuing = true;
    this.error = '';
    this.service
      .issueAuthorization({ historyId: review.transaction.historyId, cashierUserId: review.cashier.id })
      .pipe(
        takeUntil(this.closed),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.issuing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (issued) => {
          if (this.review === review) this.issued = issued;
        },
        error: (error) => {
          if (this.review === review) this.error = reversalErrorKey(error);
        }
      });
  }

  copy(): void {
    if (this.issued) this.copied = this.clipboard.copy(this.issued.authorizationNumber);
  }

  private resetReview(): void {
    this.lookup?.unsubscribe();
    this.review = undefined;
    this.issued = undefined;
    this.copied = undefined;
    this.error = '';
  }
}
