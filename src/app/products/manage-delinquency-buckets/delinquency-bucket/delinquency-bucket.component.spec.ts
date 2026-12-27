/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { DelinquencyBucketComponent } from './delinquency-bucket.component';

const BUCKETS = [
  {
    id: 2,
    name: 'With a gap',
    bucketType: { id: 'WORKING_CAPITAL' },
    ranges: [
      { id: 3, classification: 'Late', minimumAgeDays: 61, maximumAgeDays: 90 },
      { id: 1, classification: 'Early', minimumAgeDays: 1, maximumAgeDays: 30 }
    ]
  },
  {
    id: 1,
    name: 'Complete',
    bucketType: { id: 'REGULAR' },
    ranges: [{ id: 4, classification: 'Any', minimumAgeDays: 1 }]
  }
];

describe('DelinquencyBucketComponent', () => {
  function render(delinquencyBuckets: object[]): ComponentFixture<DelinquencyBucketComponent> {
    TestBed.configureTestingModule({
      imports: [
        DelinquencyBucketComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of({ delinquencyBuckets }), snapshot: { queryParamMap: convertToParamMap({}) } }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    const fixture = TestBed.createComponent(DelinquencyBucketComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows a lane per bucket with its gaps', () => {
    const { componentInstance, nativeElement } = render(BUCKETS);
    expect(nativeElement.querySelectorAll('.buckets-lane')).toHaveLength(2);
    expect(
      componentInstance.lanes().map(({ name, gaps }) => [
        name,
        gaps
      ])
    ).toEqual([
      [
        'Complete',
        ''
      ],
      [
        'With a gap',
        '31 – 60'
      ]
    ]);
    expect(nativeElement.querySelectorAll('.buckets-lane')[1].getAttribute('href')).toContain(
      'bucketType=workingcapital'
    );
  });

  it('looks up the range of a day in every bucket', () => {
    const { componentInstance } = render(BUCKETS);
    const matches = () => componentInstance.lanes().map(({ match }) => match?.classification);
    componentInstance.setDay('75');
    expect(matches()).toEqual([
      'Any',
      'Late'
    ]);
    componentInstance.setDay(45);
    expect(matches()).toEqual([
      'Any',
      undefined
    ]);
    // An empty field keeps the last day, and a day after the timeline is still looked up.
    componentInstance.setDay('');
    expect(componentInstance.day()).toBe(45);
    componentInstance.setDay(5000);
    expect(matches()[0]).toBe('Any');
    expect(componentInstance.sliderDay()).toBe(componentInstance.scale().end);
  });

  it('marks the slider only for a day after the end of the scale', () => {
    // The scale ends at day 90, the last day of the last range.
    const fixture = render([BUCKETS[0]]);
    const slider: HTMLElement = fixture.nativeElement.querySelector('mat-slider');
    const isBeyond = (day: number) => {
      fixture.componentInstance.setDay(day);
      fixture.detectChanges();
      return slider.classList.contains('buckets-slider-beyond');
    };
    expect(isBeyond(90)).toBe(false);
    expect(isBeyond(5000)).toBe(true);
    expect(fixture.componentInstance.day()).toBe(5000);
    expect(fixture.componentInstance.lanes()[0].match).toBeUndefined();
    expect(isBeyond(45)).toBe(false);
  });

  it('shows the last valid day again when the field is left empty or invalid', () => {
    const fixture = render(BUCKETS);
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.buckets-day input');
    const type = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    type('45');
    for (const value of [
      '',
      '0'
    ]) {
      type(value);
      expect(input.value).toBe(value);
      input.dispatchEvent(new Event('blur'));
      expect(input.value).toBe('45');
    }
  });

  it('searches the types again when the language changes', () => {
    const { componentInstance } = render(BUCKETS);
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', { labels: { catalogs: { Regular: 'Regular' } } });
    translateService.setTranslation('fr', { labels: { catalogs: { Regular: 'Régulier' } } });
    translateService.use('en');
    componentInstance.searchControl.setValue('régulier');
    expect(componentInstance.lanes()).toEqual([]);
    translateService.use('fr');
    expect(componentInstance.lanes().map(({ id }) => id)).toEqual([1]);
  });

  it('searches the names and classifications', () => {
    const fixture = render(BUCKETS);
    fixture.componentInstance.searchControl.setValue('early');
    expect(fixture.componentInstance.lanes().map(({ id }) => id)).toEqual([2]);
    fixture.componentInstance.searchControl.setValue('nothing like this');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.buckets-message')).not.toBeNull();
  });

  it('shows a message when there are no buckets', () => {
    const { nativeElement } = render([]);
    expect(nativeElement.querySelector('.buckets-message')).not.toBeNull();
    expect(nativeElement.querySelector('mat-slider')).toBeNull();
  });
});
