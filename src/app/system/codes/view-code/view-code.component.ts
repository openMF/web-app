/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import {
  AbstractControl,
  UntypedFormArray,
  UntypedFormBuilder,
  UntypedFormGroup,
  Validators,
  ReactiveFormsModule
} from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** Custom Services */
import { SystemService } from 'app/system/system.service';

/** Custom Components */
import { TranslateService } from '@ngx-translate/core';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { MatButton, MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatCard, MatCardTitle, MatCardContent } from '@angular/material/card';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatTooltip } from '@angular/material/tooltip';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { finalize } from 'rxjs';

/**
 * View Code Component.
 */
@Component({
  selector: 'mifosx-view-code',
  templateUrl: './view-code.component.html',
  styleUrls: ['./view-code.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatCardTitle,
    MatCheckbox,
    MatIconButton,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewCodeComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private systemService = inject(SystemService);
  private router = inject(Router);
  private formBuilder = inject(UntypedFormBuilder);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  /** Code Data */
  codeData: any;
  /** Code Values Data */
  codeValuesData: any[];
  /** Code Values Form */
  codeValuesForm: UntypedFormGroup;
  /** Code Value Row Status */
  codeValueRowStatus: string[] = [];
  /** Rows with an outstanding request. */
  private pendingRows = new WeakSet<AbstractControl>();

  /** Whether the row has a request in flight. */
  isRowPending(index: number): boolean {
    return this.pendingRows.has(this.codeValues.at(index));
  }

  private startRowRequest(row: AbstractControl) {
    this.pendingRows.add(row);
    this.cdr.markForCheck();
  }

  private finishRowRequest(row: AbstractControl) {
    this.pendingRows.delete(row);
    this.cdr.markForCheck();
  }

  /**
   * Retrieves the codes and code values data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {SystemService} systemService System Service.
   * @param {Router} router Router for navigation.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {MatDialog} dialog Dialog reference.
   * @param {TranslateService} translateService Translate Service.
   */
  constructor() {
    this.route.data.subscribe((data: { code: any; codeValues: any }) => {
      this.codeData = data.code;
      this.codeValuesData = data.codeValues.map((value: any) => ({
        ...value,
        isActive: value.active ?? value.isActive
      }));
      if (this.codeValuesForm) {
        this.codeValueRowStatus = [];
        this.createCodeValuesForm();
        this.initCodeValuesForm();
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Creates and initializes the code values form.
   */
  ngOnInit() {
    this.createCodeValuesForm();
    this.initCodeValuesForm();
  }

  /**
   * Initializes the code values form.
   */
  initCodeValuesForm() {
    this.codeValuesData.forEach((codeValue: any) => {
      this.codeValues.push(this.createCodeValuesRow(codeValue));
      this.codeValueRowStatus.push('disabled');
    });
  }

  /**
   * Gets the code values form array.
   * @returns {FormArray} Code values form array.
   */
  get codeValues(): UntypedFormArray {
    return this.codeValuesForm.get('codeValues') as UntypedFormArray;
  }

  /**
   * Creates the code values form.
   */
  createCodeValuesForm() {
    this.codeValuesForm = this.formBuilder.group({
      codeValues: this.formBuilder.array([])
    });
  }

  /**
   * Adds a row to the code values form.
   */
  addCodeValueRow() {
    this.codeValues.push(this.createCodeValuesRow());
    this.codeValues.at(this.codeValues.length - 1).enable();
    this.codeValueRowStatus.push('new');
    this.codeValuesData.push(null);
  }

  /**
   * Creates a code value row in code values form.
   * @param {any} codeValue Code value.
   */
  createCodeValuesRow(codeValue?: any): UntypedFormGroup {
    return this.formBuilder.group({
      name: [
        { value: codeValue ? codeValue.name : '', disabled: true },
        Validators.required
      ],
      description: [{ value: codeValue ? codeValue.description : '', disabled: true }],
      position: [
        { value: codeValue ? codeValue.position : '', disabled: true },
        [
          Validators.required,
          Validators.min(0)
        ]
      ],
      isActive: [{ value: codeValue ? codeValue.isActive : false, disabled: true }]
    });
  }

  /**
   * Deletes the particular code value.
   * @param {number} index Index of the row.
   */
  deleteCodeValue(index: number) {
    const row = this.codeValues.at(index);
    if (this.pendingRows.has(row)) return;
    const codeValueId = this.codeValuesData[index].id;
    this.startRowRequest(row);
    this.systemService
      .deleteCodeValue(this.codeData.id, codeValueId)
      .pipe(finalize(() => this.finishRowRequest(row)))
      .subscribe(() => {
        const currentIndex = this.codeValues.controls.indexOf(row);
        if (currentIndex < 0) return;
        this.codeValuesData.splice(currentIndex, 1);
        this.codeValues.removeAt(currentIndex);
        this.codeValueRowStatus.splice(currentIndex, 1);
        this.cdr.markForCheck();
      });
  }

  /**
   * Removes/Deletes the particular code value which has not been intialised.
   * @param {number} index Index of the row.
   */
  removeNewCodeValue(index: number) {
    if (this.pendingRows.has(this.codeValues.at(index))) return;
    this.codeValuesData.splice(index, 1);
    this.codeValues.removeAt(index);
    this.codeValueRowStatus.splice(index, 1);
  }

  /**
   * Updates the particular code value.
   * @param {number} index Index of the row.
   */
  updateCodeValue(index: number) {
    const row = this.codeValues.at(index);
    if (this.pendingRows.has(row)) return;
    const updatedCodeValue = row.getRawValue();
    const savedValue = this.codeValuesData[index];
    this.startRowRequest(row);
    this.systemService
      .updateCodeValue(this.codeData.id, savedValue.id, updatedCodeValue)
      .pipe(finalize(() => this.finishRowRequest(row)))
      .subscribe(() => {
        const currentIndex = this.codeValues.controls.indexOf(row);
        if (currentIndex < 0) return;
        this.codeValuesData[currentIndex] = { ...savedValue, ...updatedCodeValue, active: updatedCodeValue.isActive };
        this.finishSave(row, currentIndex, updatedCodeValue);
      });
  }

  /**
   * Deletes the code.
   */
  delete() {
    const deleteCodeDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.translateService.instant('labels.inputs.Code') + ' ' + this.codeData.name }
    });
    deleteCodeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.systemService.deleteCode(this.codeData.id).subscribe(() => {
          this.router.navigate(['/system/codes']);
        });
      }
    });
  }

  /**
   * Disables the particular row.
   * @param {number} index Index of the row.
   */
  disableRow(index: number) {
    if (this.pendingRows.has(this.codeValues.at(index))) return;
    this.codeValues.at(index).get('name').setValue(this.codeValuesData[index].name);
    this.codeValues.at(index).get('description').setValue(this.codeValuesData[index].description);
    this.codeValues.at(index).get('position').setValue(this.codeValuesData[index].position);
    this.codeValues.at(index).get('isActive').setValue(this.codeValuesData[index].isActive);
    this.codeValues.at(index).disable();
    this.codeValueRowStatus[index] = 'disabled';
    this.codeValues.at(index).markAsPristine();
  }

  /**
   * Adds the given code value.
   * @param {number} index Index of the row.
   */
  addCodeValue(index: number) {
    const row = this.codeValues.at(index);
    if (this.pendingRows.has(row)) return;
    const newCodeValue = row.getRawValue();
    this.startRowRequest(row);
    this.systemService
      .createCodeValue(this.codeData.id, newCodeValue)
      .pipe(finalize(() => this.finishRowRequest(row)))
      .subscribe((response: any) => {
        const currentIndex = this.codeValues.controls.indexOf(row);
        if (currentIndex < 0) return;
        this.codeValuesData[currentIndex] = { id: response.subResourceId, ...newCodeValue };
        this.finishSave(row, currentIndex, newCodeValue);
      });
  }

  /** Preserve edits made after the request was sent. */
  private finishSave(row: AbstractControl, index: number, submitted: Record<string, unknown>) {
    const current = row.getRawValue();
    if (Object.keys(submitted).every((key) => current[key] === submitted[key])) {
      row.reset(submitted);
      row.disable();
      this.codeValueRowStatus[index] = 'disabled';
    } else {
      row.markAsDirty();
      this.codeValueRowStatus[index] = 'edit';
    }
    this.cdr.markForCheck();
  }

  /**
   * Enables the given row.
   * @param {number} index Index of the row.
   */
  enableRow(index: number) {
    this.codeValues.at(index).enable();
    this.codeValueRowStatus[index] = 'edit';
  }
}
