/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject, signal } from '@angular/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';

/**
 * The sign-in a page was opened with. Another tab can replace it without leaving the page, and what one
 * person reviewed must not be sent as another. Create it where `inject` works.
 */
export class TreasurySignIn {
  private readonly auth = inject(AuthenticationService);
  readonly credentials = this.auth.getCredentials();
  /** Stays true: only opening the page again starts a new review. */
  readonly changed = signal(false);

  /** Whether this is still the same sign-in. Ask right before anything is reviewed or sent. */
  check(): boolean {
    const current = this.auth.getCredentials();
    if (!current || current.userId !== this.credentials?.userId || current.sessionId !== this.credentials?.sessionId) {
      this.changed.set(true);
    }
    return !this.changed();
  }
}
