/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports  */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { debounceTime, finalize } from 'rxjs/operators';

/** Custom Services */
import { SystemService } from '../../system.service';
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';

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
export interface RolePermission {
  grouping: string;
  code: string;
  entityName?: string;
  actionName?: string;
  selected: boolean;
}

/** Role with its permissions, as returned by `GET /roles/{roleId}/permissions`. */
export interface RoleDetails {
  id: number;
  name: string;
  description?: string;
  disabled: boolean;
  permissionUsageData: RolePermission[];
}

/** Which permissions are shown: all of them, those granted or not granted, or those changed. */
export type PermissionStatusFilter = 'all' | 'granted' | 'notGranted' | 'changed';

/** An action and its checker permission, shown together on one row. */
export interface PermissionPair {
  /** Code of the action, without the checker suffix. */
  key: string;
  label: string;
  /** Code of the permission to do the action. */
  allow?: string;
  /** Code of the permission to approve the action. */
  checker?: string;
  /** Codes of both permissions. */
  codes: string[];
  /** Lowercase names of the action, its kind of record and its group, matched against the search with each code. */
  searchText: string;
}

/** The permissions of a group for one kind of record, such as Client. */
export interface PermissionEntity {
  key: string;
  label: string;
  pairs: PermissionPair[];
  codes: string[];
}

/** A group of permissions, such as Portfolio or Accounting. */
export interface PermissionGroup {
  key: string;
  label: string;
  /** Whether the permissions are listed right under the group, without a row for each kind of record. */
  flat: boolean;
  entities: PermissionEntity[];
  codes: string[];
}

