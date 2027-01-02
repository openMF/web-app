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
  Output,
  EventEmitter,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormGroup, UntypedFormBuilder, Validators, UntypedFormControl } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { SettingsService } from 'app/settings/settings.service';
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { LoansService } from '../../loans.service';
import { Commons } from 'app/core/utils/commons';
import { Logger } from 'app/core/logger/logger.service';
import { ReplaySubject, Subscription } from 'rxjs';
import { MatTooltip } from '@angular/material/tooltip';
import { NgxMatSelectSearchModule } from 'ngx-mat-select-search';
import { AsyncPipe } from '@angular/common';
import { MatDivider } from '@angular/material/divider';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProductBasicDetails } from 'app/loans/models/loan-product.model';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { MatSelectChange, MatSelectTrigger } from '@angular/material/select';
import { LoanProductBaseComponent } from 'app/products/loan-products/common/loan-product-base.component';
import { LoanOriginator } from 'app/loans/models/loan-account.model';
import { SystemService } from 'app/system/system.service';
import { GlobalConfiguration } from 'app/system/configurations/global-configurations-tab/configuration.model';

import { Dates } from 'app/core/utils/dates';

const log = new Logger('LoansAccountDetailsStepComponent');
/**
 * Loans Account Details Step
 */
