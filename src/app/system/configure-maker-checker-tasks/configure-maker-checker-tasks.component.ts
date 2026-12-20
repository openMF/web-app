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
  Component,
  ElementRef,
  TemplateRef,
  ViewChild,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { SystemService } from '../system.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PermissionData, PermissionTreeNode, PermissionTreePage } from '../permission-tree/permission-tree-page';

/** Name of the global configuration that turns maker-checker on or off. */
const MAKER_CHECKER_CONFIGURATION = 'maker-checker';

/** Task that can need approval, as returned by `GET /permissions?makerCheckerable=true`. */
export type MakerCheckerPermission = PermissionData;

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
export class ConfigureMakerCheckerTasksComponent extends PermissionTreePage<TaskRow> implements AfterViewInit {
  private route = inject(ActivatedRoute);
  private systemService = inject(SystemService);
  private router = inject(Router);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);

  /* Reference of edit button */
  @ViewChild('buttonEdit') buttonEdit: ElementRef<any>;
  /* Template for popover on edit button */
  @ViewChild('templateButtonEdit') templateButtonEdit: TemplateRef<any>;
  /* Reference of maker checker tasks table */
  @ViewChild('mcTable') mcTable: ElementRef<any>;
  /* Template for popover on maker checker tasks table */
  @ViewChild('templateMcTable') templateMcTable: TemplateRef<any>;

  /** Whether maker-checker is turned on in Global Configurations; null until it is known. */
  makerCheckerEnabled: boolean | null = null;

  protected readonly savedMessage = 'labels.text.Maker checker tasks saved';

  constructor() {
    super();
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { permissions: MakerCheckerPermission[] }) => {
      this.setPermissions(data.permissions ?? []);
    });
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

  /**
   * Makes the tasks of a row need approval, or not when they all do.
   * @param {TaskRow} row The row.
   */
  toggleTasks(row: TaskRow): void {
    this.setSelected(row.codes, !row.checked);
  }

  /** Saves the changed tasks. */
  saveTasks(): void {
    this.save();
  }

  protected saveRequest(permissions: Record<string, boolean>): Observable<unknown> {
    return this.systemService.updateMakerCheckerPermission({ permissions });
  }

  protected parentRow(node: PermissionTreeNode): TaskRow {
    return {
      type: node.type === 'group' ? 'group' : 'entity',
      key: node.key,
      label: node.label,
      level: node.level,
      guides: node.guides,
      expandable: true,
      expanded: node.expanded,
      enabled: this.selectedCount(node.codes),
      total: node.codes.length,
      // Like Select All and Clear, the check box only changes the tasks that match the search and the filter.
      ...this.checkBox(node.items.flatMap((item) => this.shownCodes(item))),
      changed: node.codes.some((code) => this.isChanged(code))
    };
  }

  protected itemRow(node: PermissionTreeNode): TaskRow {
    const [code] = node.codes;
    return {
      type: 'task',
      key: node.key,
      label: node.label,
      code,
      level: node.level,
      guides: node.guides,
      expandable: false,
      expanded: false,
      enabled: this.selectedCount(node.codes),
      total: 1,
      ...this.checkBox(node.codes),
      changed: this.isChanged(code)
    };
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
