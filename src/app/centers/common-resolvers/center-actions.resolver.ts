/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';

/** rxjs Imports */
import { Observable, forkJoin, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { CentersService } from '../centers.service';

/**
 * Group Actions data resolver.
 */
@Injectable()
export class CenterActionsResolver {
  private centersService = inject(CentersService);

  /**
   * Returns the Centers account actions data.
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const actionName = route.paramMap.get('action');
    const centerId = route.paramMap.get('centerId') || route.parent.parent.paramMap.get('centerId');
    switch (actionName) {
      case 'Assign Staff':
        return this.centersService.getGroupStaffData(centerId);
      case 'Attendance':
        return this.getCenterWithClients(centerId);
      case 'Manage Groups':
        return this.centersService.getCentersData(centerId, 'groupMembers', 'true');
      case 'Close':
        return this.centersService.getCenterCommandTemplate('close');
      case 'Attach Meeting':
        return this.centersService.getCalendarTemplate(centerId);
      case 'Edit Meeting':
      case 'Edit Meeting Schedule':
        const calendarId = route.queryParamMap.get('calendarId');
        return this.centersService.getCalendarAndTemplate(centerId, calendarId);
      case 'Staff Assignment History':
        return this.centersService.getStaffAssignmentHistoryData('Staff Assignment History', centerId, 'default', 'en');
      default:
        return undefined;
    }
  }

  /**
   * Returns the center with the active clients of its groups. Fineract sends the groups of a center without
   * their clients, so each group is read. If one of them fails, the page does not open, as a part of the
   * clients would look like the whole center.
   * @param {string} centerId Center Id
   * @returns {Observable<any>}
   */
  private getCenterWithClients(centerId: string): Observable<any> {
    return this.centersService.getCentersData(centerId, 'groupMembers,collectionMeetingCalendar').pipe(
      switchMap((center: any) => {
        const groups: any[] = center.groupMembers ?? [];
        const members$ = groups.length
          ? forkJoin(groups.map((group) => this.centersService.getActiveClientsOfGroup(group.id)))
          : of([]);
        return members$.pipe(
          map((members: any[][]) => {
            // A client can be in more than one group of the center
            const clients = new Map(
              members.flat().map((client) => [
                client.id,
                client
              ])
            );
            return { ...center, clients: [...clients.values()] };
          })
        );
      })
    );
  }
}
