/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from '../../core/authentication/authentication.service';
import { environment } from '../../../environments/environment';
import { CollateralsComponent } from './collaterals.component';

describe('CollateralsComponent Create Collateral button', () => {
  const initialRBAC = environment.productionModeEnableRBAC;

  function createButton(permissions: string[]): HTMLElement | null {
    TestBed.configureTestingModule({
      imports: [
        CollateralsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ collaterals: [] }) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faPlus);
    const fixture = TestBed.createComponent(CollateralsComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button[mat-raised-button]');
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = initialRBAC;
  });

  it('is shown to a user with CREATE_COLLATERAL_PRODUCT', () => {
    expect(
      createButton([
        'CREATE_COLLATERAL_PRODUCT',
        'READ_COLLATERAL_PRODUCT'
      ])
    ).not.toBeNull();
  });

  it('is hidden from a user who only has CREATE_CHARGE', () => {
    expect(createButton(['CREATE_CHARGE'])).toBeNull();
  });
});
