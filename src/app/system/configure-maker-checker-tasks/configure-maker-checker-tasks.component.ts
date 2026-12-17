/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  TemplateRef,
  ViewChild,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { catchError, debounceTime, finalize } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { SystemService } from '../system.service';
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Name of the global configuration that turns maker-checker on or off. */
const MAKER_CHECKER_CONFIGURATION = 'maker-checker';

/** Task that can need approval, as returned by `GET /permissions?makerCheckerable=true`. */
export interface MakerCheckerPermission {
  grouping: string;
  code: string;
  entityName?: string;
  actionName?: string;
  /** Whether a checker has to approve the task. */
  selected: boolean;
}

/** Which tasks are shown: all of them, those that need approval or not, or those changed. */
export type TaskStatusFilter = 'all' | 'enabled' | 'notEnabled' | 'changed';

/** A task, such as Approve Loan. */
export interface MakerCheckerTask {
  code: string;
  label: string;
  /** Lowercase text the search is matched against. */
  searchText: string;
}

/** The tasks of a group for one kind of record, such as Loan. */
export interface TaskEntity {
  key: string;
  label: string;
  tasks: MakerCheckerTask[];
  codes: string[];
}

/** A group of tasks, such as Portfolio or Accounting. */
export interface TaskGroup {
  key: string;
  label: string;
  /** Whether the tasks are listed right under the group, without a row for each kind of record. */
  flat: boolean;
  entities: TaskEntity[];
  codes: string[];
}

/** A row of the task tree. */
export interface TaskRow {
  type: 'group' | 'entity' | 'task';
  key: string;
  label: string;
  /** Code shown next to the name of a task. */
  code?: string;
  /** Depth of the row in the tree. */
  level: number;
  /** One entry per ancestor level, used to draw the guide lines. */
  guides: number[];
  expandable: boolean;
  expanded: boolean;
  /** Tasks under the row that need approval. */
  enabled: number;
  /** Tasks under the row. */
  total: number;
  /** Tasks the check box turns on or off: those under the row that are shown. */
  codes: string[];
  checked: boolean;
  partlySelected: boolean;
  /** Whether a task under the row has an unsaved change. */
  changed: boolean;
}

/**
 * Configure Maker Checker Tasks Component: chooses which tasks a checker has to approve.
 */