@Component({
  selector: 'mifosx-loans-account-details-step',
  templateUrl: './loans-account-details-step.component.html',
  styleUrls: ['./loans-account-details-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTooltip,
    NgxMatSelectSearchModule,
    MatDivider,
    MatCheckbox,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext,
    MatSelectTrigger,
    MatIconButton,
    AsyncPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoansAccountDetailsStepComponent extends LoanProductBaseComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private formBuilder = inject(UntypedFormBuilder);
  private loansService = inject(LoansService);
  private route = inject(ActivatedRoute);
  private translateService = inject(TranslateService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private commons = inject(Commons);
  private cdr = inject(ChangeDetectorRef);
  private systemService = inject(SystemService);

  /** Global configuration name that toggles creating a new originator during loan application. */
  private static readonly ORIGINATOR_CREATION_CONFIG = 'enable-originator-creation-during-loan-application';
  /** Whether the user is allowed to add a new originator externalId (driven by the global config). */
  originatorCreationEnabled = false;

  //** Defining PlaceHolders for the search bar */
  placeHolderLabel = '';
  noEntriesFoundLabel = '';

  /** Loans Account Template */
  @Input() loansAccountTemplate: any;
  /** Loan Product Basic Details lists */
  @Input() loanProductsBasicDetails: LoanProductBasicDetails[];
  /** Creation can reuse the product selector while a credit quotation owns the other fields. */
  @Input() productSelectionOnly = false;
  /** The form is shared by one JLG loan per member, so what belongs to a single loan is not asked here. */
  @Input() loanPerMember = false;

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date(2100, 0, 1);
  /** Product Data */
  productList: any;
  /** Loan Officer Data */
  loanOfficerOptions: any;
  /** Loan Purpose Options */
  loanPurposeOptions: any;
  /** Fund Options */
  fundOptions: any;
  /** Account Linking Options */
  accountLinkingOptions: any;
  /** Loan Originators catalog (resolved from the route; may be empty) */
  originatorOptions: LoanOriginator[] = [];
  /** Filtered originators for the select-search dropdown */
  protected filteredOriginatorOptions: ReplaySubject<LoanOriginator[]> = new ReplaySubject<LoanOriginator[]>(1);
  /** Control for the originator filter search box */
  protected originatorFilterCtrl: UntypedFormControl = new UntypedFormControl('');
  /** For edit loan accounts form */
  isFieldOfficerPatched = false;
  /** Loans Account Details Form */
  loansAccountDetailsForm: UntypedFormGroup;

  loanId: any = null;

  loanProductSelected = false;
  /** Currency data. */
  protected productData: ReplaySubject<string[]> = new ReplaySubject<string[]>(1);
  /** control for the filter select */
  protected filterFormCtrl: UntypedFormControl = new UntypedFormControl('');

  productSelected: LoanProductBasicDetails | null = null;

  /** Loans Account Template with product data  */
  @Output() loansAccountProductTemplate = new EventEmitter();
  @Output() loansProductType = new EventEmitter();
  @Output() originationProduct = new EventEmitter<LoanProductBasicDetails>();
  private templateRequest?: Subscription;
  /**
   * Sets loans account details form.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {LoansService} loansService Loans Service.
   * @param {SettingsService} settingsService SettingsService
   */
  constructor() {
    super();
    this.loanId = this.route.snapshot.params['loanId'];
    this.createLoansAccountDetailsForm();
  }

  ngOnInit() {
    this.placeHolderLabel = this.translateService.instant('labels.text.Search');
    this.noEntriesFoundLabel = this.translateService.instant('labels.text.No data found');
    this.maxDate = this.settingsService.maxFutureDate;
    this.originatorOptions = (this.route.snapshot.data['loanOriginatorsData'] ?? []).filter(
      (originator: LoanOriginator) => originator.status === 'ACTIVE'
    );
    this.filteredOriginatorOptions.next(this.originatorOptions.slice());
    this.originatorFilterCtrl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.filterOriginators());
    this.systemService
      .getConfigurationByName(LoansAccountDetailsStepComponent.ORIGINATOR_CREATION_CONFIG)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((config: GlobalConfiguration) => {
        this.originatorCreationEnabled = config?.enabled ?? false;
        this.cdr.markForCheck();
      });
    // Modifying an existing account cannot change the product type: term loans and working capital
    // loans are different backend resources, so only products of the account's own type are offered.
    // A JLG loan (a client in a group) is a term loan: working capital loans have no group, so they are not offered.
    const isJlg = !!(this.loansAccountTemplate?.clientId && this.loansAccountTemplate?.group?.id);
    const selectableProducts =
      this.loanId != null
        ? (this.loanProductsBasicDetails ?? []).filter(
            (product: LoanProductBasicDetails) => product.productType === this.loanProductService.productType.value
          )
        : isJlg
          ? (this.loanProductsBasicDetails ?? []).filter(
              (product: LoanProductBasicDetails) => product.productType === LOAN_PRODUCT_TYPE.LOAN
            )
          : this.loanProductsBasicDetails;
    this.productList = selectableProducts ? selectableProducts.sort(this.commons.dynamicSort('name')) : [];
    if (this.loansAccountTemplate) {
      this.addFormControlsBasedOnProductType();
      let loanProductId: number | null = null;
      this.loansAccountDetailsForm.patchValue({
        fundId: this.loansAccountTemplate.fundId,
        submittedOnDate:
          this.loansAccountTemplate.timeline.submittedOnDate &&
          this.dateUtils.parseDate(this.loansAccountTemplate.timeline.submittedOnDate),
        expectedDisbursementDate:
          this.loansAccountTemplate.timeline.expectedDisbursementDate &&
          this.dateUtils.parseDate(this.loansAccountTemplate.timeline.expectedDisbursementDate),
        externalId: this.loansAccountTemplate.externalId
      });
      if (this.loansAccountTemplate.loanProductId) {
        loanProductId = this.loansAccountTemplate.loanProductId;
        this.loansAccountDetailsForm.patchValue({
          loanOfficerId: this.loansAccountTemplate.loanOfficerId,
          loanPurposeId: this.loansAccountTemplate.loanPurposeId,
          linkAccountId: this.loansAccountTemplate.linkedAccount?.id ?? '',
          createStandingInstructionAtDisbursement: this.loansAccountTemplate.createStandingInstructionAtDisbursement,
          originatorExternalId: (this.loansAccountTemplate.originators ?? []).map(
            (originator: LoanOriginator) => originator.externalId
          )
        });
      } else if (this.loanProductService.isWorkingCapital && this.loansAccountTemplate.product) {
        loanProductId = this.loansAccountTemplate.product.id;
      }
      this.productSelected = this.loanProductsBasicDetails.find(
        (p: LoanProductBasicDetails) =>
          p.productType === this.loanProductService.productType.value && p.id === loanProductId
      );
      if (this.productSelected) {
        this.loansAccountDetailsForm.patchValue({
          productId: this.productSelected.shortName
        });
        this.setProductOptions(this.loansAccountTemplate);
        this.loanProductSelected = true;
        this.getProductTemplate(false);
      }
    }
    this.filterFormCtrl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.searchItem();
    });
    this.productData.next(this.productList.slice());
  }

  searchItem(): void {
    if (this.productList) {
      const search: string = this.filterFormCtrl.value.toLowerCase();

      if (!search) {
        this.productData.next(this.productList.slice());
      } else {
        this.productData.next(
          this.productList.filter((option: any) => {
            return (
              option['name'].toLowerCase().indexOf(search) >= 0 ||
              option['shortName'].toLowerCase().indexOf(search) >= 0
            );
          })
        );
      }
    }
  }

  /**
   * Creates loans account details form.
   */
  createLoansAccountDetailsForm() {
    this.loansAccountDetailsForm = this.formBuilder.group({
      productId: [''],
      fundId: [''],
      submittedOnDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      expectedDisbursementDate: [
        '',
        Validators.required
      ],
      externalId: [''],
      originatorExternalId: [[]]
    });
  }

  /**
   * Returns loans account details form value.
   */
  get loansAccountDetails() {
    if (this.productSelected) {
      const { originatorExternalId, ...rest } = this.loansAccountDetailsForm.getRawValue();
      const loanAccountDetails: any = {
        ...rest,
        productId: this.productSelected.id
      };
      // The backend expects the originator(s) as an array of objects with the externalId.
      if (originatorExternalId?.length) {
        loanAccountDetails.originators = originatorExternalId.map((externalId: string) => ({ externalId }));
      }
      return loanAccountDetails;
    }
    return null;
  }

  /**
   * Filters the loan originators catalog by name/externalId and pushes the
   * result to the select-search list.
   */
  private filterOriginators(): void {
    const search = (this.originatorFilterCtrl.value || '').toLowerCase();
    if (!search) {
      this.filteredOriginatorOptions.next(this.originatorOptions.slice());
      return;
    }
    this.filteredOriginatorOptions.next(
      this.originatorOptions.filter(
        (originator) =>
          (originator.externalId || '').toLowerCase().includes(search) ||
          (originator.name || '').toLowerCase().includes(search)
      )
    );
  }

  /** Current trimmed search term typed in the originator select-search. */
  get originatorSearchTerm(): string {
    return (this.originatorFilterCtrl.value || '').trim();
  }

  /**
   * Whether the typed term can be added as a new externalId. Requires the global
   * config to be enabled and no exact match in the catalog.
   */
  get canAddOriginator(): boolean {
    const term = this.originatorSearchTerm;
    return (
      this.originatorCreationEnabled &&
      !!term &&
      !this.originatorOptions.some((originator) => originator.externalId.toLowerCase() === term.toLowerCase())
    );
  }

  /** Builds the display label "name : externalId" (or just externalId when name is empty). */
  originatorLabel(originator: LoanOriginator): string {
    return originator.name ? `${originator.name} : ${originator.externalId}` : originator.externalId;
  }

  /** Label rendered in the select trigger for the currently selected/added value(s). */
  get selectedOriginatorLabel(): string {
    const values: string[] = this.loansAccountDetailsForm?.get('originatorExternalId')?.value ?? [];
    if (!values.length) {
      return '';
    }
    return values
      .map((value) => {
        const match = this.originatorOptions.find((originator) => originator.externalId === value);
        return match ? this.originatorLabel(match) : value;
      })
      .join(', ');
  }

  /**
   * Handles a selection in the originator dropdown. When a chosen value is a
   * newly typed externalId (not in the catalog), it is added as a persistent
   * option so the selection survives once the search filter is cleared.
   */
  onOriginatorSelectionChange(event: MatSelectChange): void {
    const selectedIds: string[] = event.value ?? [];
    const newOriginators = selectedIds
      .filter((externalId) => !this.originatorOptions.some((originator) => originator.externalId === externalId))
      .map((externalId) => ({ id: 0, externalId, name: '', status: 'ACTIVE' }) as LoanOriginator);
    if (newOriginators.length) {
      this.originatorOptions = [
        ...this.originatorOptions,
        ...newOriginators
      ];
    }
    this.originatorFilterCtrl.setValue('');
  }

  /** Clears all the selected loan originator values. */
  clearOriginator($event: Event): void {
    this.loansAccountDetailsForm.get('originatorExternalId')?.setValue([]);
    this.loansAccountDetailsForm.markAsDirty();
    $event.stopPropagation();
  }

  /**
   * Clears the linked savings account, so that saving the loan removes the link. The standing instruction
   * pays from that account, and the server would save it without one and never create it.
   */
  clearLinkedAccount($event: Event): void {
    this.loansAccountDetailsForm.patchValue({ linkAccountId: '', createStandingInstructionAtDisbursement: false });
    this.loansAccountDetailsForm.markAsDirty();
    $event.stopPropagation();
  }

  getLoanProductType(productType: string) {
    return LoanProductService.productTypeLabel(productType);
  }

  productChange(event: MatSelectChange): void {
    const productShortName = event.value;
    // Look in the products offered: a hidden product of another type may share the short name.
    this.productSelected = (this.productList ?? this.loanProductsBasicDetails).find(
      (p: LoanProductBasicDetails) => p.shortName === productShortName
    );
    this.getProductTemplate(true);
  }

  getProductTemplate(emitEvent: boolean): void {
    if (this.productSelected) {
      this.templateRequest?.unsubscribe();
      this.loanProductService.initialize(this.productSelected.productType);
      if (emitEvent) {
        this.loanProductSelected = false;
        this.loansProductType.emit(this.productSelected.productType);
        this.addFormControlsBasedOnProductType();
      }
      this.originationProduct.emit(this.productSelected);
      if (this.loanProductService.isLoanProduct) {
        const entityId = this.loansAccountTemplate.clientId
          ? this.loansAccountTemplate.clientId
          : this.loansAccountTemplate.group
            ? this.loansAccountTemplate.group.id
            : null;

        const isGroup: boolean = this.loansAccountTemplate.clientId ? false : true;
        const jlgGroupId = this.loansAccountTemplate.clientId ? this.loansAccountTemplate.group?.id : null;
        const productTemplate$ = jlgGroupId
          ? this.loansService.getJlgLoansAccountTemplateResource(
              jlgGroupId,
              this.loansAccountTemplate.clientId,
              this.productSelected.id
            )
          : this.loanPerMember
            ? this.loansService.getJlgBulkLoansAccountTemplateResource(entityId, this.productSelected.id)
            : this.loansService.getLoansAccountTemplateResource(entityId, isGroup, this.productSelected.id);
        this.templateRequest = productTemplate$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (response: any) => {
            this.loansAccountProductTemplate.emit(response);
            this.setProductOptions(response);
            this.loanProductSelected = true;
            if (response.createStandingInstructionAtDisbursement) {
              this.loansAccountDetailsForm
                .get('createStandingInstructionAtDisbursement')
                .patchValue(response.createStandingInstructionAtDisbursement);
            }
            this.cdr.markForCheck();
          },
          error: () => this.cdr.markForCheck()
        });
      } else if (this.loanProductService.isWorkingCapital) {
        const entityId = this.loansAccountTemplate.client
          ? this.loansAccountTemplate.client.id
          : this.route.parent.snapshot.params['clientId'];
        this.templateRequest = this.loansService
          .getWorkingCapitalLoansAccountTemplate(entityId, this.productSelected.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (response: any) => {
              this.loansAccountProductTemplate.emit(response);
              this.fundOptions = response.fundOptions;
              if (emitEvent) {
                this.loansAccountDetailsForm.patchValue({
                  fundId: response.loanData.fundId
                });
              }
              this.loanProductSelected = true;
              this.cdr.markForCheck();
            },
            error: () => this.cdr.markForCheck()
          });
      } else {
        log.warn(`${this.productSelected.productType} not implemented`);
      }
    }
  }

  private setProductOptions(template: any): void {
    this.loanOfficerOptions = template.loanOfficerOptions;
    this.loanPurposeOptions = template.loanPurposeOptions;
    this.fundOptions = template.fundOptions;
    this.accountLinkingOptions = template.accountLinkingOptions;
  }

  addFormControlsBasedOnProductType(): void {
    const loanOnlyControls: Record<string, UntypedFormControl> = {
      loanOfficerId: new UntypedFormControl(''),
      loanPurposeId: new UntypedFormControl(''),
      linkAccountId: new UntypedFormControl(''),
      createStandingInstructionAtDisbursement: new UntypedFormControl('')
    };

    if (this.loanProductService.isLoanProduct) {
      Object.entries(loanOnlyControls).forEach(
        ([
          name,
          control
        ]) => {
          if (!this.loansAccountDetailsForm.contains(name)) {
            this.loansAccountDetailsForm.addControl(name, control);
          }
        }
      );
      return;
    }

    Object.keys(loanOnlyControls).forEach((name) => {
      if (this.loansAccountDetailsForm.contains(name)) {
        this.loansAccountDetailsForm.removeControl(name);
      }
    });
  }
}
