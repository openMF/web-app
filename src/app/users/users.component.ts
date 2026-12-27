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
  OnInit,
  TemplateRef,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatSelectTrigger } from '@angular/material/select';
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

/** rxjs Imports */
import { of, timer } from 'rxjs';
import { debounce } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../configuration-wizard/configuration-wizard.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { matchesSearch } from '../system/codes/code-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** How many roles of a user the table shows. The details panel shows all of them. */
export const MAX_SHOWN_ROLES = 2;

/** Values of the role filter that are not the ID of a role. */
const ALL_ROLES = 'ALL';
const NO_ROLE = 'NONE';
type RoleFilter = number | typeof ALL_ROLES | typeof NO_ROLE;

/** A role of a user. */
export interface UserRole {
  id: number;
  name: string;
  description?: string;
}

/** A user, as `GET /users` returns it. */
export interface User {
  id: number;
  username: string;
  firstname?: string;
  lastname?: string;
  email?: string;
  officeName?: string;
  passwordNeverExpires?: boolean;
  isSelfServiceUser?: boolean;
  selectedRoles?: UserRole[];
  /** The employee that the user is linked to. */
  staff?: {
    displayName?: string;
    mobileNo?: string;
    isLoanOfficer?: boolean;
  };
}

/** A user with what the table shows and filters by. */
interface UserRow {
  user: User;
  name: string;
  initials: string;
  roles: UserRole[];
  searchText: string;
}

/**
 * Users component.
 *
 * Shows the users with a search, filters for their office and role, and a panel with the details
 * and the roles of the selected user.
 */
