/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';

import type { PortfolioRegulatorySummary } from './commercial-portfolio.model';

/**
 * Regulatory follow-up of the applications that match the filters. The backend applies the rules and adds up the
 * totals; a card says so when the server does not report them, instead of showing zero.
 */
@Component({
  selector: 'mifosx-commercial-portfolio-regulatory',
  templateUrl: './commercial-portfolio-regulatory.component.html',
  styleUrls: ['./commercial-portfolio-regulatory.component.scss'],
  imports: [
    DateFormatPipe,
    DecimalPipe,
    MatCard,
    MatCardContent,
    MatProgressBar,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CommercialPortfolioRegulatoryComponent {
  readonly summary = input.required<PortfolioRegulatorySummary | null>();

  /** Null without applications: an empty portfolio is neither complete nor incomplete. */
  protected readonly completeShare = computed(() => {
    const file = this.summary()?.fileIndex;
    return file?.total ? (file.complete / file.total) * 100 : null;
  });
}
