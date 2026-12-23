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
  OnInit,
  Input,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormGroup, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** Custom Services */
import { SharesService } from 'app/shares/shares.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Redeem Shares Component
 */
@Component({
  selector: 'mifosx-redeem-shares',
  templateUrl: './redeem-shares.component.html',
  styleUrls: ['./redeem-shares.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RedeemSharesComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private sharesService = inject(SharesService);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private pendingApproval = inject(PendingApprovalService);

  /** Shares account data. */
  sharesAccountData: any;

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Redeem Share Account form. */
  redeemSharesForm: UntypedFormGroup;
  /** Shares Account Id */
  accountId: any;
  /** Whether the submission request is in flight. */
  isSubmitting = false;

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SharesService} sharesService Shares Service
   * @param {Dates} dateUtils Date Utils
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {SettingsService} settingsService Settings Service.
   */
  constructor() {
    this.accountId = this.route.parent.snapshot.params['shareAccountId'];
    this.route.data.subscribe((data: { shareAccountActionData: any }) => {
      this.sharesAccountData = data.shareAccountActionData;
    });
  }

  /**
   * Creates the apply shares form.
   * Fetching data from service as action buttons malfunction
   * in clients view upon using a common resolver.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createRedeemSharesAccountForm();
    this.redeemSharesForm.get('unitPrice').patchValue(this.sharesAccountData.currentMarketPrice || '');
  }

  /**
   * Creates the apply shares form.
   */
  createRedeemSharesAccountForm() {
    this.redeemSharesForm = this.formBuilder.group({
      requestedDate: [
        '',
        Validators.required
      ],
      requestedShares: [
        '',
        Validators.required
      ],
      unitPrice: [{ value: '', disabled: true }]
    });
  }

  /**
   * Submits the form and applies additional shares to the share account,
   * if successful redirects to the share account.
   */
  submit() {
    if (this.redeemSharesForm.invalid || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();

    const redeemSharesFormData = this.redeemSharesForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevRequestedDate: Date = this.redeemSharesForm.value.requestedDate;
    if (redeemSharesFormData.requestedDate instanceof Date) {
      redeemSharesFormData.requestedDate = this.dateUtils.formatDate(prevRequestedDate, dateFormat);
    }
    const data = {
      ...redeemSharesFormData,
      unitPrice: this.redeemSharesForm.get('unitPrice').value,
      dateFormat,
      locale
    };
    this.sharesService
      .executeSharesAccountCommand(this.accountId, 'redeemshares', data)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => {
          this.pendingApproval.handle(response);
          this.router.navigate(['../../'], { relativeTo: this.route });
        },
        error: () => {
          // ErrorHandlerInterceptor already alerts the user about the failed request. Reset the
          // submitting state only on error so the user can retry, while keeping the button
          // disabled after success until navigation completes.
          this.isSubmitting = false;
          this.cdr.markForCheck();
        }
      });
  }
}
