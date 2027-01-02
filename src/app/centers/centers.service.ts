/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/** Custom Imports */
import { lowercaseColumns } from 'app/core/utils/report-rows';

/**
 * Clients service.
 */
@Injectable({
  providedIn: 'root'
})
export class CentersService {
  private http = inject(HttpClient);

  /**
   * @param {any} filterBy Properties by which entries should be filtered.
   * @param {string} orderBy Property by which entries should be sorted.
   * @param {string} sortOrder Sort order: ascending or descending.
   * @param {number} offset Page offset.
   * @param {number} limit Number of entries within the page.
   * @returns {Observable<any>} Centers.
   */
  getCenters(filterBy: any, orderBy: string, sortOrder: string, offset: number, limit: number): Observable<any> {
    let httpParams = new HttpParams()
      .set('offset', offset.toString())
      .set('limit', limit.toString())
      .set('sortOrder', sortOrder)
      .set('orderBy', orderBy)
      .set('paged', 'true');
    // filterBy: name, externalId
    filterBy.forEach(function (filter: any) {
      if (filter.value) {
        httpParams = httpParams.set(filter.type, filter.value);
      }
    });
    return this.http.get('/centers', { params: httpParams });
  }

  /**
   * @param {any} center Center to be created.
   * @returns {Observable<any>}
   */
  createCenter(center: any): Observable<any> {
    return this.http.post('/centers', center);
  }

  /**
   * @param {number} officeId Office Id of office to get staff for.
   * @returns {Observable<any>}
   */
  getStaff(officeId: number): Observable<any> {
    const httpParams = new HttpParams().set('officeId', officeId.toString()).set('staffInSelectedOfficeOnly', 'true');
    return this.http.get('/centers/template', { params: httpParams });
  }

