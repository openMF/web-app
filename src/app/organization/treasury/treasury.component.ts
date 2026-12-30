/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { canUseTreasury } from './treasury-access';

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
  private readonly auth = inject(AuthenticationService);

  get canApproveExceptions(): boolean {
    return canUseTreasury(this.auth.getCredentials()?.permissions ?? [], 'APPROVE_TREASURY_EXCEPTION');
  }

  /** Filters live in the query, so they must not make a tab look inactive. */
  private static readonly match: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored'
  };
  private static readonly section: IsActiveMatchOptions = { ...TreasuryComponent.match, paths: 'subset' };
  readonly tabs = [
    { link: '/organization/treasury', label: 'treasury.nav.dashboard', match: TreasuryComponent.match },
    {
      link: '/organization/treasury/authorizations',
      label: 'treasury.nav.inbox',
      match: TreasuryComponent.section
    },
    {
      link: '/organization/treasury/exceptions',
      label: 'treasury.nav.exceptions',
      match: TreasuryComponent.section,
      executive: true
    },
    {
      link: '/organization/treasury/processing',
      label: 'treasury.nav.processing',
      match: TreasuryComponent.section
    },
    {
      link: '/organization/treasury/reconciliation',
      label: 'treasury.nav.reconciliation',
      match: TreasuryComponent.section
    },
    { link: '/organization/treasury/reports', label: 'treasury.nav.reports', match: TreasuryComponent.section },
    { link: '/organization/treasury/daily', label: 'treasury.nav.daily', match: TreasuryComponent.section },
    { link: '/organization/treasury/audit', label: 'treasury.nav.audit', match: TreasuryComponent.section },
    {
      link: '/organization/treasury/configuration',
      label: 'treasury.nav.configuration',
      match: TreasuryComponent.section
    }
  ];
}
