/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports  */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { Observable } from 'rxjs';

/** Custom Services */
import { SystemService } from '../../system.service';
import {
  PermissionCheckBox,
  PermissionData,
  PermissionTreeNode,
  PermissionTreePage
} from '../../permission-tree/permission-tree-page';

/** Custom Components */
import { DeleteDialogComponent } from '../../../shared/delete-dialog/delete-dialog.component';
import { DisableDialogComponent } from '../../../shared/disable-dialog/disable-dialog.component';
import { EnableDialogComponent } from '../../../shared/enable-dialog/enable-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Custom Service Zitadel */
import { environment } from '../../../../environments/environment';
import { AuthService } from 'app/zitadel/auth.service';

/** Suffix of the permission that lets a role approve an action made by another user. */
const CHECKER_SUFFIX = '_CHECKER';

/** Name of the role that has every permission and can't be changed. */
const SUPER_USER_ROLE = 'Super user';

/** Permission of a role, as returned by `GET /roles/{roleId}/permissions`. */
export type RolePermission = PermissionData;

/** Role with its permissions, as returned by `GET /roles/{roleId}/permissions`. */
export interface RoleDetails {
  id: number;
  name: string;
  description?: string;
  disabled: boolean;
  permissionUsageData: RolePermission[];
}

/** The check box of the Allowed or Checker column of a row. */
export type PermissionColumn = PermissionCheckBox;

/** A row of the permission tree. */
export interface PermissionRow {
  type: 'group' | 'entity' | 'permission';
  key: string;
  label: string;
  /** Code shown next to the name of a permission. */
  code?: string;
  /** Depth of the row in the tree. */
  level: number;
  /** One entry per ancestor level, used to draw the guide lines. */
  guides: number[];
  expandable: boolean;
  expanded: boolean;
  /** Permissions granted under the row. */
  granted: number;
  /** Permissions under the row. */
  total: number;
  allow: PermissionColumn;
  checker: PermissionColumn;
  /** Whether a permission under the row has an unsaved change. */
  changed: boolean;
}

/**
 * View Role and Permissions Component
 */