@Component({
  selector: 'mifosx-users',
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatIconButton,
    MatPrefix,
    MatSelectTrigger,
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
export class UsersComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private popoverService = inject(PopoverService);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in users table. */
  readonly displayedColumns: string[] = [
    'name',
    'username',
    'email',
    'officeName',
    'roles',
    'actions'
  ];
  readonly maxShownRoles = MAX_SHOWN_ROLES;
  readonly allRoles = ALL_ROLES;
  readonly noRole = NO_ROLE;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  /** Name of the office to show the users of, or an empty text for all of them. */
  readonly officeControl = new FormControl('', { nonNullable: true });
  readonly roleControl = new FormControl<RoleFilter>(ALL_ROLES, { nonNullable: true });

  /** Search text to filter by. An empty search applies at once, so that clearing the filters shows the users again. */
  private readonly search = toSignal(
    this.searchControl.valueChanges.pipe(debounce((text) => (text ? timer(SEARCH_DEBOUNCE_MS) : of(0)))),
    { initialValue: '' }
  );
  private readonly office = toSignal(this.officeControl.valueChanges, { initialValue: '' });
  private readonly role = toSignal(this.roleControl.valueChanges, { initialValue: ALL_ROLES as RoleFilter });

  /** Users data. */
  readonly users = signal<User[]>([]);
  private readonly rows = computed(() => this.users().map((user) => this.toRow(user)));

  /** Offices that have users. */
  readonly offices = computed(() =>
    [...new Set(this.users().map((user) => user.officeName ?? ''))].filter(Boolean).sort((a, b) => a.localeCompare(b))
  );

  /** Roles that users have. */
  readonly roles = computed(() => {
    const roles = new Map(
      this.rows().flatMap((row) =>
        row.roles.map(
          (role) => [
              role.id,
              role
            ] as const
        )
      )
    );
    return [...roles.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
  readonly hasUsersWithoutRole = computed(() => this.rows().some((row) => !row.roles.length));
  readonly selectedRoleName = computed(() => this.roles().find((role) => role.id === this.role())?.name);

  /** Users that match the search and the filters. */
  private readonly filteredRows = computed(() =>
    this.rows().filter(
      (row) =>
        (!this.office() || row.user.officeName === this.office()) &&
        this.matchesRole(row, this.role()) &&
        matchesSearch(row.searchText, this.search())
    )
  );

  /** ID of the user shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  readonly selectedRow = computed(() => this.rows().find((row) => row.user.id === this.selectedId()) ?? null);

  /** Data source for users table. */
  readonly dataSource = new MatTableDataSource<UserRow>([]);

  private readonly table = viewChild.required('table', { read: ElementRef<HTMLElement> });

  /** Paginator for users table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for users table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create user button */
  @ViewChild('buttonCreateUser') buttonCreateUser: ElementRef<any>;
  /* Template for popover create user button */
  @ViewChild('templateButtonCreateUser') templateButtonCreateUser: TemplateRef<any>;
  /* Reference of users table */
  @ViewChild('usersTable') usersTable: ElementRef<any>;
  /* Template for popover on users table */
  @ViewChild('templateUsersTable') templateUsersTable: TemplateRef<any>;

  /**
   * Retrieves the users data from `resolve`.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { users?: User[] }) => {
      this.users.set(data.users ?? []);
    });

    effect(() => {
      this.dataSource.data = this.filteredRows();
      this.dataSource.paginator?.firstPage();
    });
  }

  /**
   * Sets the paginator and sorter of the users table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: UserRow, column: string): string => {
      switch (column) {
        case 'username':
          return (row.user.username ?? '').toLowerCase();
        case 'email':
          return (row.user.email ?? '').toLowerCase();
        case 'officeName':
          return (row.user.officeName ?? '').toLowerCase();
        case 'roles':
          return row.roles
            .map((role) => role.name)
            .join(' ')
            .toLowerCase();
        default:
          return row.name.toLowerCase();
      }
    };
  }

  /**
   * Shows the details of a user, or hides them when they are already shown.
   * @param id ID of the user.
   */
  toggleDetails(id: number): void {
    this.selectedId.update((selectedId) => (selectedId === id ? null : id));
  }

  /** Hides the details panel, and moves the keyboard focus from its Close button back to the row of the user. */
  closeDetails(): void {
    const table: HTMLElement = this.table().nativeElement;
    // The row is not in the table when it is on another page, or when the filters hide it.
    (table.querySelector<HTMLElement>('.users-row-selected') ?? table).focus();
    this.selectedId.set(null);
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || !!this.officeControl.value || this.roleControl.value !== ALL_ROLES;
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.officeControl.setValue('');
    this.roleControl.setValue(ALL_ROLES);
  }

  private matchesRole(row: UserRow, filter: RoleFilter): boolean {
    switch (filter) {
      case ALL_ROLES:
        return true;
      case NO_ROLE:
        return !row.roles.length;
      default:
        return row.roles.some((role) => role.id === filter);
    }
  }

  private toRow(user: User): UserRow {
    const names = [
      user.firstname,
      user.lastname
    ]
      .map((name) => name?.trim() ?? '')
      .filter(Boolean);
    const name = names.join(' ') || user.username;
    const roles = [...(user.selectedRoles ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    return {
      user,
      name,
      initials: (names.length ? names : [user.username])
        .map((part) => Array.from(part)[0])
        .join('')
        .toUpperCase(),
      roles,
      searchText: [
        name,
        user.username,
        user.email,
        user.officeName,
        user.staff?.displayName,
        ...roles.map((role) => role.name)
      ].join(' ')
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
    if (this.configurationWizardService.showUsers) {
      setTimeout(() => {
        this.showPopover(this.templateButtonCreateUser, this.buttonCreateUser.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showUsersList) {
      setTimeout(() => {
        this.showPopover(this.templateUsersTable, this.usersTable.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Create User Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showUsers = false;
    this.configurationWizardService.showUsersList = false;
    this.configurationWizardService.showUsersForm = true;
    this.router.navigate(['/appusers/create']);
  }

  /**
   * Previous Step (Roles and Permission Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showUsers = false;
    this.configurationWizardService.showUsersList = false;
    this.configurationWizardService.showRolesandPermissionList = true;
    this.router.navigate(['/system/roles-and-permissions']);
  }
}
