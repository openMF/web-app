/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { catchError, of } from 'rxjs';
import { InvestmentCodePipe } from '../investment-feedback.component';
import { InvestmentProductService } from '../investment-product.service';
import { InvestmentAccountState } from './investment-account.state';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';

@Component({
  selector: 'mifosx-investment-account-overview',
  imports: [
    RouterLink,
    TranslateModule,
    MatProgressSpinnerModule,
    InvestmentCodePipe,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-account-overview.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentAccountOverviewComponent {
  readonly state = inject(InvestmentAccountState);
  readonly productName = signal<string | null>(null);
  readonly application = computed(() => this.state.application().value!);
  readonly lineage = computed(() => this.state.renewal().value?.lineage ?? null);
  readonly capabilities = computed(() => {
    const capabilities = this.state.interest().value?.capabilities;
    return capabilities
      ? Object.entries(capabilities).map(
          ([
            key,
            supported
          ]) => ({ key, supported })
        )
      : [];
  });

  constructor() {
    const productId = this.application().request.productId;
    this.state
      .inScope(inject(InvestmentProductService).getNativeFixedDepositProducts())
      .pipe(catchError(() => of([])))
      .subscribe((products) => this.productName.set(products?.find((p) => p.id === productId)?.name ?? null));
  }
}
