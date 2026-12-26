/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle
} from '@angular/material/dialog';
import { MatProgressBar } from '@angular/material/progress-bar';
import { CdkScrollable } from '@angular/cdk/scrolling';

/** Custom Components */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { VideoPlayerComponent } from '../video-player/video-player.component';

export interface VideoPreviewDialogData {
  /** Document name, shown as the dialog title. */
  name: string;
  /** Resolves to the address of the video once it has been downloaded. */
  url: Promise<string>;
}

/**
 * Video viewer.
 *
 * Videos get their own dialog rather than a slide in the document lightbox: the lightbox downloads
 * every slide before it opens, so one large recording would hold up all the images next to it. The
 * dialog opens at once and shows that the video is on its way.
 */
@Component({
  selector: 'mifosx-video-preview-dialog',
  templateUrl: './video-preview-dialog.component.html',
  styleUrls: ['./video-preview-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    CdkScrollable,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    MatProgressBar,
    VideoPlayerComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class VideoPreviewDialogComponent implements OnInit {
  readonly data = inject<VideoPreviewDialogData>(MAT_DIALOG_DATA);

  readonly url = signal('');
  readonly failed = signal(false);

  ngOnInit(): void {
    this.data.url.then(
      (url) => this.url.set(url),
      () => this.failed.set(true)
    );
  }
}
