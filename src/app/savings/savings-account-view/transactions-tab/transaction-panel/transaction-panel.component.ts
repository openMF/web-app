/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  viewChild
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { of } from 'rxjs';
import { catchError, distinctUntilChanged, map, startWith, switchMap } from 'rxjs/operators';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ExternalIdentifierComponent } from 'app/shared/external-identifier/external-identifier.component';
import { SavingsAccountTransaction } from 'app/savings/models/savings-account-transaction.model';
import { SavingsService } from 'app/savings/savings.service';
import { balanceBefore, flowOf } from '../statement';

/** Fields that only the request for a single transaction returns. */
interface TransactionExtras {
  note?: string;
  paymentDetailData?: {
    paymentType?: { name?: string };
    accountNumber?: string;
    checkNumber?: string;
    routingCode?: string;
    receiptNumber?: string;
    bankNumber?: string;
  };
}

/** One transaction in full, beside the statement. The actions are passed in as content. */
@Component({
  selector: 'mifosx-transaction-panel',
  templateUrl: './transaction-panel.component.html',
  styleUrls: ['./transaction-panel.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIconButton,
    MatTooltip,
    FaIconComponent,
    ExternalIdentifierComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionPanelComponent {
  private savingsService = inject(SavingsService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly accountId = input.required<string>();
  readonly transaction = input.required<SavingsAccountTransaction>();
  readonly currencyCode = input('USD');
  readonly closed = output<void>();

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  readonly flow = computed(() => flowOf(this.transaction()));
  readonly before = computed(() => balanceBefore(this.transaction()));

  private readonly transactionId = computed(() => this.transaction().id);
  private readonly extras = toSignal(
    toObservable(this.transactionId).pipe(
      distinctUntilChanged(),
      switchMap((id) =>
        this.savingsService.getSavingsAccountTransaction(this.accountId(), String(id), true).pipe(
          map((extras: TransactionExtras | null) => extras),
          // The payment details are left out. Everything else is already known from the list.
          catchError(() => of(null)),
          startWith(null)
        )
      )
    ),
    { initialValue: null }
  );

  readonly note = computed(() => this.extras()?.note);

  readonly payment = computed(() => {
    const payment = this.extras()?.paymentDetailData;
    return [
      { labelKey: 'labels.inputs.Payment Type', value: payment?.paymentType?.name },
      { labelKey: 'labels.inputs.Account Number', value: payment?.accountNumber },
      { labelKey: 'labels.inputs.Cheque Number', value: payment?.checkNumber },
      { labelKey: 'labels.inputs.Routing Code', value: payment?.routingCode },
      { labelKey: 'labels.inputs.Receipt Number', value: payment?.receiptNumber },
      { labelKey: 'labels.inputs.Bank Number', value: payment?.bankNumber }
    ].filter(({ value }) => !!value);
  });

  constructor() {
    // On narrow screens the details are above the list, out of sight of a row further down.
    afterRenderEffect(() => {
      this.transactionId();
      this.host.nativeElement.scrollIntoView?.({ block: 'nearest' });
    });
  }

  /** Moves the focus into the details, so the keyboard goes on from there. */
  focus(): void {
    this.panel().nativeElement.focus({ preventScroll: true });
  }
}
