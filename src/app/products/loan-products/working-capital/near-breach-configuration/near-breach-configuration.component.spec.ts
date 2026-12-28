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
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { NearBreach } from '../../models/loan-product.model';
import { NearBreachConfigurationComponent } from './near-breach-configuration.component';

const nearBreach = (id: number, name: string, threshold: number): NearBreach => ({
  id,
  name,
  frequency: 30,
  frequencyType: { id: 'DAYS', code: 'DAYS', value: 'Days' },
  threshold
});

describe('NearBreachConfigurationComponent', () => {
  function setup(rows: NearBreach[]) {
    const productsService = {
      deleteWrokingCapitalNearBreach: jest.fn(() => of({})),
      getWorkingCapitalNearBreaches: jest.fn(() => of(rows))
    };
    TestBed.configureTestingModule({
      imports: [
        NearBreachConfigurationComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { data: of({ nearBreaches: rows }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, decimals: '2' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: ProductsService, useValue: productsService },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faPlus);
    const fixture = TestBed.createComponent(NearBreachConfigurationComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;

    return {
      productsService,
      names: () => Array.from(page.querySelectorAll('td.mat-column-name')).map((cell) => cell.textContent.trim()),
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
      nearBreach(1, 'Weekly small', 5),
      nearBreach(2, 'Monthly', 10),
      nearBreach(3, 'Weekly large', 20)
    ]);
    filterBy('weekly');
    sortBy('threshold');
    sortBy('threshold');
    expect(names()).toEqual([
      'Weekly large',
      'Weekly small'
    ]);

    productsService.getWorkingCapitalNearBreaches.mockReturnValue(
      of([
        nearBreach(1, 'Weekly small', 5),
        nearBreach(2, 'Monthly', 10),
        nearBreach(4, 'Weekly new', 50)
      ])
    );
    deleteRow(0);

    expect(productsService.deleteWrokingCapitalNearBreach).toHaveBeenCalledWith(3);
    expect(names()).toEqual([
      'Weekly new',
      'Weekly small'
    ]);
  });

  it('stays on the same page after a delete', async () => {
    const rows = Array.from({ length: 13 }, (_, index) => nearBreach(index + 1, `Weekly ${index + 1}`, index + 1));
    const { productsService, names, nextPage, pageIndex, deleteRow } = setup(rows);
    await nextPage();
    expect(names()).toEqual([
      'Weekly 11',
      'Weekly 12',
      'Weekly 13'
    ]);

    productsService.getWorkingCapitalNearBreaches.mockReturnValue(of(rows.filter((row) => row.id !== 12)));
    deleteRow(1);

    expect(pageIndex()).toBe(1);
    expect(names()).toEqual([
      'Weekly 11',
      'Weekly 13'
    ]);
  });

  it('goes back a page when the only row on the last page is deleted', async () => {
    const rows = Array.from({ length: 11 }, (_, index) => nearBreach(index + 1, `Weekly ${index + 1}`, index + 1));
    const { productsService, names, nextPage, pageIndex, deleteRow, settle } = setup(rows);
    await nextPage();
    expect(names()).toEqual(['Weekly 11']);

    productsService.getWorkingCapitalNearBreaches.mockReturnValue(of(rows.slice(0, 10)));
    deleteRow(0);
    await settle();

    expect(pageIndex()).toBe(0);
    expect(names()).toHaveLength(10);
    expect(names()[0]).toBe('Weekly 1');
  });
});
