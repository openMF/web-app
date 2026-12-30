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

/** Shows an instant with its time, and a calendar date without inventing one. */
@Pipe({ name: 'acquisitionMoment', pure: false })
export class AcquisitionMomentPipe implements PipeTransform {
  private readonly dates = inject(DateFormatPipe);
  private readonly datetimes = inject(DatetimeFormatPipe);

  transform(value: string): string {
    return value.includes('T') ? this.datetimes.transform(value) : this.dates.transform(value);
  }
}
