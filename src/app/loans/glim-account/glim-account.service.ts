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
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** Custom Imports */
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { GlimAccount, GlimCommand, GlimMemberResponse, GlimSummaryResponse } from './glim-account.model';

/**
 * Reads a GLIM account and runs commands on the whole group.
 */
@Injectable({ providedIn: 'root' })
export class GlimAccountService {
  private http = inject(HttpClient);

  /**
   * Retrieves a GLIM account with its member loans.
   *
   * No single Fineract response is enough: `/loans/glimAccount/{glimId}` names the clients but has no status or
   * balance, and `/groups/{groupId}/glimaccounts` has those but no client. Both are read fresh, because the actions
   * offered depend on the status. If only the second one fails, the members are still returned, marked as incomplete.
   * @param {string | number} glimId GLIM account ID.
   * @param {string | number} groupId ID of the group the account belongs to.
   */
  getAccount(glimId: string | number, groupId: string | number): Observable<GlimAccount> {
    const options = { context: new HttpContext().set(BYPASS_HTTP_CACHE, true) };
    return forkJoin({
      members: this.http.get<GlimMemberResponse[]>(`/loans/glimAccount/${glimId}`, options),
      accounts: this.http
        .get<GlimSummaryResponse[]>(`/groups/${groupId}/glimaccounts`, options)
        .pipe(catchError(() => of(null as GlimSummaryResponse[] | null)))
    }).pipe(
      map(({ members, accounts }) => {
        const summary = accounts?.find((account) => Number(account.glimId) === Number(glimId));
        const loans = new Map(
          (summary?.childGLIMAccounts ?? []).map((loan) => [
            Number(loan.id),
            loan
          ])
        );
        const firstLoan = summary?.childGLIMAccounts?.[0];
        return {
          glimId: Number(glimId),
          groupId: Number(groupId),
          accountNo: summary?.accountNumber ?? members[0]?.parentAccountNo ?? '',
          productName: firstLoan?.productName,
          currency: firstLoan?.currency,
          incomplete: accounts === null,
          members: members.map((member) => {
            const loan = loans.get(Number(member.childLoanId));
            return {
              loanId: Number(member.childLoanId),
              clientId: Number(member.clientId),
              clientName: member.clientName,
              accountNo: member.childLoanAccountNo,
              principal: member.childPrincipalAmount,
              status: loan?.status,
              loanBalance: loan?.loanBalance,
              amountPaid: loan?.amountPaid,
              timeline: loan?.timeline ?? {}
            };
          })
        };
      })
    );
  }

  /**
   * Runs a command on a GLIM account.
   * @param {number} glimId GLIM account ID.
   * @param {GlimCommand} command Command to run.
   * @param {object} data Request body of the command.
   */
  executeCommand(glimId: number, command: GlimCommand, data: object): Observable<unknown> {
    const params = new HttpParams().set('command', command);
    return this.http.post(`/loans/glimAccount/${glimId}`, data, { params });
  }
}
