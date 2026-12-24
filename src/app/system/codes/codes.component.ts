/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import {
  MatTableDataSource,
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow,
  MatNoDataRow
} from '@angular/material/table';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';

/** rxjs Imports */
import { EMPTY, Subject } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { SystemService } from '../system.service';
import {
  ALL,
  CODE_CATEGORIES,
  CODE_CATEGORY_ICONS,
  CODE_CATEGORY_LABELS,
  CODE_TYPE_LABELS,
  Code,
  CodeCategory,
  CodeTypeFilter,
  CodeValue,
  codeCategory,
  codeName,
  matchesSearch
} from './code-presentation';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A code with what the table shows and filters by, in the language of the page. */
interface CodeRow {
  code: Code;
  name: string;
  category: CodeCategory;
  categoryName: string;
  type: CodeTypeFilter;
  searchText: string;
}

/**
 * Manage Codes component.
 *
 * Shows the codes with a search, filters for what they are used for and who created them,
 * and a panel with the values of the selected code.
 */
@Component({
  selector: 'mifosx-codes',
  templateUrl: './codes.component.html',
  styleUrls: ['./codes.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
    MatProgressBar,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CodesComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private systemService = inject(SystemService);
  private translateService = inject(TranslateService);
  private popoverService = inject(PopoverService);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in codes table. */
  readonly displayedColumns: string[] = [
    'name',
    'category',
    'systemDefined',
    'actions'
  ];

  readonly all = ALL;
  readonly types: CodeTypeFilter[] = [
    'ALL',
    'SYSTEM',
    'CUSTOM'
  ];
  readonly categoryLabels = CODE_CATEGORY_LABELS;
  readonly categoryIcons = CODE_CATEGORY_ICONS;
  readonly typeLabels = CODE_TYPE_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly categoryControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly typeControl = new FormControl<string>(ALL, { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly category = this.filterValue(this.categoryControl);
  private readonly type = this.filterValue(this.typeControl);

  /** Changes when the language of the page does, so the names are read again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Codes data. */
  readonly codes = signal<Code[]>([]);
  /** ID of the code shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  /** Values of the selected code, or null until they are loaded. */
  readonly values = signal<CodeValue[] | null>(null);
  readonly valuesFailed = signal(false);
  /** Code whose values to load. A new one cancels the request of the one before. */
  private readonly valuesRequest = new Subject<Code | null>();

  private readonly rows = computed(() => {
    this.language();
    return this.codes().map((code) => this.toRow(code));
  });

  readonly selectedRow = computed(() => this.rows().find((row) => row.code.id === this.selectedId()) ?? null);

  /** Categories that have a code. */
  readonly categories = computed(() =>
    CODE_CATEGORIES.filter((category) => this.rows().some((row) => row.category === category))
  );

  /** Codes that match the search. */
  private readonly searched = computed(() => this.rows().filter((row) => matchesSearch(row.searchText, this.search())));

  /** Codes of each category, among those that match the other filters. */
  readonly categoryCounts = computed(() =>
    this.countBy(
      this.searched().filter((row) => this.matchesType(row)),
      (row) => row.category
    )
  );

  /** Codes of each type, among those that match the other filters. */
  readonly typeCounts = computed(() =>
    this.countBy(
      this.searched().filter((row) => this.matchesCategory(row)),
      (row) => row.type
    )
  );

  /** Codes shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter((row) => this.matchesCategory(row) && this.matchesType(row))
  );

  /** Data source for codes table. */
  readonly dataSource = new MatTableDataSource<CodeRow>([]);

  /** Paginator for codes table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for codes table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create code button */
  @ViewChild('buttonCreateCode') buttonCreateCode: ElementRef<any>;
  /* Template for popover on create code button */
  @ViewChild('templateButtonCreateCode') templateButtonCreateCode: TemplateRef<any>;
  /* Reference of codes table */
  @ViewChild('tableCodes') tableCodes: ElementRef<any>;
  /* Template for popover on codes table */
  @ViewChild('templateTableCodes') templateTableCodes: TemplateRef<any>;

  /**
   * Retrieves the codes data from `resolve`.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { codes?: Code[] }) => {
      this.codes.set(data.codes ?? []);
    });
    effect(() => {
      this.dataSource.data = this.filtered();
    });
    this.valuesRequest
      .pipe(
        switchMap((code) =>
          code
            ? this.systemService.getCodeValues(String(code.id)).pipe(
                // The error handler shows the error. The panel offers to try again.
                catchError(() => {
                  this.valuesFailed.set(true);
                  return EMPTY;
                })
              )
            : EMPTY
        ),
        takeUntilDestroyed()
      )
      .subscribe((values: CodeValue[]) => {
        this.values.set([...(values ?? [])].sort((a, b) => a.position - b.position));
      });
  }

  /**
   * Sets the paginator and sorter of the codes table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: CodeRow, column: string): string => {
      switch (column) {
        case 'category':
          return row.categoryName.toLowerCase();
        case 'systemDefined':
          return row.type;
        default:
          return row.name.toLowerCase();
      }
    };
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || this.categoryControl.value !== ALL || this.typeControl.value !== ALL;
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.categoryControl.setValue(ALL);
    this.typeControl.setValue(ALL);
  }

  /**
   * Shows the values of a code, or hides them when they are already shown.
   * @param code The code.
   */
  toggleDetails(code: Code): void {
    if (this.selectedId() === code.id) {
      this.closeDetails();
      return;
    }
    this.selectedId.set(code.id);
    this.loadValues(code);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
    this.valuesRequest.next(null);
  }

  /**
   * Loads the values of the code in the details panel.
   * @param code The code.
   */
  loadValues(code: Code): void {
    this.values.set(null);
    this.valuesFailed.set(false);
    this.valuesRequest.next(code);
  }

  private toRow(code: Code): CodeRow {
    const category = codeCategory(code);
    const categoryName = this.translateService.instant(CODE_CATEGORY_LABELS[category]);
    const name = this.translatedName(code);
    return {
      code,
      name,
      category,
      categoryName,
      type: code.systemDefined ? 'SYSTEM' : 'CUSTOM',
      searchText: [
        name,
        codeName(code),
        code.name,
        categoryName
      ].join(' ')
    };
  }

  /**
   * Name of a code in the language of the page, when it comes with Fineract and has a translation.
   * @param code The code.
   */
  private translatedName(code: Code): string {
    const name = codeName(code);
    const key = `labels.inputs.${name}`;
    const translation = code.systemDefined ? this.translateService.instant(key) : key;
    return translation === key ? name : translation;
  }

  private matchesCategory(row: CodeRow): boolean {
    return this.category() === ALL || row.category === this.category();
  }

  private matchesType(row: CodeRow): boolean {
    return this.type() === ALL || row.type === this.type();
  }

  private countBy(rows: CodeRow[], key: (row: CodeRow) => string): Map<string, number> {
    const counts = new Map<string, number>().set(ALL, rows.length);
    rows.map(key).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    return counts;
  }

  /**
   * Value of a chip filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   */
  private filterValue(control: FormControl<string>) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue(ALL);
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? ALL)), { initialValue: ALL });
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
    if (this.configurationWizardService.showSystemCodesPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonCreateCode, this.buttonCreateCode.nativeElement, 'bottom', true);
      });
    }
    if (this.configurationWizardService.showSystemCodesList) {
      setTimeout(() => {
        this.showPopover(this.templateTableCodes, this.tableCodes.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Create Codes Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showSystemCodesPage = false;
    this.configurationWizardService.showSystemCodesList = false;
    this.configurationWizardService.showSystemCodesForm = true;
    this.router.navigate(['/system/codes/create']);
  }

  /**
   * Previous Step (manage Codes System Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showSystemCodesPage = false;
    this.configurationWizardService.showSystemCodesList = false;
    this.configurationWizardService.showSystemCodes = true;
    this.router.navigate(['/system']);
  }
}
