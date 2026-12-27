/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SystemService } from 'app/system/system.service';
import { ViewReportComponent } from './view-report.component';

describe('ViewReportComponent', () => {
  /** What Fineract answers when maker-checker holds the request. */
  const held = { commandId: 77, rollbackTransaction: true };

  let systemServiceStub: { deleteReport: jest.Mock };
  let dialogStub: { open: jest.Mock };
  let routerStub: { navigate: jest.Mock };
  let pendingApprovalStub: { handle: jest.Mock };

  function createComponent(): ViewReportComponent {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ report: { id: 5, reportName: 'Client Listing' } }) } },
        { provide: SystemService, useValue: systemServiceStub },
        { provide: MatDialog, useValue: dialogStub },
        { provide: Router, useValue: routerStub },
        { provide: PendingApprovalService, useValue: pendingApprovalStub }
      ]
    });
    return TestBed.runInInjectionContext(() => new ViewReportComponent());
  }

  beforeEach(() => {
    systemServiceStub = { deleteReport: jest.fn(() => of({ resourceId: 5 })) };
    dialogStub = { open: jest.fn(() => ({ afterClosed: () => of({ delete: true }) })) };
    routerStub = { navigate: jest.fn() };
    pendingApprovalStub = { handle: jest.fn() };
  });

  it('reports a delete that maker-checker held, then opens the list', () => {
    systemServiceStub.deleteReport.mockReturnValue(of(held));

    createComponent().delete();

    expect(systemServiceStub.deleteReport).toHaveBeenCalledWith(5);
    expect(pendingApprovalStub.handle).toHaveBeenCalledWith(held);
    expect(routerStub.navigate).toHaveBeenCalledWith(['/system/reports']);
  });

  it('does not delete when the confirmation dialog is dismissed', () => {
    dialogStub.open.mockReturnValue({ afterClosed: () => of(undefined) });

    createComponent().delete();

    expect(systemServiceStub.deleteReport).not.toHaveBeenCalled();
    expect(pendingApprovalStub.handle).not.toHaveBeenCalled();
  });
});
