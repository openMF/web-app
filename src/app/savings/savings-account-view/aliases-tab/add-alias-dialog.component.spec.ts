/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { SavingsAliasesService } from 'app/savings/savings-aliases.service';
import { AddAliasDialogComponent } from './add-alias-dialog.component';

describe('AddAliasDialogComponent', () => {
  let fixture: ComponentFixture<AddAliasDialogComponent>;
  let service: { findOwner: jest.Mock; addAlias: jest.Mock };
  let dialogRef: { close: jest.Mock; disableClose: boolean; beforeClosed: () => Subject<void> };
  let beforeClosed: Subject<void>;

  const text = () => fixture.nativeElement.textContent as string;
  const button = (type: string) => fixture.nativeElement.querySelector(`button[type=${type}]`) as HTMLButtonElement;

  function fill(idType: string, idValue: string, subIdOrType = ''): void {
    fixture.componentInstance.form.setValue({ idType, idValue, subIdOrType });
    fixture.detectChanges();
  }

  function submit(): void {
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    service = { findOwner: jest.fn(() => of(null)), addAlias: jest.fn(() => of({ resourceId: 1 })) };
    beforeClosed = new Subject();
    dialogRef = { close: jest.fn(), disableClose: false, beforeClosed: () => beforeClosed };
    TestBed.configureTestingModule({
      imports: [
        AddAliasDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: SavingsAliasesService, useValue: service },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { externalId: 'SAV-1', usedTypes: ['EMAIL'] } }
      ]
    });
    fixture = TestBed.createComponent(AddAliasDialogComponent);
    fixture.detectChanges();
  });

  it('checks that the alias is free, then saves it normalized and closes', () => {
    fill('MSISDN', ' +506 8887-1187 ');
    submit();

    const alias = { idType: 'MSISDN', idValue: '+50688871187' };
    expect(service.findOwner).toHaveBeenCalledWith(alias);
    expect(service.addAlias).toHaveBeenCalledWith('SAV-1', alias);
    expect(dialogRef.close).toHaveBeenCalledWith({ response: { resourceId: 1 } });
  });

  it('sends a sub id only for the types that have one', () => {
    service.addAlias.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    fill('BUSINESS', '3-101-118700', ' till 1 ');
    submit();
    expect(service.addAlias).toHaveBeenLastCalledWith('SAV-1', {
      idType: 'BUSINESS',
      idValue: '3-101-118700',
      subIdOrType: 'till 1'
    });

    // The field is hidden now, so neither its text nor its errors may count.
    fill('DEVICE', 'POS-1', 'a/b');
    submit();
    expect(service.addAlias).toHaveBeenLastCalledWith('SAV-1', { idType: 'DEVICE', idValue: 'POS-1' });
  });

  it('asks for a type and a value', () => {
    submit();
    expect(text()).toContain('savingsAliases.invalid.type');
    expect(text()).toContain('savingsAliases.invalid.required');
    expect(service.findOwner).not.toHaveBeenCalled();
  });

  it('refuses a sub id that can not be sent', () => {
    fill('BUSINESS', '3-101-118700', 'a/b');
    submit();
    expect(text()).toContain('savingsAliases.invalid.characters');
    expect(service.findOwner).not.toHaveBeenCalled();
  });

  it('refuses a second alias of a type', () => {
    fill('EMAIL', 'mariela@example.com');
    submit();
    expect(text()).toContain('savingsAliases.invalid.typeTaken');
    expect(service.findOwner).not.toHaveBeenCalled();
  });

  it('checks the value again when the type changes', () => {
    fill('ALIAS', 'Tienda');
    expect(fixture.componentInstance.form.valid).toBe(true);
    fixture.componentInstance.form.controls.idType.setValue('IBAN');
    expect(fixture.componentInstance.form.controls.idValue.errors).toEqual({ problem: 'iban' });
  });

  it('shows the normalized value when the field loses the focus', () => {
    fill('IBAN', 'cr05 0152 0200 1026 2840 66');
    fixture.nativeElement.querySelector('input').dispatchEvent(new Event('blur'));
    expect(fixture.componentInstance.form.controls.idValue.value).toBe('CR05015202001026284066');
  });

  it.each([
    [
      'SAV-1',
      'linkedHere'
    ],
    [
      'SAV-2',
      'linkedElsewhere'
    ]
  ])('does not save an alias that %s has', (owner, failure) => {
    service.findOwner.mockReturnValue(of(owner));
    fill('MSISDN', '88871187');
    submit();

    expect(text()).toContain(`savingsAliases.failure.${failure}`);
    expect(service.addAlias).not.toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(button('submit').getAttribute('aria-disabled')).not.toBe('true');
  });

  it.each([
    0,
    403,
    500
  ])('does not save when the lookup fails with %s', (status) => {
    service.findOwner.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    fill('MSISDN', '88871187');
    submit();

    expect(text()).toContain('savingsAliases.failure.checkFailed');
    expect(service.addAlias).not.toHaveBeenCalled();
  });

  it.each([
    [
      0,
      'unknown'
    ],
    [
      500,
      'unknown'
    ],
    [
      403,
      'refused'
    ],
    [
      404,
      'refused'
    ]
  ])('explains a save that fails with %s and allows another try', (status, failure) => {
    service.addAlias.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    fill('MSISDN', '88871187');
    submit();

    expect(text()).toContain(`savingsAliases.failure.${failure}`);
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialogRef.disableClose).toBe(false);

    service.addAlias.mockReturnValue(of({ resourceId: 1 }));
    submit();
    expect(service.findOwner).toHaveBeenCalledTimes(2);
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
  });

  it('recognizes the answer for a second alias of a type', () => {
    const error = { errors: [{ userMessageGlobalisationCode: 'error.msg.interop.duplicate.account.identifier' }] };
    service.addAlias.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error })));
    fill('MSISDN', '88871187');
    submit();
    expect(text()).toContain('savingsAliases.failure.typeTaken');
  });

  it('removes the message when the value changes', () => {
    service.findOwner.mockReturnValue(of('SAV-2'));
    fill('MSISDN', '88871187');
    submit();
    fill('MSISDN', '88871188');
    expect(text()).not.toContain('savingsAliases.failure');
  });

  it('sends the alias once when Submit is double clicked', () => {
    const lookup = new Subject<null>();
    const save = new Subject<object>();
    service.findOwner.mockReturnValue(lookup);
    service.addAlias.mockReturnValue(save);
    fill('MSISDN', '88871187');
    submit();
    submit();
    expect(service.findOwner).toHaveBeenCalledTimes(1);
    expect(button('submit').getAttribute('aria-disabled')).toBe('true');
    // The lookup can still be cancelled.
    expect(button('button').disabled).toBe(false);
    expect(dialogRef.disableClose).toBe(false);

    lookup.next(null);
    submit();
    expect(service.addAlias).toHaveBeenCalledTimes(1);
    expect(button('button').disabled).toBe(true);
    expect(dialogRef.disableClose).toBe(true);
  });

  it('locks the fields until the answer, so the alias on the screen is the one that is saved', () => {
    const lookup = new Subject<string | null>();
    service.findOwner.mockReturnValue(lookup);
    const { form } = fixture.componentInstance;
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    document.body.appendChild(fixture.nativeElement);
    fill('MSISDN', '8887 1187');
    input.focus();
    submit();
    expect(form.disabled).toBe(true);
    expect(input.disabled).toBe(true);
    expect(input.value).toBe('88871187');

    input.blur();
    lookup.next('SAV-2');
    fixture.detectChanges();
    expect(form.enabled).toBe(true);
    expect(input.disabled).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(text()).toContain('savingsAliases.failure.linkedElsewhere');
  });

  it('does not save when the lookup ends during the closing animation', () => {
    const lookup = new Subject<null>();
    service.findOwner.mockReturnValue(lookup);
    fill('MSISDN', '88871187');
    submit();
    beforeClosed.next();
    lookup.next(null);
    expect(service.addAlias).not.toHaveBeenCalled();
  });

  it('does not save when the dialog is destroyed during the lookup', () => {
    const lookup = new Subject<null>();
    service.findOwner.mockReturnValue(lookup);
    fill('MSISDN', '88871187');
    submit();
    fixture.destroy();
    lookup.next(null);
    expect(service.addAlias).not.toHaveBeenCalled();
  });
});
