/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { YesnoPipe } from 'app/pipes/yesno.pipe';
import { smallestTransactionAmount } from 'app/savings/shared/smallest-transaction-amount';
import { currencyDigits, hasWithdrawalFee } from 'app/savings/shared/withdrawable-balance';
import { SettingsService } from 'app/settings/settings.service';
import { ExternalIdentifierComponent } from 'app/shared/external-identifier/external-identifier.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { BalanceStepsComponent } from './balance-steps/balance-steps.component';
import { FundsSplitComponent } from './funds-split/funds-split.component';
import {
  SavingsAccount,
  balanceSteps,
  checkWithdrawal,
  lockedUntil,
  savingsFunds,
  savingsStage,
  withdrawalBlock
} from './savings-funds';
import { WithdrawalCheckComponent } from './withdrawal-check/withdrawal-check.component';

/** What can be withdrawn from a savings account today, and how its balance was made. */
@Component({
  selector: 'mifosx-general-tab',
  templateUrl: './general-tab.component.html',
  styleUrls: ['./general-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    BalanceStepsComponent,
    CurrencyPipe,
    ExternalIdentifierComponent,
    FormatNumberPipe,
    FundsSplitComponent,
    WithdrawalCheckComponent,
    YesnoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GeneralTabComponent {
  /** Route of the account page, which has the data and the actions. */
  private readonly accountRoute = inject(ActivatedRoute).parent.parent;
  private readonly router = inject(Router);
  private readonly settingsService = inject(SettingsService);

  readonly account = toSignal(
    this.accountRoute.data.pipe(map((data) => data['savingsAccountData'] as SavingsAccount)),
    {
      requireSync: true
    }
  );

  readonly currencyCode = computed(() => this.account().currency.code);
  readonly digits = computed(() => currencyDigits(this.account().currency));
  readonly least = computed(() => smallestTransactionAmount(this.account().currency));
  readonly stage = computed(() => savingsStage(this.account().status));
  readonly isPlanned = computed(() => this.stage() === 'pending' || this.stage() === 'approved');
  readonly funds = computed(() => savingsFunds(this.account()));
  readonly block = computed(() => withdrawalBlock(this.account(), this.settingsService.businessDate));
  readonly lockedUntil = computed(() => lockedUntil(this.account()));
  readonly hasFee = computed(() => hasWithdrawalFee(this.account()));
  readonly chart = computed(() => balanceSteps(this.account()));

  /** Amount as entered in the check. Starts empty again when the router shows another account. */
  readonly amount = linkedSignal<SavingsAccount, number | null>({ source: this.account, computation: () => null });
  readonly check = computed(() => {
    const amount = this.amount() ?? 0;
    return checkWithdrawal(this.account(), this.funds(), amount >= this.least() ? amount : 0);
  });
  readonly leaving = computed(() => {
    const { amount, fee, overdraftFee, overBy } = this.check();
    return amount > 0 && !overBy ? amount + fee + overdraftFee : 0;
  });

  /** Opens the action page the same way as the account menu does. */
  openAction(name: string): void {
    this.router.navigate([`actions/${name}`], { relativeTo: this.accountRoute });
  }
}
