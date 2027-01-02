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
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  TemplateRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatPrefix } from '@angular/material/form-field';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { Router } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';

/** Custom Imports */
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { SettingsService } from 'app/settings/settings.service';
import { STACKED_LAYOUT_QUERY } from 'app/shared/list-page/list-page.component';
import { matchesSearch } from 'app/shared/list-page/list-page-format';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CloseBooksData, CloseBooksDialogComponent } from './close-books-dialog/close-books-dialog.component';
import {
  BooksStatus,
  OfficeBooks,
  addDays,
  booksStatus,
  dayPosition,
  lastMonthEnd,
  officeYear,
  openDays,
  yearMonths
} from './closing-calendar';
import { ClosingEntriesService } from './closing-entries.service';
import { OfficeBooksComponent } from './office-books/office-books.component';

type StatusFilter = BooksStatus | 'all';

const STATUS_CHIPS: { status: StatusFilter; label: string }[] = [
  { status: 'all', label: 'labels.buttons.All' },
  { status: 'closed', label: 'closingCalendar.closedThrough' },
  { status: 'behind', label: 'closingCalendar.behind' },
  { status: 'never', label: 'closingCalendar.never' },
  { status: 'later', label: 'closingCalendar.later' }
];

/**
 * Closing entries component.
 *
 * Shows for each office which days of the year are closed, and closes the books of several offices at once.
 */
