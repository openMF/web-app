/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTabGroup } from '@angular/material/tabs';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';

import { CobWorkflowComponent } from './cob-workflow/cob-workflow.component';
import { ManageJobsComponent } from './manage-jobs.component';

// The tabs load data and libraries that are not needed here.
jest.mock('./scheduler-jobs/manage-scheduler-jobs.component', () => {
  @Component({ selector: 'mifosx-manage-scheduler-jobs', template: '' })
  class ManageSchedulerJobsComponent {}
  return { ManageSchedulerJobsComponent };
});
jest.mock('./workflow-jobs/workflow-jobs.component', () => {
  @Component({ selector: 'mifosx-workflow-jobs', template: '' })
  class WorkflowJobsComponent {}
  return { WorkflowJobsComponent };
});
jest.mock('./cob-workflow/cob-workflow.component', () => {
  @Component({ selector: 'mifosx-cob-workflow', template: '' })
  class CobWorkflowComponent {
    getCOBCatchUpStatus = jest.fn();
  }
  return { CobWorkflowComponent };
});

describe('ManageJobsComponent', () => {
  it('updates the catch-up status each time the COB tab is opened', () => {
    TestBed.configureTestingModule({
      imports: [
        ManageJobsComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ]
    });
    const fixture = TestBed.createComponent(ManageJobsComponent);
    fixture.detectChanges();
    const tabs = fixture.debugElement.query(By.directive(MatTabGroup));
    const open = (index: number) => {
      tabs.componentInstance.selectedIndex = index;
      tabs.triggerEventHandler('selectedTabChange', { index });
      fixture.detectChanges();
    };

    open(2);
    const cobTab = fixture.debugElement.query(By.directive(CobWorkflowComponent)).componentInstance;
    expect(cobTab.getCOBCatchUpStatus).toHaveBeenCalledTimes(1);

    open(1);
    expect(cobTab.getCOBCatchUpStatus).toHaveBeenCalledTimes(1);

    open(2);
    expect(cobTab.getCOBCatchUpStatus).toHaveBeenCalledTimes(2);
  });
});
