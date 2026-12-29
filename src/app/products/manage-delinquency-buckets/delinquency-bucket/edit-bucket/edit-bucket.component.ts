/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Custom Imports. */
import { AgingRange } from '../aging-timeline/aging-scale';
import { BUCKET_EDITOR_IMPORTS, BucketEditor } from '../bucket-editor/bucket-editor';

/** Edit Delinquency Bucket component. */
@Component({
  selector: 'mifosx-edit-bucket',
  templateUrl: '../bucket-editor/bucket-editor.html',
  styleUrls: ['../bucket-editor/bucket-editor.scss'],
  imports: BUCKET_EDITOR_IMPORTS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditBucketComponent extends BucketEditor {
  readonly permission = 'UPDATE_DELINQUENCY_BUCKET';

  private readonly bucketId: string;

  constructor() {
    super();
    const bucket = this.route.snapshot.data['delinquencyBucket'];
    const rule = bucket.minimumPaymentPeriodAndRule;
    this.bucketId = bucket.id;
    this.bucketForm.controls.name.setValue(bucket.name);
    // The name can't be changed.
    this.bucketForm.controls.name.disable();
    if (this.isWorkingCapitalBucket && rule) {
      this.bucketForm.controls.paymentRule.setValue({
        frequency: rule.frequency,
        frequencyType: rule.frequencyType.id,
        minimumPayment: rule.minimumPayment,
        minimumPaymentType: rule.minimumPaymentType.id
      });
    }
    const ids = (bucket.ranges ?? []).map((range: AgingRange) => range.id);
    this.savedIds.set(ids);
    this.pickedIds.set(ids);
  }

  protected send() {
    return this.productsService.updateDelinquencyBucket(this.bucketId, this.payload);
  }

  protected openSaved() {
    this.router.navigate(['../'], this.navigationExtras);
  }
}
