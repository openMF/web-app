/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import { ExternalServiceProperty, HIDDEN_VALUE, describeSetup } from './external-service-presentation';
import { EXTERNAL_SERVICE_REGISTRY, ExternalServiceConfiguration } from './external-services.config';

const serviceOf = (id: string): ExternalServiceConfiguration =>
  EXTERNAL_SERVICE_REGISTRY.find((service) => service.id === id)!;

const EMAIL: ExternalServiceProperty[] = [
  { name: 'fromName', value: 'Support' },
  { name: 'port', value: '3025' },
  { name: 'password', value: 's****rt81' },
  { name: 'host', value: 'localhost' },
  { name: 'username', value: 'support' },
  { name: 'fromEmail', value: 'support@example.com' },
  { name: 'useTLS', value: 'true' }
];

describe('describeSetup', () => {
  it('is complete when every setting has a value', () => {
    const setup = describeSetup(serviceOf('email'), EMAIL);

    expect(setup.status).toBe('COMPLETE');
    expect(setup.setCount).toBe(7);
  });

  it('matches properties by name, whatever their order', () => {
    const setup = describeSetup(serviceOf('email'), EMAIL);

    expect(setup.address).toBe('localhost:3025');
    expect(setup.rows.map((row) => row.name)).toEqual([
      'username',
      'password',
      'host',
      'port',
      'useTLS',
      'fromEmail',
      'fromName'
    ]);
    expect(setup.rows.find((row) => row.name === 'fromName')?.value).toBe('Support');
  });

  it('is incomplete when a value is missing', () => {
    const setup = describeSetup(serviceOf('sms'), [
      { name: 'host_name', value: 'localhost' },
      { name: 'port_number', value: '9191' },
      { name: 'end_point', value: '/' },
      { name: 'tenant_app_key' }
    ]);

    expect(setup.status).toBe('INCOMPLETE');
    expect(setup.setCount).toBe(3);
    expect(setup.rows[3]).toMatchObject({ isSet: false, value: 'labels.text.Not set', translate: true });
  });

  it.each([
    [
      'no values',
      [
        { name: 's3_access_key' },
        { name: 's3_bucket_name', value: null },
        { name: 's3_secret_key', value: '  ' }
      ]
    ],
    [
      'no properties',
      []
    ],
    [
      'no response',
      null
    ]
  ])('is not configured with %s', (_case, properties) => {
    const setup = describeSetup(serviceOf('amazon-s3'), properties);

    expect(setup.status).toBe('NOT_CONFIGURED');
    expect(setup.address).toBe('');
  });

  it('never gives the value of a key or password, nor its length', () => {
    const properties = [
      { name: 's3_access_key', value: 'AKIA-plain' },
      { name: 's3_bucket_name', value: 'documents' },
      { name: 's3_secret_key', value: 'plain-secret-key' }
    ];
    const setup = describeSetup(serviceOf('amazon-s3'), properties);

    expect(setup.rows.filter((row) => row.secret).map((row) => row.value)).toEqual([
      HIDDEN_VALUE,
      HIDDEN_VALUE
    ]);
    expect(JSON.stringify(setup)).not.toContain('plain');
  });

  it.each([
    [
      'true',
      'labels.buttons.Yes'
    ],
    [
      'FALSE',
      'labels.buttons.No'
    ]
  ])('shows the text %s of a yes/no setting as %s', (value, label) => {
    const setup = describeSetup(serviceOf('email'), [{ name: 'useTLS', value }]);

    expect(setup.rows.find((row) => row.name === 'useTLS')).toMatchObject({ value: label, translate: true });
  });

  it('gives the part of the address that is set', () => {
    expect(describeSetup(serviceOf('email'), [{ name: 'host', value: 'localhost' }]).address).toBe('localhost');
  });
});
