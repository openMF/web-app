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
  inject,
  Injector,
  TemplateRef,
  ViewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatIcon } from '@angular/material/icon';
import { FormGroup } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';

/** Custom Components */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

/** Custom Services */
import { TranslateService } from '@ngx-translate/core';
import { PostalCodeLookupService } from 'app/shared/services/postal-code-lookup.service';
import { ResolvedAddress } from 'app/shared/models/postal-code-lookup.model';

/** rxjs Imports */
import { catchError, debounceTime, distinctUntilChanged, switchMap, takeUntil } from 'rxjs/operators';
import { EMPTY, Observable, of, Subscription } from 'rxjs';
import { ClientsService } from '../../clients.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle,
  MatExpansionPanelDescription
} from '@angular/material/expansion';
import { MatDivider } from '@angular/material/divider';
import { MatSlideToggle, MatSlideToggleChange } from '@angular/material/slide-toggle';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AddressLocationMapComponent } from './address-location-map/address-location-map.component';
import {
  coordinateValidator,
  hasCoordinateValue,
  hasValidCoordinatePair,
  normalizeAddressCoordinates
} from 'app/clients/utils/address-coordinate.util';
import { environment } from 'environments/environment';
import { YesnoPipe } from 'app/pipes/yesno.pipe';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { GeoCountry, GeoService } from 'app/shared/geo/geo.service';
import { AddressDrawerComponent } from './address-drawer/address-drawer.component';
import {
  AddressOption,
  CustomerAddress,
  addressHasData,
  addressLocation,
  addressStreet,
  addressTypeKey
} from './customer-address';

/**
 * Clients Address Tab Component
 */
