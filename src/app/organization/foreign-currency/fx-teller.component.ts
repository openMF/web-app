/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { _ as extract } from '@ngx-translate/core';
import { finalize, Subscription } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ConfigurationLink } from '../base-teller/workspace/teller-configuration-links';
import { hasFxPermission } from './foreign-currency.guard';
import { FxOperation, FxTellerContext } from './foreign-currency.models';
import { ForeignCurrencyService } from './foreign-currency.service';
import { FX_RATE_DECIMALS, FxAmountPipe } from './fx-amount.pipe';
import { FxTradeError, fxTradeError } from './fx-trade-error';
import { FxTradeExecutionService } from './fx-trade-execution.service';
import { FxTradeReceiptComponent } from './fx-trade-receipt.component';
import { FxTradeComponent } from './fx-trade.component';
import { FxTrade } from './fx-trade.models';

/** What the teller has to know about the rates of the session. Nothing is shown while they are current. */
const ACTIVATION_NOTICES: Readonly<Record<string, string>> = {
  RESTART_REQUIRED: extract('fx.trade.restartRequired'),
  NOT_ACTIVATED: extract('fx.trade.errors.sessionRestart'),
  NO_SESSION: extract('fx.trade.errors.sessionRestart'),
  SESSION_EXPIRED: extract('fx.trade.errors.sessionRestart'),
  NO_PUBLISHED_RATE: extract('fx.trade.errors.rateNotPublished'),
  NOT_CONFIGURED: extract('fx.trade.errors.policy')
};
/** Codes this version can explain. An unknown one is shown as is rather than hidden. */
const BLOCKERS = new Set([
  'FX_EXECUTION_POLICY_REQUIRED',
  'FX_ACCOUNTING_NOT_CONFIGURED',
  'FX_RATE_NOT_ACTIVATED',
  'FX_DRAWER_NOT_OPENED',
  'FX_TRADE_PERMISSION_REQUIRED',
  'AML_POSTING_UNAVAILABLE',
  'NATIONAL_CURRENCY_NOT_VERIFIED',
  'RATE_CONVENTION_NOT_APPROVED',
  'BRANCH_POINTS_FORMULA_NOT_APPROVED',
  'FX_ROUNDING_AND_LIMITS_NOT_APPROVED',
  'RATE_ACTIVATION_AND_REAUTH_POLICY_NOT_APPROVED',
  'CUSTOMER_IDENTIFICATION_POLICY_NOT_APPROVED',
  'FX_ACCOUNTING_AND_ATOMIC_EXECUTION_NOT_VERIFIED'
]);

/** Entry to the purchase and sale of foreign currency for the signed-in teller. */
@Component({
  selector: 'mifosx-fx-teller',
  templateUrl: './fx-teller.component.html',
  styleUrls: ['./fx-teller.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatProgressBar,
    FxAmountPipe,
    FxTradeComponent,
    FxTradeReceiptComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FxTellerComponent implements OnInit {
  private readonly api = inject(ForeignCurrencyService);
  private readonly auth = inject(AuthenticationService);
  private readonly execution = inject(FxTradeExecutionService);
  private readonly destroyRef = inject(DestroyRef);
  private contextRequest?: Subscription;

  readonly context = signal<FxTellerContext | null>(null);
  readonly loading = signal(false);
  readonly error = signal<FxTradeError | null>(null);
  readonly operation = signal<FxOperation | null>(null);
  readonly rateDecimals = FX_RATE_DECIMALS;

  /** An execution whose result was still open when this page was last left. */
  readonly recovery = signal<'none' | 'checking' | 'unknown' | 'not-executed'>('none');
  readonly recovered = signal<FxTrade | null>(null);

  readonly options = computed(() => {
    const activation = this.context()?.rateActivation;
    return [
      {
        operation: 'SALE' as const,
        icon: 'north',
        title: extract('fx.trade.saleTitle'),
        description: extract('fx.trade.saleDescription'),
        rateLabel: extract('fx.trade.saleRate'),
        rate: activation?.activeSaleRate
      },
      {
        operation: 'PURCHASE' as const,
        icon: 'south',
        title: extract('fx.trade.purchaseTitle'),
        description: extract('fx.trade.purchaseDescription'),
        rateLabel: extract('fx.trade.purchaseRate'),
        rate: activation?.activePurchaseRate
      }
    ];
  });
  readonly activationNotice = computed(() => ACTIVATION_NOTICES[this.context()?.rateActivation?.status ?? ''] ?? null);
  readonly blockers = computed(() =>
    (this.context()?.capabilities.blockers ?? []).map((code) => (BLOCKERS.has(code) ? 'fx.blockers.' + code : code))
  );
  /** An older backend reports no activated rate and never executes. */
  readonly executable = computed(() => {
    const context = this.context();
    return !!context?.capabilities.executionEnabled && !!context.rateActivation && !!context.nationalCurrency;
  });

  ngOnInit(): void {
    this.reload();
    this.recover();
  }

  /** Keeps what is on screen until the answer arrives, because a trade may be in progress. */
  reload(): void {
    this.contextRequest?.unsubscribe();
    this.loading.set(true);
    this.contextRequest = this.api
      .getTellerContext()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false))
      )
      .subscribe({
        next: (context) => {
          this.context.set(context);
          this.error.set(null);
        },
        error: (error) => {
          this.error.set(fxTradeError(error));
          if (!this.operation()) this.context.set(null);
        }
      });
  }

  /** Mirrors the backend: the permission of the operation and the native permission to read clients. */
  permitted(operation: FxOperation): boolean {
    const permission = 'CREATE_BASE_TELLER_FX_' + operation;
    const granted = this.auth.getCredentials()?.permissions ?? [];
    return (
      hasFxPermission(granted, permission) &&
      !!this.context()?.permissions.includes(permission) &&
      (hasFxPermission(granted, 'READ_CLIENT') || granted.includes('ALL_FUNCTIONS_READ'))
    );
  }

  canStart({ operation, rate }: { operation: FxOperation; rate?: unknown }): boolean {
    return (
      this.executable() &&
      !!rate &&
      this.permitted(operation) &&
      this.recovery() !== 'checking' &&
      this.recovery() !== 'unknown'
    );
  }

  start(option: { operation: FxOperation; rate?: unknown }): void {
    if (this.canStart(option)) {
      this.recovery.set('none');
      this.operation.set(option.operation);
    }
  }

  close(): void {
    this.operation.set(null);
    this.recovered.set(null);
    this.reload();
    // The confirmation may have been left by the browser's own navigation while its result was still open.
    this.recover();
  }

  allowedLink(link: ConfigurationLink | undefined): ConfigurationLink | null {
    return link?.allowed(this.auth.getCredentials()?.permissions ?? []) ? link : null;
  }

  /** Finds out what became of an execution that was interrupted by a reload. Nothing is ever sent again from here. */
  recover(): void {
    const pending = this.execution.pending;
    if (!pending) return;
    this.recovery.set('checking');
    this.execution
      .resolve(pending)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((outcome) => {
        if (outcome.kind === 'completed') {
          this.recovery.set('none');
          this.recovered.set(outcome.trade);
        } else {
          this.recovery.set(outcome.kind === 'unknown' ? 'unknown' : 'not-executed');
        }
      });
  }
}
