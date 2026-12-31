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
import { BUCKET_EDITOR_IMPORTS, BucketEditor } from '../bucket-editor/bucket-editor';

/** Create Delinquency Bucket component. */
@Component({
  selector: 'mifosx-create-bucket',
  templateUrl: '../bucket-editor/bucket-editor.html',
  styleUrls: ['../bucket-editor/bucket-editor.scss'],
  imports: BUCKET_EDITOR_IMPORTS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateBucketComponent extends BucketEditor {
  readonly permission = 'CREATE_DELINQUENCY_BUCKET';

  protected send() {
    return this.productsService.createDelinquencyBucket(this.payload);
  }

  protected openSaved(response: { resourceId: number }) {
    this.router.navigate(
      [
        '../',
        response.resourceId
      ],
      this.navigationExtras
    );
  }
}
