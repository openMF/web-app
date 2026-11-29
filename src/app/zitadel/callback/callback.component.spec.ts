/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

import { AlertService } from '../../core/alert/alert.service';
import { AuthenticationService } from '../../core/authentication/authentication.service';
import { CallbackComponent } from './callback.component';

describe('CallbackComponent', () => {
  function createComponent(success: boolean): {
    component: CallbackComponent;
    router: { navigate: jest.Mock; navigateByUrl: jest.Mock };
    authenticationService: { handleOAuthCallback: jest.Mock; consumeOAuthReturnUrl: jest.Mock };
  } {
    const router = { navigate: jest.fn(), navigateByUrl: jest.fn() };
    const authenticationService = {
      handleOAuthCallback: jest.fn(() => Promise.resolve(success)),
      consumeOAuthReturnUrl: jest.fn(() => '/loans/9/general')
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: AuthenticationService, useValue: authenticationService },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new CallbackComponent());
    return { component, router, authenticationService };
  }

  it('should navigate to the preserved route after a successful callback', async () => {
    const { component, router, authenticationService } = createComponent(true);

    await component.ngOnInit();

    expect(authenticationService.consumeOAuthReturnUrl).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/loans/9/general');
  });

  it('should go back to the login page when the callback fails', async () => {
    const { component, router, authenticationService } = createComponent(false);

    await component.ngOnInit();

    expect(authenticationService.consumeOAuthReturnUrl).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
