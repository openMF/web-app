/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { Breach } from '../../models/loan-product.model';
import { BreachConfigurationComponent } from './breach-configuration.component';

const breach = (id: number, name: string, breachAmount: number, type = 'FLAT'): Breach => ({
  id,
  name,
  breachFrequency: 30,
  breachFrequencyType: { id: 'DAYS', code: 'DAYS', value: 'Days' },
  breachAmountCalculationType: { id: type, code: type, value: type },
  breachAmount
});

describe('BreachConfigurationComponent', () => {
  function setup(rows: Breach[]) {
    const productsService = {
      deleteWrokingCapitalBreach: jest.fn(() => of({})),
      getWorkingCapitalBreaches: jest.fn(() => of(rows))
    };
    TestBed.configureTestingModule({
      imports: [
        BreachConfigurationComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { data: of({ breaches: rows }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, decimals: '2' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: ProductsService, useValue: productsService },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faPlus);
    const fixture = TestBed.createComponent(BreachConfigurationComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;

    return {
      productsService,
      names: () => Array.from(page.querySelectorAll('td.mat-column-name')).map((cell) => cell.textContent.trim()),
      types: () =>
        Array.from(page.querySelectorAll('td.mat-column-breachAmountCalculationType')).map((cell) =>
          cell.textContent.trim()
        ),
      useLanguage: (language: string, catalogs: Record<string, string>) => {
        const translateService = TestBed.inject(TranslateService);
        translateService.setTranslation(language, { labels: { catalogs } });
        translateService.use(language);
        fixture.detectChanges();
      },
      filterBy: (text: string) => {
        const input = page.querySelector('input');
        input.value = text;
        input.dispatchEvent(new Event('keyup'));
        fixture.detectChanges();
      },
      sortBy: (column: string) => {
        page.querySelector<HTMLElement>(`th.mat-column-${column} .mat-sort-header-container`).click();
        fixture.detectChanges();
      },
      nextPage: async () => {
        // The paginator learns the number of rows just after the first render
        await fixture.whenStable();
        fixture.detectChanges();
        page.querySelector<HTMLElement>('.mat-mdc-paginator-navigation-next').click();
        fixture.detectChanges();
      },
      pageIndex: () => fixture.componentInstance.paginator.pageIndex,
      deleteRow: (index: number) => {
        page.querySelectorAll<HTMLElement>('.account-action-button')[index].click();
        fixture.detectChanges();
      },
      settle: async () => {
        await fixture.whenStable();
        fixture.detectChanges();
      }
    };
  }

  it('keeps the filter and the sorting after a delete', () => {
    const { productsService, names, filterBy, sortBy, deleteRow } = setup([
      breach(1, 'Weekly small', 5),
      breach(2, 'Monthly', 10),
      breach(3, 'Weekly large', 20)
    ]);
    filterBy('weekly');
    sortBy('breachAmount');
    sortBy('breachAmount');
    expect(names()).toEqual([
      'Weekly large',
      'Weekly small'
    ]);

    productsService.getWorkingCapitalBreaches.mockReturnValue(
      of([
        breach(1, 'Weekly small', 5),
        breach(2, 'Monthly', 10),
        breach(4, 'Weekly new', 50)
      ])
    );
    deleteRow(0);

    expect(productsService.deleteWrokingCapitalBreach).toHaveBeenCalledWith(3);
    expect(names()).toEqual([
      'Weekly new',
      'Weekly small'
    ]);
  });

  it('stays on the same page after a delete', async () => {
    const rows = Array.from({ length: 13 }, (_, index) => breach(index + 1, `Weekly ${index + 1}`, index + 1));
    const { productsService, names, nextPage, pageIndex, deleteRow } = setup(rows);
    await nextPage();
    expect(names()).toEqual([
      'Weekly 11',
      'Weekly 12',
      'Weekly 13'
    ]);

    productsService.getWorkingCapitalBreaches.mockReturnValue(of(rows.filter((row) => row.id !== 12)));
    deleteRow(1);

    expect(pageIndex()).toBe(1);
    expect(names()).toEqual([
      'Weekly 11',
      'Weekly 13'
    ]);
  });

  it('goes back a page when the only row on the last page is deleted', async () => {
    const rows = Array.from({ length: 11 }, (_, index) => breach(index + 1, `Weekly ${index + 1}`, index + 1));
    const { productsService, names, nextPage, pageIndex, deleteRow, settle } = setup(rows);
    await nextPage();
    expect(names()).toEqual(['Weekly 11']);

    productsService.getWorkingCapitalBreaches.mockReturnValue(of(rows.slice(0, 10)));
    deleteRow(0);
    await settle();

    expect(pageIndex()).toBe(0);
    expect(names()).toHaveLength(10);
    expect(names()[0]).toBe('Weekly 1');
  });

  it('sorts by the calculation type it shows, also after the language changes', () => {
    const { names, types, sortBy, useLanguage } = setup([
      breach(1, 'Percent one', 5, 'PERCENTAGE'),
      breach(2, 'Flat one', 5, 'FLAT'),
      breach(3, 'Percent two', 5, 'PERCENTAGE')
    ]);
    // The labels of the first language sort in the opposite order of the codes
    useLanguage('xx', { FLAT: 'Zeta', PERCENTAGE: 'Alpha' });

    sortBy('breachAmountCalculationType');
    expect(types()).toEqual([
      'Alpha',
      'Alpha',
      'Zeta'
    ]);
    expect(names()).toEqual([
      'Percent one',
      'Percent two',
      'Flat one'
    ]);

    useLanguage('yy', { FLAT: 'Beta', PERCENTAGE: 'Gamma' });
    expect(types()).toEqual([
      'Beta',
      'Gamma',
      'Gamma'
    ]);
    expect(names()).toEqual([
      'Flat one',
      'Percent one',
      'Percent two'
    ]);
  });
});
