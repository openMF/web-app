/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { config, of, Subject } from 'rxjs';

import { SystemService } from 'app/system/system.service';
import { WorkflowJobsComponent } from './workflow-jobs.component';

// The real diagram needs d3, which Jest can not load, and these tests do not look at it.
jest.mock('./workflow-diagram/workflow-diagram.component', () => {
  @Component({ selector: 'mifosx-workflow-diagram', template: '' })
  class WorkflowDiagramComponent {
    @Input() jobStepsData: unknown;
  }
  return { WorkflowDiagramComponent };
});

/** Renders the tab below a parent, as the app does, so only a tab marked for check is refreshed. */
@Component({
  template: '<mifosx-workflow-jobs></mifosx-workflow-jobs>',
  imports: [WorkflowJobsComponent]
})
class HostComponent {}

describe('WorkflowJobsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let component: WorkflowJobsComponent;
  let steps: Subject<any>;
  let dialogClosed: Subject<any>;
  let systemService: { [method: string]: jest.Mock };

  beforeEach(async () => {
    steps = new Subject<any>();
    dialogClosed = new Subject<any>();
    systemService = {
      getWorkflowJobNames: jest.fn(() => of({ businessJobs: ['LOAN_CLOSE_OF_BUSINESS'] })),
      getWorkflowJobSteps: jest.fn(() => steps),
      getAvailablesJobSteps: jest.fn(() =>
        of({ availableBusinessSteps: [{ stepName: 'UPDATE_ARREARS', stepDescription: 'Update arrears' }] })
      ),
      putWorkflowJobSteps: jest.fn(() => of({}))
    };
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: SystemService, useValue: systemService },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => dialogClosed }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faPlus, faTrash);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    component = fixture.debugElement.query(By.directive(WorkflowJobsComponent)).componentInstance;
    await refresh();
    // The new job options refresh the tab once more. Let that pass, so it can not hide a missing refresh.
    await refresh();
  });

  /** Waits for pending promises and refreshes the page as Angular does after a request. */
  async function refresh() {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  /** Picks the job, then answers the request for its steps. */
  async function pickJob() {
    component.getWorkflowJobSteps('LOAN_CLOSE_OF_BUSINESS');
    steps.next({
      businessSteps: [
        { stepName: 'CHECK_DUE', order: 2 },
        { stepName: 'APPLY_CHARGE', order: 1 }
      ]
    });
    await refresh();
  }

  const rows = () =>
    [...fixture.nativeElement.querySelectorAll('td.mat-column-stepName')].map((cell: HTMLElement) =>
      cell.textContent.trim()
    );
  const button = (label: string) =>
    [...fixture.nativeElement.querySelectorAll('button')].find((element: HTMLButtonElement) =>
      element.textContent.includes(`labels.buttons.${label}`)
    ) as HTMLButtonElement;

  it('shows the steps of a job as soon as they are loaded', async () => {
    await pickJob();

    expect(rows()).toEqual([
      'APPLY_CHARGE',
      'CHECK_DUE'
    ]);
  });

  it('removes a deleted step, then hides Apply Changes once it is saved', async () => {
    await pickJob();

    fixture.nativeElement.querySelector('td.mat-column-actions button').click();
    fixture.detectChanges();
    dialogClosed.next({ delete: true });
    await refresh();

    expect(rows()).toEqual(['CHECK_DUE']);
    expect(button('Apply Changes')).toBeTruthy();

    button('Apply Changes').click();
    fixture.detectChanges();
    await refresh();

    expect(systemService.putWorkflowJobSteps).toHaveBeenCalledWith('LOAN_CLOSE_OF_BUSINESS', {
      businessSteps: [{ stepName: 'CHECK_DUE', order: 1 }]
    });
    expect(button('Apply Changes')).toBeUndefined();
  });

  it('shows a linked step and Apply Changes at once', async () => {
    await pickJob();

    button('Link Job Step').click();
    await refresh();
    dialogClosed.next({ data: { value: { stepName: 'UPDATE_ARREARS' } } });
    await refresh();

    expect(rows()).toEqual([
      'APPLY_CHARGE',
      'CHECK_DUE',
      'UPDATE_ARREARS'
    ]);
    expect(button('Apply Changes')).toBeTruthy();
  });

  it('keeps Apply Changes for a step deleted while a save is pending', async () => {
    const saved = new Subject<any>();
    systemService.putWorkflowJobSteps.mockReturnValue(saved);
    await pickJob();
    component.removeJobStep(0);
    dialogClosed.next({ delete: true });
    await refresh();

    button('Apply Changes').click();
    await refresh();

    dialogClosed = new Subject<any>();
    component.removeJobStep(0);
    dialogClosed.next({ delete: true });
    await refresh();
    saved.next({});
    saved.complete();
    await refresh();

    expect(rows()).toEqual([]);
    expect(button('Apply Changes')).toBeTruthy();
  });

  it('shows Apply Changes again when the save fails', async () => {
    const saved = new Subject<any>();
    systemService.putWorkflowJobSteps.mockReturnValue(saved);
    await pickJob();
    component.removeJobStep(0);
    dialogClosed.next({ delete: true });
    await refresh();

    button('Apply Changes').click();
    await refresh();
    expect(button('Apply Changes')).toBeUndefined();

    saved.error(new Error('The save failed'));
    await refresh();

    expect(button('Apply Changes')).toBeTruthy();
  });

  it('changes nothing when a dialog is closed with Escape', async () => {
    await pickJob();
    component.removeJobStep(0);
    component.addJobStep();
    await refresh();
    // RxJS reports an error of a subscriber later, so it has to be caught here.
    const onUnhandledError = jest.fn();
    config.onUnhandledError = onUnhandledError;
    dialogClosed.next(undefined);
    await refresh();
    config.onUnhandledError = null;

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(2);
    expect(button('Apply Changes')).toBeUndefined();
  });
});
