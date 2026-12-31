/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { CdkStepper } from '@angular/cdk/stepper';
import { UntypedFormArray, UntypedFormBuilder } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RecurringDepositProductInterestRateChartStepComponent } from './recurring-deposit-product-interest-rate-chart-step.component';

describe('RecurringDepositProductInterestRateChartStepComponent', () => {
  const slab = (id: number, fromPeriod: number, toPeriod: number) => ({
    id,
    fromPeriod,
    toPeriod,
    periodType: { id: 2 },
    annualInterestRate: 5,
    description: `Slab ${id}`
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: CdkStepper, useValue: {} },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: Dates, useValue: { parseDate: () => new Date(2024, 0, 1) } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
  });

  it('removes the row from the table after a slab is deleted', () => {
    const fixture = TestBed.createComponent(RecurringDepositProductInterestRateChartStepComponent);
    fixture.componentRef.setInput('recurringDepositProductsTemplate', {
      chartTemplate: { periodTypes: [{ id: 2, value: 'Months' }] },
      activeChart: { id: 7, chartSlabs: [
          slab(1, 1, 12),
          slab(2, 13, 24)
        ] }
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Slab 2');

    const component = fixture.componentInstance;
    component.delete(component.charts.at(0).get('chartSlabs') as UntypedFormArray, 1);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Slab 1');
    expect(fixture.nativeElement.textContent).not.toContain('Slab 2');
  });

  it('loads the saved incentives of each slab and sends them back with their ids', () => {
    const incentive = (id: number, age: string) => ({
      id,
      amount: 1,
      attributeName: { id: 3, value: 'age' },
      attributeValue: age,
      conditionType: { id: 3, value: 'greaterthan' },
      entityType: { id: 2, value: 'Customer' },
      incentiveType: { id: 3, value: 'Incentive' }
    });
    const sent = (id: number, age: number) => ({
      id,
      amount: 1,
      attributeName: 3,
      attributeValue: age,
      conditionType: 3,
      entityType: 2,
      incentiveType: 3
    });
    const fixture = TestBed.createComponent(RecurringDepositProductInterestRateChartStepComponent);
    fixture.componentRef.setInput('recurringDepositProductsTemplate', {
      chartTemplate: { periodTypes: [{ id: 2, value: 'Months' }] },
      activeChart: {
        id: 7,
        chartSlabs: [
          { ...slab(1, 1, 12), incentives: [incentive(11, '60')] },
          { ...slab(2, 13, 24), incentives: [incentive(12, '70')] }
        ]
      }
    });
    fixture.detectChanges();

    const slabs = fixture.componentInstance.recurringDepositProductInterestRateChartForm.value.charts[0].chartSlabs;

    expect(slabs[0].incentives).toEqual([sent(11, 60)]);
    expect(slabs[1].incentives).toEqual([sent(12, 70)]);
  });

  it('shows a new slab in the table right after it is added', () => {
    const fixture = TestBed.createComponent(RecurringDepositProductInterestRateChartStepComponent);
    fixture.componentRef.setInput('recurringDepositProductsTemplate', {
      chartTemplate: { periodTypes: [{ id: 2, value: 'Months' }] },
      activeChart: { id: 7, chartSlabs: [slab(1, 1, 12)] }
    });
    fixture.detectChanges();
    const newSlab = new UntypedFormBuilder().group({
      ...slab(2, 13, 24),
      periodType: 2,
      amountRangeFrom: '',
      amountRangeTo: ''
    });
    jest.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of({ data: newSlab }) } as any);

    const component = fixture.componentInstance;
    component.addChartSlab(component.charts.at(0).get('chartSlabs') as UntypedFormArray);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Slab 2');
  });
});
