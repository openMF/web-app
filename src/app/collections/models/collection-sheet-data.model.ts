/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { PaymentTypeOption } from 'app/shared/models/general.model';

export interface CollectionSheetData {
  staffId: number;
  staffName: string;
  meetingFallCenters: MeetingFallCenter[];
}

export interface MeetingFallCenter {
  id: number;
  accountNo: string;
  name: string;
  officeId: number;
  staffId: number;
  staffName: string;
  hierarchy: string;
  status: Status;
  active: boolean;
  activationDate: number[];
  collectionMeetingCalendar: CollectionMeetingCalendar;
  totalCollected: number;
  totalOverdue: number;
  totaldue: number;
  installmentDue: number;
}

export interface CollectionMeetingCalendar {
  id: number;
  calendarInstanceId: number;
  entityId: number;
  entityType: Status;
  title: string;
  startDate: number[];
  repeating: boolean;
  recurrence: string;
}

export interface Status {
  id: number;
  code: string;
  value: string;
}

export interface JLGGroupData {
  dueDate: number[];
  loanProducts: any[];
  savingsProducts: any[];
  groups: JLGGroup[];
  attendanceTypeOptions: AttendanceTypeOption[];
  paymentTypeOptions: PaymentTypeOption[];
}

/** A group of a generated center collection sheet. */
export interface JLGGroup {
  groupId: number;
  groupName: string;
  clients?: JLGClient[];
}

/** A client of a generated center collection sheet, with the accounts it owes on. */
export interface JLGClient {
  clientId: number;
  clientName: string;
  /** Only returned for clients with a loan; `id` 0 means nothing was recorded. */
  attendanceType?: AttendanceTypeOption;
  loans?: JLGLoanDue[];
  savings?: JLGSavingsDue[];
}

/** A loan due in a generated collection sheet. */
export interface JLGLoanDue {
  loanId: number;
  accountId: string;
  accountStatusId: number;
  currency?: { code: string };
  productShortName: string;
  totalDue: number;
}

/** A savings account due in a generated collection sheet. */
export interface JLGSavingsDue {
  savingsId: number;
  accountId: string;
  accountStatusId: number;
  currency?: { code: string };
  productName: string;
  dueAmount: number;
  /** `Saving Deposit`, `Recurring Deposit`, or `Current Deposit` for every other deposit type. */
  depositAccountType: string;
}

/** A meeting a center already held. */
export interface CenterMeeting {
  id: number;
  /** As Fineract returns it: an ISO date string or a `[year, month, day]` array. */
  meetingDate: string | number[];
}

/** A center meeting with the attendance recorded for its clients. */
export interface CenterMeetingDetails extends CenterMeeting {
  clientsAttendance?: { clientId: number; attendanceType?: AttendanceTypeOption }[];
}

/** Attendance of one client, as the meetings API expects it. */
export interface ClientAttendanceEntry {
  clientId: number;
  attendanceType: { id: number };
}

/** Request recording a new center meeting with its attendance. */
export interface CreateCenterMeetingRequest {
  calendarId: number;
  meetingDate: string;
  clientsAttendance: ClientAttendanceEntry[];
  dateFormat: string;
  locale: string;
}

/** Request updating the attendance of a center meeting already recorded. */
export interface UpdateCenterMeetingAttendanceRequest {
  clientsAttendance: ClientAttendanceEntry[];
  dateFormat: string;
  locale: string;
}

/** A repayment or disbursement in a collection sheet save request. */
export interface BulkLoanTransaction {
  loanId: number;
  transactionAmount: number;
}

/** A savings deposit in a collection sheet save request. */
export interface BulkSavingsTransaction {
  savingsId: number;
  transactionAmount: number;
  depositAccountType: number;
}

/**
 * Request generating the collection sheet of a center meeting with `generateCollectionSheet`.
 * Its `calendarId` is the calendar instance of the center's meeting calendar, unlike the save request's.
 */
export interface GenerateCenterCollectionSheetRequest {
  calendarId: number;
  transactionDate: string;
  locale: string;
  dateFormat: string;
}

/** Request posting the payments of a center meeting with `saveCollectionSheet`. */
export interface SaveCenterCollectionSheetRequest {
  calendarId: number;
  transactionDate: string;
  actualDisbursementDate: string;
  dateFormat: string;
  locale: string;
  bulkRepaymentTransactions: BulkLoanTransaction[];
  bulkDisbursementTransactions: BulkLoanTransaction[];
  bulkSavingsDueTransactions: BulkSavingsTransaction[];
}

/** The parts of a Fineract command response the collection sheet reads. */
export interface CommandResult {
  resourceId?: number;
  commandId?: number;
  rollbackTransaction?: boolean;
  /** For a collection sheet save, the transactions Fineract posted. */
  changes?: { loanTransactions?: unknown[]; SavingsTransactions?: unknown[] };
}

export interface AttendanceTypeOption {
  id: number;
  code: string;
  value: string;
}
