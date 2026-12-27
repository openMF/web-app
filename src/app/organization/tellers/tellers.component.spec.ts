/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Observable, Subject, of, throwError } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../organization.service';
import { Cashier, Teller, dayNumber, isoDate, outsidePeriodOf, statusOf } from './teller-presentation';
import { SEARCH_DEBOUNCE_MS, TellersComponent } from './tellers.component';

/** The business date of the tests is 10 January 2026. */
const TELLERS: Teller[] = [
  {
    id: 1,
    officeName: 'Head Office',
    name: 'Teller B',
    status: 'ACTIVE',
    startDate: [
      2025,
      10,
      5
    ]
  },
  {
    id: 2,
    officeName: 'branch A',
    name: 'alpha Teller',
    description: 'Front desk',
    status: 'INACTIVE',
    startDate: [
      2025,
      2,
      15
    ],
    endDate: [
      2026,
      1,
      9
    ]
  },
  {
    id: 3,
    officeName: 'Central Branch',
    name: 'Teller C',
    status: 'ACTIVE',
    startDate: '2026-02-01',
    endDate: '2026-12-31'
  }
];

const CASHIERS: Cashier[] = [
  { id: 7, staffName: 'Doe, Jane', startDate: '2025-10-06', endDate: '2025-10-31', isFullDay: true },
  { id: 8, staffName: 'Roe, Sam', startDate: '2025-11-01', endDate: '2025-11-30', isFullDay: false }
];

type CashiersResponse = { cashiers?: Cashier[] };

