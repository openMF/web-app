/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { GeoPlace } from 'app/shared/geo/geo.service';

export interface AddressOption {
  id: number;
  name: string;
  alreadyRegistered?: boolean;
}

export interface AddressTemplate {
  geographicAddressVersion?: number;
  countriesWithCatalog?: { id: string; countryId: number }[];
  addressTypeIdOptions: AddressOption[];
  countryIdOptions: AddressOption[];
  stateProvinceIdOptions: AddressOption[];
}

export interface AddressField {
  field: string;
  isEnabled: boolean;
  isMandatory: boolean;
  validationRegex?: string;
}

export interface CustomerAddress {
  addressId: number;
  addressTypeId: number;
  addressType: string;
  addressTypeName?: string;
  street?: string;
  addressLine1?: string;
  addressLine2?: string;
  addressLine3?: string;
  townVillage?: string;
  city?: string;
  countyDistrict?: string;
  countryId?: number;
  stateProvinceId?: number;
  postalCode?: string;
  exteriorNumber?: string;
  interiorNumber?: string;
  references?: string;
  settlementName?: string;
  latitude?: number | string;
  longitude?: number | string;
  isActive?: boolean;
  isPrimary?: boolean;
  isCorrespondence?: boolean;
  isVerified?: boolean;
  verificationSource?: string;
  createdOn?: string | number[];
  geo?: {
    country: GeoPlace;
    state: GeoPlace;
    municipality: GeoPlace;
    city: GeoPlace;
    settlement?: GeoPlace;
  };
}

export function addressLocation(city?: string, municipality?: string, state?: string, country?: string) {
  return [
    city,
    municipality,
    state,
    country
  ]
    .filter(Boolean)
    .join(', ');
}

export function addressStreet(street?: string, exterior?: string) {
  return [
    street,
    exterior
  ]
    .filter(Boolean)
    .join(' ');
}

export function addressHasData(address: CustomerAddress): boolean {
  return [
    address.countryId,
    address.stateProvinceId,
    address.street,
    address.addressLine1,
    address.addressLine2,
    address.addressLine3,
    address.settlementName,
    address.townVillage,
    address.city,
    address.countyDistrict,
    address.postalCode
  ].some((value) => (typeof value === 'number' ? value > 0 : !!value?.trim()));
}

export function normalizeGeoSearch(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function municipalityHighlight(name: string, query: string) {
  const prefix = normalizeGeoSearch(query);
  const normalized = normalizeGeoSearch(name);
  const index = normalized.startsWith(prefix) ? 0 : normalized.indexOf(' ' + prefix) + 1;
  if (!prefix || (index === 0 && !normalized.startsWith(prefix))) {
    return { before: name, match: '', after: '' };
  }
  // Slice the original by Unicode characters so combining marks stay associated with their base.
  const characters = Array.from(name.normalize('NFC'));
  return {
    before: characters.slice(0, index).join(''),
    match: characters.slice(index, index + prefix.length).join(''),
    after: characters.slice(index + prefix.length).join('')
  };
}

const addressTypes: Record<string, string> = {
  residential: 'residential',
  residencial: 'residential',
  work: 'work',
  trabajo: 'work',
  fiscal: 'fiscal',
  other: 'other',
  otro: 'other',
  correspondence: 'correspondenceType',
  correspondencia: 'correspondenceType'
};

export function addressTypeKey(name: string): string {
  const key = addressTypes[normalizeGeoSearch(name ?? '')];
  return key ? `labels.addresses.${key}` : `labels.catalogs.${name ?? ''}`;
}
