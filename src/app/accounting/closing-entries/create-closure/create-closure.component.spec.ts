/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { AccountingService } from '../../accounting.service';
import { CreateClosureComponent } from './create-closure.component';

describe('CreateClosureComponent', () => {
  it.each([
    [
      '05/11/2026',
      new Date(2026, 10, 5)
    ],
    [
      '25/11/2026',
      new Date(2026, 10, 25)
    ]
  ])('sends the closing date %s again when the first save failed', (expected, closingDate) => {
    const sentDates: string[] = [];
    TestBed.configureTestingModule({
      imports: [CreateClosureComponent],
      providers: [
        DatePipe,
        // EMPTY: no closure comes back, as after a failed save.
        {
          provide: AccountingService,
          useValue: {
            createAccountingClosure: (closure: any) => {
              sentDates.push(closure.closingDate);
              return EMPTY;
            }
          }
        },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ActivatedRoute, useValue: { data: of({ offices: [{ id: 1, name: 'Head Office' }] }) } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd/MM/yyyy', businessDate: new Date(2026, 11, 31) }
        }
      ]
    }).overrideTemplate(CreateClosureComponent, '');
    const component = TestBed.createComponent(CreateClosureComponent).componentInstance;
    component.ngOnInit();
    component.accountingClosureForm.setValue({ officeId: 1, closingDate, comments: '' });

    component.submit();
    component.submit();

    expect(sentDates).toEqual([
      expected,
      expected
    ]);
  });
});