@Component({
  selector: 'mifosx-closing-entries',
  templateUrl: './closing-entries.component.html',
  styleUrls: ['./closing-entries.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
    MatProgressBar,
    MatTooltip,
    OfficeBooksComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClosingEntriesComponent implements OnInit, AfterViewInit {
  private breakpointObserver = inject(BreakpointObserver);
  private closingEntriesService = inject(ClosingEntriesService);
  private destroyRef = inject(DestroyRef);
  private dialog = inject(MatDialog);
  private injector = inject(Injector);
  private popoverService = inject(PopoverService);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  protected configurationWizardService = inject(ConfigurationWizardService);

  /** Parts of the page that the setup wizard points at. */
  protected readonly createButtonRef = viewChild.required<ElementRef<HTMLElement>>('createButton');
  protected readonly toolbarRef = viewChild.required<ElementRef<HTMLElement>>('toolbar');
  protected readonly tableRef = viewChild.required<ElementRef<HTMLElement>>('table');
  /** Steps of the setup wizard about the Create button and the table. */
  private readonly createStep = viewChild.required<TemplateRef<unknown>>('createStep');
  private readonly tableStep = viewChild.required<TemplateRef<unknown>>('tableStep');
  private readonly details = viewChild<ElementRef<HTMLElement>>('details');
  private readonly officeBooks = viewChild(OfficeBooksComponent);

  /** The business date, which can move on while the page is open. */
  readonly today = computed(() => addDays(this.settingsService.businessDate, 0));
  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly offices = signal<OfficeBooks[]>([]);
  private loading?: Subscription;
  /** Whether the closures are up to date. They aren't while they are loaded, or while a change to them is saved. */
  readonly ready = computed(() => this.state() === 'ready' && !this.officeBooks()?.saving());

  /** Date the offices are compared with. The last full month is the one that is usually due. */
  readonly through = signal(lastMonthEnd(this.today()));
  readonly year = signal(this.through().getFullYear());
  readonly months = computed(() => yearMonths(this.year(), this.today()));
  /** First year with something to show. */
  readonly firstYear = computed(() =>
    Math.min(
      this.today().getFullYear() - 1,
      ...this.offices()
        .flatMap((office) => [
          office.openingDate,
          office.closures.at(-1)?.date
        ])
        .filter((date) => !!date)
        .map((date) => date.getFullYear())
    )
  );
  /** Column of the month that is compared, in the year that is shown. */
  readonly throughColumn = computed(() => {
    const through = this.through();
    return through.getFullYear() === this.year()
      ? { start: dayPosition(new Date(through.getFullYear(), through.getMonth(), 1), this.year()) }
      : null;
  });

  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(this.searchControl.valueChanges, { initialValue: '' });
  readonly status = signal<StatusFilter>('all');
  /** Whether the rows are the whole tree. A filtered list leaves parents out, so it isn't indented. */
  readonly treeShown = computed(() => this.status() === 'all' && !this.search().trim());

  /** Offices that match the search, with their status on the date. */
  private readonly found = computed(() =>
    this.offices()
      .filter((office) => matchesSearch(office.name, this.search()))
      .map((office) => ({ office, status: booksStatus(office, this.through()) }))
  );
  readonly chips = computed(() =>
    STATUS_CHIPS.map((chip) => ({
      ...chip,
      count: this.found().filter((row) => chip.status === 'all' || row.status === chip.status).length
    })).filter((chip) => chip.status !== 'later' || chip.count > 0 || this.status() === 'later')
  );
  readonly rows = computed(() =>
    this.found()
      .filter((row) => this.status() === 'all' || row.status === this.status())
      .map((row) => ({
        ...row,
        year: officeYear(row.office, this.year(), this.today()),
        openDays: openDays(row.office, this.today())
      }))
  );

  readonly noneChecked: ReadonlySet<number> = new Set<number>();
  readonly checked = signal(this.noneChecked);
  /** Checked offices that are shown, so that hidden ones are never closed by accident. */
  readonly checkedOffices = computed(() =>
    this.rows()
      .map((row) => row.office.id)
      .filter((id) => this.checked().has(id))
  );
  readonly someChecked = computed(() => this.checkedOffices().length > 0);
  readonly allChecked = computed(() => this.someChecked() && this.checkedOffices().length === this.rows().length);

  readonly selectedId = signal<number | null>(null);
  readonly selected = computed(() => this.offices().find((office) => office.id === this.selectedId()) ?? null);
  readonly subOffices = computed(() =>
    this.offices().filter((office) => this.selected()?.subOfficeIds.includes(office.id))
  );

  ngOnInit(): void {
    this.load();
  }

  ngAfterViewInit(): void {
    if (this.configurationWizardService.showClosingEntriesPage) {
      this.showPopover(this.createStep(), this.createButtonRef(), 'bottom');
    }
    if (this.configurationWizardService.showClosingEntriesList) {
      this.showPopover(this.tableStep(), this.tableRef(), 'top');
    }
  }

  /** Loads the offices and their closures. The rows stay on the page while they are loaded again. */
  load(): void {
    this.state.set('loading');
    // An earlier load would bring back what was changed since.
    this.loading?.unsubscribe();
    this.loading = this.closingEntriesService
      .getOfficeBooks()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (offices) => {
          this.offices.set(offices);
          this.state.set('ready');
        },
        error: () => {
          this.offices.set([]);
          this.state.set('failed');
        }
      });
  }

  clearFilters(): void {
    this.searchControl.setValue('');
    this.status.set('all');
  }

  isThrough(date: Date | null): boolean {
    return date?.getTime() === this.through().getTime();
  }

  /** Short name of a month in the language of the app. */
  monthName(date: Date): string {
    return new Intl.DateTimeFormat(this.settingsService.language.code, { month: 'short' }).format(date);
  }

  check(officeId: number, checked: boolean): void {
    this.checked.update((ids) => {
      const next = new Set(ids);
      if (checked) {
        next.add(officeId);
      } else {
        next.delete(officeId);
      }
      return next;
    });
  }

  checkAll(checked: boolean): void {
    this.checked.set(checked ? new Set(this.rows().map((row) => row.office.id)) : this.noneChecked);
  }

  /** Shows or hides the details of an office. */
  toggle(officeId: number): void {
    // The details stay until a change is saved, because they tell when to load the closures again.
    if (officeId === this.selectedId() && this.officeBooks()?.saving()) {
      return;
    }
    this.selectedId.update((id) => (id === officeId ? null : officeId));
    if (!this.breakpointObserver.isMatched(STACKED_LAYOUT_QUERY)) {
      return;
    }
    // On narrow screens the details are below the table.
    afterNextRender(() => this.details()?.nativeElement.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), {
      injector: this.injector
    });
  }

  /**
   * Opens the dialog that closes the books.
   * @param officeIds Offices to start with.
   */
  closeBooks(officeIds: number[]): void {
    if (!this.ready()) {
      return;
    }
    const data: CloseBooksData = { offices: this.offices(), officeIds, through: this.through(), today: this.today() };
    this.dialog
      .open<CloseBooksDialogComponent, CloseBooksData, boolean>(CloseBooksDialogComponent, { data, width: '640px' })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((anyClosed) => {
        if (anyClosed) {
          this.checked.set(this.noneChecked);
          this.load();
        }
      });
  }

  /** Opens the next step of the setup wizard, which is about journal entries. */
  protected nextStep(): void {
    this.leaveWizardStep();
    this.configurationWizardService.showCreateJournalEntries = true;
    this.router.navigate(['/accounting']);
  }

  /** Returns to the previous step of the setup wizard. */
  protected previousStep(): void {
    this.leaveWizardStep();
    this.configurationWizardService.showClosingEntries = true;
    this.router.navigate(['/accounting']);
  }

  private leaveWizardStep(): void {
    this.configurationWizardService.showClosingEntriesPage = false;
    this.configurationWizardService.showClosingEntriesList = false;
  }

  /**
   * Shows a step of the setup wizard.
   * @param template Content of the step.
   * @param target Part of the page it points at.
   * @param position Side of the target to show it on.
   */
  protected showPopover(template: TemplateRef<unknown>, target: ElementRef<HTMLElement>, position: string): void {
    setTimeout(() => this.popoverService.open(template, target.nativeElement, position, true, {}), 200);
  }
}
