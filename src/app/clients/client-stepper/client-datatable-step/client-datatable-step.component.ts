/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, OnInit, inject } from '@angular/core';
import { FormBuilder, FormControl, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Datatables } from 'app/core/utils/datatables';
import { Dates } from 'app/core/utils/dates';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';

@Component({
  selector: 'mifosx-client-datatable-step',
  templateUrl: './client-datatable-step.component.html',
  styleUrls: ['./client-datatable-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientDatatableStepComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private datatableService = inject(Datatables);

  /** Input Fields Data */
  @Input() datatableData: any;
  /** Columns captured elsewhere, such as by the economic activity step; they are left out of the form and payload. */
  @Input() excludedColumns: readonly string[] = [];
  /** Create Input Form */
  datatableForm: FormGroup;

  datatableInputs: any = [];

  ngOnInit(): void {
    this.datatableInputs = this.datatableService
      .filterSystemColumns(this.datatableData.columnHeaderData)
      // A mandatory column stays: the row could not be created without it.
      .filter((input: any) => !(input.isColumnNullable && this.excludedColumns.includes(input.columnName)));
    const inputItems: any = {};
    this.datatableInputs.forEach((input: any) => {
      input.controlName = this.getInputName(input);
      if (!input.isColumnNullable) {
        if (this.isNumeric(input.columnDisplayType)) {
          inputItems[input.controlName] = new FormControl(0, [Validators.required]);
        } else if (this.isBoolean(input.columnDisplayType)) {
          // An unticked checkbox means "No", so a mandatory one starts with that answer.
          inputItems[input.controlName] = new FormControl(false);
        } else if (this.isJson(input)) {
          inputItems[input.controlName] = new FormControl('', [
            Validators.required,
            this.datatableService.jsonValidator
          ]);
        } else {
          inputItems[input.controlName] = new FormControl('', [Validators.required]);
        }
      } else if (this.isJson(input)) {
        inputItems[input.controlName] = new FormControl('', [this.datatableService.jsonValidator]);
      } else {
        inputItems[input.controlName] = new FormControl('');
      }
    });
    this.datatableForm = this.formBuilder.group(inputItems);
  }

  getInputName(datatableInput: any): string {
    return this.datatableService.getInputName(datatableInput);
  }

  getDisplayLabel(datatableInput: any): string {
    return this.datatableService.getDisplayLabel(datatableInput.columnName, this.datatableInputs);
  }

  isNumeric(columnType: string) {
    return this.datatableService.isNumeric(columnType);
  }

  isDate(columnType: string) {
    return this.datatableService.isDate(columnType);
  }

  isDateTime(columnType: string) {
    return this.datatableService.isDateTime(columnType);
  }

  isBoolean(columnType: string) {
    return this.datatableService.isBoolean(columnType);
  }

  isDropdown(columnType: string) {
    return this.datatableService.isDropdown(columnType);
  }

  isString(columnType: string) {
    return this.datatableService.isString(columnType);
  }

  isText(columnType: string) {
    return this.datatableService.isText(columnType);
  }

  isJson(datatableInput: any) {
    return this.datatableService.isJson(datatableInput.columnDisplayType, datatableInput.columnType);
  }

  get payload(): any {
    const dateFormat = Dates.DEFAULT_DATEFORMAT;
    const datatableDataValues = this.datatableForm.value;

    const data = this.datatableService.buildPayload(this.datatableInputs, datatableDataValues, dateFormat, {
      locale: Datatables.LOCALE
    });

    return {
      registeredTableName: this.datatableData.registeredTableName,
      data: data
    };
  }
}
