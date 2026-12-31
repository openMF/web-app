/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  Subject,
  TimeoutError,
  catchError,
  distinctUntilChanged,
  finalize,
  map,
  of,
  startWith,
  switchMap,
  tap,
  timeout,
  timer
} from 'rxjs';
import {
  availableShares,
  applyFigureRules,
  createFigureForm,
  daysUntil,
  figurePayload,
  formVisibility,
  hydrateFigure,
  meetsThreshold,
  sectionNames,
  Section
} from './legal-figure-form';
import { LegalFigureRolesComponent } from './legal-figure-indicators.component';
import { criterionLabel, figureErrorCodes, figureReadError, personTypeLabel, roleLabel } from './legal-figure-labels';
import { GeoPlace } from 'app/shared/geo/geo.service';
import { normalizeMexicanTaxId, validMexicanRfc, validMexicanCurp } from 'app/shared/validators/mx-tax-id.validators';
import { LegalFigureGeoComponent } from './legal-figure-geo.component';
import {
  errorPrefix,
  idempotencyKey,
  uncertainWrite,
  writeDeadline,
  writeErrorKey,
  writeOutcome
} from './legal-figure-write';
import {
  ClientIdentity,
  ClientMatch,
  ClientSearchResult,
  CodeOption,
  FigureDetail,
  FigurePersonType,
  FigureWrite,
  Template
} from './legal-figures.models';
import { LegalFiguresService } from './legal-figures.service';
import { AttemptSlot, WriteAttempt } from './legal-figures-scope';

export interface FigureEditorData {
  companyId: number;
  companyName: string;
  figureId?: number;
  template: () => Template | undefined;
  templateError: () => string | undefined;
  refreshTemplate: () => void;
  attempt: AttemptSlot<WriteAttempt<FigureWrite>>;
}

interface SearchState {
  result: ClientSearchResult | null;
  error: string | null;
}

export type FigureEditorResult = 'committed' | 'pending' | { existingFigureId: number };