@Component({
  selector: 'mifosx-configure-maker-checker-tasks',
  templateUrl: './configure-maker-checker-tasks.component.html',
  styleUrls: ['./configure-maker-checker-tasks.component.scss'],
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
export class ConfigureMakerCheckerTasksComponent implements AfterViewInit, HasUnsavedChanges {
  private route = inject(ActivatedRoute);
  private systemService = inject(SystemService);
  private router = inject(Router);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private translateService = inject(TranslateService);
  private alertService = inject(AlertService);
  private pendingApproval = inject(PendingApprovalService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /* Reference of edit button */
  @ViewChild('buttonEdit') buttonEdit: ElementRef<any>;
  /* Template for popover on edit button */
  @ViewChild('templateButtonEdit') templateButtonEdit: TemplateRef<any>;
  /* Reference of maker checker tasks table */
  @ViewChild('mcTable') mcTable: ElementRef<any>;
  /* Template for popover on maker checker tasks table */
  @ViewChild('templateMcTable') templateMcTable: TemplateRef<any>;
  /** Scrolling list of the task tree. */
  @ViewChild(CdkVirtualScrollViewport) viewport?: CdkVirtualScrollViewport;

  /** Tasks as they were loaded. */
  private permissions: MakerCheckerPermission[] = [];
  /** Task groups. */
  groups: TaskGroup[] = [];
  /** Rows of the task tree that are shown. */
  rows: TaskRow[] = [];

  /** Search for tasks by name or code. */
  searchControl = new FormControl('', { nonNullable: true });
  /** Shows all tasks, or only those that need approval, don't, or were changed. */
  statusFilter = new FormControl<TaskStatusFilter>('all', { nonNullable: true });

  /** Whether maker-checker is turned on in Global Configurations; null until it is known. */
  makerCheckerEnabled: boolean | null = null;
  /** Whether the tasks can be changed. */
  editing = false;
  /** Whether the changes are being saved. */
  saving = false;
  /** Number of tasks with an unsaved change. */
  changedCount = 0;
  /** Tasks that need approval, including unsaved changes. */
  selected = new Set<string>();
  /** Tasks that needed approval when the page was loaded or last saved. */
  private saved = new Set<string>();
  /** Codes of every task. */
  private allCodes: string[] = [];
  /** Codes of the tasks that match the search and the filter. */
  private matchingCodes: string[] = [];
  /** Groups and kinds of record whose tasks are shown. */
  private expanded = new Set<string>();
  /** Rows that were open before searching or filtering, opened again afterwards. */
  private expandedBeforeFilter: Set<string> | null = null;

  constructor() {
    warnBeforeUnload(this);
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { permissions: MakerCheckerPermission[] }) => {
      this.setTasks(data.permissions ?? []);
    });
    this.searchControl.valueChanges.pipe(debounceTime(150), takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.statusFilter.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applyFilters());
    this.translateService.onLangChange.pipe(takeUntilDestroyed()).subscribe(() => this.translateTree());
    this.systemService
      .getConfigurationByName(MAKER_CHECKER_CONFIGURATION)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed()
      )
      .subscribe((configuration: { enabled?: boolean } | null) => {
        this.makerCheckerEnabled = typeof configuration?.enabled === 'boolean' ? configuration.enabled : null;
        this.changeDetectorRef.markForCheck();
      });
  }

  /** Number of tasks. */
  get totalCount(): number {
    return this.allCodes.length;
  }

  /** Share of the tasks that need approval, in percent. */
  get enabledPercent(): number {
    return this.totalCount ? (this.selected.size / this.totalCount) * 100 : 0;
  }

  /** Whether only the tasks that match the search or the filter are shown. */
  get isFiltering(): boolean {
    return Boolean(this.searchText) || this.statusFilter.value !== 'all';
  }

  /** Whether every task that matches the search and the filter needs approval. */
  get allMatchingSelected(): boolean {
    return this.matchingCodes.every((code) => this.selected.has(code));
  }

  /** Whether a task that matches the search and the filter needs approval. */
  get someMatchingSelected(): boolean {
    return this.matchingCodes.some((code) => this.selected.has(code));
  }

  /** Lowercase search text. */
  private get searchText(): string {
    return this.searchControl.value.trim().toLowerCase();
  }

  hasUnsavedChanges(): boolean {
    return this.editing && this.changedCount > 0;
  }

  /**
   * Shows the given tasks.
   * @param {MakerCheckerPermission[]} permissions Tasks that can need approval.
   */
  private setTasks(permissions: MakerCheckerPermission[]): void {
    this.permissions = permissions;
    this.groups = this.buildGroups(permissions);
    this.allCodes = this.groups.flatMap((group) => group.codes);
    this.saved = new Set(permissions.filter((permission) => permission.selected).map((permission) => permission.code));
    this.selected = new Set(this.saved);
    this.editing = false;
    this.expanded = new Set();
    this.expandedBeforeFilter = null;
    this.applyFilters();
  }

  /**
   * Builds the tree again with the names in the new language, keeping the changes and the rows that are open.
   */
  private translateTree(): void {
    this.groups = this.buildGroups(this.permissions);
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
   * Groups the tasks by group and kind of record.
   * @param {MakerCheckerPermission[]} permissions Tasks that can need approval.
   * @returns {TaskGroup[]} The groups, sorted by name.
   */
  private buildGroups(permissions: MakerCheckerPermission[]): TaskGroup[] {
    const permissionsByGroup = new Map<string, Map<string, MakerCheckerPermission[]>>();
    for (const permission of permissions) {
      const entityName = permission.entityName || '';
      const entities = permissionsByGroup.get(permission.grouping) ?? new Map<string, MakerCheckerPermission[]>();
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
      ]): TaskGroup => {
        const groupLabel = this.formatName(grouping);
        // A group with one kind of record, or with one task for each, reads better as a plain list.
        const flat =
          entities.size === 1 ||
          Array.from(entities).every(
            ([
              entityName,
              entityPermissions
            ]) => !entityName || entityPermissions.length === 1
          );

        const taskEntities = Array.from(
          entities,
          ([
            entityName,
            entityPermissions
          ]): TaskEntity => {
            const entityLabel = entityName ? this.entityLabel(entityName) : groupLabel;
            const tasks = this.sortByLabel(
              entityPermissions.map((permission): MakerCheckerTask => ({
                code: permission.code,
                label: this.taskLabel(permission.code, entityName, grouping, flat),
                searchText: ''
              }))
            );
            for (const task of tasks) {
              task.searchText = [
                task.label,
                entityLabel,
                groupLabel,
                task.code
              ]
                .join(' ')
                .toLowerCase();
            }
            return {
              key: `${grouping}:${entityName}`,
              label: entityLabel,
              tasks,
              codes: tasks.map((task) => task.code)
            };
          }
        );

        const sortedEntities = this.sortByLabel(taskEntities);
        return {
          key: grouping,
          label: groupLabel,
          flat,
          entities: sortedEntities,
          codes: sortedEntities.flatMap((entity) => entity.codes)
        };
      }
    );

    return this.sortByLabel(groups);
  }

  /**
   * Shows the tasks that match the search and the filter, and opens the rows that contain them.
   */
  private applyFilters(): void {
    if (this.isFiltering) {
      this.expandedBeforeFilter ??= new Set(this.expanded);
      this.expanded = new Set();
      for (const group of this.groups) {
        const matchingEntities = group.entities.filter((entity) => entity.tasks.some((task) => this.matches(task)));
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
    this.viewport?.scrollToIndex(0);
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Builds the rows of the tree from the groups, the rows that are open, and the search and filter.
   */
  private buildRows(): void {
    const rows: TaskRow[] = [];
    const matchingCodes: string[] = [];
    const filtering = this.isFiltering;

    for (const group of this.groups) {
      const entities = group.entities
        .map((entity) => ({
          entity,
          tasks: filtering ? entity.tasks.filter((task) => this.matches(task)) : entity.tasks
        }))
        .filter(({ tasks }) => tasks.length);
      if (!entities.length) {
        continue;
      }
      const groupTasks = entities.flatMap(({ tasks }) => tasks);
      groupTasks.forEach((task) => matchingCodes.push(task.code));

      const groupKey = this.groupKey(group);
      const groupExpanded = this.expanded.has(groupKey);
      rows.push(this.parentRow('group', groupKey, group.label, 0, groupTasks, group.codes, groupExpanded));
      if (!groupExpanded) {
        continue;
      }

      if (group.flat) {
        this.sortByLabel([...groupTasks]).forEach((task) => rows.push(this.taskRow(task, 1)));
        continue;
      }
      for (const { entity, tasks } of entities) {
        const entityKey = this.entityKey(entity);
        const entityExpanded = this.expanded.has(entityKey);
        rows.push(this.parentRow('entity', entityKey, entity.label, 1, tasks, entity.codes, entityExpanded));
        if (entityExpanded) {
          tasks.forEach((task) => rows.push(this.taskRow(task, 2)));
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
   * @param {MakerCheckerTask[]} tasks Tasks under the row that are shown.
   * @param {string[]} codes Every task under the row.
   * @param {boolean} expanded Whether the row is open.
   * @returns {TaskRow} The row.
   */
  private parentRow(
    type: 'group' | 'entity',
    key: string,
    label: string,
    level: number,
    tasks: MakerCheckerTask[],
    codes: string[],
    expanded: boolean
  ): TaskRow {
    const shownCodes = tasks.map((task) => task.code);
    const shownEnabled = shownCodes.filter((code) => this.selected.has(code)).length;
    return {
      type,
      key,
      label,
      level,
      guides: this.guides(level),
      expandable: true,
      expanded,
      enabled: codes.filter((code) => this.selected.has(code)).length,
      total: codes.length,
      codes: shownCodes,
      checked: shownCodes.length > 0 && shownEnabled === shownCodes.length,
      partlySelected: shownEnabled > 0 && shownEnabled < shownCodes.length,
      changed: codes.some((code) => this.isChanged(code))
    };
  }

  /**
   * Row of a task.
   * @param {MakerCheckerTask} task The task.
   * @param {number} level Depth of the row.
   * @returns {TaskRow} The row.
   */
  private taskRow(task: MakerCheckerTask, level: number): TaskRow {
    const enabled = this.selected.has(task.code);
    return {
      type: 'task',
      key: `task:${task.code}`,
      label: task.label,
      code: task.code,
      level,
      guides: this.guides(level),
      expandable: false,
      expanded: false,
      enabled: Number(enabled),
      total: 1,
      codes: [task.code],
      checked: enabled,
      partlySelected: false,
      changed: this.isChanged(task.code)
    };
  }

  /**
   * Whether the task matches the search and the filter.
   * @param {MakerCheckerTask} task The task.
   */
  private matches(task: MakerCheckerTask): boolean {
    const searchText = this.searchText;
    if (searchText && !task.searchText.includes(searchText)) {
      return false;
    }
    // Needs approval and No approval needed go by the saved tasks, so rows don't disappear while they are changed.
    switch (this.statusFilter.value) {
      case 'enabled':
        return this.saved.has(task.code);
      case 'notEnabled':
        return !this.saved.has(task.code);
      case 'changed':
        return this.isChanged(task.code);
      default:
        return true;
    }
  }

  /**
   * Whether the task needs approval differently from what is saved.
   * @param {string} code Task code.
   */
  private isChanged(code: string): boolean {
    return this.selected.has(code) !== this.saved.has(code);
  }

  /**
   * Opens or closes a group or a kind of record.
   * @param {TaskRow} row The row.
   */
  toggleRow(row: TaskRow): void {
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
   * Makes the tasks of a row need approval, or not when they all do.
   * @param {TaskRow} row The row.
   */
  toggleTasks(row: TaskRow): void {
    this.setEnabled(row.codes, !row.checked);
  }

  /** Makes every task that matches the search and the filter need approval. */
  selectAllMatching(): void {
    this.setEnabled(this.currentMatchingCodes(), true);
  }

  /** Makes every task that matches the search and the filter not need approval. */
  clearMatching(): void {
    this.setEnabled(this.currentMatchingCodes(), false);
  }

  /**
   * Codes of the tasks that match the search as typed, even before the shown rows catch up with it.
   * @returns {string[]} Task codes.
   */
  private currentMatchingCodes(): string[] {
    return this.groups.flatMap((group) =>
      group.entities.flatMap((entity) => entity.tasks.filter((task) => this.matches(task)).map((task) => task.code))
    );
  }

  /**
   * Makes the given tasks need approval or not.
   * @param {string[]} codes Task codes.
   * @param {boolean} enabled Whether they need approval.
   */
  private setEnabled(codes: string[], enabled: boolean): void {
    // Changes made while saving would be marked as saved without having been sent.
    if (!this.editing || this.saving) {
      return;
    }
    for (const code of codes) {
      if (enabled) {
        this.selected.add(code);
      } else {
        this.selected.delete(code);
      }
    }
    this.buildRows();
  }

  /** Lets the tasks be changed. */
  startEditing(): void {
    this.editing = true;
  }

  /** Discards the changes and stops editing. */
  cancelEditing(): void {
    this.selected = new Set(this.saved);
    this.stopEditing();
  }

  /** Saves the changed tasks. */
  saveTasks(): void {
    const permissions: Record<string, boolean> = {};
    this.allCodes
      .filter((code) => this.isChanged(code))
      .forEach((code) => (permissions[code] = this.selected.has(code)));
    if (!Object.keys(permissions).length || this.saving) {
      return;
    }

    this.saving = true;
    this.systemService
      .updateMakerCheckerPermission({ permissions })
      .pipe(
        finalize(() => {
          this.saving = false;
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: (response: unknown) => {
          // When a checker has to approve the change first, the saved tasks stay as they are.
          if (this.pendingApproval.handle(response)) {
            this.selected = new Set(this.saved);
          } else {
            this.saved = new Set(this.selected);
            this.alertService.alert({
              type: 'success',
              message: this.translateService.instant('labels.text.Maker checker tasks saved')
            });
          }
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

  trackRow(_index: number, row: TaskRow): string {
    return row.key;
  }

  /**
   * Formats the name of a task group.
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
    if (/^[A-Z0-9_]+$/.test(name)) {
      return this.humanize(name);
    }
    return name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, ' ');
  }

  /**
   * Name of a task, with the kind of record when it is listed right under its group.
   * @param {string} code Task code.
   * @param {string} entityName Kind of record of the task.
   * @param {string} grouping Group of the task.
   * @param {boolean} withEntity Whether to add the kind of record to the name.
   */
  private taskLabel(code: string, entityName: string, grouping: string, withEntity: boolean): string {
    if (!entityName) {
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
   * Translated name of a kind of record, such as Client. Names of data tables are kept as they are.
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

  private sortByLabel<T extends { label: string }>(items: T[]): T[] {
    return items.sort((a, b) => a.label.localeCompare(b.label));
  }

  private groupKey(group: TaskGroup): string {
    return `group:${group.key}`;
  }

  private entityKey(entity: TaskEntity): string {
    return `entity:${entity.key}`;
  }

  private guides(level: number): number[] {
    return Array.from({ length: level }, (_, index) => index);
  }

  /**
   * Popover function
   * @param template TemplateRef<any>.
   * @param target HTMLElement | ElementRef<any>.
   * @param position String.
   * @param backdrop Boolean.
   */
  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showMakerCheckerTablePage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonEdit, this.buttonEdit.nativeElement, 'bottom', true);
      });
    }
    if (this.configurationWizardService.showMakerCheckerTableList) {
      setTimeout(() => {
        this.showPopover(this.templateMcTable, this.mcTable.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Global Configurations System Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showMakerCheckerTablePage = false;
    this.configurationWizardService.showMakerCheckerTableList = false;
    this.configurationWizardService.showConfigurations = true;
    this.router.navigate(['/system']);
  }

  /**
   * Previous Step (Maker Checker Tasks System Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showMakerCheckerTablePage = false;
    this.configurationWizardService.showMakerCheckerTableList = false;
    this.configurationWizardService.showMakerCheckerTable = true;
    this.router.navigate(['/system']);
  }
}
