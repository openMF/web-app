/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { IconsModule } from 'app/shared/icons.module';
import { StaffAssignmentHistoryComponent } from './staff-assignment-history.component';

describe('StaffAssignmentHistoryComponent', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = jest.fn(() => 'blob:staff-history-1');
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  function createComponent(centersActionData: any): ComponentFixture<StaffAssignmentHistoryComponent> {
    TestBed.configureTestingModule({
      imports: [
        StaffAssignmentHistoryComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ centersActionData }) } }
      ]
    });
    const fixture = TestBed.createComponent(StaffAssignmentHistoryComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('creates a blob URL on init and revokes it on destroy', () => {
    const fixture = createComponent({
      headers: { get: () => 'application/pdf' },
      body: 'pdf-content'
    });

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.pentahoUrl).toBeTruthy();

    fixture.destroy();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:staff-history-1');
  });

  it('does not create a blob URL when response body is empty', () => {
    const fixture = createComponent({
      headers: { get: () => 'application/pdf' },
      body: ''
    });

    expect(URL.createObjectURL).not.toHaveBeenCalled();
    fixture.destroy();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});
