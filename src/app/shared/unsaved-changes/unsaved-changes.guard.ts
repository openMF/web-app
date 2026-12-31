/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { DestroyRef, inject } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { CanDeactivateFn } from '@angular/router';
import { MatDialog, MatDialogState } from '@angular/material/dialog';

/** rxjs Imports */
import { Observable } from 'rxjs';
import { finalize, map } from 'rxjs/operators';

/** Custom Components */
import { UnsavedChangesDialogComponent } from './unsaved-changes-dialog/unsaved-changes-dialog.component';

/**
 * A routed page that holds user input which is lost when the page is left.
 */
export interface HasUnsavedChanges {
  /** True when the user has entered data that has not been saved yet. */
  hasUnsavedChanges(): boolean;
}

/**
 * Names the fields of `form` that are invalid, for a page to keep with the values it submitted.
 *
 * Some input never reaches a form's value, such as text in a date field that does not parse, which
 * leaves the value empty and only sets an error. Comparing which fields are invalid shows that edit.
 * @param {AbstractControl} form The form, or undefined before it is rendered.
 * @returns {string[]} The names of the invalid fields.
 */
export function invalidFields(form: AbstractControl | null | undefined): string[] {
  const controls = (form as { controls?: Record<string, AbstractControl> } | undefined)?.controls ?? {};
  return Object.keys(controls).filter((name) => controls[name].invalid);
}

/**
 * Asks the user whether to leave the page and discard what they entered.
 * @param {MatDialog} dialog Dialog service.
 * @returns {Observable<boolean>} Emits true only when the user chooses to leave.
 */
export function confirmDiscardChanges(dialog: MatDialog): Observable<boolean> {
  const dialogRef = dialog.open(UnsavedChangesDialogComponent, { autoFocus: 'first-tabbable', restoreFocus: true });
  return dialogRef.afterClosed().pipe(
    map((leave) => leave === true),
    // The router drops this question when another navigation replaces the one being guarded,
    // for example the redirect after a save that finishes while the dialog is open.
    finalize(() => {
      if (dialogRef.getState() === MatDialogState.OPEN) {
        dialogRef.close();
      }
    })
  );
}

/**
 * Keeps the user on a page with unsaved input until they confirm they want to leave it.
 *
 * Covers navigation inside the app: sidebar and breadcrumb links, Cancel buttons and the browser's
 * Back and Forward buttons. Reloading or closing the tab is covered by {@link warnBeforeUnload}.
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component?.hasUnsavedChanges?.()) {
    return true;
  }
  return confirmDiscardChanges(inject(MatDialog));
};

/**
 * Makes the browser ask before the tab is reloaded or closed while `page` has unsaved input.
 *
 * Must be called in an injection context, such as a constructor; the listener is removed when the
 * page is destroyed.
 * @param {HasUnsavedChanges} page The page whose input would be lost.
 */
export function warnBeforeUnload(page: HasUnsavedChanges): void {
  const listener = (event: BeforeUnloadEvent) => {
    if (page.hasUnsavedChanges()) {
      event.preventDefault();
      // Still required by some browsers to show the prompt.
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', listener);
  inject(DestroyRef).onDestroy(() => window.removeEventListener('beforeunload', listener));
}
