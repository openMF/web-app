/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { config, of, Subject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { OrganizationService } from '../../organization.service';
import { ViewCampaignComponent } from './view-campaign.component';

/** Renders the page below a parent, as the app does, so only a page marked for check is refreshed. */
@Component({
  template: '<mifosx-view-campaign></mifosx-view-campaign>',
  imports: [ViewCampaignComponent]
})
class HostComponent {}

describe('ViewCampaignComponent', () => {
  const held = { commandId: 3, rollbackTransaction: true };

  let fixture: ComponentFixture<HostComponent>;
  let commandResponse: Subject<any>;
  let campaignResponse: Subject<any>;
  let dialogResult: any;
  let alertService: { alert: jest.Mock };
  let organizationService: {
    getSmsCampaign: jest.Mock;
    executeSmsCampaignCommand: jest.Mock;
    deleteSmsCampaign: jest.Mock;
  };
  let navigate: jest.SpyInstance;

  const campaign = (status: string) => ({
    id: 7,
    campaignName: 'Due reminder',
    reportName: 'Loan payments due',
    campaignMessage: 'Your loan is due',
    campaignStatus: { value: status },
    triggerType: { value: 'Direct' },
    smsCampaignTimeLine: {}
  });

  afterEach(() => {
    config.onUnhandledError = null;
    jest.restoreAllMocks();
  });

  function setup(status: string) {
    commandResponse = new Subject<any>();
    campaignResponse = new Subject<any>();
    alertService = { alert: jest.fn() };
    organizationService = {
      getSmsCampaign: jest.fn(() => campaignResponse),
      executeSmsCampaignCommand: jest.fn(() => commandResponse),
      deleteSmsCampaign: jest.fn(() => commandResponse)
    };
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNativeDateAdapter(),
        { provide: ActivatedRoute, useValue: { data: of({ smsCampaign: campaign(status) }) } },
        { provide: OrganizationService, useValue: organizationService },
        { provide: AlertService, useValue: alertService },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 27), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        {
          provide: Dates,
          useValue: { formatDate: () => '27 December 2026', angularToMomentFormat: () => 'DD MMMM YYYY' }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResult) }) } }
      ]
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  }

  const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const buttons = () =>
    [...fixture.nativeElement.querySelectorAll('.action-buttons button')].map((element: HTMLButtonElement) =>
      element.textContent.trim().replace('labels.buttons.', '')
    );

  function click(label: string) {
    fixture.nativeElement.querySelectorAll('.action-buttons button')[buttons().indexOf(label)].click();
    fixture.detectChanges();
  }

  /** Confirms the date dialog that the button opens. */
  function confirmDate(label: string, controlName: string) {
    dialogResult = { data: new FormGroup({ [controlName]: new FormControl(new Date(2026, 11, 27)) }) };
    click(label);
  }

  it.each([
    [
      'Pending',
      'Activate',
      'activationDate',
      'activate',
      'active',
      ['Close']
    ],
    [
      'active',
      'Close',
      'closureDate',
      'close',
      'closed',
      [
        'Edit',
        'Reactivate',
        'Delete'
      ]
    ],
    [
      'closed',
      'Reactivate',
      'activationDate',
      'reactivate',
      'active',
      ['Close']
    ]
  ])('shows the new status of a %s campaign after %s', (status, label, controlName, command, newStatus, newButtons) => {
    setup(status);
    confirmDate(label, controlName);
    commandResponse.next({ resourceId: 7 });
    campaignResponse.next(campaign(newStatus));
    fixture.detectChanges();

    expect(organizationService.executeSmsCampaignCommand).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ [controlName]: '27 December 2026' }),
      command
    );
    expect(text()).toContain(`labels.inputs.Status : ${newStatus}`);
    expect(buttons()).toEqual(newButtons);
  });

  it.each([
    [
      'Pending',
      'Activate',
      'activationDate'
    ],
    [
      'active',
      'Close',
      'closureDate'
    ],
    [
      'closed',
      'Reactivate',
      'activationDate'
    ]
  ])('tells the user when a %s campaign waits for approval of %s', (status, label, controlName) => {
    setup(status);
    confirmDate(label, controlName);
    commandResponse.next(held);

    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(organizationService.getSmsCampaign).not.toHaveBeenCalled();
  });

  it('keeps the newest status when an older refresh answers last', () => {
    setup('Pending');
    const olderRefresh = new Subject<any>();
    const newerRefresh = new Subject<any>();
    organizationService.getSmsCampaign.mockReturnValueOnce(olderRefresh).mockReturnValueOnce(newerRefresh);
    confirmDate('Activate', 'activationDate');
    commandResponse.next({ resourceId: 7 });
    confirmDate('Close', 'closureDate');
    commandResponse.next({ resourceId: 7 });

    newerRefresh.next(campaign('closed'));
    olderRefresh.next(campaign('active'));
    fixture.detectChanges();

    expect(organizationService.getSmsCampaign).toHaveBeenCalledTimes(2);
    expect(text()).toContain('labels.inputs.Status : closed');
    expect(buttons()).toEqual([
      'Edit',
      'Reactivate',
      'Delete'
    ]);
  });

  it('opens the list of campaigns after a delete', () => {
    setup('closed');
    dialogResult = { delete: true };
    click('Delete');
    commandResponse.next({ resourceId: 7 });

    expect(navigate).toHaveBeenCalledWith(['../'], expect.anything());
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('stays on the campaign when the delete waits for approval', () => {
    setup('closed');
    dialogResult = { delete: true };
    click('Delete');
    commandResponse.next(held);

    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does nothing when the delete dialog is closed with Escape', async () => {
    setup('closed');
    dialogResult = undefined;
    // RxJS reports an error of a subscriber later, so it has to be caught here.
    const onUnhandledError = jest.fn();
    config.onUnhandledError = onUnhandledError;
    click('Delete');
    await new Promise((resolve) => setTimeout(resolve));

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(organizationService.deleteSmsCampaign).not.toHaveBeenCalled();
  });

  it.each<[
      string,
      string,
      undefined | null
    ]>([
    [
      'Pending',
      'Activate',
      undefined
    ],
    [
      'Pending',
      'Activate',
      null
    ],
    [
      'active',
      'Close',
      undefined
    ],
    [
      'active',
      'Close',
      null
    ],
    [
      'closed',
      'Reactivate',
      undefined
    ],
    [
      'closed',
      'Reactivate',
      null
    ]
  ])(
    'does nothing when the %s campaign %s dialog is dismissed with %s',
    async (status: string, label: string, dismissedResult: undefined | null) => {
      setup(status);
      dialogResult = dismissedResult;
      const onUnhandledError = jest.fn();
      config.onUnhandledError = onUnhandledError;
      click(label);
      await new Promise((resolve) => setTimeout(resolve));

      expect(onUnhandledError).not.toHaveBeenCalled();
      expect(organizationService.executeSmsCampaignCommand).not.toHaveBeenCalled();
      expect(organizationService.getSmsCampaign).not.toHaveBeenCalled();
    }
  );
});
