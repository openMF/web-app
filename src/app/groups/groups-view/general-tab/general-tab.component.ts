/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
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
import { MatTooltip } from '@angular/material/tooltip';
import { StatusLookupPipe } from '../../../pipes/status-lookup.pipe';
import { StatusLabelPipe } from '../../../pipes/status-label.pipe';
import { AccountsFilterPipe } from '../../../pipes/accounts-filter.pipe';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { GroupsService } from '../../groups.service';

/** The fields of a group's client member that a JLG loan application needs. */
export interface JlgLoanMember {
  /** Client id of the member. */
  id: number;
  /** Whether the client is active. */
  active: boolean;
}

/** One table of deposit accounts on the page. */
export interface DepositAccountsTable {
  /** Deposit type of the accounts, as the server names it. */
  depositType: string;
  /** Name the accounts filter has for the deposit type. */
  accountsFilter: string;
  heading: string;
  productHeading: string;
  /** Path of the deposit accounts under the group. */
  path: string;
  /** End of the permission names of the actions, e.g. APPROVE_FIXEDDEPOSITACCOUNT. */
  permissionEntity: string;
  /** Whether staff can make deposits into an active account. */
  takesDeposits: boolean;
  /** Whether the closed accounts are shown and not the open ones. */
  showClosed: boolean;
}

/**
 * Groups View General Tab Component.
 */