  /**
   * @param centerId CenterID
   * @returns {Observable<any>} Group Data for Center
   */
  getCenterData(centerId: string): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'groupMembers,collectionMeetingCalendar');
    return this.http.get(`/centers/${centerId}`, { params: httpParams });
  }

  /**
   * @param centerId Center ID
   * @returns {Observable<any>} Returns the entire details of the Center ID
   */
  getCenterSummary(centerId: string): Observable<any> {
    const httpParams = new HttpParams().set('R_groupId', centerId).set('genericResultSet', 'false');
    return this.http.get<any[]>(`/runreports/GroupSummaryCounts`, { params: httpParams }).pipe(map(lowercaseColumns));
  }

  /**
   * @param centerId Center ID
   * @returns {Observable<any>} Returns the saving account for that center
   */
  getSavingsAccountDetails(centerId: string): Observable<any> {
    return this.http.get(`/centers/${centerId}/accounts`);
  }

  /**
   * @param centerId Center Id
   * @returns The notes for particular center
   */
  getCenterNotes(centerId: string): Observable<any> {
    return this.http.get(`/groups/${centerId}/notes`);
  }

  /**
   * Adds a note to the particular Center Id
   * @param centerId Center ID
   * @param noteData Note Data to be added
   * @returns {Observable<any>}
   */
  createCenterNote(centerId: string, noteData: any): Observable<any> {
    return this.http.post(`/groups/${centerId}/notes`, noteData);
  }

  /**
   * Edits the Center Note
   * @param centerId Center ID
   * @param noteId Note ID
   * @param noteData Note Data
   */
  editCenterNote(centerId: string, noteId: string, noteData: any) {
    return this.http.put(`/groups/${centerId}/notes/${noteId}`, noteData);
  }

  /**
   * Deletes the particular Note
   * @param centerId Center ID
   * @param noteId Note ID
   */
  deleteCenterNote(centerId: string, noteId: string) {
    return this.http.delete(`/groups/${centerId}/notes/${noteId}`);
  }

  /**
   * Get Center Datatables
   */
  getcenterDatatables() {
    const httpParams = new HttpParams().set('apptable', 'm_center');
    return this.http.get(`/datatables`, { params: httpParams });
  }

  /**
   * Get Center Datatable
   * @param centerId Center ID
   * @param datatableName Datatable Name
   */
  getCenterDatatable(centerId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${centerId}`, { params: httpParams });
  }

  /**
   * @param centerId Center Id of center to get add datatable entry for.
   * @param datatableName Data Table name.
   * @param data Data.
   * @returns {Observable<any>}
   */
  addCenterDatatableEntry(centerId: string, datatableName: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.post(`/datatables/${datatableName}/${centerId}`, data, { params: httpParams });
  }

  /**
   * @param centerId Center Id of center to get add datatable entry for.
   * @param datatableName Data Table name.
   * @param data Data.
   * @returns {Observable<any>}
   */
  editCenterDatatableEntry(centerId: string, datatableName: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.put(`/datatables/${datatableName}/${centerId}`, data, { params: httpParams });
  }

  /**
   * @param centerId Center Id of center to get add datatable entry for.
   * @param datatableName Data Table name.
   * @returns {Observable<any>}
   */
  deleteDatatableContent(centerId: string, datatableName: string): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.delete(`/datatables/${datatableName}/${centerId}`, { params: httpParams });
  }

  /**
   * @param {string} centerId Center Id
   * @param {string} command Command
   * @param {any} data Data
   * @returns {Observable<any>}
   */
  executeCenterActionCommand(centerId: string, command: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/centers/${centerId}`, data, { params: httpParams });
  }

  /**
   * @param {string} centerId Center Id
   * @param {string} command Command
   * @param {any} data Data
   * @returns {Observable<any>}
   */
  executeGroupActionCommand(centerId: string, command: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/groups/${centerId}`, data, { params: httpParams });
  }

  /**
   * @param {string} command Command
   * @returns {Observable<any>} Center Command Template
   */
  getCenterCommandTemplate(command: string): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.get('/centers/template', { params: httpParams });
  }

  /**
   * @param centerId Center Id of center to get data for.
   * @returns {Observable<any>} Center data.
   */
  getGroupStaffData(centerId: string): Observable<any> {
    const httpParams = new HttpParams()
      .set('groupOrCenter', 'centers')
      .set('staffInSelectedOfficeOnly', 'true')
      .set('template', 'true');
    return this.http.get(`/groups/${centerId}`, { params: httpParams });
  }

  deleteCenter(centerId: any): Observable<any> {
    return this.http.delete(`/centers/${centerId}`);
  }

  getCentersData(centerId: string, associations: string, template?: string) {
    let httpParams = new HttpParams().set('associations', associations);
    httpParams = template ? httpParams.set('template', template) : httpParams;
    return this.http.get(`/centers/${centerId}`, { params: httpParams });
  }

  /**
   * @param {any} groupId Id of a group in the center
   * @returns {Observable<any[]>} Active clients of the group. Fineract leaves the list out when it is empty.
   */
  getActiveClientsOfGroup(groupId: any): Observable<any[]> {
    const httpParams = new HttpParams().set('associations', 'activeClientMembers');
    return this.http
      .get(`/groups/${groupId}`, { params: httpParams })
      .pipe(map((group: any) => group.activeClientMembers ?? []));
  }

  assignCenterAttendance(centerId: any, calendarId: any, data: any): Observable<any> {
    const httpParams = new HttpParams().set('calenderId', calendarId);
    return this.http.post(`/centers/${centerId}/meetings`, data, { params: httpParams });
  }

  /**
   * @param {any} centerId Center Id
   * @param {any} meetingId Id of the saved meeting
   * @param {any} data Attendance Data
   * @returns {Observable<any>}
   */
  updateCenterAttendance(centerId: any, meetingId: any, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', 'saveOrUpdateAttendance');
    return this.http.post(`/centers/${centerId}/meetings/${meetingId}`, data, { params: httpParams });
  }

  getCalendarTemplate(centerId: any): Observable<any> {
    return this.http.get(`/centers/${centerId}/calendars/template`);
  }

  createCenterMeeting(centerId: any, data: any): Observable<any> {
    return this.http.post(`/centers/${centerId}/calendars`, data);
  }

  getCalendarAndTemplate(centerId: any, calendarId: any): Observable<any> {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/centers/${centerId}/calendars/${calendarId}`, { params: httpParams });
  }

  updateCenterMeeting(centerId: any, data: any, calendarId: any): Observable<any> {
    return this.http.put(`/centers/${centerId}/calendars/${calendarId}`, data);
  }

  /**
   * Run Report Data for Staff Assignement History.
   * @param {any} reportName reportName object containing 'name' of the report
   * @param {object} centerId CenterId.
   * @returns {Observable<any>}
   */
  getStaffAssignmentHistoryData(
    reportName: any,
    centerId: any,
    tenantIdentifier: string,
    locale: string
  ): Observable<any> {
    const httpParams = new HttpParams()
      .set('tenantIdentifier', tenantIdentifier)
      .set('locale', locale)
      .set('R_centerId', centerId);
    return this.http.get(`/runreports/${reportName}`, {
      responseType: 'arraybuffer',
      observe: 'response',
      params: httpParams
    });
  }

  /**
   * @param centerId Center Id of center to get data for.
   * @returns {Observable<any>} Center data and template.
   */
  getCenterAndTemplateData(centerId: string): Observable<any> {
    const httpParams = new HttpParams().set('staffInSelectedOfficeOnly', 'true').set('template', 'true');
    return this.http.get(`/centers/${centerId}`, { params: httpParams });
  }

  /**
   * @param centerId Center Id.
   * @param data Data to be submitted
   * @returns {Observable<any>} Returns the change.
   */
  executeEditCenter(centerId: string, data: any): Observable<any> {
    return this.http.put(`/centers/${centerId}`, data);
  }

  getAllMeetingFallCenters(
    officeId: number,
    staffId: number,
    meetingDate: string,
    dateFormat: string,
    locale: string
  ): Observable<any> {
    return this.http.get(
      `/centers?dateFormat=${dateFormat}&locale=${locale}&meetingDate=${meetingDate}&officeId=${officeId}&staffId=${staffId}`
    );
  }
}
