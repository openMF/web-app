/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from '@jest/globals';

import { VideoPlayerComponent } from './video-player.component';

describe('VideoPlayerComponent', () => {
  let fixture: ComponentFixture<VideoPlayerComponent>;

  /** jsdom has no media support, so the element is told what the browser would have found. */
  function describeVideo(facts: { duration: number; videoWidth: number }): HTMLVideoElement {
    const video = fixture.nativeElement.querySelector('video');
    let time = 0;
    Object.defineProperties(video, {
      duration: { configurable: true, value: facts.duration },
      videoWidth: { configurable: true, value: facts.videoWidth },
      currentTime: { configurable: true, get: () => time, set: (value: number) => (time = value) }
    });
    return video;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        VideoPlayerComponent,
        TranslateModule.forRoot()
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(VideoPlayerComponent);
    fixture.componentRef.setInput('src', 'blob:clip');
    fixture.componentRef.setInput('name', 'liveness.webm');
    fixture.detectChanges();
  });

  it('plays the video with the controls of the browser', () => {
    const video = describeVideo({ duration: 6, videoWidth: 360 });
    video.dispatchEvent(new Event('loadedmetadata'));
    fixture.detectChanges();

    expect(video.controls).toBe(true);
    expect(video.getAttribute('src')).toBe('blob:clip');
    expect(video.getAttribute('aria-label')).toBe('liveness.webm');
    expect(video.currentTime).toBe(0);
  });

  it('finds the length of a recording that does not state it, then goes back to the start', () => {
    const video = describeVideo({ duration: Infinity, videoWidth: 360 });
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(video.currentTime).toBeGreaterThan(1e9);

    Object.defineProperty(video, 'duration', { configurable: true, value: 6 });
    video.dispatchEvent(new Event('durationchange'));
    expect(video.currentTime).toBe(0);

    // From then on the position belongs to the person watching.
    video.currentTime = 3;
    video.dispatchEvent(new Event('durationchange'));
    expect(video.currentTime).toBe(3);
  });

  it.each([
    [
      'cannot be played',
      'error',
      360
    ],
    [
      'has sound but no picture the browser can decode',
      'loadedmetadata',
      0
    ]
  ])('explains a video that %s', (_reason, event, videoWidth) => {
    describeVideo({ duration: 6, videoWidth: videoWidth as number }).dispatchEvent(new Event(event as string));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('video')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('VideoPreviewFailed');
  });

  it('gives another video a fresh start after one that failed', () => {
    fixture.nativeElement.querySelector('video').dispatchEvent(new Event('error'));
    fixture.componentRef.setInput('src', 'blob:other');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('video').getAttribute('src')).toBe('blob:other');
  });
});
