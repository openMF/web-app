/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/** Notify open posting screens when the server rejects a stale office status. */
@Injectable({ providedIn: 'root' })
export class OfficeDisabledService {
  private readonly rejected = new Subject<string | null>();
  readonly rejections = this.rejected.asObservable();

  report(body: unknown): void {
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return;
      }
    }
    if (!body || typeof body !== 'object') return;
    const response = body as OfficeError & { errors?: OfficeError[] };
    const errors = Array.isArray(response.errors) ? [
          response,
          ...response.errors
        ] : [response];
    const failure = errors.find((e) => e?.userMessageGlobalisationCode === 'error.msg.office.disabled');
    if (!failure) return;
    // MX-743 currently returns the office ID in the message. Prefer a structured ID when available.
    // An unidentified rejection may trigger a refresh but must not block an unrelated office.
    const id =
      failure.officeId ??
      response.officeId ??
      /^Office (\d+) is disabled\.$/.exec(failure.defaultUserMessage ?? '')?.[1];
    this.rejected.next(id == null ? null : String(id));
  }
}
interface OfficeError {
  officeId?: string | number;
  userMessageGlobalisationCode?: string;
  defaultUserMessage?: string;
}
