/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { FloatingRatePeriodDialogComponent } from './floating-rate-period-dialog.component';

describe('FloatingRatePeriodDialogComponent', () => {
  const close = jest.fn();

  function createDialog(data: object): FloatingRatePeriodDialogComponent {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: SettingsService, useValue: { businessDate: new Date(2030, 0, 1) } },
        { provide: Dates, useValue: { parseDate: (value: string) => new Date(value) } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new FloatingRatePeriodDialogComponent());
    component.ngOnInit();
    return component;
  }

  const differential = (component: FloatingRatePeriodDialogComponent) =>
    component.floatingRatePeriodForm.controls.isDifferentialToBaseLendingRate;

  it('allows a differential period when the rate can be differential', () => {
    expect(differential(createDialog({ canBeDifferential: true })).enabled).toBe(true);
  });

  it('blocks a differential period and still returns false for it', () => {
    const component = createDialog({ canBeDifferential: false });
    expect(differential(component).disabled).toBe(true);

    component.submit();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ isDifferentialToBaseLendingRate: false }));
  });

  it('lets an already differential period be unticked', () => {
    const component = createDialog({
      canBeDifferential: false,
      isNew: true,
      fromDate: '2030-02-01',
      isDifferentialToBaseLendingRate: true
    });
    expect(differential(component).enabled).toBe(true);
  });
});
