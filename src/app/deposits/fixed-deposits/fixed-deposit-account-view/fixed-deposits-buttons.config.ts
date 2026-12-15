/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Fixed Deposits Account Buttons Configuration */
export class FixedDepositsButtonsConfiguration {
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
            name: 'Premature Close',
            icon: 'fa fa-arrow-left',
            taskPermissionName: 'PREMATURECLOSE_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Calculate Interest',
            icon: 'fa fa-table',
            taskPermissionName: 'CALCULATEINTEREST_FIXEDDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Matured':
        this.buttonsArray = [
          {
            name: 'Close',
            icon: 'fa fa-arrow-right',
            taskPermissionName: 'CLOSE_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Calculate Interest',
            icon: 'fa fa-table',
            taskPermissionName: 'CALCULATEINTEREST_FIXEDDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.buttonsArray = [
          {
            name: 'Modify Application',
            icon: 'fa fa-pencil ',
            taskPermissionName: 'UPDATE_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Approve',
            icon: 'fa fa-check',
            taskPermissionName: 'APPROVE_FIXEDDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Approved':
        this.buttonsArray = [
          {
            name: 'Undo Approval',
            icon: 'fa fa-undo',
            taskPermissionName: 'APPROVALUNDO_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Activate',
            icon: 'fa fa-check',
            taskPermissionName: 'ACTIVATE_FIXEDDEPOSITACCOUNT'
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
      case 'Matured':
        this.optionArray = [
          {
            name: 'Post Interest',
            taskPermissionName: 'POSTINTEREST_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Add Charge',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.optionArray = [
          {
            name: 'Reject',
            taskPermissionName: 'REJECT_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Withdrawn by Client',
            taskPermissionName: 'WITHDRAW_FIXEDDEPOSITACCOUNT'
          },
          {
            name: 'Add Charge',
            taskPermissionName: 'CREATE_SAVINGSACCOUNTCHARGE'
          },
          {
            name: 'Delete',
            taskPermissionName: 'DELETE_FIXEDDEPOSITACCOUNT'
          }
        ];
        break;
      case 'Approved':
      default:
        this.optionArray = [];
    }
    this.optionPermissions = this.optionArray.map((option) => option.taskPermissionName);
  }

  addOption(option: { name: string; taskPermissionName: string }) {
    this.optionArray.push(option);
    this.optionPermissions = [
      ...this.optionPermissions,
      option.taskPermissionName
    ];
  }
}