@Component({
  selector: 'mifosx-general-tab',
  templateUrl: './general-tab.component.html',
  styleUrls: ['./general-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    NgClass,
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    StatusLookupPipe,
    StatusLabelPipe,
    AccountsFilterPipe,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GeneralTabComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private groupsService = inject(GroupsService);

  /** Group's all accounts data */
  groupAccountData: any;
  /** Group's loan accounts data */
  loanAccounts: any;
  /** Group's savings accounts data */
  savingAccounts: any;
  /** GSIM Accounts */
  gsimAccounts: any;
  /** GLIM Accounts */
  glimAccounts: any;
  /** Group Summary */
  groupSummary: any;
  /** Group data from the parent route (timeline, roles, members). */
  groupViewData: any;
  /** Group's Client Members */
  groupClientMembers: any;
  /** Fixed and recurring deposits, which have their own account pages. */
  depositTables: DepositAccountsTable[] = [
    {
      depositType: 'Fixed Deposit',
      accountsFilter: 'isFixed',
      heading: 'labels.heading.Fixed Deposit Accounts',
      productHeading: 'labels.inputs.Fixed Deposit',
      path: 'fixed-deposits-accounts',
      permissionEntity: 'FIXEDDEPOSITACCOUNT',
      takesDeposits: false,
      showClosed: false
    },
    {
      depositType: 'Recurring Deposit',
      accountsFilter: 'isRecurring',
      heading: 'labels.heading.Recurring Deposit Accounts',
      productHeading: 'labels.inputs.Recurring Deposit',
      path: 'recurring-deposits-accounts',
      permissionEntity: 'RECURRINGDEPOSITACCOUNT',
      takesDeposits: true,
      showClosed: false
    }
  ];
  /** Columns to be displayed for open deposit accounts tables */
  openDepositsColumns: string[] = [
    'Account No',
    'Deposit Account',
    'Last Active',
    'Balance',
    'Actions'
  ];
  /** Columns to be displayed for closed deposit accounts tables */
  closedDepositsColumns: string[] = [
    'Account No',
    'Deposit Account',
    'Closed Date'
  ];
  /** Columns to be Displayed for client members table */
  clientMemberColumns: string[] = [
    'Name',
    'Account No',
    'Office',
    'JLG Loan Application'
  ];
  /** Columns to be displayed for open loan accounts table */
  openLoansColumns: string[] = [
    'Account No',
    'Loan Account',
    'Original Loan',
    'Loan Balance',
    'Amount Paid',
    'Type',
    'Actions'
  ];
  /** Columns to be displayed for closed loan accounts table */
  closedLoansColumns: string[] = [
    'Account No',
    'Loan Account',
    'Original Loan',
    'Loan Balance',
    'Amount Paid',
    'Type',
    'Closed Date'
  ];
  /** Columns to be displayed for open savings accounts table */
  openSavingsColumns: string[] = [
    'Account No',
    'Saving Account',
    'Last Active',
    'Balance',
    'Actions'
  ];
  /** Columns to be displayed for closed accounts table */
  closedSavingsColumns: string[] = [
    'Account No',
    'Saving Account',
    'Closed Date'
  ];
  /** Columns to be displayed for GSIM Accounts Table */
  gsimAccountsColumns: string[] = [
    'GSIM Id',
    'Account Number',
    'Product',
    'Balance',
    'Status'
  ];
  /** Columns to be displayed for GLIM Accounts Table */
  glimAccountsColumns: string[] = [
    'GLIM Id',
    'Account Number',
    'Product',
    'Original Loan',
    'Status'
  ];
  /** Boolean for toggling loan accounts table */
  showClosedLoanAccounts = false;
  /** Boolean for toggling savings accounts table */
  showClosedSavingAccounts = false;

  constructor() {
    this.route.data.subscribe(
      (data: { groupAccountsData: any; groupClientMembers: any; groupSummary: any; glimData: any; gsimData: any }) => {
        this.glimAccounts = data.glimData;
        this.gsimAccounts = data.gsimData;
        this.groupAccountData = data.groupAccountsData;
        this.savingAccounts = data.groupAccountsData.savingsAccounts;
        this.loanAccounts = data.groupAccountsData.loanAccounts;
        this.groupSummary = data.groupSummary[0];
      }
    );
    this.route.parent.data.subscribe((data: { groupViewData: any }) => {
      this.groupViewData = data.groupViewData;
      this.groupClientMembers = data.groupViewData.clientMembers;
    });
  }

  /** Group role flagged as Leader, if one is assigned. */
  get groupLeader(): any {
    return this.groupViewData?.groupRoles?.find((groupRole: any) => groupRole.role?.name === 'Leader');
  }

  get activeMembersCount(): number {
    return this.groupViewData?.activeClientMembers?.length ?? 0;
  }

  get totalMembersCount(): number {
    return this.groupViewData?.clientMembers?.length ?? 0;
  }

  /**
   * Refreshes group account data from backend (for GSIM/GLIM status/balance update)
   */
  refreshAccounts(groupId: string) {
    this.groupsService.getGroupAccountsData(groupId).subscribe((data: any) => {
      this.groupAccountData = data;
      this.savingAccounts = data.savingsAccounts;
      this.loanAccounts = data.loanAccounts;
      // If GSIM/GLIM data is separate, fetch and update here as well
    });
  }

  /**
   * Toggles loan accounts table.
   */
  toggleLoanAccountsOverview() {
    this.showClosedLoanAccounts = !this.showClosedLoanAccounts;
  }

  /**
   * Toggles savings account table.
   */
  toggleSavingAccountsOverview() {
    this.showClosedSavingAccounts = !this.showClosedSavingAccounts;
  }

  /**
   * Whether the group has an account of the deposit type. The server sends savings and deposits in one list.
   * @param depositType Deposit type, as the server names it
   */
  hasAccounts(depositType: string): boolean {
    return !!this.savingAccounts?.some((account: any) => account.depositType?.value === depositType);
  }

  /**
   * Stops the propagation to view pages.
   * @param $event Mouse Event
   */
  routeEdit($event: MouseEvent) {
    $event.stopPropagation();
  }

  /**
   * Whether a JLG loan application can be started for the member: Fineract needs an active group and an active client.
   * @param member Group client member
   */
  canApplyForJlgLoan(member: JlgLoanMember): boolean {
    return !!this.groupViewData?.active && !!member?.active;
  }

  /**
   * Opens the loan application for a JLG loan to one member of the group.
   * @param member Group client member
   * @param $event Mouse Event
   */
  applyForJlgLoan(member: JlgLoanMember, $event: MouseEvent) {
    $event.stopPropagation();
    this.router.navigate(
      [
        '../loans-accounts',
        'create'
      ],
      { relativeTo: this.route, queryParams: { clientId: member.id } }
    );
  }
}
