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
import { CentersService } from './centers.service';

describe('CentersService', () => {
  let service: CentersService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(CentersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the active clients of a group, also when Fineract leaves the list out', () => {
    const loaded = jest.fn();
    service.getActiveClientsOfGroup(4).subscribe(loaded);
    http.expectOne('/groups/4?associations=activeClientMembers').flush({ id: 4, activeClientMembers: [{ id: 1 }] });
    service.getActiveClientsOfGroup(5).subscribe(loaded);
    http.expectOne('/groups/5?associations=activeClientMembers').flush({ id: 5 });

    expect(loaded.mock.calls).toEqual([
      [[{ id: 1 }]],
      [[]]
    ]);
  });

  it('updates the attendance of a saved meeting', () => {
    const data = { clientsAttendance: [{ clientId: 1, attendanceType: { id: 2 } }] };
    service.updateCenterAttendance(10, 9, data).subscribe();

    const request = http.expectOne('/centers/10/meetings/9?command=saveOrUpdateAttendance');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(data);
    request.flush({});
  });

  it.each([
    [
      'MariaDB',
      { activeClients: 3, overdueGroupLoans: 0 }
    ],
    [
      'PostgreSQL',
      { activeclients: 3, overduegrouploans: 0 }
    ]
  ])('reads the summary counts from %s', (_database, row) => {
    const loaded = jest.fn();
    service.getCenterSummary('7').subscribe(loaded);
    http.expectOne((req) => req.url === '/runreports/GroupSummaryCounts').flush([row]);

    expect(loaded).toHaveBeenCalledWith([{ activeclients: 3, overduegrouploans: 0 }]);
  });
});
