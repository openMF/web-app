/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { SystemService } from '../../system.service';
import { GlobalConfiguration } from './configuration.model';
import { GlobalConfigurationsTabComponent } from './global-configurations-tab.component';

const businessDateAlert = SettingsService.businessDateType + ' Set Config';

function response(enabled: boolean): { globalConfiguration: GlobalConfiguration[] } {
  return {
    globalConfiguration: [
      { id: 1, name: 'penalty-wait-period', enabled: true, value: 2, trapDoor: false },
      { id: 2, name: SettingsService.businessDateConfigName, enabled, value: null, trapDoor: false }
    ]
  };
}

describe('GlobalConfigurationsTabComponent', () => {
  let fixture: ComponentFixture<GlobalConfigurationsTabComponent>;
  let component: GlobalConfigurationsTabComponent;
  let systemService: { getConfigurations: jest.Mock; updateConfiguration: jest.Mock };
  let alertService: { alert: jest.Mock };

  const businessDateAlerts = () =>
    alertService.alert.mock.calls.map(([alert]) => alert).filter((alert) => alert.type === businessDateAlert);

  beforeEach(async () => {
    systemService = {
      getConfigurations: jest.fn().mockReturnValue(of(response(false))),
      updateConfiguration: jest.fn().mockReturnValue(of({ changes: { enabled: true } }))
    };
    alertService = { alert: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [
        GlobalConfigurationsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: SystemService, useValue: systemService },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: PopoverService, useValue: {} },
        { provide: ConfigurationWizardService, useValue: {} }
      ]
    })
      .overrideComponent(GlobalConfigurationsTabComponent, { set: { template: '', imports: [] } })
      .compileComponents();
    fixture = TestBed.createComponent(GlobalConfigurationsTabComponent);
    component = fixture.componentInstance;
    component.ngOnInit();
  });

  it('does not announce the business date on the first load', () => {
    expect(component.configurations()).toHaveLength(2);
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('announces the business date when a refresh shows it was enabled or disabled elsewhere', () => {
    systemService.getConfigurations.mockReturnValue(of(response(true)));
    component.setConfigurationData();
    expect(businessDateAlerts()).toEqual([expect.objectContaining({ enabled: true })]);

    systemService.getConfigurations.mockReturnValue(of(response(false)));
    component.setConfigurationData();
    expect(businessDateAlerts()).toHaveLength(2);
    expect(businessDateAlerts()[1].enabled).toBe(false);
  });

  it('stays silent when a refresh fails or changes nothing', () => {
    component.setConfigurationData();
    systemService.getConfigurations.mockReturnValue(throwError(() => new Error('offline')));
    component.setConfigurationData();
    expect(component.loadFailed()).toBe(true);
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('keeps a business date change saved while a refresh is loading', () => {
    const refresh = new Subject<ReturnType<typeof response>>();
    systemService.getConfigurations.mockReturnValue(refresh);
    component.setConfigurationData();
    component.setEnabled(component.configurations()![1], true);
    refresh.next(response(false));
    refresh.complete();

    expect(component.configurations()![1].enabled).toBe(true);
    // Only the save is announced; the older refresh response does not undo it.
    expect(businessDateAlerts()).toEqual([expect.objectContaining({ enabled: true })]);
  });
});
