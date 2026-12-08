/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  addressHasData,
  addressLocation,
  addressStreet,
  addressTypeKey,
  municipalityHighlight
} from './customer-address';

describe('customer address presentation', () => {
  it('highlights a Unicode word prefix and renders the original accented text', () => {
    expect(municipalityHighlight('Villa de Te\u0301lamos', 'te')).toEqual({
      before: 'Villa de ',
      match: 'Té',
      after: 'lamos'
    });
    expect(municipalityHighlight('Villa de Télamos', 'lamos').match).toBe('');
  });

  it('omits missing address fragments and preserves the distinction from empty registrations', () => {
    const placeholder = { addressId: 11, addressTypeId: 1, addressType: 'Residential', postalCode: ' ' };
    expect(addressHasData(placeholder)).toBe(false);
    expect(addressHasData({ ...placeholder, countryId: 0, stateProvinceId: 0 })).toBe(false);
    expect(addressHasData({ ...placeholder, countryId: 20 })).toBe(true);
    expect(addressHasData({ ...placeholder, stateProvinceId: 2 })).toBe(true);
    expect(addressHasData({ ...placeholder, city: 'Synthetic locality' })).toBe(true);
    expect(addressLocation('City', undefined, 'State', 'Country')).toBe('City, State, Country');
    expect(addressStreet('Street', undefined)).toBe('Street');
    expect(addressTypeKey('Trabajo')).toBe('labels.addresses.work');
    expect(addressTypeKey('Tenant type')).toBe('labels.catalogs.Tenant type');
  });

  it('translates every new key in all locale files and preserves interpolation variables', () => {
    const root = resolve(process.cwd(), 'src/assets/translations');
    const paths = readdirSync(root).filter((name) => name.endsWith('.json'));
    expect(paths).toHaveLength(14);
    const english = JSON.parse(readFileSync(resolve(root, 'en-US.json'), 'utf8'));
    const namespaces = [
      [
        'labels',
        'addresses'
      ],
      [
        'labels',
        'geo'
      ],
      [
        'errors',
        'address'
      ]
    ];
    for (const file of paths) {
      const locale = JSON.parse(readFileSync(resolve(root, file), 'utf8'));
      for (const [
        outer,
        inner
      ] of namespaces) {
        const base = english[outer][inner] as Record<string, string>;
        const translations = locale[outer][inner] as Record<string, string>;
        expect(Object.keys(translations)).toEqual(Object.keys(base));
        for (const [
          key,
          value
        ] of Object.entries(translations)) {
          expect(value).toBeTruthy();
          if (file !== 'en-US.json') expect(value).not.toBe(base[key]);
          expect(value.match(/{{\w+}}/g)?.sort()).toEqual(base[key].match(/{{\w+}}/g)?.sort());
        }
      }
    }
  });
});
