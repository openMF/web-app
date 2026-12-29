/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DelinquencyBucketBaseComponent } from '../../delinquency-base.component';
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { AgingRange, AgingScale, sortRanges, toScale } from '../aging-timeline/aging-scale';
import { AgingTimelineComponent } from '../aging-timeline/aging-timeline.component';

@Component({
  selector: 'mifosx-view-bucket',
  templateUrl: './view-bucket.component.html',
  styleUrls: ['./view-bucket.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    AgingTimelineComponent,
    FaIconComponent,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewBucketComponent extends DelinquencyBucketBaseComponent {
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private productsService = inject(ProductsService);
  private pendingApproval = inject(PendingApprovalService);

  /** Delinquency Bucket Data. */
  delinquencyBucketData: any;
  /** The ranges of the bucket, from the first day to the last. */
  ranges: AgingRange[] = [];
  scale: AgingScale = toScale([]);

  constructor() {
    super();
    this.route.data.subscribe((data: { delinquencyBucket: any }) => {
      this.delinquencyBucketData = data.delinquencyBucket;
      this.ranges = sortRanges(data.delinquencyBucket.ranges ?? []);
      this.scale = toScale(this.ranges);
    });
  }

  deleteDelinquencyBucket() {
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.delinquencyBucketData.name }
    });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.productsService.deleteDelinquencyBucket(this.delinquencyBucketData.id).subscribe((result) => {
          if (this.pendingApproval.handle(result)) {
            return;
          }
          this.router.navigate(['../'], { relativeTo: this.route });
        });
      }
    });
  }
}
