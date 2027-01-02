/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from '@jest/globals';

import { CopilotPreferencesComponent } from './copilot-preferences.component';

describe('CopilotPreferencesComponent', () => {
  let fixture: ComponentFixture<CopilotPreferencesComponent>;
  let component: CopilotPreferencesComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        CopilotPreferencesComponent,
        TranslateModule.forRoot()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CopilotPreferencesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('reports the full-screen switch as on or off for a screen reader', () => {
    fixture.componentRef.setInput('isFullScreen', true);
    fixture.detectChanges();

    const fullScreen = fixture.nativeElement.querySelector('.prefs__switch[role="switch"]');
    expect(fullScreen.getAttribute('aria-checked')).toBe('true');
  });

  it('asks the panel to change full screen, rather than deciding by itself', () => {
    let asked = 0;
    component.fullScreenToggled.subscribe(() => asked++);

    fixture.nativeElement.querySelector('.prefs__switch').click();

    expect(asked).toBe(1);
  });

  /** Conversations are on Fineract's audit record, so nothing here may claim to erase them. */
  it('offers no way to stop keeping or to erase conversations', () => {
    expect(fixture.nativeElement.querySelectorAll('.prefs__switch').length).toBe(1);
    expect(fixture.nativeElement.querySelector('button.prefs__button')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('copilot.preferences.clearHistory');
  });

  it('tells the officer their conversations are kept in Fineract when they are', () => {
    fixture.componentRef.setInput('historyKeptInFineract', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('copilot.preferences.aboutStorage');
  });

  /** With no gateway, or no READ on the record, nothing comes back after sign-out; do not say it does. */
  it('says nothing about Fineract when conversations are not kept there', () => {
    expect(fixture.nativeElement.textContent).not.toContain('copilot.preferences.aboutStorage');
  });
});
