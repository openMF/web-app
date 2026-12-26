/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { Observable, Subject, firstValueFrom, takeUntil } from 'rxjs';
import { asPlayableVideo, playableVideoType } from 'app/shared/documents/video.utils';

export type DocumentPreviewType = 'image' | 'pdf' | 'spreadsheet' | 'video' | 'other';

const PDF_MIME_TYPE = 'application/pdf';

/**
 * Content types that identify a spreadsheet we can actually parse. `application/vnd.ms-excel` is
 * deliberately absent: it is the legacy binary .xls format, which the reader cannot open, and some
 * servers also hang it on .csv files — so for spreadsheets the file extension is the authority and
 * only these unambiguous types are trusted.
 */
const SPREADSHEET_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv'
];

/** Extensions the spreadsheet reader supports. Legacy .xls is not one of them. */
const SPREADSHEET_EXTENSIONS = [
  'xlsx',
  'csv'
];

const IMAGE_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'gif',
  'bmp',
  'webp',
  'svg'
];

/** Content types that say nothing about the payload, so they must not shadow a better source. */
const GENERIC_MIME_TYPES = [
  'application/octet-stream',
  'binary/octet-stream'
];

/**
 * Filmstrip thumbnail for PDF slides. lightGallery writes `thumb` straight into an `<img src>`,
 * so leaving it undefined renders a broken image in the gallery's thumbnail strip. A document
 * glyph keeps the strip legible without having to rasterise the page.
 */
export const PDF_GALLERY_THUMBNAIL =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2MCA2MCIgd2lkdGg9IjYwIiBoZWlnaHQ9IjYwIj48cmVjdCB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIGZpbGw9IiMyZjJmMmYiLz48cGF0aCBkPSJNMTggMTFoMTZsMTAgMTB2MjhhMiAyIDAgMCAxLTIgMkgxOGEyIDIgMCAwIDEtMi0yVjEzYTIgMiAwIDAgMSAyLTJ6IiBmaWxsPSIjZjJmMmYyIi8+PHBhdGggZD0iTTM0IDExbDEwIDEwSDM2YTIgMiAwIDAgMS0yLTJ6IiBmaWxsPSIjYzRjNGM0Ii8+PHRleHQgeD0iMzAiIHk9IjQzIiBmb250LWZhbWlseT0iSGVsdmV0aWNhLEFyaWFsLHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTEiIGZvbnQtd2VpZ2h0PSJib2xkIiBmaWxsPSIjYzAzOTJiIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5QREY8L3RleHQ+PC9zdmc+';

export interface DocumentDescriptor {
  id: string;
  name?: string;
  description?: string;
  fileName?: string;
  fileData?: string;
  mimeType?: string;
}

interface CachedPreview {
  url: string;
  type: DocumentPreviewType;
  isObjectUrl: boolean;
}

interface ResolvedPreview {
  url: string;
  type: DocumentPreviewType;
}

interface PendingPreview {
  preview: Promise<ResolvedPreview>;
  /** Emits when the preview is no longer wanted, which also aborts the download. */
  released: Subject<void>;
}

@Injectable({
  providedIn: 'root'
})
export class DocumentPreviewService {
  private readonly previewCache = new Map<string, CachedPreview>();
  /** Downloads in flight, so a card and a click on it share one download and one object URL. */
  private readonly pendingPreviews = new Map<string, PendingPreview>();

  /**
   * Determine whether the document can be previewed inline.
   */
  isPreviewable(document: DocumentDescriptor): boolean {
    return this.getPreviewType(document) !== 'other';
  }

  /**
   * Classify a document from its metadata alone, without downloading it. Callers need this up
   * front because the previewable kinds are rendered by different machinery: images and PDFs go to
   * the lightbox gallery, spreadsheets have to be parsed and drawn as a grid, and videos need a
   * player.
   */
  getPreviewType(document: DocumentDescriptor): DocumentPreviewType {
    return this.detectType(document.mimeType, document.fileName, document.fileData);
  }

  /**
   * Whether the document belongs in the lightbox carousel. Spreadsheets and videos are
   * previewable but not gallery slides, so they must not be swept into the image/PDF items.
   */
  isGalleryPreviewable(document: DocumentDescriptor): boolean {
    const type = this.getPreviewType(document);
    return type === 'image' || type === 'pdf';
  }

  /**
   * Resolve a preview URL for a document, caching object URLs to avoid duplicate downloads. Rejects
   * when the document is released before its download has finished.
   */
  async resolvePreviewUrl(
    document: DocumentDescriptor,
    downloadFn: (descriptor: DocumentDescriptor) => Observable<Blob>
  ): Promise<ResolvedPreview> {
    const cached = this.previewCache.get(document.id);
    if (cached) {
      return { url: cached.url, type: cached.type };
    }

    const inline = this.getInlineData(document);
    if (inline) {
      const type = this.detectType(inline.mimeType, document.fileName, document.fileData);
      this.previewCache.set(document.id, { url: inline.url, type, isObjectUrl: inline.isObjectUrl });
      return { url: inline.url, type };
    }

    const pending = this.pendingPreviews.get(document.id);
    if (pending) {
      return pending.preview;
    }
    const released = new Subject<void>();
    const preview = this.downloadPreview(document, downloadFn, released).finally(() => {
      if (this.pendingPreviews.get(document.id)?.released === released) {
        this.pendingPreviews.delete(document.id);
      }
    });
    this.pendingPreviews.set(document.id, { preview, released });
    return preview;
  }

