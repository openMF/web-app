/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatSort } from '@angular/material/sort';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { SettingsService } from '../../settings/settings.service';
import { ProductsService } from '../products.service';
import { LoanProductService } from './services/loan-product.service';
import { LoanProductsComponent } from './loan-products.component';

/**
 * The product list keeps its Loan / Working Capital selector in step with `?productType`, so the view page,
 * Back and shared links land on the same list.
 */
describe('LoanProductsComponent (product type selector)', () => {
  let router: { navigate: jest.Mock };
  let productsService: { getLoanProducts: jest.Mock };
  let route: ActivatedRoute;
  let queryParamMap: BehaviorSubject<ParamMap>;

  function createComponent(productType: string | null): LoanProductsComponent {
    TestBed.resetTestingModule();
    router = { navigate: jest.fn() };
    productsService = { getLoanProducts: jest.fn(() => of([])) };
    const params = convertToParamMap(productType ? { productType } : {});
    queryParamMap = new BehaviorSubject<ParamMap>(params);
    route = {
      snapshot: { queryParamMap: params },
      queryParamMap,
      data: of({})
    } as unknown as ActivatedRoute;

    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        DateFormatPipe,
        LoanProductService,
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => {
              if (key === 'labels.inputs.Active') {
                return 'Active';
              }
              if (key === 'labels.catalogs.Inactive') {
                return 'Inactive';
              }
              return key;
            },
            onLangChange: of(null)
          }
        },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
        },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: route },
        { provide: ProductsService, useValue: productsService },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: { open: jest.fn() } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new LoanProductsComponent());
    component.ngOnInit();
    return component;
  }

  it('starts on Working Capital when the URL asks for it, and loads working capital products', () => {
    const component = createComponent('working-capital');

    expect(component.loanProductSelector.value).toBe('working-capital');
    expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('working-capital-loan-products');
  });

  it('starts on Loan when the URL has no product type', () => {
    const component = createComponent(null);

    expect(component.loanProductSelector.value).toBe('loan');
    expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('loanproducts');
  });

  it('writes the chosen type to the URL without adding a history entry, and reloads the list', () => {
    const component = createComponent(null);

    component.loanProductSelector.setValue('working-capital');
    component.onProductTypeChange();

    expect(router.navigate).toHaveBeenCalledWith([], {
      relativeTo: route,
      queryParams: { productType: 'working-capital' },
      replaceUrl: true
    });
    expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('working-capital-loan-products');
  });

  it('drops a late response for the previous type, so rows and their links stay on the chosen type', () => {
    const workingCapitalResponse = new Subject<unknown[]>();
    const loanResponse = new Subject<unknown[]>();
    const component = createComponent('working-capital');
    productsService.getLoanProducts.mockReset();
    productsService.getLoanProducts.mockReturnValueOnce(workingCapitalResponse).mockReturnValueOnce(loanResponse);

    component.fetchProducts();
    component.loanProductSelector.setValue('loan');
    component.onProductTypeChange();
    loanResponse.next([{ id: 1, name: 'Term loan' }]);
    workingCapitalResponse.next([{ id: 1, name: 'Working capital' }]);

    expect(workingCapitalResponse.observed).toBe(false);
    expect(component.dataSource.data).toEqual([{ id: 1, name: 'Term loan' }]);
    expect(component.rowsProductType).toBe('loan');
  });

  it('follows a new ?productType when the router reuses the list', () => {
    const component = createComponent('working-capital');

    queryParamMap.next(convertToParamMap({ productType: 'loan' }));

    expect(component.loanProductSelector.value).toBe('loan');
    expect(productsService.getLoanProducts).toHaveBeenLastCalledWith('loanproducts');
  });

  it('does not load the list twice when the URL change came from the selector', () => {
    const component = createComponent(null);
    component.loanProductSelector.setValue('working-capital');
    component.onProductTypeChange();
    productsService.getLoanProducts.mockClear();

    queryParamMap.next(convertToParamMap({ productType: 'working-capital' }));

    expect(productsService.getLoanProducts).not.toHaveBeenCalled();
  });

  it('sorts rows by name, shortName, closeDate, and status', () => {
    const sampleProducts = [
      {
        id: 1,
        name: 'Zebra Loan',
        shortName: 'ZL',
        closeDate: [
          2025,
          10,
          5
        ],
        status: 'loanProduct.active'
      },
      {
        id: 2,
        name: 'alpha Loan',
        shortName: 'AL',
        closeDate: [
          2025,
          2,
          15
        ],
        status: 'loanProduct.inActive'
      },
      {
        id: 3,
        name: 'Business Loan',
        shortName: 'BL',
        status: 'loanProduct.active'
      }
    ];
    const component = createComponent(null);
    component.dataSource.data = sampleProducts;
    const sort = new MatSort();
    const sortBy = (active: string, direction: 'asc' | 'desc') => {
      sort.active = active;
      sort.direction = direction;
      return component.dataSource.sortData(component.dataSource.data.slice(), sort).map((item) => item.id);
    };

    expect(sortBy('name', 'asc')).toEqual([
      2,
      3,
      1
    ]);
    expect(sortBy('shortName', 'asc')).toEqual([
      2,
      3,
      1
    ]);
    expect(sortBy('closeDate', 'asc')).toEqual([
      3,
      2,
      1
    ]);
    expect(sortBy('status', 'asc')).toEqual([
      1,
      3,
      2
    ]);
  });

  it('filters rows by name, shortName, formatted closeDate, and status', () => {
    const sampleProducts = [
      {
        id: 1,
        name: 'Zebra Loan',
        shortName: 'ZL',
        closeDate: [
          2025,
          10,
          5
        ],
        status: 'loanProduct.active'
      },
      {
        id: 2,
        name: 'Alpha Loan',
        shortName: 'AL',
        closeDate: [
          2025,
          2,
          15
        ],
        status: 'loanProduct.inActive'
      }
    ];
    const component = createComponent(null);
    component.dataSource.data = sampleProducts;

    component.applyFilter('15 february 2025');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('inactive');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([2]);

    component.applyFilter('zl');
    expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([1]);

    component.applyFilter('');
    expect(component.dataSource.filteredData.length).toBe(2);
  });
});
