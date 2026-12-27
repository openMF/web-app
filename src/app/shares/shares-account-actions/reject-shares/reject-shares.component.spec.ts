/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { SharesService } from 'app/shares/shares.service';
import { RejectSharesComponent } from './reject-shares.component';

describe('RejectSharesComponent', () => {
  let fixture: ComponentFixture<RejectSharesComponent>;

  const status = { code: 'purchasedSharesStatusType.applied', value: 'Pending Approval' };
  // The API sends purchasedDate as [year, month, day].
  const purchasedShares = [
    { id: 1, purchasedDate: [
        2026,
        9,
        1
      ], numberOfShares: 100, purchasedPrice: 12, status },
    { id: 2, purchasedDate: [
        2026,
        12,
        20
      ], numberOfShares: 20, purchasedPrice: 5, status },
    { id: 3, purchasedDate: [
        2026,
        2,
        15
      ], numberOfShares: 5, purchasedPrice: 9, status }
  ];

  const header = (column: string): HTMLElement => fixture.nativeElement.querySelector(`th.mat-column-${column}`);

  const cells = (column: string) =>
    Array.from(fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`) as NodeListOf<HTMLElement>).map(
      (cell) => cell.textContent.trim()
    );

  const clickHeader = (column: string) => {
    header(column).querySelector<HTMLElement>('.mat-sort-header-container').click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        RejectSharesComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: ActivatedRoute,
          useValue: {
            parent: { snapshot: { params: { shareAccountId: '3' } } },
            data: of({ shareAccountActionData: { purchasedShares } })
          }
        },
        { provide: SharesService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        {
          provide: SettingsService,
          useValue: { language: { name: 'English', code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(RejectSharesComponent);
    fixture.detectChanges();
  });

  it.each([
    [
      'transactionDate',
      [
        '15 February 2026',
        '01 September 2026',
        '20 December 2026'
      ]
    ],
    [
      'totalShares',
      [
        '5',
        '20',
        '100'
      ]
    ],
    [
      'redeemedPrice',
      [
        '5',
        '9',
        '12'
      ]
    ]
  ])('should sort by the %s column', (column, ascending) => {
    clickHeader(column);
    expect(cells(column)).toEqual(ascending);

    clickHeader(column);
    expect(cells(column)).toEqual([...ascending].reverse());
  });

  it('should show the Confirm Reject header without extra text or sorting', () => {
    expect(header('reject').textContent.trim()).toBe('labels.inputs.Confirm Reject');
    expect(header('reject').querySelector('.mat-sort-header-container')).toBeNull();
  });

  it('should not remove the last share when the rejected id is not found', () => {
    const component = fixture.componentInstance;
    const sharesService = TestBed.inject(SharesService) as any;
    const pendingApproval = TestBed.inject(PendingApprovalService) as any;
    const dialog = TestBed.inject(MatDialog) as any;

    sharesService.executeSharesAccountCommand = jest.fn(() => of({ resourceId: 3 }));
    pendingApproval.handle = jest.fn(() => false);
    dialog.open = jest.fn(() => ({ afterClosed: () => of({ reject: true }) }));
    component.sharesTableRef = { renderRows: jest.fn() } as any;
    component.sharesData = [...purchasedShares];

    component.reject(999);

    expect(component.sharesData).toEqual(purchasedShares);
    expect(component.sharesTableRef.renderRows).not.toHaveBeenCalled();
  });
});
