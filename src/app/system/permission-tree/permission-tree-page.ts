/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectorRef, Directive, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { debounceTime, finalize } from 'rxjs/operators';

/** Custom Services */
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { entityName, groupName, permissionName } from './permission-names';

/** A permission, as returned by Fineract for a role or for maker-checker. */
export interface PermissionData {
  grouping: string;
  code: string;
  entityName?: string;
  actionName?: string;
  /** Whether the permission is granted, or for maker-checker, whether a checker has to approve it. */
  selected: boolean;
}

/** Which permissions are shown: all of them, those selected or not selected when saved, or those changed. */
export type PermissionStatusFilter = 'all' | 'selected' | 'notSelected' | 'changed';

/** A row of the tree that is not a group or a kind of record, with the permissions it stands for. */
export interface PermissionItem {
  key: string;
  label: string;
  codes: string[];
  /** Lowercase names of the item, its kind of record and its group. Each code is added to it when searching. */
  searchText: string;
}

/** The items of a group for one kind of record, such as Client. */
export interface PermissionEntity {
  key: string;
  label: string;
  items: PermissionItem[];
  codes: string[];
}

/** A group of permissions, such as Portfolio or Accounting. */
export interface PermissionGroup {
  key: string;
  label: string;
  /** Whether the items are listed right under the group, without a row for each kind of record. */
  flat: boolean;
  entities: PermissionEntity[];
  codes: string[];
}

/** A row of the tree that is shown, for a page to turn into its own row. */
export interface PermissionTreeNode {
  type: 'group' | 'entity' | 'item';
  key: string;
  label: string;
  /** Depth of the row in the tree. */
  level: number;
  /** One entry per ancestor level, used to draw the guide lines. */
  guides: number[];
  expanded: boolean;
  /** Items under the row that are shown; for an item, the item itself. */
  items: PermissionItem[];
  /** Every permission under the row, shown or not. */
  codes: string[];
}

/** A check box that selects or clears permissions. */
export interface PermissionCheckBox {
  /** Permissions the check box selects or clears. */
  codes: string[];
  checked: boolean;
  partlySelected: boolean;
}

/**
 * A page that shows permissions as a tree of groups and kinds of record, finds them by name or code,
 * filters them, and selects, clears and saves them.
 *
 * Shared by the role permissions and the maker-checker tasks pages, so they work the same way.
 */
@Directive()
export abstract class PermissionTreePage<R extends { key: string }> implements HasUnsavedChanges {
  protected translateService = inject(TranslateService);
  protected changeDetectorRef = inject(ChangeDetectorRef);
  private alertService = inject(AlertService);
  protected pendingApproval = inject(PendingApprovalService);

  /** Scrolling list of the tree. */
  @ViewChild(CdkVirtualScrollViewport) viewport?: CdkVirtualScrollViewport;

  /** Permission groups. */
  groups: PermissionGroup[] = [];
  /** Rows of the tree that are shown. */
  rows: R[] = [];

  /** Search for permissions by name or code. */
  searchControl = new FormControl('', { nonNullable: true });
  /** Shows all permissions, or only those selected, not selected or changed. */
  statusFilter = new FormControl<PermissionStatusFilter>('all', { nonNullable: true });

  /** Whether the permissions can be changed. */
  editing = false;
  /** Whether the changes are being saved. */
  saving = false;
  /** Number of permissions with an unsaved change. */
  changedCount = 0;
  /** Permissions selected, including unsaved changes. */
  selected = new Set<string>();
  /** Permissions selected when they were loaded or last saved. */
  protected saved = new Set<string>();

  /** Translation key of the message shown when the changes are saved. */
  protected abstract readonly savedMessage: string;

  /** Permissions as they were loaded. */
  private permissions: PermissionData[] | null = null;
  /** Number of times permissions were loaded, to tell whether a save still applies to what is shown. */
  private loadCount = 0;
  /** Codes of every permission. */
  private allCodes: string[] = [];
  /** Codes of the permissions that match the search and the filter. */
  private matchingCodes: string[] = [];
  /** Groups and kinds of record whose items are shown. */
  private expanded = new Set<string>();
  /** Rows that were open before searching or filtering, opened again afterwards. */
  private expandedBeforeFilter: Set<string> | null = null;

