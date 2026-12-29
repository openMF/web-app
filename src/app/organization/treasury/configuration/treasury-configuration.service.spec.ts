/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { nextSessionEpoch } from 'app/core/authentication/session-epoch';
import { treasuryConfiguration } from './treasury-configuration.fixtures';
import { ConfigurationVersion } from './treasury-policy.models';
import { TreasuryService } from '../treasury.service';

describe('TreasuryService', () => {
  let api: TreasuryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    api = TestBed.inject(TreasuryService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('keeps every digit and every field of a configuration on its way there and back', () => {
    const configuration = treasuryConfiguration({ laterSection: { kept: true, number: 7 } });
    configuration.dailyLimits[0].maximumAmount = '9999999999999.000001';
    configuration.dailyLimits[0].ceilingAmount = null;
    let answer: ConfigurationVersion | undefined;
    api.proposeConfiguration(2, configuration).subscribe((version) => (answer = version));
    const test = http.expectOne('/v2/treasury/configuration/versions?baseVersion=2');
    const { request } = test;
    expect(request.headers.get('Content-Type')).toBe('application/json');
    expect(request.body).toContain('"maximumAmount":9999999999999.000001');
    expect(request.body).toContain('"ceilingAmount":null');
    expect(request.body).toContain('"laterSection":{"kept":true,"number":7}');
    expect(request.body).toContain('"transportProfileReference":"vault:treasury/test/transport"');
    test.flush(`{"version":3,"status":"PENDING_APPROVAL","configuration":${request.body}}`);
    expect(answer!.configuration).toEqual(configuration);
  });

  it('reads the versions with exact amounts and whole counts', () => {
    let versions: ConfigurationVersion[] = [];
    api.getConfigurationVersions().subscribe((value) => (versions = value));
    http
      .expectOne('/v2/treasury/configuration/versions')
      .flush(
        '[{"version":3,"status":"APPROVED","configuration":{"services":[{"limits":{"maximumBatchAmount":2000.10,' +
          '"maximumBatchItems":3}}],"dailyLimits":[{"maximumAmount":9999999999999.000001}]}}]'
      );
    const { configuration } = versions[0];
    expect(configuration.services[0].limits).toEqual({ maximumBatchAmount: '2000.10', maximumBatchItems: 3 });
    expect(configuration.dailyLimits[0].maximumAmount).toBe('9999999999999.000001');
  });

  it('sends fields it does not know back with the types they came with', () => {
    // Other treasury answers have decimals with these names, a configuration does not.
    const later = '"laterSection":{"amount":7,"totalAmount":8,"warning":9,"maximum":10,"ceiling":11,"number":12}';
    const body = `{"version":2,"status":"APPROVED","configuration":{"dailyLimits":[{"maximumAmount":10000.50}],${later}}}`;
    const versions: ConfigurationVersion[] = [];
    const keep = (version: ConfigurationVersion) => versions.push(version);
    api.getConfigurationVersions().subscribe(([version]) => keep(version));
    http.expectOne('/v2/treasury/configuration/versions').flush(`[${body}]`);
    api.decideConfiguration(2, true, null).subscribe(keep);
    http.expectOne('/v2/treasury/configuration/versions/2/approve').flush(body);
    api.proposeConfiguration(2, versions[0].configuration).subscribe(keep);
    const proposal = http.expectOne('/v2/treasury/configuration/versions?baseVersion=2');
    expect(proposal.request.body).toBe(`{"dailyLimits":[{"maximumAmount":10000.50}],${later}}`);
    proposal.flush(body);

    expect(versions).toHaveLength(3);
    for (const { configuration } of versions) {
      expect(configuration.dailyLimits[0].maximumAmount).toBe('10000.50');
      expect(configuration['laterSection']).toEqual({
        amount: 7,
        totalAmount: 8,
        warning: 9,
        maximum: 10,
        ceiling: 11,
        number: 12
      });
    }
  });

  it('decides a version with the reason only', () => {
    api.decideConfiguration(3, true, null).subscribe();
    api.decideConfiguration(3, false, 'Too high').subscribe();
    expect(http.expectOne('/v2/treasury/configuration/versions/3/approve').request.body).toEqual({ reason: null });
    expect(http.expectOne('/v2/treasury/configuration/versions/3/reject').request.body).toEqual({ reason: 'Too high' });
  });

  it('looks up each name once, and again after a failure', () => {
    const names: (string | null)[] = [];
    const url = '/users/4?fields=username,firstname,lastname';
    api.getUserName(4).subscribe((name) => names.push(name));
    http.expectOne(url).flush('{}', { status: 403, statusText: 'Forbidden' });
    api.getUserName(4).subscribe((name) => names.push(name));
    http.expectOne(url).flush('{"username":"maker","firstname":"Ana","lastname":"Maker"}');
    api.getUserName(4).subscribe((name) => names.push(name));
    expect(names).toEqual([
      null,
      'Ana Maker',
      'Ana Maker'
    ]);
  });

  it('does not show a name of an earlier sign-in, which may be from another tenant', () => {
    const names: (string | null)[] = [];
    const url = '/users/4?fields=username,firstname,lastname';
    api.getUserName(4).subscribe((name) => names.push(name));
    http.expectOne(url).flush('{"username":"maker","firstname":"Ana","lastname":"Maker"}');
    nextSessionEpoch();
    api.getUserName(4).subscribe((name) => names.push(name));
    http.expectOne(url).flush('{"username":"someone"}');
    expect(names).toEqual([
      'Ana Maker',
      'someone'
    ]);
  });

  it('reads the decimals of the currencies, or none at all', () => {
    const digits: Record<string, number>[] = [];
    const url = '/currencies?fields=selectedCurrencyOptions';
    api.getCurrencyDigits().subscribe((value) => digits.push(value));
    http.expectOne(url).flush('{"selectedCurrencyOptions":[{"code":"MXN","decimalPlaces":2}]}');
    api.getCurrencyDigits().subscribe((value) => digits.push(value));
    http.expectOne(url).flush('{}', { status: 403, statusText: 'Forbidden' });
    expect(digits).toEqual([
      { MXN: 2 },
      {}
    ]);
  });
});
