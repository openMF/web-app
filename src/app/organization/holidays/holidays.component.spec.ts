/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { DatePipe } from '@angular/common';
import { Observable, Subject, of, throwError } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../organization.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { Holiday, HolidayOffice, dayNumber, durationOf, isoDate, timingOf } from './holiday-presentation';
import { DAY_CHECK_MS, HolidaysComponent, SEARCH_DEBOUNCE_MS } from './holidays.component';

const ACTIVE = { id: 300, value: 'Active' };
const PENDING = { id: 100, value: 'Pending for activation' };

const holiday = (id: number, name: string, from: string, to: string, other: Partial<Holiday> = {}): Holiday => ({
  id,
  name,
  fromDate: from.split('-').map(Number),
  toDate: to.split('-').map(Number),
  reschedulingType: 1,
  status: ACTIVE,
  ...other
});

/** The business date of the tests is 10 January 2026. */
const HOLIDAYS: Holiday[] = [
  holiday(1, 'Winter Break', '2026-12-01', '2026-12-03', {
    reschedulingType: 2,
    repaymentsRescheduledTo: [
      2026,
      12,
      4
    ]
  }),
  holiday(2, 'founder Day', '2026-01-15', '2026-01-16', {
    reschedulingType: 2,
    repaymentsRescheduledTo: [
      2026,
      1,
      17
    ],
    status: PENDING
  }),
  holiday(3, 'Annual Day', '2026-01-09', '2026-01-10', { description: 'Closed in the afternoon' }),
  holiday(4, 'New Year', '2026-01-01', '2026-01-01'),
  holiday(5, 'Removed', '2026-02-01', '2026-02-02', { status: { id: 600, value: 'Deleted' } })
];

const OFFICES: HolidayOffice[] = [
  { id: 18, name: 'Branch', hierarchy: '.18.' },
  { id: 22, name: 'Sub-branch', hierarchy: '.18.22.' },
  { id: 1, name: 'Head Office', hierarchy: '.' }
];

