/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, AfterViewInit, inject } from '@angular/core';
import { UntypedFormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

/** Custom Dialogs */
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';

/** Custom Services */
import { CentersService } from 'app/centers/centers.service';
import { GroupsService } from 'app/groups/groups.service';
import { MatDialog } from '@angular/material/dialog';
import { MatAutocompleteTrigger, MatAutocomplete, MatOption } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatListSubheaderCssMatStyler } from '@angular/material/list';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

@Component({
  selector: 'mifosx-manage-groups',
  templateUrl: './manage-groups.component.html',
  styleUrls: ['./manage-groups.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatAutocompleteTrigger,
    MatAutocomplete,
    MatIconButton,
    FaIconComponent,
    MatListSubheaderCssMatStyler
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageGroupsComponent implements AfterViewInit {
  private route = inject(ActivatedRoute);
  private centersService = inject(CentersService);
  private groupsService = inject(GroupsService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  dialog = inject(MatDialog);
  private pendingApproval = inject(PendingApprovalService);

  /** Center Data */
  centerData: any;
  /** Group data. */
  groupsData: any = [];
  /** Group Members. */
  groupMembers: any[] = [];
  /** GroupChoice. */
  groupChoice = new UntypedFormControl('');

  /**
   * Fetches center action data from `resolve`
   * @param {ActivatedRoute} route Activated Route
   * @param {CentersService} centersService Centers Service
   * @param {GroupsService} groupsService Groups Service
   * @param {MatDialog} dialog Mat Dialog
   */
  constructor() {
    this.route.data.subscribe((data: { centersActionData: any }) => {
      this.centerData = data.centersActionData;
      this.groupMembers = data.centersActionData.groupMembers;
    });
  }

  /**
   * Subscribes to Groups search filter:
   */
  ngAfterViewInit() {
    this.groupChoice.valueChanges.subscribe((value: string) => {
      if (value.length >= 2) {
        this.groupsService
          .getFilteredGroups('name', 'ASC', value, this.centerData.officeId, 'true')
          .subscribe((data: any) => {
            this.groupsData = data;
            // Results arrive outside any template event: notify OnPush change detection.
            this.changeDetectorRef.markForCheck();
          });
      }
      // Selecting an autocomplete option happens in the CDK overlay, which does
      // not mark this OnPush component dirty; refresh the group details panel.
      this.changeDetectorRef.markForCheck();
    });
  }

  /**
   * Add group.
   */
  addGroup() {
    if (this.groupMembers !== null && this.groupMembers !== undefined) {
      if (!this.groupMembers.includes(this.groupChoice.value)) {
        this.centersService
          .executeCenterActionCommand(this.centerData.id, 'associateGroups', {
            groupMembers: [this.groupChoice.value.id]
          })
          .subscribe((response: any) => {
            if (this.pendingApproval.handle(response)) {
              return;
            }
            this.groupMembers.push(this.groupChoice.value);
            this.changeDetectorRef.markForCheck();
          });
      }
    } else {
      this.centersService
        .executeCenterActionCommand(this.centerData.id, 'associateGroups', {
          groupMembers: [this.groupChoice.value.id]
        })
        .subscribe((response: any) => {
          if (this.pendingApproval.handle(response)) {
            return;
          }
          this.groupMembers.push(this.groupChoice.value);
          this.changeDetectorRef.markForCheck();
        });
    }
  }

  /**
   * Remove group.
   * @param index Group's array index.
   */
  removeGroup(index: number, group: any) {
    const removeMemberDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `group member: ${group.name}` }
    });
    removeMemberDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.centersService
          .executeCenterActionCommand(this.centerData.id, 'disassociateGroups', { groupMembers: [group.id] })
          .subscribe((response: any) => {
            if (this.pendingApproval.handle(response)) {
              return;
            }
            this.groupMembers.splice(index, 1);
            this.changeDetectorRef.markForCheck();
          });
      }
    });
  }

  /**
   * Displays Group name in form control input.
   * @param {any} group Group data.
   * @returns {string} Group name if valid otherwise undefined.
   */
  displayGroup(group: any): string | undefined {
    return group ? group.name : undefined;
  }
}
