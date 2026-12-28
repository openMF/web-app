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
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Injector,
  QueryList,
  ViewChild,
  ViewChildren,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, ActivatedRoute } from '@angular/router';

/** Custom Services */
import { ClientsService } from '../clients.service';

/** Custom Components */
import { ClientGeneralStepComponent } from '../client-stepper/client-general-step/client-general-step.component';
import { ClientFamilyMembersStepComponent } from '../client-stepper/client-family-members-step/client-family-members-step.component';
import { ClientAddressStepComponent } from '../client-stepper/client-address-step/client-address-step.component';
import { ClientDatatableStepComponent } from '../client-stepper/client-datatable-step/client-datatable-step.component';

/** Custom Services */
import { SettingsService } from 'app/settings/settings.service';
import { MatStepper, MatStepperIcon, MatStep, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { ClientPreviewStepComponent } from '../client-stepper/client-preview-step/client-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Datatables } from 'app/core/utils/datatables';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { HasUnsavedChanges, invalidFields, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TranslateService } from '@ngx-translate/core';
import { timeout } from 'rxjs';
import { environment } from 'environments/environment';
import { ClientEconomicActivityStepComponent } from '../client-stepper/client-economic-activity-step/client-economic-activity-step.component';
import { ClientEconomicActivityService } from '../clients-view/economic-activity/client-economic-activity.service';
import { economicActivityWritable } from '../clients-view/economic-activity/economic-activity-access';
import { EconomicActivityDraftStore } from '../clients-view/economic-activity/economic-activity-draft.store';
import { EconomicActivityValue, toUpdate } from '../clients-view/economic-activity/economic-activity-form';
import {
  LEGACY_ACTIVITY_COLUMNS,
  LEGACY_ACTIVITY_TABLE
} from '../clients-view/economic-activity/economic-activity-legacy-columns';
import {
  WRITE_DEADLINE_MS,
  WriteFailure,
  newIdempotencyKey,
  writeFailure,
  writeOutcome
} from '../clients-view/economic-activity/economic-activity-write';

/**
 * Create Client Component.
 */
@Component({
  selector: 'mifosx-create-client',
  templateUrl: './create-client.component.html',
  styleUrls: ['./create-client.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepper,
    MatStepperIcon,
    FaIconComponent,
    MatStep,
    MatStepLabel,
    ClientGeneralStepComponent,
    ClientFamilyMembersStepComponent,
    ClientAddressStepComponent,
    ClientDatatableStepComponent,
    ClientEconomicActivityStepComponent,
    ClientPreviewStepComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateClientComponent implements HasUnsavedChanges {
  private pendingApproval = inject(PendingApprovalService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private clientsService = inject(ClientsService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private datatablesService = inject(Datatables);
  private cdr = inject(ChangeDetectorRef);
  private injector = inject(Injector);

  /** Whether the new client's economic activity is captured here, through the economic activity API. */
  readonly economicActivityEnabled =
    environment.enableEconomicActivity && economicActivityWritable(inject(AuthenticationService));
  /** Optional economic activity step. */
  @ViewChild(ClientEconomicActivityStepComponent) economicActivityStep?: ClientEconomicActivityStepComponent;

  /** True while the create client request is in flight. */
  isSubmitting = false;
  /** What is being sent for the client. */
  private submittedClientState?: string;
  /** What was sent for the client once it has been created. */
  private createdClientState?: string;
  /** Idempotency key reused if the same submission is retried. */
  submitIdempotencyKey?: string;

  /** Client General Step */
  @ViewChild(ClientGeneralStepComponent, { static: true }) clientGeneralStep: ClientGeneralStepComponent;
  /** Client Family Members Step */
  @ViewChild('clientFamily') clientFamilyMembersStep: ClientFamilyMembersStepComponent;
  /** Client Address Step */
  @ViewChild('clientAddress') clientAddressStep: ClientAddressStepComponent;
  /** Get handle on dtclient tags in the template */
  @ViewChildren('dtclient') clientDatatables: QueryList<ClientDatatableStepComponent>;

  datatables: any = [];
  legalFormType = 1;

  /** Client Template */
  clientTemplate: any;
  /** Client Address Field Config */
  clientAddressFieldConfig: any;

  /**
   * Fetches client and address template from `resolve`
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {ClientsService} clientsService Clients Service
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    warnBeforeUnload(this);
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { clientTemplate: any; clientAddressFieldConfig: any }) => {
        this.clientTemplate = data.clientTemplate;
        this.clientAddressFieldConfig = data.clientAddressFieldConfig;
        this.setDatatables();
      });
  }

  /**
   * Retrieves general information about client.
   */
  get clientGeneralForm() {
    return this.clientGeneralStep.createClientForm;
  }

  /**
   * Retrieves the client object
   */
  get client() {
    if (this.clientTemplate.isAddressEnabled) {
      return {
        ...this.clientGeneralStep.clientGeneralDetails,
        ...this.clientFamilyMembersStep.familyMembers,
        ...this.clientAddressStep.address
      };
    } else {
      return {
        ...this.clientGeneralStep.clientGeneralDetails,
        ...this.clientFamilyMembersStep.familyMembers
      };
    }
  }

  areFormvalids(): boolean {
    let areValids = this.clientGeneralForm.valid;
    if (this.clientTemplate.isAddressEnabled) {
      areValids = areValids && this.clientAddressStep.address.address.length > 0;
    }
    if (this.clientTemplate.datatables && this.clientTemplate.datatables.length > 0 && this.clientDatatables) {
      this.clientDatatables.forEach((clientDatatable: ClientDatatableStepComponent) => {
        areValids = areValids && clientDatatable.datatableForm.valid;
      });
    }
    if (this.economicActivityStep) {
      areValids = areValids && this.economicActivityStep.form.valid;
    }

    return areValids;
  }

  setDatatables(): void {
    this.datatables = [];
    let legalFormTypeVal = 'person';
    if (this.legalFormType === 2) {
      legalFormTypeVal = 'entity';
    }
    if (this.clientTemplate.datatables) {
      this.clientTemplate.datatables.forEach((datatable: any) => {
        if (datatable.entitySubType.toLowerCase() === legalFormTypeVal) {
          this.datatables.push(datatable);
        }
      });
    }
  }

  legalFormChange(eventData: { legalForm: number }) {
    this.legalFormType = eventData.legalForm;
    this.setDatatables();
  }

  /** Legacy columns the economic activity step replaces, left out of their datatable step. */
  excludedColumns(datatable: any): readonly string[] {
    return this.economicActivityEnabled && datatable?.registeredTableName === LEGACY_ACTIVITY_TABLE
      ? LEGACY_ACTIVITY_COLUMNS
      : [];
  }

  datatableLabel(datatable: any): string {
    return this.datatablesService.getDisplayLabel(datatable.registeredTableName);
  }

  /**
   * True when the user has entered anything for the new client that has not been submitted.
   */
  hasUnsavedChanges(): boolean {
    const dialogDraft = !!(this.clientFamilyMembersStep?.hasMemberDraft() || this.clientAddressStep?.hasAddressDraft());
    // While submitting, or once created, only edits made after submitting are unsaved.
    const sentState = this.createdClientState ?? (this.isSubmitting ? this.submittedClientState : undefined);
    if (sentState !== undefined) {
      return dialogDraft || this.clientState() !== sentState;
    }
    if (this.isSubmitting) {
      return false;
    }
    return !!(
      dialogDraft ||
      this.clientGeneralStep?.createClientForm?.dirty ||
      this.clientFamilyMembersStep?.clientFamilyMembers?.length ||
      this.clientAddressStep?.clientAddressData?.length ||
      this.clientDatatables?.some((datatable) => datatable.datatableForm?.dirty) ||
      this.economicActivityStep?.form.dirty
    );
  }

  /** Everything the page sends for the new client, to compare before and after creating it. */
  private clientState(): string {
    return JSON.stringify({
      client: this.client,
      // The general form also holds choices the payload leaves out, such as Open Savings Account without a product.
      generalForm: this.clientGeneralStep?.createClientForm?.getRawValue(),
      datatables: this.clientDatatables?.map((datatable) => datatable.payload) ?? [],
      economicActivity: this.economicActivityStep?.value ?? null,
      // Text that does not parse, such as in a date field, only shows as an invalid field.
      invalidFields: [
        invalidFields(this.clientGeneralStep?.createClientForm),
        ...(this.clientDatatables?.map((datatable) => invalidFields(datatable.datatableForm)) ?? []),
        invalidFields(this.economicActivityStep?.form)
      ]
    });
  }

  /**
   * Submits the create client form.
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }
    if (!this.submitIdempotencyKey) {
      this.submitIdempotencyKey =
        globalThis.crypto?.randomUUID?.() ?? `create-client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();
    const submittedState = this.clientState();
    this.submittedClientState = submittedState;

    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const client = this.client;
    const clientData = {
      ...client,
      familyMembers: client.familyMembers.map((member: any) => ({
        ...member,
        dateOfBirth: member.dateOfBirth && this.dateUtils.formatDate(member.dateOfBirth, Dates.DEFAULT_DATEFORMAT),
        dateFormat: Dates.DEFAULT_DATEFORMAT,
        locale
      })),
      dateFormat,
      locale
    };

    if (this.clientTemplate.datatables && this.clientTemplate.datatables.length > 0) {
      const datatables: any[] = [];
      this.clientDatatables.forEach((clientDatatable: ClientDatatableStepComponent) => {
        datatables.push(clientDatatable.payload);
      });
      if (datatables.length > 0) {
        clientData['datatables'] = datatables;
      }
    }

    this.clientsService.createClient(clientData, this.submitIdempotencyKey).subscribe({
      next: (response: any) => {
        this.submitIdempotencyKey = undefined;
        this.createdClientState = submittedState;
        const activity = this.economicActivityStep?.hasValue() ? this.economicActivityStep.value : null;
        if (isPendingApproval(response)) {
          this.pendingApproval.handle(response, ['../'], { relativeTo: this.route });
          // The activity needs a client id, which exists only once a checker approves the client.
          if (activity) this.notify('labels.economicActivity.creation.clientPending');
          return;
        }
        if (activity) {
          this.saveEconomicActivity(response.resourceId, activity);
          return;
        }
        this.openClient(response.resourceId);
      },
      error: () => {
        // Fineract replays the stored response for a reused key, so a corrected form needs a new key.
        this.submitIdempotencyKey = undefined;
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Saves the economic activity of the client just created. The client exists whatever happens
   * here, so a failure never resubmits it: the draft goes to the client's economic activity tab.
   */
  private saveEconomicActivity(clientId: number, activity: EconomicActivityValue): void {
    const idempotencyKey = newIdempotencyKey();
    const request = toUpdate(activity, 0);
    const keepDraft = (failure: WriteFailure) => {
      this.injector
        .get(EconomicActivityDraftStore)
        .keep(clientId, { value: activity, failure, idempotencyKey, request });
      this.notify('labels.economicActivity.creation.activityFailed');
      this.openClient(clientId, 'economic-activity');
    };
    this.injector
      .get(ClientEconomicActivityService)
      .update(clientId, request, idempotencyKey)
      .pipe(timeout(WRITE_DEADLINE_MS))
      .subscribe({
        next: (result) => {
          const outcome = writeOutcome(result, clientId);
          if (outcome === 'uncertain') {
            keepDraft('uncertain');
            return;
          }
          if (outcome === 'pending') {
            this.pendingApproval.notify(result);
            this.openClient(clientId);
            return;
          }
          const congruence = result.changes?.congruence;
          if (congruence?.status === 'INCOMPATIBLE' && !congruence.acknowledged) {
            this.notify('labels.economicActivity.creation.reviewCongruence');
            this.openClient(clientId, 'economic-activity');
            return;
          }
          this.openClient(clientId);
        },
        error: (error) => keepDraft(writeFailure(error))
      });
  }

  private openClient(clientId: number, tab?: string): void {
    this.router.navigate(
      [
        '../',
        clientId,
        ...(tab ? [tab] : [])
      ],
      { relativeTo: this.route }
    );
  }

  private notify(key: string): void {
    this.injector
      .get(AlertService)
      .alert({ type: 'Economic Activity', message: this.injector.get(TranslateService).instant(key) });
  }
}
