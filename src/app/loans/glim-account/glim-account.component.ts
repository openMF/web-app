/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgClass } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';

/** rxjs Imports */
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

/** Custom Imports */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { StatusLabelPipe } from 'app/pipes/status-label.pipe';
import { StatusLookupPipe } from 'app/pipes/status-lookup.pipe';
import { warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { GlimAccountActionComponent } from './glim-account-action/glim-account-action.component';
import { GlimAccount, GlimActionOutcome, GlimCommand, membersFor } from './glim-account.model';
import { GlimAccountService } from './glim-account.service';
import { HasRunningCommand } from './stay-while-submitting.guard';

/** A group action offered on the page. */
interface GlimAction {
  command: GlimCommand;
  label: string;
  permission: string;
}

/** Group actions in the order a loan goes through them. */
const GLIM_ACTIONS: GlimAction[] = [
  { command: 'approve', label: 'labels.menus.Approve', permission: 'APPROVE_GLIMLOAN' },
  { command: 'reject', label: 'labels.menus.Reject', permission: 'REJECT_GLIMLOAN' },
  { command: 'disburse', label: 'labels.menus.Disburse', permission: 'DISBURSE_GLIMLOAN' },
  { command: 'undoapproval', label: 'labels.menus.Undo Approval', permission: 'UNDOAPPROVAL_GLIMLOAN' },
  { command: 'glimrepayment', label: 'labels.menus.Make Repayment', permission: 'REPAYMENT_GLIMLOAN' },
  { command: 'undodisbursal', label: 'labels.menus.Undo Disbursal', permission: 'UNDODISBURSAL_GLIMLOAN' }
];

/**
 * GLIM account: the loans of a group's members, with the actions that run on the whole group.
 */
@Component({
  selector: 'mifosx-glim-account',
  templateUrl: './glim-account.component.html',
  styleUrls: ['./glim-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    NgClass,
    FormatNumberPipe,
    StatusLookupPipe,
    StatusLabelPipe,
    GlimAccountActionComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GlimAccountComponent implements HasRunningCommand {
  private route = inject(ActivatedRoute);
  private glimAccountService = inject(GlimAccountService);
  private authenticationService = inject(AuthenticationService);
  private destroyRef = inject(DestroyRef);
  /** Read that is refreshing the account shown. */
  private reloading?: Subscription;

  /** Columns of the member loans table. */
  displayedColumns: string[] = [
    'clientName',
    'loanAccountNumber',
    'clientPrincipalLoan',
    'loanBalance',
    'amountPaid',
    'status',
    'actions'
  ];

  /** Form of the group action that is open. */
  private readonly actionForm = viewChild(GlimAccountActionComponent);

  readonly account = signal<GlimAccount | null>(null);
  /** Group action whose form is open. */
  readonly activeCommand = signal<GlimCommand | null>(null);
  /** True while the account is read again. */
  readonly isLoading = signal(false);
  /** True once maker-checker holds an action. The loans stay as they are, so no other action is offered. */
  readonly awaitingApproval = signal(false);
  /** Why the loans shown can't be trusted, as a translation key. No action is offered until they are read again. */
  readonly staleReason = signal<string | null>(null);

  /**
   * Principal, outstanding balance and amount paid of the whole group. The principal is added up too, because
   * Fineract keeps the approved total on the GLIM account after the approval is undone.
   */
  readonly totals = computed(() => {
    const members = this.account()?.members ?? [];
    const decimals = this.account()?.currency?.decimalPlaces ?? 2;
    const sum = (values: (number | undefined)[]) =>
      Number(values.reduce<number>((total, value) => total + (value ?? 0), 0).toFixed(decimals));
    return {
      principal: sum(members.map((member) => member.principal)),
      loanBalance: sum(members.map((member) => member.loanBalance)),
      amountPaid: sum(members.map((member) => member.amountPaid))
    };
  });

  /** Whether an action can start: nothing else is running, waiting for approval or uncertain. */
  readonly canAct = computed(
    () => !this.activeCommand() && !this.isLoading() && !this.awaitingApproval() && !this.staleReason()
  );

  /** Group actions the member loans are ready for. */
  readonly actions = computed(() => {
    const members = this.account()?.members ?? [];
    return GLIM_ACTIONS.filter(({ command }) => membersFor(command, members).length > 0);
  });

  /** True when the member loans are in different states, which keeps some group actions from being offered. */
  readonly hasMixedStatuses = computed(
    () => new Set((this.account()?.members ?? []).map((member) => member.status?.id)).size > 1
  );

  constructor() {
    // Signing out clears the credentials before it goes to the identity provider, which must not be interrupted.
    warnBeforeUnload({
      hasUnsavedChanges: () => this.isCommandRunning() && !!this.authenticationService.getCredentials()
    });
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { glimData: GlimAccount }) => {
      // The page is kept when the route goes to another GLIM account; a late answer must not bring the old one back.
      this.reloading?.unsubscribe();
      this.account.set(data.glimData);
      this.activeCommand.set(null);
      this.awaitingApproval.set(false);
      this.staleReason.set(data.glimData?.incomplete ? 'creditPayment.errors.loanDetails' : null);
    });
  }

  /** Whether a group action was sent and not answered yet. */
  isCommandRunning(): boolean {
    return !!this.actionForm()?.isSubmitting();
  }

  /**
   * Closes the form of a group action and shows what it changed.
   * @param {GlimActionOutcome} outcome How the action ended.
   */
  onActionCompleted(outcome: GlimActionOutcome) {
    this.activeCommand.set(null);
    switch (outcome) {
      case 'queued':
        this.awaitingApproval.set(true);
        break;
      case 'unknown':
        this.staleReason.set('labels.text.GLIM action may have been applied');
        break;
      case 'done':
        // Set first, so a failed reload leaves the old loans locked instead of offering the same action again.
        this.staleReason.set('labels.text.GLIM account not reloaded');
        this.reload();
        break;
    }
  }

  /** Reads the account again. */
  reload() {
    const { glimId, groupId } = this.account();
    this.isLoading.set(true);
    this.reloading = this.glimAccountService
      .getAccount(glimId, groupId)
      .pipe(
        finalize(() => this.isLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (account) => {
          if (account.incomplete) {
            return;
          }
          this.account.set(account);
          this.staleReason.set(null);
        },
        // The error handler already shows the error; the loans stay marked as stale.
        error: () => {}
      });
  }
}
