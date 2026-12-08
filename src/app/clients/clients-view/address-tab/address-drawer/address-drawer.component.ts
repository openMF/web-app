/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ValidatorFn, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatAutocomplete, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatSelectTrigger } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { TranslateService } from '@ngx-translate/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  EMPTY,
  Observable,
  Subject,
  catchError,
  distinctUntilChanged,
  filter,
  switchMap,
  take,
  takeUntil,
  timer
} from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import {
  coordinateValidator,
  hasValidCoordinatePair,
  parseCoordinate
} from 'app/clients/utils/address-coordinate.util';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import {
  GeoCity,
  GeoCountry,
  GeoMunicipality,
  GeoPage,
  GeoPlace,
  GeoPostalCode,
  GeoService,
  GeoSettlement
} from 'app/shared/geo/geo.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AddressLocationMapComponent } from '../address-location-map/address-location-map.component';
import {
  AddressField,
  AddressTemplate,
  CustomerAddress,
  addressLocation,
  addressStreet,
  addressTypeKey,
  municipalityHighlight,
  normalizeGeoSearch
} from '../customer-address';

export interface AddressDrawerData {
  clientId: string;
  clientName: string;
  address?: CustomerAddress;
  addresses: CustomerAddress[];
  template: AddressTemplate;
  fields: AddressField[];
  countries: GeoCountry[];
  coordinatesEnabled: boolean;
}

type Mode = 'postal' | 'cascade';
type Lookup = 'empty' | 'loading' | 'found' | 'notFound' | 'failed';
type TextField =
  | 'street'
  | 'addressLine1'
  | 'addressLine2'
  | 'addressLine3'
  | 'townVillage'
  | 'city'
  | 'countyDistrict'
  | 'postalCode'
  | 'latitude'
  | 'longitude';
const requiredText: ValidatorFn = (control) => (control.value?.trim() ? null : { required: true });
const postalPattern = /^[0-9]{5}$/;

