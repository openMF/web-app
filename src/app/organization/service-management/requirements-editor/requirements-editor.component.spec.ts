/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { RequirementForm, createRequirementForm } from './requirement-form';
import { RequirementsEditorComponent } from './requirements-editor.component';

describe('RequirementsEditorComponent', () => {
  let fixture: ComponentFixture<RequirementsEditorComponent>;
  let rows: FormArray<RequirementForm>;

  const requirement = (id: number, name: string, extra = {}) =>
    createRequirementForm({
      id,
      name,
      requirementType: 'DOCUMENT',
      description: null,
      mandatory: true,
      displayOrder: id,
      documentTypeIds: [],
      ...extra
    });
  const names = () => rows.controls.map((row) => row.controls.name.value);
  const button = (label: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        RequirementsEditorComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } }
      ]
    });
    rows = new FormArray([
      requirement(1, 'ID'),
      requirement(2, 'Bill'),
      requirement(3, 'Folio')
    ]);
    fixture = TestBed.createComponent(RequirementsEditorComponent);
    fixture.componentRef.setInput('requirements', rows);
    fixture.componentRef.setInput('documentTypes', [
      { id: 21, name: 'Passport', active: true },
      { id: 22, name: 'Old card', active: false }
    ]);
    fixture.detectChanges();
  });

  it('adds an empty mandatory requirement that must be completed', () => {
    fixture.componentInstance.add();

    expect(rows.length).toBe(4);
    expect(rows.at(3).controls.mandatory.value).toBe(true);
    expect(rows.valid).toBe(false);
    expect(rows.dirty).toBe(true);
  });

  it('reorders by dropping and with the move buttons', () => {
    fixture.componentInstance.drop({ previousIndex: 0, currentIndex: 2 } as never);
    expect(names()).toEqual([
      'Bill',
      'Folio',
      'ID'
    ]);
    expect(rows.dirty).toBe(true);

    fixture.componentInstance.move(2, 1);
    expect(names()).toEqual([
      'Bill',
      'ID',
      'Folio'
    ]);
  });

  it('leaves the form untouched when a row is dropped where it was', () => {
    fixture.componentInstance.drop({ previousIndex: 1, currentIndex: 1 } as never);

    expect(names()).toEqual([
      'ID',
      'Bill',
      'Folio'
    ]);
    expect(rows.dirty).toBe(false);
  });

  it('only lets users without delete permission remove unsaved requirements', () => {
    fixture.componentRef.setInput('canRemoveSaved', false);
    fixture.componentInstance.add();

    expect(rows.controls.map((row) => fixture.componentInstance.canRemove(row))).toEqual([
      false,
      false,
      false,
      true
    ]);
  });

  it('keeps a type and document types it does not know selectable', () => {
    const row = requirement(4, 'Form', { requirementType: 'FORM', documentTypeIds: [
        22,
        99
      ] });

    expect(fixture.componentInstance.typeOptions(row)).toContain('FORM');
    expect(fixture.componentInstance.documentOptions(row).map((type) => type.id)).toEqual([
      21,
      22,
      99
    ]);
    expect(fixture.componentInstance.documentOptions(rows.at(0)).map((type) => type.id)).toEqual([21]);
  });

  it('renders accessible controls for every row', () => {
    expect(button('serviceManagement.requirements.moveUp').disabled).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.requirement').length).toBe(3);
  });
});
