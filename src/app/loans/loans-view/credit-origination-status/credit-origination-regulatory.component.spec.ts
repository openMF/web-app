/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it } from '@jest/globals';

import { SettingsService } from 'app/settings/settings.service';
import { normalizeCreditOriginationBoard } from '../../models/credit-origination-board.model';
import { CreditOriginationRegulatoryComponent } from './credit-origination-regulatory.component';

describe('CreditOriginationRegulatoryComponent', () => {
  let fixture: ComponentFixture<CreditOriginationRegulatoryComponent>;
  const rule = (name: string) => fixture.nativeElement.querySelector(`[data-rule="${name}"]`) as HTMLElement;
  const badge = (name: string) => rule(name).querySelector('.rule-header .pill')?.textContent?.trim();

  function show(regulatory: Record<string, unknown>): void {
    const board = normalizeCreditOriginationBoard({ creditApplicationId: 1, clientId: 2, stages: [], regulatory });
    TestBed.configureTestingModule({
      imports: [
        CreditOriginationRegulatoryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm', language: { code: 'en' } }
        }
      ]
    });
    fixture = TestBed.createComponent(CreditOriginationRegulatoryComponent);
    fixture.componentRef.setInput('regulatory', board?.regulatory);
    fixture.detectChanges();
  }

  it('says what an unmet rule blocks and why', () => {
    show({
      updatedBureau: {
        status: 'MISSING_AUTHORIZATION',
        reason: 'AUTHORIZATION_NOT_RECORDED',
        consultedOn: '2026-12-11T10:00:00Z',
        blocks: 'PROPOSAL'
      },
      c0441: {
        status: 'INCOMPLETE',
        reason: 'DATA_INCOMPLETE',
        effectiveFrom: '2028-01-01',
        eventDate: '2028-01-01',
        blocks: 'WON'
      }
    });

    expect(badge('updated-bureau')).toBe('creditOrigination.regulatory.blocksProposal');
    expect(rule('updated-bureau').textContent).toContain('creditOrigination.bureau.reasons.AUTHORIZATION_NOT_RECORDED');
    expect(rule('updated-bureau').textContent).toContain('11 December 2026');
    expect(badge('c0441')).toBe('creditOrigination.regulatory.blocksWon');
    expect(rule('c0441').textContent).toContain('creditOrigination.regulatory.reasons.DATA_INCOMPLETE');
    expect(rule('c0441').textContent).toContain('01 January 2028');
  });

  it('tells a date before the rule from a permanent exemption, and unknown from both', () => {
    show({ c0441: { status: 'NOT_APPLICABLE', reason: 'BEFORE_EFFECTIVE_DATE', eventDate: '2027-12-31' } });
    expect(badge('c0441')).toBe('creditOrigination.regulatory.notYetApplicable');

    TestBed.resetTestingModule();
    show({ c0441: { status: 'NOT_APPLICABLE', reason: 'CUSTOMER_PROFILE' } });
    expect(badge('c0441')).toBe('creditOrigination.scoring.statuses.NOT_APPLICABLE');

    TestBed.resetTestingModule();
    show({ c0441: { status: 'UNKNOWN', reason: 'CREDIT_CLASS_UNKNOWN' } });
    expect(badge('c0441')).toBe('creditOrigination.guidance.notVerified');
    expect(rule('c0441').textContent).toContain('creditOrigination.regulatory.reasons.CREDIT_CLASS_UNKNOWN');
  });

  it('lists the evidence a microcredit still needs', () => {
    show({
      microcredit: {
        status: 'INCOMPLETE',
        applicable: true,
        items: [
          { document: 'PAYMENT_CAPACITY_ANALYSIS', status: 'INDEXED' },
          { document: 'VERIFICATION_VISIT', status: 'MISSING' }
        ]
      }
    });

    expect(badge('microcredit')).toBe('creditOrigination.regulatory.incomplete');
    expect(Array.from(rule('microcredit').querySelectorAll('dd'), (item: Element) => item.textContent?.trim())).toEqual(
      [
        'creditOrigination.fileIndex.statuses.INDEXED',
        'creditOrigination.fileIndex.statuses.MISSING'
      ]
    );
  });

  it('shows the retention period with its hold and never presents an unreported hold as absent', () => {
    show({
      retention: {
        status: 'ACTIVE',
        periodYears: 10,
        terminatedOn: '2026-03-15',
        retainUntil: '2036-03-15',
        legalHold: true,
        extended: true,
        extensionReason: 'LITIGATION'
      }
    });
    expect(badge('retention')).toBe('creditOrigination.regulatory.retention.active');
    expect(rule('retention').textContent).toContain('15 March 2036');
    expect(rule('retention').textContent).toContain('labels.buttons.Yes');
    expect(rule('retention').textContent).toContain('creditOrigination.regulatory.retention.extensions.LITIGATION');

    TestBed.resetTestingModule();
    show({ retention: { status: 'UNKNOWN', reason: 'LEGAL_HOLD_UNKNOWN', retainUntil: '2026-03-15' } });
    expect(badge('retention')).toBe('creditOrigination.guidance.notVerified');
    expect(rule('retention').textContent).not.toContain('labels.buttons.No');
    expect(rule('retention').textContent).toContain('creditOrigination.unavailable');
  });
});
