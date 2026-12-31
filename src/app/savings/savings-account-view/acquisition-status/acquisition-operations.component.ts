/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { HasPermissionDirective } from 'app/directives/has-permission/has-permission.directive';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type { AcquisitionOperations, AcquisitionTransaction } from '../../models/acquisition-board.model';
import { CHANNEL_LABELS, money } from './acquisition-labels';
import { AcquisitionMomentPipe } from './acquisition-moment.pipe';

function transactionView(transaction: AcquisitionTransaction, operations: AcquisitionOperations) {
  const deposit = transaction.type === 'DEPOSIT';
  const { transactionId } = transaction;
  return {
    ...transaction,
    deposit,
    label: deposit
      ? operations.firstDeposit?.transactionId === transactionId
        ? extract('acquisition.journeyStages.DEPOSIT')
        : extract('acquisition.stages.DEPOSIT')
      : operations.firstWithdrawal?.transactionId === transactionId
        ? extract('acquisition.operations.firstWithdrawal')
        : extract('acquisition.stages.WITHDRAWAL'),
    channelLabel: transaction.channel ? CHANNEL_LABELS[transaction.channel] : null,
    place: [
      transaction.teller,
      transaction.cashier,
      transaction.branch
    ].filter(Boolean),
    amountLabel: `${deposit ? '+' : '−'} ${money(transaction.amount, operations.currencyCode)}`,
    balanceLabel: money(transaction.runningBalance, operations.currencyCode)
  };
}

/** The posted deposits and withdrawals of the account, as Mifos X records them. */
@Component({
  selector: 'mifosx-acquisition-operations',
  templateUrl: './acquisition-operations.component.html',
  styleUrls: [
    './acquisition-panel.scss',
    './acquisition-operations.component.scss'
  ],
  imports: [
    AcquisitionMomentPipe,
    HasPermissionDirective,
    MatCard,
    MatCardContent,
    MatIcon,
    RouterLink,
    TranslatePipe
  ],
  providers: [
    DateFormatPipe,
    DatetimeFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AcquisitionOperationsComponent {
  readonly operations = input.required<AcquisitionOperations>();

  protected readonly transactions = computed(() =>
    (this.operations().recent ?? []).map((transaction) => transactionView(transaction, this.operations()))
  );
  protected readonly totals = computed(() => {
    const { currencyCode, totalDeposits, totalWithdrawals } = this.operations();
    return { deposits: money(totalDeposits, currencyCode), withdrawals: money(totalWithdrawals, currencyCode) };
  });
}
