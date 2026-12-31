/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { NavigationService } from './navigation.service';

describe('NavigationService', () => {
  it('asks for the inactive staff too, as they can still have centers and groups', () => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    const http = TestBed.inject(HttpTestingController);

    TestBed.inject(NavigationService).getEmployees(2).subscribe();

    const { request } = http.expectOne(({ url }) => url === '/staff');
    expect(request.params.get('officeId')).toBe('2');
    expect(request.params.get('status')).toBe('all');
    http.verify();
  });
});
