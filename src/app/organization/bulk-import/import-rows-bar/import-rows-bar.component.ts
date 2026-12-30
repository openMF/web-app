/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { RowCounts } from '../bulk-import-presentation';

/**
 * Import Rows Bar Component.
 *
 * A bar split by what became of the rows of an import: imported, failed or without a result.
 */
@Component({
  selector: 'mifosx-import-rows-bar',
  templateUrl: './import-rows-bar.component.html',
  styleUrls: ['./import-rows-bar.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportRowsBarComponent {
  readonly counts = input.required<RowCounts>();
  /** Whether to write the numbers under the bar. */
  readonly legend = input(false);
  /** Whether the server is still working on the rows without a result. */
  readonly running = input(false);

  readonly parts = computed(() => {
    const { imported, failed, open } = this.counts();
    return [
      { kind: 'imported', label: 'labels.inputs.Success Count', count: imported },
      { kind: 'failed', label: 'labels.inputs.Failure Count', count: failed },
      { kind: 'open', label: 'bulkImport.noResult', count: open }
    ].filter((part) => part.count > 0);
  });
}
