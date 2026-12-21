/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from '../system.service';
import { BusinessDateTabComponent } from './business-date-tab/business-date-tab.component';
import { ConfigurationsComponent } from './configurations.component';
import { GlobalConfigurationsTabComponent } from './global-configurations-tab/global-configurations-tab.component';

@Component({ selector: 'mifosx-global-configurations-tab', template: '' })
class GlobalConfigurationsTabStubComponent {}

@Component({ selector: 'mifosx-business-date-tab', template: '' })
class BusinessDateTabStubComponent {}

describe('ConfigurationsComponent', () => {
  it('shows and hides the Business Date tab when the business date is enabled or disabled', async () => {
    await TestBed.configureTestingModule({
      imports: [
        ConfigurationsComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: SystemService, useValue: { getConfigurationByName: () => of({ enabled: false }) } }
      ]
    })
      .overrideComponent(ConfigurationsComponent, {
        remove: { imports: [
            GlobalConfigurationsTabComponent,
            BusinessDateTabComponent
          ] },
        add: { imports: [
            GlobalConfigurationsTabStubComponent,
            BusinessDateTabStubComponent
          ] }
      })
      .compileComponents();
    const fixture = TestBed.createComponent(ConfigurationsComponent);
    const alertService = TestBed.inject(AlertService);
    const tabs = () => fixture.nativeElement.querySelectorAll('[role="tab"]').length;
    const announce = (enabled: boolean) => {
      alertService.alert({ type: SettingsService.businessDateType + ' Set Config', message: '', enabled });
      fixture.detectChanges();
    };
    fixture.detectChanges();
    expect(tabs()).toBe(1);

    announce(true);
    expect(tabs()).toBe(2);

    announce(false);
    expect(tabs()).toBe(1);
  });
});
