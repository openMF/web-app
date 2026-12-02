/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { SavingsService } from 'app/savings/savings.service';
import { RecurringDepositsService } from '../recurring-deposits.service';
import { RecurringDepositsAccountViewComponent } from './recurring-deposits-account-view.component';

describe('RecurringDepositsAccountViewComponent', () => {
  it.each([
    'Active',
    'Matured'
  ])(
    'does not offer Apply Annual Fees on a %s account, which Fineract has no recurring deposit command for',
    (status) => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({
                recurringDepositsAccountData: {
                  clientId: 1,
                  status: { value: status },
                  charges: [{ name: 'Annual fee - INR' }]
                },
                savingsDatatables: []
              })
            }
          },
          { provide: Router, useValue: { url: '/clients/1/recurring-deposits-accounts/2' } },
          { provide: RecurringDepositsService, useValue: {} },
          { provide: SavingsService, useValue: {} },
          { provide: MatDialog, useValue: {} },
          { provide: TranslateService, useValue: { instant: (key: string) => key } }
        ]
      });
      const component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountViewComponent());

      component.setConditionalButtons();

      expect(component.buttonConfig.options.map((option) => option.name)).not.toContain('Apply Annual Fees');
    }
  );
});
