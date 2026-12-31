/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { catchError, defer, of, switchMap, throwError, tap } from 'rxjs';
import { OrganizationService } from '../organization.service';
import type { Profile } from './branch';

// Each form owns its recovery state. A lost PUT response does not tell us whether the type changed.
export class OfficeTypeSave {
  readonly unverified = signal(false);

  save(api: OrganizationService, id: number, target: Profile['officeType'], current: () => boolean, etag?: string) {
    const check = () => {
      if (!current()) throw new Error('Office request is no longer current');
    };
    const read = () =>
      defer(() => {
        check();
        return api.getOfficeProfile(id);
      }).pipe(
        tap((profile) => {
          check();
          if (profile.officeType !== target && etag && profile.etag !== etag) throw new Error('Office profile changed');
          this.unverified.set(false);
        })
      );
    const write = () =>
      defer(() => {
        check();
        return etag ? api.setOfficeType(id, target, etag) : api.setOfficeType(id, target);
      }).pipe(
        catchError((error) => {
          this.unverified.set(true);
          if (!current() || error?.status === 412) return throwError(() => error);
          return read().pipe(
            switchMap((profile) => (profile.officeType === target ? of(profile) : throwError(() => error)))
          );
        })
      );
    return this.unverified()
      ? read().pipe(switchMap((profile) => (profile.officeType === target ? of(profile) : write())))
      : write();
  }
}
