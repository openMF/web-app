/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** Shows a number of items or operations, which has no currency and must not look like an amount. */
@Pipe({ name: 'treasuryCount', pure: false })
export class TreasuryCountPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(value: string | number | null | undefined): string {
    const whole = /^(\d+)(?:\.0+)?$/.exec(String(value ?? ''))?.[1];
    return whole === undefined
      ? '—'
      : new Intl.NumberFormat(this.translate.currentLang || 'en-US').format(BigInt(whole));
  }
}
