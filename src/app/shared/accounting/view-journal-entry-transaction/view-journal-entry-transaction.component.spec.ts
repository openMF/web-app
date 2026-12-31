/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatTableDataSource } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AccountingService } from 'app/accounting/accounting.service';
import { AlertService } from 'app/core/alert/alert.service';
import { ViewJournalEntryTransactionComponent } from './view-journal-entry-transaction.component';

describe('ViewJournalEntryTransactionComponent revertTransaction', () => {
  let component: ViewJournalEntryTransactionComponent;
  let revertTransaction: jest.Mock;
  let alert: jest.Mock;
  let dialog: { open: jest.Mock };

  beforeEach(() => {
    revertTransaction = jest.fn();
    alert = jest.fn();
    // The first dialog confirms the reversal; any later one would be the success dialog.
    dialog = {
      open: jest
        .fn()
        .mockReturnValueOnce({ afterClosed: () => of({ revert: true, comments: 'wrong amount' }) })
        .mockReturnValue({ afterClosed: () => of({}) })
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AccountingService, useValue: { revertTransaction } },
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: MatDialog, useValue: dialog },
        { provide: Location, useValue: {} },
        { provide: AlertService, useValue: { alert } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ViewJournalEntryTransactionComponent());
    component.transactionId = 'L123';
    component.dataSource = new MatTableDataSource<any>([{ transactionId: 'L123', reversed: false }]);
  });

  it('does not mark the entry reversed when the reversal is held for approval', () => {
    revertTransaction.mockReturnValue(of({ commandId: 42, resourceId: null, rollbackTransaction: true }));

    component.revertTransaction();

    expect(revertTransaction).toHaveBeenCalledWith('L123', 'wrong amount');
    expect(component.dataSource.data[0].reversed).toBe(false);
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
  });

  it('marks the entry reversed and shows the new transaction when the reversal runs', () => {
    revertTransaction.mockReturnValue(of({ transactionId: 'L456' }));

    component.revertTransaction();

    expect(component.dataSource.data[0].reversed).toBe(true);
    expect(dialog.open).toHaveBeenCalledTimes(2);
    expect(dialog.open.mock.calls[1][1]).toEqual({ data: { reverted: true, transactionId: 'L456' } });
    expect(alert).not.toHaveBeenCalled();
  });
});
