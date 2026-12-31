/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Extensions of the video files browsers can play, with the content type to play them as. A .mov is
 * offered as MP4 on purpose: both are the same container family, and browsers that decode the
 * streams inside still turn down anything labelled `video/quicktime`.
 */
const VIDEO_TYPE_BY_EXTENSION = new Map([
  [
    'mp4',
    'video/mp4'
  ],
  [
    'm4v',
    'video/mp4'
  ],
  [
    'mov',
    'video/mp4'
  ],
  [
    'webm',
    'video/webm'
  ]
]);

const PLAYABLE_TYPE_BY_MIME_TYPE = new Map([
  [
    'video/mp4',
    'video/mp4'
  ],
  [
    'video/x-m4v',
    'video/mp4'
  ],
  [
    'video/quicktime',
    'video/mp4'
  ],
  [
    'video/webm',
    'video/webm'
  ]
]);

/** Above this size a card keeps its icon: a still is not worth downloading the whole recording. */
const MAX_THUMBNAIL_BYTES = 20 * 1024 * 1024;

const THUMBNAIL_WIDTH = 480;
const THUMBNAIL_TIMEOUT_MS = 10000;

/** Drop any `; codecs=...` parameters, which recorders routinely add to the type they declare. */
function mediaType(mimeType: string | undefined): string {
  return (mimeType ?? '').split(';', 1)[0].trim().toLowerCase();
}

function extensionOf(fileName: string | undefined): string {
  return (fileName ?? '').split('.').pop()?.toLowerCase() ?? '';
}

/**
 * The content type to play a file as, or undefined when it is not a video we support. The content
 * type is the better source; the extension covers servers that send a generic one.
 */
export function playableVideoType(mimeType?: string, fileName?: string): string | undefined {
  return PLAYABLE_TYPE_BY_MIME_TYPE.get(mediaType(mimeType)) ?? VIDEO_TYPE_BY_EXTENSION.get(extensionOf(fileName));
}

/** Whether a video is known to be small enough to download just for its card. An unknown size is not. */
export function canThumbnailVideo(size: unknown): boolean {
  return typeof size === 'number' && size >= 0 && size <= MAX_THUMBNAIL_BYTES;
}

/** Label the blob with a type the browser accepts. The bytes are not touched. */
export function asPlayableVideo(blob: Blob, fileName?: string, mimeType?: string): Blob {
  const type = playableVideoType(blob.type, undefined) ?? playableVideoType(mimeType, fileName);
  return !type || mediaType(blob.type) === type ? blob : new Blob([blob], { type });
}

/**
 * Draw one frame of a video as a JPEG data URL, for use as a thumbnail. Taken a moment into the
 * recording, because the very first frame is often still black. Rejects when the browser cannot
 * decode the video.
 */
export async function captureVideoFrame(url: string): Promise<string> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await nextEvent(video, 'loadeddata', () => (video.src = url));
    if (!video.videoWidth) {
      throw new Error('The video has no picture the browser can decode.');
    }
    // A recording made in a browser does not state its length, which then reads as Infinity.
    const instant = Number.isFinite(video.duration) ? Math.min(0.5, video.duration / 2) : 0.5;
    await nextEvent(video, 'seeked', () => (video.currentTime = instant));

    const canvas = document.createElement('canvas');
    canvas.width = Math.min(THUMBNAIL_WIDTH, video.videoWidth);
    canvas.height = Math.round((video.videoHeight * canvas.width) / video.videoWidth);
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas is not available.');
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    // Dropping the source is what makes the browser free the decoder.
    video.removeAttribute('src');
    video.load();
  }
}

function nextEvent(video: HTMLVideoElement, name: string, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const settle = (finish: () => void) => {
      clearTimeout(timer);
      video.removeEventListener(name, succeed);
      video.removeEventListener('error', fail);
      finish();
    };
    const succeed = () => settle(resolve);
    const fail = () => settle(() => reject(new Error('The browser cannot play this video.')));
    const timer = setTimeout(fail, THUMBNAIL_TIMEOUT_MS);
    video.addEventListener(name, succeed);
    video.addEventListener('error', fail);
    start();
  });
}
