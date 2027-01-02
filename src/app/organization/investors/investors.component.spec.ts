/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faHandHoldingUsd, faSearch, faStop, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { InvestorsComponent } from './investors.component';

/** Renders the page below a parent, as the app does, so only a page marked for check is refreshed. */
@Component({
  template: '<mifosx-investors></mifosx-investors>',
  imports: [InvestorsComponent]
})
class HostComponent {}

describe('InvestorsComponent', () => {
  const transfer = {
    transferId: 1,
    status: 'PENDING',
    owner: { externalId: 'owner-1' },
    loan: { loanId: 1, externalId: 'loan-1' },
    transferExternalId: 'transfer-1',
    effectiveFrom: [
      2026,
      10,
      10
    ]
  };

  let responses: Subject<any>[];
  let fixture: ComponentFixture<HostComponent>;
  let page: HTMLElement;
  let permissions: string[];
  const rbac = environment.productionModeEnableRBAC;

  /** Answers the latest search and lets Angular refresh the page as it does after a request. */
  function respond(content: any[]) {
    responses[responses.length - 1].next({ totalElements: content.length, content });
    fixture.detectChanges();
  }

  const panels = () => page.querySelectorAll('mat-expansion-panel').length;
  const isLoading = () => !!page.querySelector('.loader');
  const showsNoData = () => !!page.querySelector('.alert');

  beforeEach(() => {
    responses = [];
    permissions = ['ALL_FUNCTIONS'];
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ExternalAssetOwnerService,
          useValue: {
            searchExternalAssetOwnerTransfer: () => {
              responses.push(new Subject<any>());
              return responses[responses.length - 1];
            }
          }
        },
        { provide: MatDialog, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: Dates,
          useValue: {
            formatDate: () => '2026-12-01',
            angularToMomentFormat: () => 'DD MMMM YYYY',
            getMomentLocale: () => 'en'
          }
        },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', maxAllowedDate: new Date(2026, 11, 31) }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faHandHoldingUsd, faSearch, faStop, faTrash);

    fixture = TestBed.createComponent(HostComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  it('offers to sell loans only with the permission to sell them', () => {
    const link = () => page.querySelector('.sell-loans');
    expect(link()).not.toBeNull();

    environment.productionModeEnableRBAC = true;
    permissions = ['BUYBACK_LOAN'];
    fixture = TestBed.createComponent(HostComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();

    expect(link()).toBeNull();
  });

  it('shows the transfers as soon as the first search is answered', () => {
    expect(isLoading()).toBe(true);

    respond([transfer]);

    expect(panels()).toBe(1);
    expect(isLoading()).toBe(false);
    expect(showsNoData()).toBe(false);
  });

  it('offers to cancel only a sale that still waits', () => {
    const cancelButtons = () => page.querySelectorAll('.record-actions button').length;

    respond([{ ...transfer, effectiveTo: '2026-12-01' }]);
    expect(cancelButtons()).toBe(0);

    page.querySelector<HTMLButtonElement>('.search-button').click();
    fixture.detectChanges();
    respond([{ ...transfer, effectiveTo: '9999-12-31' }]);
    expect(cancelButtons()).toBe(1);
  });

  it('replaces the previous transfers when a new search finds none', () => {
    respond([transfer]);

    page.querySelector<HTMLButtonElement>('.search-button').click();
    fixture.detectChanges();
    respond([]);

    expect(panels()).toBe(0);
    expect(isLoading()).toBe(false);
    expect(showsNoData()).toBe(true);
  });

  it('stops loading when the search request fails', () => {
    expect(isLoading()).toBe(true);

    responses[responses.length - 1].error(new Error('Network error'));
    fixture.detectChanges();

    expect(isLoading()).toBe(false);
  });
});