  constructor() {
    warnBeforeUnload(this);
    this.searchControl.valueChanges.pipe(debounceTime(150), takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.statusFilter.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.translateService.onLangChange.pipe(takeUntilDestroyed()).subscribe(() => this.translateTree());
  }

  /** Number of permissions. */
  get totalCount(): number {
    return this.allCodes.length;
  }

  /** Share of the permissions that are selected, in percent. */
  get selectedPercent(): number {
    return this.totalCount ? (this.selected.size / this.totalCount) * 100 : 0;
  }

  /** Whether only the permissions that match the search or the filter are shown. */
  get isFiltering(): boolean {
    return Boolean(this.searchText) || this.statusFilter.value !== 'all';
  }

  /** Whether every permission that matches the search and the filter is selected. */
  get allMatchingSelected(): boolean {
    return this.matchingCodes.every((code) => this.selected.has(code));
  }

  /** Whether a permission that matches the search and the filter is selected. */
  get someMatchingSelected(): boolean {
    return this.matchingCodes.some((code) => this.selected.has(code));
  }

  /** Lowercase search text, as typed. */
  private get searchText(): string {
    return this.searchControl.value.trim().toLowerCase();
  }

  /**
   * Whether leaving the page would lose changes. While they are being saved, nothing is lost:
   * the save is already sent and finishes on the server.
   */
  hasUnsavedChanges(): boolean {
    return this.editing && !this.saving && this.changedCount > 0;
  }

  /**
   * Row of a group or a kind of record.
   * @param {PermissionTreeNode} node The row in the tree.
   */
  protected abstract parentRow(node: PermissionTreeNode): R;

  /**
   * Row of an item.
   * @param {PermissionTreeNode} node The row in the tree.
   */
  protected abstract itemRow(node: PermissionTreeNode): R;

  /**
   * Sends the changed permissions.
   * @param {Record<string, boolean>} permissions Whether each changed permission is selected.
   */
  protected abstract saveRequest(permissions: Record<string, boolean>): Observable<unknown>;

  /**
   * Key of the item a permission is shown on. Permissions with the same key share a row.
   * @param {string} code Permission code.
   */
  protected itemKey(code: string): string {
    return code;
  }

  /** Whether the permissions can be changed on this page. */
  protected canEdit(): boolean {
    return true;
  }

  /**
   * Shows the given permissions, closed and without changes.
   * @param {PermissionData[]} permissions Permissions to show.
   */
  protected setPermissions(permissions: PermissionData[]): void {
    this.permissions = permissions;
    this.loadCount++;
    this.setGroups(this.buildGroups(permissions));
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
    if (!this.permissions) {
      return;
    }
    // The search matches the names, so what it finds can change with the language.
    const matchingBefore = this.isFiltering ? this.matchingBranches() : null;
    this.setGroups(this.buildGroups(this.permissions));
    if (matchingBefore) {
      // The search can be typed but not yet applied: keep the rows open before it, to open them again afterwards.
      this.expandedBeforeFilter ??= new Set(this.expanded);
      // Rows that matched before stay as they were left; those that match only in the new language are opened.
      this.matchingBranches().forEach((key) => {
        if (!matchingBefore.has(key)) {
          this.expanded.add(key);
        }
      });
    }
    this.buildRows();
    this.changeDetectorRef.markForCheck();
  }

  private setGroups(groups: PermissionGroup[]): void {
    this.groups = groups;
    this.allCodes = groups.flatMap((group) => group.codes);
  }

  /**
   * Groups the permissions by group and kind of record, and puts those with the same item key on one row.
   * @param {PermissionData[]} permissions Permissions to show.
   * @returns {PermissionGroup[]} The groups, with the special permissions first.
   */
  private buildGroups(permissions: PermissionData[]): PermissionGroup[] {
    const permissionsByGroup = new Map<string, Map<string, PermissionData[]>>();
    for (const permission of permissions) {
      const entity = permission.entityName || '';
      const entities = permissionsByGroup.get(permission.grouping) ?? new Map<string, PermissionData[]>();
      entities.set(entity, [
        ...(entities.get(entity) ?? []),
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
        const groupLabel = groupName(this.translateService, grouping);
        // A group with one kind of record, or with one item for each, reads better as a plain list.
        const flat =
          entities.size === 1 ||
          Array.from(entities).every(
            ([
              entity,
              entityPermissions
            ]) => !entity || new Set(entityPermissions.map((permission) => this.itemKey(permission.code))).size === 1
          );

        const permissionEntities = Array.from(
          entities,
          ([
            entity,
            entityPermissions
          ]): PermissionEntity => {
            const entityLabel = entity ? entityName(this.translateService, entity) : groupLabel;
            const items = new Map<string, PermissionItem>();
            for (const permission of entityPermissions) {
              const key = this.itemKey(permission.code);
              const item = items.get(key) ?? {
                key,
                label: permissionName(this.translateService, key, entity, grouping, flat),
                codes: [],
                searchText: ''
              };
              item.codes.push(permission.code);
              items.set(key, item);
            }
            const sortedItems = this.sortByLabel(Array.from(items.values()));
            for (const item of sortedItems) {
              item.searchText = [
                item.label,
                entityLabel,
                groupLabel
              ]
                .join(' ')
                .toLowerCase();
            }
            return {
              key: `${grouping}:${entity}`,
              label: entityLabel,
              items: sortedItems,
              codes: sortedItems.flatMap((item) => item.codes)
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
      this.expanded = this.matchingBranches();
    } else if (this.expandedBeforeFilter) {
      this.expanded = this.expandedBeforeFilter;
      this.expandedBeforeFilter = null;
    }
    this.buildRows();
    // The page is kept when other permissions are loaded, such as another role's, so start the new list from the top.
    this.viewport?.scrollToIndex(0);
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Keys of the groups and kinds of record that contain a permission that matches the search and the filter.
   * @returns {Set<string>} Row keys.
   */
  private matchingBranches(): Set<string> {
    const keys = new Set<string>();
    for (const group of this.groups) {
      const matchingEntities = group.entities.filter((entity) => entity.items.some((item) => this.itemMatches(item)));
      if (matchingEntities.length) {
        keys.add(this.groupKey(group));
        matchingEntities.forEach((entity) => keys.add(this.entityKey(entity)));
      }
    }
    return keys;
  }

  /**
   * Builds the rows of the tree from the groups, the rows that are open, and the search and filter.
   */
  private buildRows(): void {
    const rows: R[] = [];
    const matchingCodes: string[] = [];

    for (const group of this.groups) {
      const entities = group.entities
        .map((entity) => ({ entity, items: entity.items.filter((item) => this.itemMatches(item)) }))
        .filter(({ items }) => items.length);
      if (!entities.length) {
        continue;
      }
      const groupItems = entities.flatMap(({ items }) => items);
      // A row is shown when any of its permissions matches, but only the permissions that match are selected or cleared.
      groupItems.forEach((item) => matchingCodes.push(...this.shownCodes(item)));

      const groupKey = this.groupKey(group);
      const groupExpanded = this.expanded.has(groupKey);
      rows.push(this.parentRow(this.node('group', groupKey, group.label, 0, groupExpanded, groupItems, group.codes)));
      if (!groupExpanded) {
        continue;
      }

      if (group.flat) {
        this.sortByLabel([...groupItems]).forEach((item) => rows.push(this.itemRow(this.itemNode(item, 1))));
        continue;
      }
      for (const { entity, items } of entities) {
        const entityKey = this.entityKey(entity);
        const entityExpanded = this.expanded.has(entityKey);
        rows.push(this.parentRow(this.node('entity', entityKey, entity.label, 1, entityExpanded, items, entity.codes)));
        if (entityExpanded) {
          items.forEach((item) => rows.push(this.itemRow(this.itemNode(item, 2))));
        }
      }
    }

    this.rows = rows;
    this.matchingCodes = matchingCodes;
    this.changedCount = this.allCodes.filter((code) => this.isChanged(code)).length;
  }

  private node(
    type: 'group' | 'entity',
    key: string,
    label: string,
    level: number,
    expanded: boolean,
    items: PermissionItem[],
    codes: string[]
  ): PermissionTreeNode {
    return { type, key, label, level, guides: this.guides(level), expanded, items, codes };
  }

  private itemNode(item: PermissionItem, level: number): PermissionTreeNode {
    return {
      type: 'item',
      key: `item:${item.key}`,
      label: item.label,
      level,
      guides: this.guides(level),
      expanded: false,
      items: [item],
      codes: item.codes
    };
  }

  /**
   * Check box for the given permissions.
   * @param {string[]} codes Permission codes.
   * @returns {PermissionCheckBox} The check box.
   */
  protected checkBox(codes: string[]): PermissionCheckBox {
    const selected = this.selectedCount(codes);
    return {
      codes,
      checked: codes.length > 0 && selected === codes.length,
      partlySelected: selected > 0 && selected < codes.length
    };
  }

  /**
   * Permissions of the item that match the search and the filter: all of them when nothing is searched or filtered.
   * @param {PermissionItem} item The item.
   */
  protected shownCodes(item: PermissionItem): string[] {
    return item.codes.filter((code) => this.codeMatches(item, code));
  }

  /**
   * Number of the given permissions that are selected.
   * @param {string[]} codes Permission codes.
   */
  protected selectedCount(codes: string[]): number {
    return codes.filter((code) => this.selected.has(code)).length;
  }

  /**
   * Whether a permission is selected differently from what is saved.
   * @param {string} code Permission code.
   */
  protected isChanged(code: string): boolean {
    return this.selected.has(code) !== this.saved.has(code);
  }

  /**
   * Whether a permission of the item matches the search and the filter.
   * @param {PermissionItem} item The item.
   */
  private itemMatches(item: PermissionItem): boolean {
    return item.codes.some((code) => this.codeMatches(item, code));
  }

  /**
   * Whether one permission of an item matches the search and the filter.
   * @param {PermissionItem} item The item.
   * @param {string} code Permission code.
   */
  private codeMatches(item: PermissionItem, code: string): boolean {
    const searchText = this.searchText;
    if (searchText && !`${item.searchText} ${code.toLowerCase()}`.includes(searchText)) {
      return false;
    }
    // The Selected and Not selected filters go by the saved permissions, so rows don't disappear while they are changed.
    switch (this.statusFilter.value) {
      case 'selected':
        return this.saved.has(code);
      case 'notSelected':
        return !this.saved.has(code);
      case 'changed':
        return this.isChanged(code);
      default:
        return true;
    }
  }

  /**
   * Opens or closes a group or a kind of record.
   * @param {R} row The row.
   */
  toggleRow(row: R): void {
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

  /** Selects every permission that matches the search and the filter. */
  selectAllMatching(): void {
    this.setSelected(this.currentMatchingCodes(), true);
  }

  /** Clears every permission that matches the search and the filter. */
  clearMatching(): void {
    this.setSelected(this.currentMatchingCodes(), false);
  }

  /**
   * Codes of the permissions that match the search as typed, even before the shown rows catch up with it.
   * @returns {string[]} Permission codes.
   */
  private currentMatchingCodes(): string[] {
    return this.groups.flatMap((group) =>
      group.entities.flatMap((entity) => entity.items.flatMap((item) => this.shownCodes(item)))
    );
  }

  /**
   * Selects or clears the given permissions.
   * @param {string[]} codes Permission codes.
   * @param {boolean} selected Whether to select them.
   */
  protected setSelected(codes: string[], selected: boolean): void {
    // Changes made while saving would not be sent, so they are blocked until the save is done.
    if (!this.editing || this.saving) {
      return;
    }
    for (const code of codes) {
      if (selected) {
        this.selected.add(code);
      } else {
        this.selected.delete(code);
      }
    }
    this.buildRows();
  }

  /** Lets the permissions be changed. */
  startEditing(): void {
    if (this.canEdit()) {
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
  protected save(): void {
    const permissions: Record<string, boolean> = {};
    this.allCodes
      .filter((code) => this.isChanged(code))
      .forEach((code) => (permissions[code] = this.selected.has(code)));
    if (!Object.keys(permissions).length || this.saving) {
      return;
    }

    const loadCount = this.loadCount;
    this.saving = true;
    this.saveRequest(permissions)
      .pipe(
        finalize(() => {
          this.saving = false;
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: (response: unknown) => {
          // Other permissions were loaded while saving, such as another role's; they come from their own load.
          if (loadCount !== this.loadCount) {
            return;
          }
          // When a checker has to approve the change first, the saved permissions stay as they are.
          if (!this.pendingApproval.handle(response)) {
            // Only what was sent is saved.
            Object.entries(permissions).forEach(
              ([
                code,
                selected
              ]) => (selected ? this.saved.add(code) : this.saved.delete(code))
            );
            this.alertService.alert({ type: 'success', message: this.translateService.instant(this.savedMessage) });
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

  trackRow(_index: number, row: R): string {
    return row.key;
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
}
