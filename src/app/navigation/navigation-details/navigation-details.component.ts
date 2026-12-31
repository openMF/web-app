/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { merge, Observable, of, Subject } from 'rxjs';
import { catchError, filter, map, startWith, switchMap } from 'rxjs/operators';

/** Custom Imports */
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { NavigationService } from '../navigation.service';
import {
  memberStatus,
  NAVIGATION_KINDS,
  NavigationColumn,
  NavigationNode,
  NavigationStatus,
  segmentOf
} from '../navigation-tree';
import { AccountSection, toAccountSections } from './navigation-accounts';

interface Fact {
  label: string;
  value?: string | number;
  date?: unknown;
}

interface AccountsState {
  sections: AccountSection[];
  loading?: boolean;
  failed?: boolean;
}

/** Accounts of each type shown at first. */
const ACCOUNTS_SHOWN = 5;

/**
 * The details of the row that is open on the Navigation page, with its accounts.
 */
@Component({
  selector: 'mifosx-navigation-details',
  templateUrl: './navigation-details.component.html',
  styleUrls: ['./navigation-details.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    MatIconButton,
    MatProgressBar
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NavigationDetailsComponent {
  private navigationService = inject(NavigationService);

  readonly node = input.required<NavigationNode>();
  /** The list of what is under the row, once it is loaded. */
  readonly children = input<NavigationColumn>();
  readonly state = input<'ready' | 'loading' | 'failed'>('ready');

  readonly closed = output<void>();
  readonly retry = output<void>();

  readonly accountsShown = ACCOUNTS_SHOWN;
  readonly kinds = NAVIGATION_KINDS;
  readonly showClosed = signal(false);
  /** The types of accounts that are shown in full. */
  readonly expanded = signal<ReadonlySet<string>>(new Set());

  private readonly key = computed(() => segmentOf(this.node()));
  private readonly key$ = toObservable(this.key);
  private readonly accountsRetried = new Subject<void>();

  readonly kindLabel = computed(() => {
    const { kind, data } = this.node();
    return kind === 'staff' && data?.isLoanOfficer ? 'labels.inputs.Loan Officer' : NAVIGATION_KINDS[kind].label;
  });
  readonly page = computed(() => NAVIGATION_KINDS[this.node().kind].page?.(this.node().id));

  readonly status = computed<NavigationStatus | undefined>(() => {
    const { kind, data, status } = this.node();
    if (kind === 'staff' && data) {
      return data.isActive
        ? { label: 'labels.status.Active', tone: 'active' }
        : { label: 'labels.catalogs.Inactive', tone: 'closed' };
    }
    return memberStatus(data?.status) ?? status;
  });

  readonly facts = computed<Fact[]>(() => {
    const { kind, data } = this.node();
    const meeting = data?.collectionMeetingCalendar;
    const facts: Fact[] = [];
    if (data) {
      facts.push({ label: 'labels.inputs.Account No', value: data.accountNo });
      facts.push({ label: 'labels.inputs.External Id', value: data.externalId });
      if (kind === 'office') {
        facts.push({ label: 'labels.inputs.Parent Office', value: data.parentName });
        facts.push({ label: 'labels.inputs.Opened On', date: data.openingDate });
      } else {
        facts.push({ label: 'labels.inputs.Office', value: data.officeName });
        facts.push({ label: 'labels.inputs.Staff', value: data.staffName });
        facts.push({ label: 'labels.inputs.Center', value: data.centerName });
        facts.push({ label: 'labels.inputs.Joined On', date: data.joiningDate });
        facts.push({ label: 'labels.inputs.Activation Date', date: data.activationDate });
        facts.push({ label: 'labels.inputs.Date of Birth', date: data.dateOfBirth });
        facts.push({ label: 'labels.inputs.Mobile Number', value: data.mobileNo });
        facts.push({ label: 'labels.inputs.Next Meeting Date', date: meeting?.nextTenRecurringDates?.[0] });
        facts.push({ label: 'labels.inputs.Meeting Frequency', value: meeting?.humanReadable });
      }
    }
    return facts.filter((fact) => fact.value || fact.date);
  });

  /** How many staff members, centers, groups or clients are under the row. */
  readonly counts = computed<Fact[]>(() => {
    const children = this.children();
    if (!children) {
      return [];
    }
    if (children.clients) {
      return [{ label: children.title, value: children.clients.total }];
    }
    return children.sections
      .map(({ label, nodes }) => ({ label: label ?? children.title, value: nodes.filter((node) => node.name).length }))
      .filter((count, index) => index === 0 || count.value > 0);
  });

  /** The activity of a center, from a report that not every user can run. */
  readonly summary = toSignal(
    this.key$.pipe(
      switchMap(() => {
        const { kind, id } = this.node();
        return kind === 'center'
          ? this.navigationService.getCenterSummary(id).pipe(
              map((rows: any[]) => rows?.[0]),
              catchError(() => of(undefined)),
              startWith(undefined)
            )
          : of(undefined);
      })
    )
  );
  readonly summaryTiles = computed(() => {
    const summary = this.summary();
    return summary
      ? [
          { label: 'labels.inputs.Number of Active Clients', value: summary.activeClients },
          { label: 'labels.inputs.Number of Active Client Loans', value: summary.activeClientLoans },
          { label: 'labels.inputs.Number of Active Client Borrowers', value: summary.activeClientBorrowers },
          {
            label: 'labels.inputs.Number of Active Overdue Client Loans',
            value: summary.overdueClientLoans,
            alert: true
          },
          { label: 'labels.inputs.Number of Active Overdue Group Loans', value: summary.overdueGroupLoans, alert: true }
        ]
      : [];
  });

  readonly accounts = toSignal(
    merge(this.key$, this.accountsRetried.pipe(map(() => this.key()))).pipe(
      switchMap(() => this.loadAccounts(this.node()))
    ),
    { initialValue: { sections: [] } as AccountsState }
  );
  readonly closedCount = computed(
    () =>
      this.accounts()
        .sections.flatMap((section) => section.accounts)
        .filter((account) => account.closed).length
  );
  readonly accountSections = computed(() =>
    this.accounts()
      .sections.map((section) => {
        const accounts = section.accounts.filter((account) => this.showClosed() || !account.closed);
        const isExpanded = this.expanded().has(section.label);
        return {
          label: section.label,
          total: accounts.length,
          accounts: isExpanded ? accounts : accounts.slice(0, ACCOUNTS_SHOWN)
        };
      })
      .filter((section) => section.total)
  );

  constructor() {
    this.key$.pipe(filter(() => this.expanded().size > 0)).subscribe(() => this.expanded.set(new Set()));
  }

  expand(label: string) {
    this.expanded.update((expanded) => new Set(expanded).add(label));
  }

  retryAccounts() {
    this.accountsRetried.next();
  }

  private loadAccounts({ kind, id }: NavigationNode): Observable<AccountsState> {
    const request =
      kind === 'center'
        ? this.navigationService.getCenterAccounts(id)
        : kind === 'group'
          ? this.navigationService.getGroupAccounts(id)
          : kind === 'client'
            ? this.navigationService.getClientAccounts(id)
            : null;
    if (!request) {
      return of({ sections: [] });
    }
    return request.pipe(
      map((accounts): AccountsState => ({ sections: toAccountSections(kind, id, accounts) })),
      catchError(() => of<AccountsState>({ sections: [], failed: true })),
      startWith<AccountsState>({ sections: [], loading: true })
    );
  }
}
