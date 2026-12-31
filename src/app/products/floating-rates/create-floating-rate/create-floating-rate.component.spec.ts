/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { DatePipe, registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { of } from 'rxjs';
import { CreateFloatingRateComponent } from './create-floating-rate.component';

describe('CreateFloatingRateComponent base lending rate', () => {
  function createScreen(floatingrates: object[]): CreateFloatingRateComponent {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ floatingrates }) } },
        { provide: ChangeDetectorRef, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: ProductsService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: {} },
        { provide: TranslateService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateFloatingRateComponent());
    component.ngOnInit();
    return component;
  }

  const base = (isActive: boolean) => ({ id: 2, isBaseLendingRate: true, isActive });

  it('blocks a second base lending rate only once ticked', () => {
    const component = createScreen([base(true)]);
    expect(component.hasDuplicateBaseRate).toBe(false);
    component.floatingRateForm.patchValue({ isBaseLendingRate: true });
    expect(component.hasDuplicateBaseRate).toBe(true);
  });

  it.each([
    [
      'there is no base rate',
      []
    ],
    [
      'the base rate is inactive',
      [base(false)]
    ]
  ])('allows ticking base lending rate when %s', (_, floatingrates) => {
    const component = createScreen(floatingrates);
    component.floatingRateForm.patchValue({ isBaseLendingRate: true });
    expect(component.hasDuplicateBaseRate).toBe(false);
  });
});

describe('CreateFloatingRateComponent dates of new periods', () => {
  const createFloatingRate = jest.fn((_data: any) => of({ resourceId: 8 }));
  let language: { name: string; code: string };

  function addPeriod(dateFormat: string, picked: Date): CreateFloatingRateComponent {
    language = { name: 'en', code: 'en' };
    jest.spyOn(Dates.prototype, 'language', 'get').mockReturnValue(language);
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        DatePipe,
        Dates,
        { provide: ActivatedRoute, useValue: { data: of({ floatingrates: [] }) } },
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
        { provide: ProductsService, useValue: { createFloatingRate } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: SettingsService, useValue: { dateFormat, language } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateFloatingRateComponent());
    component.ngOnInit();
    component.addFloatingRatePeriod();
    return component;
  }

  afterEach(() => {
    createFloatingRate.mockClear();
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
  });

  it('keeps the picked date in the table row and sends it once formatted', () => {
    const component = addPeriod('dd/MM/yyyy', new Date(2027, 1, 5));
    // The table and the period dialog read the row, so a formatted text like 05/02/2027 would be read as 2 May.
    expect(component.floatingRatePeriodsData[0].fromDate).toEqual(new Date(2027, 1, 5));

    component.submit();

    expect(createFloatingRate.mock.calls[0][0].ratePeriods[0].fromDate).toBe('05/02/2027');
  });

  it('sends the locale of the language the date is written in', () => {
    registerLocaleData(localeFr);
    const component = addPeriod('dd MMMM yyyy', new Date(2027, 1, 5));
    // The toolbar can change the language after the period is added.
    language.code = 'fr';

    component.submit();

    const sent = createFloatingRate.mock.calls[0][0].ratePeriods[0];
    expect(sent.fromDate).toBe('05 février 2027');
    expect(sent.locale).toBe('fr');
  });
});
