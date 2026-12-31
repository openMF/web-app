/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from '../../products.service';
import { CreateProductMixComponent } from './create-product-mix.component';

describe('CreateProductMixComponent', () => {
  it('shows the restricted products when they arrive after the product is picked', () => {
    const template$ = new Subject<any>();
    TestBed.configureTestingModule({
      imports: [
        CreateProductMixComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of({ productsMixTemplate: { productOptions: [{ id: 1, name: 'Personal loan' }] } }) }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: ProductsService, useValue: { getProductMixTemplate: () => template$ } }
      ]
    });
    const fixture = TestBed.createComponent(CreateProductMixComponent);
    fixture.detectChanges();
    const list = () => fixture.nativeElement.querySelector('[formControlName="restrictedProducts"]');

    fixture.componentInstance.productMixForm.get('productId').setValue(1);
    fixture.detectChanges();
    expect(list()).toBeNull();

    template$.next({ restrictedProducts: [], allowedProducts: [{ id: 2, name: 'Home loan' }] });
    fixture.detectChanges();

    expect(list()).not.toBeNull();
  });
});
