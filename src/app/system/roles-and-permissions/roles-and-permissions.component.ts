/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { DecimalPipe } from '@angular/common';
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
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { EMPTY, Subject } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { matchesSearch } from '../codes/code-presentation';
import { groupName } from '../permission-tree/permission-names';
import { PermissionData } from '../permission-tree/permission-tree-page';
import { SystemService } from '../system.service';
import {
  GrantedPermissions,
  ROLE_STATUS_LABELS,
  Role,
  RoleStatusFilter,
  descriptionKey,
  grantedPermissions,
  isSuperUser,
  roleStatus
} from './role-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A role with what the table shows and filters by, in the language of the page. */
interface RoleRow {
  role: Role;
  description: string;
  status: RoleStatusFilter;
  statusLabel: string;
  superUser: boolean;
  searchText: string;
}

/**
 * Roles and Permissions component.
 *
 * Shows the roles with a search, a filter for their status, and a panel with the details of the selected
 * role and how many permissions it has in each group.
 */
@Component({
  selector: 'mifosx-roles-and-permissions',
  templateUrl: './roles-and-permissions.component.html',
  styleUrls: ['./roles-and-permissions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DecimalPipe,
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
export class RolesAndPermissionsComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private systemService = inject(SystemService);
  private translateService = inject(TranslateService);
  private popoverService = inject(PopoverService);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in roles and permissions table. */
  readonly displayedColumns: string[] = [
    'name',
    'description',
    'status',
    'actions'
  ];
  readonly statuses: RoleStatusFilter[] = [
    'ALL',
    'ENABLED',
    'DISABLED'
  ];
  readonly statusLabels = ROLE_STATUS_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<RoleStatusFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly status = toSignal(this.statusControl.valueChanges.pipe(map((status) => status ?? 'ALL')), {
    initialValue: 'ALL' as RoleStatusFilter
  });

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Roles data. */
  readonly roles = signal<Role[]>([]);

  private readonly rows = computed(() => {
    this.language();
    return this.roles().map((role) => this.toRow(role));
  });

  /** Roles that match the search. */
  private readonly searched = computed(() => this.rows().filter((row) => matchesSearch(row.searchText, this.search())));

  /** Roles of each status, among those that match the search. */
  readonly statusCounts = computed<Record<RoleStatusFilter, number>>(() => {
    const enabled = this.searched().filter((row) => row.status === 'ENABLED').length;
    return { ALL: this.searched().length, ENABLED: enabled, DISABLED: this.searched().length - enabled };
  });

  /** ID of the role shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  readonly selectedRow = computed(() => this.rows().find((row) => row.role.id === this.selectedId()) ?? null);

  /** Permissions of the selected role. */
  readonly permissions = signal<GrantedPermissions | null>(null);
  readonly permissionsLoading = signal(false);
  readonly permissionsFailed = signal(false);
  readonly permissionGroups = computed(() => {
    this.language();
    return (this.permissions()?.groups ?? []).map((group) => ({
      ...group,
      name: groupName(this.translateService, group.grouping)
    }));
  });
  private readonly permissionsToLoad = new Subject<number | null>();

  /** Data source for roles and permissions table. */
  readonly dataSource = new MatTableDataSource<RoleRow>([]);

  /** Paginator for roles and permissions table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for roles and permissions table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of add role button */
  @ViewChild('buttonAddRole') buttonAddRole: ElementRef<any>;
  /* Template for popover on add role button */
  @ViewChild('templateButtonAddRole') templateButtonAddRole: TemplateRef<any>;
  /* Reference of roles and permission table */
  @ViewChild('tableRolesandPermissions') tableRolesandPermissions: ElementRef<any>;
  /* Template for roles and permission table */
  @ViewChild('templateTableRolesandPermissions') templateTableRolesandPermissions: TemplateRef<any>;

  /**
   * Retrieves the roles data from `resolve`, and loads the permissions of a role when it is selected.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { roles?: Role[] }) => {
      this.roles.set(data.roles ?? []);
    });

    // Clicking the selected chip clears the filter, which then selects All again.
    this.statusControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((status) => {
      if (status == null) {
        this.statusControl.setValue('ALL');
      }
    });

    this.permissionsToLoad
      .pipe(
        // Selecting another role drops the previous request, so a late response cannot replace the permissions.
        switchMap((roleId) => {
          this.permissions.set(null);
          this.permissionsFailed.set(false);
          this.permissionsLoading.set(roleId !== null);
          if (roleId === null) {
            return EMPTY;
          }
          return this.systemService.getRole(roleId).pipe(
            catchError(() => {
              // The error handler shows the error. The panel offers to try again.
              this.permissionsLoading.set(false);
              this.permissionsFailed.set(true);
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((response: { permissionUsageData?: PermissionData[] } | null) => {
        this.permissions.set(grantedPermissions(response?.permissionUsageData ?? []));
        this.permissionsLoading.set(false);
      });

    effect(() => {
      this.dataSource.data = this.searched().filter((row) => this.status() === 'ALL' || row.status === this.status());
      this.dataSource.paginator?.firstPage();
    });
  }

  /**
   * Sets the paginator and sorter of the roles and permissions table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: RoleRow, column: string): string => {
      switch (column) {
        case 'description':
          return row.description.toLowerCase();
        case 'status':
          return row.statusLabel.toLowerCase();
        default:
          return (row.role.name ?? '').toLowerCase();
      }
    };
  }

  /**
   * Shows the details of a role, or hides them when they are already shown.
   * @param id ID of the role.
   */
  toggleDetails(id: number): void {
    this.selectedId.update((selectedId) => (selectedId === id ? null : id));
    this.loadPermissions();
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
    this.loadPermissions();
  }

  /** Loads the permissions of the selected role. The Super user has them all, so there is nothing to count. */
  loadPermissions(): void {
    const row = this.selectedRow();
    this.permissionsToLoad.next(row && !row.superUser ? row.role.id : null);
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || this.statusControl.value !== 'ALL';
  }

  /** Clears the search and the filter. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.statusControl.setValue('ALL');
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
    if (this.configurationWizardService.showRolesandPermissionPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonAddRole, this.buttonAddRole.nativeElement, 'bottom', true);
      });
    }
    if (this.configurationWizardService.showRolesandPermissionList) {
      setTimeout(() => {
        this.showPopover(
          this.templateTableRolesandPermissions,
          this.tableRolesandPermissions.nativeElement,
          'top',
          true
        );
      });
    }
  }

  /**
   * Next Step (Users) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showRolesandPermissionPage = false;
    this.configurationWizardService.showRolesandPermissionList = false;
    this.configurationWizardService.showUsers = true;
    this.router.navigate(['/appusers']);
  }

  /**
   * Previous Step (Roles and Permission System Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showRolesandPermissionPage = false;
    this.configurationWizardService.showRolesandPermissionList = false;
    this.configurationWizardService.showRolesandPermission = true;
    this.router.navigate(['/system']);
  }

  private toRow(role: Role): RoleRow {
    const key = descriptionKey(role);
    const description = key ? this.translateService.instant(key) : (role.description ?? '');
    const status = roleStatus(role);
    const statusLabel = this.translateService.instant(ROLE_STATUS_LABELS[status]);
    return {
      role,
      description,
      status,
      statusLabel,
      superUser: isSuperUser(role),
      searchText: [
        role.name,
        description,
        statusLabel
      ].join(' ')
    };
  }
}
