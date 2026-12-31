/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatDivider } from '@angular/material/divider';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { YesnoPipe } from '../../pipes/yesno.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-view-standing-instructions',
  templateUrl: './view-standing-instructions.component.html',
  styleUrls: ['./view-standing-instructions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatDivider,
    DateFormatPipe,
    YesnoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewStandingInstructionsComponent {
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  /** Standing Instructions Data */
  standingInstructionsData: any;
  /** Allow Client Edit */
  allowclientedit = false;

  /**
   * Retrieves the standing instructions data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { standingInstructionsData: any }) => {
      this.standingInstructionsData = data.standingInstructionsData;
      // Fineract does not store the destination. Another client is Within Bank, the same client is Own Account.
      this.allowclientedit = this.standingInstructionsData.fromClient.id !== this.standingInstructionsData.toClient.id;
    });
  }

  /**
   * The day of the month the instruction runs on, as [year, month, day] for the date pipe (shown without the year).
   * Fineract returns it as recurrenceOnDay and recurrenceOnMonth (1-12); both are 0 when no day is set.
   * A leap year keeps 29 February valid.
   */
  get recurrenceOnMonthDay(): number[] | null {
    const day = this.standingInstructionsData?.recurrenceOnDay;
    const month = this.standingInstructionsData?.recurrenceOnMonth;
    return day && month ? [
          2000,
          month,
          day
        ] : null;
  }
}
