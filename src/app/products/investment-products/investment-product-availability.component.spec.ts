/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { InvestmentAccessService } from './investment-access.service';
import { InvestmentProductAvailabilityComponent } from './investment-product-availability.component';
import { CatalogEntry } from './investment-product.models';
import { simulatorCatalogFixture } from './investment-simulator/investment-simulator.fixtures';

const [
  note,
  ,
  unconfigured,
  ,
  unpriced
] = simulatorCatalogFixture;

describe('InvestmentProductAvailabilityComponent', () => {
  let denied: Set<string>;
  let fixture: ComponentFixture<InvestmentProductAvailabilityComponent>;
  const text = () => (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const links = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'));
  const hrefs = () => links().map((link) => link.getAttribute('href'));

  function start(entries: CatalogEntry[]) {
    fixture = TestBed.createComponent(InvestmentProductAvailabilityComponent);
    fixture.componentRef.setInput('entries', entries);
    fixture.detectChanges();
  }

  beforeEach(() => {
    denied = new Set();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: InvestmentAccessService, useValue: { has: (permission: string) => !denied.has(permission) } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', JSON.parse(readFileSync('src/assets/translations/en-US.json', 'utf8')));
    translate.use('en-US');
  });

  it('stays silent while every configured product can be used', () => {
    start([
      note,
      unconfigured
    ]);
    expect(text().trim()).toBe('');
  });

  it('only counts native products without an investment policy', () => {
    start([unconfigured]);
    expect(text()).toContain('No Eligible Products');
    expect(text()).not.toContain(unconfigured.native.name);
    expect(text()).toMatch(/\b1\b/);
    expect(hrefs()).toEqual(['/products/investment-products']);
  });

  it('separates a missing rate, a later rate, an invalid policy and a failed read', () => {
    start([
      unpriced,
      { ...unpriced, native: { id: 46, name: 'Later rate' }, rateScheduledFrom: '2027-01-01' },
      {
        ...note,
        native: { id: 47, name: 'Invalid policy' },
        configuration: {
          ...note.configuration!,
          validation: { ...note.configuration!.validation, policyValidated: false }
        }
      },
      { native: { id: 48, name: 'Unreadable' }, error: 'Investment.unavailable' }
    ]);
    const english = JSON.parse(readFileSync('src/assets/translations/en-US.json', 'utf8')).Investment.simulator.reasons;
    for (const reason of [
      english.noEffectiveRate,
      'The approved rate takes effect on 2027-01-01.',
      english.policyInvalid,
      english.configurationUnavailable
    ]) expect(text()).toContain(reason);
    expect(hrefs()).toEqual(
      expect.arrayContaining([
        '/products/investment-products/45/rates',
        '/products/investment-products/46/rates',
        '/products/investment-products/47/edit'
      ])
    );
    expect(hrefs()).not.toContain('/products/investment-products/45/edit');
  });

  it('tells a user without configuration rights whom to ask', () => {
    for (const permission of [
      'UPDATE_INVESTMENT_PRODUCT_POLICY',
      'MANAGE_INVESTMENT_RATE',
      'APPROVE_INVESTMENT_RATE'
    ]) denied.add(permission);
    start([unpriced]);
    expect(links()).toHaveLength(0);
    expect(text()).toContain('Ask a product administrator');
  });

  it('offers the rate page only to users who may also open it', () => {
    denied.add('READ_INVESTMENT_RATE');
    start([unpriced]);
    expect(hrefs()).not.toContain('/products/investment-products/45/rates');
  });

  it('says when there is no fixed deposit product at all', () => {
    start([]);
    expect(text()).toContain('No fixed deposit product exists yet.');
  });

  it('lets the hosting screen keep unsaved entries before following a link', () => {
    start([unpriced]);
    const leave = jest.fn();
    fixture.componentInstance.leave.subscribe(leave);
    links()[0].click();
    expect(leave).toHaveBeenCalledTimes(1);
  });
});
