/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { Pipe, PipeTransform, inject } from '@angular/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

const DATE_WITHOUT_TIME = /^(\d{4}-\d{2}-\d{2})T00:00(?::00(?:\.0+)?)?(?:Z|\+00:00)$/;

/** Fineract records that hold a date without a time, as the backend names them in the source of a stage or action. */
const DATE_SOURCES = new Set([
  'm_client.status_enum,m_client.activation_date',
  'm_loan.submittedon_date',
  'm_loan.loan_status_id,m_loan.approvedon_date',
  'm_loan.disbursedon_date',
  'm_loan.loan_status_id,m_loan_transaction'
]);

export const isDateSource = (source: string | null | undefined): boolean => !!source && DATE_SOURCES.has(source);

/**
 * Shows a value that is a date or a recorded time, depending on where it comes from. The server sends a date as
 * midnight UTC, which is still the previous day in Mexico. An event can happen at that moment too, so the caller says
 * which one it is.
 */
@Pipe({ name: 'creditOriginationMoment', pure: false })
export class CreditOriginationMomentPipe implements PipeTransform {
  private readonly dates = inject(DateFormatPipe);
  private readonly datetimes = inject(DatetimeFormatPipe);

  transform(value: string, isDate: boolean): string {
    const date = isDate ? DATE_WITHOUT_TIME.exec(value)?.[1] : null;
    return date ? this.dates.transform(date) : this.datetimes.transform(value);
  }
}
