/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services */
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Activate Savings Account Component
 */
@Component({
  selector: 'mifosx-activate-savings-account',
  templateUrl: './activate-savings-account.component.html',
  styleUrls: ['./activate-savings-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ActivateSavingsAccountComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private savingsService = inject(SavingsService);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Activate Savings Account form. */
  activateSavingsAccountForm: FormGroup;
  /** Savings Account Id */
  accountId: any;

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SavingsService} savingsService Savings Service
   * @param {Dates} dateUtils Date Utils
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.accountId = this.route.snapshot.params['savingAccountId'];
  }

  /**
   * Creates the activate savings form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createActivateSavingsAccountForm();
  }

  /**
   * Creates the activate savings account form.
   */
  createActivateSavingsAccountForm() {
    this.activateSavingsAccountForm = this.formBuilder.group({
      activatedOnDate: [
        '',
        Validators.required
      ]
    });
  }

  /**
   * Submits the form and activates the saving account,
   * if successful redirects to the saving account.
   */
  submit() {
    const activateSavingsAccountFormData = this.activateSavingsAccountForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevActivatedOnDate: Date = this.activateSavingsAccountForm.value.activatedOnDate;
    if (activateSavingsAccountFormData.activatedOnDate instanceof Date) {
      activateSavingsAccountFormData.activatedOnDate = this.dateUtils.formatDate(prevActivatedOnDate, dateFormat);
    }
    const data = {
      ...activateSavingsAccountFormData,
      dateFormat,
      locale
    };
    this.savingsService.executeSavingsAccountCommand(this.accountId, 'activate', data).subscribe((response: any) => {
      this.pendingApproval.handle(response);
      this.router.navigate(['../../transactions'], { relativeTo: this.route });
    });
  }
}
