/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Import Drop Zone Component.
 *
 * Takes one Excel file, dropped or selected.
 */
@Component({
  selector: 'mifosx-import-drop-zone',
  templateUrl: './import-drop-zone.component.html',
  styleUrls: ['./import-drop-zone.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportDropZoneComponent {
  /** Translation key of the text under the title. */
  readonly hint = input<string>();
  readonly fileSelected = output<File>();

  readonly dragging = signal(false);

  onDragOver(event: DragEvent): void {
    // Without this the browser opens the dropped file.
    event.preventDefault();
    this.dragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.select(event.dataTransfer?.files);
  }

  onSelect(input: HTMLInputElement): void {
    this.select(input.files);
    // Lets the same file be selected again after it was corrected.
    input.value = '';
  }

  private select(files: FileList | null | undefined): void {
    if (files?.length) {
      this.fileSelected.emit(files[0]);
    }
  }
}
