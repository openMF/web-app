/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatPrefix } from '@angular/material/form-field';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTabLink, MatTabNav, MatTabNavPanel } from '@angular/material/tabs';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { EMPTY, forkJoin, from, Observable, of, Subject } from 'rxjs';
import { catchError, concatMap, filter, finalize, map, switchMap, takeUntil, tap } from 'rxjs/operators';

/** Custom Imports */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { isPendingApproval, PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import {
  confirmDiscardChanges,
  HasUnsavedChanges,
  warnBeforeUnload
} from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from '../../../environments/environment';
import { SystemService } from '../system.service';
import { AccessDetailsComponent, MappingPeriod } from './access-details/access-details.component';
import { AccessMatrixComponent } from './access-matrix/access-matrix.component';
import {
  AccessMap,
  AccessRelation,
  AccessRow,
  AccessSelection,
  AccessState,
  ALL_TARGETS_ID,
  cellKey,
  EntityMapping,
  filterRows,
  inSaveOrder,
  keepPending,
  matchesSearch,
  PendingChange,
  PendingChanges,
  periodStatus,
  toColumns,
  toggleChange,
  toOfficeRows,
  toRelations,
  toRoleRows
} from './entity-access';
import {
  ReviewChangesData,
  ReviewChangesDialogComponent
} from './review-changes-dialog/review-changes-dialog.component';

type ColumnFilter = 'all' | 'linked' | 'unassigned';

/** Both sides of a type of mapping, and its mappings. */
interface AccessData {
  rows: AccessRow[];
  targets: { id: number; name: string }[];
  mappings: EntityMapping[];
  /** False when the user does not see all the offices, and so not all the mappings. */
  complete: boolean;
}

/** Fineract only applies the mappings of offices while this configuration is on. */
const OFFICE_ACCESS_CONFIGURATION = 'office-specific-products-enabled';

const NO_PERIOD: MappingPeriod = { startDate: null, endDate: null };

/**
 * Entity to Entity Mapping component.
 *
 * Shows as a matrix which offices or roles can use which products or charges. A click on a cell opens its
 * dates. In edit mode a click marks the cell, and all the marked cells are saved together.
 */
@Component({
  selector: 'mifosx-entity-to-entity-mapping',
  templateUrl: './entity-to-entity-mapping.component.html',
  styleUrls: ['./entity-to-entity-mapping.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    AccessDetailsComponent,
    AccessMatrixComponent,
    FaIconComponent,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatPrefix,
    MatProgressBar,
    MatTabLink,
    MatTabNav,
    MatTabNavPanel
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EntityToEntityMappingComponent implements HasUnsavedChanges {
  private authenticationService = inject(AuthenticationService);
  private dates = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private dialog = inject(MatDialog);
  private pendingApproval = inject(PendingApprovalService);
  private route = inject(ActivatedRoute);
  private settingsService = inject(SettingsService);
  private systemService = inject(SystemService);
  private translateService = inject(TranslateService);

  readonly configurationName = OFFICE_ACCESS_CONFIGURATION;
  readonly relations = toRelations(this.route.snapshot.data['entityMappings']);
  readonly relation = signal<AccessRelation | undefined>(undefined);
  /** Emits when a type of mapping is loaded, to drop the pending requests of the previous one. */
  private readonly opened = new Subject<AccessRelation>();

  private readonly data = signal<AccessData | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);
  readonly changes = signal<PendingChanges>(new Map());
  readonly selection = signal<AccessSelection>({});
  private readonly details = viewChild(AccessDetailsComponent);

  readonly rowSearch = new FormControl('', { nonNullable: true });
  readonly columnSearch = new FormControl('', { nonNullable: true });
  readonly columnFilter = new FormControl<ColumnFilter>('all', { nonNullable: true });
  private readonly rowSearchText = toSignal(this.rowSearch.valueChanges.pipe(map((text) => text.trim())), {
    initialValue: ''
  });
  private readonly columnSearchText = toSignal(this.columnSearch.valueChanges.pipe(map((text) => text.trim())), {
    initialValue: ''
  });
  private readonly shownColumns = toSignal(this.columnFilter.valueChanges, { initialValue: 'all' as ColumnFilter });
  private readonly langChange = toSignal(this.translateService.onLangChange);

  /** Whether Fineract applies the mappings of offices. Null when it is not known. */
  readonly officeAccessEnabled = toSignal(
    this.systemService.getConfigurationByName(OFFICE_ACCESS_CONFIGURATION, true).pipe(
      map((configuration) => (typeof configuration?.enabled === 'boolean' ? configuration.enabled : null)),
      catchError(() => of(null))
    ),
    { initialValue: null as boolean | null }
  );

  readonly rows = computed(() => this.data()?.rows ?? []);
  private readonly mappings = computed(() => this.data()?.mappings ?? []);
  readonly mappingByCell = computed(
    () =>
      new Map(
        this.mappings().map((mapping) => [
          cellKey(mapping.fromId, mapping.toId),
          mapping
        ])
      )
  );
  readonly periods = computed(() => {
    const today = this.settingsService.businessDate;
    const periods = new Map<string, 'upcoming' | 'expired'>();
    this.mappings().forEach(({ fromId, toId, startDate, endDate }) => {
      const status = periodStatus(this.toDate(startDate), this.toDate(endDate), today);
      if (status) {
        periods.set(cellKey(fromId, toId), status);
      }
    });
    return periods;
  });
  readonly columns = computed(() => {
    // The name of the column for all the products is translated.
    this.langChange();
    const allLabel = this.translateService.instant('labels.inputs.All');
    return toColumns(this.data()?.targets ?? [], this.mappings(), allLabel);
  });

  private readonly savedAccess = computed(() => this.toAccess(new Map()));
  /** Who can use what once the changes are saved. */
  readonly access = computed(() => this.toAccess(this.changes()));

  readonly searchingRows = computed(() => !!this.rowSearchText());
  readonly visibleRows = computed(() => filterRows(this.rows(), this.rowSearchText()));
  readonly visibleColumns = computed(() => {
    const filter = this.shownColumns();
    const search = this.columnSearchText();
    const access = this.savedAccess();
    // The saved mappings are used, so a column stays in place while its cells are changed.
    return this.columns().filter(
      (column) =>
        matchesSearch(column.name, search) &&
        (filter === 'all' || (filter === 'linked') === access.holdersOf(column.id).length > 0)
    );
  });

  readonly stateLabels = computed<Record<AccessState, string>>(() => ({
    linked: 'labels.inputs.Linked',
    inherited: 'labels.inputs.Parent Office',
    open: 'labels.text.All Offices',
    // Without all the offices, or for roles, it is only known that there is no mapping.
    none:
      this.relation()?.holder === 'office' && this.data()?.complete
        ? 'labels.inputs.Not Available'
        : 'labels.inputs.Unassigned'
  }));

  readonly canCreate = this.hasPermission('CREATE_ENTITYMAPPING');
  readonly canUpdate = this.hasPermission('UPDATE_ENTITYMAPPING');
  readonly canDelete = this.hasPermission('DELETE_ENTITYMAPPING');

  constructor() {
    warnBeforeUnload(this);
    this.opened
      .pipe(
        switchMap((relation) =>
          this.load(relation).pipe(
            catchError(() => {
              this.failed.set(true);
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((data) => {
        if (data) {
          this.show(data);
        }
        this.loading.set(false);
      });
    if (this.relations.length) {
      this.open(this.relations[0]);
    }
  }

  hasUnsavedChanges(): boolean {
    return this.changes().size > 0 || !!this.details()?.hasUnsavedDates();
  }

  /** Opens another type of mapping, after asking what to do with the unsaved changes. */
  selectRelation(relation: AccessRelation) {
    if (relation.id === this.relation()?.id || this.saving()) {
      return;
    }
    const leave = this.hasUnsavedChanges() ? confirmDiscardChanges(this.dialog) : of(true);
    leave.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((confirmed) => {
      if (confirmed) {
        this.open(relation);
      }
    });
  }

  /** Loads the same type of mapping again, and keeps the unsaved changes. */
  retry() {
    this.reload(this.relation());
  }

  clearFilters() {
    this.rowSearch.reset();
    this.columnSearch.reset();
    this.columnFilter.reset();
  }

  select(selection: AccessSelection) {
    this.moveTo(selection).subscribe();
  }

  onCellClick(cell: Required<AccessSelection>) {
    this.moveTo(cell).subscribe(() => {
      if (this.editing() && !this.saving() && this.canChange(cell)) {
        const mapped = this.mappingByCell().has(cellKey(cell.row.id, cell.column.id));
        this.changes.update((changes) => toggleChange(changes, cell.row.id, cell.column.id, mapped));
      }
    });
  }

  stopEditing() {
    this.changes.set(new Map());
    this.editing.set(false);
  }

  /** Saves the marked changes once confirmed. */
  reviewChanges() {
    const changes = inSaveOrder(this.changes());
    this.confirm(changes).subscribe(() => this.save(changes));
  }

  /** Adds the mapping of the selected cell once confirmed. */
  create(period: MappingPeriod) {
    const { row, column } = this.selection();
    this.confirm([{ fromId: row.id, toId: column.id, type: 'add' }]).subscribe(() =>
      this.runSelected(this.systemService.createMapping(this.relation().id, this.toPayload(row.id, column.id, period)))
    );
  }

  /** Changes the dates of the selected mapping. */
  update(period: MappingPeriod) {
    const { row, column } = this.selection();
    const { mapId } = this.mappingByCell().get(cellKey(row.id, column.id));
    this.runSelected(this.systemService.editMapping(mapId, this.toPayload(row.id, column.id, period)));
  }

  /** Deletes the selected mapping once confirmed. */
  remove() {
    const { row, column } = this.selection();
    const { mapId } = this.mappingByCell().get(cellKey(row.id, column.id));
    this.confirm([{ fromId: row.id, toId: column.id, type: 'remove' }]).subscribe(() =>
      this.runSelected(this.systemService.deleteMapping(mapId))
    );
  }

  /** Changes the selection and emits, after asking what to do with changed dates that are not saved. */
  private moveTo(selection: AccessSelection): Observable<boolean> {
    const { row, column } = this.selection();
    const isSame = row?.id === selection.row?.id && column?.id === selection.column?.id;
    if (isSame || !this.details()?.hasUnsavedDates()) {
      this.selection.set(selection);
      return of(true);
    }
    // Dates that are being saved can no longer be discarded.
    if (this.saving()) {
      return EMPTY;
    }
    return confirmDiscardChanges(this.dialog).pipe(
      filter(Boolean),
      tap(() => this.selection.set(selection)),
      takeUntilDestroyed(this.destroyRef)
    );
  }

  /** Shows what the changes do, and emits once they are confirmed. */
  private confirm(changes: PendingChange[]): Observable<boolean> {
    const pending = new Map(
      changes.map((change) => [
        cellKey(change.fromId, change.toId),
        change
      ])
    );
    const data: ReviewChangesData = {
      changes,
      rows: this.rows(),
      columns: this.columns(),
      before: this.savedAccess(),
      after: this.toAccess(pending)
    };
    return this.dialog
      .open(ReviewChangesDialogComponent, { data, width: '600px' })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef));
  }

  private open(relation: AccessRelation) {
    this.relation.set(relation);
    this.stopEditing();
    this.selection.set({});
    this.clearFilters();
    this.reload(relation);
  }

  private reload(relation: AccessRelation) {
    this.data.set(null);
    this.failed.set(false);
    this.loading.set(true);
    this.opened.next(relation);
  }

  /** Shows the loaded mappings, with the unsaved changes that they do not have yet. */
  private show(data: AccessData) {
    this.data.set(data);
    this.changes.update((changes) => keepPending(changes, this.mappingByCell()));
    if (!this.changes().size) {
      this.editing.set(false);
    }
  }

  private load(relation: AccessRelation): Observable<AccessData> {
    const isOffice = relation.holder === 'office';
    return forkJoin({
      holders: isOffice ? this.systemService.getOffices() : this.systemService.getRoles(),
      targets: this.loadTargets(relation),
      mappings: this.loadMappings(relation)
    }).pipe(
      map(({ holders, targets, mappings }) => ({
        rows: isOffice ? toOfficeRows(holders ?? []) : toRoleRows(holders ?? []),
        targets: targets ?? [],
        mappings,
        // Only a user of the head office, whose hierarchy is ".", sees all the offices.
        complete: !isOffice || (holders ?? []).some((office: any) => office.hierarchy === '.')
      }))
    );
  }

  private loadTargets(relation: AccessRelation): Observable<any> {
    switch (relation.target) {
      case 'loanProduct':
        return this.systemService.getLoanProducts();
      case 'savingsProduct':
        return this.systemService.getSavingProducts();
      default:
        return this.systemService.getCharges();
    }
  }

  private loadMappings(relation: AccessRelation): Observable<EntityMapping[]> {
    return this.systemService.getEntitytoEntityData(relation.id, 0, 0).pipe(map((mappings) => mappings ?? []));
  }

  /**
   * Saves the changes one by one, and stops at the first one that fails. That one and the ones after it stay
   * marked, so they can be saved again or cancelled.
   *
   * When a new mapping waits for approval, the removals are not sent and stay marked. Removing the last mapping
   * of a product before its new one exists would open it to every office.
   */
  private save(changes: PendingChange[]) {
    let additionWaits = false;
    this.run(
      from(changes).pipe(
        concatMap((change) => {
          if (additionWaits && change.type === 'remove') {
            return EMPTY;
          }
          return this.send(change).pipe(
            tap((response) => {
              additionWaits ||= change.type === 'add' && isPendingApproval(response);
              this.changes.update((current) => {
                const next = new Map(current);
                next.delete(cellKey(change.fromId, change.toId));
                return next;
              });
            })
          );
        })
      )
    );
  }

  private send({ fromId, toId, type }: PendingChange): Observable<any> {
    return type === 'add'
      ? this.systemService.createMapping(this.relation().id, this.toPayload(fromId, toId, NO_PERIOD))
      : this.systemService.deleteMapping(this.mappingByCell().get(cellKey(fromId, toId)).mapId);
  }

  /** Sends a command for the selected cell. The entered dates are kept when it fails. */
  private runSelected(command: Observable<any>) {
    this.run(command.pipe(tap(() => this.details()?.markDatesSaved())));
  }

  /** Sends one or more commands, tells when one waits for approval, and loads the mappings again. */
  private run(commands: Observable<any>) {
    const relation = this.relation();
    let waiting: unknown = null;
    this.saving.set(true);
    commands
      .pipe(
        tap((response) => {
          if (isPendingApproval(response)) {
            waiting = response;
          }
        }),
        // The error itself is shown by the error handler of the app.
        catchError(() => EMPTY),
        finalize(() => {
          if (waiting) {
            this.pendingApproval.notify(waiting);
          }
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({ complete: () => this.reloadMappings(relation) });
  }

  private reloadMappings(relation: AccessRelation) {
    this.loadMappings(relation)
      .pipe(
        takeUntil(this.opened),
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (mappings) => this.show({ ...this.data(), mappings }),
        error: () => {
          // The command of the selected cell failed too. Its entered dates would be lost with the matrix.
          if (!this.editing() && this.details()?.hasUnsavedDates()) {
            return;
          }
          // The matrix no longer matches the saved mappings.
          this.data.set(null);
          this.failed.set(true);
        }
      });
  }

  private toAccess(changes: PendingChanges): AccessMap {
    return new AccessMap(this.mappings(), changes, this.relation()?.holder === 'office', this.data()?.complete);
  }

  /** Whether the user can mark a cell. A mark can always be taken away. */
  private canChange({ row, column }: Required<AccessSelection>): boolean {
    const key = cellKey(row.id, column.id);
    if (this.changes().has(key)) {
      return true;
    }
    return this.mappingByCell().has(key) ? this.canDelete : this.canCreate && column.id !== ALL_TARGETS_ID;
  }

  private toPayload(fromId: number, toId: number, { startDate, endDate }: MappingPeriod) {
    const dateFormat = this.settingsService.dateFormat;
    return {
      fromId,
      toId,
      startDate: startDate && this.dates.formatDate(startDate, dateFormat),
      endDate: endDate && this.dates.formatDate(endDate, dateFormat),
      dateFormat,
      locale: this.settingsService.language.code
    };
  }

  private toDate(value: EntityMapping['startDate']): Date | null {
    return value ? this.dates.parseDate(value) : null;
  }

  /** The same rule as the mifosxHasPermission directive. */
  private hasPermission(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes(permission);
  }
}
