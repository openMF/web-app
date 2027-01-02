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
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { ViewChargeComponent } from './view-charge.component';

describe('ViewChargeComponent', () => {
  let navigate: jest.Mock;
  let handle: jest.Mock;

  function confirmDelete(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ charge: { id: 5, name: 'Fee' } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: ProductsService, useValue: { deleteCharge: () => of(response) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    TestBed.runInInjectionContext(() => new ViewChargeComponent()).deleteCharge();
  }

  it('leaves the page after the charge is deleted', () => {
    confirmDelete({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toEqual(['/products/charges']);
  });

  it('stays on the charge when the delete waits for approval', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    confirmDelete(held);

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('ViewChargeComponent - savings fee due day and interval', () => {
  function createView(charge: Record<string, unknown>): ViewChargeComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ charge }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { deleteCharge: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, currentLang: 'en-US' } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } }
      ]
    });
    return TestBed.runInInjectionContext(() => new ViewChargeComponent());
  }

  it('formats the due day for an annual savings fee', () => {
    const component = createView({ id: 1, chargeTimeType: { id: 6 }, feeOnMonthDay: [
        3,
        15
      ] });

    expect(component.dueDate).toBe('March 15');
  });

  it('formats the due day and repeat unit for a monthly savings fee', () => {
    const component = createView({
      id: 2,
      chargeTimeType: { id: 7 },
      feeOnMonthDay: '--07-22',
      feeInterval: 2
    });

    expect(component.dueDate).toBe('July 22');
    expect(component.repeatUnit).toBe('labels.catalogs.Months');
  });

  it('exposes the weekly repeat unit without a due day for a weekly savings fee', () => {
    const component = createView({ id: 3, chargeTimeType: { id: 11 }, feeInterval: 1 });

    expect(component.dueDate).toBe('');
    expect(component.repeatUnit).toBe('labels.catalogs.Weeks');
  });
});
