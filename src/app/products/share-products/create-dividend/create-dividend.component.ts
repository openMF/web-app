/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services. */
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Create Dividend component.
 */
@Component({
  selector: 'mifosx-create-dividend',
  templateUrl: './create-dividend.component.html',
  styleUrls: ['./create-dividend.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateDividendComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private productService = inject(ProductsService);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private cdr = inject(ChangeDetectorRef);

  /** True from Submit until the request fails, so a second click sends nothing. */
  isSubmitting = false;

  /** Create Dividend Form. */
  createDividendForm: UntypedFormGroup;
  /** Share Product data. */
  shareProductData: any;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  /**
   * Get Share Product data from `Resolver`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Dates} dateUtils Date Utils to format date.
   * @param {ProductsService} productsService Products Service.
   * @param {Router} router Router.
   * @param {SettingsService} settingsService Settings Service.
   */
  constructor() {
    this.route.data.subscribe((data: { shareProduct: any }) => {
      this.shareProductData = data.shareProduct;
    });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.setDividendForm();
  }

  /**
   * Sets Create Dividend from.
   */
  setDividendForm() {
    this.createDividendForm = this.formBuilder.group({
      dividendPeriodStartDate: [
        '',
        Validators.required
      ],
      dividendPeriodEndDate: [
        '',
        Validators.required
      ],
      dividendAmount: [
        '',
        Validators.required
      ]
    });
  }

  /**
   * Submits Create Dividend form.
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }
    const createDividendFormData = this.createDividendForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevStartDate: Date = this.createDividendForm.value.dividendPeriodStartDate;
    const prevEndDate: Date = this.createDividendForm.value.dividendPeriodEndDate;
    if (createDividendFormData.dividendPeriodStartDate instanceof Date) {
      createDividendFormData.dividendPeriodStartDate = this.dateUtils.formatDate(prevStartDate, dateFormat);
    }
    if (createDividendFormData.dividendPeriodEndDate instanceof Date) {
      createDividendFormData.dividendPeriodEndDate = this.dateUtils.formatDate(prevEndDate, dateFormat);
    }
    const data = {
      ...createDividendFormData,
      // The amount input gives the typed text. Fineract reads text with the user's locale, so in Spanish
      // "2500.75" was read as 250075. A number is read as it is.
      dividendAmount: Number(createDividendFormData.dividendAmount),
      dateFormat,
      locale
    };
    this.isSubmitting = true;
    this.productService.createDividend(this.shareProductData.id, data).subscribe({
      next: () => {
        this.router.navigate(['../'], { relativeTo: this.route });
      },
      error: () => {
        // The request failed, so the user can fix it and send it again.
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
  }
}
