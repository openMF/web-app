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

import { QuickChipsComponent } from './quick-chips.component';

describe('QuickChipsComponent', () => {
  let fixture: ComponentFixture<QuickChipsComponent>;
  let component: QuickChipsComponent;

  function chips(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('button.prompt-chip'));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        QuickChipsComponent,
        TranslateModule.forRoot()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(QuickChipsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows nothing until it is given prompts', () => {
    expect(chips().length).toBe(0);
  });

  it('shows one chip per prompt, in the order given', () => {
    fixture.componentRef.setInput('prompts', [
      'Show their loans',
      'Show KYC documents'
    ]);
    fixture.detectChanges();

    expect(chips().map((chip) => chip.textContent?.trim())).toEqual([
      'Show their loans',
      'Show KYC documents'
    ]);
  });

  it('uses the plain chip style by default', () => {
    fixture.componentRef.setInput('prompts', [
      'One',
      'Two'
    ]);
    fixture.detectChanges();

    expect(chips().length).toBe(2);
    chips().forEach((chip) => expect(chip.classList).not.toContain('prompt-chip--outline'));
  });

  /** The welcome state asks for the larger outlined chips. */
  it('switches every chip to the outline style when asked', () => {
    fixture.componentRef.setInput('prompts', [
      'One',
      'Two'
    ]);
    fixture.componentRef.setInput('outline', true);
    fixture.detectChanges();

    expect(chips().length).toBe(2);
    chips().forEach((chip) => expect(chip.classList).toContain('prompt-chip--outline'));
  });

  it('hands back the prompt that was clicked', () => {
    fixture.componentRef.setInput('prompts', [
      'One',
      'Two'
    ]);
    fixture.detectChanges();

    let picked: string | undefined;
    component.selected.subscribe((prompt: string) => (picked = prompt));
    chips()[1].click();

    expect(picked).toBe('Two');
  });

  it('hands back the clicked prompt in the outline style too', () => {
    fixture.componentRef.setInput('prompts', [
      'One',
      'Two'
    ]);
    fixture.componentRef.setInput('outline', true);
    fixture.detectChanges();

    let picked: string | undefined;
    component.selected.subscribe((prompt: string) => (picked = prompt));
    chips()[0].click();

    expect(picked).toBe('One');
  });

  it('tracks chips by their text', () => {
    expect(component.trackByPrompt(0, 'One')).toBe('One');
  });
});
