/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, Input, Output, EventEmitter, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { SettingsService } from 'app/settings/settings.service';
import { EMPTY } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { SharesService } from 'app/shares/shares.service';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

import { Dates } from 'app/core/utils/dates';
/**
 * Shares Account Details Step
 */
@Component({
  selector: 'mifosx-shares-account-details-step',
  templateUrl: './shares-account-details-step.component.html',
  styleUrls: ['./shares-account-details-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SharesAccountDetailsStepComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private sharesService = inject(SharesService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);

  /** Shares Account Template */
  @Input() sharesAccountTemplate: any;

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Product Data */
  productData: any;
  /** Shares Account Details Form */
  sharesAccountDetailsForm: UntypedFormGroup;

  /** Shares Account Template with product data  */
  @Output() sharesAccountProductTemplate = new EventEmitter();

  /**
   * Sets share account details form.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {SharesService} sharesService Shares Service.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.createSharesAccountDetailsForm();
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.buildDependencies();
    if (this.sharesAccountTemplate) {
      this.productData = this.sharesAccountTemplate.productOptions;
      if (this.sharesAccountTemplate.productId) {
        this.sharesAccountDetailsForm.patchValue({
          productId: this.sharesAccountTemplate.productId,
          submittedDate:
            this.sharesAccountTemplate.timeline.submittedOnDate &&
            this.dateUtils.parseDate(this.sharesAccountTemplate.timeline.submittedOnDate),
          externalId: this.sharesAccountTemplate.externalId
        });
      }
    }
  }

  /**
   * Creates shares account details form.
   */
  createSharesAccountDetailsForm() {
    this.sharesAccountDetailsForm = this.formBuilder.group({
      productId: [
        '',
        Validators.required
      ],
      submittedDate: [
        '',
        Validators.required
      ],
      externalId: ['']
    });
  }

  /**
   * Fetches shares account product template on productId value changes
   */
  buildDependencies() {
    const clientId = this.sharesAccountTemplate.clientId;
    const productIdControl = this.sharesAccountDetailsForm.get('productId');
    /** Product of the template the steps show now */
    let loadedProductId: any = '';
    // switchMap drops the answer for a product the user has already changed. The template
    // carries the productId it was asked for, so the steps know which product it belongs to.
    productIdControl.valueChanges
      .pipe(
        switchMap((productId: string) =>
          this.sharesService.getSharesAccountTemplate(clientId, productId).pipe(
            map((response: any) => ({ ...response, productId })),
            catchError(() => {
              // Go back to the product the steps show, so a submit never pairs one product with the
              // data of another. Returning EMPTY keeps the subscription, so other products still load.
              productIdControl.setValue(loadedProductId, { emitEvent: false });
              return EMPTY;
            })
          )
        )
      )
      .subscribe((response: any) => {
        loadedProductId = response.productId;
        this.sharesAccountProductTemplate.emit(response);
      });
  }

  /**
   * Returns shares account form value.
   */
  get sharesAccountDetails() {
    return this.sharesAccountDetailsForm.value;
  }
}
