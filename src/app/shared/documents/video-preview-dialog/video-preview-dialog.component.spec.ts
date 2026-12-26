/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect } from '@jest/globals';

import { VideoPreviewDialogComponent } from './video-preview-dialog.component';

async function render(url: Promise<string>): Promise<ComponentFixture<VideoPreviewDialogComponent>> {
  await TestBed.configureTestingModule({
    imports: [
      VideoPreviewDialogComponent,
      NoopAnimationsModule,
      TranslateModule.forRoot()
    ],
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: { name: 'liveness.webm', url } },
      { provide: MatDialogRef, useValue: { close: (): void => undefined } }
    ]
  }).compileComponents();
  const fixture = TestBed.createComponent(VideoPreviewDialogComponent);
  fixture.detectChanges();
  return fixture;
}

describe('VideoPreviewDialogComponent', () => {
  it('shows that the video is on its way, then plays it', async () => {
    let finish: (url: string) => void;
    const fixture = await render(new Promise<string>((resolve) => (finish = resolve)));

    expect(fixture.nativeElement.querySelector('.video-title').textContent).toContain('liveness.webm');
    expect(fixture.nativeElement.querySelector('mat-progress-bar')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('video')).toBeNull();

    finish('blob:clip');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mat-progress-bar')).toBeNull();
    expect(fixture.nativeElement.querySelector('video').getAttribute('src')).toBe('blob:clip');
  });

  it('says so when the video cannot be downloaded', async () => {
    const fixture = await render(Promise.reject(new Error('offline')));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('VideoPreviewFailed');
    expect(fixture.nativeElement.querySelector('mat-progress-bar')).toBeNull();
  });
});
