/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, firstValueFrom, of } from 'rxjs';

import {
  HasUnsavedChanges,
  confirmDiscardChanges,
  invalidFields,
  unsavedChangesGuard,
  warnBeforeUnload
} from './unsaved-changes.guard';
import { UnsavedChangesDialogComponent } from './unsaved-changes-dialog/unsaved-changes-dialog.component';

/** A dialog the user has already closed with `result`. */
function closedDialog(result: unknown) {
  return { afterClosed: () => of(result), getState: () => MatDialogState.CLOSED, close: jest.fn() };
}

describe('unsavedChangesGuard', () => {
  let dialogResult: unknown;
  let dialog: { open: jest.Mock };

  beforeEach(() => {
    dialogResult = undefined;
    dialog = { open: jest.fn(() => closedDialog(dialogResult)) };
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: dialog }] });
  });

  function runGuard(component: HasUnsavedChanges | null): boolean | Observable<boolean> {
    return TestBed.runInInjectionContext(
      () =>
        unsavedChangesGuard(
          component as HasUnsavedChanges,
          {} as ActivatedRouteSnapshot,
          {} as RouterStateSnapshot,
          {} as RouterStateSnapshot
        ) as boolean | Observable<boolean>
    );
  }

  it('lets the user leave a page without unsaved changes, without asking', () => {
    expect(runGuard({ hasUnsavedChanges: () => false })).toBe(true);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('lets the user leave when the route has no component instance', () => {
    expect(runGuard(null)).toBe(true);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('asks before leaving a page with unsaved changes', () => {
    runGuard({ hasUnsavedChanges: () => true });
    expect(dialog.open).toHaveBeenCalledWith(UnsavedChangesDialogComponent, expect.any(Object));
  });

  it('leaves the page when the user chooses to discard the changes', async () => {
    dialogResult = true;
    const result = runGuard({ hasUnsavedChanges: () => true }) as Observable<boolean>;
    await expect(firstValueFrom(result)).resolves.toBe(true);
  });

  it('keeps the user on the page when they choose to stay', async () => {
    dialogResult = false;
    const result = runGuard({ hasUnsavedChanges: () => true }) as Observable<boolean>;
    await expect(firstValueFrom(result)).resolves.toBe(false);
  });

  it('keeps the user on the page when the dialog is dismissed with Escape or a backdrop click', async () => {
    dialogResult = undefined;
    const result = runGuard({ hasUnsavedChanges: () => true }) as Observable<boolean>;
    await expect(firstValueFrom(result)).resolves.toBe(false);
  });
});

describe('confirmDiscardChanges', () => {
  it('only treats an explicit true as permission to leave', async () => {
    for (const [
      closedWith,
      expected
    ] of [
      [
        true,
        true
      ],
      [
        false,
        false
      ],
      [
        undefined,
        false
      ],
      [
        'true',
        false
      ]
    ] as const) {
      const dialog = { open: jest.fn(() => closedDialog(closedWith)) };
      await expect(firstValueFrom(confirmDiscardChanges(dialog as unknown as MatDialog))).resolves.toBe(expected);
    }
  });

  it('closes the dialog when the router drops the question for a newer navigation', () => {
    const afterClosed = new Subject<unknown>();
    const dialogRef = { afterClosed: () => afterClosed, getState: () => MatDialogState.OPEN, close: jest.fn() };
    const dialog = { open: jest.fn(() => dialogRef) };

    const subscription = confirmDiscardChanges(dialog as unknown as MatDialog).subscribe();
    subscription.unsubscribe();

    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('does not close the dialog again after the user answered', async () => {
    const dialogRef = closedDialog(true);
    const dialog = { open: jest.fn(() => dialogRef) };

    await firstValueFrom(confirmDiscardChanges(dialog as unknown as MatDialog));

    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});

describe('invalidFields', () => {
  it('names only the fields that are invalid', () => {
    const form = new FormGroup({
      name: new FormControl('Amina', Validators.required),
      dateOfBirth: new FormControl(null),
      email: new FormControl('', Validators.required)
    });
    form.get('dateOfBirth').setErrors({ matDatepickerParse: { text: 'abc' } });

    expect(invalidFields(form)).toEqual([
      'dateOfBirth',
      'email'
    ]);
  });

  it('names nothing before the form is rendered', () => {
    expect(invalidFields(undefined)).toEqual([]);
  });
});

describe('warnBeforeUnload', () => {
  let injector: EnvironmentInjector;
  let destroyed: boolean;
  let dirty: boolean;

  function destroyPage(): void {
    if (!destroyed) {
      destroyed = true;
      injector.destroy();
    }
  }

  beforeEach(() => {
    dirty = false;
    destroyed = false;
    injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    injector.runInContext(() => warnBeforeUnload({ hasUnsavedChanges: () => dirty }));
  });

  afterEach(() => destroyPage());

  function unload(): Event {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event;
  }

  it('does not hold up a reload when nothing is unsaved', () => {
    expect(unload().defaultPrevented).toBe(false);
  });

  it('makes the browser ask before reloading or closing a page with unsaved changes', () => {
    dirty = true;
    expect(unload().defaultPrevented).toBe(true);
  });

  it('stops listening once the page is destroyed', () => {
    dirty = true;
    destroyPage();
    expect(unload().defaultPrevented).toBe(false);
  });
});

describe('UnsavedChangesDialogComponent', () => {
  let dialogRef: { close: jest.Mock };
  let element: HTMLElement;

  beforeEach(async () => {
    dialogRef = { close: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [
        UnsavedChangesDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [{ provide: MatDialogRef, useValue: dialogRef }]
    }).compileComponents();
    const fixture = TestBed.createComponent(UnsavedChangesDialogComponent);
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  it('offers to stay on the page or to leave and discard the changes', () => {
    expect(element.querySelector('#unsaved-changes-dialog-title')?.textContent).toContain(
      'labels.heading.Unsaved Changes'
    );
    expect(element.querySelector('#unsaved-changes-dialog-stay')?.textContent).toContain(
      'labels.buttons.Stay on this page'
    );
    expect(element.querySelector('#unsaved-changes-dialog-leave')?.textContent).toContain(
      'labels.buttons.Leave and discard changes'
    );
  });

  it('closes with false when the user stays', () => {
    element.querySelector<HTMLButtonElement>('#unsaved-changes-dialog-stay')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
  });

  it('closes with true when the user leaves', () => {
    element.querySelector<HTMLButtonElement>('#unsaved-changes-dialog-leave')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });
});
