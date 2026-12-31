/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { OrganizationService } from '../organization.service';
import { EmployeesOfficesResolver } from './employees-offices.resolver';

describe('EmployeesOfficesResolver', () => {
  let resolver: EmployeesOfficesResolver;
  let organizationService: jest.Mocked<OrganizationService>;

  beforeEach(() => {
    organizationService = {
      getOffices: jest.fn()
    } as any;

    TestBed.configureTestingModule({
      providers: [
        EmployeesOfficesResolver,
        { provide: OrganizationService, useValue: organizationService }
      ]
    });

    resolver = TestBed.inject(EmployeesOfficesResolver);
  });

  it('emits the offices', () => {
    const offices = [{ id: 1, name: 'Head Office' }];
    const emitted: any[] = [];
    organizationService.getOffices.mockReturnValue(of(offices));

    resolver.resolve().subscribe((value) => emitted.push(value));

    expect(emitted).toEqual([offices]);
    expect(organizationService.getOffices).toHaveBeenCalledWith(true);
  });

  it('emits an empty list when the offices cannot be read', () => {
    const emitted: any[] = [];
    let failed = false;
    organizationService.getOffices.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

    resolver.resolve().subscribe({ next: (value) => emitted.push(value), error: () => (failed = true) });

    expect(emitted).toEqual([[]]);
    expect(failed).toBe(false);
  });
});
