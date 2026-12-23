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
