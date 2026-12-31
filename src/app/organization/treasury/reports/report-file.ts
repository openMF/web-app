/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Observable, map, of } from 'rxjs';

import { ReportFile } from './treasury-report.models';

const SPREADSHEET = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EXTENSION = '.xlsx';
const NAME_LENGTH = 120;

/** The file of an answer. Anything else than a spreadsheet, such as the page of a proxy, is a failure. */
export function reportFile(response: HttpResponse<Blob>, fallback: string): ReportFile {
  const type = response.headers.get('Content-Type') ?? response.body?.type ?? '';
  if (!response.body?.size || type.split(';')[0].trim().toLowerCase() !== SPREADSHEET) {
    throw new Error('The answer is not a spreadsheet.');
  }
  return {
    content: response.body,
    name: safeFileName(statedFileName(response.headers.get('Content-Disposition'))) ?? fallback
  };
}

/** A name without folders, control characters or another extension; `null` when nothing is left of it. */
export function safeFileName(name: string | null): string | null {
  const base = (name ?? '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.xlsx$/i, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, NAME_LENGTH);
  return base ? base + EXTENSION : null;
}

/** Asking for a file also leaves the body of an error as a file. */
export function withReadBody(error: unknown): Observable<unknown> {
  if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) {
    return of(error);
  }
  return readText(error.error).pipe(
    map((body) => {
      try {
        return new HttpErrorResponse({
          error: JSON.parse(body),
          headers: error.headers,
          status: error.status,
          statusText: error.statusText,
          url: error.url ?? undefined
        });
      } catch {
        return error;
      }
    })
  );
}

function statedFileName(disposition: string | null): string | null {
  return /filename="([^"]*)"/i.exec(disposition ?? '')?.[1] ?? /filename=([^;]*)/i.exec(disposition ?? '')?.[1] ?? null;
}

function readText(file: Blob): Observable<string> {
  return new Observable((observer) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      // Without a text there is no reason to read, but the error itself still stands.
      observer.next(typeof reader.result === 'string' ? reader.result : '');
      observer.complete();
    };
    reader.readAsText(file);
    return () => reader.abort();
  });
}