@Component({
  selector: 'mifosx-legal-figure-editor',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatAutocompleteModule,
    MatButtonToggleModule,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatIconButton,
    MatProgressBar,
    LegalFigureGeoComponent,
    LegalFigureRolesComponent
  ],
  templateUrl: './legal-figure-drawer.component.html',
  styleUrls: [
    './legal-figures.shared.scss',
    './legal-figure-drawer.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureDrawerComponent {
  readonly data = inject<FigureEditorData>(MAT_DIALOG_DATA);
  private readonly dialog = inject<MatDialogRef<LegalFigureDrawerComponent, FigureEditorResult>>(MatDialogRef);
  private readonly api = inject(LegalFiguresService);
  private readonly destroy = inject(DestroyRef);
  private readonly snackBar = inject(MatSnackBar);
  private readonly translation = inject(TranslateService);
  private readonly reload = new Subject<void>();
  private readonly link = new Subject<ClientMatch | null>();
  // An unconfirmed write survives closing the editor and is retried with the same body and key.
  readonly retained = signal(this.data.attempt.get());
  private undo?: MatSnackBarRef<TextOnlySnackBar>;
  // Prior values of only the identity fields that linking replaced.
  private linkSnapshot?: Partial<ReturnType<typeof this.form.controls.identity.getRawValue>>;
  private lockedFields = new Set<string>();

  readonly template = this.data.template;
  readonly form = createFigureForm(inject(FormBuilder), () => this.template()!);
  readonly fields = this.form.controls;
  readonly search = new FormControl<string | ClientMatch>('', { nonNullable: true });
  readonly settlement = signal<GeoPlace | null>(null);
  readonly notaryCity = signal<GeoPlace | null>(null);
  readonly detail = signal<FigureDetail | undefined>(undefined);
  readonly linked = signal<{ displayName: string; accountNo: string } | null>(null);
  readonly existingId = signal<number | null>(null);
  readonly issue = signal<string | null>(null);
  readonly loading = signal(!!this.data.figureId);
  readonly loadError = signal<string | null>(null);
  readonly linking = signal(false);
  readonly busy = signal(false);
  readonly uncertain = signal(!!this.retained());
  // What Retry will send, shown read-only while the form behind it stays inert.
  readonly retainedSummary = computed(() => {
    const payload = this.uncertain() ? this.retained()?.payload : undefined;
    if (!payload) return null;
    return {
      personType: payload.personType,
      name:
        payload.personType === 'NATURAL'
          ? [
              payload.firstName,
              payload.lastName,
              payload.secondLastName
            ]
              .filter(Boolean)
              .join(' ')
          : payload.legalName,
      rfc: payload.rfc,
      roles: payload.roles,
      shares: payload.shareholding?.shares ?? null
    };
  });
  readonly stale = signal(false);
  readonly writeError = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});
  readonly roleLabel = roleLabel;
  readonly criterionLabel = criterionLabel;
  readonly personTypeLabel = personTypeLabel;
  readonly displayClient = (value: string | ClientMatch) => (typeof value === 'string' ? value : value.displayName);

  private readonly changes = signal(0);
  readonly visibility = computed(() => {
    this.changes();
    return this.resolve();
  });
  readonly visibleSections = computed(() => sectionNames.filter((key) => this.visibility().sections[key]));
  readonly completed = computed(() => {
    this.changes();
    const backendFields = Object.keys(this.fieldErrors());
    return this.visibleSections().filter(
      (key) =>
        this.fields[key].valid &&
        !this.blockedSection(key) &&
        !backendFields.some((path) => path === key || path.startsWith(key + '.'))
    ).length;
  });
  readonly allowedRoles = computed(
    () =>
      this.template()?.personTypes.find(({ code }) => code === (this.visibility().natural ? 'NATURAL' : 'LEGAL'))
        ?.allowedRoles ?? []
  );
  readonly maximumShares = computed(() => availableShares(this.template()!, this.detail()));
  readonly shareCount = computed(() => {
    this.changes();
    return this.fields.shareholding.controls.shares.value;
  });
  readonly qualifies = computed(
    () =>
      this.visibility().sections.shareholding &&
      this.fields.shareholding.controls.shares.valid &&
      meetsThreshold(
        this.shareCount(),
        this.template()!.capital.totalShares,
        this.template()!.beneficialOwnerCapitalThresholdPercentage
      )
  );
  readonly ownership = computed(() => {
    const total = this.template()!.capital.totalShares;
    return total && this.shareCount() !== null ? this.shareCount()! / total : null;
  });
  readonly expiryWarning = computed(() => {
    this.changes();
    const expiry = this.fields.identification.controls.expiryDate;
    const remaining = daysUntil(expiry.value, this.template()!.businessDate);
    return this.visibility().expiry && expiry.valid && remaining <= this.template()!.identificationExpiryWarningDays
      ? remaining
      : null;
  });
  readonly searchEnabled = computed(
    () =>
      !!this.template()?.capabilities.clientSearch && !!this.template()?.permissions.canLinkClients && !this.linked()
  );
  readonly searchResults = toSignal(
    this.search.valueChanges.pipe(
      map((value) => (typeof value === 'string' ? value.trim() : '')),
      distinctUntilChanged(),
      switchMap((query) =>
        !this.searchEnabled() || query.length < 3 || query.length > 100
          ? of<SearchState>({ result: null, error: null })
          : timer(275).pipe(
              switchMap(() =>
                this.api.searchClients(this.data.companyId, query, this.fields.identity.controls.personType.value)
              ),
              map((result): SearchState => ({ result, error: null })),
              catchError((error) => of({ result: null, error: figureReadError(error) })),
              startWith<SearchState>({ result: null, error: null })
            )
      )
    ),
    { initialValue: { result: null, error: null } }
  );

  constructor() {
    this.sync();
    effect(() => {
      this.template();
      this.sync();
    });
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.sync());
    this.fields.identity.controls.nationalityId.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe((id) => {
      const foreign = this.template()?.nationalityOptions.find((choice) => choice.id === id)?.code === 'EXTRANJERA';
      const field = this.fields.identification.controls.idTypeId;
      const passport = this.template()?.identificationTypeOptions.find(({ typeCode }) => typeCode === 'PASAPORTE');
      if (
        foreign &&
        passport &&
        this.fields.identity.controls.personType.value === 'NATURAL' &&
        (!field.value || !field.valid)
      ) {
        field.setValue(passport.id);
      }
    });
    this.reload
      .pipe(
        startWith(undefined),
        switchMap(() =>
          this.data.figureId === undefined
            ? of(undefined)
            : this.api.detail(this.data.companyId, this.data.figureId).pipe(
                tap((value) => {
                  this.detail.set(value);
                  this.hydrate(value);
                  this.stale.set(false);
                  this.fieldErrors.set({});
                  this.writeError.set(null);
                }),
                catchError((error) => {
                  this.loadError.set(figureReadError(error));
                  return of(undefined);
                }),
                finalize(() => this.loading.set(false))
              )
        ),
        takeUntilDestroyed(this.destroy)
      )
      .subscribe();
    this.link
      .pipe(
        switchMap((match) => {
          this.issue.set(null);
          this.existingId.set(null);
          if (!match) return of(null);
          if (match.existingFigureId && match.existingFigureId !== this.data.figureId) {
            this.existingId.set(match.existingFigureId);
            return of(null);
          }
          this.linking.set(true);
          return this.api.clientIdentity(this.data.companyId, match.clientId).pipe(
            tap((identity) => this.acceptClient(match, identity)),
            catchError((error) => {
              this.issue.set(error.status === 403 ? 'errors.legalFigures.linkForbidden' : figureReadError(error));
              return of(null);
            }),
            finalize(() => this.linking.set(false))
          );
        }),
        takeUntilDestroyed(this.destroy)
      )
      .subscribe();
    this.search.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe((value) => {
      if (typeof value === 'string') this.link.next(null);
    });
    this.dialog
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.close());
    this.dialog
      .keydownEvents()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('[aria-expanded="true"]')) return;
        event.preventDefault();
        this.close();
      });
    this.destroy.onDestroy(() => this.dismissUndo());
  }

  private resolve() {
    return formVisibility(
      this.fields.identity.controls.personType.value,
      this.fields.roles.value,
      this.template()!,
      this.fields.identification.controls.idTypeId.value,
      this.fields.position.controls.executivePositionId.value
    );
  }

  private sync() {
    applyFigureRules(this.form, this.resolve(), this.template()!, this.detail());
    this.fieldErrors.update((errors) => {
      const entries = Object.entries(errors);
      const applicable = entries.filter(([path]) => this.form.get(path)?.enabled);
      return applicable.length === entries.length ? errors : Object.fromEntries(applicable);
    });
    this.changes.update((value) => value + 1);
  }

  private hydrate(value: FigureDetail) {
    this.dismissUndo();
    this.form.reset(undefined, { emitEvent: false });
    const address = value.address;
    this.settlement.set(
      address?.settlementId ? { id: address.settlementId, name: address.settlement || address.settlementId } : null
    );
    this.notaryCity.set(value.powerOfAttorney?.city ?? null);
    hydrateFigure(this.form, value);
    this.linked.set(value.linkedClient ?? null);
    this.linkSnapshot = undefined;
    // Detail returns the authoritative stored identity, including fields originally provided by the officer.
    this.lockedFields = new Set(
      value.linkedClient
        ? Object.entries(value.identity)
            .filter(
              ([
                ,
                field
              ]) => !!field
            )
            .map(([key]) => key)
        : []
    );
    if (value.linkedClient && value.identity.gender) this.lockedFields.add('genderId');
    this.sync();
    this.form.markAsPristine();
  }

  roleCaption(role: string) {
    switch (role) {
      case 'SHAREHOLDER':
        return 'labels.legalFigures.shareholding';
      case 'BENEFICIAL_OWNER':
        return 'labels.legalFigures.control';
      case 'ATTORNEY':
      case 'LEGAL_REPRESENTATIVE':
        return 'labels.legalFigures.powerOfAttorney';
      case 'BOARD_MEMBER':
        return 'labels.legalFigures.boardPosition';
      default:
        return 'labels.legalFigures.executivePosition';
    }
  }

  powerRoles() {
    return this.visibility().roles.filter((role) => role === 'ATTORNEY' || role === 'LEGAL_REPRESENTATIVE');
  }

  remainingShares() {
    const max = this.maximumShares();
    return max === null ? null : Math.max(0, max - (this.shareCount() ?? 0));
  }

  remainingPercentage() {
    const total = this.template()!.capital.totalShares;
    const shares = this.remainingShares();
    return total && shares !== null ? shares / total : null;
  }

  setPlace(control: FormControl<string>, path: string, place: GeoPlace | null) {
    // A postal-code change emits null: the stored place is then offered only if the new lookup returns it.
    (path === 'power.cityId' ? this.notaryCity : this.settlement).set(place);
    control.markAsDirty();
    control.setValue(place?.id ?? '');
    this.clearField(path);
  }

  optionLabel(options: CodeOption[], id: number) {
    const option = options.find((item) => item.id === id);
    return option?.description || option?.code || '';
  }

  fieldMessage(control: AbstractControl, path: string) {
    if (control.hasError('required')) return 'errors.legalFigures.requiredField';
    if (control.hasError('rfc')) return 'errors.legalFigures.rfc';
    if (control.hasError('curp')) return 'errors.legalFigures.curp';
    if (control.hasError('integer')) return 'errors.legalFigures.integer';
    if (control.hasError('futureDate')) return 'errors.legalFigures.futureDate';
    if (control.hasError('expired')) return 'errors.legalFigures.expiredId';
    if (control.hasError('catalog')) return 'errors.legalFigures.invalidOption';
    return path === 'shareholding.shares' && control.hasError('max')
      ? 'errors.legalFigures.availableLimit'
      : 'errors.legalFigures.invalidFormat';
  }

  sectionNumber(section: Section) {
    return this.visibleSections().indexOf(section) + 1;
  }

  blockedSection(section: Section) {
    return (
      section === 'shareholding' &&
      (!this.template()?.capabilities.shareholdingCatalogAvailable ||
        this.maximumShares() === null ||
        !this.fields.shareholding.controls.industryClassId.value ||
        (this.visibility().natural && !this.fields.shareholding.controls.occupationId.value))
    );
  }

  changeType(type: FigurePersonType) {
    const identity = this.fields.identity;
    if (type === identity.controls.personType.value) return;
    const allowed = this.template()!.personTypes.find(({ code }) => code === type)?.allowedRoles ?? [];
    const filled = (value: unknown) => (typeof value === 'string' ? !!value.trim() : value !== null);
    // Everything the switch discards counts: identity, roles the new type cannot hold and their sections.
    const entered =
      this.linked() ||
      Object.values(identity.getRawValue()).some(
        (value) => typeof value === 'string' && value !== identity.controls.personType.value && !!value.trim()
      ) ||
      identity.controls.nationalityId.value !== null ||
      Object.values(identity.controls.address.getRawValue()).some(Boolean) ||
      this.fields.roles.value.some((role) => !allowed.includes(role)) ||
      this.fields.control.value.length > 0 ||
      Object.values(this.fields.position.getRawValue()).some(filled) ||
      Object.values(this.fields.identification.getRawValue()).some(filled);
    if (entered && !this.confirm('switchPerson')) {
      this.changes.update((value) => value + 1);
      return;
    }
    this.dismissUndo();
    this.search.reset('');
    this.linked.set(null);
    this.linkSnapshot = undefined;
    this.lockedFields.clear();
    identity.reset({ personType: type }, { emitEvent: false });
    this.settlement.set(null);
    this.fields.roles.setValue(
      this.fields.roles.value.filter((role) => allowed.includes(role)),
      { emitEvent: false }
    );
    // occupationId is kept: it is disabled and omitted for LEGAL, and restored on switching back.
    this.fields.control.reset([], { emitEvent: false });
    this.fields.position.reset(undefined, { emitEvent: false });
    this.fields.identification.reset(undefined, { emitEvent: false });
    this.fieldErrors.set({});
    this.form.markAsDirty();
    this.sync();
  }

  toggleRole(role: string, selected: boolean) {
    if (!this.allowedRoles().includes(role)) return;
    const roles = this.fields.roles.value;
    if (roles.includes(role) === selected) return;
    const previous = this.visibility();
    this.fields.roles.setValue(
      selected ? [
            ...roles,
            role
          ] : roles.filter((entry) => entry !== role)
    );
    this.clearField('roles');
    this.form.markAsDirty();
    const current = this.visibility();
    const persisted = this.detail()?.roles.includes(role);
    const hidden =
      sectionNames.some(
        (key) => previous.sections[key] && !current.sections[key] && (persisted || this.fields[key].dirty)
      ) ||
      (previous.board && !current.board && (persisted || this.fields.position.controls.boardPositionId.dirty)) ||
      (previous.executive &&
        !current.executive &&
        (persisted || this.fields.position.controls.executivePositionId.dirty));
    if (!selected && hidden) {
      const undo = this.snackBar.open(
        this.translation.instant('labels.legalFigures.roleHidden', {
          role: this.translation.instant(roleLabel(role))
        }),
        this.translation.instant('labels.legalFigures.undo'),
        { duration: 8000 }
      );
      this.undo = undo;
      undo
        .onAction()
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe(() => {
          // Only the draft that hid the role, while it is still editable, may restore it.
          if (this.undo === undo && !this.busy() && !this.uncertain()) this.toggleRole(role, true);
        });
    }
  }

  private dismissUndo() {
    this.undo?.dismiss();
    this.undo = undefined;
  }

  toggleCriterion(code: string, selected: boolean) {
    const current = this.fields.control.value;
    this.fields.control.setValue(
      selected ? [
            ...current,
            code
          ] : current.filter((value) => value !== code)
    );
    this.fields.control.markAsDirty();
    this.clearField('control');
  }

  selectClient(match: ClientMatch) {
    if (this.searchEnabled()) this.link.next(match);
  }

  private acceptClient(match: ClientMatch, identity: ClientIdentity) {
    if (identity.existingFigureId && identity.existingFigureId !== this.data.figureId) {
      this.existingId.set(identity.existingFigureId);
      return;
    }
    const issue = ([
        'RFC_MISSING',
        'RFC_CONFLICT',
        'CURP_CONFLICT'
      ] as const).find((code) => identity.issues.includes(code));
    if (
      issue ||
      identity.issues.length ||
      !identity.rfc ||
      identity.personType !== this.fields.identity.controls.personType.value
    ) {
      this.issue.set(
        issue === 'RFC_MISSING'
          ? 'errors.legalFigures.linkRfcMissing'
          : issue === 'RFC_CONFLICT'
            ? 'errors.legalFigures.linkRfcConflict'
            : issue === 'CURP_CONFLICT'
              ? 'errors.legalFigures.linkCurpConflict'
              : 'errors.legalFigures.linkInvalid'
      );
      return;
    }
    const rfc = normalizeMexicanTaxId(identity.rfc);
    const businessDate = this.template()!.businessDate;
    const natural = identity.personType === 'NATURAL';
    if (
      !validMexicanRfc(rfc, natural, businessDate) ||
      (natural && identity.curp && !validMexicanCurp(normalizeMexicanTaxId(identity.curp), rfc, businessDate))
    ) {
      this.issue.set('errors.legalFigures.linkInvalid');
      return;
    }
    const group = this.fields.identity;
    const before = group.getRawValue();
    const imported = (natural ? [
            'rfc',
            'firstName',
            'lastName',
            'secondLastName',
            ...([
                'curp',
                'genderId'
              ] as const).filter((key) => identity[key] != null)
          ] : [
            'rfc',
            'legalName',
            ...([
                'constitutionDate',
                'email',
                'phone'
              ] as const).filter((key) => identity[key] != null)
          ]) as (keyof typeof before)[];
    this.linkSnapshot = Object.fromEntries(
      imported.map((key) => [
        key,
        before[key]
      ])
    );
    const patch = {
      rfc: identity.rfc,
      ...(identity.personType === 'NATURAL'
        ? {
            firstName: identity.firstName ?? '',
            lastName: identity.lastName ?? '',
            secondLastName: '',
            curp: identity.curp ?? group.controls.curp.value,
            genderId: identity.genderId ?? group.controls.genderId.value
          }
        : {
            legalName: identity.legalName ?? '',
            constitutionDate: identity.constitutionDate ?? group.controls.constitutionDate.value,
            email: identity.email ?? group.controls.email.value,
            phone: identity.phone ?? group.controls.phone.value
          })
    };
    this.lockedFields = new Set(
      identity.personType === 'NATURAL' ? [
            'rfc',
            'firstName',
            'lastName',
            'secondLastName'
          ] : [
            'rfc',
            'legalName'
          ]
    );
    for (const key of [
      'curp',
      'genderId',
      'constitutionDate',
      'email',
      'phone'
    ] as const) {
      if (identity[key] != null && identity[key] !== '') this.lockedFields.add(key);
    }
    group.patchValue({ ...patch, linkedClientId: identity.clientId }, { emitEvent: false });
    this.linked.set(match);
    this.fieldErrors.set({});
    this.form.markAsDirty();
    this.sync();
  }

  unlink() {
    if (!this.linked()) return;
    const group = this.fields.identity;
    // Restores only what linking replaced; edits to fields the link left empty stay.
    if (this.linkSnapshot) group.patchValue(this.linkSnapshot, { emitEvent: false });
    group.controls.linkedClientId.setValue(null, { emitEvent: false });
    this.linked.set(null);
    this.linkSnapshot = undefined;
    this.lockedFields.clear();
    this.search.reset('');
    this.fieldErrors.set({});
    this.form.markAsDirty();
    this.sync();
  }

  locked(path: string) {
    return !!this.linked() && path.startsWith('identity.') && this.lockedFields.has(path.slice('identity.'.length));
  }

  get initialsMismatch() {
    const { firstName, lastName, rfc } = this.fields.identity.controls;
    const fold = (value: string) => value.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
    return (
      this.visibility().natural &&
      rfc.touched &&
      rfc.valid &&
      firstName.value &&
      lastName.value &&
      fold(lastName.value)[0] !== fold(rfc.value)[0]
    );
  }

  clearField(path: string) {
    if (this.fieldErrors()[path]) {
      this.fieldErrors.update((errors) => {
        const remaining = { ...errors };
        delete remaining[path];
        return remaining;
      });
    }
  }

  canSave() {
    const permissions = this.template()?.permissions;
    const existing = this.detail();
    return (
      !this.loading() &&
      !this.loadError() &&
      !this.busy() &&
      !this.linking() &&
      !this.stale() &&
      // Reconciling a retained command is left to the backend, even for a figure no longer active; only a
      // new write needs the permission and an active record.
      (this.uncertain() ||
        ((this.data.figureId === undefined
          ? permissions?.canCreate
          : permissions?.canUpdate && existing?.status === 'ACTIVE') &&
          this.form.valid &&
          !this.form.pending &&
          !this.blockedVisibleShareholding() &&
          !Object.keys(this.fieldErrors()).length))
    );
  }

  private blockedVisibleShareholding() {
    return this.visibility().sections.shareholding && this.blockedSection('shareholding');
  }

  save() {
    if (!this.canSave()) return;
    const reconciling = this.uncertain();
    const attempt = this.retained() ?? {
      payload: figurePayload(this.form, this.visibility(), this.detail()?.version),
      key: idempotencyKey()
    };
    this.dismissUndo();
    this.retained.set(attempt);
    this.data.attempt.set(attempt);
    this.busy.set(true);
    this.writeError.set(null);
    this.existingId.set(null);
    this.api
      .write(this.data.companyId, this.data.figureId, attempt.payload, attempt.key)
      .pipe(
        timeout(writeDeadline),
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroy)
      )
      .subscribe({
        next: (result) => {
          const outcome = writeOutcome(result, this.data.figureId);
          if (outcome === 'uncertain') {
            this.uncertain.set(true);
            return;
          }
          this.data.attempt.set(undefined);
          this.dialog.close(outcome);
        },
        error: (error: HttpErrorResponse | TimeoutError) => {
          if (error instanceof TimeoutError || uncertainWrite(error, reconciling)) {
            this.uncertain.set(true);
            return;
          }
          this.retained.set(undefined);
          this.data.attempt.set(undefined);
          this.uncertain.set(false);
          this.showWriteError(error);
        }
      });
  }

  private showWriteError(error: HttpErrorResponse) {
    const codes = figureErrorCodes(error);
    const code = codes.find((entry) => entry.startsWith(errorPrefix));
    this.writeError.set(
      error.status === 401 || error.status === 403 ? 'errors.legalFigures.forbidden' : writeErrorKey(code)
    );
    if (code === errorPrefix + 'duplicate.rfc' && Number.isSafeInteger(error.error.existingFigureId)) {
      this.existingId.set(error.error.existingFigureId);
    }
    if (code === errorPrefix + 'version.stale') this.stale.set(true);
    if (
      codes.some((entry) => [
          errorPrefix + 'shares.exceed.capital',
          errorPrefix + 'shares.capital.unavailable',
          errorPrefix + 'shareholding.catalog.unavailable'
        ].includes(entry))
    )
      this.data.refreshTemplate();
    const entries = Array.isArray(error.error?.errors) ? error.error.errors : [];
    const errors: Record<string, string> = {};
    for (const entry of entries) {
      if (typeof entry?.parameterName !== 'string') continue;
      const parameter = entry.parameterName as string;
      const path = parameter.startsWith('powerOfAttorney.')
        ? parameter.replace('powerOfAttorney.', 'power.')
        : this.fields.identity.get(parameter)
          ? 'identity.' + parameter
          : parameter.startsWith('address.')
            ? 'identity.' + parameter
            : parameter === 'controlCriteria'
              ? 'control'
              : parameter;
      const control = this.form.get(path);
      if (control?.enabled) {
        errors[path] = writeErrorKey(entry.userMessageGlobalisationCode, 'invalidFormat');
        control.markAsTouched();
      }
    }
    this.fieldErrors.set(errors);
  }

  reloadDetail() {
    if (this.form.dirty && !this.confirm('reloadFigure')) return;
    this.dismissUndo();
    this.loading.set(true);
    this.loadError.set(null);
    this.data.refreshTemplate();
    this.reload.next();
  }

  reviewExisting() {
    const id = this.existingId();
    if (id && this.canLeave()) this.dialog.close({ existingFigureId: id });
  }

  canLeave() {
    // While the outcome is uncertain the attempt is already retained for reconciliation.
    return !this.busy() && (this.uncertain() || !this.form.dirty || this.confirm('discardDraft'));
  }

  close() {
    if (this.canLeave()) this.dialog.close();
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.form.dirty || this.busy() || this.uncertain()) event.preventDefault();
  }

  private confirm(key: string) {
    return window.confirm(this.translation.instant('labels.legalFigures.' + key));
  }
}
