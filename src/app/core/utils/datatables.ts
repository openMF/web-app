/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { SettingsService } from 'app/settings/settings.service';
import { TranslateService } from '@ngx-translate/core';
import { CheckboxBase } from 'app/shared/form-dialog/formfield/model/checkbox-base';
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { DateTimepickerBase } from 'app/shared/form-dialog/formfield/model/datetimepicker-base';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import { Dates } from './dates';
import { AbstractControl, ValidationErrors } from '@angular/forms';

@Injectable({
  providedIn: 'root'
})
export class Datatables {
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService, { optional: true });

  /**
   * Locale sent with data table values. Fineract reads data table values as text and parses numbers with the locale
   * of the request, so 10.5 sent with de is stored as 105. The dates sent with it use yyyy-MM-dd or yyyy-MM-dd HH:mm,
   * without month names.
   */
  public static readonly LOCALE = 'en';

  systemFields: string[] = [
    'id',
    'created_at',
    'updated_at'
  ];

  entitiesIdFields: string[] = [
    'client_id',
    'savings_account_id',
    'savings_transaction_id',
    'loan_id',
    'wc_loan_id',
    'group_id',
    'center_id',
    'office_id',
    'product_loan_id',
    'wc_product_loan_id',
    'savings_product_id',
    'share_product_id'
  ];

  public getFormfields(columns: any, dateTransformColumns: string[], dataTableEntryObject: any): any {
    if (!Array.isArray(columns)) {
      return [];
    }
    return columns.map((column: any) => {
      const displayLabel = this.getDisplayLabel(column.columnName, columns);
      const colName = column.columnName ? column.columnName.toLowerCase().replace(/[_\s]+/g, '') : '';
      const isMinSavingsAmount = colName.includes('minimumsavingsamountpermeeting');
      const isPriceOneShare = colName.includes('priceofoneshare');
      const isRestrictedField = [
        'mtn',
        'airtel',
        'officephone',
        'office_phone',
        'office phone'
      ].some((name) => colName.includes(name.replace(/[_\s]+/g, '')));
      const columnDisplayType = this.isJson(column.columnDisplayType, column.columnType)
        ? 'JSON'
        : this.normalizeColumnType(column.columnDisplayType);
      const isNumericField = columnDisplayType === 'INTEGER' || columnDisplayType === 'DECIMAL';
      switch (columnDisplayType) {
        case 'INTEGER':
        case 'STRING':
        case 'DECIMAL':
        case 'TEXT': {
          const inputOptions: any = {
            controlName: column.columnName,
            label: displayLabel,
            value: '',
            type: columnDisplayType === 'INTEGER' || columnDisplayType === 'DECIMAL' ? 'number' : 'text',
            required: column.isColumnNullable ? false : true
          };
          if (isMinSavingsAmount || isPriceOneShare || isRestrictedField || isNumericField) {
            inputOptions.min = 0;
          }
          return new InputBase(inputOptions);
        }
        case 'BOOLEAN':
          // A required checkbox only accepts `true`, so a mandatory column could never be saved as "No".
          // Default mandatory columns to `false` instead, which always satisfies the NOT NULL constraint.
          return new CheckboxBase({
            controlName: column.columnName,
            label: displayLabel,
            value: column.isColumnNullable ? '' : false,
            type: 'checkbox',
            required: false
          });
        case 'CODELOOKUP':
          return new SelectBase({
            controlName: column.columnName,
            label: displayLabel,
            value: '',
            options: { label: 'value', value: 'id', data: column.columnValues },
            required: column.isColumnNullable ? false : true
          });
        case 'DATE': {
          dateTransformColumns?.push(column.columnName);
          if (dataTableEntryObject && !dataTableEntryObject.dateFormat) {
            dataTableEntryObject.dateFormat = Dates.DEFAULT_DATEFORMAT;
          }
          const datepicker = new DatepickerBase({
            controlName: column.columnName,
            label: displayLabel,
            value: '',
            maxDate: this.settingsService.maxAllowedDate,
            required: column.isColumnNullable ? false : true
          });
          // DatepickerBase defaults the minimum to 2000-01-01, which silently invalidates stored dates such as
          // birth dates and keeps the edit dialog's submit button disabled. Data table dates have no lower bound.
          datepicker.minDate = null;
          return datepicker;
        }
        case 'DATETIME': {
          dateTransformColumns?.push(column.columnName);
          if (dataTableEntryObject) {
            dataTableEntryObject.dateFormat = Dates.DEFAULT_DATETIMEFORMAT;
          }
          return new DateTimepickerBase({
            controlName: column.columnName,
            label: displayLabel,
            value: '',
            maxDate: this.settingsService.maxAllowedDate,
            required: column.isColumnNullable ? false : true
          });
        }
        case 'JSON':
          return new FormfieldBase({
            controlType: 'textarea',
            controlName: column.columnName,
            label: displayLabel,
            value: '',
            required: column.isColumnNullable ? false : true,
            validators: [this.jsonValidator]
          });
      }
    });
  }

  public isEntityId(columnName: string): boolean {
    return this.entitiesIdFields.includes(columnName);
  }

  public isSystemColumn(columnName: string): boolean {
    return this.systemFields.includes(columnName) || this.entitiesIdFields.includes(columnName);
  }

  public filterSystemColumns(columnHeaders: any): any {
    if (!Array.isArray(columnHeaders)) {
      return [];
    }
    return columnHeaders.filter((column: any, index: number) => {
      if (column && !this.isSystemColumn(column.columnName)) {
        column.idx = index;
        return true;
      }
      return false;
    });
  }

  /**
   * The form control name of a column. It is the whole column name: the part before `_cd_` is the code,
   * and two columns can use the same code.
   */
  public getInputName(datatableInput: any): string {
    return datatableInput?.columnName || '';
  }

  public isNumeric(columnType: string): boolean {
    return this.isColumnType(columnType, 'INTEGER') || this.isColumnType(columnType, 'DECIMAL');
  }

  public isDate(columnType: string): boolean {
    return this.isColumnType(columnType, 'DATE') || this.isColumnType(columnType, 'DATETIME');
  }

  public isDateTime(columnType: string): boolean {
    return this.isColumnType(columnType, 'DATETIME');
  }

  public isBoolean(columnType: string): boolean {
    return this.isColumnType(columnType, 'BOOLEAN');
  }

  public isDropdown(columnType: string): boolean {
    return this.isColumnType(columnType, 'CODELOOKUP');
  }

  public isString(columnType: string): boolean {
    return this.isColumnType(columnType, 'STRING');
  }

  public isText(columnType: string): boolean {
    return this.isColumnType(columnType, 'TEXT');
  }

  public isJson(columnType: string, columnTypeName?: string): boolean {
    return this.isColumnType(columnType, 'JSON') || this.isColumnType(columnTypeName || '', 'JSON');
  }

  public isColumnType(columnType: string, expectedType: string): boolean {
    return this.normalizeColumnType(columnType) === this.normalizeColumnType(expectedType);
  }

  public normalizeColumnType(columnType: string): string {
    return (columnType || '').toString().trim().toUpperCase();
  }

  public buildPayload(datatableInputs: any, datatableDataValues: any, dateFormat: string, output: any): any {
    const target = output ?? {};
    if (!Array.isArray(datatableInputs)) {
      return target;
    }
    const values = datatableDataValues ?? {};
    let existDate = false;
    let existDateTime = false;
    datatableInputs.forEach((input: any) => {
      if (!input?.columnName) {
        return;
      }
      const controlName = this.getInputName(input);
      const value = values[controlName];
      const isBlank = value === null || value === undefined || value === '';
      if (this.isNumeric(input.columnDisplayType)) {
        // A blank optional number must stay empty: converting it would store 0 for a value nobody entered.
        target[input.columnName] = isBlank ? null : Number(value);
      } else if (this.isDate(input.columnDisplayType)) {
        if (isBlank) {
          target[input.columnName] = null;
        } else if (this.isDateTime(input.columnDisplayType)) {
          target[input.columnName] = this.dateUtils.formatDate(value, Dates.DEFAULT_DATETIMEFORMAT);
          existDateTime = true;
        } else {
          target[input.columnName] = this.dateUtils.formatDate(value, dateFormat);
          existDate = true;
        }
      } else {
        target[input.columnName] = value;
      }
    });

    if (existDate) {
      target['dateFormat'] = dateFormat;
    }
    if (existDateTime) {
      // Without it Fineract reads date-time values with dateFormat, which has no time.
      target['dateTimeFormat'] = Dates.DEFAULT_DATETIMEFORMAT;
    }
    return target;
  }

  public isSystemDefined(attr: string): boolean {
    return this.systemFields.includes(attr);
  }

  public getName(columnName: any): string {
    if (columnName && columnName.includes('_cd_')) {
      return columnName.split('_cd_')[0];
    }
    return columnName;
  }

  public toDisplayLabel(columnName: string): string {
    if (!columnName) {
      return '';
    }

    // Handle CODELOOKUP pattern: extract the part after _cd_
    if (columnName.includes('_cd_')) {
      const parts = columnName.split('_cd_');
      // Ensure parts[1] exists and is not empty before processing
      if (parts.length > 1 && parts[1] && parts[1].trim()) {
        // Filter out standalone "cd" or "CD" words that are artifacts from naming convention
        // This only affects display, not database column names
        const displayWords = parts[1]
          .split('_')
          .filter((word) => word.trim() && word.toLowerCase() !== 'cd') // Remove empty strings and standalone "cd" artifacts
          .join(' ');

        // Return empty string if all words were filtered out, otherwise return formatted label
        return displayWords || parts[1].trim();
      }
    }

    if (columnName.includes('_')) {
      return (
        columnName
          .split('_')
          .filter((word) => word.trim() && word.toLowerCase() !== 'cd')
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
          .join(' ') || columnName
      );
    }
    return columnName;
  }

  /** Whether another of the columns uses the same code, so the name of the code can't tell them apart. */
  public sharesCode(columnName: string, columns: any[]): boolean {
    const code = this.getName(columnName);
    return code !== columnName && columns.filter((column) => this.getName(column.columnName) === code).length > 1;
  }

  /**
   * The label of a column. The translation of its code name comes first, unless another column has the same code.
   * @param columns All columns of the data table.
   */
  public getDisplayLabel(columnName: string, columns: any[] = []): string {
    const normalizedColumnName = this.getName(columnName);
    const rawKey = `labels.inputs.${normalizedColumnName}`;
    const translatedRawLabel = this.translateService?.instant(rawKey) ?? rawKey;
    if (translatedRawLabel !== rawKey && !this.sharesCode(columnName, columns)) {
      return translatedRawLabel;
    }
    const displayLabel = this.toDisplayLabel(columnName);
    const displayKey = `labels.inputs.${displayLabel}`;
    const translatedDisplayLabel = this.translateService?.instant(displayKey) ?? displayKey;
    return translatedDisplayLabel === displayKey ? displayLabel : translatedDisplayLabel;
  }

  public getCodeLookupValue(columnHeader: any, id: number): string {
    if (!Array.isArray(columnHeader?.columnValues) || id === null || id === undefined) {
      return '';
    }
    const codeValue = columnHeader.columnValues.find((cv: any) => cv?.id === id);
    return codeValue ? codeValue.value : id.toString();
  }

  public jsonValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (value === null || value === undefined || value === '') {
      return null;
    }
    if (typeof value !== 'string') {
      return null;
    }
    try {
      JSON.parse(value);
      return null;
    } catch {
      return { json: true };
    }
  }

  public formatJsonValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return '';
    }
    if (typeof value === 'string') {
      try {
        return JSON.stringify(JSON.parse(value), null, 2);
      } catch {
        return value;
      }
    }
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  public getCodeName(columnName: string): string {
    if (columnName && columnName.includes('_cd_')) {
      return columnName.split('_cd_')[0];
    }
    return '';
  }

  public isValidUrl(urlString: string): boolean {
    if (!urlString) {
      return false;
    }
    try {
      const url = new URL(urlString);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  public isPhoneNumberField(columnName: string): boolean {
    if (!columnName || typeof columnName !== 'string') {
      return false;
    }
    const lowerName = columnName.toLowerCase();
    const compactName = lowerName.replace(/[_\s]+/g, '');
    const spacedName = lowerName.replace(/[_\s-]+/g, ' ');
    const phonePatterns = [
      /\bphone\b/,
      /\btelefono\b/,
      /\bcelular\b/,
      /\bmobile(?:phone|no|num|number)?\b/,
      /\bfijo\b/,
      /\blandline\b/,
      /\bcellphone\b/,
      /\bofficephone\b/,
      /\bhomephone\b/,
      /\bmtn\b/,
      /\bairtel\b/
    ];
    return phonePatterns.some((pattern) => pattern.test(compactName) || pattern.test(spacedName));
  }
}
