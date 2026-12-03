/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslateModule } from '@ngx-translate/core';
import { InvestmentAccountState } from './investment-account.state';
import { SERVICING_PERMISSIONS } from './investment-management.service';
import {
  ServicingBlockersComponent,
  ServicingCodePipe,
  ServicingEvidenceStateComponent,
  ServicingMoneyPipe,
  ServicingStatusComponent
} from './investment-management.shared';
import { AccountingAssessment, TaxAssessment } from './investment-servicing.models';
import { servicingRead } from './investment-servicing-read';

@Component({
  selector: 'mifosx-investment-financial-report',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslateModule,
    ServicingBlockersComponent,
    ServicingCodePipe,
    ServicingEvidenceStateComponent,
    ServicingMoneyPipe,
    ServicingStatusComponent
  ],
  templateUrl: './investment-financial-report.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentFinancialReportComponent {
  readonly state = inject(InvestmentAccountState);
  readonly permissions = SERVICING_PERMISSIONS;
  readonly tax = servicingRead<TaxAssessment>();
  readonly accounting = servicingRead<AccountingAssessment>();
  readonly accountCurrency = computed(() => this.state.application().value?.currencyCode);
  readonly canReadTax = this.state.can('tax');
  readonly dates;

  constructor() {
    const fb = inject(FormBuilder);
    const date = [
      Validators.required,
      Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)
    ];
    this.dates = fb.nonNullable.group(
      { from: [
          '',
          date
        ], through: [
          '',
          date
        ] },
      {
        validators: (group) => (group.value.from > group.value.through ? { dateOrder: true } : null)
      }
    );
    effect(() => {
      this.state.epoch();
      const id = this.state.verifiedId();
      untracked(() => {
        this.tax.clear();
        if (id) this.loadAccounting();
      });
    });
  }

  loadAccounting(): void {
    const id = this.state.verifiedId();
    if (id)
      this.accounting.load(this.state.can('accounting'), () =>
        this.state.inScope(this.state.api.accountingAssessment(id))
      );
  }

  assessTax(): void {
    const id = this.state.verifiedId();
    if (!id || this.dates.invalid || this.tax.result().loading) return;
    const { from, through } = this.dates.getRawValue();
    this.tax.load(this.canReadTax, () => this.state.inScope(this.state.api.taxAssessment(id, from, through)));
  }
}
