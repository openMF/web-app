/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { config, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ShareProductMarketPriceStepComponent } from './share-product-market-price-step.component';

describe('ShareProductMarketPriceStepComponent', () => {
  let component: ShareProductMarketPriceStepComponent;
  let fixture: ComponentFixture<ShareProductMarketPriceStepComponent>;
  let mockDialog: { open: jest.Mock };
  let formBuilder: UntypedFormBuilder;
  let markForCheckSpy: jest.SpyInstance;

  beforeEach(async () => {
    mockDialog = {
      open: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [ShareProductMarketPriceStepComponent],
      providers: [
        UntypedFormBuilder,
        { provide: MatDialog, useValue: mockDialog },
        { provide: Dates, useValue: { formatDate: jest.fn((d: any) => String(d)) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } }
      ]
    })
      .overrideComponent(ShareProductMarketPriceStepComponent, {
        set: { template: '' }
      })
      .compileComponents();

    formBuilder = TestBed.inject(UntypedFormBuilder);
    fixture = TestBed.createComponent(ShareProductMarketPriceStepComponent);
    component = fixture.componentInstance;
    component.marketPricePeriods.push(
      formBuilder.group({
        fromDate: ['2026-01-01'],
        shareValue: [10]
      })
    );
    component.shareProductMarketPriceForm.markAsPristine();
    markForCheckSpy = jest.spyOn((component as any).cdr, 'markForCheck');
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  describe('dialog dismissed (undefined result)', () => {
    it('should ignore undefined result in addMarketPricePeriod without throwing', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.addMarketPricePeriod();
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.marketPricePeriods.length).toBe(1);
      expect(component.shareProductMarketPriceForm.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in editMarketPricePeriod without throwing', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.editMarketPricePeriod(0);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.marketPricePeriods.at(0).value).toEqual({
        fromDate: '2026-01-01',
        shareValue: 10
      });
      expect(component.shareProductMarketPriceForm.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in deleteMarketPricePeriod without throwing', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.deleteMarketPricePeriod(0);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.marketPricePeriods.length).toBe(1);
      expect(component.shareProductMarketPriceForm.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));
  });

  describe('dialog confirmed', () => {
    it('should push new period and mark form dirty in addMarketPricePeriod', () => {
      const newGroup: UntypedFormGroup = formBuilder.group({
        fromDate: ['2026-02-01'],
        shareValue: [20]
      });
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: newGroup }) });

      component.addMarketPricePeriod();

      expect(component.marketPricePeriods.length).toBe(2);
      expect(component.marketPricePeriods.at(1).value).toEqual({
        fromDate: '2026-02-01',
        shareValue: 20
      });
      expect(component.shareProductMarketPriceForm.dirty).toBe(true);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should patch period and mark form dirty in editMarketPricePeriod', () => {
      const updatedGroup: UntypedFormGroup = formBuilder.group({
        fromDate: ['2026-03-01'],
        shareValue: [25]
      });
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: updatedGroup }) });

      component.editMarketPricePeriod(0);

      expect(component.marketPricePeriods.at(0).value).toEqual({
        fromDate: '2026-03-01',
        shareValue: 25
      });
      expect(component.shareProductMarketPriceForm.dirty).toBe(true);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should remove period and mark form dirty in deleteMarketPricePeriod', () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.deleteMarketPricePeriod(0);

      expect(component.marketPricePeriods.length).toBe(0);
      expect(component.shareProductMarketPriceForm.dirty).toBe(true);
      expect(markForCheckSpy).toHaveBeenCalled();
    });
  });
});
