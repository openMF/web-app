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
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';

/** Custom Services. */
import { ClientSavingsAccount, ClientsService } from 'app/clients/clients.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { positiveAmountValidator } from 'app/shared/validators/positive-amount.validator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Fineract's deposit type id of a normal savings account, as opposed to a fixed or recurring deposit. */
const SAVINGS_DEPOSIT_TYPE_ID = 100;

/**
 * Client Pay Charge component.
 */
@Component({
  selector: 'mifosx-client-pay-charges',
  templateUrl: './client-pay-charges.component.html',
  styleUrls: ['./client-pay-charges.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientPayChargesComponent implements OnInit {
  private clientsService = inject(ClientsService);
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  /** Transaction Form. */
  transactionForm: any;
  /** Transaction Data. */
  transactionData: any;
  /** Whether a submit request is in flight. */
  isSubmitting = false;
  /** Savings accounts that can pay the charge, or null until they are loaded. */
  savingsAccounts: ClientSavingsAccount[] | null = null;
  /** Whether the savings accounts could not be loaded. */
  savingsAccountsLoadFailed = false;
  /** Latest request for the savings accounts. */
  private savingsAccountsRequest?: Subscription;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  /**
   * Retrieves the charge data from `resolve`.
   * @param {ClientService} clientService Products Service.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { transactionData: any }) => {
      this.transactionData = data.transactionData;
    });
  }

  ngOnInit() {
    this.setTransactionForm();
  }

  /**
   * Set Transaction Form.
   */
  setTransactionForm() {
    this.maxDate = this.settingsService.businessDate;
    this.transactionForm = this.formBuilder.group({
      amount: [
        this.transactionData?.amountOutstanding ?? null,
        [
          Validators.required,
          positiveAmountValidator()
        ]
      ],
      transactionDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      payFromSavings: [false],
      savingsAccountId: [
        { value: null, disabled: true },
        Validators.required
      ]
    });
    this.transactionForm.controls.payFromSavings.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((payFromSavings: boolean) => {
        const savingsAccountId = this.transactionForm.controls.savingsAccountId;
        if (payFromSavings) {
          savingsAccountId.enable();
          this.loadSavingsAccounts();
        } else {
          this.savingsAccountsRequest?.unsubscribe();
          savingsAccountId.disable();
        }
      });
  }

  /**
   * Loads the savings accounts that can pay the charge and selects the account when there is only one.
   */
  loadSavingsAccounts() {
    // A slow answer to an earlier request must not replace the account that the user has chosen since.
    this.savingsAccountsRequest?.unsubscribe();
    this.savingsAccounts = null;
    this.savingsAccountsLoadFailed = false;
    this.transactionForm.controls.savingsAccountId.reset();
    this.savingsAccountsRequest = this.clientsService
      .getClientSavingsAccounts(this.transactionData.clientId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (accounts) => {
          this.savingsAccounts = accounts.filter((account) => this.canPayCharge(account));
          if (this.savingsAccounts.length === 1) {
            this.transactionForm.controls.savingsAccountId.setValue(this.savingsAccounts[0].id);
          }
          this.cdr.markForCheck();
        },
        error: () => {
          this.savingsAccountsLoadFailed = true;
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Whether Fineract can withdraw the charge from the account. It must also belong to the office of
   * the charge, which needs no check: both take the office of the client.
   */
  private canPayCharge(account: ClientSavingsAccount): boolean {
    return (
      account.depositType?.id === SAVINGS_DEPOSIT_TYPE_ID &&
      account.status?.active === true &&
      !account.subStatus?.block &&
      !account.subStatus?.blockDebit &&
      account.currency?.code === this.transactionData.currency?.code
    );
  }

  /**
   * Submits Transaction form.
   */
  submit() {
    if (this.transactionForm.invalid || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    // Without savings the account control is disabled, so the form value leaves it out.
    const { payFromSavings, ...transactionFormData } = this.transactionForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate = transactionFormData.transactionDate;
    const transactionDate =
      prevTransactionDate instanceof Date
        ? this.dateUtils.formatDate(prevTransactionDate, dateFormat)
        : prevTransactionDate;
    const data = {
      ...transactionFormData,
      transactionDate,
      dateFormat,
      locale
    };
    this.clientsService.payClientCharge(this.transactionData.clientId, this.transactionData.id, data).subscribe({
      next: (response: unknown) => {
        const generalTab = [
          '../../..',
          'general'
        ];
        if (this.pendingApproval.handle(response, generalTab, { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(generalTab, { relativeTo: this.route });
      },
      error: () => {
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
  }
}