describe('TellersComponent', () => {
  let component: TellersComponent;
  let harness: RouterTestingHarness;
  let permissions: string[];
  const rbacEnabled = environment.productionModeEnableRBAC;
  const getCashiers = jest.fn<(tellerId: string) => Observable<CashiersResponse>>();

  const create = async (tellers: Teller[] | null = TELLERS) => {
    await TestBed.configureTestingModule({
      imports: [
        TellersComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([
          { path: 'tellers', component: TellersComponent, data: { tellers } },
          { path: '**', children: [] }
        ]),
        { provide: OrganizationService, useValue: { getCashiers } },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' },
            businessDate: new Date(2026, 0, 10)
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        inputs: { Active: 'Active', Expired: 'Expired' },
        catalogs: { Inactive: 'Inactive' },
        text: { Upcoming: 'Upcoming' }
      }
    });
    translate.setTranslation('ko', {
      labels: { inputs: { Active: '활동적인' }, catalogs: { Inactive: '비활성' } }
    });
    translate.use('en');

    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/tellers', TellersComponent);
    harness.detectChanges();
  };

  const element = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const panel = () => element().querySelector<HTMLElement>('.tellers-detail');
  const shownIds = () => component.dataSource.filteredData.map((row) => row.teller.id);
  const renderedNames = () =>
    Array.from(element().querySelectorAll('.tellers-name')).map((name) => name.textContent?.trim());
  const search = (text: string) => {
    component.searchControl.setValue(text);
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
  };
  const sortBy = (column: string) => {
    component.sort.active = column;
    component.sort.direction = 'asc';
    return component.dataSource
      .sortData([...component.dataSource.data], component.sort)
      .map((row) => row.teller.id)
      .join();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    getCashiers.mockReset();
    getCashiers.mockReturnValue(of({ cashiers: CASHIERS }));
  });

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows the tellers by name', async () => {
    await create();
    expect(renderedNames()).toEqual([
      'alpha Teller',
      'Teller B',
      'Teller C'
    ]);
    expect(getCashiers).not.toHaveBeenCalled();
  });

  it('shows a message when there are no tellers', async () => {
    await create(null);
    expect(element().querySelector('.tellers-message')).not.toBeNull();
    expect(element().querySelector('.tellers-message button')).toBeNull();
  });

  it.each([
    [
      'name',
      '2,1,3'
    ],
    [
      'officeName',
      '2,3,1'
    ],
    [
      'startDate',
      '2,1,3'
    ],
    [
      'endDate',
      '2,3,1'
    ],
    [
      'status',
      '1,3,2'
    ]
  ])('sorts by %s', async (column, expected) => {
    await create();
    expect(sortBy(column)).toBe(expected);
  });

  it.each([
    [
      'ALPHA teller',
      '2'
    ],
    [
      'front desk',
      '2'
    ],
    [
      'central',
      '3'
    ],
    [
      '15 february 2025',
      '2'
    ],
    [
      '2026-12-31',
      '3'
    ],
    [
      'inactive',
      '2'
    ],
    [
      'expired',
      '2'
    ],
    [
      'upcoming',
      '3'
    ],
    [
      'nothing',
      ''
    ]
  ])('searches for "%s"', async (text, expected) => {
    await create();
    jest.useFakeTimers();
    search(text);
    expect(shownIds().join()).toBe(expected);
  });

  it('searches for an ISO date in a language that writes digits in its own script', async () => {
    await create();
    jest.useFakeTimers();
    Object.assign(TestBed.inject(SettingsService), { language: { code: 'ne-NE' } });
    TestBed.inject(TranslateService).use('ne-NE');
    harness.detectChanges();
    expect(element().textContent).toContain('२०२६');

    search('2026-12-31');
    expect(shownIds()).toEqual([3]);
  });

  it('filters by status and branch, and counts what each status would show', async () => {
    await create();
    expect(Object.fromEntries(component.statusCounts())).toEqual({ ALL: 3, ACTIVE: 2, INACTIVE: 1 });

    component.statusControl.setValue('ACTIVE');
    harness.detectChanges();
    expect(shownIds()).toEqual([
      1,
      3
    ]);

    component.branchControl.setValue('Central Branch');
    harness.detectChanges();
    expect(shownIds()).toEqual([3]);
    expect(Object.fromEntries(component.statusCounts())).toEqual({ ALL: 1, ACTIVE: 1 });
  });

  it('lists each branch once', async () => {
    await create([
      ...TELLERS,
      { ...TELLERS[0], id: 4 },
      { id: 5, name: 'No branch' }
    ]);
    expect(component.branches()).toEqual([
      'branch A',
      'Central Branch',
      'Head Office'
    ]);
  });

  it('offers the other statuses only when a teller has them', async () => {
    await create([
      ...TELLERS,
      { ...TELLERS[0], id: 4, status: 'CLOSED' }
    ]);
    expect(component.statuses()).toEqual([
      'ALL',
      'ACTIVE',
      'INACTIVE',
      'CLOSED'
    ]);
  });

  it('selects All again when the selected chip is clicked', async () => {
    await create();
    component.statusControl.setValue('INACTIVE');
    component.statusControl.setValue(null as never);
    harness.detectChanges();
    expect(component.statusControl.value).toBe('ALL');
    expect(shownIds()).toHaveLength(3);
  });

  it('offers to clear the filters when nothing matches', async () => {
    await create();
    component.branchControl.setValue('Head Office');
    component.statusControl.setValue('INACTIVE');
    harness.detectChanges();
    element().querySelector<HTMLButtonElement>('.tellers-message button')?.click();
    harness.detectChanges();
    expect(component.hasFilters).toBe(false);
    expect(shownIds()).toHaveLength(3);
  });

  it('translates, searches and sorts the statuses again when the language changes', async () => {
    await create();
    jest.useFakeTimers();
    TestBed.inject(TranslateService).use('ko');
    harness.detectChanges();
    expect(sortBy('status')).toBe('2,1,3');

    search('비활성');
    expect(shownIds()).toEqual([2]);
  });

  it('shows the details and cashiers of a teller when its row is clicked, and hides them on a second click', async () => {
    await create();
    const row = element().querySelector<HTMLElement>('.tellers-row');
    row?.click();
    harness.detectChanges();

    expect(getCashiers.mock.calls).toEqual([['2']]);
    expect(panel()?.querySelector('h3')?.textContent).toBe('alpha Teller');
    expect(panel()?.textContent).toContain('09 January 2026');
    expect(panel()?.textContent).toContain('Expired');
    expect(row?.getAttribute('aria-selected')).toBe('true');
    // The same row stays in the page, so it keeps the keyboard focus.
    expect(row?.isConnected).toBe(true);
    expect(
      Array.from((panel() as HTMLElement).querySelectorAll('a')).map((link) => [
        link.textContent?.trim(),
        link.getAttribute('href')
      ])
    ).toEqual([
      [
        'Doe, Jane',
        '/tellers/2/cashiers/7'
      ],
      [
        'Roe, Sam',
        '/tellers/2/cashiers/8'
      ]
    ]);

    row?.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
    expect(getCashiers).toHaveBeenCalledTimes(1);
  });

  it('moves the focus to the row of the teller when its details are closed', async () => {
    await create();
    const row = element().querySelector<HTMLElement>('.tellers-row');
    row?.click();
    harness.detectChanges();

    const close = panel()?.querySelector<HTMLButtonElement>('header button');
    close?.focus();
    close?.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
    expect(row?.isConnected).toBe(true);
    expect(document.activeElement).toBe(row);
  });

  it('moves the focus to the table when the row of the closed teller is not shown', async () => {
    await create();
    component.toggleDetails(1);
    component.statusControl.setValue('INACTIVE');
    harness.detectChanges();

    const close = panel()?.querySelector<HTMLButtonElement>('header button');
    close?.focus();
    close?.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(element().querySelector('.tellers-table'));
  });

  it('ignores late cashiers of a teller that is no longer selected', async () => {
    await create();
    const first = new Subject<CashiersResponse>();
    const second = new Subject<CashiersResponse>();
    getCashiers.mockReturnValueOnce(first).mockReturnValueOnce(second);

    component.toggleDetails(1);
    component.toggleDetails(2);
    expect(component.cashiersLoading()).toBe(true);
    second.next({ cashiers: [CASHIERS[1]] });
    first.next({ cashiers: [CASHIERS[0]] });

    expect(component.cashiersLoading()).toBe(false);
    expect(component.cashiers().map(({ id }) => id)).toEqual([8]);
  });

  it('offers to try again when the cashiers do not load', async () => {
    getCashiers.mockReturnValueOnce(throwError(() => new Error('500')));
    await create();
    component.toggleDetails(1);
    harness.detectChanges();

    panel()?.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    harness.detectChanges();
    expect(panel()?.querySelector('[role="alert"]')).toBeNull();
    expect(component.cashiers()).toHaveLength(2);
  });

  it('opens the pages of a teller from its row and details', async () => {
    await create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const clickAll = (selector: string) =>
      element()
        .querySelectorAll<HTMLButtonElement>(selector)
        .forEach((button) => button.click());

    clickAll('.tellers-row:first-child .tellers-actions-cell button');
    // The buttons of the row do not open its details.
    expect(component.selectedId()).toBeNull();

    component.toggleDetails(1);
    harness.detectChanges();
    clickAll('.tellers-detail-actions button');
    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/tellers/2/cashiers',
      '/tellers/2/edit',
      '/tellers/1',
      '/tellers/1/edit'
    ]);
  });

  it('hides the create and edit buttons without the permissions', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_TELLER'];
    await create();
    expect(element().querySelector('.tellers-summary button')).toBeNull();
    // Only the button to view the cashiers is left in each row.
    expect(element().querySelectorAll('.tellers-actions-cell button')).toHaveLength(3);
  });
});

