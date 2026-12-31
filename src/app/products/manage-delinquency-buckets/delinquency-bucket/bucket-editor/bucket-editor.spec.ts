/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { CreateBucketComponent } from '../create-bucket/create-bucket.component';
import { EditBucketComponent } from '../edit-bucket/edit-bucket.component';
import { BucketEditor } from './bucket-editor';

const RANGES = [
  { id: 2, classification: 'Late', minimumAgeDays: 31, maximumAgeDays: 60 },
  { id: 1, classification: 'Early', minimumAgeDays: 1, maximumAgeDays: 30 },
  { id: 3, classification: 'Wide', minimumAgeDays: 20, maximumAgeDays: 90 }
];
const RULE = {
  frequency: 2,
  frequencyType: { id: 'MONTHS', code: 'frequencyType.months' },
  minimumPayment: 10.5,
  minimumPaymentType: { id: 'FLAT', code: 'minimumPaymentType.flat' }
};

describe('Delinquency bucket editor', () => {
  let productsService: { [method: string]: jest.Mock<(...args: any[]) => any> };
  let pendingApproval: { handle: jest.Mock<(...args: any[]) => boolean> };

  beforeEach(() => {
    productsService = {
      createDelinquencyBucket: jest.fn(() => of({ resourceId: 7 })),
      updateDelinquencyBucket: jest.fn(() => of({ resourceId: 5 }))
    };
    pendingApproval = { handle: jest.fn(() => false) };
  });

  function render<T extends BucketEditor>(component: Type<T>, bucketType: string, data: object): ComponentFixture<T> {
    const route = { snapshot: { data, queryParamMap: convertToParamMap({ bucketType }) } };
    TestBed.configureTestingModule({
      imports: [
        component,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: ProductsService, useValue: productsService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture;
  }

  const checkboxes = (fixture: ComponentFixture<unknown>): HTMLInputElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('.picker-rows input[type=checkbox]'));
  const submitButton = (fixture: ComponentFixture<unknown>): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button:not([type=button])');

  const pick = (fixture: ComponentFixture<unknown>, index: number) => {
    checkboxes(fixture)[index].click();
    fixture.detectChanges();
  };

  it('creates a regular bucket from the picked ranges', () => {
    const fixture = render(CreateBucketComponent, 'regular', { delinquencyBucketsTemplateData: RANGES });
    fixture.componentInstance.bucketForm.controls.name.setValue('Standard');
    fixture.componentInstance.bucketForm.markAsDirty();
    fixture.detectChanges();
    // Fineract refuses a bucket without ranges.
    expect(submitButton(fixture).disabled).toBe(true);

    pick(fixture, 0);
    expect(submitButton(fixture).disabled).toBe(false);
    submitButton(fixture).click();

    expect(productsService['createDelinquencyBucket']).toHaveBeenCalledWith({
      bucketType: 'REGULAR',
      name: 'Standard',
      ranges: [1]
    });
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      [
        '../',
        7
      ],
      expect.objectContaining({ queryParams: { bucketType: 'regular' } })
    );
  });

  it('blocks the ranges that overlap a picked one until it is removed', () => {
    const fixture = render(CreateBucketComponent, 'regular', { delinquencyBucketsTemplateData: RANGES });
    // Sorted by the first day: Early, Wide, Late.
    pick(fixture, 0);
    expect(checkboxes(fixture).map((checkbox) => checkbox.disabled)).toEqual([
      false,
      true,
      false
    ]);
    expect(fixture.nativeElement.querySelector('.picker-conflict').textContent).toContain('Early');

    pick(fixture, 0);
    expect(checkboxes(fixture).some((checkbox) => checkbox.disabled)).toBe(false);
  });

  it('requires and sends the payment rule of a working capital bucket', () => {
    const fixture = render(CreateBucketComponent, 'workingcapital', {
      delinquencyBucketsTemplateData: {
        rangesOptions: RANGES,
        frequencyTypeOptions: [RULE.frequencyType],
        minimumPaymentOptions: [RULE.minimumPaymentType]
      }
    });
    const component = fixture.componentInstance;
    component.bucketForm.controls.name.setValue('WC');
    component.bucketForm.markAsDirty();
    pick(fixture, 0);
    expect(component.canSubmit).toBe(false);

    const paymentRule = { frequency: 1, frequencyType: 'MONTHS', minimumPayment: 5, minimumPaymentType: 'FLAT' };
    component.bucketForm.controls.paymentRule.setValue(paymentRule);
    component.submit();
    expect(productsService['createDelinquencyBucket']).toHaveBeenCalledWith({
      bucketType: 'WORKING_CAPITAL',
      name: 'WC',
      minimumPaymentPeriodAndRule: paymentRule,
      ranges: [1]
    });
  });

  it('sends only once while the request is running, and can send again after it ended', () => {
    const answer = new Subject();
    productsService['createDelinquencyBucket'].mockReturnValueOnce(answer);
    const fixture = render(CreateBucketComponent, 'regular', { delinquencyBucketsTemplateData: RANGES });
    const component = fixture.componentInstance;
    component.bucketForm.controls.name.setValue('Standard');
    pick(fixture, 0);
    component.submit();
    component.submit();
    expect(productsService['createDelinquencyBucket']).toHaveBeenCalledTimes(1);
    answer.complete();
    expect(component.canSubmit).toBe(true);
  });

  it('starts an edit with the ranges of the bucket and needs a change', () => {
    const fixture = render(EditBucketComponent, 'regular', {
      delinquencyBucketsTemplateData: RANGES,
      delinquencyBucket: { id: 5, name: 'Standard', ranges: [RANGES[1]] }
    });
    expect(checkboxes(fixture)[0].checked).toBe(true);
    expect(submitButton(fixture).disabled).toBe(true);

    pick(fixture, 2);
    submitButton(fixture).click();
    expect(productsService['updateDelinquencyBucket']).toHaveBeenCalledWith(5, {
      bucketType: 'REGULAR',
      name: 'Standard',
      ranges: [
        1,
        2
      ]
    });
  });

  it('fills in the payment rule when a working capital bucket is edited', () => {
    const fixture = render(EditBucketComponent, 'workingcapital', {
      delinquencyBucketsTemplateData: { rangesOptions: RANGES },
      delinquencyBucket: { id: 5, name: 'WC', ranges: [RANGES[1]], minimumPaymentPeriodAndRule: RULE }
    });
    expect(fixture.componentInstance.payload.minimumPaymentPeriodAndRule).toEqual({
      frequency: 2,
      frequencyType: 'MONTHS',
      minimumPayment: 10.5,
      minimumPaymentType: 'FLAT'
    });
  });

  it('does not open the bucket when the change waits for approval', () => {
    pendingApproval.handle.mockReturnValue(true);
    const fixture = render(CreateBucketComponent, 'regular', { delinquencyBucketsTemplateData: RANGES });
    fixture.componentInstance.bucketForm.controls.name.setValue('Standard');
    pick(fixture, 0);
    fixture.componentInstance.submit();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it('offers no ranges when none exist', () => {
    const fixture = render(CreateBucketComponent, 'regular', { delinquencyBucketsTemplateData: [] });
    expect(fixture.nativeElement.querySelector('.picker-empty')).not.toBeNull();
    expect(submitButton(fixture).disabled).toBe(true);
  });
});
