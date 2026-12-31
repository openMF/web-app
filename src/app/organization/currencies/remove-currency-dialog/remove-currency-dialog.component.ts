/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, Signal, computed, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle
} from '@angular/material/dialog';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CurrencyUsageBarComponent } from '../currency-usage-bar/currency-usage-bar.component';
import {
  CurrencyUsage,
  OrganizationCurrency,
  USAGE_KIND_ICONS,
  USAGE_KIND_LABELS,
  UsageKind,
  usedKinds
} from '../currency-presentation';

/** What the dialog is told about the currency to remove. */
export interface RemoveCurrencyDialogData {
  currency: OrganizationCurrency;
  name: string;
  symbol: string;
  usage: Signal<CurrencyUsage>;
  /** Kinds whose list could not be read, so their use of the currency is unknown. */
  failedKinds: Signal<UsageKind[]>;
  /** Whether the usage is still being read, so nothing can be said about it yet. */
  loading: Signal<boolean>;
}

/** How many names of each kind to show before summing up the rest. */
export const NAMES_SHOWN_PER_KIND = 3;

/**
 * Remove Currency Dialog Component.
 *
 * Asks before a currency leaves the organization's list, and shows what is still set up in it,
 * so the user knows which products and charges it would affect.
 */
@Component({
  selector: 'mifosx-remove-currency-dialog',
  templateUrl: './remove-currency-dialog.component.html',
  styleUrls: ['./remove-currency-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyUsageBarComponent,
    FaIconComponent,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RemoveCurrencyDialogComponent {
  readonly data = inject<RemoveCurrencyDialogData>(MAT_DIALOG_DATA);

  readonly kindLabels = USAGE_KIND_LABELS;
  readonly kindIcons = USAGE_KIND_ICONS;
  readonly namesShown = NAMES_SHOWN_PER_KIND;

  /** The kinds that use the currency, each with the first few names. */
  readonly kinds = computed(() => {
    const usage = this.data.usage();
    return usedKinds(usage).map(({ kind, count }) => ({
      kind,
      count,
      names: usage.byKind[kind].slice(0, NAMES_SHOWN_PER_KIND).map((item) => item.name),
      more: Math.max(count - NAMES_SHOWN_PER_KIND, 0)
    }));
  });
}
