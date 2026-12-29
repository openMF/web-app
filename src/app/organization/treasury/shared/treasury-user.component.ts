/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject, input, computed } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { map, of, startWith, switchMap } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { canUseTreasury } from '../treasury-access';
import { TreasuryService } from '../treasury.service';

/** A person known only by user ID. The name is shown to users who may read users, the ID to everybody. */
@Component({
  selector: 'mifosx-treasury-user',
  imports: [TranslatePipe],
  template: `{{ name() || ('treasury.fields.userNumber' | translate: { id: userId() }) }}
    @if (own()) {
      ({{ 'treasury.fields.you' | translate }})
    }`,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryUserComponent {
  private readonly api = inject(TreasuryService);
  private readonly auth = inject(AuthenticationService);
  /** Another tab can replace the sign-in while the page stays open, and "you" is whoever is signed in now. */
  private readonly credentials = toSignal(this.auth.isAuthenticated$.pipe(map(() => this.auth.getCredentials())), {
    initialValue: this.auth.getCredentials()
  });

  readonly userId = input.required<number>();
  readonly own = computed(() => this.userId() === this.credentials()?.userId);
  /** Another sign-in may not read users, or may know somebody else by the same ID. */
  private readonly lookup = computed(() => ({
    id: this.userId(),
    allowed: canUseTreasury(this.credentials()?.permissions ?? [], 'READ_USER')
  }));
  readonly name = toSignal(
    toObservable(this.lookup).pipe(
      // Never the name from the lookup before, while the next one is on its way.
      switchMap(({ id, allowed }) => (allowed ? this.api.getUserName(id).pipe(startWith(null)) : of(null)))
    ),
    { initialValue: null }
  );
}
