/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { DatePipe, registerLocaleData } from '@angular/common';
import localeFR from '@angular/common/locales/fr';
import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSort } from '@angular/material/sort';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { of } from 'rxjs';
import { EditFloatingRateComponent } from './edit-floating-rate.component';

describe('EditFloatingRateComponent differential periods', () => {
  const markForCheck = jest.fn();

  function createScreen(floatingrates: object[], overrides: object = {}): EditFloatingRateComponent {
    const floatingRate = {
      id: 1,
      name: 'Edited',
      isBaseLendingRate: false,
      isActive: true,
      ratePeriods: [{ fromDate: '2030-01-01', isDifferentialToBaseLendingRate: true }],
      ...overrides
    };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ floatingRate, floatingrates }) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: Router, useValue: {} },
        { provide: ProductsService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (date: string) => date } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditFloatingRateComponent());
    component.ngOnInit();
    return component;
  }

  const base = (id: number, isActive = true) => ({ id, isBaseLendingRate: true, isActive });

  it('allows differential periods only with another active base lending rate', () => {
    expect(createScreen([base(2)]).canBeDifferential).toBe(true);
  });

  it.each([
    [
      'no base rate',
      []
    ],
    [
      'an inactive base rate',
      [base(2, false)]
    ],
    [
      'only the edited rate as base',
      [base(1)]
    ]
  ])('blocks differential periods with %s', (_, floatingrates) => {
    expect(createScreen(floatingrates).hasInvalidDifferential).toBe(true);
  });

  it('blocks differential periods once the rate is ticked as base lending rate', () => {
    const component = createScreen([base(2)]);
    component.floatingRateForm.patchValue({ isBaseLendingRate: true });
    expect(component.hasInvalidDifferential).toBe(true);
  });

  it('blocks a second base lending rate', () => {
    const component = createScreen([base(2)]);
    expect(component.hasDuplicateBaseRate).toBe(false);
    component.floatingRateForm.patchValue({ isBaseLendingRate: true });
    expect(component.hasDuplicateBaseRate).toBe(true);
  });

  it.each([
    [
      'it is the current base rate',
      [base(1)]
    ],
    [
      'the other base rate is inactive',
      [base(2, false)]
    ]
  ])('allows ticking base lending rate when %s', (_, floatingrates) => {
    const component = createScreen(floatingrates);
    component.floatingRateForm.patchValue({ isBaseLendingRate: true });
    expect(component.hasDuplicateBaseRate).toBe(false);
  });

  it('blocks saving an inactive base rate while another one is active', () => {
    const component = createScreen([base(2)], { isBaseLendingRate: true, isActive: false });
    expect(component.hasDuplicateBaseRate).toBe(true);
  });

  it('clears the error and refreshes the view when the period is deleted', () => {
    const component = createScreen([]);
    component.deleteFloatingRatePeriod(component.floatingRatePeriodsData[0]);
    expect(component.hasInvalidDifferential).toBe(false);
    expect(markForCheck).toHaveBeenCalled();
  });
});

describe('EditFloatingRateComponent dates of new periods', () => {
  const updateFloatingRate = jest.fn((_id: string, _data: any) => of({ resourceId: 7 }));
  registerLocaleData(localeFR);

  /** Opens Edit Floating Rate on a rate with one saved period and adds a period from the picked date. */
  function addPeriod(dateFormat: string, picked: Date, code = 'en'): EditFloatingRateComponent {
    const language = { name: code, code };
    jest.spyOn(Dates.prototype, 'language', 'get').mockReturnValue(language);
    const floatingRate = {
      id: 7,
      name: 'Float',
      isBaseLendingRate: false,
      isActive: true,
      ratePeriods: [{ id: 1, fromDate: '2027-03-01', interestRate: 10, isDifferentialToBaseLendingRate: false }]
    };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        DatePipe,
        Dates,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ floatingRate, floatingrates: [floatingRate] }),
            snapshot: { paramMap: convertToParamMap({ id: '7' }) }
          }
        },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: MatDialog,
          useValue: {
            open: () => ({
              afterClosed: () => of({ fromDate: picked, interestRate: 9.5, isDifferentialToBaseLendingRate: false })
            })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateFloatingRate } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: SettingsService, useValue: { dateFormat, language } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditFloatingRateComponent());
    component.ngOnInit();
    component.addFloatingRatePeriod();
    return component;
  }

  const sentDates = () => updateFloatingRate.mock.calls[0][1].ratePeriods.map((period: any) => period.fromDate);

  afterEach(() => {
    updateFloatingRate.mockClear();
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
  });

  it('sends 5 February 2027 as 05/02/2027 with the date format dd/MM/yyyy', () => {
    addPeriod('dd/MM/yyyy', new Date(2027, 1, 5)).submit();
    expect(sentDates()).toEqual([
      '01/03/2027',
      '05/02/2027'
    ]);
  });

  it('sends a picked day after the 12th', () => {
    addPeriod('dd/MM/yyyy', new Date(2027, 1, 15)).submit();
    expect(sentDates()[1]).toBe('15/02/2027');
  });

  it('sends the date in French with the default date format', () => {
    addPeriod('dd MMMM yyyy', new Date(2027, 1, 5), 'fr').submit();
    expect(sentDates()[1]).toBe('05 février 2027');
  });

  it('keeps the default date format in English', () => {
    addPeriod('dd MMMM yyyy', new Date(2027, 1, 5)).submit();
    expect(sentDates()[1]).toBe('05 February 2027');
  });

  it('keeps the dates of the rate that its view shows after the save', () => {
    const component = addPeriod('dd/MM/yyyy', new Date(2027, 1, 5));
    component.submit();
    expect(component.floatingRatePeriodsData.map((period: any) => period.fromDate)).toEqual([
      '2027-03-01',
      new Date(2027, 1, 5)
    ]);
  });

  it('sorts a saved period and a picked one by their date', () => {
    const component = addPeriod('dd/MM/yyyy', new Date(2027, 1, 5));
    const sort = { active: 'fromDate', direction: 'asc' } as MatSort;
    const sorted = component.dataSource.sortData(component.floatingRatePeriodsData.slice(), sort);
    expect(sorted.map((period: any) => period.fromDate)).toEqual([
      new Date(2027, 1, 5),
      '2027-03-01'
    ]);
  });
});
