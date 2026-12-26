/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { ServicingMoneyPipe } from '../investment-management/investment-management.shared';
import { InvestmentPage } from './investment-contracting.models';
import { InvestmentContractingService } from './investment-contracting.service';

/** Applications of this customer that are not opened yet, as the backend lists them. */
@Component({
  selector: 'mifosx-investment-unfinished',
  imports: [
    MatButtonModule,
    MatCardModule,
    RouterLink,
    TranslateModule,
    InvestmentFeedbackComponent,
    ServicingMoneyPipe
  ],
  styleUrl: './investment-contracting-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <mifosx-investment-feedback [error]="error()" />
      <button mat-stroked-button type="button" (click)="load(clientId())">
        {{ 'labels.buttons.Retry' | translate }}
      </button>
    }
    @if (page(); as list) {
      @if (list.pageItems.length) {
        <mat-card appearance="outlined">
          <mat-card-header>
            <h2 mat-card-title>{{ 'Investment.contracting.unfinished' | translate }}</h2>
          </mat-card-header>
          <mat-card-content>
            <ul class="unfinished">
              @for (item of list.pageItems; track item.applicationId) {
                <li>
                  <span>
                    <strong>{{ item.productName }}</strong> ·
                    {{ item.principal | servicingMoney: item.currencyCode : item.currencyDigits }} ·
                    {{ 'Investment.simulator.days' | translate: { days: item.termDays } }} ·
                    {{ 'Investment.contracting.status.' + item.applicationStatus | translate }}
                    <code>{{ item.applicationId }}</code>
                  </span>
                  <a
                    mat-stroked-button
                    [routerLink]="['/clients', clientId(), 'investment-contracting', item.applicationId]"
                    [attr.aria-label]="
                      'Investment.contracting.continueLabel' | translate: { reference: item.applicationId }
                    "
                  >
                    {{
                      (item.applicationStatus === 'DRAFT'
                        ? 'Investment.contracting.resume'
                        : 'Investment.contracting.review'
                      ) | translate
                    }}
                  </a>
                </li>
              }
            </ul>
            @if (list.totalFilteredRecords > list.pageItems.length) {
              <a mat-button [routerLink]="['/clients', clientId(), 'investments']">
                {{ 'Investment.contracting.viewAll' | translate: { count: list.totalFilteredRecords } }}
              </a>
            }
          </mat-card-content>
        </mat-card>
      }
    }
  `
})
export class InvestmentUnfinishedComponent {
  private readonly api = inject(InvestmentContractingService);
  readonly clientId = input.required<number>();
  readonly page = signal<InvestmentPage | null>(null);
  readonly error = signal('');
  private request?: Subscription;

  constructor() {
    effect((onCleanup) => {
      this.load(this.clientId());
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  load(clientId: number): void {
    this.request?.unsubscribe();
    this.page.set(null);
    this.error.set('');
    this.request = this.api
      .list({ clientId, status: [
          'DRAFT',
          'PENDING_AUTHORIZATION'
        ], limit: 5 })
      .subscribe({
        next: (page) => this.page.set(page),
        error: (error) => this.error.set(investmentError(error))
      });
  }
}
