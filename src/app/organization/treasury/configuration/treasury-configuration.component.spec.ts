/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TreasuryService } from '../treasury.service';
import { TreasuryConfigurationComponent } from './treasury-configuration.component';
import { configurationVersion, pendingProposal, treasuryConfiguration } from './treasury-configuration.fixtures';
import { ConfigurationVersion } from './treasury-policy.models';

describe('TreasuryConfigurationComponent', () => {
  let fixture: ComponentFixture<TreasuryConfigurationComponent>;
  let component: TreasuryConfigurationComponent;
  let versions: Observable<ConfigurationVersion[]>;
  let permissions: string[];
  let getUserName: jest.Mock;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent!;
  const rows = (table: number) =>
    Array.from(element().querySelectorAll('table')[table].querySelectorAll<HTMLElement>('tr.mat-mdc-row'));
  const propose = () => element().querySelector('a[href$="/edit"]');
  const create = () => {
    fixture = TestBed.createComponent(TreasuryConfigurationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(() => {
    versions = of([
      configurationVersion(2),
      configurationVersion(1)
    ]);
    permissions = [
      'READ_TREASURY',
      'UPDATE_TREASURY_CONFIGURATION'
    ];
    getUserName = jest.fn((id: number) => of(`User name ${id}`));
    TestBed.configureTestingModule({
      imports: [
        TreasuryConfigurationComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        DatePipe,
        { provide: TreasuryService, useValue: { getConfigurationVersions: () => versions, getUserName } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId: 4, permissions }), isAuthenticated$: of(true) }
        }
      ]
    });
  });

  it('shows the limits of each service in its own currency, and counts without one', () => {
    create();
    const [
      mxn,
      usd
    ] = rows(0).map((row) => row.textContent!);
    expect(mxn).toContain('MXN');
    expect(mxn).toMatch(/1,500\.50/);
    expect(usd).toContain('USD');
    expect(rows(0)[0].querySelectorAll('td')[7].textContent!.trim()).toBe('3');
  });

  it('keeps the daily limits of each currency and group apart', () => {
    create();
    const limits = rows(1).map((row) => row.textContent!.replace(/\s+/g, ' '));
    expect(limits).toHaveLength(3);
    expect(limits[0]).toContain('treasury.configuration.daily.allGroups');
    expect(limits[1]).not.toContain('treasury.configuration.daily.allGroups');
    expect(limits[2]).toContain('USD');
    expect(limits[2]).toContain('4,000');
  });

  it('never presents a missing limit as unlimited or as zero', () => {
    const configuration = treasuryConfiguration();
    configuration.services[0].limits.ceilingBatchAmount = null;
    versions = of([configurationVersion(1, { configuration })]);
    create();
    expect(rows(0)[0].querySelectorAll('td')[4].textContent!.trim()).toBe('treasury.configuration.notStated');
  });

  it('shows the approved policy while a proposal waits, and links to the proposal', () => {
    versions = of([
      pendingProposal(3),
      configurationVersion(2),
      configurationVersion(1)
    ]);
    create();
    expect(component.active()!.version).toBe(2);
    expect(rows(0)[0].textContent).toContain('2,000');
    expect(rows(0)[0].textContent).not.toContain('3,000');
    const banner = element().querySelector('.pending')!;
    expect(banner.textContent).toContain('treasury.configuration.pending.notInForce');
    expect(banner.querySelector('a')!.getAttribute('href')).toContain('/versions/3');
    expect(propose()).toBeNull();
  });

  it('offers a proposal only to users who may make one', () => {
    create();
    expect(propose()).not.toBeNull();
    permissions = [
      'READ_TREASURY',
      'APPROVE_TREASURY_CONFIGURATION'
    ];
    create();
    expect(propose()).toBeNull();
  });

  it('keeps every version in the history and marks the one in force', () => {
    versions = of([
      configurationVersion(3, { status: 'REJECTED', reason: 'Too high' }),
      configurationVersion(2, { configuration: pendingProposal(2).configuration }),
      configurationVersion(1)
    ]);
    create();
    const history = rows(2).map((row) => row.textContent!);
    expect(history).toHaveLength(3);
    expect(history[0]).toContain('Too high');
    expect(history[0]).not.toContain('treasury.configuration.history.inForce');
    expect(history[1]).toContain('treasury.configuration.history.inForce');
    expect(history[2]).toContain('treasury.configuration.history.first');
    expect(
      component
        .history()
        .map(({ changes }) => changes)
        .slice(0, 2)
    ).toEqual([
      1,
      1
    ]);
    expect(element().querySelectorAll('input, textarea').length).toBe(0);
  });

  it('shows the ten latest versions and the older ones on request', () => {
    versions = of(Array.from({ length: 12 }, (_, index) => configurationVersion(12 - index)));
    create();
    expect(rows(2)).toHaveLength(10);
    element().querySelector<HTMLButtonElement>('.older')!.click();
    fixture.detectChanges();
    expect(rows(2)).toHaveLength(12);
  });

  it('looks up names only for users who may read users', () => {
    create();
    expect(getUserName).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.fields.userNumber');
    permissions = [
      ...permissions,
      'READ_USER'
    ];
    create();
    expect(text()).toContain('User name 5');
  });

  it('says that nothing can be submitted before the first approval', () => {
    versions = of([]);
    create();
    expect(text()).toContain('treasury.configuration.none');
    expect(propose()).toBeNull();
  });

  it('keeps the last answer when a refresh fails', () => {
    create();
    versions = throwError(() => new HttpErrorResponse({ status: 503 }));
    component.load();
    fixture.detectChanges();
    expect(rows(0)).toHaveLength(2);
    expect(text()).toContain('treasury.errors.showingEarlier');
  });

  it('explains the red color by the rule in force', () => {
    versions = of([
      configurationVersion(1, {
        configuration: treasuryConfiguration({
          authorization: { policyReference: 'TEST-POLICY-1', limitExceeded: 'PROHIBITED' }
        })
      })
    ]);
    create();
    expect(text()).toContain('treasury.configuration.signatures.RED_PROHIBITED');
    expect(text()).not.toContain('treasury.configuration.signatures.RED_EXCEPTION_APPROVAL');
  });
});