describe('HolidaysComponent', () => {
  let component: HolidaysComponent;
  let harness: RouterTestingHarness;
  let permissions: string[];
  let settings: { dateFormat: string; language: { code: string }; businessDate: Date };
  const rbacEnabled = environment.productionModeEnableRBAC;
  const getHolidays = jest.fn<(officeId: string) => Observable<Holiday[]>>();

  const create = async (offices: HolidayOffice[] = OFFICES) => {
    await TestBed.configureTestingModule({
      imports: [
        HolidaysComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([
          { path: 'holidays', component: HolidaysComponent, data: { offices } },
          { path: '**', children: [] }
        ]),
        { provide: OrganizationService, useValue: { getHolidays } },
        { provide: SettingsService, useValue: settings },
        { provide: ConfigurationWizardService, useValue: { showHolidayPage: false, showHolidayFilter: false } },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        status: { Active: 'Active', Pending: 'Pending' },
        inputs: { 'Next Repayment Date': 'Next Repayment Date' }
      }
    });
    translate.use('en');

    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/holidays', HolidaysComponent);
    harness.detectChanges();
  };

  const element = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const shownIds = () => component.dataSource.filteredData.map((row) => row.holiday.id);
  const renderedNames = () =>
    Array.from(element().querySelectorAll('.holidays-name'), (link) => link.textContent?.trim());
  const search = (text: string) => {
    component.searchControl.setValue(text);
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    settings = { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, businessDate: new Date(2026, 0, 10) };
    getHolidays.mockReset();
    getHolidays.mockReturnValue(of(HOLIDAYS));
  });

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('opens with the holidays of the highest office, without the deleted ones', async () => {
    await create();
    expect(component.officeControl.value).toBe(1);
    expect(getHolidays.mock.calls).toEqual([['1']]);
    expect(component.holidays().map(({ id }) => id)).toEqual([
      1,
      2,
      3,
      4
    ]);
  });

  it('requests nothing when the user can see no office', async () => {
    await create([]);
    expect(component.officeControl.value).toBeNull();
    expect(getHolidays).not.toHaveBeenCalled();
  });

  it('indents each office below the highest one', async () => {
    await create(OFFICES.slice(0, 2));
    expect(component.officeControl.value).toBe(18);
    expect(component.offices().map(({ depth }) => depth)).toEqual([
      0,
      1
    ]);
  });

  it('shows the latest holidays first', async () => {
    await create();
    expect(renderedNames()).toEqual([
      'Winter Break',
      'founder Day',
      'Annual Day',
      'New Year'
    ]);
  });

  it.each<[
      string,
      number[]
    ]>([
    [
      'name',
      [
        3,
        2,
        4,
        1
      ]
    ],
    [
      'fromDate',
      [
        4,
        3,
        2,
        1
      ]
    ],
    [
      'toDate',
      [
        4,
        3,
        2,
        1
      ]
    ],
    [
      'duration',
      [
        4,
        2,
        3,
        1
      ]
    ],
    [
      'repaymentsRescheduledTo',
      [
        2,
        1,
        3,
        4
      ]
    ],
    [
      'status',
      [
        1,
        3,
        4,
        2
      ]
    ]
  ])('sorts by %s', async (column, expected) => {
    await create();
    component.sort.active = column;
    component.sort.direction = 'asc';
    const sorted = component.dataSource.sortData([...component.dataSource.data], component.sort);
    expect(sorted.map((row) => row.holiday.id)).toEqual(expected);
  });

  it('searches the name, description, dates, rescheduling and status', async () => {
    await create();
    jest.useFakeTimers();
    const cases: [
      string,
      number[]
    ][] = [
      [
        'FOUNDER',
        [2]
      ],
      [
        'afternoon',
        [3]
      ],
      [
        'january 15',
        [2]
      ],
      [
        '2026-12-04',
        [1]
      ],
      [
        'next repayment',
        [
          3,
          4
        ]
      ],
      [
        'pending',
        [2]
      ],
      [
        'nothing',
        []
      ]
    ];
    cases.forEach(
      ([
        text,
        expected
      ]) => {
        search(text);
        expect(shownIds()).toEqual(expected);
      }
    );
  });

  it('finds ISO dates when the language writes digits in its own script', async () => {
    settings.language = { code: 'ne' };
    await create();
    jest.useFakeTimers();
    search('2026-12-04');
    expect(shownIds()).toEqual([1]);
    search('२०२६');
    expect(shownIds()).toHaveLength(4);
  });

  it('updates the timing of the holidays when a new day starts', async () => {
    jest.useFakeTimers({ now: new Date(2026, 0, 10, 23, 59, 30) });
    Object.defineProperty(settings, 'businessDate', { get: () => new Date() });
    await create();
    expect(component.timingCounts().get('ONGOING')).toBe(1);

    jest.advanceTimersByTime(DAY_CHECK_MS);
    harness.detectChanges();
    expect(Object.fromEntries(component.timingCounts())).toEqual({ ALL: 4, UPCOMING: 2, COMPLETED: 2 });
  });

  it('keeps the page of the table while the day stays the same', async () => {
    jest.useFakeTimers({ now: new Date(2026, 0, 10, 12) });
    await create();
    const rows = component.dataSource.data;
    jest.advanceTimersByTime(DAY_CHECK_MS);
    harness.detectChanges();
    expect(component.dataSource.data).toBe(rows);
  });

  it('filters by timing and status, and counts what each filter would show', async () => {
    await create();
    expect(Object.fromEntries(component.timingCounts())).toEqual({ ALL: 4, UPCOMING: 2, ONGOING: 1, COMPLETED: 1 });

    component.timingControl.setValue('UPCOMING');
    harness.detectChanges();
    expect(shownIds()).toEqual([
      1,
      2
    ]);
    expect(Object.fromEntries(component.statusCounts())).toEqual({ ALL: 2, ACTIVE: 1, PENDING: 1 });

    component.statusControl.setValue('PENDING');
    harness.detectChanges();
    expect(shownIds()).toEqual([2]);
  });

  it('selects All again when the selected chip is clicked', async () => {
    await create();
    component.timingControl.setValue('ONGOING');
    component.timingControl.setValue(null as never);
    harness.detectChanges();
    expect(component.timingControl.value).toBe('ALL');
    expect(shownIds()).toHaveLength(4);
  });

  it('offers to clear the filters when nothing matches', async () => {
    await create();
    component.timingControl.setValue('COMPLETED');
    component.statusControl.setValue('PENDING');
    harness.detectChanges();
    const button = element().querySelector<HTMLButtonElement>('.holidays-message button');
    button?.click();
    harness.detectChanges();
    expect(component.hasFilters).toBe(false);
    expect(shownIds()).toHaveLength(4);
  });

  it('keeps the filters when the office changes', async () => {
    await create();
    component.statusControl.setValue('PENDING');
    component.officeControl.setValue(18);
    harness.detectChanges();
    expect(getHolidays).toHaveBeenLastCalledWith('18');
    expect(shownIds()).toEqual([2]);
  });

  it('ignores a late response for an office that is no longer selected', async () => {
    await create();
    const first = new Subject<Holiday[]>();
    const second = new Subject<Holiday[]>();
    getHolidays.mockReturnValueOnce(first).mockReturnValueOnce(second);

    component.officeControl.setValue(18);
    component.officeControl.setValue(22);
    expect(component.loading()).toBe(true);
    second.next([HOLIDAYS[1]]);
    first.next([HOLIDAYS[0]]);

    expect(component.loading()).toBe(false);
    expect(component.holidays().map(({ id }) => id)).toEqual([2]);
  });

  it('hides the counts of the previous office while the new one loads', async () => {
    await create();
    const counts = () =>
      Array.from(element().querySelectorAll('.holidays-summary-count strong, .holidays-chip-count'), (count) =>
        count.textContent?.trim()
      );
    const response = new Subject<Holiday[]>();
    getHolidays.mockReturnValueOnce(response);

    component.officeControl.setValue(18);
    harness.detectChanges();
    expect(new Set(counts())).toEqual(new Set(['–']));

    response.next([HOLIDAYS[1]]);
    harness.detectChanges();
    expect(counts()).toEqual([
      '1',
      '1',
      '1',
      '0',
      '0',
      '1',
      '0',
      '1'
    ]);
  });

  it('offers to try again when the holidays do not load', async () => {
    getHolidays.mockReturnValueOnce(throwError(() => new Error('500')));
    await create();
    expect(element().querySelector('[role="alert"]')).not.toBeNull();

    element().querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    harness.detectChanges();
    expect(element().querySelector('[role="alert"]')).toBeNull();
    expect(shownIds()).toHaveLength(4);
  });

  it('shows the details of a holiday when its row is clicked, and hides them on a second click', async () => {
    await create();
    const row = element().querySelector<HTMLElement>('.holidays-row');
    const panel = () => element().querySelector('.holidays-detail');
    expect(panel()).toBeNull();

    row?.click();
    harness.detectChanges();
    expect(panel()?.querySelector('h3')?.textContent).toBe('Winter Break');
    expect(panel()?.textContent).toContain('04 December 2026');
    expect(row?.getAttribute('aria-selected')).toBe('true');
    // The same row stays in the page, so it keeps the keyboard focus.
    expect(row?.isConnected).toBe(true);

    row?.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
  });

  it('opens the page and the edit form of a holiday from its details', async () => {
    await create();
    component.toggleDetails(1);
    harness.detectChanges();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    element()
      .querySelectorAll<HTMLButtonElement>('.holidays-detail-actions button')
      .forEach((button) => button.click());
    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/holidays/1',
      '/holidays/1/edit'
    ]);
  });

  it('opens the edit form from the row without showing the details', async () => {
    await create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    element().querySelector<HTMLButtonElement>('.holidays-actions-cell button')?.click();
    expect(String(navigate.mock.calls[0][0])).toBe('/holidays/1/edit');
    expect(component.selectedId()).toBeNull();
  });

  it('closes the details when the office changes', async () => {
    await create();
    component.toggleDetails(1);
    component.officeControl.setValue(18);
    expect(component.selectedId()).toBeNull();
  });

  it('hides the create and edit buttons without the permissions', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_HOLIDAY'];
    await create();
    expect(element().querySelector('.holidays-actions-cell button')).toBeNull();
    expect(element().querySelector('.holidays-summary button')).toBeNull();
  });

  it('shows holidays with missing fields', async () => {
    getHolidays.mockReturnValue(of([{ id: 9 } as Holiday]));
    await create();
    expect(shownIds()).toEqual([9]);
    expect(component.dataSource.data[0]).toMatchObject({ timing: null, status: null, duration: 0, fromDate: '' });
  });
});

