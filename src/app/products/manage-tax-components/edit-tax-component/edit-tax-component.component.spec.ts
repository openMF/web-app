/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ProductsService } from '../../products.service';
import { EditTaxComponentComponent } from './edit-tax-component.component';

describe('EditTaxComponentComponent', () => {
  let fixture: ComponentFixture<EditTaxComponentComponent>;

  const enter = (control: string, value: string) => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector(`input[formControlName="${control}"]`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };

  const errors = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-error')).map((error) =>
      error.textContent.replace(/\s+/g, ' ').trim()
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        EditTaxComponentComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNativeDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ taxComponent: { id: 1, name: 'VAT', percentage: 10, startDate: [
                  2024,
                  1,
                  1
                ] } })
          }
        },
        { provide: Dates, useValue: { parseDate: () => new Date(2024, 0, 1), formatDate: jest.fn() } },
        { provide: ProductsService, useValue: { updateTaxComponent: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        {
          provide: SettingsService,
          useValue: { minAllowedDate: new Date(2000, 0, 1), maxAllowedDate: new Date(2100, 0, 1) }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(EditTaxComponentComponent);
    fixture.detectChanges();
  });

  it('shows no errors for the saved values', () => {
    expect(errors()).toEqual([]);
  });

  it('says the percentage is required when it is cleared', () => {
    enter('percentage', '');
    expect(errors()).toEqual(['labels.inputs.Percentage labels.commons.is labels.commons.required']);
  });

  it.each([
    '0',
    '101',
    'abc'
  ])('explains the allowed range when the percentage is %s', (value) => {
    enter('percentage', value);
    expect(errors()).toEqual([
      'labels.inputs.Percentage labels.commons.should labels.commons.be larger than 0 and at most 100'
    ]);
  });

  it('shows only the range error when the name is also empty', () => {
    enter('name', '');
    enter('percentage', '0');
    expect(errors()).toEqual([
      'labels.inputs.Name labels.commons.is labels.commons.required',
      'labels.inputs.Percentage labels.commons.should labels.commons.be larger than 0 and at most 100'
    ]);
  });
});
