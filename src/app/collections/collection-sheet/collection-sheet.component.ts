/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { CollectionsService } from '../collections.service';
import { ActivatedRoute, Router } from '@angular/router';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatProgressBar } from '@angular/material/progress-bar';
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
  MatRow,
  MatFooterCellDef,
  MatFooterCell,
  MatFooterRowDef,
  MatFooterRow
} from '@angular/material/table';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { HttpErrorResponse } from '@angular/common/http';
import moment from 'moment';
import { MatDialog } from '@angular/material/dialog';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';

import { OrganizationService } from 'app/organization/organization.service';
import { CentersService } from 'app/centers/centers.service';
import { GroupsService } from 'app/groups/groups.service';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService, isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import {
  HasUnsavedChanges,
  confirmDiscardChanges,
  warnBeforeUnload
} from 'app/shared/unsaved-changes/unsaved-changes.guard';
import {
  AttendanceTypeOption,
  BulkSavingsTransaction,
  CenterMeeting,
  CenterMeetingDetails,
  ClientAttendanceEntry,
  CollectionSheetData,
  CommandResult,
  GenerateCenterCollectionSheetRequest,
  JLGClient,
  JLGGroup,
  JLGGroupData,
  JLGLoanDue,
  JLGSavingsDue,
  MeetingFallCenter,
  SaveCenterCollectionSheetRequest
} from '../models/collection-sheet-data.model';

/** Fineract status of an active loan or savings account, the only accounts that take payments. */
const ACTIVE_ACCOUNT_STATUS = 300;
/** Attendance recorded for a client the sheet has no attendance for yet. */
const PRESENT_ATTENDANCE = 1;
/**
 * Deposit account types a savings row of the center sheet can be paid into, keyed by the name the sheet gives them.
 * The sheet calls every other deposit type `Current Deposit`, which the save request cannot name, so those rows
 * take no amount: Fineract would drop the deposit and still answer that the sheet was saved.
 */
const DEPOSIT_ACCOUNT_TYPES: Record<string, number> = {
  'Saving Deposit': 100,
  'Recurring Deposit': 300
};

/** Outcome shown after a save. */
type SaveStatus = 'saved' | 'partial' | null;

/** A payment sent in a save, as listed when Fineract posted only part of the batch. */
export interface SubmittedPayment {
  accountType: 'Loan' | 'Savings';
  accountId: string;
  clientName: string;
  currencyCode: string;
  amount: number;
}

/** Total collected in one currency. */
export interface CurrencyTotal {
  /** Currency code, such as `USD`. */
  code: string;
  amount: number;
}

/** One loan or savings account due in the collection sheet. */
export interface CollectionSheetRow {
  clientId: number;
  clientName: string;
  accountType: 'Loan' | 'Savings';
  accountId: string;
  /** Loan ID or savings account ID, as the save request names the account. */
  resourceId: number;
  /** Whether the account takes a payment: it is active, and a savings account is one the save request can name. */
  active: boolean;
  /** Currency code of the account; totals are kept apart by currency. */
  currencyCode: string;
  /** Deposit account type of a savings row, as the save request expects it. */
  depositAccountType?: number;
  productName: string;
  totalDue: number;
  /** Amount collected on this account. Starts at the amount due; disabled for accounts that are not active. */
  amount: FormControl<number | null>;
  /** Attendance of the client, on the client's first row only. */
  attendance: FormControl<number | null> | null;
}

/** A group of the collection sheet with its accounts due. */
export interface CollectionSheetGroup {
  groupId: number;
  groupName: string;
  rows: CollectionSheetRow[];
}

