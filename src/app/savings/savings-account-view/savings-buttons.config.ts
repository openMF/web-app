/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Savings Account Buttons Configuration */
export class SavingsButtonsConfiguration {
  optionArray: {
    name: string;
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

  constructor(status: string, substatus: any) {
    this.setOptions(status);
    this.setButtons(status, substatus);
  }

  get singleButtons() {
    return this.buttonsArray;
  }

  get options() {
    return this.optionArray;
  }

  setButtons(status: string, substatus: any) {
    switch (status) {
      case 'Active':
        this.buttonsArray = [];
        if (!substatus.block) {
          if (!substatus.blockCredit) {
            this.buttonsArray.push(
              {
                name: 'Deposit',
                icon: 'arrow-up',
                taskPermissionName: 'DEPOSIT_SAVINGSACCOUNT'
              },
              {
                name: 'Block Deposit',
                icon: 'lock',
                taskPermissionName: 'BLOCKCREDIT_SAVINGSACCOUNT'
              }
            );
          } else {
            this.buttonsArray.push({
              name: 'Unblock Deposit',
              icon: 'lock-open',
              taskPermissionName: 'UNBLOCKCREDIT_SAVINGSACCOUNT'
            });
          }
          if (!substatus.blockDebit) {
            this.buttonsArray.push(
              {
                name: 'Withdrawal',
                icon: 'arrow-down',
                taskPermissionName: 'WITHDRAWAL_SAVINGSACCOUNT'
              },
              {
                name: 'Block Withdrawal',
                icon: 'lock',
                taskPermissionName: 'BLOCKDEBIT_SAVINGSACCOUNT'
              }
            );
          } else {
            this.buttonsArray.push({
              name: 'Unblock Withdrawal',
              icon: 'lock-open',
              taskPermissionName: 'UNBLOCKDEBIT_SAVINGSACCOUNT'
            });
          }
          this.buttonsArray = this.buttonsArray.concat([
            {
              name: 'Block Account',
              icon: 'lock',
              taskPermissionName: 'BLOCK_SAVINGSACCOUNT'
            },
            {
              name: 'Hold Amount',
              icon: 'lock',
              taskPermissionName: 'HOLDAMOUNT_SAVINGSACCOUNT'
            },
            {
              name: 'Calculate Interest',
              icon: 'table',
              taskPermissionName: 'CALCULATEINTEREST_SAVINGSACCOUNT'
            },
            {
              name: 'Post Interest As On',
              icon: 'arrow-right',
              taskPermissionName: 'POSTINTEREST_SAVINGSACCOUNT'
            }
          ]);
        } else {
          this.buttonsArray = [
            {
              name: 'Unblock Account',
              icon: 'lock-open',
              taskPermissionName: 'UNBLOCK_SAVINGSACCOUNT'
            }
          ];
        }
        break;
      case 'Submitted and pending approval':
        this.buttonsArray = [
          {
            name: 'Modify Application',
            icon: 'pen',
            taskPermissionName: 'UPDATE_SAVINGSACCOUNT'
          },
          {
            name: 'Approve',
            icon: 'check',
            taskPermissionName: 'APPROVE_SAVINGSACCOUNT'
          }
        ];
        break;
      case 'Approved':
        this.buttonsArray = [
          {
            name: 'Undo Approval',
            icon: 'undo',
            taskPermissionName: 'APPROVALUNDO_SAVINGSACCOUNT'
          },
          {
            name: 'Activate',
            icon: 'check',
            taskPermissionName: 'ACTIVATE_SAVINGSACCOUNT'
          },
          {
            name: 'Add Charge',
            icon: 'plus',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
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
            taskPermissionName: 'POSTINTEREST_SAVINGSACCOUNT'
          },
          {
            name: 'Add Charge',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          },
          {
            name: 'Close',
            taskPermissionName: 'CLOSE_SAVINGSACCOUNT'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.optionArray = [
          {
            name: 'Reject',
            taskPermissionName: 'REJECT_SAVINGSACCOUNT'
          },
          {
            name: 'Withdrawn by Client',
            taskPermissionName: 'WITHDRAW_SAVINGSACCOUNT'
          },
          {
            name: 'Add Charge',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          },
          {
            name: 'Delete',
            taskPermissionName: 'DELETE_SAVINGSACCOUNT'
          }
        ];
        break;
      case 'Approved':
      default:
        this.optionArray = [];
    }
    this.optionPermissions = this.optionArray.map((option) => option.taskPermissionName);
  }

  /**
   * Adds Force Withdrawal below Withdrawal. An account that has no Withdrawal, because it is not
   * active or withdrawals are blocked, does not get it.
   */
  addForceWithdrawal() {
    const withdrawalIndex = this.buttonsArray.findIndex((button) => button.name === 'Withdrawal');
    if (withdrawalIndex === -1) {
      return;
    }
    this.buttonsArray.splice(withdrawalIndex + 1, 0, {
      name: 'Force Withdrawal',
      icon: 'exclamation-triangle',
      taskPermissionName: 'FORCE_WITHDRAWAL_SAVINGSACCOUNT'
    });
  }

  addOption(option: { name: string; taskPermissionName: string }) {
    this.optionArray.push(option);
    this.optionPermissions = [
      ...this.optionPermissions,
      option.taskPermissionName
    ];
  }
}
