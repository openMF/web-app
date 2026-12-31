/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SystemService } from '../system.service';
import {
  ExternalEventRow,
  ManageExternalEventsComponent,
  SEARCH_DEBOUNCE_MS
} from './manage-external-events.component';

describe('ManageExternalEventsComponent', () => {
  let component: ManageExternalEventsComponent;
  let fixture: ComponentFixture<ManageExternalEventsComponent>;
  let systemService: { putExternalEventConfiguration: jest.Mock<any>; getExternalEventConfiguration: jest.Mock<any> };
  let alert: jest.Mock<any>;
  let handlePending: jest.Mock<any>;

  const configuration = (loanApproved = true) => ({
    externalEventConfiguration: [
      { type: 'LoanApprovedBusinessEvent', enabled: loanApproved },
      { type: 'ClientCreateBusinessEvent', enabled: false },
      { type: 'SavingsCloseBusinessEvent', enabled: true },
      { type: 'WorkingCapitalLoanCreatedBusinessEvent', enabled: false }
    ]
  });

  const element = (): HTMLElement => fixture.nativeElement;
  const shownEvents = () =>
    Array.from(element().querySelectorAll('.events-name')).map((name) => name.textContent.trim());
  const row = (type: string): ExternalEventRow => component.rows().find((event) => event.type === type);
  const saveBar = () => element().querySelector('.events-save-bar');

  const clickHeader = (column: string) => {
    element().querySelector<HTMLElement>(`th.mat-column-${column}`).click();
    fixture.detectChanges();
  };

  const search = (value: string) => {
    component.searchControl.setValue(value);
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
  };

  const changeLanguage = (language: string) => {
    TestBed.inject(TranslateService).use(language);
    fixture.detectChanges();
  };

  const switchEvent = (type: string, enabled: boolean) => {
    component.setEnabled([row(type)], enabled);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    systemService = {
      putExternalEventConfiguration: jest.fn<any>(() => of({})),
      getExternalEventConfiguration: jest.fn<any>(() => of(configuration()))
    };
    alert = jest.fn();
    handlePending = jest.fn(() => false);

    await TestBed.configureTestingModule({
      imports: [
        ManageExternalEventsComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ events: configuration() }) } },
        { provide: SystemService, useValue: systemService },
        { provide: AlertService, useValue: { alert } },
        { provide: PendingApprovalService, useValue: { handle: handlePending } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', {
      labels: {
        text: {
          LoanApprovedBusinessEvent: 'Loan Approved Business Event',
          ClientCreateBusinessEvent: 'Client Create Business Event',
          SavingsCloseBusinessEvent: 'Savings Close Business Event'
        }
      }
    });
    translateService.setTranslation('es', {
      labels: {
        text: {
          LoanApprovedBusinessEvent: 'Préstamo aprobado',
          ClientCreateBusinessEvent: 'Nuevo cliente',
          SavingsCloseBusinessEvent: 'Ahorros cerrados'
        }
      }
    });
    translateService.use('en');

    fixture = TestBed.createComponent(ManageExternalEventsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('list', () => {
    it('names the events that have no translation too', () => {
      expect(shownEvents()).toEqual([
        'Loan Approved',
        'Client Create',
        'Savings Close',
        'Working Capital Loan Created'
      ]);
    });

    it('counts the enabled events and those in each category', () => {
      expect(component.enabledCount()).toBe(2);
      expect(component.totalCount()).toBe(4);
      expect(component.categoryCounts()).toEqual({ ALL: 4, loans: 1, workingCapital: 1, savings: 1, clients: 1 });
    });

    it('sorts by the event name shown in the table', () => {
      clickHeader('eventType');
      expect(shownEvents()[0]).toBe('Client Create');

      clickHeader('eventType');
      expect(shownEvents()[0]).toBe('Working Capital Loan Created');
    });

    it('sorts by status, and keeps the order while an event is switched', () => {
      clickHeader('status');
      const order = shownEvents();
      expect(order.slice(0, 2)).toEqual([
        'Client Create',
        'Working Capital Loan Created'
      ]);

      switchEvent('ClientCreateBusinessEvent', true);
      expect(shownEvents()).toEqual(order);
    });

    it('sorts again when the language changes', () => {
      clickHeader('eventType');
      changeLanguage('es');
      expect(shownEvents()).toEqual([
        'Ahorros cerrados',
        'Nuevo cliente',
        'Préstamo aprobado',
        'Working Capital Loan Created'
      ]);
    });
  });

  describe('filters', () => {
    it('finds events by the full name or the event type', () => {
      search('Client Create Business Event');
      expect(shownEvents()).toEqual(['Client Create']);

      search('SavingsClose');
      expect(shownEvents()).toEqual(['Savings Close']);
    });

    it('filters by category and status', () => {
      component.categoryControl.setValue('loans');
      fixture.detectChanges();
      expect(shownEvents()).toEqual(['Loan Approved']);
      expect(component.statusCounts()).toEqual({ ALL: 1, ENABLED: 1, DISABLED: 0, CHANGED: 0 });

      component.statusControl.setValue('DISABLED');
      fixture.detectChanges();
      expect(shownEvents()).toEqual([]);
    });

    it('shows every event again when the filters are cleared', () => {
      search('nothing like this');
      expect(shownEvents()).toEqual([]);

      element().querySelector<HTMLElement>('.events-message button').click();
      jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
      fixture.detectChanges();
      expect(shownEvents()).toHaveLength(4);
    });

    it('filters again when the language changes and keeps unsaved changes', () => {
      switchEvent('LoanApprovedBusinessEvent', false);
      search('aprobado');
      expect(shownEvents()).toEqual([]);

      changeLanguage('es');
      expect(shownEvents()).toEqual(['Préstamo aprobado']);
      expect(row('LoanApprovedBusinessEvent').enabled).toBe(false);
    });
  });

  describe('changes', () => {
    it('asks before leaving only while there is something to save', () => {
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(saveBar()).toBeNull();

      switchEvent('ClientCreateBusinessEvent', true);
      expect(component.hasUnsavedChanges()).toBe(true);
      expect(saveBar()).not.toBeNull();

      switchEvent('ClientCreateBusinessEvent', false);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(saveBar()).toBeNull();
    });

    it('sends only the events that changed, then shows them as saved', () => {
      switchEvent('ClientCreateBusinessEvent', true);
      switchEvent('SavingsCloseBusinessEvent', false);
      switchEvent('SavingsCloseBusinessEvent', true);
      component.applyChanges();

      expect(systemService.putExternalEventConfiguration).toHaveBeenCalledWith({
        externalEventConfigurations: { ClientCreateBusinessEvent: true }
      });
      expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
      expect(row('ClientCreateBusinessEvent')).toMatchObject({ saved: true, enabled: true, changed: false });

      component.applyChanges();
      expect(systemService.putExternalEventConfiguration).toHaveBeenCalledTimes(1);
    });

    it('goes back to the saved status when a checker has to approve the change', () => {
      handlePending.mockReturnValue(true);
      switchEvent('ClientCreateBusinessEvent', true);
      component.applyChanges();

      expect(alert).not.toHaveBeenCalled();
      expect(row('ClientCreateBusinessEvent')).toMatchObject({ saved: false, enabled: false, changed: false });
    });

    it('keeps the changes when saving fails', () => {
      systemService.putExternalEventConfiguration.mockReturnValue(throwError(() => new Error('failed')));
      switchEvent('ClientCreateBusinessEvent', true);
      component.applyChanges();

      expect(alert).not.toHaveBeenCalled();
      expect(component.saving()).toBe(false);
      expect(row('ClientCreateBusinessEvent')).toMatchObject({ saved: false, enabled: true, changed: true });
    });

    it('ignores changes and another save while saving', () => {
      systemService.putExternalEventConfiguration.mockReturnValue(new Subject());
      switchEvent('ClientCreateBusinessEvent', true);
      component.applyChanges();
      switchEvent('LoanApprovedBusinessEvent', false);
      component.applyChanges();

      expect(row('LoanApprovedBusinessEvent').changed).toBe(false);
      expect(systemService.putExternalEventConfiguration).toHaveBeenCalledTimes(1);
    });

    it('asks before leaving until the save succeeds', () => {
      const save = new Subject<unknown>();
      systemService.putExternalEventConfiguration.mockReturnValue(save);
      switchEvent('ClientCreateBusinessEvent', true);
      component.applyChanges();
      expect(component.hasUnsavedChanges()).toBe(true);

      save.next({});
      save.complete();
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('discards the changes and leaves the Changed filter', () => {
      switchEvent('ClientCreateBusinessEvent', true);
      component.statusControl.setValue('CHANGED');
      fixture.detectChanges();
      expect(shownEvents()).toEqual(['Client Create']);

      component.discardChanges();
      fixture.detectChanges();
      expect(component.changedCount()).toBe(0);
      expect(shownEvents()).toHaveLength(4);
    });
  });

  describe('bulk change', () => {
    it('switches every event that matches the filters, and no other', () => {
      component.toggleAllSelected();
      component.categoryControl.setValue('clients');
      fixture.detectChanges();
      expect(component.selected().map((event) => event.type)).toEqual(['ClientCreateBusinessEvent']);

      component.setSelectedEnabled(true);
      expect(row('ClientCreateBusinessEvent').changed).toBe(true);
      expect(row('WorkingCapitalLoanCreatedBusinessEvent').changed).toBe(false);
      expect(component.selected()).toEqual([]);
    });

    it('ticks and unticks one event', () => {
      component.toggleSelected(row('ClientCreateBusinessEvent'));
      expect(component.selected()).toHaveLength(1);
      expect(component.allSelected()).toBe(false);

      component.toggleSelected(row('ClientCreateBusinessEvent'));
      expect(component.selected()).toHaveLength(0);
    });
  });

  describe('refresh', () => {
    it('shows the new statuses and keeps the unsaved changes', () => {
      switchEvent('ClientCreateBusinessEvent', true);
      systemService.getExternalEventConfiguration.mockReturnValue(of(configuration(false)));
      component.refresh();

      expect(row('LoanApprovedBusinessEvent').saved).toBe(false);
      expect(row('ClientCreateBusinessEvent').changed).toBe(true);
    });

    it('does not bring back a change that was undone', () => {
      switchEvent('LoanApprovedBusinessEvent', false);
      switchEvent('LoanApprovedBusinessEvent', true);
      systemService.getExternalEventConfiguration.mockReturnValue(of(configuration(false)));
      component.refresh();

      expect(row('LoanApprovedBusinessEvent')).toMatchObject({ saved: false, enabled: false, changed: false });
    });

    it('forgets a change that someone else already saved', () => {
      switchEvent('LoanApprovedBusinessEvent', false);
      systemService.getExternalEventConfiguration.mockReturnValueOnce(of(configuration(false)));
      component.refresh();
      expect(component.changedCount()).toBe(0);

      component.refresh();
      expect(row('LoanApprovedBusinessEvent')).toMatchObject({ saved: true, enabled: true, changed: false });
    });

    it('ignores a refresh that was still loading when the changes were saved', () => {
      const oldStatuses = new Subject<unknown>();
      systemService.getExternalEventConfiguration.mockReturnValue(oldStatuses);
      switchEvent('ClientCreateBusinessEvent', true);
      component.refresh();
      component.applyChanges();
      oldStatuses.next(configuration());

      expect(component.loading()).toBe(false);
      expect(row('ClientCreateBusinessEvent')).toMatchObject({ saved: true, enabled: true, changed: false });
    });

    it('does not refresh while saving', () => {
      systemService.putExternalEventConfiguration.mockReturnValue(new Subject());
      switchEvent('ClientCreateBusinessEvent', true);
      component.applyChanges();
      component.refresh();

      expect(systemService.getExternalEventConfiguration).not.toHaveBeenCalled();
    });

    it('offers to try again when loading fails', () => {
      systemService.getExternalEventConfiguration.mockReturnValueOnce(throwError(() => new Error('failed')));
      component.refresh();
      fixture.detectChanges();

      element().querySelector<HTMLElement>('.events-message-error button').click();
      fixture.detectChanges();
      expect(component.loadFailed()).toBe(false);
      expect(shownEvents()).toHaveLength(4);
    });
  });
});
