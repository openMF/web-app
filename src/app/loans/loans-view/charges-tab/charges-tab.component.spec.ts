/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSort, SortDirection } from '@angular/material/sort';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it } from '@jest/globals';

import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { ChargesTabComponent } from './charges-tab.component';

describe('ChargesTabComponent', () => {
  /**
   * Creates the tab for a loan as the loan details resolver returns it.
   * @param loanDetails Loan details from GET /loans/{loanId}
   * @param chargeAccrualDate Value of the charge-accrual-date configuration
   */
  async function createTab(loanDetails: any, chargeAccrualDate = 'due-date'): Promise<ChargesTabComponent> {
    await TestBed.configureTestingModule({
      imports: [ChargesTabComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { parent: { data: of({ loanDetailsData: loanDetails }) }, data: of({}) } },
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: SystemService, useValue: { getConfigurationByName: () => of({ stringValue: chargeAccrualDate }) } },
        DatePipe,
        Dates,
        { provide: LoansService, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: MatDialog, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: AlertService, useValue: {} }
      ]
    })
      .overrideComponent(ChargesTabComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    return TestBed.createComponent(ChargesTabComponent).componentInstance;
  }

  it('shows an empty charges table for a loan without charges', async () => {
    // Fineract leaves `charges` out of the loan details when the loan has none.
    const component = await createTab({ status: { value: 'Active' } });

    expect(() => component.ngOnInit()).not.toThrow();
    expect(component.chargesData).toEqual([]);
    expect(component.dataSource.data).toEqual([]);
    expect(component.displayedColumns).toContain('name');
  });

  it('leaves the due date empty for a charge without one', async () => {
    const component = await createTab({
      status: { value: 'Active' },
      charges: [
        // Fineract leaves `dueDate` out of a disbursement charge.
        { id: 1, chargeTimeType: { value: 'Disbursement' } },
        { id: 2, chargeTimeType: { value: 'Specified due date' }, dueDate: [
            2026,
            11,
            20
          ] },
        { id: 3, chargeTimeType: { value: 'Specified due date' }, dueDate: [
            2027,
            1,
            15
          ] }
      ]
    });
    component.ngOnInit();

    expect(
      component.dataSource.data.map(({ id, dueDate }) => [
        id,
        dueDate
      ])
    ).toEqual([
      [
        3,
        new Date(2027, 0, 15)
      ],
      [
        2,
        new Date(2026, 10, 20)
      ],
      [
        1,
        null
      ]
    ]);
  });

  describe('sorting', () => {
    const charge = (id: number, values: any) => ({ id, chargeTimeType: { value: 'Specified due date' }, ...values });

    /** Sorts the charges the way a click on the column header does and returns their ids. */
    function sortedIds(component: ChargesTabComponent, active: string, direction: SortDirection): number[] {
      const { dataSource } = component;
      return dataSource.sortData([...dataSource.data], { active, direction } as MatSort).map(({ id }) => id);
    }

    it.each([
      [
        'due',
        'amount'
      ],
      [
        'paid',
        'amountPaid'
      ],
      [
        'waived',
        'amountWaived'
      ],
      [
        'outstanding',
        'amountOutstanding'
      ]
    ])('sorts the %s column by %s', async (column, field) => {
      const component = await createTab({
        status: { value: 'Active' },
        charges: [
          charge(1, { [field]: 100 }),
          charge(2, { [field]: 0 }),
          charge(3, { [field]: 25 })
        ]
      });
      component.ngOnInit();

      expect(sortedIds(component, column, 'asc')).toEqual([
        2,
        3,
        1
      ]);
      expect(sortedIds(component, column, 'desc')).toEqual([
        1,
        3,
        2
      ]);
    });

    it('sorts the type column with fees before penalties', async () => {
      const component = await createTab({
        status: { value: 'Active' },
        charges: [
          charge(1, { penalty: true }),
          charge(2, { penalty: false })
        ]
      });
      component.ngOnInit();

      expect(sortedIds(component, 'feepenalty', 'asc')).toEqual([
        2,
        1
      ]);
      expect(sortedIds(component, 'feepenalty', 'desc')).toEqual([
        1,
        2
      ]);
    });

    it('sorts the payment due at column by the charge time type', async () => {
      const component = await createTab({
        status: { value: 'Active' },
        charges: [
          charge(1, { chargeTimeType: { value: 'Specified due date' } }),
          charge(2, { chargeTimeType: { value: 'Disbursement' } }),
          charge(3, { chargeTimeType: { value: 'Instalment Fee' } })
        ]
      });
      component.ngOnInit();

      expect(sortedIds(component, 'paymentdueat', 'asc')).toEqual([
        2,
        3,
        1
      ]);
      expect(sortedIds(component, 'paymentdueat', 'desc')).toEqual([
        1,
        3,
        2
      ]);
    });

    it('sorts the date column by the date it shows', async () => {
      const loanDetails = () => ({
        status: { value: 'Active' },
        charges: [
          charge(1, { dueDate: new Date(2026, 0, 10), submittedOnDate: new Date(2026, 0, 3) }),
          charge(2, { dueDate: new Date(2026, 0, 20), submittedOnDate: new Date(2026, 0, 1) })
        ]
      });

      const byDueDate = await createTab(loanDetails());
      byDueDate.ngOnInit();
      expect(sortedIds(byDueDate, 'dueDate', 'asc')).toEqual([
        1,
        2
      ]);

      TestBed.resetTestingModule();
      const bySubmittedOnDate = await createTab(loanDetails(), 'submitted-date');
      bySubmittedOnDate.ngOnInit();
      expect(sortedIds(bySubmittedOnDate, 'dueDate', 'asc')).toEqual([
        2,
        1
      ]);
    });
  });
});
