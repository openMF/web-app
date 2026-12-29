/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

/** Custom Components */
import { TranslateService } from '@ngx-translate/core';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { ClientFamilyMemberDialogComponent } from './client-family-member-dialog/client-family-member-dialog.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle,
  MatExpansionPanelDescription
} from '@angular/material/expansion';
import { MatDivider } from '@angular/material/divider';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FindPipe } from '../../../pipes/find.pipe';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Dates } from 'app/core/utils/dates';

/**
 * Client Family Members Step
 */
@Component({
  selector: 'mifosx-client-family-members-step',
  templateUrl: './client-family-members-step.component.html',
  styleUrls: ['./client-family-members-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatAccordion,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatExpansionPanelDescription,
    MatDivider,
    MatStepperPrevious,
    MatStepperNext,
    FindPipe,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientFamilyMembersStepComponent {
  dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private dateUtils = inject(Dates);

  /** Cient Template */
  @Input() clientTemplate: any;
  /** Client Family Members */
  clientFamilyMembers: any[] = [];
  /** The add or edit family member dialog while it is open. */
  private memberDialogRef?: MatDialogRef<ClientFamilyMemberDialogComponent>;

  constructor() {
    // The dialog stays open on browser Back until the unsaved-changes guard decides; close it once the page is left.
    inject(DestroyRef).onDestroy(() => this.memberDialogRef?.close());
  }

  /**
   * Adds a family member.
   */
  addFamilyMember() {
    const addFamilyMemberDialogRef = this.dialog.open(ClientFamilyMemberDialogComponent, {
      data: {
        context: this.translateService.instant('labels.buttons.Add'),
        options: this.clientTemplate.familyMemberOptions
      },
      width: '50rem',
      closeOnNavigation: false
    });
    this.memberDialogRef = addFamilyMemberDialogRef;
    addFamilyMemberDialogRef.afterClosed().subscribe((response: any) => {
      this.memberDialogRef = undefined;
      if (response?.member) {
        this.clientFamilyMembers.push(response.member);
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * Edits the family member.
   * @param {any} member Family Member
   * @param {any} index Tree Index
   */
  editFamilyMember(member: any, index: any) {
    const addFamilyMemberDialogRef = this.dialog.open(ClientFamilyMemberDialogComponent, {
      data: {
        context: 'Edit',
        member: member,
        options: this.clientTemplate.familyMemberOptions
      },
      width: '50rem',
      closeOnNavigation: false
    });
    this.memberDialogRef = addFamilyMemberDialogRef;
    addFamilyMemberDialogRef.afterClosed().subscribe((response: any) => {
      this.memberDialogRef = undefined;
      if (response?.member) {
        this.clientFamilyMembers.splice(index, 1, response.member);
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * Deletes the family member
   */
  deleteFamilyMember(name: string, index: number) {
    const deleteFamilyMemberDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `Family member name : ${name} ${index}` }
    });
    deleteFamilyMemberDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.clientFamilyMembers.splice(index, 1);
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * True while the add or edit family member dialog is open with entered details.
   */
  hasMemberDraft(): boolean {
    return !!this.memberDialogRef?.componentInstance?.familyMemberForm?.dirty;
  }

  /**
   * Returns the array of client family members.
   */
  get familyMembers() {
    return { familyMembers: this.clientFamilyMembers };
  }

  /**
   * Date of birth of a family member, read with the format and language the dialog wrote it in.
   * @param {any} member Family member.
   * @returns {Date | null} Date of birth.
   */
  memberDateOfBirth(member: any): Date | null {
    return this.dateUtils.parseFormattedDate(member.dateOfBirth, member.dateFormat, member.locale);
  }
}
