/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Shares Account Buttons Configuration */
export class SharesButtonsConfiguration {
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
            name: 'Apply Additional Shares',
            icon: 'arrow-right',
            taskPermissionName: 'APPLYADDITIONALSHARES_SHAREACCOUNT'
          },
          {
            name: 'Approve Additional Shares',
            icon: 'arrow-right',
            taskPermissionName: 'APPROVEADDITIONALSHARES_SHAREACCOUNT'
          },
          {
            name: 'Reject Additional Shares',
            icon: 'arrow-left',
            taskPermissionName: 'REJECTADDITIONALSHARES_SHAREACCOUNT'
          },
          {
            name: 'Redeem Shares',
            icon: 'arrow-left',
            taskPermissionName: 'REDEEMSHARES_SHAREACCOUNT'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.buttonsArray = [
          {
            name: 'Modify Application',
            icon: 'pencil',
            taskPermissionName: 'UPDATE_SHAREACCOUNT'
          },
          {
            name: 'Approve',
            icon: 'check',
            taskPermissionName: 'APPROVE_SHAREACCOUNT'
          }
        ];
        break;
      case 'Approved':
        this.buttonsArray = [
          {
            name: 'Undo Approval',
            icon: 'undo',
            taskPermissionName: 'UNDOAPPROVAL_SHAREACCOUNT'
          },
          {
            name: 'Activate',
            icon: 'check',
            taskPermissionName: 'ACTIVATE_SHAREACCOUNT'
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
            name: 'Close',
            taskPermissionName: 'CLOSE_SHAREACCOUNT'
          }
        ];
        break;
      case 'Submitted and pending approval':
        this.optionArray = [
          {
            name: 'Reject',
            taskPermissionName: 'REJECT_SHAREACCOUNT'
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

  removeButton(name: string) {
    const buttonNames = this.buttonsArray.map((entry) => entry.name);
    const index = buttonNames.indexOf(name);
    this.buttonsArray.splice(index, 1);
  }
}
