/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, it, expect, jest, afterEach } from '@jest/globals';

import { asPlayableVideo, canThumbnailVideo, captureVideoFrame, playableVideoType } from './video.utils';

describe('video utils', () => {
  describe('playableVideoType', () => {
    it.each([
      [
        'clip.mp4',
        'video/mp4'
      ],
      [
        'clip.m4v',
        'video/mp4'
      ],
      [
        'clip.webm',
        'video/webm'
      ],
      [
        'CLIP.WEBM',
        'video/webm'
      ],
      [
        'clip.mov',
        'video/mp4'
      ]
    ])('plays %s as %s', (fileName, expected) => {
      expect(playableVideoType(undefined, fileName)).toBe(expected);
      expect(playableVideoType('application/octet-stream', fileName)).toBe(expected);
    });

    it('goes by the content type when there is one, ignoring its parameters', () => {
      expect(playableVideoType('video/webm;codecs=vp8,opus', 'recording')).toBe('video/webm');
      expect(playableVideoType('video/quicktime', 'recording')).toBe('video/mp4');
      expect(playableVideoType('video/mp4', 'recording.webm')).toBe('video/mp4');
    });

    it('leaves everything else alone', () => {
      expect(playableVideoType(undefined, 'clip.avi')).toBeUndefined();
      expect(playableVideoType('application/json', 'evidence.json')).toBeUndefined();
      expect(playableVideoType()).toBeUndefined();
    });

    it.each([
      'constructor',
      '__proto__',
      'toString'
    ])('is not fooled by an extension named like an object property: %s', (name) => {
      expect(playableVideoType(name, `evidence.${name}`)).toBeUndefined();
    });
  });

  it('makes a thumbnail only of videos known to be small', () => {
    expect(canThumbnailVideo(20 * 1024 * 1024)).toBe(true);
    expect(canThumbnailVideo(20 * 1024 * 1024 + 1)).toBe(false);
    expect(canThumbnailVideo(undefined)).toBe(false);
    expect(canThumbnailVideo(null)).toBe(false);
    expect(canThumbnailVideo(NaN)).toBe(false);
  });

  describe('asPlayableVideo', () => {
    it('keeps a blob that is already labelled as the browser wants it', () => {
      const blob = new Blob(['x'], { type: 'video/webm;codecs=vp8' });

      expect(asPlayableVideo(blob, 'clip.webm')).toBe(blob);
    });

    it('labels a QuickTime or generic download as playable', () => {
      expect(asPlayableVideo(new Blob(['x'], { type: 'video/quicktime' }), 'clip.mov').type).toBe('video/mp4');
      expect(asPlayableVideo(new Blob(['x'], { type: 'application/octet-stream' }), 'clip.webm').type).toBe(
        'video/webm'
      );
      expect(asPlayableVideo(new Blob(['x']), 'recording', 'video/webm').type).toBe('video/webm');
    });
  });

  describe('captureVideoFrame', () => {
    const drawImage = jest.fn();

    /** jsdom has no media support, so the element answers the way a browser would. */
    function stubVideo(duration: number, videoWidth: number, playable = true) {
      const video: any = document.createElement('video');
      let time = 0;
      let source = '';
      const emit = (name: string) => queueMicrotask(() => video.dispatchEvent(new Event(name)));
      Object.defineProperties(video, {
        duration: { value: duration },
        videoWidth: { value: videoWidth },
        videoHeight: { value: videoWidth * 2 },
        src: {
          get: () => source,
          set: (value: string) => {
            source = value;
            emit(playable ? 'loadeddata' : 'error');
          }
        },
        currentTime: {
          get: () => time,
          set: (value: number) => {
            time = value;
            emit('seeked');
          }
        },
        load: { value: jest.fn() }
      });
      const create = document.createElement.bind(document);
      jest
        .spyOn(document, 'createElement')
        .mockImplementation(((tag: string) => (tag === 'video' ? video : create(tag))) as any);
      jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as any);
      jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,ZnJhbWU=');
      return video;
    }

    afterEach(() => {
      jest.restoreAllMocks();
      drawImage.mockClear();
    });

    it('draws a frame from just inside the recording, scaled down', async () => {
      const video = stubVideo(6, 960);

      await expect(captureVideoFrame('blob:clip')).resolves.toBe('data:image/jpeg;base64,ZnJhbWU=');

      expect(video.currentTime).toBe(0.5);
      expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 480, 960);
      expect(video.load).toHaveBeenCalled();
    });

    it('stays inside a very short clip, and copes with a recording of unstated length', async () => {
      const short = stubVideo(0.4, 480);
      await captureVideoFrame('blob:short');
      expect(short.currentTime).toBe(0.2);
      jest.restoreAllMocks();

      const live = stubVideo(Infinity, 480);
      await captureVideoFrame('blob:live');
      expect(live.currentTime).toBe(0.5);
    });

    it('rejects a video the browser cannot play or whose picture it cannot decode', async () => {
      const broken = stubVideo(6, 480, false);
      await expect(captureVideoFrame('blob:broken')).rejects.toThrow('cannot play');
      expect(broken.load).toHaveBeenCalled();
      jest.restoreAllMocks();

      stubVideo(6, 0);
      await expect(captureVideoFrame('blob:sound-only')).rejects.toThrow('no picture');
      expect(drawImage).not.toHaveBeenCalled();
    });
  });
});