@Component({
  selector: 'mifosx-view-role',
  templateUrl: './view-role.component.html',
  styleUrls: ['./view-role.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatIconButton,
    MatPrefix,
    MatTooltip,
    MatButtonToggleGroup,
    MatButtonToggle,
    CdkVirtualScrollViewport,
    CdkFixedSizeVirtualScroll,
    CdkVirtualForOf
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewRoleComponent extends PermissionTreePage<PermissionRow> {
  private route = inject(ActivatedRoute);
  private systemService = inject(SystemService);
  private router = inject(Router);
  private authService = inject(AuthService);
  dialog = inject(MatDialog);

  /** Role shown on the page. */
  role: RoleDetails;
  /** Role ID. */
  roleId: string;

  protected readonly savedMessage = 'labels.text.Permissions saved';

  constructor() {
    super();
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { roledetails: RoleDetails }) => {
      this.role = data.roledetails;
      this.setPermissions(data.roledetails?.permissionUsageData ?? []);
    });
    this.route.params.pipe(takeUntilDestroyed()).subscribe((params: { id: string }) => {
      this.roleId = params.id;
    });
  }

  /** Whether the role is the Super user, which can't be changed. */
  get isSuperUser(): boolean {
    return this.role?.name === SUPER_USER_ROLE;
  }

  /** Whether Enable, Disable and Delete are blocked: for the Super user, and while permission changes are unsaved or being saved. */
  get roleActionsDisabled(): boolean {
    return this.isSuperUser || this.saving || this.hasUnsavedChanges();
  }

  /** Whether the role can do everything, whatever else is granted. */
  get hasAllFunctions(): boolean {
    return this.saved.has('ALL_FUNCTIONS');
  }

  /** Description of the role, translated when it is the default description of the Super user. */
  get description(): string {
    const description = this.role?.description || '';
    const normalized = description.trim().replace(/\.$/, '');
    if (normalized === 'This role provides all application permissions') {
      return this.translateService.instant('labels.inputs.This role provides all application permissions');
    }
    return description;
  }

  /**
   * Grants the permissions of a check box, or revokes them when they are all granted.
   * @param {PermissionColumn} column The check box.
   */
  toggleColumn(column: PermissionColumn): void {
    this.setSelected(column.codes, !column.checked);
  }

  /** Saves the changed permissions. */
  savePermissions(): void {
    this.save();
  }

  protected saveRequest(permissions: Record<string, boolean>): Observable<unknown> {
    return this.systemService.updateRolePermission(this.roleId, { permissions });
  }

  protected canEdit(): boolean {
    return !this.isSuperUser;
  }

  /** An action and its checker permission are shown on one row. */
  protected itemKey(code: string): string {
    return code.endsWith(CHECKER_SUFFIX) ? code.slice(0, -CHECKER_SUFFIX.length) : code;
  }

  protected parentRow(node: PermissionTreeNode): PermissionRow {
    // Like Select All and Clear, the check boxes only grant or revoke the permissions that match the search and the filter.
    const shownCodes = node.items.flatMap((item) => this.shownCodes(item));
    return {
      type: node.type === 'group' ? 'group' : 'entity',
      key: node.key,
      label: node.label,
      level: node.level,
      guides: node.guides,
      expandable: true,
      expanded: node.expanded,
      granted: this.selectedCount(node.codes),
      total: node.codes.length,
      allow: this.checkBox(shownCodes.filter((code) => !this.isCheckerCode(code))),
      checker: this.checkBox(shownCodes.filter((code) => this.isCheckerCode(code))),
      changed: node.codes.some((code) => this.isChanged(code))
    };
  }

  protected itemRow(node: PermissionTreeNode): PermissionRow {
    const [item] = node.items;
    return {
      type: 'permission',
      key: node.key,
      label: node.label,
      code: item.key,
      level: node.level,
      guides: node.guides,
      expandable: false,
      expanded: false,
      granted: this.selectedCount(node.codes),
      total: node.codes.length,
      allow: this.checkBox(node.codes.filter((code) => !this.isCheckerCode(code))),
      checker: this.checkBox(node.codes.filter((code) => this.isCheckerCode(code))),
      changed: node.codes.some((code) => this.isChanged(code))
    };
  }

  private isCheckerCode(code: string): boolean {
    return code.endsWith(CHECKER_SUFFIX);
  }

  /**
   * Deletes the Role and redirects to Roles and Permissions.
   */
  deleteRole() {
    if (this.roleActionsDisabled) {
      return;
    }
    const deleteRoleDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.translateService.instant('labels.inputs.Role') + ' ' + this.roleId }
    });
    deleteRoleDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.systemService.deleteRole(this.roleId).subscribe((result: unknown) => {
          // The role stays until a checker approves it, so keep it in the identity provider too.
          if (this.pendingApproval.handle(result)) return;
          if (environment.OIDC.oidcServerEnabled) {
            this.authService.deleteRole(this.roleId);
          }
          this.router.navigate(['/system/roles-and-permissions']);
        });
      }
    });
  }

  /**
   * Enables the Role and redirects to Roles and Permissions.
   */
  enableRolesConfirmation() {
    if (this.roleActionsDisabled) {
      return;
    }
    const enableRoleDialogRef = this.dialog.open(EnableDialogComponent, {
      data: { enableContext: this.translateService.instant('labels.inputs.Role') + ' ' + this.roleId }
    });
    enableRoleDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.enable) {
        this.systemService.enableRole(this.roleId).subscribe((result: unknown) => {
          if (this.pendingApproval.handle(result)) return;
          this.router.navigate(['/system/roles-and-permissions']);
        });
      }
    });
  }

  /**
   * Disables the Role and redirects to Roles and Permissions.
   */
  disableRolesConfirmation() {
    if (this.roleActionsDisabled) {
      return;
    }
    const disableRoleDialogRef = this.dialog.open(DisableDialogComponent, {
      data: { disableContext: this.translateService.instant('labels.inputs.Role') + ' ' + this.roleId }
    });
    disableRoleDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.disable) {
        this.systemService.disableRole(this.roleId).subscribe((result: unknown) => {
          if (this.pendingApproval.handle(result)) return;
          this.router.navigate(['/system/roles-and-permissions']);
        });
      }
    });
  }
}
