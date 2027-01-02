/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountingService } from '../accounting.service';
import { Closure, ClosureOffice, OfficeBooks, toOfficeBooks } from './closing-calendar';

/** Reads and closes the books of the offices. */
@Injectable({ providedIn: 'root' })
export class ClosingEntriesService {
  private accountingService = inject(AccountingService);
  private authenticationService = inject(AuthenticationService);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);

  /** The offices with their closures. Users who can't read the offices get those that have a closure. */
  getOfficeBooks(): Observable<OfficeBooks[]> {
    const offices: Observable<ClosureOffice[] | null> = this.can('READ_OFFICE')
      ? this.accountingService.getOffices()
      : of(null);
    const closures: Observable<Closure[]> = this.accountingService.getAccountingClosures();
    return forkJoin([
      offices,
      closures
    ]).pipe(map((data) => toOfficeBooks(...data)));
  }

  /**
   * Counts the journal entries of an office.
   * @param officeId The office.
   * @param from First day, or null for all the entries up to the last day.
   * @param to Last day.
   * @returns Null when they can't be read: the count is only a help, so the page goes on without it.
   */
  countEntries(officeId: number, from: Date | null, to: Date): Observable<number | null> {
    if (!this.can('READ_JOURNALENTRY')) {
      return of(null);
    }
    const filters = [
      { type: 'officeId', value: officeId },
      { type: 'fromDate', value: from && this.isoDate(from) },
      { type: 'toDate', value: this.isoDate(to) },
      { type: 'dateFormat', value: 'yyyy-MM-dd' },
      { type: 'locale', value: 'en' }
    ];
    return this.accountingService.getJournalEntries(filters, '', '', 0, 1).pipe(
      map((page: { totalFilteredRecords?: number }) => page?.totalFilteredRecords ?? null),
      catchError(() => of(null))
    );
  }

  /** Closes the books of an office through a date. */
  close(officeId: number, through: Date, comments: string): Observable<unknown> {
    const dateFormat = this.settingsService.dateFormat;
    return this.accountingService.createAccountingClosure({
      officeId,
      closingDate: this.dateUtils.formatDate(through, dateFormat),
      comments,
      dateFormat,
      locale: this.settingsService.language.code
    });
  }

  /** Whether the user has a permission, also where the buttons are shown to everyone. */
  private can(permission: string): boolean {
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return (
      permissions.includes('ALL_FUNCTIONS') ||
      permissions.includes(permission) ||
      (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ'))
    );
  }

  private isoDate(date: Date): string {
    const part = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`;
  }
}
