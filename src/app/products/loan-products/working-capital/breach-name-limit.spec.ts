/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from 'app/products/products.service';
import { CreateBreachConfigurationComponent } from './breach-configuration/create-breach-configuration/create-breach-configuration.component';
import { EditBreachConfigurationComponent } from './breach-configuration/edit-breach-configuration/edit-breach-configuration.component';
import { CreateNearBreachConfigurationComponent } from './near-breach-configuration/create-near-breach-configuration/create-near-breach-configuration.component';
import { EditNearBreachConfigurationComponent } from './near-breach-configuration/edit-near-breach-configuration/edit-near-breach-configuration.component';

const days = { id: 'DAYS', code: 'DAYS', value: 'Days' };
const flat = { id: 'FLAT', code: 'FLAT', value: 'Flat' };
const routeData = {
  breachTemplate: { breachFrequencyTypeOptions: [days], breachAmountCalculationTypeOptions: [flat] },
  breachData: {
    id: 1,
    name: 'Breach',
    breachFrequency: 30,
    breachFrequencyType: days,
    breachAmountCalculationType: flat,
    breachAmount: 5
  },
  nearBreachData: { id: 1, name: 'Near breach', frequency: 30, frequencyType: days, threshold: 5 }
};

describe('Breach and near breach names', () => {
  it.each<[
      string,
      Type<any>,
      string,
      string
    ]>([
    [
      'create breach',
      CreateBreachConfigurationComponent,
      'breachForm',
      'name'
    ],
    [
      'edit breach',
      EditBreachConfigurationComponent,
      'breachForm',
      'name'
    ],
    [
      'create near breach',
      CreateNearBreachConfigurationComponent,
      'nearBreachForm',
      'nearBreachName'
    ],
    [
      'edit near breach',
      EditNearBreachConfigurationComponent,
      'nearBreachForm',
      'nearBreachName'
    ]
  ])('stop at 100 characters, as Fineract does: %s', (_page, component, form, control) => {
    TestBed.configureTestingModule({
      imports: [
        component,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of(routeData) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: ProductsService, useValue: {} }
      ]
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector(`input[formControlName="${control}"]`).maxLength).toBe(100);
    const name = fixture.componentInstance[form].controls[control];
    name.setValue('a'.repeat(100));
    expect(name.valid).toBe(true);
    name.setValue('a'.repeat(101));
    expect(name.hasError('maxlength')).toBe(true);
  });
});
