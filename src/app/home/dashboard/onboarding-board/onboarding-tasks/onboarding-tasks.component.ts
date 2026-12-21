/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { forkJoin, Observable, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TasksService } from 'app/tasks/tasks.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import { maskClientName, validEnrollmentId } from '../onboarding-pipeline.model';

interface OnboardingTask {
  typeLabel: string;
  customer: string;
  reference: string;
  office: string;
  status: string;
  route: (string | number)[] | null;
}

interface TaskStatus {
  id?: number;
  value?: string;
  code?: string;
}

interface PendingClient {
  id: number;
  displayName: string;
  accountNo: string;
  officeName: string;
  status?: TaskStatus;
}

interface PendingSavingsAccount {
  id: number;
  clientId?: number | string | null;
  clientName?: string | null;
  groupId?: number | string | null;
  groupName?: string | null;
  accountNo: string;
  officeName: string;
  status?: TaskStatus;
}

interface PageResponse<T> {
  pageItems?: T[];
}

interface OnboardingResponses {
  clients?: PageResponse<PendingClient>;
  savings?: PageResponse<PendingSavingsAccount>;
}

type OnboardingRequests = Partial<{
  clients: Observable<PageResponse<PendingClient>>;
  savings: Observable<PageResponse<PendingSavingsAccount>>;
}>;

/** Read-only consultation for pending client and savings records outside the Financial Panel. */
@Component({
  selector: 'mifosx-onboarding-tasks',
  standalone: true,
  templateUrl: './onboarding-tasks.component.html',
  styleUrls: ['./onboarding-tasks.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatButton,
    MatIcon,
    MatProgressSpinner,
    MatTableModule,
    RouterLink
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OnboardingTasksComponent implements OnInit {
  private authenticationService = inject(AuthenticationService);
  private tasksService = inject(TasksService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  searchControl = new FormControl('', { nonNullable: true });
  displayedColumns = [
    'type',
    'customer',
    'reference',
    'office',
    'status',
    'action'
  ];
  tasks: OnboardingTask[] = [];
  filteredTasks: OnboardingTask[] = [];
  loading = true;
  loadError = false;

  ngOnInit(): void {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.applyFilter());
    this.loadTasks();
  }

  loadTasks(): void {
    this.loading = true;
    this.loadError = false;

    const requests: OnboardingRequests = {};
    if (this.hasPermission('READ_CLIENT')) requests.clients = this.tasksService.getGroupedClientsData();
    if (this.hasPermission('READ_SAVINGSACCOUNT')) requests.savings = this.tasksService.getAllSavingsToBeApproved();

    const taskRequests: Observable<OnboardingResponses> =
      Object.keys(requests).length > 0 ? forkJoin(requests) : of({});

    taskRequests.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.tasks = [
          ...this.mapClients(response.clients?.pageItems ?? []),
          ...this.mapSavings(response.savings?.pageItems ?? [])
        ];
        this.applyFilter();
        this.loading = false;
        this.changeDetectorRef.markForCheck();
      },
      error: () => {
        this.tasks = [];
        this.filteredTasks = [];
        this.loading = false;
        this.loadError = true;
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  private applyFilter(): void {
    const filter = this.searchControl.value.trim().toLowerCase();
    this.filteredTasks = filter
      ? this.tasks.filter((task) =>
          [
            task.customer,
            task.reference,
            task.office,
            task.status
          ].some((value) =>
            String(value ?? '')
              .toLowerCase()
              .includes(filter)
          )
        )
      : this.tasks;
    this.changeDetectorRef.markForCheck();
  }

  private hasPermission(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) return true;
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return (
      permissions.includes('ALL_FUNCTIONS') ||
      permissions.includes(permission) ||
      (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ'))
    );
  }

  private mapClients(clients: PendingClient[]): OnboardingTask[] {
    return clients.map((client) => ({
      typeLabel: 'labels.inputs.Client Approval',
      customer: this.displayedName(client.displayName),
      reference: client.accountNo,
      office: client.officeName,
      status: client.status?.value ?? client.status?.code ?? '',
      route: validEnrollmentId(client.id) ? [
            '/clients',
            client.id,
            'general'
          ] : null
    }));
  }

  private mapSavings(accounts: PendingSavingsAccount[]): OnboardingTask[] {
    return accounts
      .filter((account) => account.status?.id === 100 || account.status?.id === 200)
      .map((account) => ({
        typeLabel: 'labels.text.Savings',
        customer: this.displayedName(account.clientName ?? account.groupName),
        reference: account.accountNo,
        office: account.officeName,
        status: account.status?.value ?? account.status?.code ?? '',
        route: this.accountRoute(account.id, account.clientId, account.groupId)
      }));
  }

  private accountRoute(
    accountId: number,
    clientId: number | string | null | undefined,
    groupId: number | string | null | undefined
  ): (string | number)[] | null {
    if (!validEnrollmentId(accountId)) return null;
    if (validEnrollmentId(clientId)) return [
        '/clients',
        clientId,
        'savings-accounts',
        accountId
      ];
    if (validEnrollmentId(groupId)) return [
        '/groups',
        groupId,
        'savings-accounts',
        accountId
      ];
    return null;
  }

  private displayedName(value: string | null | undefined): string {
    const name = value ?? '';
    return environment.complianceHideClientData ? maskClientName(name) : name;
  }
}
