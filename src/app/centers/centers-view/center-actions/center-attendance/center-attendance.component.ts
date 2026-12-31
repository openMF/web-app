/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { UntypedFormControl, ReactiveFormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** rxjs Imports */
import { EMPTY, Observable, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

/** Custom Services */
import { CentersService } from 'app/centers/centers.service';
import { GroupsService, MAX_MEETINGS } from 'app/groups/groups.service';
import { SettingsService } from 'app/settings/settings.service';

/** Custom Dialogs */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

/** Custom Models */
import { TranslateService } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import { MatFormField, MatLabel, MatHint } from '@angular/material/form-field';
import { NgFor, NgSwitch, NgSwitchCase } from '@angular/common';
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
import { MatIconButton, MatButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { FindPipe } from '../../../../pipes/find.pipe';
import { DateFormatPipe } from '../../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Center Attendance component.
 */
@Component({
  selector: 'mifosx-center-attendance',
  templateUrl: './center-attendance.component.html',
  styleUrls: ['./center-attendance.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatHint,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    NgSwitch,
    NgSwitchCase,
    MatIconButton,
    FaIconComponent,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    FindPipe,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CenterAttendanceComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private router = inject(Router);
  private centersService = inject(CentersService);
  private groupsService = inject(GroupsService);
  private settingsService = inject(SettingsService);
  dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private pendingApproval = inject(PendingApprovalService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Members data. */
  membersData: any;
  /** Center Data */
  centerData: any;
  /** Attendance Type Options */
  attendanceTypeOptions: any;
  /** Columns to be displayed in member's attendance table. */
  displayedColumns: string[] = [
    'name',
    'attendance'
  ];
  /** Start Date Form Control */
  meetingDate = new UntypedFormControl();
  /** Meeting Dates Data */
  meetingDates: any[];
  /** Data source for client members table. */
  dataSource: {}[] = [];
  /** Id of the saved meeting on the selected date, if there is one */
  meetingId: number | null = null;
  /** True once the attendance of the selected date is loaded */
  attendanceLoaded = false;
  /** True when the selected date is older than the meetings that Fineract sends */
  tooOldToCheck = false;
  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();

  /**
   * Retrieves the center members data from `resolve`.
   * @param {ActivatedRoute} route Route
   * @param {Dates} dateUtils Date Utils
   * @param {Router} router Router
   * @param {CentersService} centersService Centers Service
   * @param {SettingsService} settingsService Settings Service.
   * @param {MatDialog} dialog Mat Dialog
   */
  constructor() {
    this.route.data.subscribe((data: { centersActionData: any }) => {
      this.centerData = data.centersActionData;
      this.membersData = data.centersActionData.clients;
    });
  }

  /**
   * Sets the members table.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.setAttendance(null);
    this.meetingDates = this.centerData.collectionMeetingCalendar.recurringDates.filter(
      (date: any) => !this.dateUtils.isAfter(this.dateUtils.parseDate(date), this.settingsService.businessDate)
    );
    this.getAttendanceOptions();
    this.loadAttendanceOnDateChange();
  }

  /**
   * Loads the saved attendance when a meeting date is selected.
   */
  loadAttendanceOnDateChange() {
    this.meetingDate.valueChanges
      .pipe(
        switchMap((date: any) => {
          this.attendanceLoaded = false;
          this.tooOldToCheck = false;
          this.setAttendance(null);
          return this.getSavedMeeting(date).pipe(
            catchError(() => {
              // Clear the date, so the same date can be selected again
              this.meetingDate.reset(null, { emitEvent: false });
              return EMPTY;
            })
          );
        })
      )
      .subscribe((meeting: any) => {
        this.setAttendance(meeting);
        this.attendanceLoaded = true;
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Gets the saved meeting of a date, or null if there is none. Emits nothing when the date is too old to check.
   * @param {any} date Meeting Date
   */
  getSavedMeeting(date: any): Observable<any> {
    return this.groupsService.getMeetings('centers', this.centerData.id).pipe(
      switchMap((meetings: any[]) => {
        const savedMeeting = meetings.find((meeting: any) => this.toDay(meeting.meetingDate) === this.toDay(date));
        if (savedMeeting) {
          return this.groupsService.getMeeting('centers', this.centerData.id, savedMeeting.id);
        }
        if (this.isOlderThanAll(date, meetings)) {
          // The date can have a saved meeting that is not in the list, so do not show new attendance
          this.tooOldToCheck = true;
          this.dataSource = [];
          this.changeDetectorRef.markForCheck();
          return EMPTY;
        }
        return of(null);
      })
    );
  }

  /**
   * Fills the table from the saved meeting. A member without saved attendance is Present.
   * @param {any} meeting Saved meeting or null
   */
  setAttendance(meeting: any) {
    this.meetingId = meeting?.id ?? null;
    this.dataSource = (this.membersData ?? []).map((member: any) => {
      const saved = meeting?.clientsAttendance?.find((attendance: any) => attendance.clientId === member.id);
      const savedType = saved?.attendanceType?.id;
      return { clientId: member.id, attendanceType: savedType ?? 1, savedType };
    });
  }

  /** True when the list of meetings is full and all of them are after the date */
  private isOlderThanAll(date: any, meetings: any[]): boolean {
    const day = this.dateUtils.parseDate(date);
    return (
      meetings.length >= MAX_MEETINGS &&
      meetings.every((meeting: any) => this.dateUtils.isAfter(this.dateUtils.parseDate(meeting.meetingDate), day))
    );
  }

  /** Same text for a date that comes as an array or as a string */
  private toDay(date: any): string {
    return this.dateUtils.getDate(this.dateUtils.parseDate(date));
  }

  /**
   * Gets the attendance type options. They are the same for every meeting, and the template of a group
   * also works where the template of a center fails (Fineract on PostgreSQL).
   */
  getAttendanceOptions() {
    const group = this.centerData.groupMembers?.[0];
    if (!group) {
      return;
    }
    this.groupsService
      .getMeetingsTemplate(group.id, this.centerData.collectionMeetingCalendar.id)
      .subscribe((response: any) => {
        this.attendanceTypeOptions = response.attendanceTypeOptions;
      });
  }

  /**
   * Edits a member's attendance
   * @param {any} member Client Member
   */
  editAttendance(member: any) {
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'attendanceType',
        label: this.translateService.instant('labels.buttons.Attendance'),
        value: member.attendanceType,
        options: { label: 'value', value: 'id', data: this.attendanceTypeOptions },
        required: false
      })
    ];
    const data = {
      title:
        this.translateService.instant('labels.buttons.Assign Member') +
        ' ' +
        this.translateService.instant('labels.buttons.Attendance'),
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const memberAttendanceDialogRef = this.dialog.open(FormDialogComponent, { data });
    memberAttendanceDialogRef.afterClosed().subscribe((response?: { data?: { value: { attendanceType: number } } }) => {
      if (response?.data) {
        const updatedMemeber = { ...member, ...response.data.value };
        this.dataSource.splice(this.dataSource.indexOf(member), 1, updatedMemeber);
        this.dataSource = this.dataSource.concat([]);
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * Assigns Client Members Attendance
   */
  submit() {
    // TODO: Update once language and date settings are setup
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevMeetingDate: Date = this.dateUtils.parseDate(this.meetingDate.value);
    // For a saved meeting send only the changes, so that a change by another user is kept
    const attendance = this.meetingId
      ? this.dataSource.filter((member: any) => member.attendanceType !== member.savedType)
      : this.dataSource;
    const data = {
      meetingDate: this.dateUtils.formatDate(prevMeetingDate, dateFormat),
      calendarId: this.centerData.collectionMeetingCalendar.id,
      clientsAttendance: attendance.map((member: any) => ({
        clientId: member.clientId,
        attendanceType: { id: member.attendanceType }
      })),
      dateFormat,
      locale
    };
    // Fineract allows only one meeting for a date, so update it if it is already saved
    const request = this.meetingId
      ? this.centersService.updateCenterAttendance(this.centerData.id, this.meetingId, data)
      : this.centersService.assignCenterAttendance(
          this.centerData.id,
          this.centerData.collectionMeetingCalendar.id,
          data
        );
    request.subscribe((response: any) => {
      this.pendingApproval.handle(response);
      this.router.navigate(['../../'], { relativeTo: this.route });
    });
  }
}
