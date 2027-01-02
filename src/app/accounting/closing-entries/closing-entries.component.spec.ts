/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { AccountingService } from '../accounting.service';
import { ClosingEntriesComponent } from './closing-entries.component';

const OFFICES = [
  { id: 1, name: 'Head Office', openingDate: [
      2020,
      1,
      1
    ] },
  { id: 2, name: 'East', parentId: 1, openingDate: [
      2025,
      3,
      1
    ] },
  { id: 3, name: 'West', parentId: 1, openingDate: [
      2025,
      7,
      1
    ] },
  { id: 4, name: 'Market', parentId: 2, openingDate: [
      2026,
      12,
      10
    ] }
];
const CLOSURES = [
  { id: 12, officeId: 1, closingDate: '2026-11-30', comments: 'November', createdByUsername: 'mifos' },
  { id: 11, officeId: 1, closingDate: '2026-10-31', createdByUsername: 'mifos' },
  { id: 10, officeId: 2, closingDate: '2026-09-30', createdByUsername: 'mifos' }
];

describe('ClosingEntriesComponent', () => {
  let fixture: ComponentFixture<ClosingEntriesComponent>;
  let page: HTMLElement;
  const accounting = {
    getOffices: jest.fn(),
    getAccountingClosures: jest.fn(),
    getJournalEntries: jest.fn(),
    updateAccountingClosure: jest.fn(),
    deleteAccountingClosure: jest.fn()
  };
  const openPopover = jest.fn();
  const businessDate = signal(new Date(2026, 11, 15));

  function create(permissions = ['ALL_FUNCTIONS'], wizard: Partial<ConfigurationWizardService> = {}) {
    TestBed.configureTestingModule({
      imports: [
        ClosingEntriesComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideRouter([]),
        { provide: AccountingService, useValue: accounting },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: PopoverService, useValue: { open: openPopover } },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            get businessDate() {
              return businessDate();
            }
          }
        }
      ]
    });
    fixture = TestBed.createComponent(ClosingEntriesComponent);
    fixture.detectChanges();
    page = fixture.nativeElement;
  }

  const text = (element: Element) => element.textContent.replace(/\s+/g, ' ').trim();
  const names = () => Array.from(page.querySelectorAll('tbody .calendar-office')).map(text);
  const dates = () => Array.from(page.querySelectorAll('tbody .calendar-date')).map(text);
  const chips = () => Array.from(page.querySelectorAll('mat-chip-option')).map(text);
  const button = (label: string, root: Element = page) =>
    Array.from(root.querySelectorAll('button')).find(
      (item) => text(item).includes(label) || item.getAttribute('aria-label') === label
    );
  const click = (element: HTMLElement) => {
    element.click();
    fixture.detectChanges();
  };
  const details = () => page.querySelector('mifosx-office-books');

  const { productionModeEnableRBAC } = environment;
  afterEach(() => (environment.productionModeEnableRBAC = productionModeEnableRBAC));

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    businessDate.set(new Date(2026, 11, 15));
    [
      ...Object.values(accounting),
      openPopover
    ].forEach((mock) => mock.mockReset());
    accounting.getOffices.mockReturnValue(of(OFFICES));
    accounting.getAccountingClosures.mockReturnValue(of(CLOSURES));
    accounting.getJournalEntries.mockReturnValue(of({ totalFilteredRecords: 1234 }));
  });

  it('shows how far each office is closed, compared with last month', () => {
    create();
    expect(names()).toEqual([
      'Head Office',
      'East',
      'Market',
      'West'
    ]);
    expect(dates()).toEqual([
      '30 November 2026',
      '30 September 2026',
      'closingCalendar.never',
      'closingCalendar.never'
    ]);
    expect(chips()).toEqual([
      'labels.buttons.All 4',
      'closingCalendar.closedThrough 1',
      'closingCalendar.behind 1',
      'closingCalendar.never 1',
      'closingCalendar.later 1'
    ]);
  });

  it('compares the offices with the month that is clicked', () => {
    create();
    click(button('Sep'));
    expect(button('Sep').getAttribute('aria-pressed')).toBe('true');
    expect(chips()[1]).toBe('closingCalendar.closedThrough 2');
  });

  it('filters by status and name', () => {
    create();
    fixture.componentInstance.status.set('never');
    fixture.detectChanges();
    expect(names()).toEqual(['West']);
    fixture.componentInstance.searchControl.setValue('head');
    fixture.detectChanges();
    expect(names()).toEqual([]);
    click(button('labels.buttons.Clear filters'));
    expect(names().length).toBe(4);
  });

  it('moves between the years that have something to show', () => {
    create();
    expect(button('labels.buttons.Next').disabled).toBe(true);
    for (let year = 2026; year > 2020; year--) {
      click(button('labels.buttons.Previous'));
    }
    expect(text(page.querySelector('.calendar-year'))).toBe('2020');
    expect(button('labels.buttons.Previous').disabled).toBe(true);
  });

  it('closes only the checked offices that are shown', () => {
    create();
    const open = jest
      .spyOn(fixture.debugElement.injector.get(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(true) } as any);
    fixture.componentInstance.checkAll(true);
    fixture.componentInstance.searchControl.setValue('st');
    fixture.detectChanges();
    click(button('closingCalendar.closeBooks'));
    expect(open.mock.calls[0][1].data).toMatchObject({ officeIds: [
        2,
        3
      ], through: new Date(2026, 10, 30) });
    expect(fixture.componentInstance.checked().size).toBe(0);
    expect(accounting.getAccountingClosures).toHaveBeenCalledTimes(2);
  });

  it('hides the actions from users without permission', () => {
    create([
      'READ_GLCLOSURE',
      'READ_OFFICE'
    ]);
    expect(page.querySelector('mat-checkbox')).toBeNull();
    expect(button('labels.buttons.Create Closure')).toBeUndefined();
    click(button('Head Office'));
    expect(accounting.getJournalEntries).not.toHaveBeenCalled();
    expect(Array.from(details().querySelectorAll('button')).length).toBe(1);
  });

  it('shows the offices with closures to users who cannot read offices', () => {
    accounting.getAccountingClosures.mockReturnValue(of([{ ...CLOSURES[0], officeName: 'Head Office' }]));
    create(['READ_GLCLOSURE']);
    expect(accounting.getOffices).not.toHaveBeenCalled();
    expect(names()).toEqual(['Head Office']);
  });

  it('never shows or closes offices outside the branch of the user', () => {
    accounting.getOffices.mockReturnValue(of(OFFICES.filter((office) => office.name === 'East')));
    create([
      'READ_OFFICE',
      'CREATE_GLCLOSURE'
    ]);
    expect(names()).toEqual(['East']);
    expect(chips()[0]).toBe('labels.buttons.All 1');
    fixture.componentInstance.checkAll(true);
    expect(fixture.componentInstance.checkedOffices()).toEqual([2]);
  });

  it('offers Retry when loading fails', () => {
    accounting.getAccountingClosures.mockReturnValueOnce(throwError(() => new Error()));
    create();
    click(button('labels.buttons.Retry'));
    expect(names().length).toBe(4);
  });

  it('keeps the closures of the last load when an earlier one ends later', () => {
    create();
    const earlier = new Subject();
    accounting.getAccountingClosures.mockReturnValueOnce(earlier);
    fixture.componentInstance.load();
    accounting.getAccountingClosures.mockReturnValueOnce(of(CLOSURES.slice(1)));
    fixture.componentInstance.load();
    earlier.next(CLOSURES);
    earlier.complete();
    fixture.detectChanges();
    expect(dates()[0]).toBe('31 October 2026');
  });

  describe('details of an office', () => {
    beforeEach(() => {
      create();
      click(button('Head Office'));
    });

    it('shows what is open since the last closure, and the open sub-offices', () => {
      expect(Array.from(details().querySelectorAll('dd')).map(text)).toEqual([
        '15',
        '1,234'
      ]);
      const filters = accounting.getJournalEntries.mock.calls[0][0];
      expect(filters.slice(0, 3).map((filter: any) => filter.value)).toEqual([
        1,
        '2026-12-01',
        '2026-12-15'
      ]);
      expect(text(details().querySelector('.books-notice strong'))).toBe('2 / 3');
    });

    it('follows the business date', () => {
      businessDate.set(new Date(2026, 11, 16));
      fixture.detectChanges();
      expect(text(details().querySelector('dd'))).toBe('16');
      expect(accounting.getJournalEntries.mock.lastCall[0][2].value).toBe('2026-12-16');
    });

    it('offers to close the open sub-offices', () => {
      const closeBooks = jest.spyOn(fixture.componentInstance, 'closeBooks').mockImplementation();
      click(button('closingCalendar.closeSubOffices'));
      expect(closeBooks).toHaveBeenCalledWith([
        2,
        3
      ]);
    });

    it('reopens the latest closure only after asking', () => {
      accounting.deleteAccountingClosure.mockReturnValue(of({ resourceId: 12 }));
      expect(details().querySelectorAll('[aria-label="closingCalendar.reopen"]').length).toBe(1);
      click(button('closingCalendar.reopen', details()));
      const notice = details().querySelector('[role="alert"]');
      expect(text(notice.querySelector('strong'))).toBe('01 November 2026 – 30 November 2026');
      expect(accounting.deleteAccountingClosure).not.toHaveBeenCalled();
      click(button('closingCalendar.reopen', notice));
      expect(accounting.deleteAccountingClosure).toHaveBeenCalledWith('12');
      expect(accounting.getAccountingClosures).toHaveBeenCalledTimes(2);
    });

    it('asks again before reopening when another office is shown', () => {
      click(button('closingCalendar.reopen', details()));
      click(button('East'));
      expect(text(details().querySelector('h3'))).toBe('East');
      expect(details().querySelector('[role="alert"]')).toBeNull();
      click(button('Head Office'));
      expect(details().querySelector('[role="alert"]')).toBeNull();
    });

    it('opens no other form while a comment is saved', () => {
      const response = new Subject();
      accounting.updateAccountingClosure.mockReturnValue(response);
      const editButtons = () =>
        Array.from(
          details().querySelectorAll<HTMLButtonElement>('[aria-label="labels.buttons.Edit labels.inputs.Comments"]')
        );
      click(editButtons()[0]);
      click(button('labels.buttons.Save'));
      expect(editButtons().every((item) => item.disabled)).toBe(true);
      expect(button('closingCalendar.reopen', details()).disabled).toBe(true);
      expect(details().querySelector('textarea').readOnly).toBe(true);
      response.next({ resourceId: 12 });
      response.complete();
      fixture.detectChanges();
      expect(editButtons().some((item) => item.disabled)).toBe(false);
    });

    it('stays open until the latest closure is removed', () => {
      const response = new Subject();
      accounting.deleteAccountingClosure.mockReturnValue(response);
      click(button('closingCalendar.reopen', details()));
      click(button('closingCalendar.reopen', details().querySelector('[role="alert"]')));
      expect(button('labels.buttons.Close', details()).disabled).toBe(true);
      click(button('Head Office'));
      expect(details()).not.toBeNull();
      response.next({ resourceId: 12 });
      response.complete();
      fixture.detectChanges();
      expect(accounting.getAccountingClosures).toHaveBeenCalledTimes(2);
      click(button('Head Office'));
      expect(details()).toBeNull();
    });

    it('closes no books until a reopened closure is removed and loaded again', () => {
      const open = jest.spyOn(fixture.debugElement.injector.get(MatDialog), 'open');
      const removed = new Subject();
      const loaded = new Subject();
      accounting.deleteAccountingClosure.mockReturnValue(removed);
      accounting.getAccountingClosures.mockReturnValueOnce(loaded);
      fixture.componentInstance.checkAll(true);
      fixture.detectChanges();
      const closeButtons = () =>
        Array.from(page.querySelectorAll('button')).filter((item) => [
            'labels.buttons.Create Closure',
            'closingCalendar.closeBooks',
            'closingCalendar.closeSubOffices'
          ].includes(text(item)));
      expect(closeButtons().map((item) => item.disabled)).toEqual(Array(4).fill(false));

      click(button('closingCalendar.reopen', details()));
      click(button('closingCalendar.reopen', details().querySelector('[role="alert"]')));
      expect(closeButtons().map((item) => item.disabled)).toEqual(Array(4).fill(true));
      removed.next({ resourceId: 12 });
      removed.complete();
      fixture.detectChanges();
      expect(closeButtons().map((item) => item.disabled)).toEqual(Array(4).fill(true));
      fixture.componentInstance.closeBooks([1]);
      expect(open).not.toHaveBeenCalled();

      loaded.next(CLOSURES.slice(1));
      loaded.complete();
      fixture.detectChanges();
      expect(closeButtons().map((item) => item.disabled)).toEqual(Array(4).fill(false));
    });

    it('edits the comment of a closure', () => {
      accounting.updateAccountingClosure.mockReturnValue(of({ resourceId: 12 }));
      click(details().querySelector('[aria-label="labels.buttons.Edit labels.inputs.Comments"]'));
      const area = details().querySelector('textarea');
      expect(area.value).toBe('November');
      area.value = 'Checked';
      area.dispatchEvent(new Event('input'));
      click(button('labels.buttons.Save'));
      expect(accounting.updateAccountingClosure).toHaveBeenCalledWith('12', { comments: 'Checked' });
      expect(details().querySelector('textarea')).toBeNull();
    });

    it('keeps the form open when saving fails', () => {
      accounting.updateAccountingClosure.mockReturnValue(throwError(() => new Error()));
      click(details().querySelector('[aria-label="labels.buttons.Edit labels.inputs.Comments"]'));
      click(button('labels.buttons.Save'));
      expect(details().querySelector('textarea').readOnly).toBe(false);
      expect(button('labels.buttons.Save').disabled).toBe(false);
    });
  });

  it('goes through the steps of the setup wizard', fakeAsync(() => {
    const wizard = { showClosingEntriesPage: true, showCreateJournalEntries: false };
    create(undefined, wizard);
    tick(200);
    expect(text(openPopover.mock.calls[0][1])).toBe('labels.buttons.Create Closure');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const next = () => {
      const step = openPopover.mock.lastCall[0].createEmbeddedView({ popover: { close: jest.fn() } });
      step.detectChanges();
      const root = document.createElement('div');
      root.append(...step.rootNodes);
      button('labels.buttons.Next', root).click();
      tick(200);
    };
    next();
    expect(openPopover.mock.lastCall[1].classList).toContain('calendar-toolbar');
    next();
    expect(openPopover.mock.lastCall[1].querySelector('table')).not.toBeNull();
    next();
    expect(wizard).toEqual({
      showClosingEntriesPage: false,
      showClosingEntriesList: false,
      showCreateJournalEntries: true
    });
    expect(navigate).toHaveBeenCalledWith(['/accounting']);
  }));
});
