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
  DestroyRef,
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  computed,
  inject,
  signal,
  ChangeDetectorRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, UntypedFormGroup, UntypedFormBuilder, Validators, UntypedFormControl } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { AccountingService } from '../accounting.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';

/** Custom Components */
import { NextStepDialogComponent } from '../../configuration-wizard/next-step-dialog/next-step-dialog.component';
import { ImportLinesDialogComponent, ImportLinesDialogData } from './import-lines-dialog/import-lines-dialog.component';
import { JournalPreviewComponent } from './journal-preview/journal-preview.component';
import { JournalRulesComponent } from './journal-rules/journal-rules.component';
import { JournalSheetComponent } from './journal-sheet/journal-sheet.component';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatExpansionModule } from '@angular/material/expansion';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import {
  JOURNAL_SIDES,
  JournalAccount,
  JournalClosure,
  JournalLine,
  JournalLineForm,
  JournalRule,
  JournalSide,
  balanceLines,
  balancedValidator,
  closedThrough,
  createLineForm,
  decimalsOf,
  hasAmount,
  isBlank,
  linesOfRule,
  postingsOf,
  totalsOf
} from './journal-lines';
import { decimalSeparator, readPastedLines, toJournalLines } from './pasted-lines';

/** The fields for how the money was paid. They are all optional, so they are kept out of the way. */
const PAYMENT_FIELDS = [
  { name: 'accountNumber', label: 'Account Number' },
  { name: 'checkNumber', label: 'Cheque Number' },
  { name: 'routingCode', label: 'Routing Code' },
  { name: 'receiptNumber', label: 'Receipt Number' },
  { name: 'bankNumber', label: 'Bank Number' }
];

/** Lines of a new journal entry: usually one account is debited and another one is credited. */
const INITIAL_LINES = 2;

/**
 * Create Journal Entry component.
 *
 * The entry is typed on a sheet with a debit and a credit column, next to a preview of what it does to each account.
 */
