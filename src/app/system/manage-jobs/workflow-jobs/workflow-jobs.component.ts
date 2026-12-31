/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkDragDrop, moveItemInArray, CdkDropList, CdkDrag } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, ViewChild, inject } from '@angular/core';
import { UntypedFormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import { SystemService } from 'app/system/system.service';
import { MatButton, MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTooltip } from '@angular/material/tooltip';
import { WorkflowDiagramComponent } from './workflow-diagram/workflow-diagram.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

export interface JobStep {
  stepName: string;
  stepDescription: string;
  order: number;
}

@Component({
  selector: 'mifosx-workflow-jobs',
  templateUrl: './workflow-jobs.component.html',
  styleUrls: ['./workflow-jobs.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    CdkDropList,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatIconButton,
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    CdkDrag,
    WorkflowDiagramComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WorkflowJobsComponent implements OnInit {
  private systemService = inject(SystemService);
  dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  stepOrderHasChanged = false;

  jobNameOptions: any = [];
  jobStepsData: any = [];
  jobAvailableStepsData: JobStep[] = [];
  jobStepsDataBase: any = [];
  jobStepName: String = null;

  jobName = new UntypedFormControl('', Validators.required);

  /** Pending request for the steps of the selected job. */
  private stepsRequest?: Subscription;

  @ViewChild('table') table: MatTable<JobStep>;

  /** Columns to be displayed in the table. */
  displayedColumns: string[] = [
    'stepName',
    'stepOrder',
    'actions'
  ];

  ngOnInit(): void {
    this.systemService
      .getWorkflowJobNames()
      .toPromise()
      .then((jobNames) => {
        this.jobNameOptions = jobNames.businessJobs.sort(function (a: any, b: any) {
          return a.stepName - b.stepName;
        });
        // OnPush: responses and dialog results arrive after the click, so the view has to be told to update.
        this.cdr.markForCheck();
      });
  }

  /**
   * Get the Workflow Job steps data
   * @param {string} jobName Value to Workflow Job name.
   */
  getWorkflowJobSteps(jobName: string) {
    // A late answer for the previous job must not replace the steps of this one.
    this.stepsRequest?.unsubscribe();
    // Nothing of the previous job may stay on the page, or it could be saved to the wrong job.
    this.jobStepName = null;
    this.jobStepsData = [];
    this.jobStepsDataBase = this.jobStepsData;
    this.stepOrderHasChanged = false;
    this.stepsRequest = this.systemService.getWorkflowJobSteps(jobName).subscribe((data: any) => {
      this.jobStepName = jobName;
      this.jobStepsData = data.businessSteps.sort(function (a: JobStep, b: JobStep) {
        return a.order - b.order;
      });
      this.jobStepsDataBase = this.jobStepsData;
      this.cdr.markForCheck();
    });
  }

  dropTable(event: CdkDragDrop<JobStep[]>) {
    const prevIndex = this.jobStepsData.findIndex((d: JobStep) => d === event.item.data);
    moveItemInArray(this.jobStepsData, prevIndex, event.currentIndex);
    this.jobStepsData = [...this.jobStepsData];
    this.table.renderRows();
    this.stepOrderHasChanged = true;
  }

  /**
   * Delete particular Job Step from Workflow Job
   */
  removeJobStep(index: number) {
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.translateService.instant('labels.text.this') }
    });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.jobStepsData.splice(index, 1);
        this.jobStepsData = this.jobStepsData.concat([]);
        this.jobStepsData = [...this.jobStepsData];
        this.stepOrderHasChanged = true;
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Add Job Step to Workflow
   */
  addJobStep() {
    if (this.jobStepName != null) {
      const jobDatas = this.jobStepName.split('_');
      const loadedSteps = this.jobStepsDataBase;
      this.jobAvailableStepsData = [];
      this.systemService
        .getAvailablesJobSteps(jobDatas[0])
        .toPromise()
        .then((jobData) => {
          // Another job was selected in the meantime.
          if (this.jobStepsDataBase !== loadedSteps) {
            return;
          }
          this.jobAvailableStepsData = jobData.availableBusinessSteps.sort(function (a: any, b: any) {
            return a.stepName - b.stepName;
          });

          const tmpStepsNames: any = [];
          this.jobStepsData.forEach((step: any) => {
            return tmpStepsNames.push(step.stepName);
          });

          if (this.jobAvailableStepsData.length > 0) {
            this.jobAvailableStepsData = this.jobAvailableStepsData.filter((item: any) => {
              return tmpStepsNames.indexOf(item.stepName) < 0;
            });
          }

          if (this.jobAvailableStepsData.length > 0) {
            for (let index = 0; index < this.jobAvailableStepsData.length; index++) {
              this.jobAvailableStepsData[index].stepDescription = this.translateService.instant(
                `labels.catalogs.${this.jobAvailableStepsData[index].stepDescription}`
              );
            }
            const frmFields: FormfieldBase[] = [
              new SelectBase({
                controlName: 'stepName',
                label: this.translateService.instant('labels.text.Step'),
                options: { label: 'stepDescription', value: 'stepName', data: this.jobAvailableStepsData },
                order: 1
              })
            ];
            const data = {
              title: this.translateService.instant('labels.text.Add Job Step to Workflow'),
              layout: { addButtonText: 'Add' },
              formfields: frmFields
            };
            const stepDialogRef = this.dialog.open(FormDialogComponent, { data });
            stepDialogRef.afterClosed().subscribe((response: any) => {
              if (response?.data) {
                this.jobStepsData = this.jobStepsData.concat(response.data.value);
                this.stepOrderHasChanged = true;
                this.cdr.markForCheck();
              }
            });
          }
        });
    }
  }

  saveChanges() {
    // Set the new Order
    let stepOrder = 1;
    this.jobStepsData.forEach((jobStep: JobStep) => {
      jobStep.order = stepOrder++;
    });

    const payload = {
      businessSteps: this.jobStepsData
    };

    // Cleared before the request, so a change made while it is pending still shows Apply Changes.
    this.stepOrderHasChanged = false;
    const loadedSteps = this.jobStepsDataBase;
    this.systemService.putWorkflowJobSteps(this.jobStepName, payload).subscribe({
      error: () => {
        // The failed changes are gone when another job was selected in the meantime.
        if (this.jobStepsDataBase === loadedSteps) {
          this.stepOrderHasChanged = true;
          this.cdr.markForCheck();
        }
      }
    });
  }
}
