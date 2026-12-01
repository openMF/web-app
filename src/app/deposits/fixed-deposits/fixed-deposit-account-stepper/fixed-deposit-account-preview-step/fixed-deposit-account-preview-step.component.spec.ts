/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { TestBed } from '@angular/core/testing';
import { CdkStepper } from '@angular/cdk/stepper';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

import { FixedDepositAccountPreviewStepComponent } from './fixed-deposit-account-preview-step.component';

registerLocaleData(localeEN);

describe('FixedDepositAccountPreviewStepComponent', () => {
  function createComponent(dateFormat = 'dd MMMM yyyy'): FixedDepositAccountPreviewStepComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        Dates,
        DatePipe,
        {
          provide: SettingsService,
          useValue: { dateFormat }
        }
      ]
    });

    return TestBed.runInInjectionContext(() => new FixedDepositAccountPreviewStepComponent());
  }

  it('displays a manually selected 15 March without its year', () => {
    expect(createComponent().formatFeeOnMonthDay('15 March 2027')).toBe('15 March');
  });

  it('reads a dd/MM/yyyy fee date as the chosen day and month', () => {
    const component = createComponent('dd/MM/yyyy');

    expect(component.formatFeeOnMonthDay('05/11/2027')).toBe('05 November');
  });

  it('displays the ISO month-day of a saved account charge', () => {
    expect(createComponent().formatFeeOnMonthDay('--03-15')).toBe('15 March');
  });

  it('displays the [month, day] of a charge template', () => {
    expect(
      createComponent().formatFeeOnMonthDay([
        7,
        22
      ])
    ).toBe('22 July');
  });

  it('leaves a charge without a fee day empty', () => {
    const component = createComponent();

    expect(component.formatFeeOnMonthDay(undefined)).toBeUndefined();
    expect(component.formatFeeOnMonthDay(null)).toBeNull();
    expect(component.formatFeeOnMonthDay('')).toBe('');
  });

  it('shows the charge types and missing dates in Spanish', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        Dates,
        DatePipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy' } },
        provideRouter([]),
        { provide: CdkStepper, useValue: { previous: jest.fn() } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        catalogs: {
          Flat: 'Monto fijo',
          'Specified due date': 'Fecha de Vencimiento',
          'Monthly Fee': 'Comisión mensual'
        },
        inputs: { Unassigned: 'No asignado' }
      }
    });
    translate.use('es');
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faEye, faEyeSlash);
    const currency = { displaySymbol: '$' };
    const fixture = TestBed.createComponent(FixedDepositAccountPreviewStepComponent);
    fixture.componentInstance.fixedDepositsAccountTemplate = { productOptions: [] };
    fixture.componentInstance.fixedDepositsAccountProductTemplate = { currency: {}, accountChart: {} };
    fixture.componentInstance.fixedDepositAccountData = {
      charges: [
        {
          name: 'Due Fee',
          currency,
          chargeCalculationType: { value: 'Flat' },
          chargeTimeType: { value: 'Specified due date' }
        },
        {
          name: 'Monthly Fee',
          currency,
          chargeCalculationType: { value: 'Flat' },
          chargeTimeType: { value: 'Monthly Fee' }
        }
      ]
    };
    fixture.detectChanges();

    const cells = (column: string) =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)).map((cell) =>
        cell.textContent.trim()
      );
    expect(cells('chargeCalculationType')).toEqual([
      'Monto fijo',
      'Monto fijo'
    ]);
    expect(cells('chargeTimeType')).toEqual([
      'Fecha de Vencimiento',
      'Comisión mensual'
    ]);
    expect(cells('date')).toEqual([
      'No asignado',
      'No asignado'
    ]);
  });
});
