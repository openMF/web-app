/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe, Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../environments/environment';
import { NavigationComponent } from './navigation.component';
import { NavigationService } from './navigation.service';

const ACTIVE = { id: 300, code: 'groupingStatusType.active', value: 'Active' };
const OFFICES = [
  { id: 1, name: 'Head Office', hierarchy: '.' },
  { id: 2, name: 'Branch', hierarchy: '.2.', parentName: 'Head Office' }
];

describe('NavigationComponent', () => {
  let harness: RouterTestingHarness;
  let service: Record<string, jest.Mock>;
  let permissions: string[];

  const page = () => harness.routeNativeElement;
  const columns = () => Array.from(page().querySelectorAll<HTMLElement>('mifosx-navigation-column'));
  const rows = (column: number) =>
    Array.from(columns()[column].querySelectorAll('.column-row-name'), (row) => row.textContent.trim());
  const rowButton = (column: number, name: string) =>
    Array.from(columns()[column].querySelectorAll<HTMLElement>('.column-row')).find((row) =>
      row.textContent.includes(name)
    );
  const detailsTitle = () => page().querySelector('.details-name')?.textContent.trim();
  const address = () => decodeURIComponent(TestBed.inject(Location).path());

  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const click = async (element: HTMLElement) => {
    element.click();
    await settle();
  };
  const visit = async (url: string) => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await settle();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    service = {
      getEmployees: jest.fn(() => of([{ id: 3, displayName: 'Alice', isActive: true, isLoanOfficer: true }])),
      getCenters: jest.fn(() =>
        of([
          { id: 4, name: 'Birch', status: ACTIVE, staffId: 3 },
          { id: 5, name: 'Cedar', status: ACTIVE }
        ])
      ),
      getGroupsWithoutCenter: jest.fn(() => of([{ id: 6, name: 'Lone Group', status: ACTIVE }])),
      getClientsWithoutGroup: jest.fn((_office: number, offset: number) =>
        of({
          totalFilteredRecords: 2,
          pageItems: offset ? [{ id: 11, displayName: 'Second' }] : [{ id: 10, displayName: 'First' }]
        })
      ),
      getCenter: jest.fn(() =>
        of({
          id: 4,
          name: 'Birch',
          status: ACTIVE,
          groupMembers: [{ id: 7, name: 'Members', status: ACTIVE }],
          collectionMeetingCalendar: { nextTenRecurringDates: [[
                2026,
                12,
                31
              ]], humanReadable: 'Weekly' }
        })
      ),
      getCenterAccounts: jest.fn(() => of({})),
      getCenterSummary: jest.fn(() => of([{ activeClients: 12, overdueClientLoans: 3 }])),
      getGroup: jest.fn(() => of({ id: 7, name: 'Members', clientMembers: [{ id: 8, displayName: 'Asha' }] })),
      getGroupAccounts: jest.fn(() => of({})),
      getClient: jest.fn((id: number) => of({ id, displayName: 'Asha', mobileNo: '555' })),
      getClientAccounts: jest.fn(() => of({}))
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNoopAnimations(),
        provideRouter([{ path: 'navigation', component: NavigationComponent, resolve: { offices: () => OFFICES } }]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: NavigationService, useValue: service },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', decimals: '2', language: { name: 'English', code: 'en' } }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
  });

  it('starts with the offices only', async () => {
    await visit('/navigation');

    expect(columns()).toHaveLength(1);
    expect(rows(0)).toEqual([
      'Head Office',
      'Branch'
    ]);
    expect(detailsTitle()).toBeUndefined();
  });

  it('opens the next list and the details of each row, down to a client', async () => {
    await visit('/navigation');

    await click(rowButton(0, 'Head Office'));
    expect(rows(1)).toEqual([
      'Alice',
      'clientApproval.withoutStaff',
      'navigationExplorer.clientsWithoutGroup'
    ]);

    await click(rowButton(1, 'Alice'));
    expect(service.getCenters).toHaveBeenCalledWith({ staffId: 3 });
    await click(rowButton(2, 'Birch'));
    expect(rows(3)).toEqual(['Members']);
    // The old page did not ask Fineract for the meeting.
    expect(page().querySelector('.details-facts').textContent).toContain('31 December 2026');
    expect(page().querySelector('.details-tile-alert dd').textContent).toBe('3');

    await click(rowButton(3, 'Members'));
    await click(rowButton(4, 'Asha'));
    expect(columns()).toHaveLength(5);
    expect(detailsTitle()).toBe('Asha');
    expect(address()).toBe('/navigation?path=office-1,staff-3,center-4,group-7,client-8');
  });

  it('shows the centers and groups that have no staff member', async () => {
    await visit('/navigation?path=office-1,unassigned-1');

    expect(service.getCenters).toHaveBeenCalledWith({ officeId: 1 });
    expect(rows(2)).toEqual([
      'Cedar',
      'Lone Group'
    ]);
  });

  it('loads the clients without a group in pages', async () => {
    await visit('/navigation?path=office-1,ungrouped-1');
    expect(rows(2)).toEqual(['First']);

    await click(columns()[2].querySelector('.column-more'));
    expect(service.getClientsWithoutGroup).toHaveBeenLastCalledWith(1, 1, 100, '');
    expect(rows(2)).toEqual([
      'First',
      'Second'
    ]);
    expect(columns()[2].querySelector('.column-more')).toBeNull();
  });

  it('opens a client of the address that is not on the loaded page', async () => {
    await visit('/navigation?path=office-1,ungrouped-1,client-99');

    expect(service.getClient).toHaveBeenCalledWith(99);
    expect(detailsTitle()).toBe('Asha');
  });

  it('only loads what is new when the address changes', async () => {
    await visit('/navigation?path=office-1,staff-3,center-4');
    await click(rowButton(1, 'Alice'));

    expect(columns()).toHaveLength(3);
    expect(detailsTitle()).toBe('Alice');
    expect(service.getEmployees).toHaveBeenCalledTimes(1);
    expect(service.getCenters).toHaveBeenCalledTimes(1);
  });

  it('stops at a row that is not in its list', async () => {
    await visit('/navigation?path=office-1,staff-99,center-4');

    expect(detailsTitle()).toBe('Head Office');
    expect(service.getCenter).not.toHaveBeenCalled();
  });

  it('offers to retry a list that failed', async () => {
    service['getEmployees'].mockReturnValueOnce(throwError(() => new Error('offline')));
    await visit('/navigation?path=office-1');
    expect(columns()).toHaveLength(1);

    await click(page().querySelector('.navigation-waiting button'));
    expect(rows(1)).toContain('Alice');
  });

  it('retries all the rows of the address, not only the ones that are open', async () => {
    service['getEmployees'].mockReturnValueOnce(throwError(() => new Error('offline')));
    await visit('/navigation?path=office-1,staff-3');
    expect(detailsTitle()).toBe('Head Office');

    await click(page().querySelector('.navigation-waiting button'));
    expect(detailsTitle()).toBe('Alice');
    expect(rows(2)).toContain('Birch');
  });

  describe('searching the clients without a group', () => {
    const search = async (text: string) => {
      const input = columns()[2].querySelector('input');
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await new Promise((resolve) => setTimeout(resolve, 350));
      await settle();
    };

    it('offers to retry a search that failed, without the rows of the previous one', async () => {
      await visit('/navigation?path=office-1,ungrouped-1');
      service['getClientsWithoutGroup'].mockReturnValueOnce(throwError(() => new Error('offline')));
      await search('asha');
      expect(rows(2)).toEqual([]);
      expect(columns()[2].querySelector('.column-empty')).toBeNull();

      await click(columns()[2].querySelector('.column-failed button'));
      expect(service['getClientsWithoutGroup']).toHaveBeenLastCalledWith(1, 0, 100, 'asha');
      expect(rows(2)).toEqual(['First']);
      expect(columns()[2].querySelector('.column-failed')).toBeNull();
    });

    it('keeps the rows when the next page failed, and retries that page', async () => {
      await visit('/navigation?path=office-1,ungrouped-1');
      service['getClientsWithoutGroup'].mockReturnValueOnce(throwError(() => new Error('offline')));
      await click(columns()[2].querySelector('.column-more'));
      expect(rows(2)).toEqual(['First']);
      expect(columns()[2].querySelector('.column-more')).toBeNull();

      await click(columns()[2].querySelector('.column-failed button'));
      expect(service['getClientsWithoutGroup']).toHaveBeenLastCalledWith(1, 1, 100, '');
      expect(rows(2)).toEqual([
        'First',
        'Second'
      ]);
    });

    it('leaves a search that was still loading out of the list that is opened again', async () => {
      await visit('/navigation?path=office-1,ungrouped-1');
      const late = new Subject<any>();
      service['getClientsWithoutGroup'].mockReturnValueOnce(late);
      await search('old');

      await click(rowButton(1, 'Alice'));
      await click(rowButton(1, 'navigationExplorer.clientsWithoutGroup'));
      late.next({ totalFilteredRecords: 1, pageItems: [{ id: 12, displayName: 'Old result' }] });
      await settle();
      expect(rows(2)).toEqual(['First']);
    });

    it('still shows a search that ends after one of the clients is opened', async () => {
      await visit('/navigation?path=office-1,ungrouped-1');
      const late = new Subject<any>();
      service['getClientsWithoutGroup'].mockReturnValueOnce(late);
      await search('new');

      await click(rowButton(2, 'First'));
      late.next({ totalFilteredRecords: 1, pageItems: [{ id: 12, displayName: 'New result' }] });
      await settle();
      expect(rows(2)).toEqual(['New result']);
    });
  });

  it('moves between the lists with the arrow keys', async () => {
    await visit('/navigation');
    const press = async (key: string) => {
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    document.body.appendChild(harness.fixture.nativeElement);
    rowButton(0, 'Head Office').focus();

    await press('ArrowDown');
    expect(document.activeElement).toBe(rowButton(0, 'Branch'));
    await press('ArrowRight');
    expect(document.activeElement).toBe(rowButton(1, 'Alice'));
    await press('ArrowLeft');
    expect(document.activeElement).toBe(rowButton(0, 'Branch'));
  });

  it('leaves out what the user has no permission for', async () => {
    const { productionModeEnableRBAC } = environment;
    environment.productionModeEnableRBAC = true;
    permissions = [
      'READ_OFFICE',
      'READ_CLIENT'
    ];
    await visit('/navigation?path=office-1');
    environment.productionModeEnableRBAC = productionModeEnableRBAC;

    expect(service.getEmployees).not.toHaveBeenCalled();
    expect(rows(1)).toEqual(['navigationExplorer.clientsWithoutGroup']);
  });
});
