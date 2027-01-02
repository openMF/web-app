/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';

/** rxjs Imports */
import { Observable, catchError, map, of, throwError } from 'rxjs';

/** Custom Imports */
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { AccountAlias, AccountAliasesResponse, AliasAccountResponse } from './models/account-alias.model';

/**
 * Identifiers, such as a phone number or an IBAN, that find a savings account in an interbank transfer.
 * The account is named by its external id. The pages show the errors themselves, so no alert is shown.
 */
@Injectable({
  providedIn: 'root'
})
export class SavingsAliasesService {
  private http = inject(HttpClient);

  /**
   * @param externalId External id of the savings account.
   * @returns The aliases linked to the account.
   */
  getAliases(externalId: string): Observable<AccountAlias[]> {
    return this.http
      .get<AccountAliasesResponse | null>(
        `/interoperation/accounts/${encodeURIComponent(externalId)}/identifiers`,
        this.options()
      )
      .pipe(map((response) => response?.identifiers ?? []));
  }

  /**
   * Finds the account an alias is linked to. Only a 404 means that the alias is free. Any other failure is
   * passed on, because the server also fails when the alias is already linked to two accounts.
   * @returns The external id of the account, or null when the alias is free.
   */
  findOwner(alias: AccountAlias): Observable<string | null> {
    return this.http.get<AliasAccountResponse | null>(this.aliasUrl(alias), this.options()).pipe(
      map((response) => {
        if (!response?.accountId) {
          throw new Error('The lookup of the alias did not name an account');
        }
        return response.accountId;
      }),
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === 404 ? of(null) : throwError(() => error)
      )
    );
  }

  /** Links an alias to an account. The server does not check other accounts, so call `findOwner` first. */
  addAlias(externalId: string, alias: AccountAlias): Observable<AliasAccountResponse> {
    return this.http.post<AliasAccountResponse>(this.aliasUrl(alias), { accountId: externalId }, this.options());
  }

  /** Removes an alias from whichever account has it, so call `findOwner` first. */
  removeAlias(alias: AccountAlias): Observable<AliasAccountResponse> {
    return this.http.delete<AliasAccountResponse>(this.aliasUrl(alias), this.options());
  }

  private aliasUrl({ idType, idValue, subIdOrType }: AccountAlias): string {
    const segments = [
      idType,
      idValue
    ];
    if (subIdOrType) {
      segments.push(subIdOrType);
    }
    return `/interoperation/parties/${segments.map(encodeURIComponent).join('/')}`;
  }

  /** The owner of an alias decides where money goes, so it is never read from the cache. */
  private options(): { context: HttpContext } {
    return {
      context: new HttpContext()
        .set(BYPASS_HTTP_CACHE, true)
        .set(HANDLE_HTTP_ERROR_LOCALLY, true)
        .set(HANDLE_SESSION_EXPIRY, true)
    };
  }
}
