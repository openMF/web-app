/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CreditBureauService } from '../credit-bureau.service';

/**
 * Compact session bar showing the authenticated CB-ILD user and a Sign Out button.
 * Replaces the former client-side role switcher dropdown.
 */
@Component({
  selector: 'mifosx-cbild-session-bar',
  templateUrl: './cbild-session-bar.component.html',
  styleUrls: ['./cbild-session-bar.component.scss'],
  standalone: true,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CbildSessionBarComponent {
  readonly creditBureauService = inject(CreditBureauService);

  signOut(): void {
    this.creditBureauService.signOut();
  }
}