@Component({
  selector: 'mifosx-collection-sheet',
  templateUrl: './collection-sheet.component.html',
  styleUrl: './collection-sheet.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatProgressBar,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatFooterCellDef,
    MatFooterCell,
    MatFooterRowDef,
    MatFooterRow,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionSheetComponent implements OnInit, HasUnsavedChanges {
  private formBuilder = inject(FormBuilder);
  private centerService = inject(CentersService);
  private collectionsService = inject(CollectionsService);
  private organizationService = inject(OrganizationService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private pendingApproval = inject(PendingApprovalService);
  private dialog = inject(MatDialog);

  /** Offices Data */
  officesData: any;
  /** Group Data */
  groupsData: any = [];
  /** Center Data */
  centersData: any = [];
  /** Loan Officer Data */
  loanOfficerData: any = [];
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  /** Collection Sheet form. */
  collectionSheetForm: FormGroup;

  officeId: number | null = null;
  meetingFallCenters: MeetingFallCenter[] | null = null;

  /** True while the collection sheet is being retrieved. */
  isLoading = false;
  /** True when no center has a meeting for the selected criteria. */
  noMeetings = false;
  /** Center whose collection sheet is shown. */
  selectedCenter: MeetingFallCenter | null = null;
  /** Groups of the collection sheet shown, with their accounts due. */
  collectionSheetGroups: CollectionSheetGroup[] | null = null;
  /** Amounts and attendance entered on the collection sheet shown. */
  entriesForm = new FormGroup<Record<string, FormControl<number | null>>>({});
  /** Attendance choices Fineract offers for the collection sheet shown. */
  attendanceTypeOptions: AttendanceTypeOption[] = [];
  /** True while the collection sheet is being saved. */
  isSaving = false;
  /** True once the collection sheet shown was saved. */
  isSaved = false;
  /** True when the sheet was saved, but Fineract posted fewer payments than were sent. */
  savedPartially = false;
  /** The payments sent in a save that Fineract only partly posted, listed so they can be checked. */
  submittedPayments: SubmittedPayment[] = [];
  /**
   * Payment batches sent for approval while this page is open, by center, meeting date and the accounts and amounts
   * they post. A batch is not sent again, even after the sheet is loaded again or other amounts were tried in
   * between: Save stays off until the entries change, and a save with the same payments records only the attendance.
   */
  private queuedBatches = new Set<string>();
  /** Outcome of the last save of the sheet shown, kept when the reload after it fails and on Refresh. */
  private lastSaveStatus: SaveStatus = null;
  /** Date format and locale the sheet shown was generated with; its date is read and saved with them. */
  private sheetDateFormat: string | null = null;
  private sheetLocale: string | null = null;
  /** Group the sheet shown was filtered to when it was generated, if any; a reload keeps it. */
  private sheetGroupId: number | null = null;
  /**
   * Meeting date of the sheet shown as a calendar date (`YYYY-MM-DD`). Meetings and pending batches are matched on
   * it, so a change of date format or language does not make the same meeting or batch look different.
   */
  private sheetDateKey: string | null = null;

  /** True when the payments entered on the sheet shown were sent for approval and are not approved yet. */
  get awaitingApproval(): boolean {
    const request = this.buildSaveRequest();
    return !!request && this.queuedBatches.has(this.batchKey(this.selectedCenter.id, request));
  }
  /**
   * True when the payment request failed without a clear answer, such as a lost connection, so the
   * payments may have been posted. The entries stay locked until the sheet is refreshed.
   */
  paymentOutcomeUnknown = false;
  /** Meeting date the sheet shown was generated for, in the user's date format. Saving uses this date. */
  sheetMeetingDate: string | null = null;
  /** True when the attendance already recorded for the meeting could not be read. */
  attendanceUnavailable = false;
  /**
   * True when the sheet was saved but the updated sheet could not be loaded. The saved entries
   * stay locked and Save stays off, so the same payments cannot be posted again.
   */
  reloadFailed = false;
  /** Fields locked while the sheet is saved and reloaded, so edits made meanwhile are not lost. */
  private lockedControls: FormControl<number | null>[] = [];
  /**
   * Whether the entries had unsaved changes when the running save started. Locking disables every field, and a
   * form with only disabled fields counts as pristine, so this keeps the unsaved-changes warning during the save.
   */
  private savingUnsavedEntries = false;
  /** Counts the loads started, so the answer to a load that was replaced by a later one is ignored. */
  private loadCount = 0;

  /** Columns of the meeting centers table. */
  centersDisplayedColumns: string[] = [
    'name',
    'totalDue',
    'totalOverdue',
    'actions'
  ];
  /** Columns of the collection sheet table. */
  sheetDisplayedColumns: string[] = [
    'clientName',
    'accountType',
    'accountId',
    'productName',
    'totalDue',
    'amount',
    'attendance'
  ];

  /**
   * Retrieves the offices data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {OrganizationService} collectionsService Organization Service.
   * @param {Route} route Route.
   * @param {Dates} dateUtils Date Utils to format date.
   * @param {Dialog} dialog Dialog component.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    warnBeforeUnload(this);
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { officesData: any }) => {
      this.officesData = data.officesData;
    });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.maxFutureDate;

    this.createCollectionSheetForm();
    this.buildDependencies();
  }

  /**
   * Creates the Individual Collection Sheet Form
   */
  createCollectionSheetForm() {
    this.collectionSheetForm = this.formBuilder.group({
      officeId: [
        '',
        Validators.required
      ],
      meetingDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      staffId: [
        '',
        Validators.required
      ],
      groupId: [''],
      centerId: ['']
    });
  }

  /**
   * Checks for the office id value change
   */
  buildDependencies() {
    this.collectionSheetForm
      .get('officeId')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((officeId: any) => {
        this.officeId = officeId;
        this.organizationService.getStaffs(officeId).subscribe((response: any) => {
          this.loanOfficerData = response;
        });
        this.organizationService.getCenters(officeId).subscribe((response: any) => {
          this.centersData = response;
        });
        this.organizationService.getGroups(officeId).subscribe((response: any) => {
          this.groupsData = response;
        });
      });
  }

  /**
   * Retrieves the centers meeting on the selected date and shows the collection sheet.
   * When a center is selected, or only one center meets, its sheet is loaded directly.
   * Asks first when the sheet shown has entries that were not saved, and does nothing while a save runs.
   */
  previewCollectionSheet() {
    this.confirmDiscardEntries(() => this.loadMeetingCenters());
  }

  /**
   * Generates and shows the collection sheet of a center.
   * Asks first when the sheet shown has entries that were not saved, and does nothing while a save runs.
   * @param {MeetingFallCenter} center Center meeting on the selected date.
   */
  viewCollectionSheet(center: MeetingFallCenter) {
    this.confirmDiscardEntries(() => this.loadCollectionSheet(center));
  }

  /** Loads the saved sheet again, after the reload that followed the save failed or the payment outcome was unclear. */
  reloadCollectionSheet() {
    if (this.selectedCenter && !this.isSaving) {
      // Keep the outcome of the save; an unclear payment outcome is never turned into a confirmed one.
      this.loadCollectionSheet(
        this.selectedCenter,
        true,
        this.paymentOutcomeUnknown ? null : this.lastSaveStatus,
        this.submittedPayments
      );
    }
  }

  /** Translation key of the message shown while the sheet after a save could not be loaded. */
  reloadFailureMessage(): string {
    if (this.paymentOutcomeUnknown) {
      return 'labels.text.Collection sheet payments may have been posted';
    }
    // "Saved" only when every payment was confirmed posted and nothing waits for a checker.
    return this.lastSaveStatus === 'saved'
      ? 'labels.text.Collection sheet saved but not reloaded'
      : 'labels.text.Collection sheet sent but not reloaded';
  }

  /** Amounts entered for a group, totalled per currency. */
  groupTotals(group: CollectionSheetGroup): CurrencyTotal[] {
    return this.totalsByCurrency(group.rows);
  }

  /** Amounts entered for the whole center, totalled per currency. */
  centerTotals(): CurrencyTotal[] {
    return this.totalsByCurrency((this.collectionSheetGroups ?? []).flatMap((group) => group.rows));
  }

  /** True when the user entered amounts or attendance that have not been saved yet. */
  hasUnsavedChanges(): boolean {
    // Also while a save runs: if it fails, the entries are needed to save again.
    const dirty = this.entriesForm.dirty || (this.isSaving && this.savingUnsavedEntries);
    return dirty && !this.reloadFailed && !this.paymentOutcomeUnknown;
  }

  /** Whether the sheet shown can be saved now. */
  canSave(): boolean {
    return (
      !!this.selectedCenter &&
      !!this.collectionSheetGroups &&
      !!this.sheetMeetingDate &&
      this.entriesForm.valid &&
      !this.isSaving &&
      !this.isLoading &&
      !this.reloadFailed &&
      !this.paymentOutcomeUnknown &&
      !(this.awaitingApproval && !this.entriesForm.dirty)
    );
  }

  /**
   * Saves the collection sheet shown: first the attendance of the meeting, then the
   * repayments and savings deposits in one request.
   *
   * Attendance goes first because saving it again only overwrites it. If the payments
   * failed after the attendance was saved, saving the sheet again does not post anything twice.
   * The sheet is saved for the meeting date it was generated for, even if the date in the form changed since.
   */
  saveCollectionSheet() {
    if (!this.canSave()) {
      return;
    }
    const center = this.selectedCenter;
    // The sheet is saved with the date, date format and locale it was generated with.
    const dateFormat = this.sheetDateFormat;
    const locale = this.sheetLocale;
    const meetingDate = this.sheetMeetingDate;
    const calendarId = center.collectionMeetingCalendar?.id;
    const rows = this.collectionSheetGroups.flatMap((group) => group.rows);
    const payments = rows.filter((row) => this.amountOf(row) > 0);
    const collectionSheet = this.buildSaveRequest();
    const batchKey = this.batchKey(center.id, collectionSheet);
    // A batch already sent for approval is not sent again; only the attendance is saved.
    const sendPayments = payments.length > 0 && !this.queuedBatches.has(batchKey);
    const submitted: SubmittedPayment[] = payments.map((row) => ({
      accountType: row.accountType,
      accountId: row.accountId,
      clientName: row.clientName,
      currencyCode: row.currencyCode,
      amount: this.amountOf(row)
    }));
    const clientsAttendance: ClientAttendanceEntry[] = rows
      .filter((row) => row.attendance?.value != null)
      .map((row) => ({ clientId: row.clientId, attendanceType: { id: row.attendance.value } }));

    let paymentsSent = false;
    this.savingUnsavedEntries = this.entriesForm.dirty;
    this.isSaving = true;
    this.lockEntries();
    this.saveAttendance(center.id, calendarId, meetingDate, this.sheetDateKey, clientsAttendance, dateFormat, locale)
      .pipe(
        // With maker-checker, each request can be queued for a checker; report each one when its answer arrives.
        tap((attendance) => this.notifyIfQueued(attendance)),
        switchMap((attendance: CommandResult | null) => {
          if (!sendPayments) {
            return of({ attendance, posted: null as CommandResult | null });
          }
          paymentsSent = true;
          return this.collectionsService.saveCenterCollectionSheet(center.id, collectionSheet).pipe(
            tap((posted) => this.notifyIfQueued(posted)),
            map((posted: CommandResult) => ({ attendance, posted }))
          );
        }),
        finalize(() => {
          this.isSaving = false;
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: ({ attendance, posted }) => {
          const paymentsWaiting = payments.length > 0 && !sendPayments;
          if ((posted == null ? isPendingApproval(attendance) : isPendingApproval(posted)) || paymentsWaiting) {
            // No payment was posted: they were queued for a checker now or before. Keep the entries, but not
            // as unsaved changes, and do not send this batch again.
            this.unlockEntries();
            this.entriesForm.markAsPristine();
            this.isSaved = false;
            this.savedPartially = false;
            if (posted != null) {
              this.queuedBatches.add(batchKey);
            }
            return;
          }
          // Something was posted: show the updated dues for the date that was saved, keeping the entries
          // locked until they arrive. Say it was saved only when everything sent was posted and nothing
          // waits for a checker.
          const status: SaveStatus = !this.allPosted(posted, collectionSheet)
            ? 'partial'
            : isPendingApproval(attendance)
              ? null
              : 'saved';
          this.loadCollectionSheet(center, true, status, status === 'partial' ? submitted : []);
        },
        error: (error: unknown) => {
          // The error interceptor reports the failure. A clear rejection posted nothing, so the entries can be
          // saved again. Without a clear answer the payments may have been posted, so they stay locked.
          const status = (error as HttpErrorResponse)?.status;
          if (paymentsSent && !(status >= 400 && status < 500)) {
            this.paymentOutcomeUnknown = true;
            return;
          }
          this.unlockEntries();
        }
      });
  }

  /**
   * Builds the payments request of the sheet shown from the amounts entered, with the date, date format
   * and locale the sheet was generated with, or `null` when no sheet is shown.
   */
  private buildSaveRequest(): SaveCenterCollectionSheetRequest | null {
    if (!this.selectedCenter || !this.collectionSheetGroups || !this.sheetMeetingDate) {
      return null;
    }
    const payments = this.collectionSheetGroups.flatMap((group) => group.rows).filter((row) => this.amountOf(row) > 0);
    return {
      calendarId: this.selectedCenter.collectionMeetingCalendar?.id,
      transactionDate: this.sheetMeetingDate,
      actualDisbursementDate: this.sheetMeetingDate,
      dateFormat: this.sheetDateFormat,
      locale: this.sheetLocale,
      bulkRepaymentTransactions: payments
        .filter((row) => row.accountType === 'Loan')
        .map((row) => ({ loanId: row.resourceId, transactionAmount: this.amountOf(row) })),
      bulkDisbursementTransactions: [],
      bulkSavingsDueTransactions: payments
        .filter((row) => row.accountType === 'Savings')
        .map((row): BulkSavingsTransaction => ({
          savingsId: row.resourceId,
          transactionAmount: this.amountOf(row),
          depositAccountType: row.depositAccountType
        }))
    };
  }

  /**
   * Identifies a payment batch by its center, meeting date and the accounts and amounts it posts. The date is the
   * calendar date, not the formatted one, so the same batch is recognised after the date format changes.
   */
  private batchKey(centerId: number, request: SaveCenterCollectionSheetRequest): string {
    return JSON.stringify([
      centerId,
      this.sheetDateKey,
      request.bulkRepaymentTransactions,
      request.bulkSavingsDueTransactions
    ]);
  }

  /** Reports a request that Fineract queued for a checker, with its request number. */
  private notifyIfQueued(response: CommandResult | null) {
    if (isPendingApproval(response)) {
      this.pendingApproval.notify(response);
    }
  }

  /**
   * Whether Fineract posted every payment that was sent. The bulk save skips a payment it cannot post and still
   * answers, listing only the transactions it posted.
   */
  private allPosted(posted: CommandResult | null, sent: SaveCenterCollectionSheetRequest): boolean {
    const changes = posted?.changes;
    if (!changes) {
      return true;
    }
    const loans = changes.loanTransactions;
    const savings = changes.SavingsTransactions;
    return (
      (!Array.isArray(loans) || loans.length >= sent.bulkRepaymentTransactions.length) &&
      (!Array.isArray(savings) || savings.length >= sent.bulkSavingsDueTransactions.length)
    );
  }

  /** Sums the amounts of rows per currency, in the order the currencies first appear. */
  private totalsByCurrency(rows: CollectionSheetRow[]): CurrencyTotal[] {
    const totals = new Map<string, number>();
    rows.forEach((row) => totals.set(row.currencyCode, (totals.get(row.currencyCode) ?? 0) + this.amountOf(row)));
    return Array.from(
      totals,
      ([
        code,
        amount
      ]) => ({ code, amount })
    );
  }

  /**
   * Runs `proceed` right away, or once the user agrees to drop the entries that were not saved.
   * Does nothing while a save runs, so the sheet being saved is not replaced.
   */
  private confirmDiscardEntries(proceed: () => void) {
    if (this.isSaving) {
      return;
    }
    if (!this.hasUnsavedChanges()) {
      proceed();
      return;
    }
    confirmDiscardChanges(this.dialog).subscribe((discard: boolean) => {
      // A save may have started while the dialog was open.
      if (discard && !this.isSaving) {
        proceed();
      }
    });
  }

  /** Retrieves the centers meeting on the selected date, and opens the sheet when only one center meets. */
  private loadMeetingCenters() {
    const dateFormat = this.settingsService.dateFormat;
    const locale = this.settingsService.language.code;
    const { staffId, centerId } = this.collectionSheetForm.value;
    const meetingDate = this.dateUtils.formatDate(this.collectionSheetForm.value.meetingDate, dateFormat);
    const load = ++this.loadCount;

    this.meetingFallCenters = null;
    this.clearSheet();
    this.noMeetings = false;
    this.isLoading = true;

    this.centerService
      .getAllMeetingFallCenters(this.officeId, staffId, meetingDate, dateFormat, locale)
      .pipe(
        finalize(() => {
          if (load === this.loadCount) {
            this.isLoading = false;
          }
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe((response: CollectionSheetData[]) => {
        if (load !== this.loadCount) {
          return;
        }
        let centers = response?.[0]?.meetingFallCenters ?? [];
        if (centerId) {
          centers = centers.filter((center: MeetingFallCenter) => center.id === centerId);
        }
        this.meetingFallCenters = centers;
        this.noMeetings = centers.length === 0;
        if (centers.length === 1) {
          this.loadCollectionSheet(centers[0]);
        }
      });
  }

  /**
   * Generates and shows the collection sheet of a center.
   * @param {MeetingFallCenter} center Center meeting on the selected date.
   * @param {boolean} afterSave Whether the sheet is reloaded after it was saved. It is then loaded for the date
   *   it was saved for, and the saved entries stay on screen, locked, until the updated sheet arrives.
   * @param {SaveStatus} status Outcome of the save to show once the sheet is reloaded.
   * @param {SubmittedPayment[]} submitted Payments of a save Fineract only partly posted, listed for checking.
   */
  private loadCollectionSheet(
    center: MeetingFallCenter,
    afterSave = false,
    status: SaveStatus = null,
    submitted: SubmittedPayment[] = []
  ) {
    // A sheet reloaded after a save keeps the date, date format, locale and group it was generated with,
    // even if the form or the settings changed since. A new sheet uses the form and the current settings.
    const reload = afterSave && !!this.sheetMeetingDate;
    const dateFormat = reload ? this.sheetDateFormat : this.settingsService.dateFormat;
    const locale = reload ? this.sheetLocale : this.settingsService.language.code;
    const meetingDate = reload
      ? this.sheetMeetingDate
      : this.dateUtils.formatDate(this.collectionSheetForm.value.meetingDate, dateFormat);
    const groupId = reload ? this.sheetGroupId : this.collectionSheetForm.value.groupId || null;
    const dateKey = reload ? this.sheetDateKey : this.toDateKey(this.collectionSheetForm.value.meetingDate);
    const payload: GenerateCenterCollectionSheetRequest = {
      calendarId: center.collectionMeetingCalendar?.calendarInstanceId,
      transactionDate: meetingDate,
      locale,
      dateFormat
    };
    const load = ++this.loadCount;

    if (afterSave) {
      // The entries shown were sent; they are not unsaved changes while the updated sheet loads.
      this.entriesForm.markAsPristine();
    } else {
      this.clearSheet();
    }
    this.selectedCenter = center;
    this.isSaved = status === 'saved';
    this.savedPartially = status === 'partial';
    this.lastSaveStatus = afterSave ? status : null;
    this.submittedPayments = status === 'partial' ? submitted : [];
    this.reloadFailed = false;
    this.isLoading = true;

    forkJoin({
      jlgGroupData: this.collectionsService.generateCollectionSheetData(center.id, payload),
      attendance: this.recordedAttendance(center.id, dateKey)
    })
      .pipe(
        finalize(() => {
          if (load === this.loadCount) {
            this.isLoading = false;
          }
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: ({ jlgGroupData, attendance }) => {
          if (load !== this.loadCount) {
            return;
          }
          const entriesForm = new FormGroup<Record<string, FormControl<number | null>>>({});
          this.attendanceTypeOptions = jlgGroupData?.attendanceTypeOptions ?? [];
          this.attendanceUnavailable = attendance === null;
          this.collectionSheetGroups = this.buildCollectionSheetGroups(jlgGroupData, attendance, groupId, entriesForm);
          this.entriesForm = entriesForm;
          this.lockedControls = [];
          this.sheetMeetingDate = meetingDate;
          this.sheetDateFormat = dateFormat;
          this.sheetLocale = locale;
          this.sheetGroupId = groupId;
          this.sheetDateKey = dateKey;
          this.paymentOutcomeUnknown = false;
        },
        error: () => {
          if (load !== this.loadCount) {
            return;
          }
          // After a save the payments may have been posted: keep the old entries locked and offer to reload,
          // so they cannot be posted a second time.
          this.reloadFailed = afterSave;
        }
      });
  }

  /** Removes the sheet shown and its entries. */
  private clearSheet() {
    this.selectedCenter = null;
    this.collectionSheetGroups = null;
    this.entriesForm = new FormGroup<Record<string, FormControl<number | null>>>({});
    this.lockedControls = [];
    this.sheetMeetingDate = null;
    this.attendanceUnavailable = false;
    this.isSaved = false;
    this.savedPartially = false;
    this.lastSaveStatus = null;
    this.submittedPayments = [];
    this.sheetDateFormat = null;
    this.sheetLocale = null;
    this.sheetGroupId = null;
    this.sheetDateKey = null;
    this.reloadFailed = false;
    this.paymentOutcomeUnknown = false;
  }

  /** Disables the fields that can be edited, so nothing is entered while the sheet is saved and reloaded. */
  private lockEntries() {
    this.lockedControls = Object.values(this.entriesForm.controls).filter((control) => control.enabled);
    this.lockedControls.forEach((control) => control.disable({ emitEvent: false }));
  }

  /** Enables again the fields `lockEntries` disabled; fields of accounts that take no payment stay disabled. */
  private unlockEntries() {
    this.lockedControls.forEach((control) => control.enable({ emitEvent: false }));
    this.lockedControls = [];
  }

  /**
   * Records the attendance of the meeting, on the meeting already held on that date when there is one.
   * Fineract does not record the attendance sent with a center collection sheet, so it is saved as a meeting.
   */
  private saveAttendance(
    centerId: number,
    calendarId: number,
    meetingDate: string,
    dateKey: string,
    clientsAttendance: ClientAttendanceEntry[],
    dateFormat: string,
    locale: string
  ): Observable<CommandResult | null> {
    if (clientsAttendance.length === 0) {
      return of(null);
    }
    return this.findMeeting(centerId, dateKey).pipe(
      switchMap((meeting) =>
        meeting
          ? this.collectionsService.updateCenterMeetingAttendance(centerId, meeting.id, {
              clientsAttendance,
              dateFormat,
              locale
            })
          : this.collectionsService.createCenterMeeting(centerId, {
              calendarId,
              meetingDate,
              clientsAttendance,
              dateFormat,
              locale
            })
      )
    );
  }

  /**
   * Finds the meeting a center already held on a date. Dates are compared as calendar dates, so the date format
   * and language in use do not matter.
   * @param {number} centerId Center ID.
   * @param {string} dateKey Date of the meeting as `YYYY-MM-DD`.
   */
  private findMeeting(centerId: number, dateKey: string): Observable<CenterMeeting | undefined> {
    return this.collectionsService
      .getCenterMeetings(centerId)
      .pipe(map((meetings) => (meetings ?? []).find((held) => this.toDateKey(held.meetingDate) === dateKey)));
  }

  /** A date as a calendar date `YYYY-MM-DD`, whatever form it comes in (date, Fineract array or ISO string). */
  private toDateKey(value: unknown): string {
    return moment(this.dateUtils.parseDate(value)).format('YYYY-MM-DD');
  }

  /**
   * Attendance already recorded for the meeting on a date, by client ID, or `null` when it could not be read.
   *
   * The generated sheet only carries the attendance of clients with a loan, so the meeting itself
   * is read. Without it, a client with only savings would show Present again after being marked
   * absent, and saving the sheet again would overwrite that.
   * @param {number} centerId Center ID.
   * @param {string} dateKey Date of the meeting as `YYYY-MM-DD`.
   */
  private recordedAttendance(centerId: number, dateKey: string): Observable<Map<number, number> | null> {
    return this.findMeeting(centerId, dateKey).pipe(
      switchMap((meeting) =>
        meeting ? this.collectionsService.getCenterMeeting(centerId, meeting.id) : of<CenterMeetingDetails>(null)
      ),
      map(
        (meeting) =>
          new Map<number, number>(
            (meeting?.clientsAttendance ?? [])
              .filter((recorded) => recorded.attendanceType?.id > 0)
              .map(
                (recorded): [
                  number,
                  number
                ] => [
                  recorded.clientId,
                  recorded.attendanceType.id
                ]
              )
          )
      ),
      // The sheet can still be filled in, but the attendance then has to be chosen for each client.
      catchError(() => of(null))
    );
  }

  /** Amount entered on a row, counting an empty field or an account that takes no payment as nothing collected. */
  private amountOf(row: CollectionSheetRow): number {
    return row.active ? Number(row.amount.value) || 0 : 0;
  }

  /**
   * Flattens the clients of each group into one row per account due,
   * keeping only the group selected in the form when there is one.
   * Each row gets a field for the amount collected, and the first row of each client
   * a field for the attendance, both registered in `entriesForm`.
   * @param {JLGGroupData} jlgGroupData Generated collection sheet.
   * @param {Map | null} recordedAttendance Attendance already recorded for the meeting, by client ID,
   *   or `null` when it could not be read. Then clients without attendance on the sheet start with none
   *   and the attendance must be chosen, so a recorded attendance is not overwritten with Present.
   * @param {number | null} groupId Group the sheet is filtered to, or `null` for all its groups.
   * @param {FormGroup} entriesForm Form that collects the fields of the sheet.
   */
  private buildCollectionSheetGroups(
    jlgGroupData: JLGGroupData,
    recordedAttendance: Map<number, number> | null,
    groupId: number | null,
    entriesForm: FormGroup<Record<string, FormControl<number | null>>>
  ): CollectionSheetGroup[] {
    return (jlgGroupData?.groups ?? [])
      .filter((group: JLGGroup) => !groupId || group.groupId === groupId)
      .map((group: JLGGroup) => ({
        groupId: group.groupId,
        groupName: group.groupName,
        rows: (group.clients ?? []).flatMap((client: JLGClient) => {
          const rows: CollectionSheetRow[] = [
            ...(client.loans ?? []).map((loan: JLGLoanDue) =>
              this.createRow(entriesForm, client, 'Loan', loan.loanId, loan.productShortName, loan.totalDue, loan)
            ),
            ...(client.savings ?? []).map((savings: JLGSavingsDue) =>
              this.createRow(
                entriesForm,
                client,
                'Savings',
                savings.savingsId,
                savings.productName,
                savings.dueAmount,
                savings
              )
            )
          ];
          if (rows.length > 0) {
            const onSheet = client.attendanceType?.id > 0 ? client.attendanceType.id : null;
            const fallback = recordedAttendance ? PRESENT_ATTENDANCE : null;
            rows[0].attendance = new FormControl<number | null>(
              recordedAttendance?.get(client.clientId) ?? onSheet ?? fallback,
              Validators.required
            );
            entriesForm.addControl(`attendance-${client.clientId}`, rows[0].attendance);
          }
          return rows;
        })
      }))
      .filter((group: CollectionSheetGroup) => group.rows.length > 0);
  }

  /** Builds one row of the sheet and registers its amount field. */
  private createRow(
    entriesForm: FormGroup<Record<string, FormControl<number | null>>>,
    client: JLGClient,
    accountType: 'Loan' | 'Savings',
    resourceId: number,
    productName: string,
    totalDue: number,
    account: JLGLoanDue | JLGSavingsDue
  ): CollectionSheetRow {
    const depositAccountType =
      'depositAccountType' in account ? DEPOSIT_ACCOUNT_TYPES[account.depositAccountType] : undefined;
    const active =
      account.accountStatusId === ACTIVE_ACCOUNT_STATUS && (accountType === 'Loan' || depositAccountType != null);
    const amount = new FormControl<number | null>({ value: active ? (totalDue ?? 0) : 0, disabled: !active }, [
      Validators.min(0)
    ]);
    entriesForm.addControl(`${accountType}-${resourceId}`, amount);
    return {
      clientId: client.clientId,
      clientName: client.clientName,
      accountType,
      accountId: account.accountId,
      resourceId,
      active,
      currencyCode: account.currency?.code ?? '',
      depositAccountType,
      productName,
      totalDue,
      amount,
      attendance: null
    };
  }
}
