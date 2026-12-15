/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, Validators, FormControl } from '@angular/forms';
import { take } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { Dates } from 'app/core/utils/dates';
import { MatIconButton } from '@angular/material/button';
import { MatPrefix } from '@angular/material/form-field';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Services. */
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { OfficeTreeService } from 'app/organization/offices/office-tree-service.service';
import { Office, OfficeNode } from 'app/organization/offices/office-node.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/** A row of the applicable offices tree. */
export interface OfficeSelectRow {
  /** Office shown in the row. */
  node: OfficeNode;
  /** Depth of the row in the tree. */
  level: number;
  /** One entry per ancestor level, used to draw the guide lines. */
  guides: number[];
  /** Whether the row has sub-offices that can be shown. */
  expandable: boolean;
  /** Whether the sub-offices of the row are shown. */
  expanded: boolean;
  /** Whether the office itself is selected. */
  selected: boolean;
  /** Whether the office and all the offices below it are selected. */
  checked: boolean;
  /** Whether only some of the office and the offices below it are selected. */
  partlySelected: boolean;
}

/**
 * Create Holiday component.
 */
@Component({
  selector: 'mifosx-create-holiday',
  templateUrl: './create-holiday.component.html',
  styleUrls: ['./create-holiday.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIconButton,
    MatPrefix,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateHolidayComponent implements OnInit {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private dateUtils = inject(Dates);
  private organizationService = inject(OrganizationService);
  private settings = inject(SettingsService);
  private router = inject(Router);
  private officeTreeService = inject(OfficeTreeService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Create Holiday form. */
  holidayForm: FormGroup;
  /** Repayment Scheduling data. */
  repaymentSchedulingTypes: any;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date(2100, 0, 1);

  /** Search of the applicable offices by office name or external id. */
  officeSearch = new FormControl('', { nonNullable: true });
  /** Offices tree. */
  treeData: OfficeNode[] = [];
  /** All offices as a flat list, in tree order. */
  officeNodes: OfficeNode[] = [];
  /** Offices that match the search. */
  matchingOffices: OfficeNode[] = [];
  /** Offices whose sub-offices are shown. */
  expandedNodes = new Set<OfficeNode>();
  /** Offices that were expanded before searching, restored once the search is cleared. */
  private expandedBeforeSearch: Set<OfficeNode> | undefined;
  /** Offices the holiday applies to. */
  selectedOffices = new Set<OfficeNode>();
  /** Rows shown in the applicable offices tree. */
  officeRows: OfficeSelectRow[] = [];

  /**
   * Get offices and holiday template from `Resolver`.
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { offices: Office[]; holidayTemplate: any }) => {
        this.repaymentSchedulingTypes = data.holidayTemplate;
        this.setOffices(data.offices);
      });
  }

  ngOnInit() {
    this.setHolidayForm();
    this.buildDependencies();
    this.officeSearch.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.applyOfficeSearch());
  }

  /**
   * Sets the applicable offices tree, and shows the first level of sub-offices.
   * @param {Office[]} offices Offices.
   */
  private setOffices(offices: Office[]) {
    this.treeData = this.officeTreeService.buildOfficeTree(offices);
    this.officeNodes = this.flatten(this.treeData);
    this.expandedNodes = new Set(this.treeData);
    this.expandedBeforeSearch = undefined;
    this.selectedOffices = new Set();
    this.applyOfficeSearch();
  }

  /**
   * Gets the given offices and all the offices below them.
   * @param {OfficeNode[]} offices Offices.
   */
  private flatten(offices: OfficeNode[]): OfficeNode[] {
    return offices.flatMap((office) => [
      office,
      ...this.flatten(office.children)
    ]);
  }

  /** Search text in lower case. */
  private get searchText(): string {
    return this.officeSearch.value.trim().toLowerCase();
  }

  /**
   * Checks if an office matches the search.
   * @param {OfficeNode} office Office.
   */
  private matchesSearch(office: OfficeNode): boolean {
    const search = this.searchText;
    return (
      !search || office.name.toLowerCase().includes(search) || (office.externalId || '').toLowerCase().includes(search)
    );
  }

  /**
   * Gets the offices above the given office, starting from its parent.
   * @param {OfficeNode} office Office.
   */
  private getAncestors(office: OfficeNode): OfficeNode[] {
    const ancestors: OfficeNode[] = [];
    for (let parent = office.parent; parent; parent = parent.parent) {
      ancestors.push(parent);
    }
    return ancestors;
  }

  /**
   * Applies the search, and opens the offices that contain matching offices so they can be seen.
   */
  private applyOfficeSearch() {
    this.matchingOffices = this.officeNodes.filter((office) => this.matchesSearch(office));
    if (this.searchText) {
      this.expandedBeforeSearch ??= this.expandedNodes;
      this.expandedNodes = new Set(this.matchingOffices.flatMap((office) => this.getAncestors(office)));
    } else if (this.expandedBeforeSearch) {
      this.expandedNodes = this.expandedBeforeSearch;
      this.expandedBeforeSearch = undefined;
    }
    this.updateOfficeRows();
  }

  /**
   * Updates the rows of the applicable offices tree.
   */
  private updateOfficeRows() {
    // An office is shown if it matches the search or leads to an office that does
    const visible = new Set<OfficeNode>();
    for (const office of this.matchingOffices) {
      visible.add(office);
      this.getAncestors(office).forEach((ancestor) => visible.add(ancestor));
    }

    // Finds, for each office, whether any and whether all of the office and the offices below it are selected
    const selection = new Map<OfficeNode, { any: boolean; all: boolean }>();
    const measure = (node: OfficeNode) => {
      let any = this.selectedOffices.has(node);
      let all = any;
      for (const child of node.children) {
        const childSelection = measure(child);
        any ||= childSelection.any;
        all &&= childSelection.all;
      }
      const nodeSelection = { any, all };
      selection.set(node, nodeSelection);
      return nodeSelection;
    };
    this.treeData.forEach(measure);

    const rows: OfficeSelectRow[] = [];
    const addRows = (node: OfficeNode, level: number) => {
      if (!visible.has(node)) {
        return;
      }
      const expandable = node.children.some((child) => visible.has(child));
      const expanded = expandable && this.expandedNodes.has(node);
      const { any, all } = selection.get(node);
      rows.push({
        node,
        level,
        guides: Array.from({ length: level }, (_, index) => index),
        expandable,
        expanded,
        selected: this.selectedOffices.has(node),
        checked: all,
        partlySelected: any && !all
      });
      if (expanded) {
        node.children.forEach((child) => addRows(child, level + 1));
      }
    };
    this.treeData.forEach((office) => addRows(office, 0));

    this.officeRows = rows;
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Tracks the rows of the tree by their office, so a change does not re-render every row.
   */
  trackRow = (_: number, row: OfficeSelectRow) => row.node;

  /**
   * Shows or hides the sub-offices of a row of the tree.
   * @param {OfficeSelectRow} row Row of the tree.
   */
  toggleRow(row: OfficeSelectRow) {
    if (this.expandedNodes.has(row.node)) {
      this.expandedNodes.delete(row.node);
    } else {
      this.expandedNodes.add(row.node);
    }
    this.updateOfficeRows();
  }

  /**
   * Expands the whole tree.
   */
  expandAll() {
    this.expandedNodes = new Set(this.officeNodes);
    this.updateOfficeRows();
  }

  /**
   * Collapses the whole tree.
   */
  collapseAll() {
    this.expandedNodes = new Set();
    this.updateOfficeRows();
  }

  /**
   * Selects an office together with all the offices below it, or unselects them all if they are all selected.
   * @param {OfficeNode} office Office.
   */
  toggleOffice(office: OfficeNode) {
    const offices = this.flatten([office]);
    if (offices.every((node) => this.selectedOffices.has(node))) {
      offices.forEach((node) => this.selectedOffices.delete(node));
    } else {
      offices.forEach((node) => this.selectedOffices.add(node));
    }
    this.setSelectedOffices();
  }

  /**
   * Selects all the offices that match the search.
   */
  selectAllOffices() {
    this.matchingOffices.forEach((office) => this.selectedOffices.add(office));
    this.setSelectedOffices();
  }

  /**
   * Unselects all the offices that match the search.
   */
  clearOffices() {
    this.matchingOffices.forEach((office) => this.selectedOffices.delete(office));
    this.setSelectedOffices();
  }

  /**
   * Checks if any of the offices that match the search are selected.
   */
  get hasSelectedMatchingOffices(): boolean {
    return this.matchingOffices.some((office) => this.selectedOffices.has(office));
  }

  /**
   * Checks if all the offices that match the search are selected.
   */
  get allMatchingOfficesSelected(): boolean {
    return this.matchingOffices.every((office) => this.selectedOffices.has(office));
  }

  /**
   * Checks if the "Select at least one office" message is shown: when no office is selected and either the
   * selection was changed, or every other field is filled in, so it is clear why Submit is disabled.
   */
  get showOfficesError(): boolean {
    const { offices, ...otherControls } = this.holidayForm.controls;
    return offices.invalid && (offices.touched || Object.values(otherControls).every((control) => control.valid));
  }

  /**
   * Sets the selected offices in the form, in the order of the tree.
   */
  private setSelectedOffices() {
    const offices = this.holidayForm.get('offices');
    offices.setValue(this.officeNodes.filter((office) => this.selectedOffices.has(office)).map((office) => office.id));
    offices.markAsTouched();
    offices.markAsDirty();
    this.updateOfficeRows();
  }

  /**
   * Sets Holiday Form.
   */
  setHolidayForm() {
    this.holidayForm = this.formBuilder.group({
      name: [
        '',
        Validators.required
      ],
      fromDate: [
        '',
        Validators.required
      ],
      toDate: [
        '',
        Validators.required
      ],
      reschedulingType: [
        '',
        Validators.required
      ],
      description: [''],
      offices: [
        [],
        Validators.required
      ]
    });
  }

  /**
   * Sets the conditional controls.
   */
  buildDependencies() {
    this.holidayForm
      .get('reschedulingType')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((option: any) => {
        if (option === 2) {
          this.holidayForm.addControl('repaymentsRescheduledTo', new FormControl('', Validators.required));
        } else {
          this.holidayForm.removeControl('repaymentsRescheduledTo');
        }
      });
  }

  /**
   * Submits the create holiday Form.
   */
  submit() {
    const holidayFormData = this.holidayForm.value;
    const dateFormat = this.settings.dateFormat;
    const locale = this.settings.language.code;
    const momentFormat = 'DD MMMM YYYY';
    const coerceDate = (value: unknown): Date | null => {
      if (value instanceof Date) return value;
      if (value == null || value === '') return null;
      const d = new Date(value as any);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const fromDate = coerceDate(this.holidayForm.value.fromDate);
    const toDate = coerceDate(this.holidayForm.value.toDate);
    if (!fromDate || !toDate) {
      return;
    }
    holidayFormData.fromDate = this.dateUtils.formatDateAsString(fromDate, momentFormat);
    holidayFormData.toDate = this.dateUtils.formatDateAsString(toDate, momentFormat);
    if (this.holidayForm.contains('repaymentsRescheduledTo')) {
      const repaymentsRescheduledTo = coerceDate(this.holidayForm.value.repaymentsRescheduledTo);
      if (!repaymentsRescheduledTo) {
        return;
      }
      holidayFormData.repaymentsRescheduledTo = this.dateUtils.formatDateAsString(
        repaymentsRescheduledTo,
        momentFormat
      );
    }
    const offices = this.holidayForm.value.offices.map((officeId: number) => {
      return { officeId };
    });
    const data = {
      ...holidayFormData,
      dateFormat,
      locale,
      offices
    };
    this.organizationService
      .createHoliday(data)
      .pipe(take(1))
      .subscribe((response: any) => {
        if (this.pendingApproval.handle(response, ['../'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(
          [
            '../',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      });
  }
}
