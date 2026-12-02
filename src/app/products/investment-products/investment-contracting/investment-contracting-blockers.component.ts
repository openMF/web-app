/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

const groups: Record<string, string[]> = {
  product: [
    'PRODUCT_POLICY_NOT_APPROVED',
    'PRODUCT_CONFIGURATION_CHANGED',
    'NATIVE_RATE_INTEGRATION_UNAVAILABLE',
    'RATE_SELECTION_CHANGED',
    'RATE_SELECTION_UNAVAILABLE',
    'ACCOUNTING_READINESS_UNVERIFIED',
    'NATIVE_ACCOUNTING_CONFIGURATION_INVALID'
  ],
  customer: [
    'CUSTOMER_INACTIVE',
    'CUSTOMER_COMPLIANCE_UNVERIFIED'
  ],
  funding: [
    'MAIN_ACCOUNT_UNAVAILABLE',
    'MAIN_ACCOUNT_DEBIT_RESTRICTED',
    'MAIN_ACCOUNT_CURRENCY_MISMATCH',
    'INSUFFICIENT_AVAILABLE_FUNDS'
  ],
  beneficiaries: [
    'BENEFICIARIES_REQUIRED',
    'BENEFICIARY_ALLOCATION_INCOMPLETE',
    'BENEFICIARY_SCHEMA_UNVERIFIED'
  ],
  documents: [
    'CONTRACTING_PREREQUISITES_UNAVAILABLE',
    'CONTRACT_REQUIRED',
    'CONTRACT_STALE',
    'CONTRACT_TEMPLATE_UNAVAILABLE',
    'SIGNATURE_VERIFICATION_UNAVAILABLE'
  ],
  activation: [
    'NATIVE_ACTIVATION_FUNDING_UNVERIFIED',
    'NATIVE_ACCOUNT_MISSING',
    'NATIVE_APPROVAL_REQUIRED'
  ]
};
const known = new Set(Object.values(groups).flat());

@Component({
  selector: 'mifosx-investment-contracting-blockers',
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible().length || unknown()) {
      <section class="notice" aria-live="polite">
        <h3>{{ 'Investment.blockers' | translate }}</h3>
        @for (group of visible(); track group.key) {
          <h4>{{ 'Investment.contracting.groups.' + group.key | translate }}</h4>
          <ul>
            @for (blocker of group.items; track blocker) {
              <li>{{ 'Investment.contracting.blockers.' + blocker | translate }}</li>
            }
          </ul>
        }
        @if (unknown()) {
          <p>{{ 'Investment.contracting.unknownBlocker' | translate }}</p>
        }
      </section>
    }
  `,
  styleUrl: './investment-contracting-section.scss'
})
export class InvestmentContractingBlockersComponent {
  readonly blockers = input.required<string[]>();
  readonly visible = computed(() =>
    Object.entries(groups)
      .map(
        ([
          key,
          codes
        ]) => ({
          key,
          items: codes.filter((code) => this.blockers().includes(code))
        })
      )
      .filter((group) => group.items.length)
  );
  readonly unknown = computed(() => this.blockers().some((code) => !known.has(code)));
}