describe('holiday dates', () => {
  it('reads dates from Fineract and from the settings the same way', () => {
    expect(
      dayNumber([
        2026,
        1,
        10
      ])
    ).toBe(dayNumber('2026-01-10'));
    expect(dayNumber(new Date(2026, 0, 10, 23, 59))).toBe(dayNumber('2026-01-10'));
    expect(dayNumber('not a date')).toBeNull();
    expect(dayNumber(null)).toBeNull();
  });

  it('writes dates from Fineract as ISO dates', () => {
    expect(
      isoDate([
        2026,
        1,
        5
      ])
    ).toBe('2026-01-05');
    expect(isoDate('2026-01-05')).toBe('2026-01-05');
    expect(isoDate(null)).toBe('');
  });

  it('counts the first and the last day', () => {
    expect(durationOf(holiday(1, '', '2026-02-27', '2026-03-01'))).toBe(3);
    expect(durationOf(holiday(1, '', '2026-02-27', '2026-02-27'))).toBe(1);
  });

  it('is ongoing from the first to the last day', () => {
    const days = holiday(1, '', '2026-01-10', '2026-01-12');
    expect(
      [
        '2026-01-09',
        '2026-01-10',
        '2026-01-12',
        '2026-01-13'
      ].map((today) => timingOf(days, dayNumber(today) as number))
    ).toEqual([
      'UPCOMING',
      'ONGOING',
      'ONGOING',
      'COMPLETED'
    ]);
  });
});
