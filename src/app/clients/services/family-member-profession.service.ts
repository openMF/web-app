/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormGroup, ValidationErrors } from '@angular/forms';
import { EMPTY, Observable, map, of, switchMap, throwError } from 'rxjs';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SystemService } from 'app/system/system.service';

/** Profession option value that lets the user type a profession that is not in the list. */
export const NEW_PROFESSION = 'new';

/** Fineract code that holds the family member professions. */
const PROFESSION_CODE_NAME = 'PROFESSION';

export interface ProfessionOption {
  id: number;
  name: string;
}

/** Object that holds the profession options shown by a form. */
export interface ProfessionOptionsOwner {
  professionIdOptions?: ProfessionOption[];
}

/**
 * Required validator that does not accept a name made only of spaces.
 * @param {AbstractControl} control Typed profession control.
 * @returns {ValidationErrors | null} Required error, or null.
 */
function requiredProfessionName(control: AbstractControl): ValidationErrors | null {
  return String(control.value ?? '').trim() ? null : { required: true };
}

/**
 * Makes the newProfession control required only while "New Profession" is picked.
 * @param {FormGroup} form Family member form with professionId and newProfession controls.
 * @param {DestroyRef} destroyRef Destroy reference of the form's component.
 */
export function linkNewProfessionField(form: FormGroup, destroyRef: DestroyRef): void {
  const newProfession = form.get('newProfession');
  form
    .get('professionId')
    .valueChanges.pipe(takeUntilDestroyed(destroyRef))
    .subscribe((professionId: any) => {
      if (professionId === NEW_PROFESSION) {
        newProfession.setValidators(requiredProfessionName);
      } else {
        newProfession.clearValidators();
        newProfession.setValue('');
      }
      newProfession.updateValueAndValidity();
    });
}

@Injectable({ providedIn: 'root' })
export class FamilyMemberProfessionService {
  private systemService = inject(SystemService);
  private pendingApprovalService = inject(PendingApprovalService);

  /**
   * Returns the profession id to save with the family member.
   * A typed profession reuses a PROFESSION code value with the same name, or is
   * added to the PROFESSION code. The options are replaced with a new array that
   * contains the profession, so that lists can show its name.
   * When the new profession waits for a checker, the user is told and the
   * observable completes without a value, so the form stays open and unchanged.
   * @param {any} professionId Selected profession id, or NEW_PROFESSION.
   * @param {string} newProfession Typed profession name.
   * @param {ProfessionOptionsOwner} owner Object that holds the profession options of the form.
   * @returns {Observable<any>} Profession id.
   */
  resolveProfessionId(professionId: any, newProfession: string, owner: ProfessionOptionsOwner): Observable<any> {
    if (professionId !== NEW_PROFESSION) {
      return of(professionId);
    }
    const name = (newProfession ?? '').trim();
    if (!name) {
      return throwError(() => new Error('Profession name is required'));
    }
    const existing = this.findByName(owner.professionIdOptions, name);
    if (existing) {
      return of(existing.id);
    }
    return this.systemService.getCodes().pipe(
      switchMap((codes: any[]) => {
        const code = codes.find((c: any) => c.name?.toUpperCase() === PROFESSION_CODE_NAME);
        if (!code) {
          return throwError(() => new Error('PROFESSION code not found'));
        }
        return this.systemService.getCodeValues(String(code.id), true).pipe(
          switchMap((values: any[]) => {
            // An inactive profession is left for an administrator to reactivate.
            const current = this.findByName(
              values.filter((value) => value.active !== false),
              name
            );
            if (current) {
              return of(current.id);
            }
            return this.systemService
              .createCodeValue(String(code.id), { name, isActive: true })
              .pipe(
                switchMap((response: any) =>
                  this.pendingApprovalService.handle(response) ? EMPTY : of(response.subResourceId)
                )
              );
          })
        );
      }),
      map((id: number) => {
        if (!owner.professionIdOptions?.some((option) => option.id === id)) {
          owner.professionIdOptions = [
            ...(owner.professionIdOptions ?? []),
            { id, name }
          ];
        }
        return id;
      })
    );
  }

  private findByName(options: ProfessionOption[] = [], name: string): ProfessionOption | undefined {
    return options.find((option) => option.name?.toLowerCase() === name.toLowerCase());
  }
}
