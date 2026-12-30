/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';
import { GeneralTabComponent } from './general-tab.component';

describe('GeneralTabComponent savings actions', () => {
  async function render(flag: string): Promise<HTMLElement> {
    const account = { id: 1, accountNo: '000000001', depositType: { id: 100 }, status: { [flag]: true } };
    await TestBed.configureTestingModule({
      imports: [
        GeneralTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: SettingsService, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              centerSummaryData: [{}],
              centerViewData: { status: { value: 'Active' }, groupMembers: [] },
              savingsAccountData: { savingsAccounts: [account] }
            })
          }
        }
      ]
    }).compileComponents();
    const fixture: ComponentFixture<GeneralTabComponent> = TestBed.createComponent(GeneralTabComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it.each([
    [
      'approved',
      1
    ],
    [
      'active',
      0
    ],
    [
      'submittedAndPendingApproval',
      0
    ],
    [
      'closed',
      0
    ],
    [
      'rejected',
      0
    ],
    [
      'withdrawnByApplicant',
      0
    ],
    [
      'transferInProgress',
      0
    ]
  ])('%s account has %i Undo Approval and Activate buttons', async (flag, expected) => {
    const element = await render(flag);

    expect(element.querySelector('tr[mat-row]')?.textContent).toContain('000000001');
    expect(element.querySelectorAll('.fa-undo')).toHaveLength(expected);
    expect(element.querySelectorAll('.fa-power-off')).toHaveLength(expected);
  });
});
