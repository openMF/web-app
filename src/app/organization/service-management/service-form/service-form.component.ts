/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, catchError, concatMap, defer, finalize, forkJoin, from, of, tap, throwError } from 'rxjs';
import { isEqual, pickBy } from 'lodash';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { RequirementsEditorComponent } from '../requirements-editor/requirements-editor.component';
import {
  RequirementForm,
  createRequirementForm,
  displayOrders,
  requiredText,
  toRequirementInput
} from '../requirements-editor/requirement-form';
import {
  CODE_DUPLICATE,
  CODE_IMMUTABLE,
  CatalogNotice,
  REQUIREMENT_NOT_FOUND,
  backendMessage,
  hasErrorCode,
  isOutcomeUnknown
} from '../service-catalog-errors';
import { canUseCatalog } from '../service-catalog.guard';
import {
  CatalogServiceInput,
  CodeOption,
  SERVICE_CATEGORY_CODE,
  ServiceCatalogService,
  ServiceRequirementInput
} from '../service-catalog.service';

/** Fields of `current` that differ from `saved`; the backend keeps every field left out of an update. */
function changedFields<T extends object>(current: T, saved: T | undefined): Partial<T> {
  return pickBy(current, (value, key) => !isEqual(value, saved?.[key as keyof T])) as Partial<T>;
}

/**
 * Creates or edits a catalog service together with its requirements (WEB-1629).
 *
 * The backend has no request that saves both, so a save sends one request per change. `savedService` and
 * `savedRequirements` follow each success: saving again after a failure sends only what is still missing.
 */
