/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ProductsService } from '../products.service';
import { ChargesComponent, SEARCH_DEBOUNCE_MS } from './charges.component';
import { Charge } from './models/charge.model';

const LOAN = { id: 1, code: 'chargeAppliesTo.loan', value: 'Loan' };
const SAVINGS = { id: 2, code: 'chargeAppliesTo.savings', value: 'Savings' };
const FLAT = { id: 1, code: 'chargeCalculationType.flat', value: 'Flat' };
const PERCENT = { id: 2, code: 'chargeCalculationType.percent.of.amount', value: '% Amount' };

function charge(id: number, name: string, values: object = {}): Charge {
  return {
    id,
    name,
    active: true,
    penalty: false,
    amount: 10,
    currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
    chargeAppliesTo: LOAN,
    chargeTimeType: { id: 1, code: 'chargeTimeType.disbursement', value: 'Disbursement' },
    chargeCalculationType: FLAT,
    ...values
  } as Charge;
}

const CHARGES: Charge[] = [
  charge(1, 'Processing Fee', { amount: 0.125, chargeCalculationType: PERCENT }),
  charge(2, 'Late Penalty', { penalty: true, amount: 25 }),
  charge(3, 'Old Penalty', { penalty: true, active: false }),
  charge(4, 'Annual Fee', { chargeAppliesTo: SAVINGS, feeOnMonthDay: '--07-22' })
];

describe('ChargesComponent', () => {
  let fixture: ComponentFixture<ChargesComponent>;
  let component: ChargesComponent;
  let productsService: { getCharges: jest.Mock };

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.charges-row'));
  const names = () => rows().map((row) => row.querySelector('.charges-name-cell')!.textContent!.trim());

  beforeEach(async () => {
    productsService = { getCharges: jest.fn().mockReturnValue(of(CHARGES.slice(0, 1))) };
    await TestBed.configureTestingModule({
      imports: [
        ChargesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ charges: CHARGES }) } },
        { provide: ProductsService, useValue: productsService },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: {} },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ChargesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows every charge and how many are active', () => {
    expect(names()).toHaveLength(4);
    expect(element().querySelector('.charges-summary-count')!.textContent).toContain('3 / 4');
  });

  it('shows percentages unrounded and money with its currency', () => {
    const amounts = rows().map((row) => row.querySelector('.charges-amount')!.textContent!.trim());
    expect(amounts[0]).toBe('0.125%');
    expect(amounts[1]).toBe('25.00 USD');
  });

  it('combines the filters and counts what each choice would show', () => {
    component.appliesToControl.setValue(1);
    component.typeControl.setValue('PENALTY');
    fixture.detectChanges();
    expect(names()).toEqual([
      'Late Penalty',
      'Old Penalty'
    ]);
    expect(component.statusCounts()).toEqual({ ALL: 2, ACTIVE: 1, INACTIVE: 1 });

    component.statusControl.setValue('INACTIVE');
    fixture.detectChanges();
    expect(names()).toEqual(['Old Penalty']);
    expect(component.appliesToCounts().get(1)).toBe(1);
    expect(component.appliesToCounts().get(2)).toBeUndefined();
  });

  it('keeps the sorting when a filter changes', () => {
    component.sort.sort({ id: 'name', start: 'asc', disableClear: false });
    component.appliesToControl.setValue(1);
    fixture.detectChanges();
    expect(names()).toEqual([
      'Late Penalty',
      'Old Penalty',
      'Processing Fee'
    ]);
  });

  it('searches what the charge applies to and offers to clear filters that match nothing', fakeAsync(() => {
    component.searchControl.setValue('savings');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['Annual Fee']);

    component.typeControl.setValue('PENALTY');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);

    expect(element().querySelector('.charges-message button')).not.toBeNull();
    component.clearFilters();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
  }));

  it('selects All again when the selected chip is cleared', () => {
    component.statusControl.setValue('ACTIVE');
    component.statusControl.setValue(null as any);
    expect(component.statusControl.value).toBe('ALL');
  });

  it('opens and closes the details of a charge', () => {
    rows()[3].click();
    fixture.detectChanges();
    const details = element().querySelector('.charges-detail')!;
    expect(details.textContent).toContain('Annual Fee');
    expect(details.textContent).toContain('July 22');

    rows()[3].click();
    fixture.detectChanges();
    expect(element().querySelector('.charges-detail')).toBeNull();
  });

  it('goes back to the first page when a filter changes', () => {
    component.chargeData.set(Array.from({ length: 30 }, (_, index) => charge(index + 1, `Charge ${index + 1}`)));
    fixture.detectChanges();
    component.paginator.pageIndex = 1;

    component.statusControl.setValue('ACTIVE');
    fixture.detectChanges();
    expect(component.paginator.pageIndex).toBe(0);
  });

  it('refreshes the charges and keeps them when a refresh fails', () => {
    component.refresh();
    expect(productsService.getCharges).toHaveBeenCalledWith(true);
    expect(component.chargeData()).toHaveLength(1);

    productsService.getCharges.mockReturnValue(throwError(() => new Error('offline')));
    component.refresh();
    expect(component.chargeData()).toHaveLength(1);
    expect(component.loading()).toBe(false);
  });
});
