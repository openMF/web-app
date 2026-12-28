/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { TreasurySection } from '../shared/treasury-section';
import { TreasuryStatusComponent } from '../shared/treasury-status.component';
import { AuthorizationRequest, BatchDetail } from '../treasury.models';
import { TreasuryService } from '../treasury.service';

/** How far the processing of one batch came, with the way to its authorization request (WEB-1704). */
@Component({
  selector: 'mifosx-treasury-batch-detail',
  templateUrl: './batch-detail.component.html',
  styleUrls: ['./batch-detail.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatIcon,
    MatProgressBar,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BatchDetailComponent {
  private readonly api = inject(TreasuryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('batchId'));
  readonly batch = new TreasurySection<BatchDetail>(this.destroyRef);
  /** The last authorization request of the batch, which also names its branch; `null` before the first. */
  readonly request = new TreasurySection<AuthorizationRequest | null>(this.destroyRef);

  constructor() {
    this.load();
  }

  load(): void {
    this.batch.load(this.api.getBatch(this.id), (error) => {
      if (!error) {
        this.loadRequest();
      }
    });
  }

  /** On its own, because the progress of the batch is worth showing without it. */
  loadRequest(): void {
    const { id, reference } = this.batch.value()!.batch;
    // The reference also finds batches it is only a part of. The newest request comes first.
    this.request.load(
      this.api
        .getAuthorizations({ reference }, { offset: 0, limit: 50 })
        .pipe(map(({ pageItems }) => pageItems.find((request) => request.batchId === id) ?? null))
    );
  }
}
