/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { ProductsService } from '../products.service';
import { FloatingRate, FloatingRatePeriod, dayNumber, timePeriods } from './floating-rate-presentation';
import { FloatingRatesComponent, SEARCH_DEBOUNCE_MS } from './floating-rates.component';

const RATES: FloatingRate[] = [
  {
    id: 1,
    name: 'prime rate',
    isBaseLendingRate: true,
    isActive: true,
    createdBy: 'mifos',
    createdOn: '2026-01-05T10:00:00Z'
  },
  {
    id: 2,
    name: 'Agriculture',
    isBaseLendingRate: false,
    isActive: true,
    createdBy: 'Asha',
    createdOn: '2026-01-09T10:00:00Z'
  },
  {
    id: 3,
    name: 'Old Housing',
    isBaseLendingRate: false,
    isActive: false,
    createdBy: 'mifos',
    createdOn: '2025-03-01T10:00:00Z'
  }
];

const period = (fromDate: string, interestRate: number, other: Partial<FloatingRatePeriod> = {}) => ({
  fromDate,
  interestRate,
  isActive: true,
  isDifferentialToBaseLendingRate: false,
  ...other
});

/** The business date of the tests is 10 January 2026. */
const PERIODS = [
  period('2025-01-01', 9),
  period('2026-03-01', 11.25),
  period('2026-01-10', 10.5),
  period('2025-06-01', 8, { isActive: false })
];

