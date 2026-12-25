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
  DestroyRef,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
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
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { EMPTY } from 'rxjs';
import { debounceTime, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../organization.service';

/** Custom Components */
import { DeleteDialogComponent } from '../../shared/delete-dialog/delete-dialog.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** A payment type, as `GET /paymenttypes` returns it. */
export interface PaymentType {
  id: number;
  name: string;
  description?: string;
  codeName?: string;
  isCashPayment: boolean;
  isSystemDefined: boolean;
  position: number;
}

/** Which payment types are shown, by whether they are cash. */
type MethodFilter = 'ALL' | 'CASH' | 'OTHER';

/** Which payment types are shown, by who created them. */
type OriginFilter = 'ALL' | 'SYSTEM' | 'CUSTOM';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * Payment Types component.
 *
 * Shows the payment types with a search and filters for cash payments and for who created them.
 */
@Component({
  selector: 'mifosx-payment-types',
  templateUrl: './payment-types.component.html',
  styleUrls: ['./payment-types.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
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
export class PaymentTypesComponent implements OnInit {
  private organizationService = inject(OrganizationService);
  private pendingApproval = inject(PendingApprovalService);
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);

  /** Columns to be displayed in payment types table. */
  readonly displayedColumns: string[] = [
    'name',
    'isCashPayment',
    'isSystemDefined',
    'position',
    'actions'
  ];

  readonly methods: MethodFilter[] = [
    'ALL',
    'CASH',
    'OTHER'
  ];
  readonly methodLabels: Record<MethodFilter, string> = {
    ALL: 'labels.buttons.All',
    CASH: 'labels.inputs.Cash',
    OTHER: 'labels.text.Others'
  };
  readonly origins: OriginFilter[] = [
    'ALL',
    'SYSTEM',
    'CUSTOM'
  ];
  readonly originLabels: Record<OriginFilter, string> = {
    ALL: 'labels.buttons.All',
    SYSTEM: 'labels.inputs.System Defined',
    CUSTOM: 'labels.inputs.Custom'
  };

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly methodControl = new FormControl<MethodFilter>('ALL', { nonNullable: true });
  readonly originControl = new FormControl<OriginFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly method = this.filterValue(this.methodControl);
  private readonly origin = this.filterValue(this.originControl);

  /** Payment Types data. */
  readonly paymentTypes = signal<PaymentType[]>([]);

  /** Payment types that match the search. */
  private readonly searched = computed(() => {
    const words = this.search().trim().toLowerCase().split(/\s+/);
    return this.paymentTypes().filter((paymentType) => {
      const text = [
        paymentType.name,
        paymentType.description,
        paymentType.codeName
      ]
        .join(' ')
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
  });

  /** Payment types of each method, among those that match the other filters. */
  readonly methodCounts = computed(() =>
    this.countBy(
      this.searched().filter((paymentType) => this.matchesOrigin(paymentType)),
      this.methodOf
    )
  );

  /** Payment types of each origin, among those that match the other filters. */
  readonly originCounts = computed(() =>
    this.countBy(
      this.searched().filter((paymentType) => this.matchesMethod(paymentType)),
      this.originOf
    )
  );

  /** Data source for payment types table. */
  readonly dataSource = new MatTableDataSource<PaymentType>([]);

  /** Paginator for payment types table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for payment types table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the payment types data from `resolve`.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { paymentTypes?: PaymentType[] }) => {
      this.paymentTypes.set(data.paymentTypes ?? []);
    });
    effect(() => {
      this.dataSource.data = this.searched().filter(
        (paymentType) => this.matchesMethod(paymentType) && this.matchesOrigin(paymentType)
      );
    });
  }

  /**
   * Sets the paginator and sorter of the payment types table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (paymentType: PaymentType, column: string): string | number => {
      switch (column) {
        case 'isCashPayment':
          return this.methodOf(paymentType);
        case 'isSystemDefined':
          return this.originOf(paymentType);
        case 'position':
          return paymentType.position;
        default:
          return paymentType.name.toLowerCase();
      }
    };
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() || this.methodControl.value !== 'ALL' || this.originControl.value !== 'ALL'
    );
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.methodControl.setValue('ALL');
    this.originControl.setValue('ALL');
  }

  /**
   * Description of a payment type, or nothing when it only repeats the name.
   * @param paymentType The payment type.
   */
  descriptionOf(paymentType: PaymentType): string {
    const description = paymentType.description?.trim() ?? '';
    return description.toLowerCase() === paymentType.name.trim().toLowerCase() ? '' : description;
  }

  methodOf(paymentType: PaymentType): MethodFilter {
    return paymentType.isCashPayment ? 'CASH' : 'OTHER';
  }

  originOf(paymentType: PaymentType): OriginFilter {
    return paymentType.isSystemDefined ? 'SYSTEM' : 'CUSTOM';
  }

  /**
   * Deletes the payment type, once the user confirms.
   * @param paymentType Payment type to be deleted.
   */
  deletePaymentType(paymentType: PaymentType): void {
    this.dialog
      .open(DeleteDialogComponent, { data: { deleteContext: paymentType.name } })
      .afterClosed()
      .pipe(
        switchMap((response?: { delete?: boolean }) =>
          response?.delete ? this.organizationService.deletePaymentType(String(paymentType.id)) : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response: unknown) => {
        // A delete queued for a checker has not happened yet, so the payment type stays in the list.
        if (this.pendingApproval.handle(response)) {
          return;
        }
        this.paymentTypes.update((paymentTypes) => paymentTypes.filter(({ id }) => id !== paymentType.id));
      });
  }

  private matchesMethod(paymentType: PaymentType): boolean {
    return this.method() === 'ALL' || this.methodOf(paymentType) === this.method();
  }

  private matchesOrigin(paymentType: PaymentType): boolean {
    return this.origin() === 'ALL' || this.originOf(paymentType) === this.origin();
  }

  private countBy<T extends string>(paymentTypes: PaymentType[], key: (paymentType: PaymentType) => T) {
    const counts = new Map<T | 'ALL', number>().set('ALL', paymentTypes.length);
    paymentTypes.map(key).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    return counts;
  }

  /**
   * Value of a chip filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   */
  private filterValue<T extends string>(control: FormControl<T | 'ALL'>) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue('ALL');
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? 'ALL')), { initialValue: 'ALL' as T | 'ALL' });
  }
}