@Component({
  selector: 'mifosx-address-tab',
  templateUrl: './address-tab.component.html',
  styleUrls: ['./address-tab.component.scss'],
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
    MatIcon,
    AddressLocationMapComponent,
    YesnoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AddressTabComponent {
  readonly addressHasData = addressHasData;
  readonly addressStreet = addressStreet;
  readonly addressTypeKey = addressTypeKey;
  readonly hasCoordinateValue = hasCoordinateValue;
  readonly hasValidCoordinatePair = hasValidCoordinatePair;

  @ViewChild('addressLocationMapDialogTemplate')
  addressLocationMapDialogTemplate?: TemplateRef<{ form: FormGroup }>;

  get clientAddressLocationEnabled(): boolean {
    return environment.enableClientAddressLocation;
  }

  private route = inject(ActivatedRoute);
  private clientService = inject(ClientsService);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private postalCodeLookup = inject(PostalCodeLookupService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private authenticationService = inject(AuthenticationService);

  private readonly injector = inject(Injector);
  private readonly breakpoints = inject(BreakpointObserver);
  catalogCountries: GeoCountry[] = [];
  catalogStatus: 'loading' | 'ready' | 'failed' = 'loading';
  private catalogRequest?: Subscription;

  get geographicAddressEnabled(): boolean {
    return (
      this.route.parent.snapshot.data?.['clientTemplateData']?.isAddressEnabled === true &&
      this.clientAddressTemplate?.geographicAddressVersion === 1
    );
  }

  get addressCount(): number {
    return new Set(this.clientAddressData?.map((address: CustomerAddress) => address.addressTypeId)).size;
  }

  get completeCount(): number {
    return (this.clientAddressData ?? []).filter(
      (address: CustomerAddress) =>
        !!(addressHasData(address) && (address.street || address.addressLine1) && address.city && address.postalCode)
    ).length;
  }

  get availableTypes(): AddressOption[] {
    return (this.clientAddressTemplate?.addressTypeIdOptions ?? []).filter(
      (type: AddressOption) =>
        !type.alreadyRegistered &&
        !this.clientAddressData?.some((address: CustomerAddress) => address.addressTypeId === type.id)
    );
  }

  /** Client Address Data */
  clientAddressData: any;
  /** Client Address Field Config */
  clientAddressFieldConfig: any;
  /** Client Address Template */
  clientAddressTemplate: any;
  /** Client Id */
  clientId: string;
  expandedAddressMapIds = new Set<number>();

  /**
   * @param {ActivatedRoute} route Activated Route
   * @param {ClientsService} clientService Clients Service
   * @param {MatDialog} dialog Mat Dialog
   * @param {TranslateService} translateService Translate Service.
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { clientAddressData: any; clientAddressFieldConfig: any; clientAddressTemplateData: any }) => {
        this.clientAddressData = data.clientAddressData;
        this.clientAddressFieldConfig = data.clientAddressFieldConfig;
        this.clientAddressTemplate = data.clientAddressTemplateData;
        this.clientId = this.route.parent.snapshot.paramMap.get('clientId');
        if (this.geographicAddressEnabled) this.loadCatalog();
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Adds a client address.
   */
  addAddress() {
    if (!this.canManageAddress('CREATE_ADDRESS') || !this.clientAddressTemplate?.addressTypeIdOptions?.length) return;
    if (this.geographicAddressEnabled) {
      if (this.catalogStatus === 'ready' && this.availableTypes.length) this.openDrawer();
      return;
    }
    const data = {
      title:
        this.translateService.instant('labels.buttons.Add') +
        ' ' +
        this.translateService.instant('labels.catalogs.Client') +
        ' ' +
        this.translateService.instant('labels.heading.Address'),
      formfields: this.getAddressFormFields('add'),
      contentTemplate: this.addressLocationMapDialogTemplate
    };
    const addAddressDialogRef = this.dialog.open(FormDialogComponent, { data });
    this.setupLocationMapPreview(addAddressDialogRef);
    this.setupPostalCodeLookup(addAddressDialogRef);
    addAddressDialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        if (response?.data && response.data.valid !== false) {
          const normalizedAddressData = this.normalizeAddressData(response.data.value);
          this.saveAddress(
            this.clientService.createClientAddress(
              this.clientId,
              normalizedAddressData.addressType,
              normalizedAddressData
            )
          );
        }
      });
  }

  /**
   * Edits an existing address.
   * @param {any} address Client address
   * @param {number} index address index
   */
  editAddress(address: any, index: number) {
    if (!this.canManageAddress('UPDATE_ADDRESS') || !this.clientAddressTemplate) return;
    if (this.geographicAddressEnabled && (address.geo || address.exteriorNumber)) {
      if (this.catalogStatus !== 'ready') return;
      const mapping = this.clientAddressTemplate.countriesWithCatalog?.find(
        (country: { id: string; countryId: number }) => country.countryId === address.countryId
      );
      if (address.geo || !this.catalogCountries.some((country) => country.id === mapping?.id && country.hasCatalog)) {
        this.openDrawer(address);
        return;
      }
    }
    const data = {
      title:
        this.translateService.instant('labels.buttons.Edit') +
        ' ' +
        this.translateService.instant('labels.catalogs.Client') +
        ' ' +
        this.translateService.instant('labels.heading.Address'),
      formfields: this.getAddressFormFields('edit', address),
      contentTemplate: this.addressLocationMapDialogTemplate,
      layout: { addButtonText: 'Edit' }
    };
    const editAddressDialogRef = this.dialog.open(FormDialogComponent, { data });
    this.setupLocationMapPreview(editAddressDialogRef);
    this.setupPostalCodeLookup(editAddressDialogRef);
    editAddressDialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        if (response?.data && response.data.valid !== false) {
          const normalizedAddressData = this.normalizeAddressData(response.data.value);
          normalizedAddressData.addressId = address.addressId;
          normalizedAddressData.isActive = address.isActive;
          this.saveAddress(
            this.clientService.editClientAddress(this.clientId, address.addressTypeId, normalizedAddressData)
          );
        }
      });
  }

  loadCatalog(): void {
    this.catalogRequest?.unsubscribe();
    this.catalogStatus = 'loading';
    this.catalogRequest = this.injector
      .get(GeoService)
      .getCountries()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (countries) => {
          this.catalogCountries = countries;
          this.catalogStatus = 'ready';
          this.changeDetectorRef.markForCheck();
        },
        error: () => {
          this.catalogStatus = 'failed';
          this.changeDetectorRef.markForCheck();
        }
      });
  }

  addressPlace(address: CustomerAddress): string {
    return addressLocation(
      address.geo?.city.name ?? address.city,
      address.geo?.municipality.name ?? address.countyDistrict,
      address.geo?.state.name ?? this.getSelectedValue('stateProvinceIdOptions', address.stateProvinceId)?.name,
      address.geo?.country.name ?? this.getSelectedValue('countryIdOptions', address.countryId)?.name
    );
  }

  private openDrawer(address?: CustomerAddress): void {
    const mobile = '(width < 960px)';
    const drawer = this.dialog.open(AddressDrawerComponent, {
      width: this.breakpoints.isMatched(mobile) ? '100vw' : '720px',
      height: '100dvh',
      maxWidth: '100vw',
      maxHeight: '100dvh',
      position: { top: '0', right: '0' },
      panelClass: 'customer-address-drawer',
      ariaLabelledBy: 'customer-address-drawer-title',
      disableClose: true,
      autoFocus: 'first-heading',
      data: {
        clientId: this.clientId,
        clientName: this.route.parent.snapshot.data?.['clientViewData']?.displayName,
        template: this.clientAddressTemplate,
        fields: this.clientAddressFieldConfig,
        addresses: this.clientAddressData,
        address,
        countries: this.catalogCountries,
        coordinatesEnabled: this.clientAddressLocationEnabled
      }
    });
    this.breakpoints
      .observe(mobile)
      .pipe(takeUntil(drawer.afterClosed()), takeUntilDestroyed(this.destroyRef))
      .subscribe(({ matches }) => drawer.updateSize(matches ? '100vw' : '720px', '100dvh'));
    drawer
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((addresses) => {
        if (!addresses) return;
        this.clientAddressData = addresses;
        // Registration and correspondence are derived from the refreshed authoritative addresses.
        this.changeDetectorRef.markForCheck();
      });
  }

  /** Keep the declaration view of the dialog's map template in sync with its reactive form. */
  private setupLocationMapPreview(dialogRef: MatDialogRef<FormDialogComponent>): void {
    if (!this.clientAddressLocationEnabled || !this.isFieldEnabled('latitude') || !this.isFieldEnabled('longitude'))
      return;
    dialogRef
      .afterOpened()
      .pipe(takeUntil(dialogRef.afterClosed()), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        dialogRef.componentInstance.form.valueChanges
          .pipe(takeUntil(dialogRef.afterClosed()), takeUntilDestroyed(this.destroyRef))
          .subscribe(() => this.changeDetectorRef.markForCheck());
        this.changeDetectorRef.markForCheck();
      });
  }

  /** Only the authoritative read may update the displayed address, including fields not present in the form. */
  private saveAddress(request: Observable<any>): void {
    request
      .pipe(
        switchMap(() => this.clientService.getClientAddressData(this.clientId)),
        takeUntilDestroyed(this.destroyRef),
        // The shared HTTP interceptor presents backend validation/authorization errors.
        catchError(() => EMPTY)
      )
      .subscribe((addresses: any) => {
        this.clientAddressData = addresses;
        this.changeDetectorRef.markForCheck();
      });
  }

  canManageAddress(permission: 'CREATE_ADDRESS' | 'UPDATE_ADDRESS'): boolean {
    if (!environment.productionModeEnableRBAC) return true;
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes(permission);
  }

  /** Tracks which fields were auto-filled by the postal code lookup. */
  private autoFilledFields = new Set<string>();

  /**
   * Sets up postal code auto-lookup on the dialog form.
   * Subscribes to postalCode valueChanges, queries the lookup API,
   * and auto-fills City, State/Province, and Country fields.
   */
  private setupPostalCodeLookup(dialogRef: MatDialogRef<FormDialogComponent>) {
    if (!this.postalCodeLookup.enabled) return;

    let postalSub: Subscription;

    dialogRef.afterOpened().subscribe(() => {
      const form: FormGroup = dialogRef.componentInstance.form;
      const postalCodeControl = form.get('postalCode');
      if (!postalCodeControl) return;

      // Capture the initial country value so we can distinguish
      // user-selected countries from auto-filled ones.
      const initialCountryId = form.get('countryId')?.value || null;

      postalSub = postalCodeControl.valueChanges
        .pipe(
          debounceTime(600),
          distinctUntilChanged(),
          switchMap((value: string) => {
            if (!value || value.trim().length < 3) {
              return of(null);
            }
            const postalCode = value.trim();
            // Only use the country for lookup if the user explicitly selected it
            // (i.e. it was set initially or the user changed it manually).
            const currentCountryId = form.get('countryId')?.value;
            const isUserSelectedCountry =
              currentCountryId && (currentCountryId === initialCountryId || !this.autoFilledFields.has('countryId'));

            if (isUserSelectedCountry) {
              const countryCode = this.getSelectedCountryCode(form);
              if (countryCode) {
                return this.postalCodeLookup.lookup(countryCode, postalCode);
              }
            }
            return this.postalCodeLookup.lookupWithFallback(postalCode);
          })
        )
        .subscribe((response) => {
          if (!response) {
            this.clearAutoFilledFields(form);
            return;
          }
          const resolved = this.postalCodeLookup.toResolvedAddress(response);
          if (resolved) {
            this.clearAutoFilledFields(form);
            this.applyResolvedAddress(form, resolved);
          } else {
            this.clearAutoFilledFields(form);
          }
        });
    });

    dialogRef.afterClosed().subscribe(() => {
      postalSub?.unsubscribe();
      this.autoFilledFields.clear();
    });
  }

  /**
   * Gets the ISO country code for the currently selected country in the form.
   */
  private getSelectedCountryCode(form: FormGroup): string | null {
    const countryIdValue = form.get('countryId')?.value;
    if (!countryIdValue) return null;

    const selectedCountry = this.clientAddressTemplate.countryIdOptions?.find((c: any) => c.id === countryIdValue);
    if (!selectedCountry) return null;

    return this.postalCodeLookup.resolveCountryCode(selectedCountry.name);
  }

  /**
   * Applies the resolved address to the form fields.
   * Passes both full name and abbreviation to maximize match chances
   * against Fineract's configured code values.
   */
  /**
   * Clears form fields that were previously set by auto-fill,
   * so stale data doesn't persist when a new lookup fails or returns different results.
   */
  private clearAutoFilledFields(form: FormGroup) {
    for (const fieldName of this.autoFilledFields) {
      const control = form.get(fieldName);
      if (control) {
        control.setValue(fieldName === 'city' ? '' : '');
        control.markAsDirty();
      }
    }
    this.autoFilledFields.clear();
  }

  private applyResolvedAddress(form: FormGroup, address: ResolvedAddress) {
    const cityControl = form.get('city');
    if (cityControl && address.city) {
      cityControl.setValue(address.city);
      cityControl.markAsDirty();
      this.autoFilledFields.add('city');
    }

    const stateControl = form.get('stateProvinceId');
    if (stateControl && (address.state || address.stateAbbreviation)) {
      const stateOptions = this.clientAddressTemplate.stateProvinceIdOptions ?? [];
      const matched = this.postalCodeLookup.findBestMatch(stateOptions, address.state, address.stateAbbreviation);
      if (matched) {
        stateControl.setValue(matched.id);
        stateControl.markAsDirty();
        this.autoFilledFields.add('stateProvinceId');
      }
    }

    const countryControl = form.get('countryId');
    if (countryControl && (address.country || address.countryAbbreviation)) {
      const countryOptions = this.clientAddressTemplate.countryIdOptions ?? [];
      const matched = this.postalCodeLookup.findBestMatch(countryOptions, address.country, address.countryAbbreviation);
      if (matched) {
        countryControl.setValue(matched.id);
        countryControl.markAsDirty();
        this.autoFilledFields.add('countryId');
      }
    }

    form.markAsDirty();
  }

  /**
   * Toggles address activity.
   * @param {any} address Client Address
   */
  toggleAddress(address: any, event?: MatSlideToggleChange) {
    if (event) event.source.checked = address.isActive;
    if (!this.canManageAddress('UPDATE_ADDRESS')) return;
    const addressData = {
      addressId: address.addressId,
      isActive: address.isActive ? false : true
    };
    this.saveAddress(this.clientService.editClientAddress(this.clientId, address.addressTypeId, addressData));
  }

  /**
   * Checks if field is enabled in address config.
   * @param {any} fieldName Field Name
   */
  isFieldEnabled(fieldName: any) {
    return this.clientAddressFieldConfig?.find((fieldObj: any) => fieldObj.field === fieldName)?.isEnabled === true;
  }

  showAddressMap(address: any): void {
    this.expandedAddressMapIds.add(address.addressId);
    this.changeDetectorRef.markForCheck();
  }

  hideAddressMap(address: any): void {
    this.expandedAddressMapIds.delete(address.addressId);
    this.changeDetectorRef.markForCheck();
  }

  isAddressMapVisible(address: any): boolean {
    return this.expandedAddressMapIds.has(address.addressId);
  }

  /**
   * Find Pipe doesn't work with accordian
   * @param {any} fieldName Field Name
   * @param {any} fieldId Field Id
   */
  getSelectedValue(fieldName: any, fieldId: any) {
    return this.clientAddressTemplate?.[fieldName]?.find((fieldObj: any) => fieldObj.id === fieldId);
  }

  private normalizeAddressData(addressData: any) {
    return normalizeAddressCoordinates(addressData, this.clientAddressLocationEnabled, {
      latitude: this.isFieldEnabled('latitude'),
      longitude: this.isFieldEnabled('longitude')
    });
  }

  /**
   * Returns address form fields for form dialog.
   * @param {string} formType Form Type
   * @param {any} address Address
   */
  getAddressFormFields(formType?: string, address?: any) {
    let formfields: FormfieldBase[] = [];
    if (!this.clientAddressTemplate?.addressTypeIdOptions) return formfields;

    if (formType === 'add') {
      formfields.push(
        this.isFieldEnabled('addressType')
          ? new SelectBase({
              controlName: 'addressType',
              label: this.translateService.instant('labels.inputs.Address Type'),
              value: address ? address.addressType : '',
              options: {
                label: 'name',
                value: 'id',
                data: this.clientAddressTemplate.addressTypeIdOptions.map((type: AddressOption) => ({
                  ...type,
                  name: this.translateService.instant(`labels.catalogs.${type.name}`)
                }))
              },
              order: 1
            })
          : null
      );
    }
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
            required: false,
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
            options: { label: 'name', value: 'id', data: this.clientAddressTemplate.stateProvinceIdOptions },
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
            options: { label: 'name', value: 'id', data: this.clientAddressTemplate.countryIdOptions },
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
            validators: [coordinateValidator('latitude')],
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
            validators: [coordinateValidator('longitude')],
            order: 13
          })
        : null
    );
    formfields = formfields.filter((field) => field !== null);
    return formfields;
  }
}
