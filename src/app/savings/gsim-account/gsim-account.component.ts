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
import { ActivatedRoute, Router } from '@angular/router';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTooltip } from '@angular/material/tooltip';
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
import { HasRunningCommand } from 'app/loans/glim-account/stay-while-submitting.guard';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { StatusLabelPipe } from 'app/pipes/status-label.pipe';
import { StatusLookupPipe } from 'app/pipes/status-lookup.pipe';
import { warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { GsimAccountActionComponent, GsimActionResult } from './gsim-account-action/gsim-account-action.component';
import {
  GsimAccount,
  GsimCommand,
  GsimMember,
  isApprovedOnly,
  membersFor,
  membersNotChanged
} from './gsim-account.model';
import { GsimAccountService } from './gsim-account.service';

/** A group action offered on the page. */
interface GsimAction {
  command: GsimCommand;
  label: string;
  permission: string;
}

/** Group actions in the order a savings account goes through them. */
const GSIM_ACTIONS: GsimAction[] = [
  { command: 'approve', label: 'labels.menus.Approve', permission: 'APPROVE_GSIMACCOUNT' },
  { command: 'reject', label: 'labels.menus.Reject', permission: 'REJECT_GSIMACCOUNT' },
  { command: 'activate', label: 'labels.menus.Activate', permission: 'ACTIVATE_GSIMACCOUNT' },
  { command: 'undoapproval', label: 'labels.menus.Undo Approval', permission: 'APPROVALUNDO_GSIMACCOUNT' },
  { command: 'gsimDeposit', label: 'labels.menus.Deposit', permission: 'DEPOSIT_GSIMACCOUNT' },
  { command: 'close', label: 'labels.menus.Close', permission: 'CLOSE_GSIMACCOUNT' }
];

/**
 * GSIM account: the savings accounts of a group's members, with the actions that run on the whole group.
 */
@Component({
  selector: 'mifosx-gsim-account',
  templateUrl: './gsim-account.component.html',
  styleUrls: ['./gsim-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatTooltip,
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
    GsimAccountActionComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GsimAccountComponent implements HasRunningCommand {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private gsimAccountService = inject(GsimAccountService);
  private authenticationService = inject(AuthenticationService);
  private destroyRef = inject(DestroyRef);

  /** Read that is refreshing the account shown. */
  private reloading?: Subscription;
  /** Group action still to be checked against the accounts, kept until they are read in full. */
  private pendingCheck?: { command: GsimCommand; before: GsimMember[]; deposits: Map<number, number> };

  /** Columns of the member accounts table. */
  displayedColumns: string[] = [
    'clientName',
    'savingsAccount',
    'balance',
    'status',
    'actions'
  ];

  /** Form of the group action that is open. */
  private readonly actionForm = viewChild(GsimAccountActionComponent);

  readonly account = signal<GsimAccount | null>(null);
  /** Group action whose form is open. */
  readonly activeCommand = signal<GsimCommand | null>(null);
  /** True while the account is read again. */
  readonly isLoading = signal(false);
  /** True once maker-checker holds an action. The accounts stay as they are, so no other action is offered. */
  readonly awaitingApproval = signal(false);
  /** Why the accounts shown can't be trusted, as a translation key. No action is offered until they are read again. */
  readonly staleReason = signal<string | null>(null);
  /** Member accounts the last group action did not change, read after it ran. */
  readonly notChanged = signal<GsimMember[]>([]);

  /** Balance of the whole group. */
  readonly totalBalance = computed(() => {
    const decimals = this.account()?.currency?.decimalPlaces ?? 2;
    const sum = (this.account()?.members ?? []).reduce((total, member) => total + (member.balance ?? 0), 0);
    return Number(sum.toFixed(decimals));
  });

  /** Whether an action can start: nothing else is running, waiting for approval or uncertain. */
  readonly canAct = computed(
    () => !this.activeCommand() && !this.isLoading() && !this.awaitingApproval() && !this.staleReason()
  );

  /** Group actions the member accounts are ready for. */
  readonly actions = computed(() => {
    const members = this.account()?.members ?? [];
    return GSIM_ACTIONS.filter(({ command }) => membersFor(command, members).length > 0);
  });

  /** True when the member accounts are in different states, which keeps some group actions from being offered. */
  readonly hasMixedStatuses = computed(
    () => new Set((this.account()?.members ?? []).map((member) => member.status?.id)).size > 1
  );

  readonly isApprovedOnly = isApprovedOnly;

  constructor() {
    // Signing out clears the credentials before it goes to the identity provider, which must not be interrupted.
    warnBeforeUnload({
      hasUnsavedChanges: () => this.isCommandRunning() && !!this.authenticationService.getCredentials()
    });
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { gsimData: GsimAccount }) => {
      // The page is kept when the route goes to another GSIM account; a late answer must not bring the old one back.
      this.reloading?.unsubscribe();
      this.pendingCheck = undefined;
      this.account.set(data.gsimData);
      this.activeCommand.set(null);
      this.awaitingApproval.set(false);
      this.notChanged.set([]);
      this.staleReason.set(data.gsimData?.incomplete ? 'labels.text.GSIM account not fully loaded' : null);
    });
  }

  /** Whether a group action was sent and not answered yet. */
  isCommandRunning(): boolean {
    return !!this.actionForm()?.isSubmitting();
  }

  /**
   * Closes the form of a group action and shows what it changed.
   * @param {GsimActionResult} result How the action ended and what it deposited.
   */
  onActionCompleted({ outcome, deposits }: GsimActionResult) {
    const command = this.activeCommand();
    this.activeCommand.set(null);
    switch (outcome) {
      case 'queued':
        this.awaitingApproval.set(true);
        break;
      case 'unknown':
        this.staleReason.set('labels.text.GSIM action may have been applied');
        break;
      case 'done':
        // Set first, so a failed reload leaves the old accounts locked instead of offering the same action again.
        this.staleReason.set('labels.text.GSIM account not reloaded');
        this.pendingCheck = { command, before: this.account().members, deposits };
        this.reload();
        break;
    }
  }

  /** Reads the account again, and tells which members the last group action did not change once it is read in full. */
  reload() {
    const before = this.account();
    this.isLoading.set(true);
    this.notChanged.set([]);
    this.reloading = this.gsimAccountService
      .getAccount(before.accountNo, before.groupId)
      .pipe(
        finalize(() => this.isLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (account) => {
          this.account.set(account);
          if (account.incomplete) {
            this.staleReason.set('labels.text.GSIM account not fully loaded');
            return;
          }
          this.staleReason.set(null);
          const check = this.pendingCheck;
          this.pendingCheck = undefined;
          if (check) {
            this.notChanged.set(membersNotChanged(check.command, check.before, account.members, check.deposits));
          }
        },
        // The error handler already shows the error; the accounts stay marked as stale.
        error: () => {}
      });
  }

  /**
   * Opens the transactions of an active member account, or the member's client page otherwise.
   * @param {GsimMember} member Member account.
   */
  onRowClick(member: GsimMember) {
    const { groupId } = this.account();
    // A member account that couldn't be read has no balance, and its transactions page would fail to read it too.
    if (member.status?.active && member.balance !== undefined) {
      // Savings accounts only have routes under a client, group or center
      this.router.navigate([
        '/groups',
        groupId,
        'savings-accounts',
        member.savingsId,
        'transactions'
      ]);
    } else if (member.clientId) {
      this.router.navigate([
        '/clients',
        member.clientId
      ]);
    } else {
      this.router.navigate([
        '/groups',
        groupId
      ]);
    }
  }

  /**
   * Opens an action of one member account.
   * @param {Event} event Click on the button, kept from opening the row.
   * @param {GsimMember} member Member account.
   * @param {string} action Name of the savings account action.
   */
  openMemberAction(event: Event, member: GsimMember, action: string) {
    event.stopPropagation();
    this.router.navigate([
      '/groups',
      this.account().groupId,
      'savings-accounts',
      member.savingsId,
      'actions',
      action
    ]);
  }
}
