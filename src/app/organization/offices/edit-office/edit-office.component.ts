/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { MatCheckboxModule } from '@angular/material/checkbox';
import { ChangeDetectionStrategy, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { take, switchMap, of, catchError, EMPTY, finalize } from 'rxjs';
import { signal } from '@angular/core';
import { PendingOfficeType, PendingOfficeTypeService } from '../pending-office-type.service';
import { OfficeTypeSave } from '../office-type-save';
import { branchError } from '../branch';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Edit Office component.
 */
@Component({
  selector: 'mifosx-edit-office',
  templateUrl: './edit-office.component.html',
  styleUrls: ['./edit-office.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckboxModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditOfficeComponent implements OnInit {
  readonly typeSave = new OfficeTypeSave();
  saving = signal(false);
  error = signal('');
  private recovery?: PendingOfficeType;
  private staged?: PendingOfficeType;
  recoveryFailed = signal(false);
  get confirmRecovery() {
    return (
      !!this.recovery && this.originalType !== this.officeForm.controls.officeType.value && !this.needsConfirmation
    );
  }
  private initialDetails: Record<string, unknown>;
  private etag?: string;
  originalType = 'FIXED';
  profilePending = signal(true);
  savedDetails = signal(false);
  get needsConfirmation() {
    return this.originalType === 'MOBILE' && this.officeForm.controls.officeType.value === 'FIXED';
  }
  private pendingTypes = inject(PendingOfficeTypeService);
  private readonly scope = this.pendingTypes.key;
  private readonly approval = inject(PendingApprovalService);
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private formBuilder = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);

  /** Selected Data. */
  officeData: any;
  /** Office form. */
  officeForm: FormGroup;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { officeTemplate: any }) => {
      this.officeData = data.officeTemplate;
    });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createOfficeForm();
    this.initialDetails = this.officeForm.getRawValue();
    this.officeForm.controls.officeType.disable();
    const id = Number(this.officeData.id);
    const params = this.route.snapshot.queryParamMap;
    const command = params.get('officeTypeCommand');
    const requested = params.get('officeType');
    const recovering = command !== null || requested !== null;
    const item = recovering
      ? this.pendingTypes
          .list()
          .find((record) =>
            command !== null
              ? record.commandId === Number(command)
              : !record.commandId && record.officeId === id && record.type === requested
          )
      : undefined;
    if (recovering && (!item || (command !== null && (!item.commandId || !this.pendingTypes.canReadAudit)))) {
      this.recoveryFailed.set(true);
      this.profilePending.set(false);
      this.error.set('branch.error');
      return;
    }
    // A URL only identifies the request. Verify the processed command again, including on reload.
    const ready = item?.commandId
      ? this.organizationService.getOfficeCommand(item.commandId).pipe(
          switchMap((audit) => {
            if (this.pendingTypes.verify(item, this.scope, audit) !== id) throw new Error('Office approval mismatch');
            return this.organizationService.getOfficeProfile(id);
          })
        )
      : this.organizationService.getOfficeProfile(id);
    ready
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.profilePending.set(false))
      )
      .subscribe({
        next: (p) => {
          if (this.scope !== this.pendingTypes.key || (item && !this.pendingTypes.current(item, this.scope))) {
            this.recoveryFailed.set(true);
            this.error.set('branch.error');
            return;
          }
          if (item?.etag && item.etag !== p.etag && p.officeType !== item.type) {
            this.recoveryFailed.set(true);
            this.error.set('branch.error');
            return;
          }
          this.etag = p.etag;
          this.originalType = p.officeType;
          this.recovery = item;
          // CREATE approvals have no initial revision. Start from the live type and require a fresh selection to change it.
          this.officeForm.controls.officeType.setValue(
            item?.commandId && !item.officeId ? p.officeType : (item?.type ?? p.officeType)
          );
          this.officeForm.controls.officeType.enable();
        },
        error: (e) => {
          this.recoveryFailed.set(recovering);
          this.error.set(branchError(e));
        }
      });
  }

  /**
   * Create Edit Office Form.
   */
  createOfficeForm() {
    this.officeForm = this.formBuilder.group({
      name: [
        this.officeData.name,
        Validators.required
      ],
      openingDate: [
        this.officeData.openingDate && this.dateUtils.parseDate(this.officeData.openingDate),
        Validators.required
      ],
      confirmFixed: [false],
      officeType: ['FIXED'],
      externalId: [this.officeData.externalId]
    });
    if (this.officeData.allowedParents.length) {
      this.officeForm.addControl('parentId', this.formBuilder.control(this.officeData.parentId, Validators.required));
    }
  }

  /**
   * Submits the edit office form.
   */
  submit() {
    const intent = this.staged ?? this.recovery;
    if (this.scope !== this.pendingTypes.key || (intent && !this.pendingTypes.current(intent, this.scope))) {
      this.recoveryFailed.set(true);
      this.error.set('branch.error');
      return;
    }
    if (
      this.recoveryFailed() ||
      this.saving() ||
      this.profilePending() ||
      this.officeForm.invalid ||
      ((this.needsConfirmation || this.confirmRecovery) && !this.officeForm.controls.confirmFixed.value)
    )
      return;
    this.saving.set(true);
    this.error.set('');
    const { officeType, confirmFixed: _confirmFixed, ...officeFormData } = this.officeForm.value;
    const changed = Object.entries(officeFormData).some(
      ([
        name,
        value
      ]) => {
        const initial = this.initialDetails[name];
        if (value instanceof Date && initial instanceof Date) return value.getTime() !== initial.getTime();
        return (value ?? '') !== (initial ?? '');
      }
    );
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevOpenedOn: Date = this.officeForm.value.openingDate;
    if (officeFormData.openingDate instanceof Date) {
      officeFormData.openingDate = this.dateUtils.formatDate(prevOpenedOn, dateFormat);
    }
    const data = {
      ...officeFormData,
      dateFormat,
      locale
    };
    (this.savedDetails() || !changed ? of({}) : this.organizationService.updateOffice(this.officeData.id, data))
      .pipe(
        take(1),
        switchMap((response: any) => {
          if (this.scope !== this.pendingTypes.key || (intent && !this.pendingTypes.current(intent, this.scope))) {
            throw new Error('Office request changed');
          }
          if (this.approval.handle(response, ['../'], { relativeTo: this.route })) {
            if (officeType && officeType !== this.originalType)
              this.pendingTypes.remember(Number(response.commandId), officeType, Number(this.officeData.id), this.etag);
            return EMPTY;
          }
          if (!officeType || officeType === this.originalType) return of(response);
          this.savedDetails.set(true);
          for (const [
            name,
            control
          ] of Object.entries(this.officeForm.controls)) {
            if (name !== 'officeType' && name !== 'confirmFixed') control.disable();
          }
          const write = () => {
            if (this.scope !== this.pendingTypes.key || (intent && !this.pendingTypes.current(intent, this.scope)))
              throw new Error('Stale request');
            // Keep an approved command addressable by its original URL across a failed retry.
            if (this.recovery?.type !== officeType && this.staged?.type !== officeType) {
              this.staged = this.pendingTypes.partial(Number(this.officeData.id), officeType, this.etag);
            }
            const active = this.staged ?? this.recovery;
            return this.typeSave.save(
              this.organizationService,
              this.officeData.id,
              officeType,
              () => !!active && this.pendingTypes.current(active, this.scope),
              this.etag
            );
          };
          if (!this.recovery || this.staged) return write();
          return this.organizationService.getOfficeProfile(this.officeData.id).pipe(
            switchMap((profile) => {
              if (profile.officeType === officeType) return of(profile);
              if (profile.officeType !== this.originalType || profile.etag !== this.etag)
                throw new Error('Office profile changed');
              return write();
            })
          );
        }),
        catchError((err) => {
          this.error.set(branchError(err));
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false))
      )
      .subscribe((response: any) => {
        if (this.scope !== this.pendingTypes.key) return;
        const completed = this.staged ?? this.recovery;
        if (completed) this.pendingTypes.remove(completed, this.scope, !!this.staged);
        if (this.approval.handle(response, ['../'], { relativeTo: this.route })) return;
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }
}
