/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatStepperNext, MatStepperPrevious } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslatePipe } from '@ngx-translate/core';
import { ClientEconomicActivityService } from 'app/clients/clients-view/economic-activity/client-economic-activity.service';
import {
  EconomicActivityValue,
  completeSelectionValidator,
  createEconomicActivityForm,
  normalized
} from 'app/clients/clients-view/economic-activity/economic-activity-form';
import { WorkInformationFieldsComponent } from 'app/clients/clients-view/economic-activity/work-information-fields.component';
import { IndustryClass, Occupation } from 'app/shared/economic-classification/economic-classification.models';
import { IndustryClassFieldComponent } from 'app/shared/economic-classification/industry-class-field/industry-class-field.component';
import { OccupationAutocompleteComponent } from 'app/shared/economic-classification/occupation-autocomplete/occupation-autocomplete.component';
import { catchError, of } from 'rxjs';

/**
 * Optional economic activity of a new client: the occupation and SCIAN class (with their derived
 * group, sector and subsector) and the work information. It is saved through the economic activity
 * API right after the client exists, so either both selections are made or the step is left empty.
 */
@Component({
  selector: 'mifosx-client-economic-activity-step',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    MatButton,
    MatStepperPrevious,
    MatStepperNext,
    FaIconComponent,
    OccupationAutocompleteComponent,
    IndustryClassFieldComponent,
    WorkInformationFieldsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" class="economic-activity-step">
      <p class="step-intro">{{ 'labels.economicActivity.creation.intro' | translate }}</p>

      <mifosx-occupation-autocomplete
        formControlName="occupationId"
        [occupation]="selectedOccupation()"
        (occupationChange)="selectedOccupation.set($event)"
      ></mifosx-occupation-autocomplete>

      <mifosx-industry-class-field
        formControlName="industryClassCode"
        valueType="code"
        [industryClass]="selectedClass()"
        (industryClassChange)="selectedClass.set($event)"
      >
        {{ 'labels.economicActivity.class.label' | translate }}
      </mifosx-industry-class-field>

      <mifosx-work-information-fields
        [form]="form"
        [seniorityOptions]="seniorityOptions()"
      ></mifosx-work-information-fields>

      @if (incomplete()) {
        <p class="step-error" role="alert" data-testid="economic-activity-step-incomplete">
          {{ 'errors.economicActivity.creation.incomplete' | translate }}
        </p>
      }

      <div class="layout-row align-center gap-2percent margin-t responsive-column">
        <button mat-raised-button type="button" matStepperPrevious>
          <fa-icon icon="arrow-left" class="m-r-10"></fa-icon>
          {{ 'labels.buttons.Previous' | translate }}
        </button>
        <button mat-raised-button type="button" matStepperNext>
          {{ 'labels.buttons.Next' | translate }}
          <fa-icon icon="arrow-right" class="m-l-10"></fa-icon>
        </button>
      </div>
    </form>
  `,
  styles: `
    .economic-activity-step {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding-block: 8px;
    }

    .step-intro {
      margin: 0;
      color: var(--mat-sys-on-surface-variant, var(--ds-text-2));
    }

    .step-error {
      margin: 0;
      color: var(--ds-alert);
    }
  `
})
export class ClientEconomicActivityStepComponent {
  private readonly api = inject(ClientEconomicActivityService);

  readonly form = createEconomicActivityForm();
  readonly selectedOccupation = signal<Occupation | null>(null);
  readonly selectedClass = signal<IndustryClass | null>(null);
  /** Null hides the seniority field, such as when the code values cannot be read. */
  readonly seniorityOptions = toSignal(this.api.seniorityOptions().pipe(catchError(() => of(null))), {
    initialValue: null
  });
  readonly incomplete = signal(false);

  constructor() {
    this.form.addValidators(completeSelectionValidator);
    this.form.updateValueAndValidity({ emitEvent: false });
    this.form.events
      .pipe(takeUntilDestroyed())
      .subscribe(() =>
        this.incomplete.set(this.form.hasError('selectionIncomplete') && (this.form.dirty || this.form.touched))
      );
  }

  get value(): EconomicActivityValue {
    return this.form.getRawValue();
  }

  /** Whether anything was entered: then the activity is saved after the client is created. */
  hasValue(): boolean {
    const value = normalized(this.value);
    return (
      value.occupationId !== null ||
      !!value.industryClassCode ||
      !!value.employerName ||
      value.seniorityId !== null ||
      !!value.workPhone ||
      value.economicDependents !== null
    );
  }
}
