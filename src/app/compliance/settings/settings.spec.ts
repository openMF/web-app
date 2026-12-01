/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ComplianceService } from '../compliance.service';
import { changeLine, legacyChanges } from './settings-changes.component';
import { SettingsGroupComponent, isoDay } from './settings-group.component';
import { SETTINGS_SENTENCES, SentenceField, sentenceOf, sentenceParts, structuringFloor } from './settings-sentences';

const WORDS: Record<string, string> = {
  'compliance.settings.sentence.ttrLine': "Report a member's cash of [1] or more in one day, in or out.",
  'compliance.settings.sentence.structuring':
    'Watch for deposits split to stay under the threshold: each from [1] of the line, over [2] days.',
  'compliance.settings.sentence.kymGateEnabled': "Stop money going out while a member's KYM is incomplete.",
  'compliance.settings.sentence.atLineCountsAs': 'A member exactly at the line is [1].',
  'compliance.settings.choice.HIGH': 'high risk',
  'compliance.settings.on': 'on',
  'compliance.settings.off': 'off',
  'compliance.settings.empty': '(empty)'
};
const translate = { instant: (k: string) => WORDS[k] ?? k } as unknown as TranslateService;

describe('Compliance settings as sentences (ADR-0063)', () => {
  describe('sentenceParts', () => {
    const a: SentenceField = { key: 'structuringBandPercent', kind: 'percent' };
    const b: SentenceField = { key: 'structuringWindowDays', kind: 'number' };

    it('puts each field where its marker is', () => {
      const parts = sentenceParts('Each from [1] of the line, over [2] days.', [
        a,
        b
      ]);
      expect(parts).toEqual([
        { text: 'Each from ' },
        { field: a },
        { text: ' of the line, over ' },
        { field: b },
        { text: ' days.' }
      ]);
    });

    it('follows the order a language puts the markers in', () => {
      const parts = sentenceParts('[2] दिनभित्र, सीमाको [1] देखि', [
        a,
        b
      ]);
      expect(parts[0]).toEqual({ field: b });
      expect(parts[2]).toEqual({ field: a });
    });

    it('keeps a sentence without markers as words', () => {
      expect(sentenceParts('We run a remittance service.', [])).toEqual([{ text: 'We run a remittance service.' }]);
    });

    it('drops a marker with no field rather than failing', () => {
      expect(sentenceParts('A [3] B', [a])).toEqual([
        { text: 'A ' },
        { text: ' B' }
      ]);
    });
  });

  it('reads a change recorded before reasons existed', () => {
    expect(legacyChanges('{goamlEntityId=4321, goamlBranchCode=null}')).toEqual({
      goamlEntityId: '4321',
      goamlBranchCode: null
    });
    expect(legacyChanges('{paymentClasses={3=CASH}}')).toBeNull();
    expect(legacyChanges('something else')).toBeNull();
  });

  it('sends a date as the day it shows', () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('works out the lowest split deposit watched', () => {
    expect(structuringFloor(1000000, 90)).toBe(900000);
    expect(structuringFloor(1000000, 33)).toBe(330000);
  });

  it('finds the sentence of every setting, each setting once', () => {
    const keys = Object.values(SETTINGS_SENTENCES)
      .flat()
      .flatMap((s) => s.fields.map((f) => f.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect(sentenceOf('structuringWindowDays')?.id).toBe('structuring');
    expect(sentenceOf('secondApproverAbove')).toBeUndefined();
  });

  describe('the new money needed for another yearly alert', () => {
    const KEY = 'yearlyAlertAgainAmount';
    const everySetting = Object.fromEntries(
      SETTINGS_SENTENCES.UNUSUAL.flatMap((s) => s.fields).map((f) => [
        f.key,
        f.kind === 'choice' ? f.options![0] : f.kind === 'switch' ? true : (f.min ?? 1)
      ])
    );

    function open(settings: Record<string, unknown>): SettingsGroupComponent {
      const view = { settings, policyDefaults: {}, paymentTypes: [] as unknown[] };
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ComplianceService,
            useValue: {
              loadAccess: () => of({ permissions: ['UPDATE_AMLSETTINGS'] }),
              settings: () => of(view),
              settingsEffect: () => of(null)
            }
          },
          { provide: ActivatedRoute, useValue: { data: of({ group: 'UNUSUAL' }) } },
          { provide: TranslateService, useValue: translate },
          { provide: MatDialog, useValue: {} },
          { provide: MatSnackBar, useValue: {} }
        ]
      });
      const component = TestBed.runInInjectionContext(() => new SettingsGroupComponent());
      component.ngOnInit();
      return component;
    }

    it('is asked for when the server sends it', () => {
      const c = open(everySetting);
      expect(c.sentences().map((s) => s.id)).toContain(KEY);
      expect(c.form.get(KEY)).not.toBeNull();
      expect(c.form.valid).toBe(true);
    });

    it('is left out for an older server, so the rest of the tab still saves', () => {
      const { [KEY]: _, ...older } = everySetting;
      const c = open(older);
      expect(c.sentences().map((s) => s.id)).not.toContain(KEY);
      expect(c.form.get(KEY)).toBeNull();
      expect(c.form.valid).toBe(true);
    });
  });

  describe('a change reads as the rule it set', () => {
    it('with the amount in place', () => {
      expect(changeLine(translate, 'ttrLine', '900000')).toBe(
        "Report a member's cash of Rs 9,00,000 or more in one day, in or out."
      );
    });

    it('with only the changed field filled in a two-field sentence', () => {
      expect(changeLine(translate, 'structuringWindowDays', '5')).toBe(
        'Watch for deposits split to stay under the threshold: each from … of the line, over 5 days.'
      );
    });

    it('with a choice in words', () => {
      expect(changeLine(translate, 'atLineCountsAs', 'HIGH')).toBe('A member exactly at the line is high risk.');
    });

    it('with a switch on or off', () => {
      expect(changeLine(translate, 'kymGateEnabled', 'false')).toBe(
        "Stop money going out while a member's KYM is incomplete. (off)"
      );
    });

    it('as name and value for a setting with no sentence', () => {
      expect(changeLine(translate, 'secondApproverAbove', null)).toBe('secondApproverAbove: —');
    });
  });
});
