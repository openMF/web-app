/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/** Organization > Treasury Operations: heading and navigation around every treasury screen (WEB-1704). */
@Component({
  selector: 'mifosx-treasury',
  templateUrl: './treasury.component.html',
  styleUrls: ['./treasury.component.scss'],
  imports: [
    MatTabsModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryComponent {
  /** Filters live in the query, so they must not make a tab look inactive. */
  private static readonly match: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored'
  };
  readonly tabs = [
    { link: '/organization/treasury', label: 'treasury.nav.dashboard', match: TreasuryComponent.match },
    {
      link: '/organization/treasury/authorizations',
      label: 'treasury.nav.inbox',
      match: { ...TreasuryComponent.match, paths: 'subset' as const }
    }
  ];
}
