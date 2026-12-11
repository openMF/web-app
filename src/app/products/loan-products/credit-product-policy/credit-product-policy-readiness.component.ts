/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, Input, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Blocker, BlockerType, Capability, Readiness, sectionOf } from './credit-product-policy.model';

/** Translates a backend code, falling back to the code itself for values this client does not know yet. */
export function translatedCode(translate: TranslateService, key: string, code: string): string {
  const text = translate.instant(key);
  return text === key ? code : text;
}

/**
 * Shows a backend readiness assessment. Configuration readiness (what blocks publication), native execution
 * readiness and unsupported native capabilities are reported separately, so a publishable policy is never mistaken
 * for executable PF/PD support.
 */
@Component({
  selector: 'mifosx-credit-product-policy-readiness',
  templateUrl: './credit-product-policy-readiness.component.html',
  styleUrls: ['./credit-product-policy.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS]
})
export class CreditProductPolicyReadinessComponent {
  private translate = inject(TranslateService);
  @Input({ required: true }) heading: string;
  @Input({ required: true }) readiness: Readiness;
  /** Publication availability from the readiness endpoint; omitted for validation and historical results. */
  @Input() publishable: boolean | null = null;
  @Input() capabilities: Capability[] | null = null;
  @Input() testId = 'credit-policy-readiness';

  blockers(type: BlockerType): Blocker[] {
    return (this.readiness?.blockers || []).filter((blocker) => blocker.type === type);
  }
  get unsupported(): Capability[] {
    return (this.capabilities || []).filter((capability) => !capability.nativeExecutionSupported);
  }
  /** `CHARGE_INACTIVE:NOTARY` reads as the translated title plus the affected reference. */
  title(blocker: Blocker): string {
    const [
      code,
      ...qualifier
    ] = blocker.code.split(':');
    const title = translatedCode(this.translate, 'creditProductPolicy.blockers.' + code, code);
    return qualifier.length ? `${title} (${qualifier.join(':')})` : title;
  }
  section(blocker: Blocker): string {
    const section = sectionOf(blocker.field);
    return section ? 'creditProductPolicy.sections.' + section : '';
  }
  feature(capability: Capability): string {
    return translatedCode(this.translate, 'creditProductPolicy.capabilities.' + capability.feature, capability.feature);
  }
}
