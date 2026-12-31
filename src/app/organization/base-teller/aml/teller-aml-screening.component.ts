/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Input, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslateModule, _ as extract } from '@ngx-translate/core';
import { BehaviorSubject, catchError, concat, map, of, switchMap, timer } from 'rxjs';
import { TellerAmlEscalationDialogComponent } from './teller-aml-escalation-dialog.component';
import { TellerAmlScreening, TellerAmlService, TellerAmlTransaction } from './teller-aml.service';

type ScreeningState =
  | { state: 'idle' | 'loading' | 'unavailable' | 'permission' }
  | { state: 'result' | 'expired'; screening: TellerAmlScreening };

@Component({
  selector: 'mifosx-teller-aml-screening',
  templateUrl: './teller-aml-screening.component.html',
  styleUrl: './teller-aml-screening.component.scss',
  imports: [
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslateModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TellerAmlScreeningComponent {
  private readonly api = inject(TellerAmlService);
  private readonly dialog = inject(MatDialog);
  private readonly requests = new BehaviorSubject<TellerAmlTransaction | null>(null);
  private escalationDialog?: ReturnType<MatDialog['open']>;
  private scope = this.api.scope;
  private intent = '';
  readonly result = signal<ScreeningState>({ state: 'idle' });

  @Input() customer = '';
  @Input() account = '';
  readonly closed = output<void>();

  @Input({ required: true })
  set transaction(transaction: TellerAmlTransaction | null) {
    if (JSON.stringify(transaction) === JSON.stringify(this.requests.value) && this.scope === this.api.scope) return;
    this.escalationDialog?.close();
    this.scope = this.api.scope;
    this.intent = transaction
      ? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
      : '';
    this.requests.next(transaction);
  }

  get transaction() {
    return this.requests.value;
  }

  readonly decisionLabels = {
    ALLOW: extract('tellerAml.ALLOW'),
    ALERT: extract('tellerAml.ALERT'),
    BLOCK: extract('tellerAml.BLOCK'),
    REVIEW_REQUIRED: extract('tellerAml.REVIEW_REQUIRED'),
    UNAVAILABLE: extract('tellerAml.UNAVAILABLE')
  };

  readonly methodLabels = {
    CASH: extract('tellerAml.CASH'),
    CHECK: extract('tellerAml.CHECK')
  };

  readonly decisionIcons = {
    ALLOW: 'check_circle',
    ALERT: 'warning_amber',
    BLOCK: 'block',
    REVIEW_REQUIRED: 'pending_actions',
    UNAVAILABLE: 'gpp_maybe'
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.escalationDialog?.close());
    this.requests
      .pipe(
        switchMap((transaction) => {
          if (!transaction) return of<ScreeningState>({ state: 'idle' });
          if (!this.api.hasPermission('CREATE_BASE_TELLER_AML')) return of<ScreeningState>({ state: 'permission' });
          const scope = this.scope;
          return concat(
            of<ScreeningState>({ state: 'loading' }),
            this.api.screen(transaction, this.intent).pipe(
              switchMap((screening) => {
                if (scope !== this.api.scope) return of<ScreeningState>({ state: 'unavailable' });
                const remaining = Date.parse(screening.expiresAt ?? '') - Date.now();
                if (screening.decision !== 'ALLOW' && screening.decision !== 'ALERT') {
                  return of<ScreeningState>({ state: 'result', screening });
                }
                if (remaining <= 0) return of<ScreeningState>({ state: 'expired', screening });
                return concat(
                  of<ScreeningState>({ state: 'result', screening }),
                  timer(Math.min(remaining, 2_147_483_647)).pipe(
                    map((): ScreeningState => ({ state: 'expired', screening }))
                  )
                );
              }),
              catchError((error) =>
                of<ScreeningState>({ state: [
                    401,
                    403
                  ].includes(error?.status) ? 'permission' : 'unavailable' })
              )
            )
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((result) => this.result.set(result));
  }

  retry() {
    if (this.result().state === 'loading') return;
    if (this.scope !== this.api.scope) {
      this.transaction = null;
      return;
    }
    this.requests.next(this.transaction);
  }

  reasonKey(reason: string) {
    switch (reason) {
      case 'CONFIRMED_MATCH':
        return extract('tellerAml.confirmedMatch');
      case 'POSSIBLE_MATCH':
        return extract('tellerAml.possibleMatch');
      case 'PARTY_EVIDENCE_INCOMPLETE':
        return extract('tellerAml.partiesIncomplete');
      case 'SCREENED_CLEAR':
        return extract('tellerAml.clear');
      default:
        return extract('tellerAml.noClearance');
    }
  }

  openForm(screening: TellerAmlScreening) {
    if (this.scope !== this.api.scope || this.escalationDialog || !this.transaction) return;
    const dialog = this.dialog.open(TellerAmlEscalationDialogComponent, {
      width: '48rem',
      maxWidth: 'calc(100vw - 32px)',
      data: {
        reference: screening.correlationId,
        transaction: this.transaction,
        customer: this.customer,
        account: this.account
      }
    });
    this.escalationDialog = dialog;
    dialog.afterClosed().subscribe(() => (this.escalationDialog = undefined));
  }
}
