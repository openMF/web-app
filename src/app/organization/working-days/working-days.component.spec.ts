/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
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
      repaymentRescheduleOptions: [
        { id: 2, value: 'move to next working day' },
        { id: 3, value: 'move to next repayment meeting day' },
        { id: 4, value: 'move to previous working day' }
      ],
      extendTermForDailyRepayments: false
    };

    TestBed.configureTestingModule({
      imports: [
        WorkingDaysComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ workingDays }) } },
        { provide: OrganizationService, useValue: { updateWorkingDays } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, businessDate: new Date(2027, 0, 4) } },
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
    toggleDay(5);
  }

  /** Clicks the switch of a weekday. Monday is 0. */
  function toggleDay(index: number) {
    click(fixture.nativeElement.querySelectorAll('thead button[role="switch"]')[index]);
  }

  /** Text of a date in the calendar. The page opens on January 2027. */
  function cell(week: number, day: number): string {
    const row = fixture.nativeElement.querySelectorAll('tbody tr')[week];
    return row.querySelectorAll('td')[day].textContent.replace(/\s+/g, ' ').trim();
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

  it('shows where payments due on closed days move as days and rules change', () => {
    createComponent();
    expect(cell(0, 5)).toBe('2');
    expect(cell(0, 6)).toBe('3 Jan 4');
    expect(cell(1, 0)).toBe('4 +1');

    untickSaturday();
    expect(cell(0, 5)).toBe('2 Jan 4');
    expect(cell(1, 0)).toBe('4 +2');

    click(fixture.nativeElement.querySelectorAll('input[type="radio"]')[2]);
    expect(cell(0, 6)).toBe('3 Jan 1');
    expect(cell(1, 0)).toBe('4');
  });

  it('moves between months and back to the current one', () => {
    createComponent();
    const title = () => fixture.nativeElement.querySelector('.month-name').textContent;
    const buttons = fixture.nativeElement.querySelectorAll('.month button');

    click(buttons[1]);
    expect(title()).toBe('December 2026');
    click(buttons[2]);
    click(buttons[2]);
    expect(title()).toBe('February 2027');
    click(buttons[0]);
    expect(title()).toBe('January 2027');
  });

  it('does not save a week without working days', () => {
    createComponent();
    [
      0,
      1,
      2,
      3,
      4,
      5
    ].forEach((day) => toggleDay(day));

    expect(button('Submit').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.no-working-day')).not.toBeNull();
    fixture.componentInstance.submit();
    expect(sent).toEqual([]);
  });

  it('does nothing when the next step dialog is dismissed with undefined', fakeAsync(() => {
    createComponent();
    const configWizard = TestBed.inject(ConfigurationWizardService);
    configWizard.showDefineWorkingDays = true;
    configWizard.showDatatables = false;
    jest.spyOn(fixture.debugElement.injector.get(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(undefined)
    } as any);

    expect(() => {
      fixture.componentInstance.openNextStepDialog();
      tick();
    }).not.toThrow();
    expect(navigate).not.toHaveBeenCalled();
    expect(configWizard.showDefineWorkingDays).toBe(true);
    expect(configWizard.showDatatables).toBe(false);
  }));

  it('advances to system datatables when nextStep is true', () => {
    createComponent();
    const configWizard = TestBed.inject(ConfigurationWizardService);
    configWizard.showDefineWorkingDays = true;
    configWizard.showDatatables = false;
    jest.spyOn(fixture.debugElement.injector.get(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ nextStep: true })
    } as any);

    fixture.componentInstance.openNextStepDialog();

    expect(configWizard.showDefineWorkingDays).toBe(false);
    expect(configWizard.showDatatables).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/system']);
  });

  it('navigates home when nextStep is false', () => {
    createComponent();
    const configWizard = TestBed.inject(ConfigurationWizardService);
    configWizard.showDefineWorkingDays = true;
    jest.spyOn(fixture.debugElement.injector.get(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ nextStep: false })
    } as any);

    fixture.componentInstance.openNextStepDialog();

    expect(configWizard.showDefineWorkingDays).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/home']);
  });
});
