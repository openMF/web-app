/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SystemService } from 'app/system/system.service';
import { EditReportComponent } from './edit-report.component';

describe('EditReportComponent', () => {
  /** What Fineract answers when maker-checker holds the request. */
  const held = { commandId: 78, rollbackTransaction: true };

  const report = {
    id: 5,
    reportName: 'Client Listing',
    reportType: 'Table',
    reportSql: 'select 1',
    coreReport: false,
    useReport: true,
    reportParameters: [] as any[],
    allowedParameters: [] as any[]
  };
  const chartReport = { ...report, reportType: 'Chart', reportSubType: 'Pie' };
  const smsReport = { ...report, reportType: 'SMS', reportSubType: 'Triggered' };
  const route = { data: of({ report, reportTemplate: {} }) };

  let systemServiceStub: { updateReport: jest.Mock };
  let routerStub: { navigate: jest.Mock };
  let pendingApprovalStub: { handle: jest.Mock };

  function createComponent(savedReport: any = report): EditReportComponent {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        {
          provide: ActivatedRoute,
          useValue: savedReport === report ? route : { data: of({ report: savedReport, reportTemplate: {} }) }
        },
        { provide: SystemService, useValue: systemServiceStub },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: Router, useValue: routerStub },
        { provide: PendingApprovalService, useValue: pendingApprovalStub }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditReportComponent());
    component.createReportForm();
    component.toggleVisibility();
    return component;
  }

  /** Saves the report with the given type and returns the request body. */
  function submitWithType(savedReport: any, reportType: string): any {
    const component = createComponent(savedReport);
    component.reportForm.get('reportType').setValue(reportType);
    component.submit();
    return systemServiceStub.updateReport.mock.calls[0][1];
  }

  beforeEach(() => {
    systemServiceStub = { updateReport: jest.fn(() => of({ resourceId: 5 })) };
    routerStub = { navigate: jest.fn() };
    pendingApprovalStub = { handle: jest.fn() };
  });

  it('reports an update that maker-checker held, then goes back to the report', () => {
    systemServiceStub.updateReport.mockReturnValue(of(held));

    createComponent().submit();

    expect(systemServiceStub.updateReport).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ reportName: 'Client Listing' })
    );
    expect(pendingApprovalStub.handle).toHaveBeenCalledWith(held);
    expect(routerStub.navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });

  it('passes a saved update to the same check, which stays silent for it', () => {
    createComponent().submit();

    expect(pendingApprovalStub.handle).toHaveBeenCalledWith({ resourceId: 5 });
    expect(routerStub.navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });

  it('clears the saved sub type when a chart report becomes a table report', () => {
    expect(submitWithType(chartReport, 'Table')).toEqual(
      expect.objectContaining({ reportType: 'Table', reportSubType: '' })
    );
  });

  it('keeps the sub type of a chart report', () => {
    expect(submitWithType(chartReport, 'Chart')).toEqual(
      expect.objectContaining({ reportType: 'Chart', reportSubType: 'Pie' })
    );
  });

  it('does not clear the sub type when the type stays the same', () => {
    expect(submitWithType(smsReport, 'SMS')).not.toHaveProperty('reportSubType');
  });

  it('does not send a sub type for a report that has none', () => {
    expect(submitWithType(report, 'SMS')).not.toHaveProperty('reportSubType');
  });

  it('does not clear the sub type of a core report', () => {
    const component = createComponent({ ...chartReport, coreReport: true });
    component.submit();

    expect(systemServiceStub.updateReport.mock.calls[0][1]).not.toHaveProperty('reportSubType');
  });
});
