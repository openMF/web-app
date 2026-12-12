/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

/** Custom Models */
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';

/** Custom Dialogs */
import { TranslateService } from '@ngx-translate/core';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle,
  MatExpansionPanelDescription
} from '@angular/material/expansion';
import { MatDivider } from '@angular/material/divider';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  coordinateValidator,
  hasCoordinateValue,
  normalizeAddressCoordinates
} from 'app/clients/utils/address-coordinate.util';
import { environment } from 'environments/environment';

/**
 * Client Address Step Component
 */
@Component({
  selector: 'mifosx-client-address-step',
  templateUrl: './client-address-step.component.html',
  styleUrls: ['./client-address-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatAccordion,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatExpansionPanelDescription,
    MatDivider,
    MatSlideToggle,
    MatStepperPrevious,
    MatStepperNext
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientAddressStepComponent {
  readonly hasCoordinateValue = hasCoordinateValue;

  get clientAddressLocationEnabled(): boolean {
    return environment.enableClientAddressLocation;
  }

  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Client Address Field Config */
  @Input() clientAddressFieldConfig: any;
  /** Client Template */
  @Input() clientTemplate: any;

  /** Client Address Data */
  clientAddressData: any[] = [];
  /** The add or edit address dialog while it is open. */
  private addressDialogRef?: MatDialogRef<FormDialogComponent>;

  /**
   * @param {MatDialog} dialog Mat Dialog
   * @param {TranslateService} translateService Translate Service.
   */
  constructor() {
    this.clientAddressData = [];
    // The dialog stays open on browser Back until the unsaved-changes guard decides; close it once the page is left.
    inject(DestroyRef).onDestroy(() => this.addressDialogRef?.close());
  }

  /**
   * Adds a client address
   */
  addAddress() {
    const data = {
      title:
        this.translateService.instant('labels.buttons.Add') +
        ' ' +
        this.translateService.instant('labels.catalogs.Client') +
        ' ' +
        this.translateService.instant('labels.heading.Address'),
      formfields: this.getAddressFormFields()
    };
    const addAddressDialogRef = this.dialog.open(FormDialogComponent, {
      data,
      width: '50rem',
      closeOnNavigation: false
    });
    this.addressDialogRef = addAddressDialogRef;
    addAddressDialogRef.afterClosed().subscribe((response: any) => {
      this.addressDialogRef = undefined;
      if (response?.data && response.data.valid !== false) {
        const normalizedAddressData = this.normalizeAddressData(response.data.value);
        normalizedAddressData.isActive = false;
        for (const key in normalizedAddressData) {
          if (normalizedAddressData[key] === '' || normalizedAddressData[key] === undefined) {
            delete normalizedAddressData[key];
          }
        }
        this.clientAddressData.push(normalizedAddressData);
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * Edit Address
   * @param {any} address Address
   * @param {number} index Address index
   */
  editAddress(address: any, index: number) {
    const data = {
      title:
        this.translateService.instant('labels.buttons.Edit') +
        ' ' +
        this.translateService.instant('labels.catalogs.Client') +
        ' ' +
        this.translateService.instant('labels.heading.Address'),
      formfields: this.getAddressFormFields(address),
      layout: { addButtonText: 'Edit' }
    };
    const editAddressDialogRef = this.dialog.open(FormDialogComponent, {
      data,
      width: '50rem',
      closeOnNavigation: false
    });
    this.addressDialogRef = editAddressDialogRef;
    editAddressDialogRef.afterClosed().subscribe((response: any) => {
      this.addressDialogRef = undefined;
      if (response?.data && response.data.valid !== false) {
        const normalizedAddressData = this.normalizeAddressData({ ...address, ...response.data.value });
        normalizedAddressData.isActive = address.isActive;
        for (const key in normalizedAddressData) {
          if (normalizedAddressData[key] === '' || normalizedAddressData[key] === undefined) {
            delete normalizedAddressData[key];
          }
        }
        this.clientAddressData[index] = normalizedAddressData;
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * @param {any} address Client Address
   * @param {number} index Address index
   */
  deleteAddress(address: any, index: number) {
    const deleteAddressDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: {
        deleteContext: `${this.translateService.instant('labels.heading.Address')} ${this.translateService.instant('labels.inputs.Type')} : ${address.addressType} ${index}`
      }
    });
    deleteAddressDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.clientAddressData.splice(index, 1);
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /**
   * Toggles address activity
   * @param {any} address Address
   */
  toggleAddress(address: any) {
    address.isActive = address.isActive ? false : true;
  }

  /**
   * Checks if field is enabled in address configuration
   * @param {any} address Address
   */
  isFieldEnabled(fieldName: any) {
    return this.clientAddressFieldConfig?.find((fieldObj: any) => fieldObj.field === fieldName)?.isEnabled === true;
  }

  /**
   * Retrieves field Id from name.
   * Find pipe doesn't work with accordian.
   * @param {any} address Address
   */
  getSelectedValue(fieldName: any, fieldId: any) {
    return this.clientTemplate?.address?.[0]?.[fieldName]?.find((fieldObj: any) => fieldObj.id === fieldId);
  }

  private normalizeAddressData(addressData: any) {
    return normalizeAddressCoordinates(addressData, this.clientAddressLocationEnabled, {
      latitude: this.isFieldEnabled('latitude'),
      longitude: this.isFieldEnabled('longitude')
    });
  }

  /**
   * Gets formfields for form dialog.
   * @param {any} address Address
   */
  getAddressFormFields(address?: any) {
    let formfields: FormfieldBase[] = [];

    const addressTemplate = this.clientTemplate?.address?.[0];
    if (!addressTemplate) {
      return formfields;
    }
    const latitudeRequired =
      this.clientAddressFieldConfig?.find((field: any) => field.field === 'latitude')?.isMandatory === true;
    const longitudeRequired =
      this.clientAddressFieldConfig?.find((field: any) => field.field === 'longitude')?.isMandatory === true;

    for (let index = 0; index < (addressTemplate.addressTypeIdOptions?.length ?? 0); index++) {
      addressTemplate.addressTypeIdOptions[index].name = this.translateService.instant(
        `labels.catalogs.${addressTemplate.addressTypeIdOptions[index].name}`
      );
    }

    formfields.push(
      this.isFieldEnabled('addressType')
        ? new SelectBase({
            controlName: 'addressTypeId',
            label: this.translateService.instant('labels.inputs.Address Type'),
            value: address ? address.addressTypeId : '',
            options: { label: 'name', value: 'id', data: addressTemplate.addressTypeIdOptions ?? [] },
            order: 1,
            required: true
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('postalCode')
        ? new InputBase({
            controlName: 'postalCode',
            label: this.translateService.instant('labels.inputs.Postal Code'),
            value: address ? address.postalCode : '',
            type: 'text',
            order: 2
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('street')
        ? new InputBase({
            controlName: 'street',
            label: this.translateService.instant('labels.inputs.Street'),
            value: address ? address.street : '',
            type: 'text',
            required: true,
            order: 3
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('addressLine1')
        ? new InputBase({
            controlName: 'addressLine1',
            label: this.translateService.instant('labels.inputs.Address Line 1'),
            value: address ? address.addressLine1 : '',
            type: 'text',
            order: 3
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('addressLine2')
        ? new InputBase({
            controlName: 'addressLine2',
            label: this.translateService.instant('labels.inputs.Address Line 2'),
            value: address ? address.addressLine2 : '',
            type: 'text',
            order: 4
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('addressLine3')
        ? new InputBase({
            controlName: 'addressLine3',
            label: this.translateService.instant('labels.inputs.Address Line 3'),
            value: address ? address.addressLine3 : '',
            type: 'text',
            order: 5
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('townVillage')
        ? new InputBase({
            controlName: 'townVillage',
            label: this.translateService.instant('labels.inputs.Town / Village'),
            value: address ? address.townVillage : '',
            type: 'text',
            order: 6
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('city')
        ? new InputBase({
            controlName: 'city',
            label: this.translateService.instant('labels.inputs.City'),
            value: address ? address.city : '',
            type: 'text',
            order: 7
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('stateProvinceId')
        ? new SelectBase({
            controlName: 'stateProvinceId',
            label: this.translateService.instant('labels.inputs.State / Province'),
            value: address ? address.stateProvinceId : '',
            options: { label: 'name', value: 'id', data: addressTemplate.stateProvinceIdOptions ?? [] },
            order: 8
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('countyDistrict')
        ? new InputBase({
            controlName: 'countyDistrict',
            label: this.translateService.instant('labels.inputs.County / District'),
            value: address ? address.countyDistrict : '',
            type: 'text',
            order: 9
          })
        : null
    );
    formfields.push(
      this.isFieldEnabled('countryId')
        ? new SelectBase({
            controlName: 'countryId',
            label: this.translateService.instant('labels.inputs.Country'),
            value: address ? address.countryId : '',
            options: { label: 'name', value: 'id', data: addressTemplate.countryIdOptions ?? [] },
            order: 10
          })
        : null
    );
    formfields.push(
      this.clientAddressLocationEnabled && this.isFieldEnabled('latitude')
        ? new InputBase({
            controlName: 'latitude',
            label: this.translateService.instant('labels.inputs.Latitude'),
            value: address && this.hasCoordinateValue(address.latitude, 'latitude') ? address.latitude : '',
            type: 'text',
            inputmode: 'decimal',
            min: -90,
            max: 90,
            required: latitudeRequired,
            validators: [coordinateValidator('latitude', latitudeRequired)],
            order: 12
          })
        : null
    );
    formfields.push(
      this.clientAddressLocationEnabled && this.isFieldEnabled('longitude')
        ? new InputBase({
            controlName: 'longitude',
            label: this.translateService.instant('labels.inputs.Longitude'),
            value: address && this.hasCoordinateValue(address.longitude, 'longitude') ? address.longitude : '',
            type: 'text',
            inputmode: 'decimal',
            min: -180,
            max: 180,
            required: longitudeRequired,
            validators: [coordinateValidator('longitude', longitudeRequired)],
            order: 13
          })
        : null
    );
    formfields = formfields.filter((field) => field !== null);
    return formfields;
  }

  /**
   * True while the add or edit address dialog is open with entered details.
   */
  hasAddressDraft(): boolean {
    return !!this.addressDialogRef?.componentInstance?.form?.dirty;
  }

  /**
   * Returns the array of client addresses
   */
  get address() {
    return { address: this.clientAddressData ? this.clientAddressData : [] };
  }
}
