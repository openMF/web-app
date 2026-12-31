/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';

/** Custom Services */
import { ReportsService } from '../reports.service';
import { SettingsService } from 'app/settings/settings.service';

/** Custom Models */
import { ReportParameter } from '../common-models/report-parameter.model';
import { SelectOption } from '../common-models/select-option.model';
import { Dates } from 'app/core/utils/dates';
import { GlobalConfiguration } from 'app/system/configurations/global-configurations-tab/configuration.model';
import { sanitizeCsvValue, sanitizeExportValue } from 'app/core/utils/csv.utils';
import { downloadBlob } from 'app/core/utils/file-download.utils';

import * as ExcelJS from 'exceljs';
import { AlertService } from 'app/core/alert/alert.service';
import { TranslateService } from '@ngx-translate/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TableAndSmsComponent } from './table-and-sms/table-and-sms.component';
import { ChartComponent } from './chart/chart.component';
import { PentahoComponent } from './pentaho/pentaho.component';
import { BirtComponent } from './birt/birt.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CLIENT_REPORT_ERROR_KEYS } from './client-pdf-reports';

/**
 * Run report component.
 */
@Component({
  selector: 'mifosx-run-report',
  templateUrl: './run-report.component.html',
  styleUrls: ['./run-report.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    TableAndSmsComponent,
    ChartComponent,
    PentahoComponent,
    BirtComponent
  ]
})
export class RunReportComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private reportsService = inject(ReportsService);
  private settingsService = inject(SettingsService);
  private alertService = inject(AlertService);
  private translateService = inject(TranslateService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();

  /** Contains report specifications i.e: name, type and id */
  report: any = {};
  /** Formatted data post labeling of report parameters fetched from API */
  paramData: ReportParameter[] = [];
  /** Array of all parent parameters */
  parentParameters: any[] = [];
  /** Parameter data to configure pentaho output */
  pentahoReportParameters: any[] = [];
  /** Data to be passed on to component selectors */
  dataObject: any;

  /** Initializes new form group eportForm */
  reportForm: FormGroup<Record<string, FormControl>> = new FormGroup({});
  /** Static Form control for decimal places in output */
  decimalChoice = new FormControl();

  /** Toggles Report form */
  isCollapsed = false;
  /** Toggles  Table output. */
  hideTable = true;
  /** Toggles Chart output */
  hideChart = true;
  /** Toggles Pentaho output */
  hidePentaho = true;
  /** Toggles BIRT output */
  hideBirt = true;
  /** Report uses dates */
  reportUsesDates = false;
  exportToS3Allowed = false;
  reportToBeExportedInRepository: any;
  exportToS3Repository: string;
  outputTypeOptions: any[] = [];

  isProcessing = false;

  /** Options for the decimal-precision segmented control. */
  readonly decimalOptions: string[] = [
    '0',
    '1',
    '2',
    '3',
    '4'
  ];

  private dateRangeValidatorApplied = false;
  clientReportError: string | null = null;

  /**
   * Fetches report specifications from route params and retrieves report parameters data from `resolve`.
   * @param {ActivatedRoute} route ActivatedRoute.
   * @param {ReportsService} reportsService ReportsService
   * @param {SettingsService} settingsService Settings Service
   * @param {Dates} dateUtils Date Utils
   */
  constructor() {
    this.report.name = this.route.snapshot.params['name'];
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((queryParams: { type: any; id: any }) => {
        this.report.type = queryParams.type;
        this.report.id = queryParams.id;
      });
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { reportParameters: ReportParameter[]; configurations: any }) => {
        this.report.name = this.route.snapshot.params['name'];
        this.clientReportError = null;
        this.reportForm = new FormGroup({});
        this.parentParameters = [];
        this.dateRangeValidatorApplied = false;
        // Resolver data must remain unchanged for other reports sharing DefaultClient.
        this.paramData = data.reportParameters.map((parameter) => ({
          ...parameter,
          selectOptions: [...(parameter.selectOptions ?? [])],
          childParameters: [] as ReportParameter[]
        }));
        this.paramData
          .filter((parameter) => this.isClientIdParameter(parameter))
          .forEach((parameter) => {
            parameter.displayType = 'text';
            parameter.label = 'Client number';
            parameter.parentParameterName = null;
            parameter.inputName = 'R_clientId';
            parameter.pentahoName = 'R_clientId';
          });
        this.createRunReportForm();
        if (this.isTableReport()) {
          const amazonS3Config = data.configurations.globalConfiguration.find(
            (config: GlobalConfiguration) => config.name === 'amazon-s3'
          );
          const reportExportS3Config = data.configurations.globalConfiguration.find(
            (config: GlobalConfiguration) => config.name === 'report-export-s3-folder-name'
          );

          if (
            amazonS3Config &&
            amazonS3Config.enabled &&
            reportExportS3Config &&
            reportExportS3Config.enabled &&
            reportExportS3Config.stringValue
          ) {
            this.exportToS3Allowed = true;
            this.exportToS3Repository = reportExportS3Config.stringValue;
          }
        }
      });
  }

  isTableReport(): boolean {
    return this.report.type === 'Table';
  }

  isPentahoReport(): boolean {
    return this.report.type === 'Pentaho';
  }

  isBirtReport(): boolean {
    return this.report.type === 'BIRT';
  }

  isClientReport(): boolean {
    return this.paramData.some((parameter) => this.isClientIdParameter(parameter));
  }

  isClientIdParameter(parameter: ReportParameter): boolean {
    return this.isBirtReport() && parameter.name === 'DefaultClient' && parameter.variable === 'clientId';
  }

  /**
   * Creates and sets the run report form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.maxAllowedDate;
  }

  /**
   * Establishes form controls for Report Parameter's name attribute,
   * Fetches dropdown options and builds child dependencies.
   */
  createRunReportForm() {
    this.paramData.forEach((param: ReportParameter) => {
      if (!param.parentParameterName) {
        // Non Child Parameter
        const control = new FormControl('', Validators.required);
        if (this.isClientIdParameter(param)) {
          control.addValidators([
            Validators.pattern(/^(?=.*[1-9])[0-9]+$/),
            () => (this.clientReportError ? { birtValidation: true } : null)
          ]);
          control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
            this.clientReportError = null;
            control.updateValueAndValidity({ emitEvent: false });
          });
        }
        this.reportForm.addControl(param.name, control);
        if (param.displayType === 'select') {
          this.fetchSelectOptions(param, param.name);
        }
      } else {
        // Child Parameter
        const parent: ReportParameter = this.paramData.find((entry: any) => entry.name === param.parentParameterName);
        if (parent != null) {
          parent.childParameters.push(param);
          this.updateParentParameters(parent);
        }
      }
    });
    if (this.isPentahoReport()) {
      this.reportForm.addControl('outputType', new FormControl('', Validators.required));
      this.outputTypeOptions = this.buildOutputTypeOptions();
      this.mapPentahoParams();
    }
    if (this.isBirtReport()) {
      this.reportForm.addControl(
        'outputType',
        new FormControl(this.isClientReport() ? 'PDF' : '', Validators.required)
      );
      this.outputTypeOptions = this.buildOutputTypeOptions().filter(
        (option) => !this.isClientReport() || option.value === 'PDF'
      );
      this.mapBirtParams();
    }
    if (this.exportToS3Allowed) {
      this.reportForm.addControl('exportOutputToS3', new FormControl(false));
    }
    this.decimalChoice.patchValue('2');
    this.setChildControls();
    this.addDateRangeValidator();
  }

  private buildOutputTypeOptions() {
    return [
      { name: 'PDF format', value: 'PDF', i18nKey: 'labels.inputs.PDF format' },
      { name: 'Normal format', value: 'HTML', i18nKey: 'labels.inputs.Normal format' },
      { name: 'Excel format', value: 'XLS', i18nKey: 'labels.inputs.Excel format' },
      { name: 'Excel 2007 format', value: 'XLSX', i18nKey: 'labels.inputs.Excel 2007 format' },
      { name: 'CSV format', value: 'CSV', i18nKey: 'labels.inputs.CSV format' },
      { name: 'XML format', value: 'XML', i18nKey: 'labels.inputs.XML format' }
    ];
  }

  setDecimal(value: string): void {
    this.decimalChoice.setValue(value);
  }

  setOutputType(value: string): void {
    if (this.isClientReport() && value !== 'PDF') {
      return;
    }
    const control = this.reportForm.get('outputType');
    if (!control) {
      return;
    }
    control.setValue(value as never);
    control.markAsTouched();
  }

  toggleS3(): void {
    const control = this.reportForm.get('exportOutputToS3');
    if (!control) {
      return;
    }
    control.setValue(!control.value as never);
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
   * Maps pentaho specific names to form-control names.
   */
  mapPentahoParams() {
    this.reportsService.getPentahoParams(this.report.id).subscribe((data: any) => {
      data.forEach((entry: any) => {
        const param: ReportParameter = this.paramData.find((_entry: any) => _entry.name === entry.parameterName);
        if (param && entry.reportParameterName) {
          param.pentahoName = `R_${entry.reportParameterName}`;
        } else if (!param) {
          console.warn('Pentaho parameter not found in paramData:', entry.parameterName);
        }
      });
    });
  }

  /**
   * Maps BIRT specific names to form-control names.
   */
  mapBirtParams() {
    const parameters = this.paramData;
    const clientParameters = parameters.filter((parameter) => this.isClientIdParameter(parameter));
    this.reportsService
      .getBirtParams(this.report.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: any) => {
        data.forEach((entry: any) => {
          const param: ReportParameter = parameters.find((_entry: any) => _entry.name === entry.parameterName);
          if (param && entry.reportParameterName) {
            param.pentahoName = `R_${entry.reportParameterName}`;
          } else if (!param) {
            console.warn('BIRT parameter not found in paramData:', entry.parameterName);
          }
        });
        clientParameters.forEach((parameter) => {
          parameter.pentahoName = 'R_clientId';
        });
        this.cdr.markForCheck();
      });
  }

  /** Recover the form after a failed binary response; keep validation through form reattachment. */
  async handleBirtError(response: HttpErrorResponse): Promise<void> {
    this.isCollapsed = false;
    this.hideBirt = true;
    let body = response.error;
    try {
      if (body instanceof ArrayBuffer || Object.prototype.toString.call(body) === '[object ArrayBuffer]') {
        body = JSON.parse(new TextDecoder().decode(body));
      } else if (body instanceof Blob) {
        body = JSON.parse(await body.text());
      } else if (typeof body === 'string') {
        body = JSON.parse(body);
      }
    } catch {
      body = null;
    }
    const code = body?.errors?.[0]?.userMessageGlobalisationCode ?? body?.userMessageGlobalisationCode;
    const key = CLIENT_REPORT_ERROR_KEYS[code];
    const parameter = this.paramData.find((entry) => this.isClientIdParameter(entry));
    if (response.status === 400 && key && parameter) {
      this.clientReportError = this.translateService.instant(key);
      const control = this.reportForm.get(parameter.name);
      control?.updateValueAndValidity({ emitEvent: false });
      control?.markAsTouched();
    }
    this.cdr.markForCheck();
  }

  addDateRangeValidator(): void {
    if (this.dateRangeValidatorApplied) {
      return;
    }

    const dateParams = this.paramData.filter((param: ReportParameter) => param.displayType === 'date');
    const startParam = dateParams.find((param: ReportParameter) => this.isStartDateParam(param));
    const endParam = dateParams.find((param: ReportParameter) => this.isEndDateParam(param));

    if (!startParam || !endParam) {
      return;
    }

    const startControl = this.reportForm.get(startParam.name);
    const endControl = this.reportForm.get(endParam.name);

    if (!startControl || !endControl) {
      return;
    }

    endControl.addValidators(this.endDateAfterStartValidator(startParam.name));
    endControl.updateValueAndValidity({ emitEvent: false });
    startControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => endControl.updateValueAndValidity({ emitEvent: false }));

    this.dateRangeValidatorApplied = true;
  }

  endDateAfterStartValidator(startControlName: string): ValidatorFn {
    return (control: AbstractControl) => {
      const startControl = control.parent?.get(startControlName);
      const startValue = startControl?.value;
      const endValue = control.value;

      if (!startValue || !endValue) {
        return null;
      }

      const startDate = new Date(startValue);
      const endDate = new Date(endValue);

      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        return null;
      }

      if (endDate < startDate) {
        return { endBeforeStart: true };
      }

      return null;
    };
  }

  isStartDateParam(param: ReportParameter): boolean {
    const identifier = `${param.name}${param.variable}${param.label}`.toLowerCase();
    return identifier.includes('start') || identifier.includes('from');
  }

  isEndDateParam(param: ReportParameter): boolean {
    const identifier = `${param.name}${param.variable}${param.label}`.toLowerCase();
    return identifier.includes('end') || identifier.includes('to');
  }

  /**
   * Subscribes to changes in parent parameters value, builds child parameter vis-a-vis parent's value.
   */
  setChildControls() {
    this.parentParameters.forEach((param: ReportParameter) => {
      const parentControl = this.reportForm.get(param.name);
      if (!parentControl) {
        return;
      }
      parentControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((option: any) => {
        param.childParameters.forEach((child: ReportParameter) => {
          const newControl =
            child.displayType === 'none' ? new FormControl(child.defaultVal) : new FormControl('', Validators.required);

          if (this.reportForm.contains(child.name)) {
            this.reportForm.setControl(child.name, newControl);
          } else {
            this.reportForm.addControl(child.name, newControl);
          }

          if (child.displayType === 'select') {
            child.selectOptions = [];
            const parentId = option?.id ?? option;
            const inputstring = `${child.name}?${param.inputName}=${parentId}`;
            this.fetchSelectOptions(child, inputstring);
          }
        });
        this.addDateRangeValidator();
        this.cdr.markForCheck();
      });
    });
  }

  /**
   * Fetches Select Dropdown options for param type "Select".
   * @param {ReportParameter} param Parameter for which dropdown options are required.
   * @param {string} inputstring url substring for API call.
   */
  fetchSelectOptions(param: ReportParameter, inputstring: string) {
    this.reportsService.getSelectOptions(inputstring).subscribe((options: SelectOption[]) => {
      param.selectOptions = options;
      if (param.selectAll === 'Y') {
        param.selectOptions.push({ id: '-1', name: 'All' });
      }
      this.cdr.markForCheck();
    });
  }

  /**
   * Formats user response and readies it for utilization by run report function.
   * @param {any} response Object containing formcontrol values.
   */
  formatUserResponse(response: any) {
    const formattedResponse: any = {};
    let newKey: string;
    this.reportToBeExportedInRepository = false;
    for (const [
      key,
      value
    ] of Object.entries(response)) {
      if (key === 'outputType') {
        formattedResponse['output-type'] = value;
        continue;
      } else if (key === 'exportOutputToS3') {
        this.reportToBeExportedInRepository = value;
        continue;
      }

      const param: ReportParameter = this.paramData.find((_entry: any) => _entry.name === key);
      if (!param) {
        console.warn('Parameter not found in paramData:', key);
        continue;
      }
      newKey =
        (this.isPentahoReport() || this.isBirtReport()) && param.pentahoName ? param.pentahoName : param.inputName;
      switch (param.displayType) {
        case 'text':
          formattedResponse[newKey] = value;
          break;
        case 'select':
          formattedResponse[newKey] = (value as { id: string | number })['id'];
          break;
        case 'date':
          if (this.isTableReport()) {
            formattedResponse[newKey] = this.dateUtils.formatDate(value, Dates.DEFAULT_DATEFORMAT);
          } else {
            formattedResponse[newKey] = this.dateUtils.formatDate(value, this.settingsService.dateFormat);
          }
          this.reportUsesDates = true;
          break;
        case 'none':
          formattedResponse[newKey] = value;
          break;
      }
    }
    return formattedResponse;
  }

  /**
   * Core run report functionality.
   */
  run() {
    if (this.reportForm.invalid) {
      this.reportForm.markAllAsTouched();
      return;
    }
    this.isCollapsed = true;
    const userResponseValues = this.formatUserResponse(this.reportForm.value);
    let formData = {
      ...userResponseValues
    };
    if (this.isClientReport()) {
      formData['output-type'] = 'PDF';
    }
    if (this.reportUsesDates) {
      let dateFormat = this.settingsService.dateFormat;
      if (this.isTableReport()) {
        dateFormat = Dates.DEFAULT_DATEFORMAT;
      }
      formData = {
        ...formData,
        ...(!this.isBirtReport() && { locale: this.settingsService.language.code }),
        dateFormat: dateFormat
      };
    }
    if (this.reportToBeExportedInRepository) {
      formData['exportS3'] = true;
    } else {
      formData['exportS3'] = false;
    }
    this.dataObject = {
      formData: formData,
      report: this.report,
      decimalChoice: this.decimalChoice.value
    };
    switch (this.report.type) {
      case 'SMS':
      case 'Table':
        this.hideTable = false;
        break;
      case 'Chart':
        this.hideChart = false;
        break;
      case 'Pentaho':
        this.hidePentaho = false;
        break;
      case 'BIRT':
        this.hideBirt = false;
        break;
    }
  }

  runReportAndExport($event: Event): void {
    $event.stopPropagation();
    this.isProcessing = true;
    const userResponseValues = this.formatUserResponse(this.reportForm.value);

    const reportName = this.report.name;
    const payload = {
      ...userResponseValues,
      decimalChoice: this.decimalChoice.value
      // exportCSV: true
    };
    const reportData = this.reportsService.getRunReportData(reportName, payload).pipe(
      // Turn both run buttons on again, after an error too. The page is OnPush, so it needs markForCheck.
      finalize(() => {
        this.isProcessing = false;
        this.cdr.markForCheck();
      })
    );
    reportData.subscribe((res: any) => {
      if (res.data.length > 0) {
        this.alertService.alert({
          type: this.translateService.instant('errors.report.type'),
          message: this.translateService.instant('errors.report.generated', { reportName })
        });

        const displayedColumns: string[] = [];
        res.columnHeaders.forEach((header: any) => {
          displayedColumns.push(header.columnName);
        });

        this.exportToXLS(reportName, res.data, displayedColumns);
      } else {
        this.alertService.alert({
          type: this.translateService.instant('errors.report.type'),
          message: this.translateService.instant('errors.report.generatedNoData', { reportName })
        });
      }
    });
  }

  async exportToXLS(reportName: string, csvData: any, displayedColumns: string[]): Promise<void> {
    const fileName = `${reportName}.xlsx`;

    // Format data for ExcelJS - sanitize text values to prevent formula injection, numbers stay numbers
    const data = csvData.map((object: any) => {
      const row: Record<string, any> = {};
      for (let i = 0; i < displayedColumns.length; i++) {
        row[displayedColumns[i]] = sanitizeExportValue(object.row[i]);
      }
      return row;
    });

    // Create workbook and worksheet
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('report');

    // Add header
    worksheet.addRow(displayedColumns.map(sanitizeCsvValue));

    // Add data rows
    data.forEach((rowObj: any) => {
      worksheet.addRow(displayedColumns.map((col) => rowObj[col]));
    });

    // Write to buffer and trigger download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });

    downloadBlob(blob, fileName);
  }
}
