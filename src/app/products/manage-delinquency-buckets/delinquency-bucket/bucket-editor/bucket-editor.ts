/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { DestroyRef, Directive, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';

/** rxjs Imports. */
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';

/** Custom Imports. */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { StringEnumOptionData } from 'app/shared/models/option-data.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DelinquencyBucketBaseComponent } from '../../delinquency-base.component';
import { AgingRange } from '../aging-timeline/aging-scale';
import { RangePickerComponent } from '../range-picker/range-picker.component';

/** What the template of the editor needs. */
export const BUCKET_EDITOR_IMPORTS = [
  ...STANDALONE_SHARED_IMPORTS,
  RangePickerComponent
];

/** The template of a working capital bucket, which has more than the ranges. */
interface BucketTemplate {
  rangesOptions?: AgingRange[];
  frequencyTypeOptions?: StringEnumOptionData[];
  minimumPaymentOptions?: StringEnumOptionData[];
}

/** The form that the pages to create and to edit a delinquency bucket share. */
@Directive()
export abstract class BucketEditor extends DelinquencyBucketBaseComponent {
  protected productsService = inject(ProductsService);
  protected router = inject(Router);
  protected pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);

  /** The permission needed to submit. */
  abstract readonly permission: string;

  readonly bucketForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: Validators.required }),
    /** Only working capital buckets have a payment rule. */
    paymentRule: new FormGroup({
      frequency: new FormControl<number | null>(null, [
        Validators.required,
        Validators.pattern('^(0*[1-9][0-9]*)$')
      ]),
      frequencyType: new FormControl<string | null>(null, Validators.required),
      minimumPayment: new FormControl<number | null>(null, [
        Validators.required,
        Validators.min(0.01)
      ]),
      minimumPaymentType: new FormControl<string | null>(null, Validators.required)
    })
  });

  readonly rangeOptions: AgingRange[];
  readonly frequencyTypeOptions: StringEnumOptionData[];
  readonly minimumPaymentOptions: StringEnumOptionData[];

  /** Ids of the ranges in the bucket. */
  readonly pickedIds = signal<readonly number[]>([]);
  protected readonly savedIds = signal<readonly number[]>([]);
  readonly rangesChanged = computed(
    () =>
      this.pickedIds().length !== this.savedIds().length || this.pickedIds().some((id) => !this.savedIds().includes(id))
  );
  /** True while the request is running, so a second click can't send it again. */
  readonly isSubmitting = signal(false);

  constructor() {
    super();
    // For a regular bucket, the route loads only the list of ranges.
    const template: AgingRange[] | BucketTemplate = this.route.snapshot.data['delinquencyBucketsTemplateData'];
    const bucketTemplate: BucketTemplate = Array.isArray(template) ? { rangesOptions: template } : (template ?? {});
    this.rangeOptions = bucketTemplate.rangesOptions ?? [];
    this.frequencyTypeOptions = bucketTemplate.frequencyTypeOptions ?? [];
    this.minimumPaymentOptions = bucketTemplate.minimumPaymentOptions ?? [];
    if (this.isRegularBucket) {
      this.bucketForm.controls.paymentRule.disable();
    }
  }

  get canSubmit(): boolean {
    // On the edit page all the fields can be disabled, and such a form is never `valid`.
    return (
      !this.bucketForm.invalid &&
      this.pickedIds().length > 0 &&
      (this.bucketForm.dirty || this.rangesChanged()) &&
      !this.isSubmitting()
    );
  }

  get payload() {
    const { name, paymentRule } = this.bucketForm.getRawValue();
    return {
      bucketType: this.isWorkingCapitalBucket ? 'WORKING_CAPITAL' : 'REGULAR',
      name,
      ...(this.isWorkingCapitalBucket && { minimumPaymentPeriodAndRule: paymentRule }),
      ranges: this.pickedIds()
    };
  }

  submit() {
    if (!this.canSubmit) {
      return;
    }
    this.isSubmitting.set(true);
    this.send()
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        if (!this.pendingApproval.handle(response, ['../'], this.navigationExtras)) {
          this.openSaved(response);
        }
      });
  }

  protected get navigationExtras() {
    return { queryParams: { bucketType: this.delinquencyBucketType.value }, relativeTo: this.route };
  }

  /** Sends the bucket to Fineract. */
  protected abstract send(): Observable<any>;

  /** Opens the bucket after it was saved. */
  protected abstract openSaved(response: any): void;
}
