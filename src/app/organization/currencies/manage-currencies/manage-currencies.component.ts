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
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnChanges,
  SimpleChanges,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { FormBuilder, FormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';

/** Custom Dialogs */
import { DeleteDialogComponent } from '../../../shared/delete-dialog/delete-dialog.component';

/** Custom Services */
import { AlertService } from 'app/core/alert/alert.service';
import { OrganizationService } from '../../organization.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/** Custom Dialog Component */
import { ContinueSetupDialogComponent } from '../../../configuration-wizard/continue-setup-dialog/continue-setup-dialog.component';
import { ReplaySubject } from 'rxjs';
import { Currency } from 'app/shared/models/general.model';
import { NgxMatSelectSearchModule } from 'ngx-mat-select-search';
import { AsyncPipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatGridList, MatGridTile } from '@angular/material/grid-list';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Manage Currencies component.
 */
@Component({
  selector: 'mifosx-manage-currencies',
  templateUrl: './manage-currencies.component.html',
  styleUrls: ['./manage-currencies.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    NgxMatSelectSearchModule,
    FaIconComponent,
    MatGridList,
    MatGridTile,
    AsyncPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageCurrenciesComponent implements OnInit, AfterViewInit, OnChanges {
  private route = inject(ActivatedRoute);
  private formBuilder = inject(FormBuilder);
  private organizationservice = inject(OrganizationService);
  private alertService = inject(AlertService);
  dialog = inject(MatDialog);
  private router = inject(Router);
  private translateService = inject(TranslateService);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private pendingApproval = inject(PendingApprovalService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  //** Defining PlaceHolders for the search bar */
  placeHolderLabel = '';
  noEntriesFoundLabel = '';
  /** Selected Currencies data. */
  selectedCurrencies: any[];
  /** Currency options data */
  currencyList: Currency[] = [];
  /** Currency form */
  currencyForm: any;
  /** Whether an update request is currently in flight. */
  isSubmitting = false;

  /** Currency form reference */
  @ViewChild('formRef', { static: true }) formRef: any;
  @ViewChild('currencyFormRef') currencyFormRef: ElementRef<any>;
  @ViewChild('templateCurrencyFormRef') templateCurrencyFormRef: TemplateRef<any>;

  /** Currency data. */
  protected currencyData: ReplaySubject<Currency[]> = new ReplaySubject<Currency[]>(1);

  /** control for the filter select */
  protected filterFormCtrl: FormControl = new FormControl('');

  /**
   * Retrieves the currency data from `resolve`.
   * @param {ActivatedRoute} route Activated Route
   * @param {FormBuilder} formBuilder Form Builder
   * @param {OrganizationService} organizationservice Organization Service
   * @param {MatDialog} dialog Mat Dialog
   */
  constructor() {
    this.route.parent.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { currencies: any }) => {
      this.selectedCurrencies = data.currencies.selectedCurrencyOptions;
      this.currencyList = data.currencies.currencyOptions;
    });
  }

  ngOnInit() {
    this.placeHolderLabel = this.translateService.instant('labels.text.Search');
    this.noEntriesFoundLabel = this.translateService.instant('labels.text.No data found');
    this.filterFormCtrl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.searchItem();
    });
    this.createCurrencyForm();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.currencyList) {
      this.currencyData.next(this.currencyList.slice());
    }
  }

  /**
   * Creates the currency form.
   */
  createCurrencyForm() {
    this.currencyForm = this.formBuilder.group({
      currency: [
        '',
        Validators.required
      ]
    });
  }

  searchItem(): void {
    if (this.currencyList) {
      const search: string = this.filterFormCtrl.value.toLowerCase();

      if (!search) {
        this.currencyData.next(this.currencyList.slice());
      } else {
        this.currencyData.next(
          this.currencyList.filter((option: Currency) => {
            return option.name.toLowerCase().indexOf(search) >= 0 || option.code.toLowerCase().indexOf(search) >= 0;
          })
        );
      }
    }
  }

  /**
   * Adds a new currency to the list.
   */
  addCurrency() {
    const newCurrency = this.currencyForm.value.currency;
    if (!newCurrency || this.isSubmitting) {
      return;
    }
    const selectedCurrencyCodes: any[] = this.selectedCurrencies.map((currency) => currency.code);
    if (selectedCurrencyCodes.includes(newCurrency.code)) {
      this.alertService.alert({
        type: 'error',
        message: this.translateService.instant('labels.text.This currency has already been added')
      });
      this.formRef.resetForm();
      return;
    }
    selectedCurrencyCodes.push(newCurrency.code);
    this.isSubmitting = true;
    this.organizationservice
      .updateCurrencies(selectedCurrencyCodes)
      .pipe(
        take(1),
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((response: any) => {
        if (this.pendingApproval.handle(response)) {
          this.formRef.resetForm();
          return;
        }
        this.selectedCurrencies.push(newCurrency);
        this.formRef.resetForm();
        if (this.configurationWizardService.showCurrencyForm) {
          this.configurationWizardService.showCurrencyForm = false;
          this.openDialog();
        }
      });
  }

  /**
   * Deletes Currency
   * @param {string} currencyCode Currency Code
   * @param {number} index Index
   */
  deleteCurrency(currencyCode: string, _index: number) {
    if (this.isSubmitting) {
      return;
    }
    const deleteCurrencyDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `currency: ${currencyCode}` }
    });
    deleteCurrencyDialogRef.afterClosed().subscribe((response: any) => {
      if (!response?.delete || this.isSubmitting) {
        return;
      }
      const selectedCurrencyCodes = this.selectedCurrencies
        .filter((currency) => currency.code !== currencyCode)
        .map((currency) => currency.code);
      this.isSubmitting = true;
      this.organizationservice
        .updateCurrencies(selectedCurrencyCodes)
        .pipe(
          take(1),
          finalize(() => {
            this.isSubmitting = false;
            this.cdr.markForCheck();
          })
        )
        .subscribe((apiResponse: any) => {
          if (this.pendingApproval.handle(apiResponse)) {
            return;
          }
          const currentIndex = this.selectedCurrencies.findIndex((currency) => currency.code === currencyCode);
          if (currentIndex !== -1) {
            this.selectedCurrencies.splice(currentIndex, 1);
          }
          this.formRef.resetForm();
        });
    });
  }

  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  ngAfterViewInit() {
    if (this.configurationWizardService.showCurrencyForm) {
      setTimeout(() => {
        this.showPopover(this.templateCurrencyFormRef, this.currencyFormRef.nativeElement, 'bottom', true);
      });
    }
  }

  nextStep() {
    this.configurationWizardService.showCurrencyForm = false;
    this.configurationWizardService.showCreateHoliday = true;
    this.router.navigate(['/organization']);
  }

  previousStep() {
    this.configurationWizardService.showCurrencyForm = false;
    this.configurationWizardService.showCurrencyList = true;
    this.router.navigate(['/organization/currencies']);
  }

  openDialog() {
    const continueSetupDialogRef = this.dialog.open(ContinueSetupDialogComponent, {
      data: {
        stepName: 'currency'
      }
    });
    continueSetupDialogRef.afterClosed().subscribe((response?: { step?: number }) => {
      if (!response) {
        return;
      }
      if (response.step === 1) {
        this.configurationWizardService.showCurrencyForm = false;
        this.router.navigate(['../'], { relativeTo: this.route });
      } else if (response.step === 2) {
        this.configurationWizardService.showCurrencyForm = true;
        this.router.routeReuseStrategy.shouldReuseRoute = () => false;
        this.router.onSameUrlNavigation = 'reload';
        this.router.navigate(['/organization/currencies/manage']);
      } else if (response.step === 3) {
        this.configurationWizardService.showCurrencyForm = false;
        this.configurationWizardService.showCreateHoliday = true;
        this.router.navigate(['/organization']);
      }
    });
  }
}
