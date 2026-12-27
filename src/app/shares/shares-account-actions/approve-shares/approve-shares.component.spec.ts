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
import { MatSort, SortDirection } from '@angular/material/sort';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { SharesService } from 'app/shares/shares.service';
import { ApproveSharesComponent } from './approve-shares.component';

describe('ApproveSharesComponent', () => {
  let component: ApproveSharesComponent;
  let fixture: ComponentFixture<ApproveSharesComponent>;
  let sharesService: { executeSharesAccountCommand: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  const pendingShare = { id: 11, status: { value: 'Pending Approval' } };

  beforeEach(async () => {
    sharesService = { executeSharesAccountCommand: jest.fn(() => of({ resourceId: 3 })) };
    pendingApproval = { handle: jest.fn(() => false) };

    await TestBed.configureTestingModule({
      imports: [ApproveSharesComponent],
      providers: [
        DatePipe,
        {
          provide: ActivatedRoute,
          useValue: {
            parent: { snapshot: { params: { shareAccountId: '3' } } },
            data: of({ shareAccountActionData: { purchasedShares: [pendingShare] } })
          }
        },
        { provide: SharesService, useValue: sharesService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of({ approve: true }) })) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } }
      ]
    })
      .overrideComponent(ApproveSharesComponent, { set: { template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(ApproveSharesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.sharesTableRef = { renderRows: jest.fn() } as any;
  });

  it('should take an approved request out of the list', () => {
    component.approve(pendingShare.id);

    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledWith('3', 'approveadditionalshares', {
      requestedShares: [{ id: pendingShare.id }],
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    expect(component.sharesData).toEqual([]);
  });

  it('should keep a request in the list when maker-checker held the approval', () => {
    pendingApproval.handle.mockReturnValue(true);

    component.approve(pendingShare.id);

    expect(pendingApproval.handle).toHaveBeenCalled();
    expect(component.sharesData).toEqual([pendingShare]);
  });

  it('should not remove the last share when the approved id is not found', () => {
    component.approve(999);

    expect(component.sharesData).toEqual([pendingShare]);
    expect(component.sharesTableRef.renderRows).not.toHaveBeenCalled();
  });

  it.each([
    [
      'transactionDate',
      [
        3,
        1,
        2
      ]
    ],
    [
      'totalShares',
      [
        3,
        2,
        1
      ]
    ],
    [
      'redeemedPrice',
      [
        2,
        3,
        1
      ]
    ]
  ])('should sort by the %s column', (active, ascending) => {
    // The API sends purchasedDate as [year, month, day].
    const shares = [
      { id: 1, purchasedDate: [
          2026,
          9,
          1
        ], numberOfShares: 100, purchasedPrice: 12 },
      { id: 2, purchasedDate: [
          2026,
          12,
          20
        ], numberOfShares: 20, purchasedPrice: 5 },
      { id: 3, purchasedDate: [
          2026,
          2,
          15
        ], numberOfShares: 5, purchasedPrice: 9 }
    ];
    const sortedIds = (direction: SortDirection) =>
      component.dataSource.sortData([...shares], { active, direction } as MatSort).map(({ id }) => id);

    expect(sortedIds('asc')).toEqual(ascending);
    expect(sortedIds('desc')).toEqual([...ascending].reverse());
  });
});
