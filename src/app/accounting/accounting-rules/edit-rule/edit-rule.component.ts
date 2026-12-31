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
import { UntypedFormGroup, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, take } from 'rxjs';

/** Custom Services */
import { AccountingService } from '../../accounting.service';

/** Custom Validators */
import { oneOfTheFieldsIsRequiredValidator } from '../one-of-the-fields-is-required.validator';
import { MatRadioGroup, MatRadioButton } from '@angular/material/radio';
import { MatCheckbox } from '@angular/material/checkbox';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Edit accounting rule component.
 */
@Component({
  selector: 'mifosx-edit-rule',
  templateUrl: './edit-rule.component.html',
  styleUrls: ['./edit-rule.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatRadioGroup,
    MatRadioButton,
    MatCheckbox,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditRuleComponent implements OnInit {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(UntypedFormBuilder);
  private accountingService = inject(AccountingService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  /** Whether a submit request is in flight. */
  isSubmitting = false;
  private isDestroyed = false;

  /** Accounting rule form. */
  accountingRuleForm: UntypedFormGroup;
  /** Accounting rule. */
  accountingRule: any;
  /** Office data. */
  officeData: any;
  /** GL Account data. */
  glAccountData: any;
  /** Debit tag data. */
  debitTagData: any;
  /** Credit tag data. */
  creditTagData: any;

  /**
   * Retrieves the offices, gl accounts, debit tags, credit tags and accounting rule data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {AccountingService} accountingService Accounting Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   */
  constructor() {
    this.route.data.subscribe((data: { accountingRulesTemplate: any; accountingRule: any }) => {
      this.officeData = data.accountingRulesTemplate.allowedOffices;
      this.glAccountData = data.accountingRulesTemplate.allowedAccounts;
      this.debitTagData = data.accountingRulesTemplate.allowedDebitTagOptions;
      this.creditTagData = data.accountingRulesTemplate.allowedCreditTagOptions;
      this.accountingRule = data.accountingRule;
    });
  }

  /**
   * Creates and sets accounting rule form.
   */
  ngOnInit() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
    });
    this.createAccountingRuleForm();
    this.setAccountingRulesForm();
  }

  /**
   * Creates accounting rule form.
   */
  createAccountingRuleForm() {
    this.accountingRuleForm = this.formBuilder.group(
      {
        name: [
          this.accountingRule.name,
          Validators.required
        ],
        officeId: [
          this.accountingRule.officeId,
          Validators.required
        ],
        debitRuleType: [''],
        accountToDebit: [''],
        debitTags: [''],
        allowMultipleDebitEntries: [''],
        creditRuleType: [''],
        accountToCredit: [''],
        creditTags: [''],
        allowMultipleCreditEntries: [''],
        description: [this.accountingRule.description]
      },
      { validator: oneOfTheFieldsIsRequiredValidator }
    );
  }

  /**
   * Sets accounting rule form for selected accounting rule type.
   */
  setAccountingRulesForm() {
    this.accountingRuleForm
      .get('debitRuleType')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((debitRuleType) => {
        if (debitRuleType === 'fixedAccount') {
          this.accountingRuleForm.get('debitTags').reset();
          this.accountingRuleForm.get('allowMultipleDebitEntries').reset();
        } else {
          this.accountingRuleForm.get('accountToDebit').reset();
          this.accountingRuleForm.get('allowMultipleDebitEntries').setValue(false);
        }
      });
    this.accountingRuleForm
      .get('creditRuleType')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((creditRuleType) => {
        if (creditRuleType === 'fixedAccount') {
          this.accountingRuleForm.get('creditTags').reset();
          this.accountingRuleForm.get('allowMultipleCreditEntries').reset();
        } else {
          this.accountingRuleForm.get('accountToCredit').reset();
          this.accountingRuleForm.get('allowMultipleCreditEntries').setValue(false);
        }
      });

    if (this.accountingRule.debitAccounts?.length) {
      this.accountingRuleForm.get('debitRuleType').setValue('fixedAccount');
      this.accountingRuleForm.get('accountToDebit').setValue(this.accountingRule.debitAccounts[0].id);
    } else {
      this.accountingRuleForm.get('debitRuleType').setValue('listOfAccounts');
      this.accountingRuleForm
        .get('debitTags')
        .setValue(this.accountingRule.debitTags?.map((debitTag: any) => debitTag.tag.id) ?? []);
      this.accountingRuleForm
        .get('allowMultipleDebitEntries')
        .setValue(Boolean(this.accountingRule.allowMultipleDebitEntries));
    }

    if (this.accountingRule.creditAccounts?.length) {
      this.accountingRuleForm.get('creditRuleType').setValue('fixedAccount');
      this.accountingRuleForm.get('accountToCredit').setValue(this.accountingRule.creditAccounts[0].id);
    } else {
      this.accountingRuleForm.get('creditRuleType').setValue('listOfAccounts');
      this.accountingRuleForm
        .get('creditTags')
        .setValue(this.accountingRule.creditTags?.map((creditTag: any) => creditTag.tag.id) ?? []);
      this.accountingRuleForm
        .get('allowMultipleCreditEntries')
        .setValue(Boolean(this.accountingRule.allowMultipleCreditEntries));
    }
  }

  /**
   * Submits the accounting rule form and updates accounting rule,
   * if successful redirects to view updated rule.
   */
  submit() {
    if (this.accountingRuleForm.invalid || this.isSubmitting) {
      return;
    }
    const accountingRule = { ...this.accountingRuleForm.value };
    if (accountingRule.debitRuleType === 'fixedAccount') {
      delete accountingRule.debitTags;
      delete accountingRule.allowMultipleDebitEntries;
    } else {
      delete accountingRule.accountToDebit;
    }
    if (accountingRule.creditRuleType === 'fixedAccount') {
      delete accountingRule.creditTags;
      delete accountingRule.allowMultipleCreditEntries;
    } else {
      delete accountingRule.accountToCredit;
    }
    delete accountingRule.debitRuleType;
    delete accountingRule.creditRuleType;
    this.isSubmitting = true;
    this.accountingService
      .updateAccountingRule(this.accountingRule.id, accountingRule)
      .pipe(
        take(1),
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((response: any) => {
        if (this.isDestroyed) {
          return;
        }
        if (this.pendingApproval.handle(response, ['../'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(
          [
            '../../',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      });
  }
}
