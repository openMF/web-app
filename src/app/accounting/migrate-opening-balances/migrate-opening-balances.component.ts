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
  Component,
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  ChangeDetectorRef,
  inject
} from '@angular/core';
import {
  UntypedFormGroup,
  UntypedFormBuilder,
  Validators,
  UntypedFormArray,
  ReactiveFormsModule
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';

/** Custom Services */
import { AccountingService } from '../accounting.service';
import { SettingsService } from 'app/settings/settings.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';

/** Custom Validators */
import { onlyOneOfTheFieldsIsRequiredValidator } from './only-one-of-the-fields-is-required.validator';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { TranslateService } from '@ngx-translate/core';
import { CurrencyPipe } from '@angular/common';
import { GlAccountDisplayComponent } from '../../shared/accounting/gl-account-display/gl-account-display.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Migrate opening balances component.
 */
@Component({
  selector: 'mifosx-migrate-opening-balances',
  templateUrl: './migrate-opening-balances.component.html',
  styleUrls: ['./migrate-opening-balances.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    GlAccountDisplayComponent,
    CurrencyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MigrateOpeningBalancesComponent implements OnInit, AfterViewInit {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(UntypedFormBuilder);
  private accountingService = inject(AccountingService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private translateService = inject(TranslateService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Minimum opening balances date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum opening balances date allowed. */
  maxDate = new Date();
  /** Opening balances form. */
  openingBalancesForm: UntypedFormGroup;
  /** Opening balances data. */
  openingBalancesData: any;
  /** The running request for the opening balances. */
  private retrieval?: Subscription;
  /** Office data. */
  officeData: any;
  /** Currency data. */
  currencyData: any;
  currencyCode: string;
  /** Sum total of debits. */
  debitsSum = 0;
  /** Sum total of credits. */
  creditsSum = 0;
  /** True while the request is running, so a second click can't send it again. */
  isSubmitting = false;

  /* Reference of search form */
  @ViewChild('searchFormRef') searchFormRef: ElementRef<any>;
  /* Template for popover on search form */
  @ViewChild('templateSearchFormRef') templateSearchFormRef: TemplateRef<any>;

  /**
   * Retrieves the offices and currencies from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {AccountingService} accountingService Accounting Service.
   * @param {SettingsService} settingsService Settings Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    this.route.data.subscribe((data: { offices: any; currencies: any }) => {
      this.officeData = data.offices;
      this.currencyData = data.currencies.selectedCurrencyOptions;
    });
  }

  /**
   * Creates the opening balances form. (initially retrieves gl accounts on the basis of specified office)
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createOpeningBalancesForm();
  }

  /**
   * Creates the opening balances form.
   */
  createOpeningBalancesForm() {
    this.openingBalancesForm = this.formBuilder.group({
      officeId: [
        '',
        Validators.required
      ],
      currencyCode: [
        '',
        Validators.required
      ],
      transactionDate: [
        '',
        Validators.required
      ],
      glAccountEntries: this.formBuilder.array([])
    });

    this.openingBalancesForm.controls.currencyCode.valueChanges.subscribe((value: string) => {
      this.currencyCode = value;
    });
  }

  /**
   * Creates the gl account entry form.
   * @param glAccount GL Account for which form is returned.
   * @returns {FormGroup} GL Account entry form.
   */
  createGLAccountEntryForm(glAccount: any): UntypedFormGroup {
    return this.formBuilder.group(
      {
        glAccountId: [glAccount.glAccountId],
        debit: [null],
        credit: [null]
      },
      { validator: onlyOneOfTheFieldsIsRequiredValidator }
    );
  }

  /**
   * Gets the gl account entries form array.
   * @returns {FormArray} GL Account entries form array.
   */
  get glAccountEntries(): UntypedFormArray {
    return this.openingBalancesForm.get('glAccountEntries') as UntypedFormArray;
  }

  /**
   * Retrieves gl accounts on the basis of specified office.
   */
  retrieveOpeningBalances() {
    if (this.openingBalancesForm.controls.officeId.invalid) {
      this.openingBalancesForm.controls.officeId.markAsTouched();
      return;
    }
    // Until the answer is here there is nothing to submit, so the amounts of the last office can't go to the new one.
    this.retrieval?.unsubscribe();
    const entry = this.formBuilder.array([]);
    this.openingBalancesForm.setControl('glAccountEntries', entry);
    this.openingBalancesData = null;
    this.debitsSum = 0;
    this.creditsSum = 0;

    this.retrieval = this.accountingService
      .retrieveOpeningBalances(this.openingBalancesForm.value.officeId)
      .subscribe((openingBalancesData: any) => {
        openingBalancesData.glAccounts = openingBalancesData.assetAccountOpeningBalances.concat(
          openingBalancesData.liabityAccountOpeningBalances,
          openingBalancesData.equityAccountOpeningBalances,
          openingBalancesData.incomeAccountOpeningBalances,
          openingBalancesData.expenseAccountOpeningBalances
        );

        openingBalancesData.glAccounts.forEach((glAccount: any) => {
          entry.push(this.createGLAccountEntryForm(glAccount));
        });

        this.openingBalancesData = openingBalancesData;

        entry.valueChanges.subscribe(() => {
          this.debitsSum = this.decimalToNumber(this.sumDecimals(entry.controls.map((control) => control.value.debit)));
          this.creditsSum = this.decimalToNumber(
            this.sumDecimals(entry.controls.map((control) => control.value.credit))
          );
        });
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Submits the opening balances form and defines opening balances,
   * if successful redirects to view created transaction.
   */
  submit() {
    if (this.amountsAreOK() && !this.isSubmitting) {
      this.isSubmitting = true;
      const openingBalances = { ...this.openingBalancesForm.value };
      openingBalances.locale = this.settingsService.language.code;
      openingBalances.dateFormat = this.settingsService.dateFormat;
      if (openingBalances.transactionDate instanceof Date) {
        openingBalances.transactionDate = this.dateUtils.formatDate(
          openingBalances.transactionDate,
          this.settingsService.dateFormat
        );
      }
      openingBalances.debits = [];
      openingBalances.credits = [];
      this.openingBalancesForm.value.glAccountEntries.forEach((entry: any) => {
        if (entry.debit) {
          openingBalances.debits.push({ glAccountId: entry.glAccountId, amount: entry.debit });
        }
        if (entry.credit) {
          openingBalances.credits.push({ glAccountId: entry.glAccountId, amount: entry.credit });
        }
      });
      delete openingBalances.glAccountEntries;
      this.accountingService.defineOpeningBalances(openingBalances).subscribe({
        next: (response: any) => {
          // Held opening balances have no transaction to open yet, so go to the journal entries instead.
          if (this.pendingApproval.handle(response, ['/accounting/journal-entries'])) {
            return;
          }
          this.router.navigate([
            '/accounting/journal-entries/transactions/view',
            response.transactionId
          ]);
        },
        error: () => {
          this.isSubmitting = false;
          this.changeDetectorRef.markForCheck();
        }
      });
    }
  }

  /**
   * Popover function
   * @param template TemplateRef<any>.
   * @param target HTMLElement | ElementRef<any>.
   * @param position String.
   * @param backdrop Boolean.
   */
  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showMigrateOpeningBalances) {
      setTimeout(() => {
        this.showPopover(this.templateSearchFormRef, this.searchFormRef.nativeElement, 'bottom', true);
      });
    }
  }

  /**
   * Next Step (Closing Entries Accounting Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showMigrateOpeningBalances = false;
    this.configurationWizardService.showClosingEntries = true;
    this.router.navigate(['/accounting']);
  }

  /**
   * Previous Step (Migrate Opening Balances Accounting Page) Configuration Wizard.
   */
  previousStep() {
    this.router.navigate(['/accounting']);
  }

  amountsAreOK(): boolean {
    const entries = this.openingBalancesForm.value.glAccountEntries;
    const debits = this.sumDecimals(entries.map((entry: any) => entry.debit));
    const credits = this.sumDecimals(entries.map((entry: any) => entry.credit));
    return debits.digits > 0n && this.decimalsEqual(debits, credits);
  }

  /**
   * Parses a finite number or numeric string into its exact decimal coefficient (as bigint)
   * and non-negative decimal scale, handling both standard decimal and scientific notation.
   */
  private parseDecimal(value: unknown): { digits: bigint; scale: number } | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const text = String(value).trim();
    const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
    if (!match) {
      return null;
    }
    const [
      ,
      sign,
      intPart,
      fracPart = '',
      expPart
    ] = match;
    const rawDigits = `${sign}${intPart}${fracPart}`;
    const exponent = expPart ? Number(expPart) : 0;
    const netScale = fracPart.length - exponent;
    if (netScale >= 0) {
      return { digits: BigInt(rawDigits), scale: netScale };
    }
    return { digits: BigInt(rawDigits) * 10n ** BigInt(-netScale), scale: 0 };
  }

  /**
   * Sums numeric values using exact bigint decimal arithmetic so neither floating-point
   * drift (e.g. 100.10 + 200.20) nor totals above Number.MAX_SAFE_INTEGER lose precision.
   */
  private sumDecimals(values: unknown[]): { digits: bigint; scale: number } {
    const parsed = values
      .map((value) => this.parseDecimal(value))
      .filter((item): item is { digits: bigint; scale: number } => item !== null);
    if (parsed.length === 0) {
      return { digits: 0n, scale: 0 };
    }
    const maxScale = parsed.reduce((max, item) => Math.max(max, item.scale), 0);
    const total = parsed.reduce((sum, item) => sum + item.digits * 10n ** BigInt(maxScale - item.scale), 0n);
    return { digits: total, scale: maxScale };
  }

  /** Converts a scaled bigint decimal total to a number for display purposes. */
  private decimalToNumber(decimal: { digits: bigint; scale: number }): number {
    if (decimal.scale === 0) {
      return Number(decimal.digits);
    }
    const isNegative = decimal.digits < 0n;
    const digits = (isNegative ? -decimal.digits : decimal.digits).toString().padStart(decimal.scale + 1, '0');
    const splitAt = digits.length - decimal.scale;
    return Number(`${isNegative ? '-' : ''}${digits.slice(0, splitAt)}.${digits.slice(splitAt)}`);
  }

  /** Compares two scaled bigint decimal values for exact equality without converting to number. */
  private decimalsEqual(a: { digits: bigint; scale: number }, b: { digits: bigint; scale: number }): boolean {
    const maxScale = Math.max(a.scale, b.scale);
    const scaledA = a.digits * 10n ** BigInt(maxScale - a.scale);
    const scaledB = b.digits * 10n ** BigInt(maxScale - b.scale);
    return scaledA === scaledB;
  }

  glAccountTypeLabel(accountType: string): string {
    return this.translateService.instant('labels.inputs.accounting.' + accountType);
  }
}
