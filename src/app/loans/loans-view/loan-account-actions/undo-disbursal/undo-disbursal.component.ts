/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormControl, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

/** Custom Services */
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';

/**
 * Undo Disbursal component.
 */
@Component({
  selector: 'mifosx-undo-disbursal',
  templateUrl: './undo-disbursal.component.html',
  styleUrls: ['./undo-disbursal.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UndoDisbursalComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  @Input() actionName: string;

  /** Undo disbursal form. */
  note: UntypedFormControl;
  /** Whether the undo disbursal request is in flight. */
  isSubmitting = false;

  get submitPermission(): string {
    return this.actionName === 'Undo Last Disbursal' ? 'DISBURSALLASTUNDO_LOAN' : 'DISBURSALUNDO_LOAN';
  }

  constructor() {
    super();
  }

  /**
   * Creates the undo disbursal form.
   */
  ngOnInit() {
    this.note = this.formBuilder.control('', Validators.required);
  }

  /**
   * Submits the undo disbursal form.
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }

    let loanCommand = 'undodisbursal';
    if (this.actionName === 'Undo Last Disbursal') {
      loanCommand = 'undolastdisbursal';
    }
    const request$ = this.isLoanProduct
      ? this.loanService.loanActionButtons(this.loanId, loanCommand, { note: this.note.value })
      : this.isWorkingCapital
        ? this.loanService.applyWorkingCapitalLoanAccountCommand(this.loanId, loanCommand, { note: this.note.value })
        : undefined;

    if (!request$) {
      return;
    }

    this.isSubmitting = true;
    this.cdr.markForCheck();

    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (response) => this.gotoLoanDefaultView(response),
        error: () => {
          // ErrorHandlerInterceptor already alerts the user about the failed request.
          // finalize resets isSubmitting so the user can retry.
        }
      });
  }
}
