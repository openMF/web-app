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
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { take, switchMap, of, catchError, EMPTY, finalize } from 'rxjs';
import { signal } from '@angular/core';
import { PendingOfficeTypeService } from '../pending-office-type.service';
import { OfficeTypeSave } from '../office-type-save';
import { branchError } from '../branch';
import { Location } from '@angular/common';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';

/** Custom Services */
import { isPendingApproval, PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { MatDialog } from '@angular/material/dialog';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';

/** Custom Model */
import { Office } from '../office-node.model';

/** Custom Dialog Component */
import { ContinueSetupDialogComponent } from '../../../configuration-wizard/continue-setup-dialog/continue-setup-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Create Office component.
 */
@Component({
  selector: 'mifosx-create-office',
  templateUrl: './create-office.component.html',
  styleUrls: ['./create-office.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateOfficeComponent implements OnInit, AfterViewInit {
  private formBuilder = inject(FormBuilder);
  readonly typeSave = new OfficeTypeSave();
  saving = signal(false);
  error = signal('');
  createdId?: number;
  private pendingTypes = inject(PendingOfficeTypeService);
  private readonly scope = this.pendingTypes.key;
  private partial?: ReturnType<PendingOfficeTypeService['partial']>;
  private readonly approval = inject(PendingApprovalService);
  private organizationService = inject(OrganizationService);
  private destroyRef = inject(DestroyRef);
  private settingsService = inject(SettingsService);
  private router = inject(Router);
  private location = inject(Location);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private popoverService = inject(PopoverService);
  private configurationWizardService = inject(ConfigurationWizardService);
  dialog = inject(MatDialog);

  /** Office form. */
  officeForm: FormGroup;
  /** Office Data */
  officeData: any;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  /* Reference of create office form */
  @ViewChild('createOfficeFormRef') createOfficeFormRef: ElementRef<any>;
  /* template for popover on create office form */
  @ViewChild('templateCreateOfficeForm') templateCreateOfficeForm: TemplateRef<any>;

  /**
   * Retrieves the offices data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {OrganizationService} organizationService Organization Service.
   * @param {SettingsService} settingsService Settings Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {Dates} dateUtils Date Utils to format date.
   * @param {Router} router Router.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { offices: any }) => {
      this.officeData = data.offices;
    });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createofficeForm();
    // A reload after a partial save must lead to the existing office, never a second create.
    const existing = Number(this.route.snapshot.queryParamMap.get('createdOffice'));
    if (Number.isSafeInteger(existing) && existing > 0) {
      this.officeForm.disable();
      this.router.navigate(
        [
          '../',
          existing,
          'edit'
        ],
        {
          relativeTo: this.route,
          replaceUrl: true,
          queryParams: { officeType: this.route.snapshot.queryParamMap.get('officeType') }
        }
      );
      return;
    }
    this.setParentFromQueryParams();
  }

  /**
   * Selects the parent office passed in the `parent` query parameter,
   * so a sub-office can be added from the list of offices.
   */
  private setParentFromQueryParams() {
    const parentId = Number(this.route.snapshot.queryParamMap.get('parent'));
    if (this.officeData?.some((office: Office) => office.id === parentId)) {
      this.officeForm.patchValue({ parentId });
    }
  }

  /**
   * Creates the Office Form
   */
  createofficeForm() {
    this.officeForm = this.formBuilder.group({
      name: [
        '',
        Validators.required
      ],
      parentId: [
        '',
        Validators.required
      ],
      openingDate: [
        '',
        Validators.required
      ],
      officeType: ['FIXED'],
      externalId: ['']
    });
  }

  /**
   * Submits the office form and creates office.
   * if successful redirects to offices
   */
  submit() {
    if (this.saving() || !this.officeForm.valid) return;
    if (
      this.scope !== this.pendingTypes.key ||
      (this.partial && !this.pendingTypes.current(this.partial, this.scope))
    ) {
      this.error.set('branch.error');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const { officeType, ...officeFormData } = this.officeForm.getRawValue();
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    if (!this.createdId && officeFormData.openingDate instanceof Date) {
      officeFormData.openingDate = this.dateUtils.formatDate(officeFormData.openingDate, dateFormat);
    }
    const data = {
      ...officeFormData,
      dateFormat,
      locale
    };
    // Verify plugin availability on the selected parent before creating an office that needs a second write.
    const ready =
      officeType === 'MOBILE' && !this.createdId ? this.organizationService.getOfficeProfile(data.parentId) : of(null);
    ready
      .pipe(
        take(1),
        switchMap(() =>
          this.scope !== this.pendingTypes.key
            ? EMPTY
            : this.createdId
              ? of({ resourceId: this.createdId })
              : this.organizationService.createOffice(data)
        ),
        switchMap((response: any) => {
          if (this.scope !== this.pendingTypes.key) {
            // The POST belongs to the original tenant. Never navigate or issue a PUT in the new one.
            if (isPendingApproval(response)) {
              this.pendingTypes.remember(Number(response.commandId), officeType, undefined, undefined, this.scope);
            } else {
              const originalId = response.resourceId ?? response.officeId;
              if (originalId) this.pendingTypes.partial(Number(originalId), officeType, undefined, this.scope);
            }
            this.officeForm.disable();
            this.error.set('branch.error');
            return EMPTY;
          }
          if (this.approval.handle(response, ['../'], { relativeTo: this.route })) {
            if (officeType === 'MOBILE') this.pendingTypes.remember(Number(response.commandId), officeType);
            return EMPTY;
          }
          this.createdId = response.resourceId ?? response.officeId;
          if (!this.createdId) throw new Error('Missing office ID');
          for (const [
            name,
            control
          ] of Object.entries(this.officeForm.controls)) {
            if (name !== 'officeType') control.disable();
          }
          if (officeType === 'FIXED') return of(response);
          const partial = (this.partial ??= this.pendingTypes.partial(Number(this.createdId), officeType));
          // Persist the recovery address synchronously, before the profile request is dispatched.
          const url = this.router.parseUrl(this.router.url);
          url.queryParams = { ...url.queryParams, createdOffice: this.createdId, officeType };
          this.location.replaceState(this.router.serializeUrl(url), '', this.location.getState());
          const id = Number(this.createdId);
          const save = (intent: typeof partial) =>
            this.typeSave.save(
              this.organizationService,
              id,
              officeType,
              () => this.pendingTypes.current(intent, this.scope),
              intent.etag
            );
          if (partial.etag || this.typeSave.unverified()) return save(partial);
          // The preflight read was for the parent. Only the created office's revision can guard this write.
          return this.organizationService.getOfficeProfile(id).pipe(
            switchMap((profile) => {
              if (!this.pendingTypes.current(partial, this.scope)) throw new Error('Office request changed');
              if (profile.officeType === officeType) return of(profile);
              if (!profile.etag) return save(partial);
              this.partial = this.pendingTypes.partial(id, officeType, profile.etag);
              return save(this.partial);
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
      .subscribe((response) => {
        if (this.scope !== this.pendingTypes.key) return;
        if (this.partial) {
          this.pendingTypes.remove(this.partial, this.scope);
          this.location.replaceState(this.router.url, '', this.location.getState());
        }
        if (this.approval.handle(response, ['../'], { relativeTo: this.route })) return;
        if (this.configurationWizardService.showOfficeForm) {
          this.configurationWizardService.showOfficeForm = false;
          this.openDialog();
        } else {
          this.router.navigate(['../'], { relativeTo: this.route });
        }
      });
  }

  /**
   * Opens dialog if users wants to create more offices.
   */
  openDialog() {
    const continueSetupDialogRef = this.dialog.open(ContinueSetupDialogComponent, {
      data: {
        stepName: 'office'
      }
    });
    continueSetupDialogRef.afterClosed().subscribe((response?: { step?: number }) => {
      if (!response) {
        return;
      }
      if (response.step === 1) {
        this.configurationWizardService.showOfficeForm = false;
        this.router.navigate(['../'], { relativeTo: this.route });
      } else if (response.step === 2) {
        this.configurationWizardService.showOfficeForm = true;
        this.router.routeReuseStrategy.shouldReuseRoute = () => false;
        this.router.onSameUrlNavigation = 'reload';
        this.router.navigate(['/organization/offices/create']);
      } else if (response.step === 3) {
        this.configurationWizardService.showOfficeForm = false;
        this.configurationWizardService.showAddEditCurrency = true;
        this.router.navigate(['/organization']);
      }
    });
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
    if (this.configurationWizardService.showOfficeForm) {
      setTimeout(() => {
        this.showPopover(this.templateCreateOfficeForm, this.createOfficeFormRef.nativeElement, 'right', true);
      });
    }
  }

  /**
   * Next Step (Add Edit Currency) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showOfficeForm = false;
    this.configurationWizardService.showAddEditCurrency = true;
    this.router.navigate(['/organization']);
  }

  /**
   * Previous Step (Manage Offices Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showOfficeForm = false;
    this.configurationWizardService.showOfficeTable = true;
    this.router.navigate(['/organization/offices']);
  }
}
