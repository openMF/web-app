/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Office } from 'app/organization/offices/office-node.model';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateHolidayComponent } from './create-holiday.component';

describe('CreateHolidayComponent', () => {
  /**
   * Head Office
   *   Branch A (EXT-A)
   *     Sub Office A1
   *   Branch B
   */
  const offices: Office[] = [
    { id: 1, name: 'Head Office', hierarchy: '.' },
    { id: 2, name: 'Branch A', hierarchy: '.2.', parentId: 1, externalId: 'EXT-A' },
    { id: 3, name: 'Branch B', hierarchy: '.3.', parentId: 1 },
    { id: 4, name: 'Sub Office A1', hierarchy: '.2.4.', parentId: 2 }
  ];

  function setup(officesData: Office[] = offices, dateFormat = 'dd MMMM yyyy') {
    const organizationService = { createHoliday: jest.fn().mockReturnValue(of({ resourceId: 9 })) };
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ offices: officesData, holidayTemplate: [] }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: OrganizationService, useValue: organizationService },
        { provide: SettingsService, useValue: { dateFormat, language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDateAsString: jest.fn((date: Date) => date.toISOString()) } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn().mockReturnValue(false) } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateHolidayComponent());
    component.ngOnInit();
    return { component, organizationService };
  }

  /** Names of the rows shown in the tree. */
  const rowNames = (component: CreateHolidayComponent) => component.officeRows.map((row) => row.node.name);

  /** Row of the tree for the given office. */
  const row = (component: CreateHolidayComponent, name: string) =>
    component.officeRows.find((officeRow) => officeRow.node.name === name);

  /** Office of the tree with the given name. */
  const office = (component: CreateHolidayComponent, name: string) =>
    component.officeNodes.find((node) => node.name === name);

  /** Fills in every required field except the offices. */
  const fillOtherFields = (component: CreateHolidayComponent) =>
    component.holidayForm.patchValue({
      name: 'New Year',
      fromDate: new Date(2027, 0, 1),
      toDate: new Date(2027, 0, 1),
      reschedulingType: 1
    });

  it('shows the first level of sub-offices', () => {
    const { component } = setup();

    expect(rowNames(component)).toEqual([
      'Head Office',
      'Branch A',
      'Branch B'
    ]);
    expect(row(component, 'Head Office').expanded).toBe(true);
    expect(row(component, 'Branch A').expandable).toBe(true);
    expect(row(component, 'Branch A').expanded).toBe(false);
  });

  it('shows the offices at the top level when the list does not include the head office', () => {
    const { component } = setup(offices.filter((officeData) => officeData.id !== 1));

    expect(component.treeData.map((node) => node.name)).toEqual([
      'Branch A',
      'Branch B'
    ]);
    expect(rowNames(component)).toEqual([
      'Branch A',
      'Sub Office A1',
      'Branch B'
    ]);
  });

  it('selects the sub-offices with an office, and sets the offices in the order of the tree', () => {
    const { component } = setup();

    component.toggleOffice(office(component, 'Branch A'));

    expect(component.holidayForm.value.offices).toEqual([
      2,
      4
    ]);
    expect(row(component, 'Branch A').checked).toBe(true);
    expect(row(component, 'Head Office').checked).toBe(false);
    expect(row(component, 'Head Office').partlySelected).toBe(true);
  });

  it('selects the whole branch of a partly-selected office, and unselects it once fully selected', () => {
    const { component } = setup();
    component.toggleOffice(office(component, 'Branch A'));

    component.toggleOffice(office(component, 'Head Office'));

    expect(component.holidayForm.value.offices).toEqual([
      1,
      2,
      4,
      3
    ]);
    expect(row(component, 'Head Office').checked).toBe(true);
    expect(row(component, 'Head Office').partlySelected).toBe(false);

    component.toggleOffice(office(component, 'Head Office'));

    expect(component.holidayForm.value.offices).toEqual([]);
    expect(row(component, 'Head Office').partlySelected).toBe(false);
  });

  it('searches by office name and opens the offices that contain the matches', () => {
    const { component } = setup();

    component.officeSearch.setValue('sub office');

    expect(rowNames(component)).toEqual([
      'Head Office',
      'Branch A',
      'Sub Office A1'
    ]);
    expect(component.matchingOffices.map((node) => node.name)).toEqual(['Sub Office A1']);
  });

  it('searches by external ID', () => {
    const { component } = setup();

    component.officeSearch.setValue('ext-a');

    expect(component.matchingOffices.map((node) => node.name)).toEqual(['Branch A']);
  });

  it('restores the expanded offices once the search is cleared', () => {
    const { component } = setup();

    component.officeSearch.setValue('sub office');
    component.officeSearch.setValue('');

    expect(rowNames(component)).toEqual([
      'Head Office',
      'Branch A',
      'Branch B'
    ]);
  });

  it('selects all and clears only the offices that match the search', () => {
    const { component } = setup();
    component.officeSearch.setValue('branch');

    component.selectAllOffices();

    expect(component.holidayForm.value.offices).toEqual([
      2,
      3
    ]);

    component.officeSearch.setValue('branch b');
    component.clearOffices();

    expect(component.holidayForm.value.offices).toEqual([2]);
  });

  it('shows a parent as partly selected after clearing one of its sub-offices while searching', () => {
    const { component } = setup();
    component.selectAllOffices();

    component.officeSearch.setValue('sub office');
    component.clearOffices();

    expect(component.holidayForm.value.offices).toEqual([
      1,
      2,
      3
    ]);
    expect(row(component, 'Head Office').selected).toBe(true);
    expect(row(component, 'Head Office').checked).toBe(false);
    expect(row(component, 'Head Office').partlySelected).toBe(true);
    expect(row(component, 'Branch A').partlySelected).toBe(true);
  });

  it('shows "Select at least one office" once the other fields are filled in, even if the offices were not touched', () => {
    const { component } = setup();

    expect(component.showOfficesError).toBe(false);

    fillOtherFields(component);

    expect(component.holidayForm.controls.offices.touched).toBe(false);
    expect(component.showOfficesError).toBe(true);

    component.toggleOffice(office(component, 'Branch B'));

    expect(component.showOfficesError).toBe(false);
  });

  it('shows "Select at least one office" when every office is unselected', () => {
    const { component } = setup();

    component.toggleOffice(office(component, 'Branch B'));
    component.toggleOffice(office(component, 'Branch B'));

    expect(component.showOfficesError).toBe(true);
  });

  it('sends the selected offices with the holiday', () => {
    const { component, organizationService } = setup();
    fillOtherFields(component);
    component.toggleOffice(office(component, 'Branch A'));

    component.submit();

    expect(organizationService.createHoliday).toHaveBeenCalledWith(
      expect.objectContaining({
        offices: [
          { officeId: 2 },
          { officeId: 4 }
        ]
      })
    );
  });

  it('sends the format the dates are written in, not the date format setting', () => {
    const { component, organizationService } = setup(offices, 'dd/MM/yyyy');
    fillOtherFields(component);
    component.toggleOffice(office(component, 'Branch B'));

    component.submit();

    expect(organizationService.createHoliday).toHaveBeenCalledWith(
      expect.objectContaining({ dateFormat: 'dd MMMM yyyy', locale: 'en' })
    );
  });
});
