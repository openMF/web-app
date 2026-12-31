/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnChanges, input, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/** Far beyond any recording: a seek to it makes the browser walk to the real end. */
const PAST_THE_END = Number.MAX_SAFE_INTEGER;

/**
 * Video with the browser's own controls. Which videos play depends on the browser and the codec, not
 * only on the file extension, so a video that cannot be played is explained instead of leaving an
 * empty player.
 */
@Component({
  selector: 'mifosx-video-player',
  templateUrl: './video-player.component.html',
  styleUrls: ['./video-player.component.scss'],
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class VideoPlayerComponent implements OnChanges {
  readonly src = input.required<string>();
  /** Accessible name of the player. */
  readonly name = input('');

  readonly failed = signal(false);
  private measuring = false;

  ngOnChanges(): void {
    this.failed.set(false);
    this.measuring = false;
  }

  onMetadata(video: HTMLVideoElement): void {
    // A browser that knows the container but not the video codec plays the sound alone.
    if (!video.videoWidth) {
      this.failed.set(true);
      return;
    }
    // A recording made in a browser does not state its length, so the seek bar would not work until
    // the video has been played to the end. Jumping there once lets the browser find the length.
    if (video.duration === Infinity) {
      this.measuring = true;
      video.currentTime = PAST_THE_END;
    }
  }

  onDurationChange(video: HTMLVideoElement): void {
    if (this.measuring && Number.isFinite(video.duration)) {
      this.measuring = false;
      video.currentTime = 0;
    }
  }
}