@Component({
  selector: 'mifosx-service-form',
  templateUrl: './service-form.component.html',
  styleUrls: ['./service-form.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressSpinnerModule,
    RequirementsEditorComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServiceFormComponent implements OnInit, HasUnsavedChanges {
  private readonly catalog = inject(ServiceCatalogService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly permissions = inject(AuthenticationService).getCredentials()?.permissions ?? [];

  readonly canAddRequirement = canUseCatalog(this.permissions, 'CREATE');
  readonly canRemoveSavedRequirement = canUseCatalog(this.permissions, 'DELETE');
  readonly categoryCode = SERVICE_CATEGORY_CODE;
  readonly isEdit = this.route.snapshot.paramMap.has('serviceId');

  readonly form = this.formBuilder.nonNullable.group({
    code: [
      '',
      requiredText(100)
    ],
    name: [
      '',
      requiredText(255)
    ],
    description: '',
    categoryCvId: this.formBuilder.control<number | null>(null),
    customerInstructions: '',
    active: true,
    requirements: new FormArray<RequirementForm>([])
  });

  readonly state = signal<'loading' | 'ready' | 'notFound' | 'error'>('loading');
  readonly saving = signal(false);
  /** A request ended without an answer: saving again could add the same requirement twice. */
  readonly outcomeUnknown = signal(false);
  readonly notice = signal<CatalogNotice | null>(null);
  readonly categories = signal<CodeOption[] | null>([]);
  readonly documentTypes = signal<CodeOption[] | null>([]);

  private serviceId: number | null = this.isEdit ? Number(this.route.snapshot.paramMap.get('serviceId')) : null;
  private savedService?: CatalogServiceInput;
  private readonly savedRequirements = new Map<number, ServiceRequirementInput>();

  constructor() {
    warnBeforeUnload(this);
  }

  get requirements(): FormArray<RequirementForm> {
    return this.form.controls.requirements;
  }

  ngOnInit(): void {
    this.catalog
      .getCodeLists()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ categories, documentTypes }) => {
        this.categories.set(categories);
        this.documentTypes.set(documentTypes);
      });
    if (this.isEdit) {
      this.load();
    } else {
      this.state.set('ready');
    }
  }

  load(): void {
    this.state.set('loading');
    forkJoin({
      service: this.catalog.getService(this.serviceId),
      requirements: this.catalog.getRequirements(this.serviceId)
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ service, requirements }) => {
          this.form.patchValue({
            code: service.code,
            name: service.name,
            description: service.description ?? '',
            categoryCvId: service.categoryCvId ?? null,
            customerInstructions: service.customerInstructions ?? '',
            active: service.active
          });
          this.savedService = this.serviceInput();
          for (const requirement of requirements) {
            const row = createRequirementForm(requirement);
            this.requirements.push(row);
            this.savedRequirements.set(requirement.id, toRequirementInput(row, requirement.displayOrder));
          }
          this.state.set('ready');
        },
        error: (error: unknown) =>
          this.state.set(error instanceof HttpErrorResponse && error.status === 404 ? 'notFound' : 'error')
      });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty;
  }

  /** Active categories, plus the one already chosen, so saving never drops it silently. */
  categoryOptions(): { id: number; name: string }[] {
    const selected = this.form.controls.categoryCvId.value;
    const known = this.categories() ?? [];
    const options: { id: number; name: string }[] = known.filter(
      (category) => category.active || category.id === selected
    );
    return selected === null || known.some((category) => category.id === selected) ? options : [
          ...options,
          { id: selected, name: `#${selected}` }
        ];
  }

  save(): void {
    if (this.saving() || this.outcomeUnknown()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    let completed = 0;
    this.saving.set(true);
    this.notice.set(null);
    from(this.pendingRequests())
      .pipe(
        concatMap((request) => request.pipe(tap(() => completed++))),
        // Placed before `takeUntilDestroyed`, which also completes when the user leaves during a save.
        tap({
          complete: () => {
            this.form.markAsPristine();
            this.router.navigate(['/organization/service-management']);
          }
        }),
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({ error: (error: unknown) => this.showSaveError(error, completed > 0) });
  }

  /** The requests that turn what is saved into what is on screen, in the order they must run. */
  private pendingRequests(): Observable<unknown>[] {
    const requests: Observable<unknown>[] = [];
    const service = this.serviceInput();
    const serviceChanges = changedFields(service, this.savedService);
    if (this.serviceId === null) {
      requests.push(
        this.catalog.createService(service).pipe(
          tap((id: number) => {
            this.serviceId = id;
            this.savedService = service;
          })
        )
      );
    } else if (Object.keys(serviceChanges).length) {
      requests.push(
        this.catalog.updateService(this.serviceId, serviceChanges).pipe(tap(() => (this.savedService = service)))
      );
    }

    const rows = this.requirements.controls;
    const shownIds = new Set(rows.map((row) => row.controls.id.value));
    for (const id of this.savedRequirements.keys()) {
      if (!shownIds.has(id)) {
        requests.push(
          defer(() => this.catalog.deleteRequirement(this.serviceId, id)).pipe(
            // Someone else already removed it, which is the result this save asks for.
            catchError((error: unknown) =>
              hasErrorCode(error, REQUIREMENT_NOT_FOUND) ? of(null) : throwError(() => error)
            ),
            tap(() => this.savedRequirements.delete(id))
          )
        );
      }
    }

    const orders = displayOrders(rows.map((row) => row.getRawValue()));
    rows.forEach((row, index) => {
      const requirement = toRequirementInput(row, orders[index]);
      const id = row.controls.id.value;
      if (id === null) {
        // The service ID is only known once the service itself has been created.
        requests.push(
          defer(() => this.catalog.createRequirement(this.serviceId, requirement)).pipe(
            tap((newId: number) => this.markSaved(row, newId, requirement))
          )
        );
        return;
      }
      const changes = changedFields(requirement, this.savedRequirements.get(id));
      if (Object.keys(changes).length) {
        requests.push(
          defer(() => this.catalog.updateRequirement(this.serviceId, id, changes)).pipe(
            tap(() => this.markSaved(row, id, requirement))
          )
        );
      }
    });
    return requests;
  }

  private markSaved(row: RequirementForm, id: number, requirement: ServiceRequirementInput): void {
    this.savedRequirements.set(id, requirement);
    row.patchValue({ id, displayOrder: requirement.displayOrder });
  }

  private serviceInput(): CatalogServiceInput {
    const { requirements, ...value } = this.form.getRawValue();
    return {
      ...value,
      code: value.code.trim(),
      name: value.name.trim(),
      description: value.description.trim() || null,
      customerInstructions: value.customerInstructions.trim() || null
    };
  }

  private showSaveError(error: unknown, partlySaved: boolean): void {
    if (isOutcomeUnknown(error)) {
      this.outcomeUnknown.set(true);
      this.notice.set({ key: 'serviceManagement.errors.outcomeUnknown', tone: 'error' });
      return;
    }
    for (const [
      backendCode,
      errorName
    ] of [
      [
        CODE_DUPLICATE,
        'duplicate'
      ],
      [
        CODE_IMMUTABLE,
        'immutable'
      ]
    ]) {
      if (hasErrorCode(error, backendCode)) {
        this.form.controls.code.setErrors({ [errorName]: true });
        this.form.controls.code.markAsTouched();
        this.notice.set({
          key: `serviceManagement.errors.${errorName}`,
          params: { code: this.savedService?.code },
          tone: 'error'
        });
        return;
      }
    }
    this.notice.set({
      key: partlySaved ? 'serviceManagement.errors.partlySaved' : 'serviceManagement.errors.save',
      detail: backendMessage(error),
      tone: 'error'
    });
  }
}