describe('FloatingRatesComponent', () => {
  let component: FloatingRatesComponent;
  let harness: RouterTestingHarness;
  let permissions: string[];
  const rbacEnabled = environment.productionModeEnableRBAC;
  const getFloatingRate = jest.fn<(id: string) => Observable<FloatingRate>>();

  const create = async (floatingrates: FloatingRate[] | null = RATES) => {
    await TestBed.configureTestingModule({
      imports: [
        FloatingRatesComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([
          { path: 'floating-rates', component: FloatingRatesComponent, data: { floatingrates } },
          { path: '**', children: [] }
        ]),
        { provide: ProductsService, useValue: { getFloatingRate } },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, businessDate: new Date(2026, 0, 10) }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/floating-rates', FloatingRatesComponent);
    harness.detectChanges();
  };

  const element = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(element().querySelectorAll(selector), (node) => node.textContent?.trim().replace(/\s+/g, ' '));
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.rates-row'));
  const clickRow = (index: number) => {
    rows()[index].click();
    harness.detectChanges();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    getFloatingRate.mockReset();
    getFloatingRate.mockImplementation((id) =>
      of({ ...RATES.find((rate) => String(rate.id) === id)!, ratePeriods: PERIODS })
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows every floating rate and requests no periods', async () => {
    await create();
    expect(texts('.rates-name')).toEqual([
      'prime rate',
      'Agriculture',
      'Old Housing'
    ]);
    expect(texts('.rates-badge-base')).toHaveLength(1);
    expect(getFloatingRate).not.toHaveBeenCalled();
  });

  it('shows a message when there are no floating rates', async () => {
    await create(null);
    expect(texts('.rates-message p')).toEqual(['labels.text.No data found']);
  });

  it.each<[
      string,
      number[]
    ]>([
    [
      'name',
      [
        2,
        3,
        1
      ]
    ],
    [
      'isBaseLendingRate',
      [
        2,
        3,
        1
      ]
    ],
    [
      'createdBy',
      [
        2,
        1,
        3
      ]
    ],
    [
      'createdOn',
      [
        3,
        1,
        2
      ]
    ],
    [
      'isActive',
      [
        3,
        1,
        2
      ]
    ]
  ])('sorts by %s', async (column, expected) => {
    await create();
    component.sort.active = column;
    component.sort.direction = 'asc';
    const sorted = component.dataSource.sortData([...component.dataSource.data], component.sort);
    expect(sorted.map(({ id }) => id)).toEqual(expected);
  });

  it('searches and filters by status, then clears both', async () => {
    await create();
    jest.useFakeTimers();
    component.searchControl.setValue('MIFOS');
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
    expect(component.statusCounts()).toEqual({ ALL: 2, ACTIVE: 1, INACTIVE: 1 });

    component.statusControl.setValue('INACTIVE');
    harness.detectChanges();
    expect(texts('.rates-name')).toEqual(['Old Housing']);

    component.searchControl.setValue('missing');
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
    element().querySelector<HTMLElement>('.rates-message button')!.click();
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
    expect(component.hasFilters).toBe(false);
    expect(rows()).toHaveLength(3);
  });

  it('shows every status again when the selected chip is cleared', async () => {
    await create();
    component.statusControl.setValue('INACTIVE');
    component.statusControl.setValue(null as never);
    harness.detectChanges();
    expect(component.statusControl.value).toBe('ALL');
    expect(rows()).toHaveLength(3);
  });

  it('shows the current rate and the periods of the clicked rate, and closes on a second click', async () => {
    await create();
    clickRow(0);
    expect(getFloatingRate.mock.calls).toEqual([['1']]);
    expect(texts('.rates-current-value')).toEqual(['10.5%']);
    expect(texts('.rates-period-date')).toEqual([
      '01 March 2026',
      '10 January 2026',
      '01 January 2025'
    ]);
    expect(texts('.rates-period-current .rates-period-rate')).toEqual(['10.5%']);

    clickRow(0);
    expect(element().querySelector('.rates-detail')).toBeNull();
  });

  it('hides the details while the filters hide the selected rate', async () => {
    await create();
    clickRow(0);
    component.statusControl.setValue('INACTIVE');
    harness.detectChanges();
    expect(element().querySelector('.rates-detail')).toBeNull();

    component.statusControl.setValue('ACTIVE');
    harness.detectChanges();
    expect(texts('.rates-detail-title')).toEqual(['prime rate']);
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('updates the current rate at midnight when the business date is the day of the computer', async () => {
    jest.useFakeTimers({ now: new Date(2026, 1, 28, 23, 59), advanceTimers: true });
    await create();
    // As SettingsService does without a configured business date: no signal announces the new day.
    Object.defineProperty(TestBed.inject(SettingsService), 'businessDate', { get: () => new Date() });
    clickRow(0);
    expect(texts('.rates-current-value')).toEqual(['10.5%']);

    jest.advanceTimersByTime(2 * 60 * 1000);
    harness.detectChanges();
    expect(texts('.rates-current-value')).toEqual(['11.25%']);
  });

  it('marks a differential rate', async () => {
    getFloatingRate.mockReturnValue(
      of({
        ...RATES[1],
        ratePeriods: [period('2026-01-01', 2, { isDifferentialToBaseLendingRate: true })]
      })
    );
    await create();
    clickRow(1);
    expect(texts('.rates-current-value')).toEqual(['+2%']);
    expect(texts('.rates-current .rates-secondary')).toEqual(['labels.inputs.Differential Rate']);
  });

  it('ignores the response of a rate that is no longer selected', async () => {
    const first = new Subject<FloatingRate>();
    getFloatingRate.mockReturnValueOnce(first);
    await create();
    clickRow(0);
    expect(element().querySelector('.rates-detail mat-progress-bar')).not.toBeNull();
    clickRow(1);
    first.next({ ...RATES[0], ratePeriods: [period('2026-01-01', 99)] });
    harness.detectChanges();
    expect(texts('.rates-detail-title')).toEqual(['Agriculture']);
    expect(texts('.rates-current-value')).toEqual(['10.5%']);
  });

  it('offers to try again when the periods fail to load', async () => {
    getFloatingRate.mockReturnValueOnce(throwError(() => new Error('failed')));
    await create();
    clickRow(0);
    element().querySelector<HTMLElement>('.rates-detail [role="alert"] button')!.click();
    harness.detectChanges();
    expect(texts('.rates-current-value')).toEqual(['10.5%']);
  });

  it('opens the editor from a row without opening the details', async () => {
    await create();
    element().querySelector<HTMLElement>('.rates-row button')!.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/floating-rates/1/edit');
    expect(getFloatingRate).not.toHaveBeenCalled();
  });

  it('hides create and edit without the permissions', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_FLOATINGRATE'];
    await create();
    clickRow(0);
    expect(element().querySelector('.rates-summary button')).toBeNull();
    expect(element().querySelector('.rates-row button')).toBeNull();
    expect(element().querySelectorAll('.rates-detail-actions button')).toHaveLength(1);
  });
});

describe('floating rate periods', () => {
  const today = dayNumber('2026-01-10')!;

  it('has no current period before the first one starts', () => {
    expect(timePeriods([period('2026-02-01', 5)], today).map(({ timing }) => timing)).toEqual(['UPCOMING']);
  });

  it('accepts dates as arrays and missing periods', () => {
    const periods = timePeriods(
      [{ fromDate: [
            2026,
            1,
            10
          ], interestRate: 5 }],
      today
    );
    expect(periods.map(({ timing }) => timing)).toEqual(['CURRENT']);
    expect(timePeriods(null, today)).toEqual([]);
  });

  it('adds no plus sign to a negative differential', () => {
    const differential = { isDifferentialToBaseLendingRate: true };
    const periods = timePeriods(
      [
        period('2026-01-01', -1, differential),
        period('2025-01-01', 1, differential)
      ],
      today
    );
    expect(periods.map(({ sign }) => sign)).toEqual([
      '',
      '+'
    ]);
  });
});
