/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { ViewHistorySchedulerJobComponent } from './view-history-scheduler-job.component';

describe('ViewHistorySchedulerJobComponent', () => {
  let component: ViewHistorySchedulerJobComponent;
  let fixture: ComponentFixture<ViewHistorySchedulerJobComponent>;
  let router: Router;
  const afterClosed = jest.fn(() => of(undefined));
  const dialogOpen = jest.fn(() => ({ afterClosed }));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewHistorySchedulerJobComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ jobsSchedulerHistory: { pageItems: [{ version: 3, jobRunErrorLog: 'Job failed' }] } })
          }
        },
        { provide: MatDialog, useValue: { open: dialogOpen } }
      ]
    })
      // Only the error log action is under test here.
      .overrideComponent(ViewHistorySchedulerJobComponent, { set: { template: '' } })
      .compileComponents();

    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ViewHistorySchedulerJobComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should open the error log and stay on the history page after it closes', () => {
    component.openError(3);

    expect(dialogOpen).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: 'Job failed' }));
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
