/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslatePipe } from '@ngx-translate/core';
import { CatalogMetadata, IndustryClass } from '../economic-classification.models';
import { economicGroupNumber, isCurrentCatalog, nodeCode, pathNode } from '../economic-classification.utils';
import { RiskBadgeComponent } from '../risk-badge/risk-badge.component';

/** Whether a shown class can still be chosen for a new write. */
export type ActivityAvailability = 'current' | 'inactive' | 'historical';

/**
 * The selected SCIAN class: code, official name, PLD risk badge and its full hierarchy, with the
 * group, sector and subsector it determines shown read-only. Everything shown comes from the
 * class's catalog `economicGroup` and `path`; nothing is derived from the code.
 */
@Component({
  selector: 'mifosx-activity-summary-card',
  templateUrl: './activity-summary-card.component.html',
  styleUrl: './activity-summary-card.component.scss',
  imports: [
    FaIconComponent,
    TranslatePipe,
    RiskBadgeComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ActivitySummaryCardComponent {
  readonly industryClass = input<IndustryClass | null | undefined>(null);
  /** SCIAN metadata, to flag a class of an older catalog version. */
  readonly metadata = input<CatalogMetadata | null | undefined>(null);
  /** Shows the read-only group, sector and subsector fields and the note below the card. */
  readonly showDerivedFields = input(true);
  /** Message key of the empty state, for hosts that word it differently. */
  readonly emptyMessage = input('labels.economicActivity.summary.empty');

  readonly groupNumber = computed(() => economicGroupNumber(this.industryClass()?.economicGroup));
  readonly sector = computed(() => pathNode(this.industryClass(), 'SECTOR'));
  readonly subsector = computed(() => pathNode(this.industryClass(), 'SUBSECTOR'));
  readonly availability = computed<ActivityAvailability>(() => {
    const selected = this.industryClass();
    if (!selected?.active) return 'inactive';
    const metadata = this.metadata();
    return metadata && !isCurrentCatalog(selected.catalog, metadata) ? 'historical' : 'current';
  });
  readonly nodeCode = nodeCode;
}
