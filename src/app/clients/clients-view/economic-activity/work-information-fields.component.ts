/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
  input
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormField, MatError, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { NumberStepperComponent } from 'app/shared/number-stepper/number-stepper.component';
import { codePointLength } from './economic-activity-write';
import {
  DEPENDENTS_MAX,
  DEPENDENTS_MIN,
  EMPLOYER_NAME_MAX,
  EconomicActivityForm,
  WORK_PHONE_DIGITS
} from './economic-activity-form';
import { SeniorityOption } from './economic-activity.models';
import { GroupedPhoneDirective } from './grouped-phone.directive';

let nextId = 0;

/** Employer, seniority, work phone and dependents of an economic activity form. */
@Component({
  selector: 'mifosx-work-information-fields',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    MatSelect,
    MatOption,
    NumberStepperComponent,
    GroupedPhoneDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="work-fields" [formGroup]="form()">
      <mat-form-field appearance="outline" class="employer">
        <mat-label>{{ 'labels.economicActivity.work.employer' | translate }}</mat-label>
        <input matInput formControlName="employerName" autocomplete="organization" />
        <mat-hint align="end">{{ employerLength() }} / {{ employerMax }}</mat-hint>
        @if (form().controls.employerName.hasError('maxCodePoints')) {
          <mat-error>{{ 'errors.economicActivity.work.employer' | translate: { max: employerMax } }}</mat-error>
        } @else if (serverError('employerName'); as key) {
          <mat-error>{{ key | translate }}</mat-error>
        }
      </mat-form-field>

      @if (seniorityOptions(); as options) {
        <mat-form-field appearance="outline" class="seniority">
          <mat-label>{{ 'labels.economicActivity.work.seniority' | translate }}</mat-label>
          <mat-select formControlName="seniorityId">
            <mat-option [value]="null">{{ 'labels.economicActivity.work.noSeniority' | translate }}</mat-option>
            @for (option of options; track option.id) {
              <mat-option [value]="option.id">{{ option.name }}</mat-option>
            }
          </mat-select>
          @if (serverError('seniorityId'); as key) {
            <mat-error>{{ key | translate }}</mat-error>
          }
        </mat-form-field>
      }

      <mat-form-field appearance="outline" class="phone">
        <mat-label>{{ 'labels.economicActivity.work.phone' | translate }}</mat-label>
        <input matInput mifosxGroupedPhone formControlName="workPhone" placeholder="000 000 0000" />
        <mat-hint>{{ 'labels.economicActivity.work.phoneHint' | translate: { digits: phoneDigits } }}</mat-hint>
        @if (form().controls.workPhone.hasError('workPhone')) {
          <mat-error>{{ 'errors.economicActivity.work.phone' | translate: { digits: phoneDigits } }}</mat-error>
        } @else if (serverError('workPhone'); as key) {
          <mat-error>{{ key | translate }}</mat-error>
        }
      </mat-form-field>

      <div class="dependents">
        <span class="dependents-label" aria-hidden="true">
          {{ 'labels.economicActivity.work.dependents' | translate }}
        </span>
        <mifosx-number-stepper
          formControlName="economicDependents"
          label="labels.economicActivity.work.dependents"
          [min]="dependentsMin"
          [max]="dependentsMax"
          [invalid]="dependentsInvalid()"
          [describedBy]="dependentsInvalid() ? dependentsErrorId : dependentsHintId"
        ></mifosx-number-stepper>
        @if (dependentsInvalid()) {
          <span class="dependents-error" role="alert" [id]="dependentsErrorId">
            {{
              serverError('economicDependents') ?? 'errors.economicActivity.work.dependents'
                | translate: { min: dependentsMin, max: dependentsMax }
            }}
          </span>
        } @else {
          <span class="dependents-hint" [id]="dependentsHintId">
            {{ 'labels.economicActivity.work.dependentsHint' | translate: { min: dependentsMin, max: dependentsMax } }}
          </span>
        }
      </div>
    </div>
  `,
  styles: `
    .work-fields {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      align-items: flex-start;
    }

    .employer {
      flex: 2 1 280px;
    }

    .seniority,
    .phone {
      flex: 1 1 200px;
    }

    .dependents {
      display: flex;
      flex: 0 1 auto;
      flex-direction: column;
      gap: 4px;
    }

    .dependents-label {
      font-size: 0.875rem;
      font-weight: 500;
    }

    .dependents-hint,
    .dependents-error {
      font-size: 0.75rem;
    }

    .dependents-hint {
      color: var(--mat-sys-on-surface-variant, var(--ds-text-2));
    }

    .dependents-error {
      color: var(--ds-alert);
    }
  `
})
export class WorkInformationFieldsComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);

  readonly form = input.required<EconomicActivityForm>();
  /** Options of the EMPLOYMENT_SENIORITY code; null hides the field. */
  readonly seniorityOptions = input<SeniorityOption[] | null>(null);

  readonly employerMax = EMPLOYER_NAME_MAX;
  readonly phoneDigits = WORK_PHONE_DIGITS;
  readonly dependentsMin = DEPENDENTS_MIN;
  readonly dependentsMax = DEPENDENTS_MAX;
  private readonly id = nextId++;
  readonly dependentsHintId = `work-dependents-hint-${this.id}`;
  readonly dependentsErrorId = `work-dependents-error-${this.id}`;

  ngOnInit(): void {
    // The parent page is OnPush; redraw when the form changes, for the counter and the errors.
    this.form()
      .events.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.changeDetector.markForCheck());
  }

  employerLength(): number {
    return codePointLength(this.form().controls.employerName.value ?? '');
  }

  dependentsInvalid(): boolean {
    const control = this.form().controls.economicDependents;
    return control.hasError('dependents') || control.hasError('server');
  }

  /** A field error the server returned, kept on the control as `{ server: key }` until it is edited. */
  serverError(field: keyof EconomicActivityForm['controls']): string | null {
    return this.form().controls[field].getError('server') ?? null;
  }
}
