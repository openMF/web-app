/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SharesAccountChargesStepComponent } from './shares-account-charges-step.component';

describe('SharesAccountChargesStepComponent', () => {
  let component: SharesAccountChargesStepComponent;
  let mockDialog: { open: jest.Mock };
  let sampleCharge: { id: number; name: string; amount: number };

  beforeEach(async () => {
    mockDialog = { open: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [SharesAccountChargesStepComponent],
      providers: [
        { provide: MatDialog, useValue: mockDialog },
        { provide: TranslateService, useValue: { instant: (k: string) => k } }
      ]
    })
      .overrideComponent(SharesAccountChargesStepComponent, { set: { template: '' } })
      .compileComponents();

    component = TestBed.createComponent(SharesAccountChargesStepComponent).componentInstance;
    sampleCharge = { id: 1, name: 'Share Fee', amount: 50 };
    component.chargesDataSource = [sampleCharge];
    component.pristine = true;
  });

  it('keeps pristine true when editCharge dialog is dismissed', () => {
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.editCharge(sampleCharge);

    expect(component.chargesDataSource).toEqual([sampleCharge]);
    expect(component.pristine).toBe(true);
  });

  it('keeps pristine true when deleteCharge dialog is dismissed', () => {
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.deleteCharge(sampleCharge);

    expect(component.chargesDataSource).toEqual([sampleCharge]);
    expect(component.pristine).toBe(true);
  });

  it('updates charge amount and marks pristine false when editCharge is confirmed', () => {
    mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { amount: 75 } } }) });

    component.editCharge(sampleCharge);

    expect(component.chargesDataSource).toEqual([{ ...sampleCharge, amount: 75 }]);
    expect(component.pristine).toBe(false);
  });

  it('removes charge and marks pristine false when deleteCharge is confirmed', () => {
    mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

    component.deleteCharge(sampleCharge);

    expect(component.chargesDataSource).toEqual([]);
    expect(component.pristine).toBe(false);
  });

  it('leaves list and pristine untouched when editing or deleting a missing charge', () => {
    const missing = { id: 99, name: 'Missing Fee', amount: 10 };

    mockDialog.open.mockReturnValueOnce({ afterClosed: () => of({ data: { value: { amount: 25 } } }) });
    component.editCharge(missing);
    expect(component.chargesDataSource).toEqual([sampleCharge]);
    expect(component.pristine).toBe(true);

    mockDialog.open.mockReturnValueOnce({ afterClosed: () => of({ delete: true }) });
    component.deleteCharge(missing);
    expect(component.chargesDataSource).toEqual([sampleCharge]);
    expect(component.pristine).toBe(true);
  });
});
