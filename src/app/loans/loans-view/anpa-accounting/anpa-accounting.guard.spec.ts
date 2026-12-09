/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from 'environments/environment';
import { AnpaAccessService } from '../../services/anpa-access.service';
import { AnpaAccountingComponent } from './anpa-accounting.component';
import { anpaAccountingGuard } from './anpa-accounting.guard';

@Component({ template: '' })
class GeneralTabStubComponent {}

describe('ANPA route access', () => {
  const originalFlag = environment.enableNpaAccounting;
  const access = { canRead: true };

  beforeEach(() => {
    environment.enableNpaAccounting = true;
    access.canRead = true;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: AnpaAccessService, useValue: access },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([
          {
            path: 'loans/:loanId',
            children: [
              { path: 'general', component: GeneralTabStubComponent },
              { path: 'anpa-accounting', component: AnpaAccountingComponent, canActivate: [anpaAccountingGuard] }
            ]
          }
        ])
      ]
    });
  });

  afterEach(() => {
    environment.enableNpaAccounting = originalFlag;
    TestBed.inject(HttpTestingController).verify();
  });

  async function expectRedirect(query: string) {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/loans/2/anpa-accounting?${query}`, GeneralTabStubComponent);
    expect(TestBed.inject(Router).url).toBe(`/loans/2/general?${query}`);
    TestBed.inject(HttpTestingController).expectNone((request) => request.url.includes('/anpa-writeoff/'));
  }

  it('redirects an authorized user to General without requesting accounting data when disabled', async () => {
    environment.enableNpaAccounting = false;
    await expectRedirect('productType=loan&source=bookmark');
  });

  it('allows an authorized standard loan and starts loading accounting data when enabled', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/loans/2/anpa-accounting?productType=loan', AnpaAccountingComponent);
    TestBed.inject(HttpTestingController)
      .expectOne('/v1/loans/anpa-writeoff/template')
      .flush({}, { status: 404, statusText: 'Not Found' });
  });

  it('blocks working capital even with accounting permissions', async () => {
    await expectRedirect('productType=working-capital');
  });

  it('blocks direct navigation without required read permissions', async () => {
    access.canRead = false;
    await expectRedirect('productType=loan');
  });
});

describe('NPA Accounting runtime configuration', () => {
  const originalEnv = window.env;

  afterEach(() => {
    window.env = originalEnv;
  });

  it.each([
    [
      true,
      true
    ],
    [
      'true',
      true
    ],
    [
      false,
      false
    ],
    [
      'false',
      false
    ],
    [
      undefined,
      false
    ],
    [
      '',
      false
    ],
    [
      'enabled',
      false
    ]
  ])('parses %p as %p in development and production', async (value, expected) => {
    window.env = value === undefined ? {} : { enableNpaAccounting: value };

    await jest.isolateModulesAsync(async () => {
      const dev = await import('environments/environment');
      const prod = await import('environments/environment.prod');
      expect(dev.environment.enableNpaAccounting).toBe(expected);
      expect(prod.environment.enableNpaAccounting).toBe(expected);
    });
  });
});
