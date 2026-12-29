/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { TreasuryMoneyPipe } from './treasury-money.pipe';
import { TreasuryStatusComponent } from './treasury-status.component';

@Component({
  template: '<mifosx-treasury-status [group]="group()" [code]="code()" />',
  imports: [TreasuryStatusComponent]
})
class HostComponent {
  readonly group = input<'risk' | 'processing' | 'authorization' | 'integration'>('risk');
  readonly code = input('GREEN');
}

describe('treasury presentation', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        HostComponent
      ]
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', { treasury: { codes: { risk: { GREEN: 'Low (green)', RED: 'High (red)' } } } });
    translate.use('en-US');
  });

  describe('TreasuryMoneyPipe', () => {
    const show = (value: string | null, currency: string) =>
      TestBed.runInInjectionContext(() => new TreasuryMoneyPipe()).transform(value, currency);

    it('shows the usual digits of each currency', () => {
      expect(show('300.3', 'MXN')).toBe('300.30 MXN');
      expect(show('1500', 'JPY')).toBe('1,500 JPY');
      expect(show('0.000000', 'USD')).toBe('0.00 USD');
      expect(show('-12.5', 'USD')).toBe('-12.50 USD');
    });

    it('never rounds', () => {
      expect(show('9007199254740993.123456', 'MXN')).toBe('9,007,199,254,740,993.123456 MXN');
      expect(show('10.005000', 'MXN')).toBe('10.005 MXN');
    });

    it('uses the separators of the language', () => {
      translate.use('de-DE');
      expect(show('1234567.8', 'MXN')).toBe('1.234.567,80 MXN');
    });

    it('does not turn a missing or unreadable amount into zero', () => {
      expect(show(null, 'MXN')).toBe('—');
      expect(show('NaN', 'MXN')).toBe('—');
    });
  });

  describe('TreasuryStatusComponent', () => {
    function status(group: 'risk' | 'processing' | 'authorization' | 'integration', code: string) {
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentRef.setInput('group', group);
      fixture.componentRef.setInput('code', code);
      fixture.detectChanges();
      const element = (fixture.nativeElement as HTMLElement).querySelector('mifosx-treasury-status')!;
      return { tone: element.className, text: element.textContent!, icon: element.querySelector('mat-icon')! };
    }

    it('says a risk in words, with an icon next to them', () => {
      const red = status('risk', 'RED');

      expect(red.text).toContain('High (red)');
      expect(red.tone).toContain('error');
      expect(red.icon.getAttribute('aria-hidden')).toBe('true');
    });

    it('shows a code it does not know instead of hiding it', () => {
      expect(status('processing', 'NEW_STATUS').text).toContain('NEW_STATUS');
    });

    it('does not present a sent batch or a configured bank as a success', () => {
      expect(status('processing', 'TRANSMITTED').tone).toContain('info');
      expect(status('integration', 'PRODUCTION').tone).toContain('info');
    });
  });
});
