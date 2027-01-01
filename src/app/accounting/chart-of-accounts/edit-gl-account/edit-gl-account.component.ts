/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UntypedFormGroup, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';

/** Custom Services */
import { AccountingService } from '../../accounting.service';
import { GlAccountSelectorComponent } from '../../../shared/accounting/gl-account-selector/gl-account-selector.component';
import { MatCheckbox } from '@angular/material/checkbox';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Edit gl account component.
 */
@Component({
  selector: 'mifosx-edit-gl-account',
  templateUrl: './edit-gl-account.component.html',
  styleUrls: ['./edit-gl-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    GlAccountSelectorComponent,
    MatCheckbox,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditGlAccountComponent implements OnInit {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(UntypedFormBuilder);
  private accountingService = inject(AccountingService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  /** GL account form. */
  glAccountForm: UntypedFormGroup;
  /** GL account and chart of accounts data. */
  glAccount: any;
  /** Account type data. */
  accountTypeData: any;
  /** Account usage data. */
  accountUsageData: any;
  /** Parent data. */
  parentData: any;
  /** Tag data. */
  tagData: any;

  /**
   * Retrieves the chart of accounts data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {AccountingService} accountingService Accounting Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   */
  constructor() {
    this.route.data.subscribe((data: { glAccountAndChartOfAccountsTemplate: any }) => {
      this.glAccount = data.glAccountAndChartOfAccountsTemplate;
    });
  }

  /**
   * Creates and sets gl account form.
   */
  ngOnInit() {
    this.createGlAccountForm();
    this.setGLAccountForm();
  }

  /**
   * Creates gl account form.
   */
  createGlAccountForm() {
    this.glAccountForm = this.formBuilder.group({
      type: [
        '',
        Validators.required
      ],
      name: [
        this.glAccount?.name ?? '',
        Validators.required
      ],
      usage: [
        this.glAccount?.usage?.id ?? '',
        Validators.required
      ],
      glCode: [
        this.glAccount?.glCode ?? '',
        Validators.required
      ],
      parentId: [this.glAccount?.parentId],
      tagId: [this.glAccount?.tagId?.id],
      manualEntriesAllowed: [
        this.glAccount?.manualEntriesAllowed ?? false
      ],
      description: [this.glAccount?.description ?? '']
    });
  }

  /**
   * Sets gl account form for selected account type.
   */
  setGLAccountForm() {
    this.accountTypeData = this.glAccount?.accountTypeOptions ?? [];
    this.accountUsageData = this.glAccount?.usageOptions ?? [];
    this.glAccountForm.get('type').valueChanges.subscribe((accountTypeId) => {
      switch (accountTypeId) {
        case 1:
          this.parentData = this.glAccount?.assetHeaderAccountOptions ?? [];
          this.tagData = this.glAccount?.allowedAssetsTagOptions ?? [];
          break;
        case 2:
          this.parentData = this.glAccount?.liabilityHeaderAccountOptions ?? [];
          this.tagData = this.glAccount?.allowedLiabilitiesTagOptions ?? [];
          break;
        case 3:
          this.parentData = this.glAccount?.equityHeaderAccountOptions ?? [];
          this.tagData = this.glAccount?.allowedEquityTagOptions ?? [];
          break;
        case 4:
          this.parentData = this.glAccount?.incomeHeaderAccountOptions ?? [];
          this.tagData = this.glAccount?.allowedIncomeTagOptions ?? [];
          break;
        case 5:
          this.parentData = this.glAccount?.expenseHeaderAccountOptions ?? [];
          this.tagData = this.glAccount?.allowedExpensesTagOptions ?? [];
          break;
      }
    });

    this.glAccountForm.get('type').setValue(this.glAccount?.type?.id ?? '');

    // Subscribed after the saved type is set, so opening the page keeps a parent that is not offered any more,
    // such as a disabled one.
    this.glAccountForm.get('type').valueChanges.subscribe(() => this.clearUnavailableSelections());
  }

  /**
   * Clears the parent and the tag when they are not offered for the chosen account type.
   * They are set to null because Fineract keeps the saved ones when they are missing from the request.
   */
  private clearUnavailableSelections() {
    const parentId = this.glAccountForm.get('parentId');
    if (!this.parentData?.some((parent: any) => parent.id === parentId.value)) {
      parentId.setValue(null);
    }
    const tagId = this.glAccountForm.get('tagId');
    if (!this.tagData?.some((tag: any) => tag.id === tagId.value)) {
      tagId.setValue(null);
    }
  }

  /**
   * Submits the gl account form and updates gl account,
   * if successful redirects to view updated account.
   */
  submit() {
    this.accountingService.updateGlAccount(this.glAccount.id, this.glAccountForm.value).subscribe((response: any) => {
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