/** The check box of the Allowed or Checker column of a row. */
export interface PermissionColumn {
  /** Permissions the check box grants or revokes. */
  codes: string[];
  checked: boolean;
  partlySelected: boolean;
}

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
export class ViewRoleComponent implements HasUnsavedChanges {
  private route = inject(ActivatedRoute);
  private systemService = inject(SystemService);
  private router = inject(Router);
  private translateService = inject(TranslateService);
  private alertService = inject(AlertService);
  private pendingApproval = inject(PendingApprovalService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private authService = inject(AuthService);
  dialog = inject(MatDialog);

  /** Scrolling list of the permission tree. */
  @ViewChild(CdkVirtualScrollViewport) viewport?: CdkVirtualScrollViewport;

  /** Role shown on the page. */
  role: RoleDetails;
  /** Role ID. */
  roleId: string;
  /** Permission groups of the role. */
  groups: PermissionGroup[] = [];
  /** Rows of the permission tree that are shown. */
  rows: PermissionRow[] = [];

  /** Search for permissions by name or code. */
  searchControl = new FormControl('', { nonNullable: true });
  /** Shows all permissions, or only those granted, not granted or changed. */
  statusFilter = new FormControl<PermissionStatusFilter>('all', { nonNullable: true });

  /** Whether the permissions can be changed. */
  editing = false;
  /** Whether the changes are being saved. */
  saving = false;
  /** Number of permissions with an unsaved change. */
  changedCount = 0;
  /** Permissions granted, including unsaved changes. */
  selected = new Set<string>();
  /** Permissions granted when the role was loaded or last saved. */
  private saved = new Set<string>();
  /** Codes of every permission. */
  private allCodes: string[] = [];
  /** Codes of the permissions that match the search and the filter. */
  private matchingCodes: string[] = [];
  /** Groups and kinds of record whose permissions are shown. */
  private expanded = new Set<string>();
  /** Rows that were open before searching or filtering, opened again afterwards. */
  private expandedBeforeFilter: Set<string> | null = null;

  constructor() {
    warnBeforeUnload(this);
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { roledetails: RoleDetails }) => {
      this.setRole(data.roledetails);
    });
    this.route.params.pipe(takeUntilDestroyed()).subscribe((params: { id: string }) => {
      this.roleId = params.id;
    });
    this.searchControl.valueChanges.pipe(debounceTime(150), takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.statusFilter.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.translateService.onLangChange.pipe(takeUntilDestroyed()).subscribe(() => this.translateTree());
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

  /** Number of permissions of the role. */
  get totalCount(): number {
    return this.allCodes.length;
  }

  /** Share of the permissions that are granted, in percent. */
  get grantedPercent(): number {
    return this.totalCount ? (this.selected.size / this.totalCount) * 100 : 0;
  }

  /** Whether only the permissions that match the search or the filter are shown. */
  get isFiltering(): boolean {
    return Boolean(this.searchText) || this.statusFilter.value !== 'all';
  }

  /** Whether every permission that matches the search and the filter is granted. */
  get allMatchingSelected(): boolean {
    return this.matchingCodes.every((code) => this.selected.has(code));
  }

  /** Whether a permission that matches the search and the filter is granted. */
  get someMatchingSelected(): boolean {
    return this.matchingCodes.some((code) => this.selected.has(code));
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

  /** Lowercase search text. */
  private get searchText(): string {
    return this.searchControl.value.trim().toLowerCase();
  }

  hasUnsavedChanges(): boolean {
    return this.editing && this.changedCount > 0;
  }

  /**
   * Shows the given role and its permissions.
   * @param {RoleDetails} role Role with its permissions.
   */
  private setRole(role: RoleDetails): void {
    const permissions = role?.permissionUsageData ?? [];
    this.role = role;
    this.groups = this.buildGroups(permissions);
    this.allCodes = this.groups.flatMap((group) => group.codes);
    this.saved = new Set(permissions.filter((permission) => permission.selected).map((permission) => permission.code));
    this.selected = new Set(this.saved);
    this.editing = false;
    // The Changed filter only applies while editing.
    if (this.statusFilter.value === 'changed') {
      this.statusFilter.setValue('all', { emitEvent: false });
    }
    this.expanded = new Set();
    this.expandedBeforeFilter = null;
    this.applyFilters();
  }

  /**
   * Builds the tree again with the names in the new language, keeping the changes and the rows that are open.
   */
  private translateTree(): void {
    if (!this.role) {
      return;
    }
    this.groups = this.buildGroups(this.role.permissionUsageData ?? []);
    this.allCodes = this.groups.flatMap((group) => group.codes);
    if (this.isFiltering) {
      // The search matches the names, so what it finds can change with the language.
      this.applyFilters();
    } else {
      this.buildRows();
      this.changeDetectorRef.markForCheck();
    }
  }

  /**
   * Groups the permissions by group and kind of record, and puts each action next to its checker permission.
   * @param {RolePermission[]} permissions Permissions of the role.
   * @returns {PermissionGroup[]} The groups, with the special permissions first.
   */
  private buildGroups(permissions: RolePermission[]): PermissionGroup[] {
    const permissionsByGroup = new Map<string, Map<string, RolePermission[]>>();
    for (const permission of permissions) {
      const entityName = permission.entityName || '';
      const entities = permissionsByGroup.get(permission.grouping) ?? new Map<string, RolePermission[]>();
      entities.set(entityName, [
        ...(entities.get(entityName) ?? []),
        permission
      ]);
      permissionsByGroup.set(permission.grouping, entities);
    }

    const groups = Array.from(
      permissionsByGroup,
      ([
        grouping,
        entities
      ]): PermissionGroup => {
        const groupLabel = this.formatName(grouping);
        // A group with one kind of record, or with one action for each, reads better as a plain list.
        const flat =
          entities.size === 1 ||
          Array.from(entities).every(
            ([
              entityName,
              entityPermissions
            ]) =>
              !entityName || new Set(entityPermissions.map((permission) => this.baseCode(permission.code))).size === 1
          );

        const permissionEntities = Array.from(
          entities,
          ([
            entityName,
            entityPermissions
          ]): PermissionEntity => {
            const entityLabel = entityName ? this.entityLabel(entityName) : groupLabel;
            const pairs = new Map<string, PermissionPair>();
            for (const permission of entityPermissions) {
              const key = this.baseCode(permission.code);
              const pair = pairs.get(key) ?? {
                key,
                label: this.permissionLabel(key, entityName, grouping, flat),
                codes: [],
                searchText: ''
              };
              if (permission.code.endsWith(CHECKER_SUFFIX)) {
                pair.checker = permission.code;
              } else {
                pair.allow = permission.code;
              }
              pair.codes.push(permission.code);
              pairs.set(key, pair);
            }
            const sortedPairs = this.sortByLabel(Array.from(pairs.values()));
            for (const pair of sortedPairs) {
              pair.searchText = [
                pair.label,
                entityLabel,
                groupLabel
              ]
                .join(' ')
                .toLowerCase();
            }
            return {
              key: `${grouping}:${entityName}`,
              label: entityLabel,
              pairs: sortedPairs,
              codes: sortedPairs.flatMap((pair) => pair.codes)
            };
          }
        );

        const sortedEntities = this.sortByLabel(permissionEntities);
        return {
          key: grouping,
          label: groupLabel,
          flat,
          entities: sortedEntities,
          codes: sortedEntities.flatMap((entity) => entity.codes)
        };
      }
    );

    return this.sortByLabel(groups).sort((a, b) => Number(b.key === 'special') - Number(a.key === 'special'));
  }

  /**
   * Shows the permissions that match the search and the filter, and opens the rows that contain them.
   */
  private applyFilters(): void {
    if (this.isFiltering) {
      this.expandedBeforeFilter ??= new Set(this.expanded);
      this.expanded = new Set();
      for (const group of this.groups) {
        const matchingEntities = group.entities.filter((entity) => entity.pairs.some((pair) => this.matches(pair)));
        if (matchingEntities.length) {
          this.expanded.add(this.groupKey(group));
          matchingEntities.forEach((entity) => this.expanded.add(this.entityKey(entity)));
        }
      }
    } else if (this.expandedBeforeFilter) {
      this.expanded = this.expandedBeforeFilter;
      this.expandedBeforeFilter = null;
    }
    this.buildRows();
    // The page is kept when moving to another role, so start the new list from the top.
    this.viewport?.scrollToIndex(0);
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Builds the rows of the tree from the groups, the rows that are open, and the search and filter.
   */
  private buildRows(): void {
    const rows: PermissionRow[] = [];
    const matchingCodes: string[] = [];
    const filtering = this.isFiltering;

    for (const group of this.groups) {
      const entities = group.entities
        .map((entity) => ({
          entity,
          pairs: filtering ? entity.pairs.filter((pair) => this.matches(pair)) : entity.pairs
        }))
        .filter(({ pairs }) => pairs.length);
      if (!entities.length) {
        continue;
      }
      const groupPairs = entities.flatMap(({ pairs }) => pairs);
      // A row is shown when either of its permissions matches, but only the permissions that match are selected or cleared.
      groupPairs.forEach((pair) =>
        matchingCodes.push(...(filtering ? pair.codes.filter((code) => this.codeMatches(pair, code)) : pair.codes))
      );

      const groupKey = this.groupKey(group);
      const groupExpanded = this.expanded.has(groupKey);
      rows.push(this.parentRow('group', groupKey, group.label, 0, groupPairs, group.codes, groupExpanded));
      if (!groupExpanded) {
        continue;
      }

      if (group.flat) {
        groupPairs.forEach((pair) => rows.push(this.permissionRow(pair, 1)));
        continue;
      }
      for (const { entity, pairs } of entities) {
        const entityKey = this.entityKey(entity);
        const entityExpanded = this.expanded.has(entityKey);
        rows.push(this.parentRow('entity', entityKey, entity.label, 1, pairs, entity.codes, entityExpanded));
        if (entityExpanded) {
          pairs.forEach((pair) => rows.push(this.permissionRow(pair, 2)));
        }
      }
    }

    this.rows = rows;
    this.matchingCodes = matchingCodes;
    this.changedCount = this.allCodes.filter((code) => this.isChanged(code)).length;
  }

  /**
   * Row of a group or a kind of record.
   * @param {'group' | 'entity'} type Kind of row.
   * @param {string} key Key of the row.
   * @param {string} label Name of the row.
   * @param {number} level Depth of the row.
   * @param {PermissionPair[]} pairs Actions under the row that are shown.
   * @param {string[]} codes Every permission under the row.
   * @param {boolean} expanded Whether the row is open.
   * @returns {PermissionRow} The row.
   */
  private parentRow(
    type: 'group' | 'entity',
    key: string,
    label: string,
    level: number,
    pairs: PermissionPair[],
    codes: string[],
    expanded: boolean
  ): PermissionRow {
    const filtering = this.isFiltering;
    return {
      type,
      key,
      label,
      level,
      guides: this.guides(level),
      expandable: true,
      expanded,
      granted: codes.filter((code) => this.selected.has(code)).length,
      total: codes.length,
      // Like Select All and Clear, the check boxes only grant or revoke the permissions that match the search and the filter.
      allow: this.column(pairs.map((pair) => this.matchingCode(pair, pair.allow, filtering))),
      checker: this.column(pairs.map((pair) => this.matchingCode(pair, pair.checker, filtering))),
      changed: codes.some((code) => this.isChanged(code))
    };
  }

  /**
   * Row of an action.
   * @param {PermissionPair} pair The action and its checker permission.
   * @param {number} level Depth of the row.
   * @returns {PermissionRow} The row.
   */
  private permissionRow(pair: PermissionPair, level: number): PermissionRow {
    return {
      type: 'permission',
      key: `permission:${pair.key}`,
      label: pair.label,
      code: pair.key,
      level,
      guides: this.guides(level),
      expandable: false,
      expanded: false,
      granted: pair.codes.filter((code) => this.selected.has(code)).length,
      total: pair.codes.length,
      allow: this.column([pair.allow]),
      checker: this.column([pair.checker]),
      changed: pair.codes.some((code) => this.isChanged(code))
    };
  }

  /**
   * Check box for the given permissions.
   * @param {(string | undefined)[]} codes Permissions, with gaps for actions that don't have one.
   * @returns {PermissionColumn} The check box.
   */
  private column(codes: (string | undefined)[]): PermissionColumn {
    const columnCodes = codes.filter((code): code is string => Boolean(code));
    const granted = columnCodes.filter((code) => this.selected.has(code)).length;
    return {
      codes: columnCodes,
      checked: columnCodes.length > 0 && granted === columnCodes.length,
      partlySelected: granted > 0 && granted < columnCodes.length
    };
  }

  /**
   * The permission, when nothing is searched or filtered or it matches the search and the filter.
   * @param {PermissionPair} pair The action and its checker permission.
   * @param {string | undefined} code Code of the permission.
   * @param {boolean} filtering Whether a search or a filter is active.
   */
  private matchingCode(pair: PermissionPair, code: string | undefined, filtering: boolean): string | undefined {
    return code && (!filtering || this.codeMatches(pair, code)) ? code : undefined;
  }

  /**
   * Whether the action or its checker permission matches the search and the filter.
   * @param {PermissionPair} pair The action and its checker permission.
   */
  private matches(pair: PermissionPair): boolean {
    return pair.codes.some((code) => this.codeMatches(pair, code));
  }

  /**
   * Whether one permission of an action matches the search and the filter.
   * @param {PermissionPair} pair The action and its checker permission.
   * @param {string} code Code of the permission.
   */
  private codeMatches(pair: PermissionPair, code: string): boolean {
    const searchText = this.searchText;
    if (searchText && !`${pair.searchText} ${code.toLowerCase()}`.includes(searchText)) {
      return false;
    }
    // Granted and Not granted go by the saved permissions, so rows don't disappear while they are changed.
    switch (this.statusFilter.value) {
      case 'granted':
        return this.saved.has(code);
      case 'notGranted':
        return !this.saved.has(code);
      case 'changed':
        return this.isChanged(code);
      default:
        return true;
    }
  }

  /**
   * Whether the permission is granted differently from what is saved.
   * @param {string} code Permission code.
   */
  private isChanged(code: string): boolean {
    return this.selected.has(code) !== this.saved.has(code);
  }

  /**
   * Opens or closes a group or a kind of record.
   * @param {PermissionRow} row The row.
   */
  toggleRow(row: PermissionRow): void {
    if (this.expanded.has(row.key)) {
      this.expanded.delete(row.key);
    } else {
      this.expanded.add(row.key);
    }
    this.buildRows();
  }

  /** Opens every group and kind of record. */
  expandAll(): void {
    for (const group of this.groups) {
      this.expanded.add(this.groupKey(group));
      group.entities.forEach((entity) => this.expanded.add(this.entityKey(entity)));
    }
    this.buildRows();
  }

  /** Closes every group and kind of record. */
  collapseAll(): void {
    this.expanded.clear();
    this.buildRows();
  }

  /**
   * Grants the permissions of a check box, or revokes them when they are all granted.
   * @param {PermissionColumn} column The check box.
   */
  toggleColumn(column: PermissionColumn): void {
    this.setGranted(column.codes, !column.checked);
  }

  /** Grants every permission that matches the search and the filter. */
  selectAllMatching(): void {
    // The search is applied after a short delay, so use what is typed now.
    this.buildRows();
    this.setGranted(this.matchingCodes, true);
  }

  /** Revokes every permission that matches the search and the filter. */
  clearMatching(): void {
    this.buildRows();
    this.setGranted(this.matchingCodes, false);
  }

  /**
   * Grants or revokes the given permissions.
   * @param {string[]} codes Permission codes.
   * @param {boolean} granted Whether to grant them.
   */
  private setGranted(codes: string[], granted: boolean): void {
    // Changes made while saving would not be sent, so they are blocked until the save is done.
    if (!this.editing || this.saving) {
      return;
    }
    for (const code of codes) {
      if (granted) {
        this.selected.add(code);
      } else {
        this.selected.delete(code);
      }
    }
    this.buildRows();
  }

  /** Lets the permissions be changed. */
  startEditing(): void {
    if (!this.isSuperUser) {
      this.editing = true;
    }
  }

  /** Discards the changes and stops editing. */
  cancelEditing(): void {
    if (this.saving) {
      return;
    }
    this.selected = new Set(this.saved);
    this.stopEditing();
  }

  /** Saves the changed permissions. */
  savePermissions(): void {
    const permissions: Record<string, boolean> = {};
    this.allCodes
      .filter((code) => this.isChanged(code))
      .forEach((code) => (permissions[code] = this.selected.has(code)));
    if (!Object.keys(permissions).length || this.saving) {
      return;
    }

    const roleId = this.roleId;
    this.saving = true;
    this.systemService
      .updateRolePermission(roleId, { permissions })
      .pipe(
        finalize(() => {
          this.saving = false;
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: (response: unknown) => {
          // Another role was opened while saving; its permissions come from its own load.
          if (roleId !== this.roleId) {
            return;
          }
          // When a checker has to approve the change first, the saved permissions stay as they are.
          if (!this.pendingApproval.handle(response)) {
            // Only what was sent is saved.
            Object.entries(permissions).forEach(
              ([
                code,
                granted
              ]) => (granted ? this.saved.add(code) : this.saved.delete(code))
            );
            this.alertService.alert({
              type: 'success',
              message: this.translateService.instant('labels.text.Permissions saved')
            });
          }
          this.selected = new Set(this.saved);
          this.stopEditing();
        },
        // The error is shown by the error handler; the page stays in edit mode with the changes, to save them again.
        error: () => {}
      });
  }

  /** Leaves edit mode, and the Changed filter that only applies to it. */
  private stopEditing(): void {
    this.editing = false;
    if (this.statusFilter.value === 'changed') {
      this.statusFilter.setValue('all');
    } else {
      this.applyFilters();
    }
  }

  trackRow(_index: number, row: PermissionRow): string {
    return row.key;
  }

  /**
   * Formats the name of a permission group.
   * @param {string} name Group name.
   */
  formatName(name: string): string {
    if (!name) {
      return name;
    }
    const translationKey = `labels.catalogs.${name}`;
    const translated = this.translateService.instant(translationKey);
    if (translated && translated !== translationKey) {
      return translated;
    }
    if (name.indexOf('portfolio_') > -1) {
      name = name.replace('portfolio_', '');
    }
    if (name.indexOf('transaction_') > -1) {
      const parts = name.split('_');
      name = parts[1] + ' ' + parts[0].charAt(0).toUpperCase() + parts[0].slice(1) + 's';
    }
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  /**
   * Name of an action, with the kind of record when it is listed right under its group.
   * @param {string} code Code of the action, without the checker suffix.
   * @param {string} entityName Kind of record of the action.
   * @param {string} grouping Group of the action.
   * @param {boolean} withEntity Whether to add the kind of record to the name.
   */
  private permissionLabel(code: string, entityName: string, grouping: string, withEntity: boolean): string {
    if (!entityName) {
      // Special permissions, such as ALL_FUNCTIONS, have no kind of record.
      const underscoreIndex = code.indexOf('_');
      if (underscoreIndex === -1) {
        return this.actionLabel(code);
      }
      return `${this.actionLabel(code.substring(0, underscoreIndex))} ${this.entityLabel(code.substring(underscoreIndex + 1))}`;
    }

    let action = code.endsWith(`_${entityName}`) ? code.slice(0, -(entityName.length + 1)) : code;
    // Reports can only be viewed.
    if (grouping === 'report' && action === 'READ') {
      action = 'VIEW';
    }
    const actionLabel = this.actionLabel(action);
    return withEntity ? `${actionLabel} ${this.entityLabel(entityName)}` : actionLabel;
  }

  /**
   * Translated name of an action, such as Create.
   * @param {string} action Action code.
   */
  private actionLabel(action: string): string {
    return this.translateOr(`labels.permissions.actions.${action}`, () => this.humanize(action));
  }

  /**
   * Translated name of a kind of record, such as Client. Names of reports and data tables are kept as they are.
   * @param {string} entityName Entity name.
   */
  private entityLabel(entityName: string): string {
    return this.translateOr(`labels.permissions.entities.${entityName}`, () =>
      /^[A-Z0-9_]+$/.test(entityName) ? this.humanize(entityName) : entityName
    );
  }

  private translateOr(key: string, fallback: () => string): string {
    const translated = this.translateService.instant(key);
    return translated && translated !== key ? translated : fallback();
  }

  /** Turns a code such as ACCEPT_TRANSFER into Accept transfer. */
  private humanize(code: string): string {
    const text = code.replace(/_/g, ' ').toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** Code of an action without the checker suffix. */
  private baseCode(code: string): string {
    return code.endsWith(CHECKER_SUFFIX) ? code.slice(0, -CHECKER_SUFFIX.length) : code;
  }

  private sortByLabel<T extends { label: string }>(items: T[]): T[] {
    return items.sort((a, b) => a.label.localeCompare(b.label));
  }

  private groupKey(group: PermissionGroup): string {
    return `group:${group.key}`;
  }

  private entityKey(entity: PermissionEntity): string {
    return `entity:${entity.key}`;
  }

  private guides(level: number): number[] {
    return Array.from({ length: level }, (_, index) => index);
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
        this.systemService.deleteRole(this.roleId).subscribe(() => {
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
        this.systemService.enableRole(this.roleId).subscribe(() => {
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
        this.systemService.disableRole(this.roleId).subscribe(() => {
          this.router.navigate(['/system/roles-and-permissions']);
        });
      }
    });
  }
}
