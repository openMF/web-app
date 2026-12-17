/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslatePipe } from '@ngx-translate/core';
import { RiskLevel } from '../economic-classification.models';

const ICONS: Record<RiskLevel | 'UNKNOWN', IconProp> = {
  HIGH: 'exclamation-triangle',
  MEDIUM: 'exclamation-circle',
  LOW: 'check-circle',
  UNKNOWN: 'question-circle'
};

/**
 * Shows a Compliance risk level as text plus icon and colour, so it never relies on colour alone.
 * It only displays the level it is given; it never works out a client's overall risk.
 */
@Component({
  selector: 'mifosx-risk-badge',
  imports: [
    FaIconComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="risk-badge"
      [class]="'risk-' + key().toLowerCase()"
      [class.default-level]="defaultLevel()"
      [attr.title]="defaultLevel() ? ('labels.risk.defaultHint' | translate) : null"
    >
      <fa-icon [icon]="icon()" aria-hidden="true"></fa-icon>
      <span>{{ 'labels.risk.' + variant() + '.' + key() | translate }}</span>
      @if (defaultLevel()) {
        <span class="cdk-visually-hidden">{{ 'labels.risk.defaultHint' | translate }}</span>
      }
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      max-width: 100%;
    }

    .risk-badge {
      display: inline-flex;
      gap: 4px;
      align-items: center;
      padding: 2px 8px;
      border: 1px solid transparent;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      line-height: 1.5;
      white-space: nowrap;
    }

    .risk-high {
      color: var(--ds-alert);
      background: var(--ds-alert-bg);
    }

    .risk-medium {
      color: var(--ds-partial);
      background: var(--ds-partial-bg);
    }

    .risk-low {
      color: var(--ds-paid);
      background: var(--ds-paid-bg);
    }

    .risk-unknown {
      color: var(--ds-text-2);
      background: var(--ds-surface-alt);
      border-color: var(--ds-border);
    }

    .default-level {
      border-style: dashed;
      border-color: currentcolor;
    }

    fa-icon {
      font-size: 0.75em;
    }
  `
})
export class RiskBadgeComponent {
  /** The level to show; null or an unknown value shows the neutral "unavailable" state. */
  readonly level = input<RiskLevel | string | null | undefined>(null);
  /** `pld` adds the AML (PLD) wording used on catalog entries, e.g. "AML risk: high". */
  readonly variant = input<'standard' | 'pld'>('standard');
  /** Pass `riskLevelConfigured`: false marks a catalog default that Compliance has not set. */
  readonly configured = input<boolean | null | undefined>(null);

  readonly key = computed<RiskLevel | 'UNKNOWN'>(() => {
    const level = this.level();
    return level === 'LOW' || level === 'MEDIUM' || level === 'HIGH' ? level : 'UNKNOWN';
  });
  readonly icon = computed(() => ICONS[this.key()]);
  readonly defaultLevel = computed(() => this.configured() === false && this.key() !== 'UNKNOWN');
}
