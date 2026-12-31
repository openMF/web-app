/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheckCircle, faExclamationCircle, faSearch } from '@fortawesome/free-solid-svg-icons';
import { of, Subject, throwError } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { HttpErrorResponse } from '@angular/common/http';

import { CollectionSheetComponent } from './collection-sheet.component';
import { CollectionsService } from '../collections.service';
import { CentersService } from 'app/centers/centers.service';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { MeetingFallCenter } from '../models/collection-sheet-data.model';

describe('CollectionSheetComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  let component: CollectionSheetComponent;
  let fixture: ComponentFixture<CollectionSheetComponent>;
  let centersService: { getAllMeetingFallCenters: jest.Mock<any> };
  let collectionsService: {
    generateCollectionSheetData: jest.Mock<any>;
    getCenterMeetings: jest.Mock<any>;
    getCenterMeeting: jest.Mock<any>;
    createCenterMeeting: jest.Mock<any>;
    updateCenterMeetingAttendance: jest.Mock<any>;
    saveCenterCollectionSheet: jest.Mock<any>;
  };
  let pendingApproval: { notify: jest.Mock<any> };
  /** What the user answers in the unsaved-changes dialog: true to discard the entries. */
  let discardAnswer: boolean;
  let dialog: { open: jest.Mock<any> };

  /** The fields of a meeting center the page reads. */
  const center = (id: number, name: string) =>
    ({
      id,
      name,
      totaldue: 100,
      totalOverdue: 0,
      collectionMeetingCalendar: { id: id * 100, calendarInstanceId: id * 10 }
    }) as unknown as MeetingFallCenter;

  const usd = { code: 'USD' };
  const jlgGroupData = {
    attendanceTypeOptions: [
      { id: 1, code: 'attendanceType.present', value: 'Present' },
      { id: 2, code: 'attendanceType.absent', value: 'Absent' }
    ],
    groups: [
      {
        groupId: 7,
        groupName: 'Group A',
        clients: [
          {
            clientId: 11,
            clientName: 'Jane Doe',
            attendanceType: { id: 0, code: 'attendanceType.invalid', value: 'Invalid' },
            loans: [
              {
                loanId: 21,
                accountId: '000000001',
                accountStatusId: 300,
                productShortName: 'LN',
                totalDue: 50,
                currency: usd
              }
            ],
            savings: [
              {
                savingsId: 31,
                accountId: '000000002',
                accountStatusId: 300,
                productName: 'Savings Plan',
                dueAmount: 10,
                depositAccountType: 'Recurring Deposit',
                currency: usd
              }
            ]
          }
        ]
      },
      {
        groupId: 8,
        groupName: 'Group B',
        clients: [
          {
            clientId: 12,
            clientName: 'John Roe',
            attendanceType: { id: 2, code: 'attendanceType.absent', value: 'Absent' },
            loans: [
              {
                loanId: 22,
                accountId: '000000003',
                accountStatusId: 300,
                productShortName: 'LN',
                totalDue: 20,
                currency: usd
              },
              {
                loanId: 23,
                accountId: '000000004',
                accountStatusId: 200,
                productShortName: 'LN',
                totalDue: 0,
                currency: usd
              }
            ]
          }
        ]
      }
    ]
  };

  const text = () => fixture.nativeElement.textContent as string;

  beforeEach(async () => {
    centersService = { getAllMeetingFallCenters: jest.fn() };
    collectionsService = {
      generateCollectionSheetData: jest.fn(() => of(jlgGroupData)),
      getCenterMeetings: jest.fn(() => of([])),
      getCenterMeeting: jest.fn(() => of({ id: 4, clientsAttendance: [] })),
      createCenterMeeting: jest.fn(() => of({ resourceId: 1 })),
      updateCenterMeetingAttendance: jest.fn(() => of({ resourceId: 1 })),
      saveCenterCollectionSheet: jest.fn(() => of({ resourceId: 5 }))
    };
    pendingApproval = { notify: jest.fn() };
    discardAnswer = true;
    dialog = {
      open: jest.fn(() => ({
        afterClosed: () => of(discardAnswer),
        getState: () => MatDialogState.CLOSED,
        close: jest.fn()
      }))
    };

    await TestBed.configureTestingModule({
      imports: [
        CollectionSheetComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { data: of({ officesData: [{ id: 1, name: 'Head Office' }] }) } },
        { provide: CentersService, useValue: centersService },
        { provide: CollectionsService, useValue: collectionsService },
        {
          provide: OrganizationService,
          useValue: { getStaffs: () => of([]), getCenters: () => of([]), getGroups: () => of([]) }
        },
        {
          provide: SettingsService,
          useValue: {
            maxFutureDate: new Date(),
            businessDate,
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' },
            decimals: 2
          }
        },
        { provide: PendingApprovalService, useValue: pendingApproval },
        {
          provide: Dates,
          useValue: {
            // A date picked on the 25th stands for a meeting date changed after the sheet was loaded;
            // the ISO format stands for a date format changed in the settings.
            formatDate: (value: any, format: string) =>
              format === 'yyyy-MM-dd'
                ? '2026-10-15'
                : value instanceof Date && value.getDate() === 25
                  ? '25 October 2026'
                  : '11 October 2026',
            // Like the real one: Fineract's [year, month, day] arrays become dates.
            parseDate: (value: any) => (Array.isArray(value) ? new Date(value[0], value[1] - 1, value[2]) : value)
          }
        }
      ]
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faCheckCircle, faExclamationCircle, faSearch);

    fixture = TestBed.createComponent(CollectionSheetComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.collectionSheetForm.patchValue({ officeId: 1, staffId: 3 });
  });

  it('starts on the business date, so the payments are not posted on a later date', () => {
    expect(component.collectionSheetForm.value.meetingDate).toBe(businessDate);
  });

  it('shows a message when no center meets on the selected date', () => {
    centersService.getAllMeetingFallCenters.mockReturnValue(of([{ meetingFallCenters: [] }]));

    component.previewCollectionSheet();
    fixture.detectChanges();

    expect(component.noMeetings).toBe(true);
    expect(collectionsService.generateCollectionSheetData).not.toHaveBeenCalled();
    expect(text()).toContain('labels.text.No meetings for collection sheet');
  });

  it('shows the collection sheet when exactly one center meets', () => {
    centersService.getAllMeetingFallCenters.mockReturnValue(of([{ meetingFallCenters: [center(5, 'Center 5')] }]));

    component.previewCollectionSheet();
    fixture.detectChanges();

    expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ calendarId: 50, transactionDate: '11 October 2026' })
    );
    expect(component.collectionSheetGroups.map((group) => group.rows.length)).toEqual([
      2,
      2
    ]);
    expect(text()).toContain('Center 5');
    expect(text()).toContain('Group A');
    expect(text()).toContain('Jane Doe');
    expect(text()).toContain('Savings Plan');
  });

  it('lists the centers and waits for a choice when several centers meet', () => {
    centersService.getAllMeetingFallCenters.mockReturnValue(
      of([{ meetingFallCenters: [
            center(5, 'Center 5'),
            center(6, 'Center 6')
          ] }])
    );

    component.previewCollectionSheet();
    fixture.detectChanges();

    expect(collectionsService.generateCollectionSheetData).not.toHaveBeenCalled();
    expect(text()).toContain('Center 6');
  });

  it('uses the center and group selected in the form', () => {
    centersService.getAllMeetingFallCenters.mockReturnValue(
      of([{ meetingFallCenters: [
            center(5, 'Center 5'),
            center(6, 'Center 6')
          ] }])
    );
    component.collectionSheetForm.patchValue({ centerId: 6, groupId: 8 });

    component.previewCollectionSheet();

    expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledWith(6, expect.anything());
    expect(component.collectionSheetGroups.map((group) => group.groupName)).toEqual(['Group B']);
  });

  it('shows the no-meetings message when the selected center does not meet', () => {
    centersService.getAllMeetingFallCenters.mockReturnValue(of([{ meetingFallCenters: [center(5, 'Center 5')] }]));
    component.collectionSheetForm.patchValue({ centerId: 9 });

    component.previewCollectionSheet();

    expect(component.noMeetings).toBe(true);
    expect(collectionsService.generateCollectionSheetData).not.toHaveBeenCalled();
  });

  it('shows the loading state until the request completes', () => {
    const response = new Subject<any>();
    centersService.getAllMeetingFallCenters.mockReturnValue(response);

    component.previewCollectionSheet();
    fixture.detectChanges();
    expect(component.isLoading).toBe(true);
    expect(fixture.nativeElement.querySelector('mat-progress-bar')).not.toBeNull();

    response.next([{ meetingFallCenters: [] }]);
    response.complete();
    fixture.detectChanges();
    expect(component.isLoading).toBe(false);
    expect(fixture.nativeElement.querySelector('mat-progress-bar')).toBeNull();
  });

  describe('saving the sheet', () => {
    /** Opens the sheet of center 5, whose calendar is 500. */
    const openSheet = () => {
      centersService.getAllMeetingFallCenters.mockReturnValue(of([{ meetingFallCenters: [center(5, 'Center 5')] }]));
      component.previewCollectionSheet();
      fixture.detectChanges();
    };
    const rows = () => component.collectionSheetGroups.flatMap((group) => group.rows);
    const row = (accountId: string) => rows().find((candidate) => candidate.accountId === accountId);

    it('starts each amount at what is due, and attendance at what was recorded or Present', () => {
      openSheet();

      expect(rows().map((candidate) => candidate.amount.value)).toEqual([
        50,
        10,
        20,
        0
      ]);
      expect(row('000000001').attendance.value).toBe(1);
      expect(row('000000003').attendance.value).toBe(2);
      // Only the first row of a client asks for the attendance.
      expect(row('000000002').attendance).toBeNull();
      expect(row('000000004').attendance).toBeNull();
      // A loan that is not active yet takes no repayment.
      expect(row('000000004').amount.disabled).toBe(true);
      expect(fixture.nativeElement.querySelectorAll('input[type="number"]').length).toBe(4);
      expect(fixture.nativeElement.querySelectorAll('.attendance-field mat-select').length).toBe(2);
    });

    it('shows the attendance already recorded for the meeting, also for clients without a loan', () => {
      collectionsService.getCenterMeetings.mockReturnValue(of([{ id: 4, meetingDate: '2026-10-15' }]));
      collectionsService.getCenterMeeting.mockReturnValue(
        of({
          id: 4,
          clientsAttendance: [
            { clientId: 11, attendanceType: { id: 2, value: 'Absent' } },
            { clientId: 12, attendanceType: { id: 5, value: 'Late' } }
          ]
        })
      );

      openSheet();

      expect(collectionsService.getCenterMeeting).toHaveBeenCalledWith(5, 4);
      expect(row('000000001').attendance.value).toBe(2);
      expect(row('000000003').attendance.value).toBe(5);
    });

    it('asks for the attendance instead of assuming Present when the recorded attendance cannot be read', () => {
      collectionsService.getCenterMeetings.mockReturnValue(throwError(() => new Error('unavailable')));

      openSheet();
      fixture.detectChanges();

      expect(component.collectionSheetGroups.length).toBe(2);
      expect(component.attendanceUnavailable).toBe(true);
      expect(text()).toContain('labels.text.Recorded attendance unavailable');
      // Nothing is known for Jane, so her attendance has to be chosen before saving.
      expect(row('000000001').attendance.value).toBeNull();
      expect(row('000000001').attendance.hasError('required')).toBe(true);
      // John's attendance comes with the sheet, so it is kept.
      expect(row('000000003').attendance.value).toBe(2);
      expect(component.canSave()).toBe(false);

      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).not.toHaveBeenCalled();

      row('000000001').attendance.setValue(2);
      expect(component.canSave()).toBe(true);
    });

    it('adds up the amounts of each group and of the center as they change', () => {
      openSheet();
      const [
        groupA,
        groupB
      ] = component.collectionSheetGroups;

      expect(component.groupTotals(groupA)).toEqual([{ code: 'USD', amount: 60 }]);
      expect(component.groupTotals(groupB)).toEqual([{ code: 'USD', amount: 20 }]);
      expect(component.centerTotals()).toEqual([{ code: 'USD', amount: 80 }]);

      row('000000001').amount.setValue(30);
      row('000000003').amount.setValue(null);

      expect(component.groupTotals(groupA)).toEqual([{ code: 'USD', amount: 40 }]);
      expect(component.groupTotals(groupB)).toEqual([{ code: 'USD', amount: 0 }]);
      expect(component.centerTotals()).toEqual([{ code: 'USD', amount: 40 }]);
    });

    it('records the attendance as a new meeting, then posts the repayments and savings deposits', () => {
      openSheet();
      row('000000003').attendance.setValue(1);
      row('000000002').amount.setValue(15);

      component.saveCollectionSheet();

      expect(collectionsService.createCenterMeeting).toHaveBeenCalledWith(5, {
        calendarId: 500,
        meetingDate: '11 October 2026',
        clientsAttendance: [
          { clientId: 11, attendanceType: { id: 1 } },
          { clientId: 12, attendanceType: { id: 1 } }
        ],
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledWith(5, {
        calendarId: 500,
        transactionDate: '11 October 2026',
        actualDisbursementDate: '11 October 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        bulkRepaymentTransactions: [
          { loanId: 21, transactionAmount: 50 },
          { loanId: 22, transactionAmount: 20 }
        ],
        bulkDisbursementTransactions: [],
        bulkSavingsDueTransactions: [{ savingsId: 31, transactionAmount: 15, depositAccountType: 300 }]
      });
      expect(collectionsService.createCenterMeeting.mock.invocationCallOrder[0]).toBeLessThan(
        collectionsService.saveCenterCollectionSheet.mock.invocationCallOrder[0]
      );
    });

    it('updates the attendance of a meeting already recorded on that date', () => {
      collectionsService.getCenterMeetings.mockReturnValue(of([{ id: 4, meetingDate: '2026-10-15' }]));
      openSheet();

      component.saveCollectionSheet();

      expect(collectionsService.createCenterMeeting).not.toHaveBeenCalled();
      expect(collectionsService.updateCenterMeetingAttendance).toHaveBeenCalledWith(
        5,
        4,
        expect.objectContaining({ clientsAttendance: expect.any(Array) })
      );
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalled();
    });

    it('leaves out accounts with nothing collected', () => {
      openSheet();
      row('000000001').amount.setValue(0);
      row('000000002').amount.setValue(null);

      component.saveCollectionSheet();

      const payload = collectionsService.saveCenterCollectionSheet.mock.calls[0][1] as any;
      expect(payload.bulkRepaymentTransactions).toEqual([{ loanId: 22, transactionAmount: 20 }]);
      expect(payload.bulkSavingsDueTransactions).toEqual([]);
    });

    it('saves only the attendance when nothing was collected', () => {
      openSheet();
      rows().forEach((candidate) => candidate.amount.setValue(0));

      component.saveCollectionSheet();

      expect(collectionsService.createCenterMeeting).toHaveBeenCalled();
      expect(collectionsService.saveCenterCollectionSheet).not.toHaveBeenCalled();
    });

    it('reloads the sheet and says it was saved', () => {
      openSheet();
      row('000000001').amount.setValue(30);
      row('000000001').amount.markAsDirty();
      expect(component.hasUnsavedChanges()).toBe(true);

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledTimes(2);
      expect(component.isSaved).toBe(true);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(text()).toContain('labels.text.Collection sheet saved');

      // Edits made after saving are not saved yet, so the message goes away.
      row('000000001').amount.setValue(10);
      row('000000001').amount.markAsDirty();
      fixture.detectChanges();
      expect(text()).not.toContain('labels.text.Collection sheet saved');
    });

    it('keeps the saved sheet on screen until the updated one arrives', () => {
      openSheet();
      const reloaded = new Subject<any>();
      collectionsService.generateCollectionSheetData.mockReturnValue(reloaded);

      component.saveCollectionSheet();

      expect(component.collectionSheetGroups).not.toBeNull();
      expect(component.isLoading).toBe(true);

      reloaded.next(jlgGroupData);
      reloaded.complete();

      expect(component.isLoading).toBe(false);
      expect(component.collectionSheetGroups.length).toBe(2);
    });

    it('locks the entries while saving, and unlocks them when Fineract rejects the save', () => {
      const response = new Subject<any>();
      collectionsService.saveCenterCollectionSheet.mockReturnValue(response);
      openSheet();

      component.saveCollectionSheet();

      // Edits made now would not be in the request, so the fields are locked.
      expect(row('000000001').amount.disabled).toBe(true);
      expect(row('000000001').attendance.disabled).toBe(true);

      response.error(new HttpErrorResponse({ status: 400 }));

      expect(row('000000001').amount.enabled).toBe(true);
      expect(row('000000001').attendance.enabled).toBe(true);
      // A loan that is not active stays locked.
      expect(row('000000004').amount.disabled).toBe(true);
      expect(component.isSaving).toBe(false);
    });

    it('keeps the posted entries locked and offers a refresh when the sheet cannot be reloaded', () => {
      openSheet();
      row('000000001').amount.markAsDirty();
      collectionsService.generateCollectionSheetData.mockReturnValue(throwError(() => new Error('unavailable')));

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);
      expect(component.reloadFailed).toBe(true);
      expect(row('000000001').amount.disabled).toBe(true);
      expect(component.canSave()).toBe(false);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(text()).toContain('labels.text.Collection sheet saved but not reloaded');

      // Saving again cannot post the same payments twice.
      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);

      collectionsService.generateCollectionSheetData.mockReturnValue(of(jlgGroupData));
      component.reloadCollectionSheet();

      expect(component.reloadFailed).toBe(false);
      expect(row('000000001').amount.enabled).toBe(true);
      expect(component.canSave()).toBe(true);
    });

    it('saves for the meeting date the sheet was loaded for, even after the date in the form changed', () => {
      openSheet();
      component.collectionSheetForm.patchValue({ meetingDate: new Date(2026, 9, 25) });

      component.saveCollectionSheet();

      expect(collectionsService.createCenterMeeting).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ meetingDate: '11 October 2026' })
      );
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ transactionDate: '11 October 2026', actualDisbursementDate: '11 October 2026' })
      );
      // The reload after saving uses that date too.
      expect(collectionsService.generateCollectionSheetData).toHaveBeenLastCalledWith(
        5,
        expect.objectContaining({ transactionDate: '11 October 2026' })
      );
    });

    it('shows the meeting date the sheet is for', () => {
      openSheet();

      expect(text()).toContain('labels.inputs.Meeting Date: 11 October 2026');
    });

    it('asks before another sheet replaces entries that were not saved', () => {
      openSheet();
      row('000000001').amount.setValue(30);
      row('000000001').amount.markAsDirty();
      discardAnswer = false;

      component.viewCollectionSheet(center(6, 'Center 6'));
      component.previewCollectionSheet();

      expect(dialog.open).toHaveBeenCalledTimes(2);
      expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledTimes(1);
      expect(centersService.getAllMeetingFallCenters).toHaveBeenCalledTimes(1);
      expect(row('000000001').amount.value).toBe(30);

      discardAnswer = true;
      component.viewCollectionSheet(center(6, 'Center 6'));

      expect(collectionsService.generateCollectionSheetData).toHaveBeenLastCalledWith(6, expect.anything());
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('does not ask when the sheet has no unsaved entries', () => {
      openSheet();

      component.viewCollectionSheet(center(6, 'Center 6'));

      expect(dialog.open).not.toHaveBeenCalled();
      expect(collectionsService.generateCollectionSheetData).toHaveBeenLastCalledWith(6, expect.anything());
    });

    it('does not post the payments when the attendance could not be saved', () => {
      collectionsService.createCenterMeeting.mockReturnValue(throwError(() => new Error('rejected')));
      openSheet();
      row('000000001').amount.markAsDirty();

      component.saveCollectionSheet();

      expect(collectionsService.saveCenterCollectionSheet).not.toHaveBeenCalled();
      expect(component.isSaving).toBe(false);
      expect(component.isSaved).toBe(false);
      // The entries stay, so the user can save again.
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('reports a sheet queued for a checker instead of saying it was saved', () => {
      const queued = { commandId: 9, rollbackTransaction: true };
      collectionsService.saveCenterCollectionSheet.mockReturnValue(of(queued));
      openSheet();
      row('000000001').amount.markAsDirty();

      component.saveCollectionSheet();

      expect(pendingApproval.notify).toHaveBeenCalledWith(queued);
      expect(component.isSaved).toBe(false);
      expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledTimes(1);
      expect(component.hasUnsavedChanges()).toBe(false);

      // The same batch is not queued a second time.
      expect(component.awaitingApproval).toBe(true);
      expect(component.canSave()).toBe(false);
      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);

      // Once the entries change, the new amounts can be saved.
      row('000000001').amount.setValue(30);
      row('000000001').amount.markAsDirty();
      expect(component.canSave()).toBe(true);
    });

    it('reports attendance queued for a checker, and still shows the payments that were posted', () => {
      const queued = { commandId: 10, rollbackTransaction: true };
      collectionsService.createCenterMeeting.mockReturnValue(of(queued));
      openSheet();

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalled();
      expect(pendingApproval.notify).toHaveBeenCalledWith(queued);
      // The dues are reloaded, but the page does not claim everything was saved.
      expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledTimes(2);
      expect(component.isSaved).toBe(false);
      expect(text()).not.toContain('labels.text.Collection sheet saved');
    });

    it('reports attendance queued for a checker when nothing was collected', () => {
      const queued = { commandId: 11, rollbackTransaction: true };
      collectionsService.createCenterMeeting.mockReturnValue(of(queued));
      openSheet();
      rows().forEach((candidate) => candidate.amount.setValue(0));

      component.saveCollectionSheet();

      expect(collectionsService.saveCenterCollectionSheet).not.toHaveBeenCalled();
      expect(pendingApproval.notify).toHaveBeenCalledWith(queued);
      expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledTimes(1);
      expect(component.isSaved).toBe(false);
    });

    it('does not save a negative amount', () => {
      openSheet();
      row('000000001').amount.setValue(-5);
      fixture.detectChanges();

      component.saveCollectionSheet();

      expect(component.entriesForm.invalid).toBe(true);
      expect(collectionsService.createCenterMeeting).not.toHaveBeenCalled();
      expect(collectionsService.saveCenterCollectionSheet).not.toHaveBeenCalled();
      const save = Array.from(fixture.nativeElement.querySelectorAll('button')).find((button: HTMLButtonElement) =>
        button.textContent.includes('labels.buttons.Save')
      ) as HTMLButtonElement;
      expect(save.disabled).toBe(true);
    });

    it('ignores a second click while the sheet is being saved', () => {
      const response = new Subject<any>();
      collectionsService.saveCenterCollectionSheet.mockReturnValue(response);
      openSheet();

      component.saveCollectionSheet();
      component.saveCollectionSheet();

      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('takes no amount on a Current Deposit row, which the save request cannot name', () => {
      collectionsService.generateCollectionSheetData.mockReturnValue(
        of({
          ...jlgGroupData,
          groups: [
            {
              groupId: 9,
              groupName: 'Group C',
              clients: [
                {
                  clientId: 14,
                  clientName: 'Ann Lee',
                  savings: [
                    {
                      savingsId: 41,
                      accountId: '000000009',
                      accountStatusId: 300,
                      productName: 'Current',
                      dueAmount: 15,
                      depositAccountType: 'Current Deposit',
                      currency: usd
                    }
                  ]
                }
              ]
            }
          ]
        })
      );
      openSheet();

      expect(row('000000009').amount.disabled).toBe(true);
      expect(row('000000009').amount.value).toBe(0);

      component.saveCollectionSheet();

      expect(collectionsService.saveCenterCollectionSheet).not.toHaveBeenCalled();
    });

    it('applies the recorded attendance to a client with only savings', () => {
      collectionsService.generateCollectionSheetData.mockReturnValue(
        of({
          ...jlgGroupData,
          attendanceTypeOptions: [
            ...jlgGroupData.attendanceTypeOptions,
            { id: 5, code: 'attendanceType.late', value: 'Late' }
          ],
          groups: [
            {
              groupId: 9,
              groupName: 'Group C',
              // A client without a loan comes without attendance on the generated sheet.
              clients: [
                {
                  clientId: 15,
                  clientName: 'Mary Poe',
                  savings: [
                    {
                      savingsId: 42,
                      accountId: '000000010',
                      accountStatusId: 300,
                      productName: 'Savings Plan',
                      dueAmount: 0,
                      depositAccountType: 'Saving Deposit',
                      currency: usd
                    }
                  ]
                }
              ]
            }
          ]
        })
      );
      collectionsService.getCenterMeetings.mockReturnValue(of([{ id: 4, meetingDate: '2026-10-15' }]));
      collectionsService.getCenterMeeting.mockReturnValue(
        of({ id: 4, clientsAttendance: [{ clientId: 15, attendanceType: { id: 5, value: 'Late' } }] })
      );

      openSheet();
      fixture.detectChanges();

      expect(row('000000010').attendance.value).toBe(5);
      // The select shown for her holds Late.
      const select = fixture.debugElement.query(By.css('.attendance-field')).query(By.directive(MatSelect))
        .componentInstance as MatSelect;
      expect(select.value).toBe(5);
    });

    it('totals the amounts per currency', () => {
      collectionsService.generateCollectionSheetData.mockReturnValue(
        of({
          ...jlgGroupData,
          groups: [
            {
              groupId: 7,
              groupName: 'Group A',
              clients: [
                {
                  clientId: 11,
                  clientName: 'Jane Doe',
                  loans: [
                    {
                      loanId: 21,
                      accountId: '000000001',
                      accountStatusId: 300,
                      productShortName: 'LN',
                      totalDue: 50,
                      currency: usd
                    }
                  ],
                  savings: [
                    {
                      savingsId: 31,
                      accountId: '000000002',
                      accountStatusId: 300,
                      productName: 'Savings Plan',
                      dueAmount: 10,
                      depositAccountType: 'Saving Deposit',
                      currency: { code: 'EUR' }
                    }
                  ]
                }
              ]
            }
          ]
        })
      );
      openSheet();
      fixture.detectChanges();

      expect(component.groupTotals(component.collectionSheetGroups[0])).toEqual([
        { code: 'USD', amount: 50 },
        { code: 'EUR', amount: 10 }
      ]);
      expect(component.centerTotals()).toEqual([
        { code: 'USD', amount: 50 },
        { code: 'EUR', amount: 10 }
      ]);
      expect(text()).toContain('USD 50.00');
      expect(text()).toContain('EUR 10.00');
    });

    it('says so when Fineract posted fewer payments than were sent', () => {
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        of({ resourceId: 5, changes: { loanTransactions: [
              101,
              102
            ], SavingsTransactions: [] } })
      );
      openSheet();

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(component.savedPartially).toBe(true);
      expect(component.isSaved).toBe(false);
      expect(text()).toContain('labels.text.Collection sheet partially saved');
      expect(text()).not.toContain('labels.text.Collection sheet saved.');
    });

    it('says it was saved when Fineract posted every payment', () => {
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        of({ resourceId: 5, changes: { loanTransactions: [
              101,
              102
            ], SavingsTransactions: [201] } })
      );
      openSheet();

      component.saveCollectionSheet();

      expect(component.isSaved).toBe(true);
      expect(component.savedPartially).toBe(false);
    });

    it('keeps the entries locked when the payment request fails without a clear answer', () => {
      openSheet();
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 0 }))
      );

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(component.paymentOutcomeUnknown).toBe(true);
      expect(row('000000001').amount.disabled).toBe(true);
      expect(component.canSave()).toBe(false);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(text()).toContain('labels.text.Collection sheet payments may have been posted');

      component.reloadCollectionSheet();

      expect(component.paymentOutcomeUnknown).toBe(false);
      expect(row('000000001').amount.enabled).toBe(true);
    });

    it('keeps the posted sheet and its date when only the attendance waits for a checker', () => {
      collectionsService.createCenterMeeting.mockReturnValue(of({ commandId: 12, rollbackTransaction: true }));
      const reloaded = new Subject<any>();
      openSheet();
      collectionsService.generateCollectionSheetData.mockReturnValue(reloaded);
      component.collectionSheetForm.patchValue({ meetingDate: new Date(2026, 9, 25) });

      component.saveCollectionSheet();

      // The saved entries stay on screen, locked, and the sheet is reloaded for the date that was saved.
      expect(component.collectionSheetGroups).not.toBeNull();
      expect(row('000000001').amount.disabled).toBe(true);
      expect(collectionsService.generateCollectionSheetData).toHaveBeenLastCalledWith(
        5,
        expect.objectContaining({ transactionDate: '11 October 2026' })
      );

      reloaded.error(new Error('unavailable'));

      expect(component.reloadFailed).toBe(true);
      expect(component.isSaved).toBe(false);
    });

    it('reports each request queued for a checker when its answer arrives', () => {
      const attendanceQueued = { commandId: 13, rollbackTransaction: true };
      collectionsService.createCenterMeeting.mockReturnValue(of(attendanceQueued));
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 400 }))
      );
      openSheet();

      component.saveCollectionSheet();

      expect(pendingApproval.notify).toHaveBeenCalledWith(attendanceQueued);
    });

    it('does not open another sheet while a save runs', () => {
      const response = new Subject<any>();
      collectionsService.saveCenterCollectionSheet.mockReturnValue(response);
      openSheet();
      row('000000001').amount.markAsDirty();

      component.saveCollectionSheet();
      component.viewCollectionSheet(center(6, 'Center 6'));
      component.previewCollectionSheet();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(collectionsService.generateCollectionSheetData).toHaveBeenCalledTimes(1);
      expect(centersService.getAllMeetingFallCenters).toHaveBeenCalledTimes(1);
      fixture.detectChanges();
      const viewButtons = Array.from(fixture.nativeElement.querySelectorAll('button')).filter(
        (button: HTMLButtonElement) =>
          button.textContent.includes('labels.buttons.View') ||
          button.textContent.includes('labels.buttons.Productive Collection Sheet')
      ) as HTMLButtonElement[];
      expect(viewButtons.every((button) => button.disabled)).toBe(true);
    });

    it('ignores the answer of a load that a later load replaced', () => {
      const first = new Subject<any>();
      collectionsService.generateCollectionSheetData.mockReturnValueOnce(first);
      component.viewCollectionSheet(center(5, 'Center 5'));
      component.viewCollectionSheet(center(6, 'Center 6'));

      first.next({ ...jlgGroupData, groups: [jlgGroupData.groups[1]] });
      first.complete();

      expect(component.selectedCenter.id).toBe(6);
      expect(component.collectionSheetGroups.length).toBe(2);
    });

    it('keeps the partial-save outcome when the reload after the save fails, and on Refresh', () => {
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        of({ resourceId: 5, changes: { loanTransactions: [101], SavingsTransactions: [] } })
      );
      openSheet();
      collectionsService.generateCollectionSheetData.mockReturnValue(throwError(() => new Error('unavailable')));

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(component.reloadFailed).toBe(true);
      // Not everything was posted, so the page does not call it saved.
      expect(component.reloadFailureMessage()).toBe('labels.text.Collection sheet sent but not reloaded');
      expect(text()).toContain('labels.text.Collection sheet sent but not reloaded');
      expect(text()).not.toContain('labels.text.Collection sheet saved but not reloaded');

      collectionsService.generateCollectionSheetData.mockReturnValue(of(jlgGroupData));
      component.reloadCollectionSheet();
      fixture.detectChanges();

      expect(component.savedPartially).toBe(true);
      expect(text()).toContain('labels.text.Collection sheet partially saved');
    });

    it('calls it saved when the reload fails only after a confirmed full save', () => {
      openSheet();
      collectionsService.generateCollectionSheetData.mockReturnValue(throwError(() => new Error('unavailable')));

      component.saveCollectionSheet();

      expect(component.reloadFailureMessage()).toBe('labels.text.Collection sheet saved but not reloaded');
    });

    it('does not call it saved when the attendance waits for a checker and the reload fails', () => {
      collectionsService.createCenterMeeting.mockReturnValue(of({ commandId: 14, rollbackTransaction: true }));
      openSheet();
      collectionsService.generateCollectionSheetData.mockReturnValue(throwError(() => new Error('unavailable')));

      component.saveCollectionSheet();

      expect(component.reloadFailureMessage()).toBe('labels.text.Collection sheet sent but not reloaded');
    });

    it('does not turn an unclear payment outcome into a confirmed save on Refresh', () => {
      openSheet();
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 0 }))
      );

      component.saveCollectionSheet();
      expect(component.reloadFailureMessage()).toBe('labels.text.Collection sheet payments may have been posted');

      component.reloadCollectionSheet();

      expect(component.isSaved).toBe(false);
      expect(component.savedPartially).toBe(false);
    });

    it('saves only the attendance when the payments are the batch waiting for approval', () => {
      const queued = { commandId: 15, rollbackTransaction: true };
      collectionsService.saveCenterCollectionSheet.mockReturnValue(of(queued));
      openSheet();

      component.saveCollectionSheet();
      fixture.detectChanges();
      expect(component.awaitingApproval).toBe(true);
      expect(text()).toContain('labels.text.Sent for approval');

      // Only the attendance changes: it is saved, but the queued payments are not sent again.
      row('000000001').attendance.setValue(2);
      row('000000001').attendance.markAsDirty();
      expect(component.canSave()).toBe(true);
      component.saveCollectionSheet();

      expect(collectionsService.createCenterMeeting).toHaveBeenCalledTimes(2);
      expect(collectionsService.createCenterMeeting).toHaveBeenLastCalledWith(
        5,
        expect.objectContaining({
          clientsAttendance: expect.arrayContaining([{ clientId: 11, attendanceType: { id: 2 } }])
        })
      );
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);
      expect(component.awaitingApproval).toBe(true);
      expect(component.canSave()).toBe(false);

      // A changed amount is a different batch, so it is sent.
      row('000000001').amount.setValue(30);
      row('000000001').amount.markAsDirty();
      component.saveCollectionSheet();

      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(2);
    });

    it('shows the save result only once the reloaded sheet has arrived', () => {
      openSheet();
      const reloaded = new Subject<any>();
      collectionsService.generateCollectionSheetData.mockReturnValue(reloaded);

      component.saveCollectionSheet();
      fixture.detectChanges();

      // The rows on screen are still the old dues, so the result is not shown next to them.
      expect(text()).not.toContain('labels.text.Collection sheet saved');

      reloaded.next(jlgGroupData);
      reloaded.complete();
      fixture.detectChanges();

      expect(text()).toContain('labels.text.Collection sheet saved');
    });

    it('saves and reloads with the date format and locale the sheet was loaded with', () => {
      openSheet();
      const settings = TestBed.inject(SettingsService) as unknown as { dateFormat: string; language: { code: string } };
      settings.dateFormat = 'yyyy-MM-dd';
      settings.language = { code: 'fr' };

      component.saveCollectionSheet();

      const sheetContext = { dateFormat: 'dd MMMM yyyy', locale: 'en' };
      expect(collectionsService.createCenterMeeting).toHaveBeenCalledWith(5, expect.objectContaining(sheetContext));
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledWith(
        5,
        expect.objectContaining(sheetContext)
      );
      expect(collectionsService.generateCollectionSheetData).toHaveBeenLastCalledWith(
        5,
        expect.objectContaining(sheetContext)
      );
    });

    it('keeps a batch sent for approval blocked after the sheet is loaded again and after other amounts', () => {
      collectionsService.saveCenterCollectionSheet.mockReturnValue(of({ commandId: 16, rollbackTransaction: true }));
      openSheet();

      // Batch A is sent for approval.
      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);

      // The same sheet is opened again with the same dues: batch A is still waiting.
      component.viewCollectionSheet(center(5, 'Center 5'));
      expect(component.awaitingApproval).toBe(true);
      expect(component.canSave()).toBe(false);

      // Batch B, with another amount, is sent for approval too.
      row('000000001').amount.setValue(30);
      row('000000001').amount.markAsDirty();
      expect(component.awaitingApproval).toBe(false);
      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(2);

      // Back to batch A: only the attendance is saved.
      row('000000001').amount.setValue(50);
      row('000000001').amount.markAsDirty();
      expect(component.awaitingApproval).toBe(true);
      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(2);
    });

    it('reloads the group that was saved, even after another group is picked in the form', () => {
      centersService.getAllMeetingFallCenters.mockReturnValue(of([{ meetingFallCenters: [center(5, 'Center 5')] }]));
      component.collectionSheetForm.patchValue({ groupId: 8 });
      component.previewCollectionSheet();
      expect(component.collectionSheetGroups.map((group) => group.groupName)).toEqual(['Group B']);

      component.collectionSheetForm.patchValue({ groupId: 7 });
      component.saveCollectionSheet();

      expect(component.collectionSheetGroups.map((group) => group.groupName)).toEqual(['Group B']);
    });

    it('lists the payments that were sent when Fineract posted only part of them', () => {
      collectionsService.saveCenterCollectionSheet.mockReturnValue(
        of({ resourceId: 5, changes: { loanTransactions: [
              101,
              102
            ], SavingsTransactions: [] } })
      );
      openSheet();
      row('000000002').amount.setValue(25);

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(component.submittedPayments).toEqual([
        { accountType: 'Loan', accountId: '000000001', clientName: 'Jane Doe', currencyCode: 'USD', amount: 50 },
        { accountType: 'Savings', accountId: '000000002', clientName: 'Jane Doe', currencyCode: 'USD', amount: 25 },
        { accountType: 'Loan', accountId: '000000003', clientName: 'John Roe', currencyCode: 'USD', amount: 20 }
      ]);
      expect(text()).toContain('labels.text.Payments sent');
      expect(text()).toContain('000000002: USD 25.00');

      // Refresh keeps the list.
      component.reloadCollectionSheet();
      expect(component.submittedPayments.length).toBe(3);
    });

    it('keeps warning about unsaved entries while a save runs, and keeps them when it fails', () => {
      const response = new Subject<any>();
      collectionsService.saveCenterCollectionSheet.mockReturnValue(response);
      openSheet();
      row('000000001').amount.setValue(30);
      row('000000001').amount.markAsDirty();

      component.saveCollectionSheet();

      // Leaving now could lose the entries if the save fails.
      expect(component.hasUnsavedChanges()).toBe(true);

      response.error(new HttpErrorResponse({ status: 400 }));

      expect(component.hasUnsavedChanges()).toBe(true);
      expect(row('000000001').amount.value).toBe(30);
      expect(row('000000001').amount.enabled).toBe(true);
    });

    it('recognises a batch sent for approval after the date format changes', () => {
      collectionsService.saveCenterCollectionSheet.mockReturnValue(of({ commandId: 17, rollbackTransaction: true }));
      openSheet();
      component.saveCollectionSheet();
      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);

      const settings = TestBed.inject(SettingsService) as unknown as { dateFormat: string };
      settings.dateFormat = 'yyyy-MM-dd';
      component.viewCollectionSheet(center(5, 'Center 5'));

      // The sheet now shows the date in the new format, but it is the same meeting and the same batch.
      expect(component.sheetMeetingDate).toBe('2026-10-15');
      expect(component.awaitingApproval).toBe(true);
      row('000000001').attendance.setValue(2);
      row('000000001').attendance.markAsDirty();
      component.saveCollectionSheet();

      expect(collectionsService.saveCenterCollectionSheet).toHaveBeenCalledTimes(1);
    });

    it('finds the meeting already held on the date whatever the date format and language', () => {
      collectionsService.getCenterMeetings.mockReturnValue(
        of([{ id: 4, meetingDate: [
              2026,
              10,
              15
            ] }])
      );
      const settings = TestBed.inject(SettingsService) as unknown as { dateFormat: string; language: { code: string } };
      settings.dateFormat = 'yyyy-MM-dd';
      settings.language = { code: 'fr' };
      openSheet();

      expect(collectionsService.getCenterMeeting).toHaveBeenCalledWith(5, 4);

      component.saveCollectionSheet();

      expect(collectionsService.updateCenterMeetingAttendance).toHaveBeenCalledWith(5, 4, expect.anything());
      expect(collectionsService.createCenterMeeting).not.toHaveBeenCalled();
    });

    it('shows the save confirmation when nothing is due after saving', () => {
      openSheet();
      collectionsService.generateCollectionSheetData.mockReturnValue(of({ ...jlgGroupData, groups: [] }));

      component.saveCollectionSheet();
      fixture.detectChanges();

      expect(text()).toContain('labels.text.No dues for collection sheet');
      expect(text()).toContain('labels.text.Collection sheet saved');
    });
  });
});
