/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import {
  faBriefcase,
  faCheckCircle,
  faExclamationCircle,
  faExclamationTriangle,
  faInfoCircle,
  faLock,
  faQuestionCircle
} from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { RiskBadgeComponent } from '../risk-badge/risk-badge.component';
import {
  SCIAN_2018,
  industryClass,
  industryMetadata,
  manufacturingClass
} from '../testing/economic-classification.fixtures';
import { ActivitySummaryCardComponent } from './activity-summary-card.component';

const translations = (locale: string) =>
  JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations', `${locale}.json`), 'utf8'));

describe('ActivitySummaryCardComponent and RiskBadgeComponent', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        ActivitySummaryCardComponent,
        RiskBadgeComponent,
        TranslateModule.forRoot()
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(
      faBriefcase,
      faCheckCircle,
      faExclamationCircle,
      faExclamationTriangle,
      faInfoCircle,
      faLock,
      faQuestionCircle
    );
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', translations('en-US'));
    translate.setTranslation('es-MX', translations('es-MX'));
    translate.use('en-US');
  });

  const text = (root: HTMLElement, selector: string) =>
    root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  function card(inputs: Record<string, unknown>): ComponentFixture<ActivitySummaryCardComponent> {
    const fixture = TestBed.createComponent(ActivitySummaryCardComponent);
    Object.entries(inputs).forEach(
      ([
        name,
        value
      ]) => fixture.componentRef.setInput(name, value)
    );
    fixture.detectChanges();
    return fixture;
  }

  it('shows the code, official name, PLD risk and full hierarchy from the class path', () => {
    translate.use('es-MX');
    const root: HTMLElement = card({ industryClass: industryClass(), metadata: industryMetadata() }).nativeElement;

    expect(text(root, '.activity-code')).toBe('211112');
    expect(text(root, '.activity-name')).toBe('Extracción de gas natural no asociado');
    expect(text(root, 'mifosx-risk-badge')).toBe('Riesgo PLD alto');
    expect(
      Array.from(root.querySelectorAll('.hierarchy li')).map((item) => item.textContent?.replace(/\s+/g, ' ').trim())
    ).toEqual([
      '2 Secundaria',
      '21 Minería',
      '211 Extracción de petróleo y gas',
      '2111 Extracción de petróleo y gas',
      '21111 Extracción de petróleo y gas',
      '211112 Clase'
    ]);
    expect(
      Array.from(root.querySelectorAll('.derived-field dd')).map((item) =>
        item.textContent?.replace(/\s+/g, ' ').trim()
      )
    ).toEqual([
      '2 · Secundaria',
      '21 · Minería',
      '211 · Extracción de petróleo y gas'
    ]);
    expect(root.querySelectorAll('.derived-field dt fa-icon[aria-label]')).toHaveLength(3);
    expect(text(root, '.derived-note')).toBe(
      'Grupo, sector y subsector se llenan solos al elegir la actividad. Ya no se consultan por separado.'
    );
    expect(root.querySelector('.activity-notice')).toBeNull();
  });

  it('uses the grouped sector range from the catalog', () => {
    const root: HTMLElement = card({ industryClass: manufacturingClass() }).nativeElement;

    expect(text(root, '.hierarchy li:nth-child(2)')).toBe('31–33 Industrias manufactureras');
    expect(text(root, '.derived-field:nth-child(2) dd')).toBe('31–33 · Industrias manufactureras');
  });

  it('flags an inactive or older-version class and renders an empty state', () => {
    let root: HTMLElement = card({
      industryClass: industryClass({ active: false }),
      metadata: industryMetadata()
    }).nativeElement;
    expect(text(root, '.activity-notice')).toBe('Class 211112 is no longer active. Choose a current class.');

    root = card({ industryClass: industryClass({ catalog: SCIAN_2018 }), metadata: industryMetadata() }).nativeElement;
    expect(text(root, '.activity-notice')).toContain('belongs to SCIAN 2018');

    root = card({ industryClass: null, showDerivedFields: false }).nativeElement;
    expect(text(root, '.activity-empty')).toBe('No economic activity selected yet.');
    expect(root.querySelector('.derived-fields')).toBeNull();
  });

  it.each([
    [
      'HIGH',
      'standard',
      'High risk',
      'risk-high'
    ],
    [
      'MEDIUM',
      'standard',
      'Medium risk',
      'risk-medium'
    ],
    [
      'LOW',
      'pld',
      'AML risk: low',
      'risk-low'
    ],
    [
      null,
      'standard',
      'Risk unavailable',
      'risk-unknown'
    ],
    [
      'SEVERE',
      'pld',
      'AML risk unavailable',
      'risk-unknown'
    ]
  ])('labels risk %s (%s) in text, not only colour', (level, variant, label, css) => {
    const fixture = TestBed.createComponent(RiskBadgeComponent);
    fixture.componentRef.setInput('level', level);
    fixture.componentRef.setInput('variant', variant);
    fixture.detectChanges();
    const badge: HTMLElement = fixture.nativeElement.querySelector('.risk-badge');

    expect(badge.textContent?.trim()).toBe(label);
    expect(badge.classList).toContain(css);
    expect(badge.querySelector('fa-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('marks a catalog default level that Compliance has not configured', () => {
    const fixture = TestBed.createComponent(RiskBadgeComponent);
    fixture.componentRef.setInput('level', 'LOW');
    fixture.componentRef.setInput('configured', false);
    fixture.detectChanges();
    const badge: HTMLElement = fixture.nativeElement.querySelector('.risk-badge');

    expect(badge.classList).toContain('default-level');
    expect(badge.getAttribute('title')).toContain('Compliance has not set a level');
    expect(badge.querySelector('.cdk-visually-hidden')?.textContent).toContain('Compliance has not set a level');

    fixture.componentRef.setInput('configured', true);
    fixture.detectChanges();
    expect(badge.classList).not.toContain('default-level');
  });
});