  private async downloadPreview(
    document: DocumentDescriptor,
    downloadFn: (descriptor: DocumentDescriptor) => Observable<Blob>,
    released: Subject<void>
  ): Promise<ResolvedPreview> {
    let isReleased = false;
    released.subscribe(() => (isReleased = true));
    const blob = await firstValueFrom(downloadFn(document).pipe(takeUntil(released)));
    if (isReleased) {
      throw new Error('The document preview was released.');
    }
    const type = this.detectType(
      this.preferSpecificMimeType(blob.type, document.mimeType),
      document.fileName,
      document.fileData
    );
    const objectUrl = URL.createObjectURL(this.withPreviewableMimeType(blob, type, document));
    this.previewCache.set(document.id, { url: objectUrl, type, isObjectUrl: true });
    return { url: objectUrl, type };
  }

  /**
   * Revoke an object URL if it was created by this service, and abort a download still in flight so
   * that it cannot leave an object URL behind.
   */
  release(documentId: string): void {
    this.cancelPending(documentId);
    const cached = this.previewCache.get(documentId);
    if (cached?.isObjectUrl) {
      URL.revokeObjectURL(cached.url);
    }
    this.previewCache.delete(documentId);
  }

  /**
   * Clean up all cached URLs.
   */
  clear(): void {
    [...this.pendingPreviews.keys()].forEach((documentId) => this.cancelPending(documentId));
    this.previewCache.forEach((cached) => {
      if (cached.isObjectUrl) {
        URL.revokeObjectURL(cached.url);
      }
    });
    this.previewCache.clear();
  }

  private cancelPending(documentId: string): void {
    const pending = this.pendingPreviews.get(documentId);
    this.pendingPreviews.delete(documentId);
    pending?.released.next();
  }

  private getInlineData(document: DocumentDescriptor): { url: string; mimeType?: string; isObjectUrl: boolean } | null {
    if (!document.fileData) {
      return null;
    }
    const mimeMatch = document.fileData.match(/^data:(.*?);/);
    return {
      url: document.fileData,
      mimeType: mimeMatch ? mimeMatch[1] : document.mimeType,
      isObjectUrl: false
    };
  }

  private detectType(mimeType?: string, fileName?: string, fileData?: string): DocumentPreviewType {
    const normalizedMime = this.toMediaType(mimeType || this.extractMimeFromData(fileData) || '');
    const extension = (fileName || '').split('.').pop()?.toLowerCase();

    // The extension wins for spreadsheets: it is the only way to tell a readable .csv from the
    // legacy .xls that shares its content type on some servers.
    if (extension && SPREADSHEET_EXTENSIONS.includes(extension)) {
      return 'spreadsheet';
    }
    if (normalizedMime.includes('pdf')) {
      return 'pdf';
    }
    if (normalizedMime.startsWith('image/')) {
      return 'image';
    }
    if (SPREADSHEET_MIME_TYPES.includes(normalizedMime)) {
      return 'spreadsheet';
    }

    if (extension === 'pdf') {
      return 'pdf';
    }
    if (extension && IMAGE_EXTENSIONS.includes(extension)) {
      return 'image';
    }
    if (playableVideoType(normalizedMime, fileName)) {
      return 'video';
    }

    return 'other';
  }

  /**
   * Pick the most informative content type available. Attachments are commonly served as
   * `application/octet-stream`, which must not take precedence over the type the document
   * itself declares.
   */
  private preferSpecificMimeType(...candidates: (string | undefined)[]): string | undefined {
    return candidates.find((candidate) => candidate && !this.isGenericMimeType(candidate)) ?? candidates.find(Boolean);
  }

  private isGenericMimeType(mimeType: string): boolean {
    return GENERIC_MIME_TYPES.includes(this.toMediaType(mimeType));
  }

  /**
   * Reduce a content type to its media type, dropping any `; charset=...` parameters so that
   * comparisons are not defeated by a parameterised header.
   */
  private toMediaType(mimeType: string): string {
    return mimeType.split(';', 1)[0].trim().toLowerCase();
  }

  /**
   * Re-tag the downloaded blob so its object URL can be rendered inline. A `blob:` URL typed
   * `application/octet-stream` is downloaded rather than displayed when the PDF preview points
   * an iframe at it, which leaves the lightbox blank. Images never hit this because `<img>`
   * sniffs the bytes and ignores the content type. Videos do hit it in browsers that go by the
   * label, and for .mov files in particular.
   */
  private withPreviewableMimeType(blob: Blob, type: DocumentPreviewType, document: DocumentDescriptor): Blob {
    if (type === 'video') {
      return asPlayableVideo(blob, document.fileName, document.mimeType);
    }
    if (type !== 'pdf' || this.toMediaType(blob.type) === PDF_MIME_TYPE) {
      return blob;
    }
    return new Blob([blob], { type: PDF_MIME_TYPE });
  }

  private extractMimeFromData(fileData?: string): string | undefined {
    if (!fileData || !fileData.startsWith('data:')) {
      return undefined;
    }
    const match = fileData.match(/^data:(.*?);/);
    return match ? match[1] : undefined;
  }
}
