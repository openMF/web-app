/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { EditablePeriod, ScheduleChangeRecord } from 'app/loans/models/loan-account.model';
import { SettingsService } from 'app/settings/settings.service';
import { RepaymentScheduleTabComponent } from './repayment-schedule-tab.component';

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

describe('RepaymentScheduleTabComponent row edit', () => {
  let dialogValue: { dueDate: Date; installmentAmount: number };
  let period: EditablePeriod;

  /** Builds the editable table with one installment of principal 500 and total 520. */
  function createComponent(editPrincipal: boolean): RepaymentScheduleTabComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { parent: null } },
        { provide: SettingsService, useValue: { dateFormat: 'yyyy-MM-dd', businessDate: new Date(2026, 9, 1) } },
        {
          provide: Dates,
          useValue: {
            formatDate: (date: number[]) => date.join('-'),
            parseDate: (date: number[]) => new Date(date[0], date[1] - 1, date[2])
          }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ data: { value: dialogValue } }) }) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RepaymentScheduleTabComponent());
    period = { period: 1, dueDate: [
        2026,
        11,
        1
      ], principalDue: 500, totalDueForPeriod: 520 } as EditablePeriod;
    component.forEditing = true;
    component.editPrincipal = editPrincipal;
    component.repaymentScheduleDetails = { periods: [period] } as any;
    return component;
  }

  /** Edits the installment with the given amount and keeps its due date. */
  function editRow(component: RepaymentScheduleTabComponent, amount: number): ScheduleChangeRecord[] {
    const changes: ScheduleChangeRecord[] = [];
    component.editPeriod.subscribe((change: ScheduleChangeRecord) => changes.push(change));
    dialogValue = { dueDate: new Date(2026, 10, 1), installmentAmount: amount };
    component.editInstallment(period);
    return changes;
  }

  it('sends the principal when the loan takes a principal change', () => {
    const component = createComponent(true);

    expect(editRow(component, 300)).toEqual([{ dueDate: '2026-11-1', principal: 300 }]);
    expect(period.principalDue).toBe(300);
    expect(period.totalDueForPeriod).toBe(520);
    expect(period.principalChanged).toBe(true);
    expect(period.changed).toBe(false);
  });

  it('sends the installment amount when the loan takes an installment amount', () => {
    const component = createComponent(false);

    expect(editRow(component, 600)).toEqual([{ dueDate: '2026-11-1', installmentAmount: 600 }]);
    expect(period.totalDueForPeriod).toBe(600);
    expect(period.principalDue).toBe(500);
    expect(period.changed).toBe(true);
  });

  it('emits no principal when the officer types the old principal again', () => {
    const component = createComponent(true);
    editRow(component, 300);

    expect(editRow(component, 500)).toEqual([{ dueDate: '2026-11-1' }]);
    expect(period.principalChanged).toBe(false);
  });

  it('accepts a principal of 0', () => {
    const component = createComponent(true);

    expect(editRow(component, 0)).toEqual([{ dueDate: '2026-11-1', principal: 0 }]);
    expect(period.principalDue).toBe(0);
  });

  it('puts the old principal back when the edited installment is deleted', () => {
    const component = createComponent(true);
    editRow(component, 300);

    component.toggleDeleteInstallment(period);

    expect(period.principalDue).toBe(500);
    expect(period.principalChanged).toBe(false);
    expect(period.deleted).toBe(true);
  });
});
