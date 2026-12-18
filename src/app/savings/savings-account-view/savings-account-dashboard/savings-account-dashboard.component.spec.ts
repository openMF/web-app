/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { SavingsAccountDashboardComponent } from './savings-account-dashboard.component';

describe('SavingsAccountDashboardComponent', () => {
  const dashboardFor = (summary: object) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { parent: { data: of({}) } } },
        { provide: TranslateService, useValue: { onLangChange: of() } },
        { provide: ThemingService, useValue: { theme: of() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new SavingsAccountDashboardComponent());
    component.savingsAccountData = { summary };
    component.calculateMetrics();
    return component;
  };

  it('shows nothing available when the whole balance is on hold', () => {
    const dashboard = dashboardFor({ accountBalance: 125, availableBalance: 0 });

    expect(dashboard.currentBalance).toBe(125);
    expect(dashboard.availableBalance).toBe(0);
  });

  it('shows the account balance as available when Fineract sends no available balance', () => {
    expect(dashboardFor({ accountBalance: 125 }).availableBalance).toBe(125);
  });
});
