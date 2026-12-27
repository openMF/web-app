/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentAccessService } from './investment-access.service';
import { CatalogEntry } from './investment-product.models';
import { productEligibility } from './investment-simulator/investment-simulator-validation';

/** Reasons that are resolved by publishing a rate; every other one belongs to the investment policy. */
const RATE_REASONS = [
  'rateUnknown',
  'noEffectiveRate',
  'rateScheduled'
];

/**
 * Explains why products cannot be used for an investment and links to the screen that fixes each cause. Native fixed
 * deposits without an investment policy are only counted: this screen never guesses what they are.
 */
@Component({
  selector: 'mifosx-investment-product-availability',
  imports: [
    MatButtonModule,
    RouterLink,
    TranslateModule
  ],
  styleUrl: './investment-products.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (noneAvailable() || blocked().length) {
      <section class="investment-note availability" role="status">
        @if (noneAvailable()) {
          <h3>{{ 'Investment.simulator.noEligibleProducts' | translate }}</h3>
          <p>
            {{
              (entries().length
                ? 'Investment.simulator.noEligibleProductsHint'
                : 'Investment.availability.noNativeProducts'
              ) | translate
            }}
          </p>
        } @else {
          <h3>{{ 'Investment.availability.unavailable' | translate }}</h3>
        }
        @if (blocked().length) {
          <ul>
            @for (item of blocked(); track item.entry.native.id) {
              <li>
                <strong>{{ item.entry.native.name }}</strong>
                <ul>
                  @for (reason of item.reasons; track reason) {
                    <li>
                      {{ 'Investment.simulator.reasons.' + reason | translate: { date: item.entry.rateScheduledFrom } }}
                    </li>
                  }
                </ul>
                @if (item.policy && canConfigure) {
                  <a
                    mat-button
                    [routerLink]="['/products/investment-products', item.entry.native.id, 'edit']"
                    (click)="leave.emit()"
                    >{{ 'Investment.configure' | translate }}</a
                  >
                }
                @if (item.rate && canManageRates) {
                  <a
                    mat-button
                    [routerLink]="['/products/investment-products', item.entry.native.id, 'rates']"
                    (click)="leave.emit()"
                    >{{ 'Investment.matrix' | translate }}</a
                  >
                }
              </li>
            }
          </ul>
        }
        @if (unclassified()) {
          <p>{{ 'Investment.simulator.hiddenUnconfigured' | translate: { count: unclassified() } }}</p>
        }
        @if (canConfigure || canManageRates) {
          <a mat-stroked-button routerLink="/products/investment-products" (click)="leave.emit()">{{
            'Investment.availability.manage' | translate
          }}</a>
        } @else {
          <p>{{ 'Investment.availability.askAdministrator' | translate }}</p>
        }
      </section>
    }
  `
})
export class InvestmentProductAvailabilityComponent {
  private readonly access = inject(InvestmentAccessService);
  readonly entries = input.required<CatalogEntry[]>();
  /** Emits when the user follows a link away from the hosting screen, so it can keep unsaved entries. */
  readonly leave = output<void>();

  readonly canConfigure = this.access.has('UPDATE_INVESTMENT_PRODUCT_POLICY');
  readonly canManageRates =
    this.access.has('READ_INVESTMENT_RATE') &&
    (this.access.has('MANAGE_INVESTMENT_RATE') || this.access.has('APPROVE_INVESTMENT_RATE'));
  private readonly assessed = computed(() =>
    this.entries().map((entry) => ({
      entry,
      ...productEligibility(entry, { templateAvailable: true, canCreate: true })
    }))
  );
  readonly noneAvailable = computed(() => !this.assessed().some((item) => item.eligible));
  readonly blocked = computed(() =>
    this.assessed()
      .filter((item) => !item.eligible && !item.reasons.includes('policyMissing'))
      .map((item) => ({
        ...item,
        rate: item.reasons.some((reason) => RATE_REASONS.includes(reason)),
        policy: item.reasons.some((reason) => !RATE_REASONS.includes(reason))
      }))
  );
  readonly unclassified = computed(
    () => this.assessed().filter((item) => item.reasons.includes('policyMissing')).length
  );
}
