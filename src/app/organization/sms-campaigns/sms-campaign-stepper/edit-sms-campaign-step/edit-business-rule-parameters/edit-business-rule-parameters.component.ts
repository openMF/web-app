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
  OnChanges,
  Input,
  Output,
  EventEmitter,
  OnInit,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Validators, FormGroup, FormControl, ReactiveFormsModule } from '@angular/forms';

/** Rxjs Imports */
import { distinctUntilChanged, take } from 'rxjs/operators';

/** Custom Services */
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';

/** Custom Models */
import { ReportParameter } from 'app/reports/common-models/report-parameter.model';
import { SelectOption } from 'app/reports/common-models/select-option.model';
import { Dates } from 'app/core/utils/dates';
import { MatDivider } from '@angular/material/divider';
import { NgFor, NgSwitch, NgIf, NgSwitchCase } from '@angular/common';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Parses SMS campaign paramValue into a plain object, defaulting to `{}` when missing or invalid.
 */
function parseParamValue(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, any>;
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, any>) : {};
  } catch {
    return {};
  }
}

/**
 * Edit Business Rule Parameters.
 */
@Component({
  selector: 'mifosx-edit-business-rule-parameters',
  templateUrl: './edit-business-rule-parameters.component.html',
  styleUrls: ['./edit-business-rule-parameters.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDivider,
    NgSwitch,
    NgSwitchCase,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditBusinessRuleParametersComponent implements OnInit, OnChanges {
  private reportsService = inject(ReportsService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Run Report Parameters Data */
  @Input() paramData: any;
  /** SMS Campaign */
  @Input() smsCampaign: any;
  /** Template Parameters Event Emitter */
  @Output() templateParameters = new EventEmitter();

  /** Initializes new form group ReportForm */
  ReportForm = new FormGroup({});
  /** Array of all parent parameters */
  parentParameters: any[] = [];
  /** Displayed user choices */
  paramValue: any;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  ngOnInit(): void {
    this.maxDate = this.settingsService.businessDate;
  }

  ngOnChanges() {
    if (this.paramData) {
      this.ReportForm = new FormGroup({});
      this.paramValue = parseParamValue(this.smsCampaign?.paramValue);
      this.createRunReportForm();
      this.disableFormWhenValid();
      this.getResponseHeaders();
    }
  }

  /**
   * Establishes form controls for Report Parameter's name attribute,
   * Fetches dropdown options and builds child dependencies.
   */
  createRunReportForm() {
    this.paramData.forEach((param: any) => {
      if (!param.parentParameterName) {
        // Non Child Parameter
        this.ReportForm.addControl(param.name, new FormControl('', Validators.required));
        const rawValue = this.paramValue[param.variable];
        switch (param.displayType) {
          case 'text':
            if (rawValue !== undefined && rawValue !== null) {
              this.ReportForm.get(param.name).patchValue(String(rawValue));
            }
            break;
          case 'select':
            this.fetchSelectOptions(param, param.name);
            break;
          case 'date':
            if (rawValue !== undefined && rawValue !== null) {
              const dateFormat = this.settingsService.dateFormat;
              const newControlValue = this.dateUtils.formatDate(String(rawValue), dateFormat);
              this.ReportForm.get(param.name).patchValue(newControlValue);
            }
            break;
        }
      } else {
        // Child Parameter
        const parent: ReportParameter = this.paramData.find((entry: any) => entry.name === param.parentParameterName);
        parent.childParameters.push(param);
        this.updateParentParameters(parent);
      }
    });
    this.setChildControls();
  }

  /**
   * Updates the array of parent parameters.
   * @param {ReportParameter} parent Parent report parameter
   */
  updateParentParameters(parent: ReportParameter) {
    const parentNames = this.parentParameters.map((parameter) => parameter.name);
    if (!parentNames.includes(parent.name)) {
      // Parent's first child.
      this.parentParameters.push(parent);
    } else {
      // Parent already has a child
      const index = parentNames.indexOf(parent.name);
      this.parentParameters[index] = parent;
    }
  }

  /**
   * Subscribes to changes in parent parameters value, builds child parameter vis-a-vis parent's value.
   */
  setChildControls() {
    this.parentParameters.forEach((param: ReportParameter) => {
      this.ReportForm.get(param.name)
        .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((option: any) => {
          param.childParameters.forEach((child: ReportParameter) => {
            if (child.displayType === 'none') {
              this.ReportForm.addControl(child.name, new FormControl(child.defaultVal));
            } else {
              this.ReportForm.addControl(child.name, new FormControl('', Validators.required));
            }
            if (child.displayType === 'select') {
              const inputstring = `${child.name}?${param.inputName}=${option.id}`;
              this.fetchSelectOptions(child, inputstring);
            }
          });
        });
    });
  }

  /**
   * Fetches Select Dropdown options for param type "Select".
   * @param {ReportParameter} param Parameter for which dropdown options are required.
   * @param {string} inputstring url substring for API call.
   */
  fetchSelectOptions(param: ReportParameter, inputstring: string) {
    this.reportsService
      .getSelectOptions(inputstring)
      .pipe(take(1))
      .subscribe((options: SelectOption[]) => {
        param.selectOptions = options;
        if (param.selectAll === 'Y') {
          param.selectOptions.push({ id: '-1', name: 'All' });
        }
        const rawValue = this.paramValue?.[param.variable];
        if (rawValue !== undefined && rawValue !== null) {
          const optionId = String(rawValue);
          const option = options.find((entry) => entry.id === optionId);
          if (option) {
            this.ReportForm.get(param.name)?.patchValue({ id: optionId, name: option.name });
          }
        }
        this.cdr.markForCheck();
      });
  }

  /**
   * Compare function for mat-select.
   * Useful in patching values if value is an object.
   * @param {any} option1 option 1
   * @param {any} option2 option 2.
   */
  compareOptions(option1: any, option2: any) {
    return option1 && option2 && option1.id === option2.id;
  }

  /**
   * Disable the Report Form once all values are patched.
   */
  disableFormWhenValid() {
    this.ReportForm.statusChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((status: string) => {
        if (status === 'VALID') {
          this.ReportForm.disable();
        }
      });
  }

  /**
   * Formats user response and readies it for utilization by run report function.
   * @param {any} response Object containing formcontrol values.
   */
  formatUserResponse(response: any, forHeaders: boolean) {
    const formattedResponse: any = {};
    let newKey: string;
    for (const [
      key,
      value
    ] of Object.entries(response)) {
      const param: ReportParameter = this.paramData.find((_entry: any) => _entry.variable === key);
      if (!param) {
        continue;
      }
      newKey = forHeaders ? param.inputName : param.variable;
      formattedResponse[newKey] = value;
    }
    return formattedResponse;
  }

  /**
   * Gets run report response headers.
   * Emits them via template parameters event emitter.
   * TODO: Replace report object with report name once reports service is refactored.
   */
  getResponseHeaders() {
    const { reportName, ...params } = this.paramValue ?? {};
    if (!reportName) {
      this.templateParameters.emit(null);
      this.ReportForm.disable();
      return;
    }
    const formattedResponse = this.formatUserResponse(params, true);
    this.reportsService
      .getRunReportData(reportName, formattedResponse)
      .pipe(take(1))
      .subscribe(
        (response: any) => {
          this.templateParameters.emit(response.columnHeaders);
        },
        (error: any) => {
          this.templateParameters.emit(null);
          this.ReportForm.disable();
        }
      );
  }
}
