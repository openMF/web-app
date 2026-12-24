/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { firstValueFrom, lastValueFrom, of, toArray } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SystemService } from 'app/system/system.service';
import {
  FamilyMemberProfessionService,
  NEW_PROFESSION,
  ProfessionOptionsOwner,
  linkNewProfessionField
} from './family-member-profession.service';

describe('FamilyMemberProfessionService', () => {
  let service: FamilyMemberProfessionService;
  let systemService: { getCodes: jest.Mock<any>; getCodeValues: jest.Mock<any>; createCodeValue: jest.Mock<any> };
  let owner: ProfessionOptionsOwner;
  let notify: jest.SpiedFunction<PendingApprovalService['notify']>;

  beforeEach(() => {
    systemService = {
      getCodes: jest.fn(() =>
        of([
          { id: 3, name: 'Gender' },
          { id: 7, name: 'PROFESSION' }
        ])
      ),
      getCodeValues: jest.fn(() =>
        of([
          { id: 10, name: 'Teacher', active: true },
          { id: 11, name: 'Farmer', active: true },
          { id: 12, name: 'Weaver', active: false }
        ])
      ),
      createCodeValue: jest.fn(() => of({ resourceId: 7, subResourceId: 42 }))
    };
    TestBed.configureTestingModule({
      providers: [
        FamilyMemberProfessionService,
        { provide: SystemService, useValue: systemService }
      ]
    });
    service = TestBed.inject(FamilyMemberProfessionService);
    notify = jest.spyOn(TestBed.inject(PendingApprovalService), 'notify').mockImplementation(() => undefined);
    owner = { professionIdOptions: [{ id: 10, name: 'Teacher' }] };
  });

  it('keeps a profession picked from the list', async () => {
    await expect(firstValueFrom(service.resolveProfessionId(10, '', owner))).resolves.toBe(10);
    expect(systemService.createCodeValue).not.toHaveBeenCalled();
  });

  it('adds a typed profession to the PROFESSION code and to a new options array', async () => {
    const before = owner.professionIdOptions;
    await expect(firstValueFrom(service.resolveProfessionId(NEW_PROFESSION, ' Tailor ', owner))).resolves.toBe(42);
    expect(systemService.getCodeValues).toHaveBeenCalledWith('7', true);
    expect(systemService.createCodeValue).toHaveBeenCalledWith('7', { name: 'Tailor', isActive: true });
    expect(owner.professionIdOptions).not.toBe(before);
    expect(owner.professionIdOptions).toContainEqual({ id: 42, name: 'Tailor' });
    expect(notify).not.toHaveBeenCalled();
  });

  it('keeps the form unchanged when the new profession waits for approval', async () => {
    const pending = { resourceId: 7, commandId: 99, rollbackTransaction: true };
    systemService.createCodeValue.mockReturnValue(of(pending));
    const before = owner.professionIdOptions;
    await expect(
      lastValueFrom(service.resolveProfessionId(NEW_PROFESSION, 'Tailor', owner).pipe(toArray()))
    ).resolves.toEqual([]);
    expect(notify).toHaveBeenCalledWith(pending);
    expect(owner.professionIdOptions).toBe(before);
  });

  it('reuses a listed profession with the same name', async () => {
    await expect(firstValueFrom(service.resolveProfessionId(NEW_PROFESSION, 'teacher', owner))).resolves.toBe(10);
    expect(systemService.getCodes).not.toHaveBeenCalled();
    expect(systemService.createCodeValue).not.toHaveBeenCalled();
  });

  it('reuses a profession added after the form loaded its options', async () => {
    await expect(firstValueFrom(service.resolveProfessionId(NEW_PROFESSION, 'FARMER', owner))).resolves.toBe(11);
    expect(systemService.createCodeValue).not.toHaveBeenCalled();
    expect(owner.professionIdOptions).toContainEqual({ id: 11, name: 'FARMER' });
  });

  it('does not reuse an inactive profession', async () => {
    await expect(firstValueFrom(service.resolveProfessionId(NEW_PROFESSION, 'weaver', owner))).resolves.toBe(42);
    expect(systemService.createCodeValue).toHaveBeenCalledWith('7', { name: 'weaver', isActive: true });
  });

  it('does not save a profession name made only of spaces', async () => {
    await expect(firstValueFrom(service.resolveProfessionId(NEW_PROFESSION, '   ', owner))).rejects.toThrow();
    expect(systemService.getCodes).not.toHaveBeenCalled();
  });
});

describe('linkNewProfessionField', () => {
  it('requires the typed profession only while New Profession is picked', () => {
    const form = new FormGroup({ professionId: new FormControl<any>(''), newProfession: new FormControl('') });
    const destroyRef = { onDestroy: () => () => {} } as unknown as DestroyRef;
    linkNewProfessionField(form, destroyRef);

    form.get('professionId').setValue(NEW_PROFESSION);
    expect(form.valid).toBe(false);
    form.get('newProfession').setValue('   ');
    expect(form.valid).toBe(false);
    form.get('newProfession').setValue(' Tailor ');
    expect(form.valid).toBe(true);

    form.get('professionId').setValue(10);
    expect(form.get('newProfession').value).toBe('');
    expect(form.valid).toBe(true);
  });
});