describe('teller presentation', () => {
  it('counts an unknown status as inactive', () => {
    expect(statusOf({ id: 1, name: '', status: 'INVALID' })).toBe('INACTIVE');
    expect(statusOf({ id: 1, name: '' })).toBe('INACTIVE');
  });

  it('is in its period from the first to the last day', () => {
    const teller: Teller = { id: 1, name: '', startDate: '2026-01-10', endDate: '2026-01-12' };
    expect(
      [
        '2026-01-09',
        '2026-01-10',
        '2026-01-12',
        '2026-01-13'
      ].map((today) => outsidePeriodOf(teller, dayNumber(today) as number))
    ).toEqual([
      'UPCOMING',
      null,
      null,
      'EXPIRED'
    ]);
  });

  it('never expires without an end date', () => {
    expect(outsidePeriodOf({ id: 1, name: '', startDate: '2020-01-01' }, dayNumber('2026-01-10') as number)).toBeNull();
  });

  it('reads the date formats of Fineract the same way', () => {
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

  it('writes the dates of Fineract as ISO dates', () => {
    expect(
      isoDate([
        2026,
        1,
        5
      ])
    ).toBe('2026-01-05');
    expect(isoDate('2026-01-05')).toBe('2026-01-05');
    expect(isoDate('not a date')).toBe('');
    expect(isoDate(null)).toBe('');
  });
});
