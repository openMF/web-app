/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { Breach } from '../../models/loan-product.model';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { SEARCH_DEBOUNCE_MS } from 'app/shared/list-page/list-page.component';
import { ProductsService } from 'app/products/products.service';
import { BreachConfigurationComponent } from './breach-configuration.component';

const breach = (id: number, name: string, breachAmount: number, type: string): Breach => ({
  id,
  name,
  breachFrequency: 30,
  breachFrequencyType: { id: 'DAYS', code: 'DAYS', value: 'Days' },
  breachAmountCalculationType: { id: type, code: type, value: type },
  breachAmount
});

const BREACHES = [
  breach(1, 'Large', 1000, 'FLAT'),
  breach(2, 'Small', 5, 'PERCENTAGE')
];

const deleteWrokingCapitalBreach = jest.fn(() => of({}));

describe('BreachConfigurationComponent', () => {
  const create = () =>
    createListPage(BreachConfigurationComponent, [
      {
        provide: ProductsService,
        useValue: { getWorkingCapitalBreaches: () => of(BREACHES), deleteWrokingCapitalBreach }
      },
      { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
    ]);

  it('shows the breaches, and sorts their amounts as numbers', () => {
    const page = create();
    page.sort('labels.inputs.Amount');
    expect(page.rows()).toEqual([
      [
        'Small',
        '30 Days',
        'labels.catalogs.PERCENTAGE',
        '5.00'
      ],
      [
        'Large',
        '30 Days',
        'labels.catalogs.FLAT',
        '1,000.00'
      ]
    ]);
  });

  it('sorts by the calculation type it shows, also after the language changes', () => {
    const page = create();
    const translateService = TestBed.inject(TranslateService);
    const useLanguage = (language: string, catalogs: Record<string, string>) => {
      translateService.setTranslation(language, { labels: { catalogs } });
      translateService.use(language);
      page.fixture.detectChanges();
    };
    useLanguage('xx', { FLAT: 'Zeta', PERCENTAGE: 'Alpha' });
    page.sort('labels.inputs.Calculation Type');
    expect(page.names()).toEqual([
      'Small',
      'Large'
    ]);
    useLanguage('yy', { FLAT: 'Beta', PERCENTAGE: 'Gamma' });
    expect(page.names()).toEqual([
      'Large',
      'Small'
    ]);
  });

  it('shows a flat amount with its own translation in the table, filter and details', () => {
    const page = create();
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('fr', { labels: { catalogs: { FLAT: 'Montant fixe', Flat: 'Plat' } } });
    translateService.use('fr');
    page.fixture.detectChanges();
    page.select('Large');
    expect(page.rows()[0]).toContain('Montant fixe');
    expect(page.text(page.element.querySelectorAll<HTMLElement>('mat-chip-option')[1])).toBe('Montant fixe 1');
    expect(page.details()).toContain('labels.inputs.Calculation Type: Montant fixe');
  });

  it('finds an amount without its separators', fakeAsync(() => {
    const page = create();
    page.fixture.debugElement.children[0].componentInstance.searchControl.setValue('1000');
    tick(SEARCH_DEBOUNCE_MS);
    page.fixture.detectChanges();
    expect(page.names()).toEqual(['Large']);
  }));

  it('deletes a breach', () => {
    const page = create();
    page.click(page.button('labels.buttons.Delete Small'));
    expect(deleteWrokingCapitalBreach).toHaveBeenCalledWith(2);
  });
});
