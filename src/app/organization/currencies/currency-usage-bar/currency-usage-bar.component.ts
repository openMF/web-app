/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CurrencyUsage, USAGE_KIND_ICONS, USAGE_KIND_LABELS, usageSegments } from '../currency-presentation';

/**
 * Currency Usage Bar Component.
 *
 * A bar split by the kinds of product and charge that use a currency, each part as wide as its share,
 * with an optional legend that counts each kind.
 */
@Component({
  selector: 'mifosx-currency-usage-bar',
  templateUrl: './currency-usage-bar.component.html',
  styleUrls: ['./currency-usage-bar.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CurrencyUsageBarComponent {
  /** What uses the currency. */
  readonly usage = input.required<CurrencyUsage>();
  /** Whether the usage is still being read; the bar shimmers meanwhile. */
  readonly loading = input(false);
  /** Whether to count each kind under the bar. */
  readonly legend = input(false);
  /** A thinner bar, for lists. */
  readonly slim = input(false);

  readonly segments = computed(() => usageSegments(this.usage()));

  readonly kindLabels = USAGE_KIND_LABELS;
  readonly kindIcons = USAGE_KIND_ICONS;
}
