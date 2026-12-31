/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, Injector, inject } from '@angular/core';
import { NavigationExtras, Router } from '@angular/router';

/** Translation Imports */
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { AlertService } from '../alert/alert.service';
import { Alert } from '../alert/alert.model';
import { AuthenticationService } from '../authentication/authentication.service';
import { canReadAudit } from 'app/system/audit-trails/audit-presentation';

/** Fineract CommandProcessingResultType.AWAITING_APPROVAL, the audit status of a held command. */
const AWAITING_APPROVAL = '2';

/** The fields of a Fineract command response that tell whether the command ran. */
export interface CommandResponse {
  resourceId?: unknown;
  commandId?: unknown;
  rollbackTransaction?: unknown;
}

/**
 * Whether Fineract queued the command for a checker instead of running it.
 *
 * With maker-checker enabled for a task, a maker's command is rolled back and stored
 * for approval. Fineract then answers with `rollbackTransaction: true` and the
 * command ID, and usually without a `resourceId`, so the record does not exist yet.
 * @param response Response body of a Fineract command.
 */
export function isPendingApproval(response: unknown): boolean {
  if (!response || typeof response !== 'object') {
    return false;
  }
  const { resourceId, commandId, rollbackTransaction } = response as CommandResponse;
  return rollbackTransaction === true || (commandId != null && resourceId == null);
}

/**
 * Reports commands that Fineract queued for a checker, so pages do not open a record
 * that was not created or changed yet.
 */
@Injectable({ providedIn: 'root' })
export class PendingApprovalService {
  /**
   * Dependencies are looked up only when a queued command is reported, so every page
   * that injects this service does not also need the router and translations up front.
   */
  private injector = inject(Injector);

  /**
   * When the command was queued for a checker, tells the user and opens `fallback`
   * instead of the record the page would otherwise open.
   * @param response Response body of the submitted command.
   * @param fallback Route to open instead, such as the list the record belongs to.
   *   Leave it out to stay on the current page.
   * @param extras Navigation extras for `fallback`, such as `relativeTo`.
   * @returns True when the command was queued, so the caller skips its own navigation.
   */
  handle(response: unknown, fallback?: unknown[], extras?: NavigationExtras): boolean {
    if (!isPendingApproval(response)) {
      return false;
    }
    this.notify(response);
    if (fallback) {
      this.injector.get(Router).navigate(fallback, extras);
    }
    return true;
  }

  /**
   * Tells the user that the command was sent for approval, with its request number when known.
   * Users who can read audit trails also get a button that lists their requests awaiting approval.
   * @param response Response body of the queued command.
   */
  notify(response: unknown): void {
    const translateService = this.injector.get(TranslateService);
    const commandId = (response as CommandResponse)?.commandId;
    const message =
      commandId != null
        ? translateService.instant('labels.text.Request sent for approval', { commandId })
        : translateService.instant('labels.text.Sent for approval');
    const alert: Alert = { type: 'Pending Approval', message };
    // The link is an extra: the message must show even where no authentication service is provided.
    const credentials = this.injector.get(AuthenticationService, null)?.getCredentials();
    if (credentials?.userId != null && canReadAudit(credentials)) {
      alert.action = {
        label: translateService.instant('labels.buttons.View My Requests'),
        commands: ['/system/audit-trails'],
        queryParams: { makerId: String(credentials.userId), status: AWAITING_APPROVAL }
      };
    }
    this.injector.get(AlertService).alert(alert);
  }
}
