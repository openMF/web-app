/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditTellerComponent } from './edit-teller.component';

describe('EditTellerComponent', () => {
  const startDateArray = [
    2026,
    1,
    10
  ];
  const endDateArray = [
    2026,
    12,
    31
  ];

  function createComponent(
    tellerOverrides: Record<string, any> = {},
    updateTeller: jest.Mock = jest.fn().mockReturnValue(of({ resourceId: 42 })),
    handle: jest.Mock = jest.fn().mockReturnValue(false)
  ) {
    const router = { navigate: jest.fn() };
    const route = {
      data: of({
        teller: {
          id: 42,
          officeId: 1,
          name: 'Main Teller',
          description: 'Front desk',
          startDate: startDateArray,
          endDate: endDateArray,
          status: 'ACTIVE',
          ...tellerOverrides
        },
        offices: [{ id: 1, name: 'Head Office' }]
      })
    };
    const dateUtils = {
      parseDate: jest.fn((value: number[]) => new Date(value[0], value[1] - 1, value[2])),
      formatDate: jest.fn((value: Date) => {
        const y = value.getFullYear();
        const m = String(value.getMonth() + 1).padStart(2, '0');
        const d = String(value.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      })
    };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: OrganizationService, useValue: { updateTeller } },
        { provide: PendingApprovalService, useValue: { handle } },
        {
          provide: SettingsService,
          useValue: {
            maxFutureDate: new Date(2100, 0, 1),
            language: { code: 'en' },
            dateFormat: 'yyyy-MM-dd'
          }
        },
        { provide: Dates, useValue: dateUtils }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new EditTellerComponent());
    component.ngOnInit();
    return { component, updateTeller, router, route, handle, dateUtils };
  }

  it('sends empty string for endDate when a saved end date is cleared', () => {
    const { component, updateTeller, router, route } = createComponent();

    component.tellerForm.patchValue({ endDate: null });
    component.submit();

    expect(updateTeller).toHaveBeenCalledWith(42, {
      name: 'Main Teller',
      description: 'Front desk',
      startDate: '2026-01-10',
      endDate: '',
      status: 300,
      officeId: 1,
      dateFormat: 'yyyy-MM-dd',
      locale: 'en'
    });
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../../',
        42
      ],
      { relativeTo: route }
    );
  });

  it('sends empty string for endDate when teller has no end date', () => {
    const { component, updateTeller } = createComponent({ endDate: undefined });

    expect(component.tellerForm.value.endDate).toBe('');
    component.submit();

    expect(updateTeller).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        startDate: '2026-01-10',
        endDate: ''
      })
    );
  });

  it('formats and sends endDate when a date is set', () => {
    const { component, updateTeller } = createComponent();

    component.submit();

    expect(updateTeller).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        startDate: '2026-01-10',
        endDate: '2026-12-31'
      })
    );
  });

  it('maps inactive status to 400 and stops navigation when pending approval', () => {
    const handle = jest.fn().mockReturnValue(true);
    const updateTeller = jest.fn().mockReturnValue(of({ commandId: 9 }));
    const { component, router } = createComponent({ status: 'INACTIVE' }, updateTeller, handle);

    component.submit();

    expect(updateTeller).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        status: 400
      })
    );
    expect(handle).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
