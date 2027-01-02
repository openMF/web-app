/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import { CopilotHeaderComponent } from './copilot-header.component';

describe('CopilotHeaderComponent', () => {
  let fixture: ComponentFixture<CopilotHeaderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        CopilotHeaderComponent,
        TranslateModule.forRoot()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CopilotHeaderComponent);
    fixture.detectChanges();
  });

  it('uses the translated alt text for the Mifos logo', () => {
    const logo = fixture.nativeElement.querySelector('.topbar__logo img') as HTMLImageElement | null;
    expect(logo?.getAttribute('alt')).toBe('labels.alt.Mifos logo');
  });
});
