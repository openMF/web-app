/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { SettingsService } from 'app/settings/settings.service';
import { normalizeFileRetention } from 'app/loans/models/credit-origination-board.model';
import { CreditFileRetentionComponent } from './credit-file-retention.component';
import { fileFixture } from './regulatory.fixtures';

describe('CreditFileRetentionComponent', () => {
  let fixture: ComponentFixture<CreditFileRetentionComponent>;
  const element = (): HTMLElement => fixture.nativeElement;
  const text = () => element().textContent!.replace(/\s+/g, ' ');

  function show(overrides: Record<string, unknown> = {}, today = '2026-12-18', language = 'en-US'): void {
    TestBed.configureTestingModule({
      imports: [
        CreditFileRetentionComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, {
      filesRetention: {
        remaining: 'Left: {{period}}',
        today: 'Today {{date}}',
        deletion: { blockedUntil: 'Blocked until {{date}}' }
      }
    });
    translate.use(language);
    fixture = TestBed.createComponent(CreditFileRetentionComponent);
    const retention = normalizeFileRetention({ ...(fileFixture().retention as object), ...overrides });
    fixture.componentRef.setInput('retention', retention);
    fixture.componentRef.setInput('today', today);
    fixture.detectChanges();
  }

  it('shows the ten years after the end of the obligations and what is left of them', () => {
    show();
    expect(text()).toContain('15 December 2026');
    expect(text()).toContain('15 December 2036');
    expect(text()).toContain('Left: 9 years, 11 months, 27 days');
    expect(Array.from(element().querySelectorAll('.years li')).map((year) => year.textContent)).toEqual([
      '2026',
      '2027',
      '2028',
      '2029',
      '2030',
      '2031',
      '2032',
      '2033',
      '2034',
      '2035',
      '2036'
    ]);
  });

  it('words the time left in the language of the user', () => {
    show({}, '2026-12-18', 'es-MX');
    expect(text()).toContain('Left: 9 años, 11 meses y 27 días');
  });

  it('is only a protected state: the delete button is disabled and has no action', () => {
    show();
    const button = element().querySelector('button')!;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Blocked until 15 December 2036');
    expect(text()).toContain('filesRetention.protected');
    expect(text()).toContain('filesRetention.deletion.RETENTION_ACTIVE');
  });

  it.each([
    'LEGAL_HOLD',
    'LEGAL_HOLD_UNKNOWN',
    'RETENTION_UNKNOWN',
    'OBLIGATIONS_NOT_TERMINATED'
  ])('explains %s without promising a date', (deletionBlock) => {
    show({ deletionBlock, legalHold: deletionBlock === 'LEGAL_HOLD' ? true : undefined });
    expect(text()).toContain(`filesRetention.deletion.${deletionBlock}`);
    expect(element().querySelector('button')!.textContent).toContain('filesRetention.deletion.blocked');
    expect(element().querySelector('button')!.disabled).toBe(true);
  });

  it('treats a block it does not know as protected', () => {
    show({ deletionBlock: 'FUTURE_BLOCK' });
    expect(text()).toContain('filesRetention.deletion.RETENTION_UNKNOWN');
    expect(text()).not.toContain('FUTURE_BLOCK');
  });

  it('never offers deletion after the period either', () => {
    show({ status: 'PERIOD_ENDED', deletionBlock: undefined }, '2037-01-01');
    expect(element().querySelector('button')!.disabled).toBe(true);
    expect(text()).toContain('filesRetention.deletion.readOnly');
    expect(text()).not.toContain('filesRetention.protected');
    expect(text()).not.toContain('Left:');
  });

  it('draws no period while the end of the obligations is not recorded', () => {
    show({
      status: 'UNKNOWN',
      reason: 'TERMINATION_DATE_UNKNOWN',
      terminatedOn: undefined,
      retainUntil: undefined,
      legalHold: undefined,
      extended: undefined,
      deletionBlock: 'RETENTION_UNKNOWN'
    });
    expect(element().querySelector('.period')).toBeNull();
    expect(text()).toContain('creditOrigination.fields.notRecorded');
    expect(text()).toContain('creditOrigination.regulatory.reasons.TERMINATION_DATE_UNKNOWN');
    expect(text()).toContain('filesRetention.notReported');
  });

  it('names the reason of an extension', () => {
    show({ retainUntil: '2040-06-30', extended: true, extensionReason: 'LITIGATION' });
    expect(text()).toContain('30 June 2040');
    expect(text()).toContain('creditOrigination.regulatory.retention.extensions.LITIGATION');
    expect(element().querySelectorAll('.years li').length).toBeLessThan(12);
    expect(element().querySelector('.years li:last-child')!.textContent).toBe('2040');
  });
});
