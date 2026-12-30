/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DecimalPipe, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatTableDataSource } from '@angular/material/table';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck, faCog, faPen, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of } from 'rxjs';

import { AccountingService } from 'app/accounting/accounting.service';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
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
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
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

describe('ViewJournalEntryTransactionComponent page', () => {
  /** A balanced manual entry with two lines, as the route resolver returns it. */
  const routeData = (transactionId: string, firstLineId: number) => ({
    title: 'View Transaction',
    transaction: {
      pageItems: [
        'DEBIT',
        'CREDIT'
      ].map((value, index) => ({
        id: firstLineId + index,
        transactionId,
        manualEntry: true,
        reversed: false,
        amount: 10,
        currency: { code: 'USD', displaySymbol: '$' },
        entryType: { value },
        glAccountType: { value: 'ASSET' }
      }))
    }
  });

  let fixture: ComponentFixture<ViewJournalEntryTransactionComponent>;
  let data: BehaviorSubject<ReturnType<typeof routeData>>;
  let navigate: jest.Mock;
  let dialog: { open: jest.Mock };

  const page = () => fixture.nativeElement as HTMLElement;
  const shownTransactionId = () => page().querySelector('.tx-id')?.textContent?.trim();
  const shownLineIds = () =>
    Array.from(page().querySelectorAll('td.mat-column-id')).map((cell) => cell.textContent?.trim());
  const revertButton = () => page().querySelector<HTMLButtonElement>('.btn-revert');

  /** Answers the dialogs that a revert opens: the confirmation first, then the success dialog. */
  const answerDialogs = (successAnswer: object) =>
    dialog.open
      .mockReturnValueOnce({ afterClosed: () => of({ revert: true, comments: '' }) })
      .mockReturnValueOnce({ afterClosed: () => of(successAnswer) });

  beforeEach(() => {
    data = new BehaviorSubject(routeData('OLD', 101));
    navigate = jest.fn();
    dialog = { open: jest.fn() };
    TestBed.configureTestingModule({
      imports: [
        ViewJournalEntryTransactionComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        { provide: AccountingService, useValue: { revertTransaction: () => of({ transactionId: 'NEW' }) } },
        { provide: ActivatedRoute, useValue: { data } },
        { provide: Router, useValue: { navigate } },
        { provide: MatDialog, useValue: dialog },
        { provide: Location, useValue: {} },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        },
        { provide: Dates, useValue: { angularToMomentFormat: (format: string) => format } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', decimals: '2' }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faCheck, faCog, faPen, faUndo);
    fixture = TestBed.createComponent(ViewJournalEntryTransactionComponent);
    fixture.detectChanges();
  });

  it('shows the new entry when only the transaction in the address changes', () => {
    expect(shownTransactionId()).toBe('#OLD');

    // The router keeps the component and only sends the data of the new entry.
    data.next(routeData('NEW', 201));
    fixture.detectChanges();

    expect(shownTransactionId()).toBe('#NEW');
    expect(shownLineIds()).toEqual([
      '#201',
      '#202'
    ]);
  });

  it('shows the entry as reverted when the success dialog is closed', () => {
    answerDialogs({});
    expect(revertButton()?.disabled).toBe(false);

    // Called directly, as a real click would already redraw the page before the server answers.
    fixture.componentInstance.revertTransaction();
    fixture.detectChanges();

    expect(revertButton()?.disabled).toBe(true);
    expect(page().querySelector('.badge-reversed')).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
