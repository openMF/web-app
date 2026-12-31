/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';

/** Custom Imports */
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';

/** Custom Models */
import {
  CenterMeeting,
  CenterMeetingDetails,
  CommandResult,
  CreateCenterMeetingRequest,
  GenerateCenterCollectionSheetRequest,
  JLGGroupData,
  SaveCenterCollectionSheetRequest,
  UpdateCenterMeetingAttendanceRequest
} from './models/collection-sheet-data.model';

/**
 * Collections Service
 */
@Injectable({
  providedIn: 'root'
})
export class CollectionsService {
  private http = inject(HttpClient);

  /**
   * Retrieves the Collection Sheet Data
   * @param {data} data any
   */
  retrieveCollectionSheetData(data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', 'generateCollectionSheet');
    return this.http.post(`/collectionsheet`, data, { params: httpParams });
  }

  generateCollectionSheetData(centerId: number, data: GenerateCenterCollectionSheetRequest): Observable<JLGGroupData> {
    const httpParams = new HttpParams().set('command', 'generateCollectionSheet');
    return this.http.post<JLGGroupData>(`/centers/${centerId}`, data, { params: httpParams });
  }

  /**
   * Executes the Save Collection Sheet Data
   * @param {data} data any
   */
  executeSaveCollectionSheet(data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', 'saveCollectionSheet');
    return this.http.post(`/collectionsheet`, data, { params: httpParams });
  }

  /**
   * Posts the repayments, disbursements and savings deposits of a center meeting.
   * @param {number} centerId Center whose collection sheet is saved.
   * @param {SaveCenterCollectionSheetRequest} data Bulk transactions, transaction date and calendar of the meeting.
   */
  saveCenterCollectionSheet(centerId: number, data: SaveCenterCollectionSheetRequest): Observable<CommandResult> {
    const httpParams = new HttpParams().set('command', 'saveCollectionSheet');
    return this.http.post<CommandResult>(`/centers/${centerId}`, data, { params: httpParams });
  }

  /**
   * Retrieves the meetings already held by a center, with their dates.
   * @param {number} centerId Center ID.
   */
  getCenterMeetings(centerId: number): Observable<CenterMeeting[]> {
    // Read fresh: a cached list could miss a meeting recorded since, and saving would then create it twice.
    return this.http.get<CenterMeeting[]>(`/centers/${centerId}/meetings`, {
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true)
    });
  }

  /**
   * Retrieves a center meeting with the attendance recorded for its clients.
   * @param {number} centerId Center ID.
   * @param {number} meetingId Meeting ID.
   */
  getCenterMeeting(centerId: number, meetingId: number): Observable<CenterMeetingDetails> {
    return this.http.get<CenterMeetingDetails>(`/centers/${centerId}/meetings/${meetingId}`, {
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true)
    });
  }

  /**
   * Records a center meeting with the attendance of its clients.
   * @param {number} centerId Center ID.
   * @param {CreateCenterMeetingRequest} data Calendar, meeting date and clients attendance.
   */
  createCenterMeeting(centerId: number, data: CreateCenterMeetingRequest): Observable<CommandResult> {
    return this.http.post<CommandResult>(`/centers/${centerId}/meetings`, data);
  }

  /**
   * Updates the attendance of a center meeting that was already recorded.
   * @param {number} centerId Center ID.
   * @param {number} meetingId Meeting ID.
   * @param {UpdateCenterMeetingAttendanceRequest} data Clients attendance.
   */
  updateCenterMeetingAttendance(
    centerId: number,
    meetingId: number,
    data: UpdateCenterMeetingAttendanceRequest
  ): Observable<CommandResult> {
    const httpParams = new HttpParams().set('command', 'saveOrUpdateAttendance');
    return this.http.post<CommandResult>(`/centers/${centerId}/meetings/${meetingId}`, data, {
      params: httpParams
    });
  }
}
