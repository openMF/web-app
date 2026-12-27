/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { fakeAsync, flush, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { config, of } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { GroupsService } from 'app/groups/groups.service';
import { LoansService } from 'app/loans/loans.service';
import { SavingsService } from 'app/savings/savings.service';
import { EntityNotesTabComponent } from './entity-notes-tab.component';

describe('EntityNotesTabComponent', () => {
  let component: EntityNotesTabComponent;
  let dialog: { open: jest.Mock };
  let callbackEdit: jest.Mock;
  let callbackDelete: jest.Mock;

  const createComponent = () => {
    dialog = { open: jest.fn() };
    callbackEdit = jest.fn();
    callbackDelete = jest.fn();

    TestBed.configureTestingModule({
      imports: [EntityNotesTabComponent],
      providers: [
        { provide: MatDialog, useValue: dialog },
        { provide: SavingsService, useValue: {} },
        { provide: LoansService, useValue: {} },
        { provide: ClientsService, useValue: {} },
        { provide: GroupsService, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    })
      .overrideTemplate(EntityNotesTabComponent, '')
      .compileComponents();

    const fixture = TestBed.createComponent(EntityNotesTabComponent);
    component = fixture.componentInstance;
    component.entityNotes = [{ id: '1', note: 'Original note' }];
    component.callbackEdit = callbackEdit;
    component.callbackDelete = callbackDelete;
    return fixture;
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe('editNote', () => {
    let unhandledErrors: unknown[];

    beforeEach(() => {
      unhandledErrors = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      createComponent();
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    it('does not throw or call callbackEdit when dialog is dismissed with undefined', fakeAsync(() => {
      dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      expect(() => component.editNote('1', 'Original note', 0)).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(callbackEdit).not.toHaveBeenCalled();
    }));

    it('does not call callbackEdit when dialog is cancelled', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: undefined }) });

      component.editNote('1', 'Original note', 0);

      expect(callbackEdit).not.toHaveBeenCalled();
    });

    it('does not call callbackEdit when note content is unchanged', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { note: 'Original note' } } }) });

      component.editNote('1', 'Original note', 0);

      expect(callbackEdit).not.toHaveBeenCalled();
    });

    it('calls callbackEdit when note content is changed and confirmed', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { note: 'Updated note' } } }) });

      component.editNote('1', 'Original note', 0);

      expect(callbackEdit).toHaveBeenCalledWith('1', { note: 'Updated note' }, 0);
    });
  });

  describe('deleteNote', () => {
    let unhandledErrors: unknown[];

    beforeEach(() => {
      unhandledErrors = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      createComponent();
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    it('does not throw or call callbackDelete when dialog is dismissed with undefined', fakeAsync(() => {
      dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      expect(() => component.deleteNote('1', 0)).not.toThrow();
      flush();
      expect(unhandledErrors).toEqual([]);
      expect(callbackDelete).not.toHaveBeenCalled();
    }));

    it('does not call callbackDelete when dialog is cancelled', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: false }) });

      component.deleteNote('1', 0);

      expect(callbackDelete).not.toHaveBeenCalled();
    });

    it('calls callbackDelete when delete is confirmed', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.deleteNote('1', 0);

      expect(callbackDelete).toHaveBeenCalledWith('1', 0);
    });
  });
});