@Component({
  selector: 'mifosx-address-drawer',
  templateUrl: './address-drawer.component.html',
  styleUrl: './address-drawer.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatChipListbox,
    MatChipOption,
    MatIcon,
    MatIconButton,
    FaIconComponent,
    MatSelectTrigger,
    MatSlideToggle,
    AddressLocationMapComponent
  ]
})
export class AddressDrawerComponent {
  readonly data = inject<AddressDrawerData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AddressDrawerComponent, CustomerAddress[]>>(MatDialogRef);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  private readonly clients = inject(ClientsService);
  private readonly geoService = inject(GeoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly types = this.data.template.addressTypeIdOptions;
  readonly countries = this.data.template.countryIdOptions;
  readonly legacyStates = this.data.template.stateProvinceIdOptions;
  readonly registered = new Set(this.data.addresses.map((address) => address.addressTypeId));
  readonly currentCorrespondence = this.data.addresses.find((address) => address.isCorrespondence);
  readonly edited = this.data.address;
  readonly highlight = municipalityHighlight;
  readonly hasValidCoordinatePair = hasValidCoordinatePair;
  readonly addressTypeKey = addressTypeKey;
  readonly freeSettlement = 'free';
  private readonly postalRequests = new Subject<string>();
  private readonly municipalityRequests = new Subject<{ state: string; query: string } | null>();
  private readonly cancelCascade = new Subject<void>();
  private readonly cancelStates = new Subject<void>();

  readonly form = this.fb.group({
    type: new FormControl<number | null>(this.edited?.addressTypeId ?? null, Validators.required),
    location: this.fb.group({
      countryId: new FormControl<number | null>(this.edited?.countryId ?? this.defaultCountry(), Validators.required),
      postalCode: this.fb.nonNullable.control(this.edited?.postalCode ?? '', Validators.maxLength(10)),
      municipality: new FormControl<GeoMunicipality | string>(''),
      settlementName: this.fb.nonNullable.control(
        this.edited?.settlementName ?? this.edited?.townVillage ?? '',
        Validators.maxLength(80)
      ),
      stateProvinceId: new FormControl<number | null>(this.edited?.stateProvinceId ?? null),
      townVillage: this.fb.nonNullable.control(this.edited?.townVillage ?? '', Validators.maxLength(100)),
      city: this.fb.nonNullable.control(this.edited?.city ?? '', Validators.maxLength(100)),
      countyDistrict: this.fb.nonNullable.control(this.edited?.countyDistrict ?? '', Validators.maxLength(100))
    }),
    street: this.fb.nonNullable.group({
      street: [
        this.edited?.street ?? '',
        [
          requiredText,
          Validators.maxLength(100)
        ]
      ],
      exteriorNumber: [
        this.edited?.exteriorNumber ?? '',
        [
          requiredText,
          Validators.maxLength(20)
        ]
      ],
      interiorNumber: [
        this.edited?.interiorNumber ?? '',
        Validators.maxLength(20)
      ],
      references: [
        this.edited?.references ?? '',
        Validators.maxLength(250)
      ],
      addressLine1: [
        this.edited?.addressLine1 ?? '',
        Validators.maxLength(100)
      ],
      addressLine2: [
        this.edited?.addressLine2 ?? '',
        Validators.maxLength(100)
      ],
      addressLine3: [
        this.edited?.addressLine3 ?? '',
        Validators.maxLength(100)
      ],
      latitude: [
        String(this.edited?.latitude ?? ''),
        coordinateValidator('latitude')
      ],
      longitude: [
        String(this.edited?.longitude ?? ''),
        coordinateValidator('longitude')
      ]
    }),
    correspondence: this.fb.nonNullable.control(this.edited?.isCorrespondence ?? !this.currentCorrespondence)
  });

  mode: Mode = 'postal';
  states: GeoPlace[] = [];
  state?: GeoPlace;
  municipality?: GeoMunicipality;
  municipalities?: GeoPage<GeoMunicipality>;
  cities: GeoCity[] = [];
  city?: GeoCity;
  settlements: GeoSettlement[] = [];
  settlementId = '';
  settlementSearch = new FormControl('', { nonNullable: true });
  private postalResult?: GeoPostalCode;
  private initialSettlement =
    this.edited?.geo?.settlement?.id ?? (this.edited?.geo && this.edited.settlementName ? this.freeSettlement : '');
  private initialCity = this.edited?.geo?.city.id;
  lookup: Lookup = 'empty';
  searching = false;
  loadingStates = false;
  pending = false;
  locationFailed = false;
  stateFailed = false;
  searchFailed = false;
  saving = false;
  submitted = false;
  uncertain = false;
  confirming = false;
  error?: 'duplicate' | 'invalidChain' | 'numberRequired' | 'saveFailed' | 'refreshFailed' | 'uncertain';

  // eslint-disable-next-line @angular-eslint/prefer-inject
  constructor(private readonly fb: FormBuilder) {
    this.postalRequests
      .pipe(
        distinctUntilChanged(),
        switchMap((code) => {
          if (!postalPattern.test(code) || !this.catalogCountry || this.mode !== 'postal') {
            return EMPTY;
          }
          return timer(250).pipe(
            switchMap(() => this.geoService.lookupPostalCode(this.catalogCountry.id, code)),
            catchError((error: HttpErrorResponse) => {
              this.lookup = error.status === 404 ? 'notFound' : 'failed';
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => this.applyPostalResult(result));

    this.municipalityRequests
      .pipe(
        switchMap((request) => {
          if (!request) return EMPTY;
          return timer(200).pipe(
            switchMap(() => this.geoService.searchMunicipalities(request.state, request.query)),
            catchError(() => {
              this.searching = false;
              this.searchFailed = true;
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        this.municipalities = result;
        this.searching = false;
      });

    this.location.controls.postalCode.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((code) => {
      if (this.mode === 'postal' && this.catalogCountry) {
        this.initialCity = undefined;
        this.initialSettlement = '';
        this.startPostal(code);
      }
    });
    this.location.controls.municipality.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (typeof value !== 'string' || !this.state || this.mode !== 'cascade') return;
      this.clearMunicipality();
      this.searchMunicipalities(value);
    });
    this.ref
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.requestClose());
    this.ref
      .keydownEvents()
      .pipe(
        filter((event) => event.key === 'Escape' && !event.defaultPrevented),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event) => {
        event.preventDefault();
        this.requestClose();
      });
    this.configureNativeFields();
    if (this.edited?.geo && this.catalogCountry) {
      this.startPostal(this.location.controls.postalCode.value, true);
    }
  }

  get location() {
    return this.form.controls.location;
  }

  get street() {
    return this.form.controls.street;
  }

  get country() {
    return this.countries.find((country) => country.id === this.location.controls.countryId.value);
  }

  get catalogCountry(): GeoCountry | undefined {
    const mapping = this.data.template.countriesWithCatalog?.find((item) => item.countryId === this.country?.id);
    return this.data.countries.find((country) => country.id === mapping?.id && country.hasCatalog);
  }

  get municipalityQuery() {
    const value = this.location.controls.municipality.value;
    return typeof value === 'string' ? value : '';
  }

  get filteredSettlements() {
    const query = normalizeGeoSearch(this.settlementSearch.value);
    return this.settlements
      .filter((settlement) => normalizeGeoSearch(`${settlement.name} ${settlement.type}`).includes(query))
      .slice(0, 24);
  }

  readonly displayMunicipality = (item: GeoMunicipality | string) =>
    typeof item === 'string' ? item : (item?.name ?? '');
  readonly displaySettlement = (id: string) =>
    id === this.freeSettlement
      ? this.translate.instant('labels.geo.other')
      : (this.settlements.find((settlement) => settlement.id === id)?.name ?? id);

  get settlementLabel() {
    return this.settlementId === this.freeSettlement
      ? this.location.controls.settlementName.value.trim()
      : this.settlements.find((settlement) => settlement.id === this.settlementId)?.name;
  }

  get completeLocation() {
    return !!(
      this.state &&
      this.municipality &&
      this.city &&
      this.settlementLabel &&
      postalPattern.test(this.location.controls.postalCode.value)
    );
  }

  get previewStreet() {
    const street = this.street.getRawValue();
    const firstLine = addressStreet(street.street.trim(), street.exteriorNumber.trim());
    const interior = street.interiorNumber.trim();
    return interior && firstLine
      ? `${firstLine}, ${this.translate.instant('labels.addresses.interiorShort')} ${interior}`
      : firstLine;
  }

  get previewPlace() {
    return addressLocation(this.city?.name, this.municipality?.name, this.state?.name, this.country?.name);
  }

  get replacingCorrespondence() {
    return (
      this.form.controls.correspondence.value &&
      this.currentCorrespondence &&
      this.edited?.addressId !== this.currentCorrespondence.addressId
    );
  }

  get canSave() {
    const type = this.form.controls.type.value;
    return (
      this.form.valid &&
      !!type &&
      (!!this.edited || !this.isRegistered(type)) &&
      !this.saving &&
      !this.submitted &&
      !this.uncertain &&
      !this.confirming &&
      (!this.catalogCountry ||
        (this.completeLocation && !this.pending && !this.locationFailed && this.lookup !== 'loading'))
    );
  }

  isRegistered(id: number): boolean {
    return this.registered.has(id) || !!this.types.find((type) => type.id === id)?.alreadyRegistered;
  }

  enabled(field: string): boolean {
    if ([
        'latitude',
        'longitude'
      ].includes(field) && !this.data.coordinatesEnabled) return false;
    return this.data.fields.some((item) => item.field === field && item.isEnabled);
  }

  mandatory(field: string): boolean {
    return this.enabled(field) && this.data.fields.some((item) => item.field === field && item.isMandatory);
  }

  longerSettlementList() {
    return this.settlements.length > 8;
  }

  changeCountry() {
    this.cancelStates.next();
    this.states = [];
    this.municipalityRequests.next(null);
    this.municipalities = undefined;
    this.searching = false;
    this.loadingStates = false;
    this.stateFailed = false;
    this.mode = 'postal';
    this.initialCity = undefined;
    this.initialSettlement = '';
    this.location.controls.postalCode.setValue('', { emitEvent: false });
    this.location.controls.stateProvinceId.reset();
    this.location.controls.city.reset();
    this.location.controls.countyDistrict.reset();
    this.location.controls.townVillage.reset();
    this.startPostal('');
    this.configureNativeFields();
  }

  changeMode(mode: Mode) {
    if (!mode || this.mode === mode) return;
    this.mode = mode;
    this.postalRequests.next('');
    this.cancelCascade.next();
    this.pending = false;
    this.municipalityRequests.next(null);
    this.searching = false;
    this.locationFailed = false;
    this.lookup = 'empty';
    this.form.markAsDirty();
    if (mode === 'cascade') {
      this.loadStates();
      if (this.state) this.searchMunicipalities('');
      if (this.municipality) {
        this.requestCascade(this.geoService.getCities(this.municipality.id), (cities) => {
          this.cities = cities;
          this.city = cities.find((city) => city.id === this.city?.id);
        });
      }
      return;
    }
    const postalCode = this.location.controls.postalCode.value;
    this.initialCity = this.city?.id;
    this.initialSettlement = this.settlementId;
    if (this.postalResult?.postalCode === postalCode && this.completeLocation) {
      if (!this.postalResult.cities.some((city) => city.id === this.initialCity)) {
        this.initialSettlement = '';
      }
      this.applyPostalResult(this.postalResult);
      return;
    }
    this.startPostal(postalCode, true);
  }

  loadStates() {
    if (!this.catalogCountry || this.states.length || this.loadingStates) return;
    this.stateFailed = false;
    this.loadingStates = true;
    this.geoService
      .getStates(this.catalogCountry.id)
      .pipe(takeUntil(this.cancelStates), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.states = result.items;
          this.loadingStates = false;
        },
        error: () => {
          this.stateFailed = true;
          this.loadingStates = false;
        }
      });
  }

  selectState(id: string) {
    this.municipalities = undefined;
    this.state = this.states.find((state) => state.id === id);
    this.postalResult = undefined;
    this.location.controls.municipality.setValue('', { emitEvent: false });
    this.clearMunicipality();
    this.searchMunicipalities('');
    this.form.markAsDirty();
  }

  selectMunicipality(municipality: GeoMunicipality) {
    this.municipalityRequests.next(null);
    this.searching = false;
    this.clearMunicipality();
    this.municipality = municipality;
    this.form.markAsDirty();
    this.requestCascade(this.geoService.getCities(municipality.id), (cities) => {
      this.cities = cities;
      if (cities.length === 1) this.selectCity(cities[0].id);
    });
  }

  selectCity(id: string) {
    this.cancelCascade.next();
    this.pending = false;
    this.city = this.cities.find((item) => item.id === id);
    this.form.markAsDirty();
    if (this.mode === 'postal') {
      this.applySettlements(this.postalResult?.settlements.filter((item) => item.cityId === id) ?? []);
      return;
    }
    this.clearPostalAndSettlement();
    if (this.city?.postalCodes.length === 1) this.selectPostalCode(this.city.postalCodes[0]);
  }

  selectPostalCode(code: string) {
    if (!this.city?.postalCodes.includes(code)) return;
    this.location.controls.postalCode.setValue(code, { emitEvent: false });
    this.form.markAsDirty();
    this.applySettlements([]);
    this.requestCascade(this.geoService.getSettlements(this.city.id, code), (items) => this.applySettlements(items));
  }

  selectSettlement(id: string | undefined) {
    const selection = id ?? '';
    if (selection && selection !== this.freeSettlement && !this.settlements.some((item) => item.id === selection)) {
      return;
    }
    if (selection !== this.settlementId) this.location.controls.settlementName.reset('');
    this.settlementId = selection;
    this.settlementSearch.setValue('');
    this.form.markAsDirty();
  }

  retryLocation() {
    const code = this.location.controls.postalCode.value;
    if (this.city && code) {
      this.selectPostalCode(code);
    } else if (this.municipality) {
      this.selectMunicipality(this.municipality);
    }
  }

  retryPostal() {
    const code = this.location.controls.postalCode.value;
    this.postalRequests.next('');
    this.startPostal(code, true);
  }

  requestClose() {
    if (this.saving || this.confirming) return;
    if (this.form.pristine || this.submitted) {
      this.ref.close();
      return;
    }
    this.confirm('labels.addresses.discard', 'labels.addresses.discardDetail', () => this.ref.close());
  }

  save() {
    if (!this.canSave) return;
    if (this.replacingCorrespondence) {
      this.confirm('labels.addresses.correspondence', 'labels.addresses.replaceCorrespondence', () => this.submit(), {
        type: this.translate.instant(
          addressTypeKey(this.currentCorrespondence.addressTypeName ?? this.currentCorrespondence.addressType)
        )
      });
    } else {
      this.submit();
    }
  }

  refresh() {
    if (this.saving) return;
    this.saving = true;
    this.clients
      .getClientAddressData(this.data.clientId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (addresses) => this.ref.close(addresses as CustomerAddress[]),
        error: () => {
          this.saving = false;
          this.error = 'refreshFailed';
        }
      });
  }

  private confirm(heading: string, description: string, action: () => void, params?: Record<string, string>) {
    this.confirming = true;
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          type: 'confirm',
          heading: this.translate.instant(heading),
          dialogContext: this.translate.instant(description, params)
        }
      })
      .afterClosed()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.confirming = false;
        if (result?.confirm) action();
      });
  }

  private submit() {
    if (!this.canSave) return;
    const address = this.payload();
    const type = String(this.form.controls.type.value);
    this.saving = true;
    this.error = undefined;
    const save = this.edited
      ? this.clients.editClientAddress(this.data.clientId, type, address, true)
      : this.clients.createClientAddress(this.data.clientId, type, address, true);
    save.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.submitted = true;
        this.saving = false;
        this.refresh();
      },
      error: (error: HttpErrorResponse) => {
        this.saving = false;
        const code = error.error?.globalisationMessageCode ?? error.error?.errors?.[0]?.userMessageGlobalisationCode;
        this.uncertain = error.status === 0 || error.status >= 500;
        this.error =
          code === 'error.msg.address.type.already.exists'
            ? 'duplicate'
            : code === 'error.msg.address.geo.chain.invalid'
              ? 'invalidChain'
              : code === 'error.msg.address.exterior.number.required'
                ? 'numberRequired'
                : this.uncertain
                  ? 'uncertain'
                  : 'saveFailed';
      }
    });
  }

  private payload(): Record<string, unknown> {
    const street = this.street.getRawValue();
    const location = this.location.getRawValue();
    const correspondence = this.form.controls.correspondence.value;
    const payload: Record<string, unknown> = {
      countryId: location.countryId,
      street: street.street.trim(),
      exteriorNumber: street.exteriorNumber.trim(),
      interiorNumber: street.interiorNumber.trim(),
      references: street.references.trim(),
      isCorrespondence: correspondence,
      expectedCorrespondenceAddressId: this.currentCorrespondence?.addressId ?? null,
      ...(this.edited ? { addressId: this.edited.addressId } : { isActive: true })
    };
    if (this.catalogCountry) {
      Object.assign(payload, {
        geoCityId: this.city.id,
        geoMunicipalityId: this.municipality.id,
        postalCode: location.postalCode,
        ...(this.settlementId === this.freeSettlement
          ? { settlementName: location.settlementName.trim() }
          : { geoSettlementId: this.settlementId })
      });
    } else {
      for (const key of [
        'city',
        'countyDistrict',
        'townVillage',
        'stateProvinceId',
        'postalCode'
      ] as const) {
        if (this.enabled(key)) payload[key] = location[key];
      }
      if (this.enabled('addressLine1')) payload.addressLine1 = street.addressLine1.trim();
    }
    for (const key of [
      'addressLine2',
      'addressLine3'
    ] as const) {
      if (this.enabled(key)) payload[key] = street[key].trim();
    }
    for (const key of [
      'latitude',
      'longitude'
    ] as const) {
      const value = parseCoordinate(street[key], key);
      if (this.enabled(key) && value !== null) payload[key] = value;
    }
    return payload;
  }

  private defaultCountry(): number | null {
    return this.data.countries.some((country) => country.id === 'MX' && country.hasCatalog)
      ? (this.data.template.countriesWithCatalog?.find((country) => country.id === 'MX')?.countryId ?? null)
      : null;
  }

  private configureNativeFields() {
    const catalog = !!this.catalogCountry;
    const settlementName = this.location.controls.settlementName;
    if (catalog) {
      settlementName.enable({ emitEvent: false });
    } else {
      settlementName.disable({ emitEvent: false });
    }
    const textFields: TextField[] = [
      'street',
      'addressLine1',
      'addressLine2',
      'addressLine3',
      'townVillage',
      'city',
      'countyDistrict',
      'postalCode',
      'latitude',
      'longitude'
    ];
    for (const field of textFields) {
      const control = this.street.get(field) ?? this.location.get(field);
      const derived = catalog && [
          'addressLine1',
          'townVillage',
          'city',
          'countyDistrict'
        ].includes(field);
      const core = field === 'street' || (catalog && field === 'postalCode');
      if (!core && (!this.enabled(field) || derived)) {
        control.disable({ emitEvent: false });
        continue;
      }
      const rules: ValidatorFn[] = [Validators.maxLength(field === 'postalCode' ? 10 : 100)];
      if (this.mandatory(field) || core) rules.push(requiredText);
      const regex = this.data.fields.find((item) => item.field === field)?.validationRegex;
      if (regex && this.enabled(field)) rules.push(Validators.pattern(regex));
      if (field === 'latitude' || field === 'longitude') rules.push(coordinateValidator(field));
      if (catalog && field === 'postalCode') rules.push(Validators.pattern(postalPattern));
      control.setValidators(rules);
      control.enable({ emitEvent: false });
    }
    const state = this.location.controls.stateProvinceId;
    state.setValidators(!catalog && this.mandatory('stateProvinceId') ? Validators.required : null);
    state.updateValueAndValidity({ emitEvent: false });
  }

  private startPostal(code: string, keepFreeText = false) {
    this.postalResult = undefined;
    this.state = undefined;
    this.location.controls.municipality.setValue('', { emitEvent: false });
    const freeText = this.location.controls.settlementName.value;
    this.clearMunicipality(false);
    if (keepFreeText) this.location.controls.settlementName.setValue(freeText);
    this.lookup = postalPattern.test(code) ? 'loading' : 'empty';
    this.postalRequests.next(code);
  }

  private applyPostalResult(result: GeoPostalCode) {
    this.postalResult = result;
    this.lookup = 'found';
    this.state = result.state;
    this.municipality = result.municipality;
    this.location.controls.municipality.setValue(result.municipality, { emitEvent: false });
    this.cities = result.cities;
    this.city =
      result.cities.find((city) => city.id === this.initialCity) ??
      (result.cities.length === 1 ? result.cities[0] : undefined);
    this.applySettlements(
      result.settlements.filter((item) => item.cityId === this.city?.id),
      this.initialSettlement
    );
    this.initialCity = undefined;
    this.initialSettlement = '';
  }

  private applySettlements(items: GeoSettlement[], retain = '') {
    this.settlements = items;
    this.settlementSearch.setValue('');
    this.settlementId =
      retain === this.freeSettlement || items.some((item) => item.id === retain)
        ? retain
        : items.length === 1
          ? items[0].id
          : '';
    if (this.settlementId !== this.freeSettlement) this.location.controls.settlementName.reset('');
  }

  private clearMunicipality(clearPostal = true) {
    this.cancelCascade.next();
    this.pending = false;
    this.locationFailed = false;
    this.municipality = undefined;
    this.cities = [];
    this.city = undefined;
    if (clearPostal) this.clearPostalAndSettlement();
    else this.applySettlements([]);
  }

  private clearPostalAndSettlement() {
    this.location.controls.postalCode.setValue('', { emitEvent: false });
    this.applySettlements([]);
  }

  private searchMunicipalities(query: string) {
    this.searchFailed = false;
    this.searching = !!this.state;
    this.municipalityRequests.next(this.state ? { state: this.state.id, query: query.trim() } : null);
  }

  private requestCascade<T>(request: Observable<T>, apply: (value: T) => void) {
    this.cancelCascade.next();
    this.pending = true;
    this.locationFailed = false;
    request.pipe(takeUntil(this.cancelCascade), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.pending = false;
        apply(result);
      },
      error: () => {
        this.pending = false;
        this.locationFailed = true;
      }
    });
  }
}
