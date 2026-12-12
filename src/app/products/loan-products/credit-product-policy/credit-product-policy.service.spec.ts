/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { CreditProductPolicyService } from './credit-product-policy.service';
import { creditPolicy, references } from './credit-product-policy.fixtures';

describe('CreditProductPolicyService HTTP contracts', () => {
  let service: CreditProductPolicyService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(CreditProductPolicyService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('reads the configuration fresh, handles errors inline and keeps decimals exact', () => {
    service.configuration(7).subscribe((configuration) => {
      expect(configuration.revision).toBe(3);
      expect(configuration.policy.downPayment.maximumAmount).toBe('9999999999999.99');
      expect(configuration.nativeContext.product.maximumPrincipal).toBe('9999999999999.99');
    });
    const request = http.expectOne('/credit-product-policies/7');
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    request.flush(
      '{"loanProductId":7,"revision":3,"status":"DRAFT",' +
        '"policy":{"downPayment":{"maximumAmount":9999999999999.99}},' +
        '"nativeContext":{"product":{"maximumPrincipal":9999999999999.99}}}'
    );
  });

  it('saves a draft with the expected revision and exact numeric literals', () => {
    service.save(7, 3, creditPolicy()).subscribe((configuration) => expect(configuration.revision).toBe(4));
    const request = http.expectOne('/credit-product-policies/7');
    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Content-Type')).toBe('application/json');
    expect(request.request.body).toContain('"expectedRevision":3');
    expect(request.request.body).toContain('"maximumAmount":9999999999999.99');
    expect(JSON.parse(request.request.body).policy.fees[0].chargeId).toBe(11);
    request.flush('{"revision":4}');
  });

  it('validates without saving and publishes the saved revision with an effective date', () => {
    service.validate(7, 3, creditPolicy()).subscribe();
    const validate = http.expectOne('/credit-product-policies/7/validate');
    expect(validate.request.method).toBe('POST');
    expect(JSON.parse(validate.request.body).expectedRevision).toBe(3);
    validate.flush('{"currentRevision":3}');

    service.publish(7, 3, '2026-12-15').subscribe((version) => expect(version.version).toBe(2));
    const publish = http.expectOne('/credit-product-policies/7/publish');
    expect(publish.request.method).toBe('POST');
    expect(JSON.parse(publish.request.body)).toEqual({ expectedRevision: 3, effectiveFrom: '2026-12-15' });
    publish.flush('{"version":2,"status":"SCHEDULED"}');
  });

  it('reads readiness, versions, the effective version and paged history', () => {
    service.template().subscribe();
    http.expectOne('/credit-product-policies/template').flush('{"options":{}}');
    service.readiness(7).subscribe((readiness) => expect(readiness.publishable).toBe(false));
    http.expectOne('/credit-product-policies/7/readiness').flush('{"publishable":false}');
    service.versions(7).subscribe((versions) => expect(versions.length).toBe(1));
    http.expectOne('/credit-product-policies/7/versions').flush('[{"version":1}]');
    service.version(7, 1).subscribe();
    http.expectOne('/credit-product-policies/7/versions/1').flush('{"version":1}');

    service.effective(7).subscribe();
    http
      .expectOne((request) => request.url === '/credit-product-policies/7/effective' && !request.params.has('asOf'))
      .flush('{"version":1}');
    service.effective(7, '2026-03-01').subscribe();
    http
      .expectOne(
        (request) =>
          request.url === '/credit-product-policies/7/effective' && request.params.get('asOf') === '2026-03-01'
      )
      .flush('{"version":1}');

    service.history(7, 20, 20).subscribe((entries) => expect(entries).toEqual([]));
    const history = http.expectOne((request) => request.url === '/credit-product-policies/7/history');
    expect(history.request.params.get('offset')).toBe('20');
    expect(history.request.params.get('limit')).toBe('20');
    history.flush('[]');
  });

  it('offers only non-penalty loan charges and reports each unreadable catalog separately', () => {
    const catalogs = references();
    service.references().subscribe((result) => {
      expect(result.charges.map((charge) => charge.id)).toEqual([11]);
      expect(result.taxGroups).toBeNull();
      expect(result.loanProducts).toEqual(catalogs.loanProducts);
      expect(result.savingsProducts).toEqual([]);
    });
    http.expectOne('/charges').flush([
      catalogs.charges[0],
      { ...catalogs.charges[1], penalty: true },
      { ...catalogs.charges[2], chargeAppliesTo: { id: 2 } }
    ]);
    http.expectOne('/taxes/group').flush(null, { status: 403, statusText: 'Forbidden' });
    http.expectOne('/loanproducts').flush(catalogs.loanProducts);
    http.expectOne('/savingsproducts').flush([]);
  });

  it('drops each malformed catalog while still returning valid and empty catalogs', () => {
    const catalogs = references();
    let result: ReturnType<typeof references> | undefined;
    service.references().subscribe((value) => (result = value));
    http.expectOne('/charges').flush([
      catalogs.charges[0],
      { ...catalogs.charges[1], active: 'true' }
    ]);
    http.expectOne('/taxes/group').flush([{ id: 4 }]);
    http.expectOne('/loanproducts').flush([]);
    http.expectOne('/savingsproducts').flush(catalogs.savingsProducts);
    expect(result).toEqual({ ...catalogs, charges: null, taxGroups: null, loanProducts: [] });
  });

  it('reports an empty or null body as a failure but accepts a configuration without a draft policy', () => {
    const outcomes: string[] = [];
    const watch = (label: string) => ({
      next: () => outcomes.push(label + ':next'),
      error: () => outcomes.push(label + ':error')
    });
    service.configuration(7).subscribe(watch('empty'));
    http.expectOne('/credit-product-policies/7').flush('');
    service.readiness(7).subscribe(watch('null'));
    http.expectOne('/credit-product-policies/7/readiness').flush('null');
    service.configuration(7).subscribe(watch('noPolicy'));
    http.expectOne('/credit-product-policies/7').flush('{"revision":0,"status":"NONE","policy":null}');
    expect(outcomes).toEqual([
      'empty:error',
      'null:error',
      'noPolicy:next'
    ]);
  });

  it('fails a save or validation that cannot be serialized through its Observable without sending it', () => {
    const errors: unknown[] = [];
    expect(() => service.save(7, -1, creditPolicy()).subscribe({ error: (error) => errors.push(error) })).not.toThrow();
    expect(() =>
      service.validate(7, 1.5, creditPolicy()).subscribe({ error: (error) => errors.push(error) })
    ).not.toThrow();
    expect(errors.length).toBe(2);
    http.expectNone(() => true);
  });
});
