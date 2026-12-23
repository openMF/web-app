/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Recurring Deposits Account Buttons Configuration */
export class RecurringDepositsButtonsConfiguration {
  optionArray: {
    name: string;
    icon?: string;
    taskPermissionName: string;
  }[];

  buttonsArray: {
    name: string;
    icon: string;
    taskPermissionName: string;
  }[];

  /**
   * Permissions of the options, so the More menu can be hidden when the user has none of them.
   * It is a stored array and not a getter, because a new array on every check would make the
   * directive rebuild the menu entry.
   */
  optionPermissions: string[] = [];

  constructor(status: string) {
    this.setOptions(status);
    this.setButtons(status);
  }

  get singleButtons() {
    return this.buttonsArray;
  }

  get options() {
    return this.optionArray;
  }

  setButtons(status: string) {
    switch (status) {
      case 'Active':
        this.buttonsArray = [
          {
            name: 'Deposit',
            icon: 'fa fa-arrow-up',
            taskPermissionName: 'DEPOSIT_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Withdrawal',
            icon: 'fa fa-arrow-down',
            taskPermissionName: 'WITHDRAWAL_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Premature Close',
            icon: 'fa fa-arrow-left',
            taskPermissionName: 'PREMATURECLOSE_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Calculate Interest',
            icon: 'fa fa-calculator',
            taskPermissionName: 'CALCULATEINTEREST_RECURRINGDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.buttonsArray = [
          {
            name: 'Modify Application',
            icon: 'fa fa-edit',
            taskPermissionName: 'UPDATE_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Approve',
            icon: 'fa fa-check',
            taskPermissionName: 'APPROVE_RECURRINGDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Approved':
        this.buttonsArray = [
          {
            name: 'Undo Approval',
            icon: 'fa fa-undo',
            taskPermissionName: 'APPROVALUNDO_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Activate',
            icon: 'fa fa-check',
            taskPermissionName: 'ACTIVATE_RECURRINGDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Matured':
        this.buttonsArray = [
          {
            name: 'Close',
            icon: 'fa fa-arrow-right',
            taskPermissionName: 'CLOSE_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Calculate Interest',
            icon: 'fa fa-calculator',
            taskPermissionName: 'CALCULATEINTEREST_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Post Interest',
            icon: 'fa fa-money',
            taskPermissionName: 'POSTINTEREST_RECURRINGDEPOSITACCOUNT'
          }
        ];
        break;
      default:
        this.buttonsArray = [];
    }
  }

  setOptions(status: string) {
    switch (status) {
      case 'Active':
        this.optionArray = [
          {
            name: 'Post Interest',
            icon: 'table',
            taskPermissionName: 'POSTINTEREST_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Add Charge',
            icon: 'plus',
            // the charge is saved through the savings charges endpoint
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          },
          // Fineract only takes this command while the account is active
          {
            name: 'Update Deposit Amount',
            icon: 'edit',
            taskPermissionName: 'UPDATEDEPOSITAMOUNT_RECURRINGDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.optionArray = [
          {
            name: 'Reject',
            icon: 'ban',
            taskPermissionName: 'REJECT_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Withdrawn by Client',
            icon: 'arrow-down',
            taskPermissionName: 'WITHDRAW_RECURRINGDEPOSITACCOUNT'
          },
          {
            name: 'Add Charge',
            icon: 'plus',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          },
          {
            name: 'Delete',
            icon: 'trash',
            taskPermissionName: 'DELETE_RECURRINGDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Matured':
        this.optionArray = [
          {
            name: 'Add Charge',
            icon: 'plus',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          }
        ];
        break;
      case 'Approved':
      default:
        this.optionArray = [];
    }
    this.optionPermissions = this.optionArray.map((option) => option.taskPermissionName);
  }

  addOption(option: { name: string; icon?: string; taskPermissionName: string }) {
    this.optionArray.push(option);
    this.optionPermissions = [
      ...this.optionPermissions,
      option.taskPermissionName
    ];
  }

  addButton(option: { name: string; icon: string; taskPermissionName: string }) {
    this.buttonsArray.push(option);
  }
}
