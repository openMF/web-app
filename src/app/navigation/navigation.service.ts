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

/**
 * Navigation service.
 */
@Injectable({
  providedIn: 'root'
})
export class NavigationService {
  private http = inject(HttpClient);

  /**
   * @returns {Observable<any>} Offices.
   */
  getOffices(): Observable<any> {
    return this.http.get('/offices');
  }

  /**
   * @param {number} officeId Office Id to get employees from.
   * @returns {Observable<any>} Employees, with the inactive ones as they can still have centers and groups
   */
  getEmployees(officeId: number): Observable<any> {
    const httpParams = new HttpParams().set('officeId', officeId.toString()).set('status', 'all');
    return this.http.get('/staff', { params: httpParams });
  }

  /**
   * @param {object} owner Staff member or office of the centers.
   * @returns {Observable<any>} Centers
   */
  getCenters(owner: { staffId: number } | { officeId: number }): Observable<any> {
    return this.http.get('/centers', { params: new HttpParams({ fromObject: { ...owner } }) });
  }

  /**
   * @param {object} owner Staff member or office of the groups.
   * @returns {Observable<any>} Groups that are not in a center
   */
  getGroupsWithoutCenter(owner: { staffId: number } | { officeId: number }): Observable<any> {
    const httpParams = new HttpParams({ fromObject: { ...owner, orphansOnly: true } });
    return this.http.get('/groups', { params: httpParams });
  }

  /**
   * @param {number} officeId Office Id of the clients.
   * @param {number} offset Number of clients to skip.
   * @param {number} limit Number of clients to get.
   * @param {string} name Part of the name of the clients.
   * @returns {Observable<any>} Page of the clients that are not in a group
   */
  getClientsWithoutGroup(officeId: number, offset: number, limit: number, name: string): Observable<any> {
    let httpParams = new HttpParams({
      fromObject: { officeId, orphansOnly: true, offset, limit, orderBy: 'displayName', sortOrder: 'ASC' }
    });
    if (name) {
      httpParams = httpParams.set('displayName', name);
    }
    return this.http.get('/clients', { params: httpParams });
  }

  /**
   * @param {number} centerId Center ID of center
   * @returns {Observable<any>} Center
   */
  getCenter(centerId: number): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'groupMembers,collectionMeetingCalendar');
    return this.http.get(`/centers/${centerId}`, { params: httpParams });
  }

  /**
   * @param {number} centerId Center ID of center to retrieve accounts of
   * @returns {Observable<any>} Center Accounts
   */
  getCenterAccounts(centerId: number): Observable<any> {
    return this.http.get(`/centers/${centerId}/accounts`);
  }

  /**
   * @param {number} centerId Center ID of center to retrieve summary of
   * @returns {Observable<any>} Center Accounts
   */
  getCenterSummary(centerId: number): Observable<any> {
    const httpParams = new HttpParams().set('R_groupId', centerId.toString()).set('genericResultSet', false.toString());
    return this.http.get('/runreports/GroupSummaryCounts', { params: httpParams });
  }

  /**
   * @param {number} groupId Group ID of group
   * @returns {Observable<any>} Group
   */
  getGroup(groupId: number): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'all');
    return this.http.get(`/groups/${groupId}`, { params: httpParams });
  }

  /**
   * @param {number} groupId Group ID of group to retrieve accounts of
   * @returns {Observable<any>} Group Accounts
   */
  getGroupAccounts(groupId: number): Observable<any> {
    return this.http.get(`/groups/${groupId}/accounts`);
  }

  /**
   * @param {number} clientId Client ID of client
   * @returns {Observable<any>} Client
   */
  getClient(clientId: number): Observable<any> {
    return this.http.get(`/clients/${clientId}`);
  }

  /**
   * @param {number} clientId Client ID of client to retrieve accounts of
   * @returns {Observable<any>} Client Accounts
   */
  getClientAccounts(clientId: number): Observable<any> {
    return this.http.get(`/clients/${clientId}/accounts`);
  }
}
