/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, OnInit, inject } from '@angular/core';
import {
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
  ReactiveFormsModule
} from '@angular/forms';
import { Datatables } from 'app/core/utils/datatables';
import { Dates } from 'app/core/utils/dates';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';

@Component({
  selector: 'mifosx-loans-account-datatable-step',
  templateUrl: './loans-account-datatable-step.component.html',
  styleUrls: ['./loans-account-datatable-step.component.scss'],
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
export class LoansAccountDatatableStepComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private datatableService = inject(Datatables);

  /** Input Fields Data */
  @Input() datatableData: any;
  /** Create Input Form */
  datatableForm: UntypedFormGroup;

  datatableInputs: any = [];

  ngOnInit(): void {
    this.datatableInputs = this.datatableData.columnHeaderData.filter((column: any) => {
      return (
        column.columnName !== 'id' &&
        column.columnName !== 'loan_id' &&
        column.columnName !== 'created_at' &&
        column.columnName !== 'updated_at'
      );
    });
    const inputItems: any = {};
    this.datatableInputs.forEach((input: any) => {
      input.controlName = this.getInputName(input);
      if (!input.isColumnNullable) {
        if (this.isNumeric(input.columnDisplayType)) {
          inputItems[input.controlName] = new UntypedFormControl(0, [Validators.required]);
        } else if (this.isBoolean(input.columnDisplayType)) {
          // An unticked checkbox means "No", so a mandatory one starts with that answer.
          inputItems[input.controlName] = new UntypedFormControl(false);
        } else if (this.isJson(input)) {
          inputItems[input.controlName] = new UntypedFormControl('', [
            Validators.required,
            this.datatableService.jsonValidator
          ]);
        } else {
          inputItems[input.controlName] = new UntypedFormControl('', [Validators.required]);
        }
      } else if (this.isJson(input)) {
        inputItems[input.controlName] = new UntypedFormControl('', [this.datatableService.jsonValidator]);
      } else {
        inputItems[input.controlName] = new UntypedFormControl('');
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
    return this.isColumnType(columnType, 'INTEGER') || this.isColumnType(columnType, 'DECIMAL');
  }

  isDate(columnType: string) {
    return this.isColumnType(columnType, 'DATE') || this.isColumnType(columnType, 'DATETIME');
  }

  isDateTime(columnType: string) {
    return this.isColumnType(columnType, 'DATETIME');
  }

  isBoolean(columnType: string) {
    return this.isColumnType(columnType, 'BOOLEAN');
  }

  isDropdown(columnType: string) {
    return this.isColumnType(columnType, 'CODELOOKUP');
  }

  isString(columnType: string) {
    return this.isColumnType(columnType, 'STRING');
  }

  isText(columnType: string) {
    return this.isColumnType(columnType, 'TEXT');
  }

  isJson(datatableInput: any) {
    return this.datatableService.isJson(datatableInput.columnDisplayType, datatableInput.columnType);
  }

  isColumnType(columnType: string, expectedType: string) {
    return this.datatableService.isColumnType(columnType, expectedType);
  }

  get payload(): any {
    const dateFormat = Dates.DEFAULT_DATEFORMAT;
    const data = this.datatableService.buildPayload(this.datatableInputs, this.datatableForm.value, dateFormat, {
      locale: Datatables.LOCALE
    });

    const payload = {
      registeredTableName: this.datatableData.registeredTableName,
      data: data
    };
    return payload;
  }
}
