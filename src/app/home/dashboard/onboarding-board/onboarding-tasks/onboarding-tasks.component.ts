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

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { isPendingOrApprovedAccountStatus, TasksService } from 'app/tasks/tasks.service';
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
  partialLoadError = false;
  private clientTasks: OnboardingTask[] = [];
  private savingsTasks: OnboardingTask[] = [];
  private clientsLoading = false;
  private savingsLoading = false;
  private clientsError = false;
  private savingsError = false;
  private loadGeneration = 0;

  ngOnInit(): void {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.applyFilter());
    this.loadTasks();
  }

  loadTasks(): void {
    const generation = ++this.loadGeneration;
    const canReadClients = this.hasPermission('READ_CLIENT');
    const canReadSavings = this.hasPermission('READ_SAVINGSACCOUNT');

    this.clientTasks = [];
    this.savingsTasks = [];
    this.clientsLoading = canReadClients;
    this.savingsLoading = canReadSavings;
    this.clientsError = false;
    this.savingsError = false;
    this.updateViewState();

    if (canReadClients) {
      this.tasksService
        .getGroupedClientsData()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response: PageResponse<PendingClient>) => {
            if (generation !== this.loadGeneration) return;
            this.clientTasks = this.mapClients(response?.pageItems ?? []);
            this.clientsLoading = false;
            this.updateViewState();
          },
          error: () => {
            if (generation !== this.loadGeneration) return;
            this.clientTasks = [];
            this.clientsLoading = false;
            this.clientsError = true;
            this.updateViewState();
          }
        });
    }

    if (canReadSavings) {
      this.tasksService
        .getAllSavingsToBeApproved()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response: PageResponse<PendingSavingsAccount>) => {
            if (generation !== this.loadGeneration) return;
            this.savingsTasks = this.mapSavings(response?.pageItems ?? []);
            this.savingsLoading = false;
            this.updateViewState();
          },
          error: () => {
            if (generation !== this.loadGeneration) return;
            this.savingsTasks = [];
            this.savingsLoading = false;
            this.savingsError = true;
            this.updateViewState();
          }
        });
    }
  }

  private updateViewState(): void {
    this.tasks = [
      ...this.clientTasks,
      ...this.savingsTasks
    ];
    const anyLoading = this.clientsLoading || this.savingsLoading;
    const anyError = this.clientsError || this.savingsError;
    this.loading = this.tasks.length === 0 && anyLoading;
    this.loadError = this.tasks.length === 0 && !anyLoading && anyError;
    this.partialLoadError = this.tasks.length > 0 && anyError;
    this.applyFilter();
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
      .filter((account) => isPendingOrApprovedAccountStatus(account.status))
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
