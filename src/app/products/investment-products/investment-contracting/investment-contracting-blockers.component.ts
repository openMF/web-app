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
import { InvestmentContractingState } from './investment-contracting.state';

/** Contracting steps by the name used for "go to" actions. */
export const CONTRACTING_STEPS = {
  summary: 0,
  funding: 1,
  beneficiaries: 2,
  contract: 3,
  readiness: 4
} as const;
type Step = keyof typeof CONTRACTING_STEPS;
/** Where a prerequisite is resolved: a step of this workflow or another screen of the application. */
type Remedy = Step | 'policy' | 'rates' | 'accounting' | 'customer' | null;

const groups: Record<string, Record<string, Remedy>> = {
  product: {
    PRODUCT_POLICY_NOT_APPROVED: 'rates',
    PRODUCT_CONFIGURATION_CHANGED: 'summary',
    NATIVE_RATE_INTEGRATION_UNAVAILABLE: 'rates',
    RATE_SELECTION_CHANGED: 'summary',
    RATE_SELECTION_UNAVAILABLE: 'summary',
    START_DATE_PASSED: 'summary',
    START_DATE_NOT_REACHED: null,
    ACCOUNTING_READINESS_UNVERIFIED: 'policy',
    NATIVE_ACCOUNTING_CONFIGURATION_INVALID: 'policy',
    FUNDING_CLEARING_ACCOUNT_MISSING: 'accounting'
  },
  customer: {
    CUSTOMER_INACTIVE: 'customer',
    CUSTOMER_COMPLIANCE_UNVERIFIED: 'customer'
  },
  funding: {
    MAIN_ACCOUNT_UNAVAILABLE: 'funding',
    MAIN_ACCOUNT_DEBIT_RESTRICTED: 'funding',
    MAIN_ACCOUNT_CURRENCY_MISMATCH: 'funding',
    MAIN_ACCOUNT_ACCOUNTING_INVALID: 'funding',
    INSUFFICIENT_AVAILABLE_FUNDS: 'funding'
  },
  beneficiaries: {
    BENEFICIARIES_REQUIRED: 'beneficiaries',
    BENEFICIARY_ALLOCATION_INCOMPLETE: 'beneficiaries',
    BENEFICIARY_SCHEMA_UNVERIFIED: 'beneficiaries'
  },
  documents: {
    CONTRACTING_PREREQUISITES_UNAVAILABLE: null,
    CONTRACT_REQUIRED: 'contract',
    CONTRACT_STALE: 'contract',
    CONTRACT_DOCUMENT_REQUIRED: 'contract',
    CONTRACT_TEMPLATE_UNAVAILABLE: null,
    SIGNATURE_VERIFICATION_UNAVAILABLE: null
  },
  activation: {
    SUBMISSION_REQUIRED: null,
    INDEPENDENT_AUTHORIZER_REQUIRED: null,
    NATIVE_ACTIVATION_FUNDING_UNVERIFIED: null,
    NATIVE_ACCOUNT_MISSING: null,
    NATIVE_APPROVAL_REQUIRED: null
  }
};
const known = new Set(Object.values(groups).flatMap((codes) => Object.keys(codes)));

/** Backend prerequisites that are not met, each with the reason and the place where it can be resolved. */
@Component({
  selector: 'mifosx-investment-contracting-blockers',
  imports: [
    MatButtonModule,
    RouterLink,
    TranslateModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible().length || unknown()) {
      <section class="notice" aria-live="polite">
        <h3>{{ 'Investment.blockers' | translate }}</h3>
        @for (group of visible(); track group.key) {
          <h4>{{ 'Investment.contracting.groups.' + group.key | translate }}</h4>
          <ul>
            @for (blocker of group.items; track blocker.code) {
              <li>{{ 'Investment.contracting.blockers.' + blocker.code | translate }}</li>
            }
          </ul>
          @for (remedy of group.remedies; track remedy.key) {
            @if (remedy.link) {
              <a mat-button [routerLink]="remedy.link">
                {{ 'Investment.contracting.remedies.' + remedy.key | translate }}
              </a>
            } @else {
              <button mat-button type="button" (click)="goTo.emit(remedy.step)">
                {{
                  'Investment.contracting.goToStep'
                    | translate: { step: ('Investment.contracting.' + remedy.key | translate) }
                }}
              </button>
            }
          }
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
  private readonly workflow = inject(InvestmentContractingState, { optional: true });
  readonly blockers = input.required<string[]>();
  /** The step this list is shown in; it offers no action that leads to itself. */
  readonly current = input<Step | null>(null);
  readonly goTo = output<number>();
  readonly visible = computed(() =>
    Object.entries(groups)
      .map(
        ([
          key,
          codes
        ]) => {
          const items = Object.keys(codes)
            .filter((code) => this.blockers().includes(code))
            .map((code) => ({ code, remedy: codes[code] }));
          const remedies = [...new Set(items.map((item) => item.remedy))]
            .map((remedy) => this.resolve(remedy))
            .filter((remedy) => !!remedy);
          return { key, items, remedies };
        }
      )
      .filter((group) => group.items.length)
  );
  readonly unknown = computed(() => this.blockers().some((code) => !known.has(code)));

  /** Links only to screens this user may open; without the permission the reason alone is shown. */
  private resolve(remedy: Remedy): { key: string; step: number; link: (string | number)[] | null } | null {
    const request = this.workflow?.application()?.request;
    if (!remedy || !request) return null;
    if (remedy in CONTRACTING_STEPS)
      return remedy === this.current() ? null : { key: remedy, step: CONTRACTING_STEPS[remedy as Step], link: null };
    const product = [
      '/products/investment-products',
      request.productId
    ];
    const links: Record<string, { permission: string; link: (string | number)[] }> = {
      policy: { permission: 'READ_INVESTMENT_PRODUCT_POLICY', link: product },
      rates: {
        permission: 'READ_INVESTMENT_RATE',
        link: [
          ...product,
          'rates'
        ]
      },
      accounting: {
        permission: 'READ_FINANCIALACTIVITYACCOUNT',
        link: ['/accounting/financial-activity-mappings']
      },
      customer: {
        permission: 'READ_CLIENT',
        link: [
          '/clients',
          request.clientId,
          'general'
        ]
      }
    };
    const { permission, link } = links[remedy];
    return this.workflow!.has(permission) ? { key: remedy, step: -1, link } : null;
  }
}
