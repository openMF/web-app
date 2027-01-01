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
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 11, 31) }
        },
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
        { provide: SettingsService, useValue: { dateFormat, language, businessDate: new Date(2026, 11, 31) } },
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

describe('EditFloatingRateComponent periods that have started', () => {
  const updateFloatingRate = jest.fn((_id: string, _data: any) => of({ resourceId: 7 }));
  const period = (id: number, fromDate: unknown, isDifferentialToBaseLendingRate = false) => ({
    id,
    fromDate,
    interestRate: 10,
    isDifferentialToBaseLendingRate
  });

  function createScreen(ratePeriods: object[]): EditFloatingRateComponent {
    const floatingRate = { id: 7, name: 'Float', isBaseLendingRate: false, isActive: true, ratePeriods };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ floatingRate, floatingrates: [floatingRate] }),
            snapshot: { paramMap: convertToParamMap({ id: '7' }) }
          }
        },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: MatDialog, useValue: {} },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ProductsService, useValue: { updateFloatingRate } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'yyyy-MM-dd', language: { code: 'en' }, businessDate: new Date(2026, 11, 31) }
        },
        { provide: Dates, useValue: { formatDate: (date: unknown) => date } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditFloatingRateComponent());
    component.ngOnInit();
    return component;
  }

  const sent = () => updateFloatingRate.mock.calls[0][1];

  afterEach(() => updateFloatingRate.mockClear());

  it('sends only the periods after the business date', () => {
    createScreen([
      period(3, '2027-01-01'),
      period(2, '2026-12-31'),
      period(1, '2026-01-01')
    ]).submit();
    expect(sent().ratePeriods.map((ratePeriod: any) => ratePeriod.fromDate)).toEqual(['2027-01-01']);
  });

  it('reads the dates that Fineract sends as arrays', () => {
    createScreen([
      period(
        2,
        [
          2027,
          1,
          1
        ]
      ),
      period(
        1,
        [
          2026,
          12,
          31
        ]
      )
    ]).submit();
    expect(sent().ratePeriods).toHaveLength(1);
  });

  it('saves a new name when every period has started', () => {
    const component = createScreen([period(1, '2026-01-01')]);
    component.floatingRateForm.patchValue({ name: 'Renamed' });
    component.submit();
    expect(sent().name).toBe('Renamed');
    expect(sent().ratePeriods).toBeUndefined();
  });

  it('still sends a new period when the business date reaches it before the save', () => {
    const component = createScreen([period(1, '2026-01-01')]);
    component.floatingRatePeriodsData.push({ fromDate: new Date(2026, 11, 31), interestRate: 11 });
    component.submit();
    expect(sent().ratePeriods.map((ratePeriod: any) => ratePeriod.interestRate)).toEqual([11]);
  });

  it('keeps the id of the rows, so a saved period is not taken for a new one after a failed save', () => {
    const component = createScreen([period(2, '2027-01-01')]);
    component.submit();
    expect(sent().ratePeriods[0].id).toBeUndefined();
    expect(component.floatingRatePeriodsData[0].id).toBe(2);
  });

  it('does not offer to delete the last upcoming period, because Fineract would keep it', () => {
    const component = createScreen([
      period(2, '2027-01-01'),
      period(1, '2026-01-01')
    ]);
    expect(component.isLastUpcomingLocked).toBe(true);
    expect(component.canDelete(component.floatingRatePeriodsData[0])).toBe(false);
  });

  it('offers to delete an upcoming period while another one is left to send', () => {
    const component = createScreen([
      period(3, '2027-02-01'),
      period(2, '2027-01-01'),
      period(1, '2026-01-01')
    ]);
    expect(component.floatingRatePeriodsData.map((row) => component.canDelete(row))).toEqual([
      true,
      true,
      false
    ]);
  });

  it('keeps a new period that replaces the deleted upcoming one', () => {
    const component = createScreen([period(2, '2027-01-01')]);
    const added = { fromDate: new Date(2027, 1, 1), interestRate: 11 };
    component.floatingRatePeriodsData.push(added);
    expect(component.canDelete(component.floatingRatePeriodsData[0])).toBe(true);
    component.floatingRatePeriodsData.splice(0, 1);
    expect(component.canDelete(added)).toBe(false);
  });

  it('offers to delete a new period when every saved one has started', () => {
    const component = createScreen([period(1, '2026-01-01')]);
    const added = { fromDate: new Date(2027, 0, 1), interestRate: 11 };
    component.floatingRatePeriodsData.push(added);
    expect(component.canDelete(added)).toBe(true);
    expect(component.isLastUpcomingLocked).toBe(false);
  });

  it('leaves the loaded periods alone, so a cancelled edit is not shown or sent later', () => {
    const loaded = [
      period(2, '2027-01-01'),
      period(1, '2026-01-01')
    ];
    const component = createScreen(loaded);
    component.floatingRatePeriodsData.push({ fromDate: new Date(2027, 1, 1), interestRate: 11 });
    component.floatingRatePeriodsData.splice(0, 1);
    expect(loaded.map((row) => row.id)).toEqual([
      2,
      1
    ]);
  });

  it('does not block the form for a differential period that has started', () => {
    expect(createScreen([period(1, '2026-01-01', true)]).hasInvalidDifferential).toBe(false);
  });

  it('still blocks the form for an upcoming differential period', () => {
    expect(createScreen([period(1, '2027-01-01', true)]).hasInvalidDifferential).toBe(true);
  });
});