@Component({
  selector: 'mifosx-create-journal-entry',
  templateUrl: './create-journal-entry.component.html',
  styleUrls: ['./create-journal-entry.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkTextareaAutosize,
    FaIconComponent,
    JournalPreviewComponent,
    JournalRulesComponent,
    JournalSheetComponent,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatExpansionModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateJournalEntryComponent implements OnInit, AfterViewInit, HasUnsavedChanges {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(UntypedFormBuilder);
  private accountingService = inject(AccountingService);
  private authenticationService = inject(AuthenticationService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private cdr = inject(ChangeDetectorRef);

  isSubmitting = false;
  submitIdempotencyKey?: string;
  /** The form values of the entry being posted. */
  private submittedValue?: string;
  /** The form values of the entry that was last posted. */
  private postedValue?: string;

  /** Maximum transaction date allowed. */
  maxDate = new Date();
  /** Journal entry form. */
  journalEntryForm: UntypedFormGroup;
  /** The lines of the journal entry. Blank ones are not part of the entry. */
  readonly lineForms = new FormArray<JournalLineForm>([], balancedValidator);
  readonly paymentFields = PAYMENT_FIELDS;
  /** Office data. */
  officeData: any;
  /** Currency data. */
  currencyData: any;
  /** Payment type data. */
  paymentTypeData: any;
  /** GL accounts that take manual entries. */
  glAccountData: JournalAccount[] = [];
  accountsById: ReadonlyMap<number, JournalAccount> = new Map();
  /** Asset Externalization */
  assetExternalizationConfig: any;
  assetExternalizationEnabled = false;

  private readonly lines = signal<JournalLine[]>([]);
  private readonly officeId = signal<number | null>(null);
  private readonly currencyDecimals = signal(2);
  private readonly closures = signal<JournalClosure[]>([]);

  readonly rules = signal<JournalRule[]>([]);
  readonly rulesFailed = signal(false);
  /** The panel the user picked, or null to show the one that is useful. */
  readonly pickedPanel = signal<'preview' | 'rules' | null>(null);
  /** The lines before they were replaced, until the user edits the new ones. */
  readonly replacedLines = signal<JournalLine[] | null>(null);

  readonly totals = computed(() => totalsOf(this.lines()));
  readonly postings = computed(() => postingsOf(this.lines(), this.accountsById));
  readonly hasLines = computed(() => this.lines().some((line) => !isBlank(line)));
  /** What the panel beside the sheet shows. Without lines there is nothing to preview, so the rules are shown then. */
  readonly panel = computed(
    () => this.pickedPanel() ?? (this.rules().length > 0 && !this.hasLines() ? 'rules' : 'preview')
  );
  /** Shows all the decimals that were typed, even when the currency has fewer. */
  readonly decimals = computed(() =>
    Math.max(
      this.currencyDecimals(),
      decimalsOf(
        this.lines().flatMap((line) => [
          line.debit,
          line.credit
        ])
      )
    )
  );
  /** Fineract refuses entries up to the last closing date of the office. */
  readonly closedThrough = computed(() => closedThrough(this.closures(), this.officeId()));
  /** Minimum transaction date allowed. */
  readonly minDate = computed(() => {
    const closed = this.closedThrough();
    if (!closed) {
      return new Date(2000, 0, 1);
    }
    const date = this.dateUtils.parseDate(closed);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  });

  /* Reference of create journal form */
  @ViewChild('createJournalFormRef') createJournalFormRef: ElementRef<any>;
  /* Template for popover on create journal form */
  @ViewChild('templateCreateJournalFormRef') templateCreateJournalFormRef: TemplateRef<any>;

  /**
   * Retrieves the offices, currencies, payment types and gl accounts data from `resolve`.
   */
  constructor() {
    warnBeforeUnload(this);
    this.route.data.subscribe(
      (data: { offices: any; currencies: any; paymentTypes: any; glAccounts: any; globalConfig: any }) => {
        this.officeData = data.offices;
        this.currencyData = data.currencies.selectedCurrencyOptions;
        this.paymentTypeData = data.paymentTypes;
        this.glAccountData = [...(data.glAccounts ?? [])].sort((first: JournalAccount, second: JournalAccount) =>
          first.glCode.localeCompare(second.glCode, undefined, { numeric: true })
        );
        this.accountsById = new Map(
          this.glAccountData.map((account) => [
            account.id,
            account
          ])
        );
        this.assetExternalizationConfig = data.globalConfig;
      }
    );
  }

  /**
   * Creates the journal entry form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createJournalEntryForm();
    this.loadRules();
    this.loadClosures();
  }

  /**
   * Creates the journal entry form.
   */
  createJournalEntryForm() {
    this.journalEntryForm = this.formBuilder.group({
      officeId: [
        '',
        Validators.required
      ],
      currencyCode: [
        '',
        Validators.required
      ],
      lines: this.lineForms,
      referenceNumber: [''],
      transactionDate: [
        '',
        Validators.required
      ],
      paymentTypeId: [''],
      ...Object.fromEntries(
        PAYMENT_FIELDS.map(({ name }) => [
          name,
          ['']
        ])
      ),
      comments: ['']
    });
    this.assetExternalizationEnabled = !!this.assetExternalizationConfig?.enabled;
    if (this.assetExternalizationEnabled) {
      this.journalEntryForm.addControl('externalAssetOwner', new UntypedFormControl());
    }
    this.lineForms.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.lines.set(this.lineForms.getRawValue());
      this.replacedLines.set(null);
    });
    this.journalEntryForm
      .get('officeId')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((officeId) => this.officeId.set(officeId));
    this.journalEntryForm
      .get('currencyCode')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((code) =>
        this.currencyDecimals.set(this.currencyData.find((currency: any) => currency.code === code)?.decimalPlaces ?? 2)
      );
    this.setLines([]);
  }

  /** Loads the accounting rules. The page works without them, so they don't hold it up. */
  loadRules() {
    if (!this.canRead('READ_ACCOUNTINGRULE')) {
      return;
    }
    this.rulesFailed.set(false);
    this.accountingService
      .getAccountingRules(true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rules: JournalRule[]) => {
          this.rules.set(rules ?? []);
          if (!rules?.length) {
            // Without rules there are no tabs to leave their panel with.
            this.pickedPanel.set(null);
          }
        },
        error: () => this.rulesFailed.set(true)
      });
  }

  /** Loads until when each office is closed. Without it, Fineract still refuses a closed date. */
  private loadClosures() {
    if (!this.canRead('READ_GLCLOSURE')) {
      return;
    }
    this.accountingService
      .getAccountingClosures()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (closures: JournalClosure[]) => this.closures.set(closures ?? []), error: () => undefined });
  }

  /** Asks only for what the user may read, as each refused request shows an error. */
  private canRead(permission: string): boolean {
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return [
      'ALL_FUNCTIONS',
      'ALL_FUNCTIONS_READ',
      permission
    ].some((granted) => permissions.includes(granted));
  }

  /** Starts the entry with the accounts of an accounting rule. Lines that have an amount or a problem are kept. */
  applyRule(rule: JournalRule) {
    const kept = this.lines().filter((line) => hasAmount(line.debit) || hasAmount(line.credit) || line.unreadText);
    this.replaceLines([
      ...kept,
      ...linesOfRule(rule, this.accountsById)
    ]);
    const office = this.journalEntryForm.get('officeId');
    if (!office.value && this.officeData?.some((option: any) => option.id === rule.officeId)) {
      office.setValue(rule.officeId);
    }
    this.pickedPanel.set('preview');
  }

  balance() {
    this.replaceLines(balanceLines(this.lines()));
  }

  clearLines() {
    this.replaceLines([]);
    this.pickedPanel.set(null);
  }

  undoReplace() {
    const lines = this.replacedLines();
    if (lines) {
      this.setLines(lines);
    }
  }

  openImport() {
    const data: ImportLinesDialogData = {
      accounts: this.glAccountData,
      decimalSeparator: this.decimalSeparator,
      sideTitles: this.sideTitles,
      decimals: this.currencyDecimals()
    };
    this.dialog
      .open(ImportLinesDialogComponent, { data, width: '640px', maxWidth: '95vw' })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lines?: JournalLine[]) => {
        if (lines?.length) {
          this.insertLines(lines, this.lines().length);
        }
      });
  }

  /** Adds rows that were pasted on a line of the sheet. */
  pasteLines({ text, index }: { text: string; index: number }) {
    const rows = readPastedLines(text, this.glAccountData, this.decimalSeparator, this.sideTitles);
    this.insertLines(toJournalLines(rows), index);
  }

  private insertLines(lines: JournalLine[], index: number) {
    const current = this.lines();
    this.replaceLines(
      [
        ...current.slice(0, index),
        ...lines,
        ...current.slice(index)
      ].filter((line) => !isBlank(line) || line.suggestedIds.length > 0)
    );
    this.pickedPanel.set('preview');
  }

  private get decimalSeparator(): string {
    const { name, code } = this.settingsService.language;
    return decimalSeparator(name || code);
  }

  private get sideTitles(): Record<JournalSide, string> {
    return {
      debit: this.translateService.instant('labels.inputs.Debit'),
      credit: this.translateService.instant('labels.inputs.Credit')
    };
  }

  /** Replaces the lines in a way that the user can undo. */
  private replaceLines(lines: JournalLine[]) {
    const replaced = this.lines();
    this.setLines(lines);
    this.lineForms.markAsDirty();
    this.replacedLines.set(replaced);
  }

  private setLines(lines: JournalLine[]) {
    this.lineForms.clear({ emitEvent: false });
    for (let index = 0; index < Math.max(lines.length, INITIAL_LINES); index++) {
      const lineForm = createLineForm(lines[index]);
      // Shows what is wrong with an amount that was not typed here.
      lineForm.markAllAsTouched();
      this.lineForms.push(lineForm, { emitEvent: false });
    }
    this.lineForms.updateValueAndValidity();
  }

  /** What Fineract needs before it takes the entry. */
  get checks(): { label: string; isDone: boolean }[] {
    const isValid = (name: string) => !!this.journalEntryForm.get(name)?.valid;
    return [
      { label: 'Office', isDone: isValid('officeId') },
      { label: 'Currency', isDone: isValid('currencyCode') },
      { label: 'Transaction Date', isDone: isValid('transactionDate') },
      { label: 'Balanced', isDone: this.lineForms.valid }
    ];
  }

  /**
   * True when the user has entered anything in the journal entry that has not been submitted.
   */
  hasUnsavedChanges(): boolean {
    // While submitting, or once posted, only edits made after submitting are unsaved.
    const sentValue = this.isSubmitting ? this.submittedValue : this.postedValue;
    if (sentValue !== undefined) {
      return this.formValue() !== sentValue;
    }
    return !this.isSubmitting && !!this.journalEntryForm?.dirty;
  }

  /** The entry as Fineract expects it, with separate lists of debits and credits. */
  private get journalEntry(): Record<string, unknown> {
    const { lines, transactionDate, externalAssetOwner, ...fields } = this.journalEntryForm.value;
    const amountsOn = (side: JournalSide) =>
      (lines as JournalLine[])
        .filter((line) => hasAmount(line[side]))
        .map((line) => ({ glAccountId: line.glAccountId, amount: line[side] }));
    const { dateFormat } = this.settingsService;
    return {
      ...fields,
      ...Object.fromEntries(
        JOURNAL_SIDES.map((side) => [
          `${side}s`,
          amountsOn(side)
        ])
      ),
      ...(externalAssetOwner && { externalAssetOwner }),
      transactionDate: transactionDate && this.dateUtils.formatDate(transactionDate, dateFormat),
      // TODO: Update once language and date settings are setup
      locale: this.settingsService.language.code,
      dateFormat
    };
  }

  private formValue(): string {
    return JSON.stringify(this.journalEntryForm.getRawValue());
  }

  /**
   * Submits the journal entries form and creates journal entry,
   * if successful redirects to view created transaction.
   */
  submit() {
    if (this.journalEntryForm.invalid || this.isSubmitting) {
      return;
    }

    if (!this.submitIdempotencyKey) {
      this.submitIdempotencyKey = crypto.randomUUID();
    }

    this.isSubmitting = true;
    this.cdr.markForCheck();
    const submittedValue = this.formValue();
    this.submittedValue = submittedValue;

    const journalEntry = this.journalEntry;
    this.accountingService.createJournalEntry(journalEntry, this.submitIdempotencyKey).subscribe({
      next: (response) => {
        this.submitIdempotencyKey = undefined;
        this.postedValue = submittedValue;
        // A held entry has no transaction to open yet, so go back to the journal entries instead.
        const target = this.pendingApproval.handle(response) ? ['../'] : [
              '../transactions/view',
              response.transactionId
            ];
        // Stay locked until the redirect settles; it can be canceled from the unsaved-changes dialog.
        this.router
          .navigate(target, { relativeTo: this.route })
          .then((navigated) => {
            if (!navigated) {
              this.isSubmitting = false;
              this.cdr.markForCheck();
            }
          })
          .catch(() => {
            this.isSubmitting = false;
            this.cdr.markForCheck();
          });
      },
      error: () => {
        // Fineract replays the stored response for a reused key, so a corrected entry needs a new key.
        this.submitIdempotencyKey = undefined;
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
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
    if (this.configurationWizardService.showCreateJournalEntries) {
      setTimeout(() => {
        this.showPopover(this.templateCreateJournalFormRef, this.createJournalFormRef.nativeElement, 'top', true);
      });
    }
  }

  /**
   * opens dialog for next step Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showCreateJournalEntries = false;
    this.openNextStepDialog();
  }

  /**
   * Next Step (Create journal entry Accounting Page) Configuration Wizard.
   */
  previousStep() {
    this.router.navigate(['/accounting']);
  }

  /**
   * Next Step (Products) Dialog Configuration Wizard.
   */
  openNextStepDialog() {
    const nextStepDialogRef = this.dialog.open(NextStepDialogComponent, {
      data: {
        nextStepName: 'Setup Products',
        previousStepName: 'Accounting',
        stepPercentage: 74
      }
    });
    nextStepDialogRef.afterClosed().subscribe((response?: { nextStep?: boolean }) => {
      if (!response) {
        return;
      }
      if (response.nextStep) {
        this.configurationWizardService.showCreateJournalEntries = false;
        this.configurationWizardService.showCharges = true;
        this.router.navigate(['/products']);
      } else {
        this.configurationWizardService.showCreateJournalEntries = false;
        this.router.navigate(['/home']);
      }
    });
  }
}
