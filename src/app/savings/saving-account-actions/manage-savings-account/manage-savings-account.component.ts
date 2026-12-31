/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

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
import { CurrencyPipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { Currency } from 'app/shared/models/general.model';
import { SystemService } from 'app/system/system.service';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatTooltip } from '@angular/material/tooltip';
import { MatCard, MatCardTitle, MatCardContent, MatCardActions } from '@angular/material/card';
import { InputAmountComponent } from '../../../shared/input-amount/input-amount.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { withinRangeValidator } from 'app/shared/validators/within-range.validator';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

type TransactionCommandType = 'holdamount' | 'blockaccount' | 'blockdeposit' | 'blockwithdrawal';

interface TransactionType {
  holdamount: boolean;
  blockaccount: boolean;
  blockdeposit: boolean;
  blockwithdrawal: boolean;
}

@Component({
  selector: 'mifosx-manage-savings-account',
  templateUrl: './manage-savings-account.component.html',
  styleUrls: ['./manage-savings-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCardTitle,
    MatCheckbox,
    MatTooltip,
    CurrencyPipe,
    InputAmountComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageSavingsAccountComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private savingsService = inject(SavingsService);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private systemService = inject(SystemService);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  @Input() currency: Currency;
  /** Highest amount that can be held as a lien, or null when the account does not allow liens. */
  @Input() lienLimit: number | null = null;
  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Manage Savings Account form. */
  manageSavingsAccountForm: FormGroup;
  /** True while the request runs, so a second click can't hold the amount or block the account again. */
  isSubmitting = false;
  /** Savings Account Id */
  savingAccountId: string;
  transactionCommand: TransactionCommandType;

  reasonOptions: any = [];

  transactionType: TransactionType = {
    holdamount: false,
    blockaccount: false,
    blockdeposit: false,
    blockwithdrawal: false
  };

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SavingsService} savingsService Savings Service
   * @param {Dates} dateUtils Date Utils
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.transactionCommand = this.route.snapshot.params['name'].toLowerCase().replaceAll(' ', '');
    this.transactionType[this.transactionCommand] = true;
    this.savingAccountId = this.route.snapshot.params['savingAccountId'];
  }

  /**
   * Creates the post interest savings form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createManageSavingsAccountForm();
    if (
      this.transactionType.holdamount ||
      this.transactionType.blockaccount ||
      this.transactionType.blockdeposit ||
      this.transactionType.blockwithdrawal
    ) {
      this.getCodeValues();
    }
  }

  getCodeValues() {
    let codeName = 'SavingsTransactionFreezeReasons'; // Default Hold Amount
    if (this.transactionType.blockaccount) {
      codeName = 'SavingsAccountBlockReasons';
    } else if (this.transactionType.blockdeposit) {
      codeName = 'CreditTransactionFreezeReasons';
    } else if (this.transactionType.blockwithdrawal) {
      codeName = 'DebitTransactionFreezeReasons';
    }

    this.systemService.getCodes().subscribe((codes: any) => {
      codes.some((code: any) => {
        if (code.name === codeName) {
          this.systemService.getCodeValues(code.id).subscribe((codeValues: any) => {
            this.reasonOptions = codeValues;
            return true;
          });
        }
        return false;
      });
    });
  }

  /**
   * Creates the manage savings account form.
   */
  createManageSavingsAccountForm() {
    if (this.transactionType.holdamount) {
      this.manageSavingsAccountForm = this.formBuilder.group({
        reasonForBlock: [
          '',
          Validators.required
        ],
        transactionDate: [
          '',
          Validators.required
        ],
        transactionAmount: [
          0.0,
          Validators.required
        ]
      });
      if (this.lienLimit !== null) {
        this.addLienControl();
      }
    } else {
      this.manageSavingsAccountForm = this.formBuilder.group({
        reasonForBlock: [
          '',
          Validators.required
        ]
      });
    }
  }

  /**
   * Offers to hold the amount as a lien, which may be above the available balance but not above the lien limit.
   */
  private addLienControl() {
    const lienAllowed = this.formBuilder.control(false);
    const transactionAmount = this.manageSavingsAccountForm.get('transactionAmount');
    this.manageSavingsAccountForm.addControl('lienAllowed', lienAllowed);
    transactionAmount.addValidators(withinRangeValidator(() => (lienAllowed.value ? { max: this.lienLimit } : null)));
    lienAllowed.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      transactionAmount.updateValueAndValidity();
      if (transactionAmount.hasError('outOfRange')) {
        transactionAmount.markAsTouched();
      }
    });
  }

  submit() {
    if (this.isSubmitting) {
      return;
    }
    let command = '';
    let payload: { transactionAmount?: number; [key: string]: any } = {};
    let request: Observable<any>;

    if (this.transactionType.holdamount) {
      // A copy, so formatting the date for the request doesn't change the form's own value.
      const manageSavingsAccountFormData = { ...this.manageSavingsAccountForm.value };
      const locale = this.settingsService.language.code;
      const dateFormat = this.settingsService.dateFormat;
      if (manageSavingsAccountFormData.transactionDate instanceof Date) {
        manageSavingsAccountFormData.transactionDate = this.dateUtils.formatDate(
          manageSavingsAccountFormData.transactionDate,
          dateFormat
        );
      }
      payload = {
        ...manageSavingsAccountFormData,
        dateFormat,
        locale
      };
      command = 'holdAmount';
      payload['transactionAmount'] = payload['transactionAmount'] * 1;
      if (!payload['lienAllowed']) {
        delete payload['lienAllowed'];
      }
      request = this.savingsService.executeSavingsAccountTransactionsCommand(this.savingAccountId, command, payload);
    } else {
      payload = {
        ...this.manageSavingsAccountForm.value
      };
      command = 'block';
      if (this.transactionType.blockdeposit) {
        command = 'blockCredit';
      } else if (this.transactionType.blockwithdrawal) {
        command = 'blockDebit';
      }
      request = this.savingsService.executeSavingsAccountCommand(this.savingAccountId, command, payload);
    }

    // Set only once the request is built, so a failure while building it leaves Confirm usable.
    this.isSubmitting = true;
    request.subscribe({
      next: (response: any) => {
        this.pendingApproval.handle(response);
        this.router.navigate(['../../transactions'], { relativeTo: this.route });
      },
      error: () => {
        this.isSubmitting = false;
        this.changeDetectorRef.markForCheck();
      }
    });
  }
}
