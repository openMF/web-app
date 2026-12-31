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
import { Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

/** Custom Imports */
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { GsimAccount, GsimCommand, GsimSavingsAccountResponse, GsimSummaryResponse } from './gsim-account.model';

/**
 * Reads a GSIM account and runs commands on the whole group.
 */
@Injectable({ providedIn: 'root' })
export class GsimAccountService {
  private http = inject(HttpClient);

  /**
   * Retrieves a GSIM account with its member accounts.
   *
   * `/groups/{groupId}/gsimaccounts` lists the member accounts but not their balances or dates, so each member
   * account is read too. Everything is read fresh, because the actions offered depend on the status. A member account
   * that can't be read keeps what the list says about it, and the account is marked as incomplete.
   * @param {string} accountNumber GSIM account number.
   * @param {string | number} groupId ID of the group the account belongs to.
   */
  getAccount(accountNumber: string, groupId: string | number): Observable<GsimAccount> {
    const options = { context: new HttpContext().set(BYPASS_HTTP_CACHE, true) };
    const params = new HttpParams().set('parentGSIMAccountNo', accountNumber);
    return forkJoin({
      accounts: this.http.get<GsimSummaryResponse[]>(`/groups/${groupId}/gsimaccounts`, { ...options, params }),
      group: this.http
        .get<{ name?: string }>(`/groups/${groupId}`, options)
        .pipe(catchError(() => of(null as { name?: string } | null)))
    }).pipe(
      switchMap(({ accounts, group }) => {
        const summary = accounts?.find((account) => account.accountNumber === accountNumber);
        if (!summary) {
          return throwError(() => new Error(`GSIM account ${accountNumber} not found`));
        }
        const children = summary.childGSIMAccounts ?? [];
        const details$ = children.length
          ? forkJoin(
              children.map((child) =>
                this.http
                  .get<GsimSavingsAccountResponse>(`/savingsaccounts/${child.id}`, options)
                  .pipe(catchError(() => of(null as GsimSavingsAccountResponse | null)))
              )
            )
          : of([] as (GsimSavingsAccountResponse | null)[]);
        return details$.pipe(
          map((details) => ({
            gsimId: Number(summary.gsimId),
            groupId: Number(groupId),
            groupName: group?.name,
            accountNo: summary.accountNumber,
            productName: children[0]?.productName,
            currency: children[0]?.currency,
            incomplete: details.some((detail) => detail === null),
            members: children.map((child, index) => {
              const detail = details[index];
              return {
                savingsId: Number(child.id),
                // A member account that can't be read still names its client as "(2) Bina".
                clientId: detail?.clientId ?? clientIdFromDisplayName(child.displayName),
                clientName: detail?.clientName ?? child.displayName,
                accountNo: child.accountNo,
                status: detail?.status ?? child.status,
                balance: detail ? (detail.summary?.accountBalance ?? 0) : undefined,
                timeline: detail?.timeline ?? {}
              };
            })
          }))
        );
      })
    );
  }

  /**
   * Runs a command on a GSIM account.
   * @param {GsimAccount} account GSIM account.
   * @param {GsimCommand} command Command to run.
   * @param {object} data Request body of the command.
   */
  executeCommand(account: GsimAccount, command: GsimCommand, data: object): Observable<unknown> {
    const params = new HttpParams().set('command', command);
    if (command === 'gsimDeposit') {
      // Fineract only needs a member account in the path; the accounts deposited into are named in the body.
      return this.http.post(`/savingsaccounts/${account.members[0].savingsId}/transactions`, data, { params });
    }
    return this.http.post(`/savingsaccounts/gsimcommands/${account.gsimId}`, data, { params });
  }
}

/**
 * Client id at the start of a member display name such as "(2) Bina".
 * @param {string} displayName Display name of a member account.
 */
function clientIdFromDisplayName(displayName?: string): number | undefined {
  const match = /^\((\d+)\)/.exec(displayName ?? '');
  return match ? Number(match[1]) : undefined;
}
