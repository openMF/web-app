/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { WorkingDaysComponent } from './working-days.component';

describe('WorkingDaysComponent', () => {
  let fixture: ComponentFixture<WorkingDaysComponent>;
  let navigate: jest.SpyInstance;
  /** Copies of the request bodies, taken when each request is sent. */
  let sent: any[];

  /** Opens the page with Monday to Saturday saved. */
  function createComponent(response = of<any>({})) {
    sent = [];
    const updateWorkingDays = (workingDays: any) => {
      sent.push({ ...workingDays });
      return response;
    };
    const workingDays = {
      recurrence: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR,SA',
      repaymentRescheduleType: { id: 2 },
      repaymentRescheduleOptions: [{ id: 2, value: 'move to next working day' }],
      extendTermForDailyRepayments: false
    };

    TestBed.configureTestingModule({
      imports: [
        WorkingDaysComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ workingDays }) } },
        { provide: OrganizationService, useValue: { updateWorkingDays } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: ConfigurationWizardService, useValue: { showDefineWorkingDays: false } },
        { provide: PopoverService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(WorkingDaysComponent);
    fixture.detectChanges();
  }

  function button(label: string): HTMLButtonElement {
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('mat-card-actions button'));
    return buttons.find((element) => element.textContent.includes(label));
  }

  function click(element: HTMLElement) {
    element.click();
    fixture.detectChanges();
  }

  function untickSaturday() {
    click(fixture.nativeElement.querySelectorAll('input[type="checkbox"]')[5]);
  }

  const mondayToFriday = 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR,';

  it('sends the ticked days and goes back', () => {
    createComponent();
    untickSaturday();

    click(button('Submit'));

    expect(sent).toEqual([
      { recurrence: mondayToFriday, repaymentRescheduleType: 2, extendTermForDailyRepayments: false, locale: 'en' }
    ]);
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: TestBed.inject(ActivatedRoute) });
  });

  it('sends one request when Submit is clicked twice', () => {
    createComponent(new Subject());
    untickSaturday();

    click(button('Submit'));
    expect(button('Submit').disabled).toBe(true);
    click(button('Submit'));
    fixture.componentInstance.submit();

    expect(sent).toHaveLength(1);
  });

  it('sends the same days again after the request failed', () => {
    createComponent(throwError(() => new Error('Request failed')));
    // RxJS reports the unhandled error in a timer. Fake timers keep it out of this test.
    jest.useFakeTimers();
    untickSaturday();

    click(button('Submit'));
    expect(button('Submit').disabled).toBe(false);
    click(button('Submit'));

    expect(sent.map((workingDays) => workingDays.recurrence)).toEqual([
      mondayToFriday,
      mondayToFriday
    ]);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('does not save the changes on Cancel', () => {
    createComponent();
    untickSaturday();

    // The Cancel keyboard shortcut clicks the button from code in the same way.
    click(button('Cancel'));

    expect(sent).toEqual([]);
  });
});
