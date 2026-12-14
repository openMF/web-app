/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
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
        { provide: Dates, useValue: {} },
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
