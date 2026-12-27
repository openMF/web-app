/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  WritableSignal,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports. */
import { Subscription } from 'rxjs';
import { finalize, map } from 'rxjs/operators';

/** Custom Services. */
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { nameInitials } from 'app/core/utils/name-initials';
import { HasRunningCommand } from 'app/loans/glim-account/stay-while-submitting.guard';
import { SettingsService } from 'app/settings/settings.service';
import { warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { OrganizationService } from '../organization.service';
import {
  LOAN_FILTERS,
  LoanFilter,
  LoanOfficer,
  LoanRow,
  compareWorkload,
  isSubmittedAfter,
  matchesFilter,
  toLoanRows
} from './loan-handover';

/** Something the page loads after a choice in the form. */
interface Loadable<T> {
  status: 'idle' | 'loading' | 'loaded' | 'failed';
  items: T[];
}

/**
 * Bulk Loan Reassignment component.
 *
 * A board to hand loans over from one loan officer to another. The loans of the current officer are on one
 * side and the picked ones on the other, with the workload of both officers before and after.
 */
@Component({
  selector: 'mifosx-bulk-loan-reassignmnet',
  templateUrl: './bulk-loan-reassignmnet.component.html',
  styleUrls: ['./bulk-loan-reassignmnet.component.scss'],
  providers: [DecimalPipe],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
    MatProgressBar,
    MatTooltip,
    NgTemplateOutlet
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BulkLoanReassignmnetComponent implements HasRunningCommand {
  private route = inject(ActivatedRoute);
  private organizationService = inject(OrganizationService);
  private destroyRef = inject(DestroyRef);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private router = inject(Router);
  private alertService = inject(AlertService);
  private authenticationService = inject(AuthenticationService);
  private pendingApproval = inject(PendingApprovalService);
  private translateService = inject(TranslateService);

  readonly filterLabels = LOAN_FILTERS;
  readonly initials = nameInitials;
  /** Minimum Date allowed. */
  readonly minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  readonly maxDate = this.settingsService.businessDate;

  /** Bulk Loan form. */
  readonly bulkLoanForm = new FormGroup({
    officeId: new FormControl<number | null>(null, Validators.required),
    assignmentDate: new FormControl<Date | null>(this.maxDate, Validators.required),
    fromLoanOfficerId: new FormControl<number | null>({ value: null, disabled: true }, Validators.required),
    toLoanOfficerId: new FormControl<number | null>({ value: null, disabled: true }, Validators.required)
  });
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly filterControl = new FormControl<LoanFilter>('ALL', { nonNullable: true });

  private readonly assignmentDate = toSignal(this.bulkLoanForm.controls.assignmentDate.valueChanges, {
    initialValue: this.bulkLoanForm.controls.assignmentDate.value
  });
  private readonly fromOfficerId = toSignal(this.bulkLoanForm.controls.fromLoanOfficerId.valueChanges, {
    initialValue: null
  });
  private readonly toOfficerId = toSignal(this.bulkLoanForm.controls.toLoanOfficerId.valueChanges, {
    initialValue: null
  });
  private readonly search = toSignal(this.searchControl.valueChanges, { initialValue: '' });
  private readonly filter = toSignal(this.filterControl.valueChanges.pipe(map((filter) => filter ?? 'ALL')), {
    initialValue: 'ALL' as LoanFilter
  });

  /** Office data. */
  readonly offices = toSignal(this.route.data.pipe(map((data) => data['offices'] as { id: number; name: string }[])), {
    initialValue: []
  });
  /** Loan officers of the picked office. */
  readonly officers = signal<Loadable<LoanOfficer>>({ status: 'idle', items: [] });
  /** Loans of the officer who hands over. */
  readonly fromLoans = signal<Loadable<LoanRow>>({ status: 'idle', items: [] });
  /** Loans that the receiving officer already has. */
  readonly toLoans = signal<Loadable<LoanRow>>({ status: 'idle', items: [] });
  /** Ids of the ticked loans. */
  private readonly pickedIds = signal<ReadonlySet<number>>(new Set());
  /** True while the request is running, so a second click can't send it again. */
  readonly isSubmitting = signal(false);

  readonly fromOfficer = computed(() => this.officers().items.find((officer) => officer.id === this.fromOfficerId()));
  readonly toOfficer = computed(() => this.officers().items.find((officer) => officer.id === this.toOfficerId()));
  /** The officers who can receive the loans. */
  readonly toOfficers = computed(() => this.officers().items.filter((officer) => officer.id !== this.fromOfficerId()));

  /** Loans that Fineract would refuse on the assignment date. */
  readonly blockedIds = computed(
    () =>
      new Set(
        this.fromLoans()
          .items.filter((loan) => isSubmittedAfter(loan, this.assignmentDate()))
          .map((loan) => loan.id)
      )
  );
  /** The loans to reassign. */
  readonly moving = computed(() =>
    this.fromLoans().items.filter((loan) => this.pickedIds().has(loan.id) && !this.blockedIds().has(loan.id))
  );
  readonly movingIds = computed(() => new Set(this.moving().map((loan) => loan.id)));

  private readonly searchedLoans = computed(() => {
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    return this.fromLoans().items.filter((loan) => words.every((word) => loan.searchText.includes(word)));
  });
  /** The filters with how many of the searched loans they match. */
  readonly filterCounts = computed(() =>
    (Object.keys(LOAN_FILTERS) as LoanFilter[]).map((filter) => ({
      filter,
      count: this.searchedLoans().filter((loan) => matchesFilter(loan, filter)).length
    }))
  );
  readonly visibleLoans = computed(() => this.searchedLoans().filter((loan) => matchesFilter(loan, this.filter())));

  private readonly selectableLoans = computed(() =>
    this.visibleLoans().filter((loan) => !this.blockedIds().has(loan.id))
  );
  private readonly pickedVisibleCount = computed(
    () => this.selectableLoans().filter((loan) => this.pickedIds().has(loan.id)).length
  );
  readonly canSelectAll = computed(() => this.selectableLoans().length > 0);
  readonly allSelected = computed(
    () => this.canSelectAll() && this.pickedVisibleCount() === this.selectableLoans().length
  );
  readonly someSelected = computed(() => this.pickedVisibleCount() > 0 && !this.allSelected());

  readonly fromWorkload = computed(() =>
    this.fromLoans().status === 'loaded'
      ? compareWorkload(
          this.fromLoans().items,
          this.fromLoans().items.filter((loan) => !this.movingIds().has(loan.id))
        )
      : []
  );
  readonly toWorkload = computed(() =>
    this.toLoans().status === 'loaded'
      ? compareWorkload(this.toLoans().items, [
          ...this.toLoans().items,
          ...this.moving()
        ])
      : []
  );

  /** Bound, so the shared "Failed to load" message can call them. */
  readonly retryOfficers = () => this.loadOfficers();
  readonly retryFromLoans = () => this.loadFromLoans();
  readonly retryToLoans = () => this.loadToLoans();

  /** Requests in flight, cancelled when another office or officer is picked. */
  private officersRequest?: Subscription;
  private fromRequest?: Subscription;
  private toRequest?: Subscription;

  constructor() {
    // Clicking the selected chip clears the filter, which then selects All again.
    this.filterControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((filter) => {
      if (filter == null) {
        this.filterControl.setValue('ALL');
      }
    });
    warnBeforeUnload({
      hasUnsavedChanges: () => this.isCommandRunning() && !!this.authenticationService.getCredentials()
    });
  }

  /** Whether the reassignment was sent and not answered yet. Leaving the page then would lose its outcome. */
  isCommandRunning(): boolean {
    return this.isSubmitting();
  }

  /** Loads the loan officers of the picked office. Those of the previous office no longer apply. */
  loadOfficers() {
    const { officeId, fromLoanOfficerId, toLoanOfficerId } = this.bulkLoanForm.controls;
    this.officersRequest?.unsubscribe();
    fromLoanOfficerId.reset();
    toLoanOfficerId.reset();
    fromLoanOfficerId.disable();
    toLoanOfficerId.disable();
    this.loadFromLoans();
    this.loadToLoans();
    this.officers.set({ status: 'loading', items: [] });
    this.officersRequest = this.organizationService
      .getOfficeTemplate(String(officeId.value))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (template: { loanOfficerOptions?: LoanOfficer[] }) => {
          this.officers.set({ status: 'loaded', items: template.loanOfficerOptions ?? [] });
          fromLoanOfficerId.enable();
          toLoanOfficerId.enable();
        },
        error: () => this.officers.set({ status: 'failed', items: [] })
      });
  }

  /**
   * Loads the loans of the officer who hands over. The loans picked so far belong to the previous officer,
   * and Fineract refuses the whole batch when one of them is in it.
   */
  loadFromLoans() {
    const { fromLoanOfficerId, toLoanOfficerId } = this.bulkLoanForm.controls;
    this.pickedIds.set(new Set());
    this.searchControl.reset();
    this.filterControl.reset();
    if (toLoanOfficerId.value != null && toLoanOfficerId.value === fromLoanOfficerId.value) {
      toLoanOfficerId.reset();
      this.loadToLoans();
    }
    this.fromRequest?.unsubscribe();
    this.fromRequest = this.loadLoans(fromLoanOfficerId.value, this.fromLoans);
  }

  /** Loads the loans that the receiving officer already has, to show the workload. */
  loadToLoans() {
    this.toRequest?.unsubscribe();
    this.toRequest = this.loadLoans(this.bulkLoanForm.controls.toLoanOfficerId.value, this.toLoans);
  }

  private loadLoans(officerId: number | null, target: WritableSignal<Loadable<LoanRow>>): Subscription | undefined {
    if (officerId == null) {
      target.set({ status: 'idle', items: [] });
      return undefined;
    }
    target.set({ status: 'loading', items: [] });
    return this.organizationService
      .getOfficerTemplate(String(officerId), String(this.bulkLoanForm.controls.officeId.value))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (template) => target.set({ status: 'loaded', items: toLoanRows(template) }),
        error: () => target.set({ status: 'failed', items: [] })
      });
  }

  /** Picks the loan, or puts it back. */
  toggleLoan(loanId: number) {
    this.setPicked([loanId], !this.pickedIds().has(loanId));
  }

  /** Picks the loans that match the search and filter, or puts them back when all of them are picked. */
  toggleAll() {
    this.setPicked(
      this.selectableLoans().map((loan) => loan.id),
      !this.allSelected()
    );
  }

  clearSelection() {
    this.pickedIds.set(new Set());
  }

  clearFilters() {
    this.searchControl.reset();
    this.filterControl.reset();
  }

  private setPicked(loanIds: number[], picked: boolean) {
    const ids = new Set(this.pickedIds());
    loanIds.forEach((id) => (picked ? ids.add(id) : ids.delete(id)));
    this.pickedIds.set(ids);
  }

  /**
   * Submits bulk loan reassignment form.
   */
  submit() {
    if (this.bulkLoanForm.invalid || !this.moving().length || this.isSubmitting()) {
      return;
    }
    const { assignmentDate, fromLoanOfficerId, toLoanOfficerId } = this.bulkLoanForm.getRawValue();
    const dateFormat = this.settingsService.dateFormat;
    this.isSubmitting.set(true);
    this.organizationService
      .createLoanReassignment({
        assignmentDate: this.dateUtils.formatDate(assignmentDate, dateFormat),
        fromLoanOfficerId,
        toLoanOfficerId,
        loans: this.moving().map((loan) => loan.id),
        dateFormat,
        locale: this.settingsService.language.code
      })
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response: { rollbackTransaction?: boolean } | null) => {
          // A batch has no resource id even when it ran, so only the rollback tells that a checker has to approve it.
          if (response?.rollbackTransaction) {
            this.pendingApproval.notify(response);
          } else {
            this.alertService.alert({
              type: 'success',
              message: this.translateService.instant('labels.heading.Saved Successfully')
            });
          }
          // The request is answered, so the page may be left.
          this.isSubmitting.set(false);
          this.router.navigate(['../'], { relativeTo: this.route });
        },
        // The error is shown by the error handler; the picked loans stay, to send them again.
        error: () => {}
      });
  }
}
