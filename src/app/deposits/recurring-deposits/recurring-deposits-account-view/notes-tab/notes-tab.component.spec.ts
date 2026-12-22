/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SavingsService } from 'app/savings/savings.service';
import { NotesTabComponent } from './notes-tab.component';
import { RecurringDepositNotesResolver } from '../../common-resolvers/recurring-deposit-notes.resolver';

describe('Recurring Deposits NotesTabComponent', () => {
  const savedNotes = [
    {
      id: '1',
      note: 'first note',
      createdByUsername: 'mifos'
    }
  ];

  let parentParams: BehaviorSubject<any>;
  let markForCheck: jest.Mock;

  beforeEach(() => {
    parentParams = new BehaviorSubject<any>({ recurringDepositAccountId: '3' });
    markForCheck = jest.fn();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function setupComponent(savingsService: any = {}) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              snapshot: { params: { recurringDepositAccountId: '3' } },
              params: parentParams
            },
            data: of({ recurringDepositAccountNotes: savedNotes })
          }
        },
        { provide: SavingsService, useValue: savingsService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ username: 'mifos' }) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new NotesTabComponent());
    component.ngOnInit();
    return component;
  }

  it('reads the account id from the recurringDepositAccountId route param', () => {
    expect(setupComponent().entityId).toBe('3');
  });

  it('shows the notes the resolver loaded', () => {
    expect(setupComponent().entityNotes).toEqual(savedNotes);
  });

  it('refreshes the view when the resolver gives the notes', () => {
    setupComponent();

    expect(markForCheck).toHaveBeenCalled();
  });

  it('keeps the account id current when another account is opened on the same route', () => {
    const component = setupComponent();
    expect(component.entityId).toBe('3');

    parentParams.next({ recurringDepositAccountId: '4' });

    expect(component.entityId).toBe('4');
  });

  it('adds a note on the account and keeps it on the list', () => {
    const createSavingsNote = jest.fn().mockReturnValue(of({ resourceId: 2 }));
    const component = setupComponent({ createSavingsNote });

    component.addNote({ note: 'a new note' });

    expect(createSavingsNote).toHaveBeenCalledWith('3', { note: 'a new note' });
    expect(component.entityNotes).toHaveLength(2);
    expect(component.entityNotes[1].note).toBe('a new note');
  });

  it('adds a note on the account that is open now, not the one opened before', () => {
    const createSavingsNote = jest.fn().mockReturnValue(of({ resourceId: 2 }));
    const component = setupComponent({ createSavingsNote });

    parentParams.next({ recurringDepositAccountId: '4' });
    component.addNote({ note: 'a new note' });

    expect(createSavingsNote).toHaveBeenCalledWith('4', { note: 'a new note' });
  });

  it('edits a note on the account', () => {
    const editSavingsNote = jest.fn().mockReturnValue(of({}));
    const component = setupComponent({ editSavingsNote });

    component.editNote('1', { note: 'changed note' }, 0);

    expect(editSavingsNote).toHaveBeenCalledWith('3', '1', { note: 'changed note' });
    expect(component.entityNotes[0].note).toBe('changed note');
  });

  it('deletes a note on the account', () => {
    const deleteSavingsNote = jest.fn().mockReturnValue(of({}));
    const component = setupComponent({ deleteSavingsNote });

    component.deleteNote('1', 0);

    expect(deleteSavingsNote).toHaveBeenCalledWith('3', '1');
    expect(component.entityNotes).toHaveLength(0);
  });

  it('ignores a late add response when another account has been opened', () => {
    const response = new Subject<any>();
    const createSavingsNote = jest.fn().mockReturnValue(response);
    const component = setupComponent({ createSavingsNote });

    component.addNote({ note: 'a note on the first account' });
    parentParams.next({ recurringDepositAccountId: '4' });
    response.next({ resourceId: 2 });

    expect(createSavingsNote).toHaveBeenCalledWith('3', { note: 'a note on the first account' });
    expect(component.entityNotes).toEqual(savedNotes);
  });

  it('ignores a late edit response when another account has been opened', () => {
    const response = new Subject<any>();
    const editSavingsNote = jest.fn().mockReturnValue(response);
    const component = setupComponent({ editSavingsNote });

    component.editNote('1', { note: 'changed note' }, 0);
    parentParams.next({ recurringDepositAccountId: '4' });
    response.next({});

    expect(component.entityNotes[0].note).toBe('first note');
  });

  it('ignores a late delete response when another account has been opened', () => {
    const response = new Subject<any>();
    const deleteSavingsNote = jest.fn().mockReturnValue(response);
    const component = setupComponent({ deleteSavingsNote });

    component.deleteNote('1', 0);
    parentParams.next({ recurringDepositAccountId: '4' });
    response.next({});

    expect(component.entityNotes).toHaveLength(1);
  });

  it('puts the note back in the form when saving it fails', () => {
    const createSavingsNote = jest.fn().mockReturnValue(throwError(() => new Error('request failed')));
    const component = setupComponent({ createSavingsNote });
    const patchValue = jest.fn();
    component.notesTab = { noteForm: { value: { note: null }, patchValue, reset: jest.fn() } } as any;

    component.addNote({ note: 'a note that could not be saved' });

    expect(patchValue).toHaveBeenCalledWith({ note: 'a note that could not be saved' });
    expect(component.entityNotes).toEqual(savedNotes);
  });

  it('does not put the note back when another account has been opened', () => {
    const response = new Subject<any>();
    const createSavingsNote = jest.fn().mockReturnValue(response);
    const component = setupComponent({ createSavingsNote });
    const patchValue = jest.fn();
    component.notesTab = { noteForm: { value: { note: null }, patchValue, reset: jest.fn() } } as any;

    component.addNote({ note: 'a note on the first account' });
    parentParams.next({ recurringDepositAccountId: '4' });
    response.error(new Error('request failed'));

    expect(patchValue).not.toHaveBeenCalled();
  });

  it('does not replace a newer draft when the earlier note fails', () => {
    const response = new Subject<any>();
    const createSavingsNote = jest.fn().mockReturnValue(response);
    const component = setupComponent({ createSavingsNote });
    const patchValue = jest.fn();
    component.notesTab = { noteForm: { value: { note: 'a newer draft' }, patchValue, reset: jest.fn() } } as any;

    component.addNote({ note: 'a note that could not be saved' });
    response.error(new Error('request failed'));

    expect(patchValue).not.toHaveBeenCalled();
  });

  it('does not add the note twice when the list already reloaded it', () => {
    const response = new Subject<any>();
    const createSavingsNote = jest.fn().mockReturnValue(response);
    const component = setupComponent({ createSavingsNote });

    component.addNote({ note: 'a note saved on the server' });
    component.entityNotes = [
      ...savedNotes,
      { id: 2, note: 'a note saved on the server', createdByUsername: 'mifos' }
    ];
    response.next({ resourceId: 2 });

    expect(component.entityNotes).toHaveLength(2);
  });

  it('clears the note box when another account is opened', () => {
    const component = setupComponent();
    const reset = jest.fn();
    component.notesTab = { noteForm: { reset } } as any;

    parentParams.next({ recurringDepositAccountId: '4' });

    expect(reset).toHaveBeenCalled();
  });

  it('keeps the note box when the same account is opened again', () => {
    const component = setupComponent();
    const reset = jest.fn();
    component.notesTab = { noteForm: { reset } } as any;

    parentParams.next({ recurringDepositAccountId: '3' });

    expect(reset).not.toHaveBeenCalled();
  });
});

describe('RecurringDepositNotesResolver', () => {
  it('asks for the notes of the account in the recurringDepositAccountId route param', () => {
    const getSavingsNotes = jest.fn().mockReturnValue(of([]));
    TestBed.configureTestingModule({
      providers: [{ provide: SavingsService, useValue: { getSavingsNotes } }]
    });
    const resolver = TestBed.runInInjectionContext(() => new RecurringDepositNotesResolver());

    resolver.resolve({
      parent: { paramMap: { get: (key: string) => (key === 'recurringDepositAccountId' ? '3' : null) } }
    } as any);

    expect(getSavingsNotes).toHaveBeenCalledWith('3');
  });
});
