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
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { EMPTY } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

/** Custom Services */
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

import { Dates } from 'app/core/utils/dates';
/**
 * Savings Account Details Step
 */
@Component({
  selector: 'mifosx-savings-account-details-step',
  templateUrl: './savings-account-details-step.component.html',
  styleUrls: ['./savings-account-details-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsAccountDetailsStepComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private savingsService = inject(SavingsService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);

  /** Savings Account Template */
  @Input() savingsAccountTemplate: any;

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Product Data */
  productData: any;
  /** Field Officer Data */
  fieldOfficerData: any;
  /** For edit savings form */
  isFieldOfficerPatched = false;
  /** Savings Account Details Form */
  savingsAccountDetailsForm: FormGroup;

  savingsProductSelected = false;

  /** Savings Account Template with product data  */
  @Output() savingsAccountProductTemplate = new EventEmitter();

  /**
   * Sets share account details form.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {SavingsService} savingsService Savings Service.
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.createSavingsAccountDetailsForm();
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.buildDependencies();
    if (this.savingsAccountTemplate) {
      this.productData = this.savingsAccountTemplate.productOptions;
      if (this.savingsAccountTemplate.savingsProductId) {
        this.savingsAccountDetailsForm.patchValue({
          productId: this.savingsAccountTemplate.savingsProductId,
          submittedOnDate:
            this.savingsAccountTemplate.timeline.submittedOnDate &&
            this.dateUtils.parseDate(this.savingsAccountTemplate.timeline.submittedOnDate),
          externalId: this.savingsAccountTemplate.externalId
        });
      } else {
        this.savingsAccountDetailsForm.patchValue({
          submittedOnDate: this.settingsService.businessDate
        });
      }
    }
  }

  /**
   * Creates savings account details form.
   */
  createSavingsAccountDetailsForm() {
    this.savingsAccountDetailsForm = this.formBuilder.group({
      productId: [
        '',
        Validators.required
      ],
      submittedOnDate: [
        '',
        Validators.required
      ],
      fieldOfficerId: [''],
      externalId: ['']
    });
  }

  /**
   * Fetches savings account product template on productId value changes
   */
  buildDependencies() {
    const entityId = this.savingsAccountTemplate.groupId || this.savingsAccountTemplate.clientId;
    this.savingsAccountDetailsForm
      .get('productId')
      .valueChanges.pipe(
        switchMap((productId: string) =>
          this.savingsService
            .getSavingsAccountTemplate(entityId, productId, this.savingsAccountTemplate.groupId ? true : false)
            .pipe(catchError(() => EMPTY))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response: any) => {
        this.fieldOfficerData = response.fieldOfficerOptions;
        this.savingsProductSelected = true;
        if (!this.isFieldOfficerPatched && this.savingsAccountTemplate.fieldOfficerId) {
          this.savingsAccountDetailsForm.get('fieldOfficerId').patchValue(this.savingsAccountTemplate.fieldOfficerId);
          this.isFieldOfficerPatched = true;
        } else {
          this.savingsAccountDetailsForm.get('fieldOfficerId').patchValue('');
        }
        // Last, because the create page refreshes the steps when it gets the product.
        this.savingsAccountProductTemplate.emit(response);
      });
  }

  /**
   * Returns savings account form value.
   */
  get savingsAccountDetails() {
    return this.savingsAccountDetailsForm.getRawValue();
  }
}
