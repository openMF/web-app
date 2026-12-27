/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subscription, catchError, filter, finalize, from, map, mergeMap, of, switchMap } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  CatalogNotice,
  SERVICE_IN_USE,
  backendMessage,
  hasErrorCode,
  isOutcomeUnknown
} from '../service-catalog-errors';
import { canUseCatalog } from '../service-catalog.guard';
import { CatalogService, CodeOption, ServiceCatalogService } from '../service-catalog.service';

export type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

/** The catalog list carries no requirement counts, so they are read per service, a few at a time. */
const COUNT_REQUESTS_AT_ONCE = 4;

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();
}

/** Organization > Service Management: the services branches can offer (WEB-1629). */
@Component({
  selector: 'mifosx-service-list',
  templateUrl: './service-list.component.html',
  styleUrls: ['./service-list.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatProgressSpinnerModule,
    MatTableModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServiceListComponent implements OnInit {
  private readonly catalog = inject(ServiceCatalogService);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly permissions = inject(AuthenticationService).getCredentials()?.permissions ?? [];
  private countRequests?: Subscription;

  readonly canCreate = canUseCatalog(this.permissions, 'CREATE');
  readonly canUpdate = canUseCatalog(this.permissions, 'UPDATE');
  readonly canDelete = canUseCatalog(this.permissions, 'DELETE');
  readonly statuses: StatusFilter[] = [
    'ALL',
    'ACTIVE',
    'INACTIVE'
  ];
  readonly displayedColumns = [
    'code',
    'name',
    'category',
    'requirements',
    'status',
    ...(this.canUpdate || this.canDelete ? ['actions'] : [])
  ];
  readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    category: new FormControl<number | null>(null),
    status: new FormControl<StatusFilter>('ALL', { nonNullable: true })
  });
  private readonly filterValue = toSignal(this.filters.valueChanges.pipe(map(() => this.filters.getRawValue())), {
    initialValue: this.filters.getRawValue()
  });

  readonly services = signal<CatalogService[]>([]);
  readonly categories = signal<CodeOption[]>([]);
  /** Requirement count by service ID; `null` when it could not be read. */
  readonly requirementCounts = signal<Record<number, number | null>>({});
  readonly state = signal<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  readonly busy = signal(false);
  readonly notice = signal<CatalogNotice | null>(null);

  readonly filteredServices = computed(() => {
    const { search, category, status } = this.filterValue();
    const query = normalize(search.trim());
    return this.services().filter(
      (service) =>
        (!query || normalize(service.code).includes(query) || normalize(service.name).includes(query)) &&
        (category === null || service.categoryCvId === category) &&
        (status === 'ALL' || service.active === (status === 'ACTIVE'))
    );
  });

  ngOnInit(): void {
    this.catalog
      .getCodeLists()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ categories }) => this.categories.set(categories ?? []));
    this.load();
  }

  load(): void {
    this.countRequests?.unsubscribe();
    this.state.set('loading');
    this.catalog
      .getServices()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => {
          this.services.set(services);
          this.state.set('ready');
          this.loadRequirementCounts(services);
        },
        error: (error: unknown) => {
          this.services.set([]);
          this.state.set(error instanceof HttpErrorResponse && error.status === 404 ? 'unavailable' : 'error');
        }
      });
  }

  retry(): void {
    this.notice.set(null);
    this.load();
  }

  categoryName(service: CatalogService): string {
    return this.categories().find((category) => category.id === service.categoryCvId)?.name ?? '—';
  }

  changeStatus(service: CatalogService): void {
    const active = !service.active;
    this.confirm(
      active ? 'serviceManagement.dialogs.activateTitle' : 'serviceManagement.dialogs.deactivateTitle',
      active ? 'serviceManagement.dialogs.activate' : 'serviceManagement.dialogs.deactivate',
      service
    ).subscribe(() => this.setActive(service, active));
  }

  delete(service: CatalogService): void {
    this.dialog
      .open(DeleteDialogComponent, { data: { deleteContext: service.name } })
      .afterClosed()
      .pipe(
        filter((result) => result?.delete === true),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() =>
        this.run(this.catalog.deleteService(service.id), 'serviceManagement.notices.deleted', service, (error) => {
          if (!hasErrorCode(error, SERVICE_IN_USE)) {
            return false;
          }
          this.offerDeactivation(service);
          return true;
        })
      );
  }

  /** The backend only reports that a service is in use when its deletion is refused. */
  private offerDeactivation(service: CatalogService): void {
    if (!service.active || !this.canUpdate) {
      this.notice.set({
        key: service.active ? 'serviceManagement.notices.inUse' : 'serviceManagement.notices.inUseInactive',
        params: { name: service.name },
        tone: 'error'
      });
      return;
    }
    this.confirm(
      'serviceManagement.dialogs.inUseTitle',
      'serviceManagement.dialogs.deactivateInstead',
      service
    ).subscribe(() => this.setActive(service, false));
  }

  private setActive(service: CatalogService, active: boolean): void {
    this.run(
      this.catalog.setActive(service.id, active),
      active ? 'serviceManagement.notices.activated' : 'serviceManagement.notices.deactivated',
      service
    );
  }

  private confirm(headingKey: string, contextKey: string, service: CatalogService): Observable<unknown> {
    const params = { name: service.name };
    return this.translate
      .get(
        [
          headingKey,
          contextKey
        ],
        params
      )
      .pipe(
        switchMap((texts) =>
          this.dialog
            .open(ConfirmationDialogComponent, {
              data: { heading: texts[headingKey], dialogContext: texts[contextKey], type: 'Mild' }
            })
            .afterClosed()
        ),
        filter((result) => result?.confirm === true),
        takeUntilDestroyed(this.destroyRef)
      );
  }

  private run(
    request: Observable<unknown>,
    successKey: string,
    service: CatalogService,
    handleError: (error: unknown) => boolean = () => false
  ): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.notice.set(null);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.notice.set({ key: successKey, params: { name: service.name }, tone: 'success' });
          this.load();
        },
        error: (error: unknown) => {
          // `finalize` runs after this, too late for a follow-up change started by the handler.
          this.busy.set(false);
          if (isOutcomeUnknown(error)) {
            this.notice.set({ key: 'serviceManagement.errors.changeUnknown', tone: 'error' });
            this.load();
          } else if (!handleError(error)) {
            this.notice.set({
              key: 'serviceManagement.errors.change',
              detail: backendMessage(error),
              tone: 'error'
            });
          }
        }
      });
  }

  private loadRequirementCounts(services: CatalogService[]): void {
    this.requirementCounts.set({});
    this.countRequests = from(services)
      .pipe(
        mergeMap(
          ({ id }) =>
            this.catalog.getRequirements(id).pipe(
              map((requirements) => ({ id, count: requirements.length })),
              catchError(() => of({ id, count: null }))
            ),
          COUNT_REQUESTS_AT_ONCE
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ id, count }) => this.requirementCounts.update((counts) => ({ ...counts, [id]: count })));
  }
}
