/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it } from '@jest/globals';

import { CreditParametricScore, normalizeParametricScore } from '../../models/credit-origination-board.model';
import { CreditOriginationProjectionComponent } from './credit-origination-projection.component';

describe('CreditOriginationProjectionComponent', () => {
  let fixture: ComponentFixture<CreditOriginationProjectionComponent>;
  const text = () => fixture.nativeElement.textContent as string;

  function show(score: Record<string, unknown>): void {
    TestBed.configureTestingModule({ imports: [
        CreditOriginationProjectionComponent,
        TranslateModule.forRoot()
      ] });
    fixture = TestBed.createComponent(CreditOriginationProjectionComponent);
    fixture.componentRef.setInput(
      'score',
      normalizeParametricScore({ state: 'IN_PROGRESS', maxPoints: 100, ...score }) as CreditParametricScore
    );
    fixture.detectChanges();
  }

  const projection = {
    minimumPoints: 80,
    maximumPoints: 100,
    provisional: false,
    possibleOutcomes: ['PRE_APPROVED'],
    guaranteedOutcome: 'PRE_APPROVED',
    pendingComponents: [
      'SYNTAGE',
      'SAT'
    ],
    scenarios: [
      {
        points: 100,
        outcome: 'PRE_APPROVED',
        blocks: [
          { component: 'SYNTAGE', points: 15 },
          { component: 'SAT', points: 5 }
        ]
      }
    ]
  };

  it('shows the range and a secured outcome, and says it is not the final score', () => {
    show({ projection });

    expect(fixture.nativeElement.querySelector('.metric').textContent.replace(/\s+/g, '')).toBe('80–100/100');
    expect(text()).toContain('creditOrigination.projection.guaranteed');
    expect(text()).toContain('creditOrigination.projection.notFinal');
    expect(fixture.nativeElement.querySelector('.scenarios li').textContent).toContain('+15');
    const range = fixture.nativeElement.querySelector('.scale-range') as HTMLElement;
    expect(range.style.width).toBe('20%');
    expect(fixture.nativeElement.querySelector('[role="img"]').getAttribute('aria-label')).toBeTruthy();
  });

  it('keeps hypothetical points apart: no outcome is secured while a filter is pending', () => {
    show({ state: 'FILTERS_PENDING', projection: { ...projection, provisional: true } });

    expect(text()).toContain('creditOrigination.projection.provisional');
    expect(text()).not.toContain('creditOrigination.projection.guaranteed');
  });

  it('treats a projection that does not say whether it is official as hypothetical', () => {
    const { provisional: _provisional, ...unmarked } = projection;
    show({ projection: unmarked });

    expect(text()).toContain('creditOrigination.projection.provisional');
  });

  it.each([
    [
      'IN_PROGRESS',
      undefined,
      'creditOrigination.projection.unavailable'
    ],
    [
      'IN_PROGRESS',
      { ...projection, minimumPoints: 101 },
      'creditOrigination.projection.unavailable'
    ],
    [
      'PAUSED',
      undefined,
      'creditOrigination.projection.paused'
    ]
  ])('shows no range for a %s score with projection %#', (state, value, message) => {
    show({ state, projection: value });

    expect(text()).toContain(message);
    expect(fixture.nativeElement.querySelector('.scale')).toBeNull();
  });
});
