/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountTransfersService } from '../account-transfers.service';
import { CreateStandingInstructionsComponent } from './create-standing-instructions.component';

describe('CreateStandingInstructionsComponent', () => {
  /**
   * Builds the component and runs ngOnInit, without rendering the template.
   * @returns The initialised component.
   */
  function createComponent(): CreateStandingInstructionsComponent {
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ standingIntructionsTemplate: { fromClient: { displayName: 'Client Two' } } }),
            snapshot: { queryParams: { officeId: '1', accountType: 'fromsavings' } },
            parent: { snapshot: { params: { clientId: '2' } } }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountTransfersService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateStandingInstructionsComponent());
    component.ngOnInit();
    return component;
  }

  it('should flag a validity end that is before the validity start', () => {
    const { validFrom, validTill } = createComponent().createStandingInstructionsForm.controls;

    validFrom.setValue(new Date(2026, 11, 13));
    validTill.setValue(new Date(2026, 11, 1));

    expect(validTill.hasError('beforeStartDate')).toBe(true);
  });

  it('should accept a validity end on or after the validity start', () => {
    const { validFrom, validTill } = createComponent().createStandingInstructionsForm.controls;

    validFrom.setValue(new Date(2026, 11, 13));
    validTill.setValue(new Date(2026, 11, 13));

    expect(validTill.valid).toBe(true);
  });

  it('should check the validity end again when the validity start changes', () => {
    const { validFrom, validTill } = createComponent().createStandingInstructionsForm.controls;
    validFrom.setValue(new Date(2026, 11, 1));
    validTill.setValue(new Date(2026, 11, 10));

    validFrom.setValue(new Date(2026, 11, 20));

    expect(validTill.hasError('beforeStartDate')).toBe(true);
  });
});
