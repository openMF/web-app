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
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Navigation, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TreasuryService } from '../../treasury.service';
import { configurationVersion, pendingProposal } from '../treasury-configuration.fixtures';
import { ConfigurationVersion } from '../treasury-policy.models';
import { ConfigurationVersionComponent } from './configuration-version.component';

const MAKER = 4;
const CHECKER = 5;

describe('ConfigurationVersionComponent', () => {
  let fixture: ComponentFixture<ConfigurationVersionComponent>;
  let component: ConfigurationVersionComponent;
  let versions: Observable<ConfigurationVersion[]>;
  let credentials: { userId: number; permissions: string[]; sessionId?: string };
  let number: string;
  let result: { reason: string | null } | undefined;
  let api: { getConfigurationVersions: jest.Mock; decideConfiguration: jest.Mock; getUserName: jest.Mock };
  let dialog: { open: jest.Mock };

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent!;
  const button = (kind: 'approve' | 'reject') => element().querySelector<HTMLButtonElement>(`button.${kind}`);
  const click = (kind: 'approve' | 'reject') => {
    button(kind)!.click();
    fixture.detectChanges();
  };
  const create = () => {
    fixture = TestBed.createComponent(ConfigurationVersionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const proposal = pendingProposal(3);
  const history = [
    configurationVersion(2),
    configurationVersion(1)
  ];

  beforeEach(() => {
    versions = of([
      proposal,
      ...history
    ]);
    credentials = {
      userId: CHECKER,
      permissions: [
        'READ_TREASURY',
        'APPROVE_TREASURY_CONFIGURATION'
      ]
    };
    number = '3';
    result = { reason: 'Agreed by the committee' };
    api = {
      getConfigurationVersions: jest.fn(() => versions),
      decideConfiguration: jest.fn(() => of({ ...proposal, status: 'APPROVED', checkerId: CHECKER })),
      getUserName: jest.fn(() => of('Ana Maker'))
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(result) })) };
    TestBed.configureTestingModule({
      imports: [
        ConfigurationVersionComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        DatePipe,
        { provide: TreasuryService, useValue: api },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => credentials, isAuthenticated$: of(true) }
        },
        {
          provide: ActivatedRoute,
          useFactory: () => ({ snapshot: { paramMap: convertToParamMap({ version: number }) } })
        }
      ]
    }).overrideProvider(MatDialog, { useValue: dialog });
  });

  it('shows a proposal as not in force, next to the values approved before', () => {
    create();
    expect(component.inForce()).toBe(false);
    expect(component.previous()!.version).toBe(2);
    expect(text()).toContain('treasury.configuration.pending.notInForce');
    const changes = element().querySelector('mifosx-policy-changes')!.textContent!;
    expect(changes).toContain('2,000');
    expect(changes).toContain('3,000');
  });

  it('lets another user approve it, and then shows it in force', () => {
    create();
    versions = of([
      { ...proposal, status: 'APPROVED', checkerId: CHECKER } as ConfigurationVersion,
      ...history
    ]);
    click('approve');
    expect(dialog.open.mock.calls[0][1].data).toMatchObject({ approve: true, version: 3 });
    expect(api.decideConfiguration).toHaveBeenCalledWith(3, true, 'Agreed by the committee');
    expect(component.inForce()).toBe(true);
    expect(text()).toContain('treasury.configuration.notices.APPROVED');
    expect(button('approve')).toBeNull();
  });

  it('rejects with the reason and leaves the policy in force', () => {
    api.decideConfiguration.mockReturnValue(of({ ...proposal, status: 'REJECTED', checkerId: CHECKER }));
    create();
    versions = of([
      { ...proposal, status: 'REJECTED', checkerId: CHECKER } as ConfigurationVersion,
      ...history
    ]);
    click('reject');
    expect(api.decideConfiguration).toHaveBeenCalledWith(3, false, 'Agreed by the committee');
    expect(component.inForce()).toBe(false);
    expect(text()).toContain('treasury.configuration.notices.REJECTED');
  });

  it('never offers the decision to the user who proposed the version', () => {
    credentials = { userId: MAKER, permissions: ['ALL_FUNCTIONS'] };
    create();
    expect(button('approve')).toBeNull();
    expect(button('reject')).toBeNull();
    expect(text()).toContain('treasury.configuration.decision.own');
    expect(text()).toContain('Ana Maker');
    component.decide(true);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('never offers the decision without the permission', () => {
    credentials = {
      userId: CHECKER,
      permissions: [
        'READ_TREASURY',
        'UPDATE_TREASURY_CONFIGURATION',
        'APPROVE_TREASURY_EXCEPTION'
      ]
    };
    create();
    expect(button('approve')).toBeNull();
    expect(text()).toContain('treasury.configuration.decision.noPermission');
  });

  it('offers nothing for a decided version', () => {
    number = '1';
    create();
    expect(button('approve')).toBeNull();
    expect(component.undecidable()).toBeNull();
    expect(element().querySelector('input, textarea')).toBeNull();
  });

  it('sends nothing when the dialog is cancelled', () => {
    result = undefined;
    create();
    click('approve');
    expect(api.decideConfiguration).not.toHaveBeenCalled();
  });

  it.each([
    [
      'another approver',
      { userId: 9 }
    ],
    [
      'a new session of the same user',
      { sessionId: 'second-session' }
    ]
  ])('sends nothing after a sign-in by %s while the dialog was open', (_, change) => {
    const confirmation = new Subject<{ reason: string }>();
    dialog.open.mockReturnValue({ afterClosed: () => confirmation });
    credentials = { ...credentials, sessionId: 'first-session' };
    create();
    click('approve');
    credentials = { ...credentials, ...change };
    confirmation.next({ reason: 'Agreed by the committee' });
    fixture.detectChanges();

    expect(api.decideConfiguration).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.configuration.notices.signInChanged');
    expect(button('approve')!.disabled).toBe(true);
    expect(button('reject')!.disabled).toBe(true);
  });

  it('opens no decision after the sign-in changed', () => {
    create();
    credentials = { ...credentials, userId: 9 };
    click('reject');
    expect(dialog.open).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.configuration.notices.signInChanged');
  });

  it.each([
    [
      'confirmed',
      (response: Subject<ConfigurationVersion>) =>
        response.next({ ...proposal, status: 'APPROVED', checkerId: CHECKER } as ConfigurationVersion)
    ],
    [
      'refused',
      (response: Subject<ConfigurationVersion>) => response.error(new HttpErrorResponse({ status: 409 }))
    ]
  ])('reads nothing for another sign-in after a decision was %s', (_, answer) => {
    const response = new Subject<ConfigurationVersion>();
    api.decideConfiguration.mockReturnValue(response);
    create();
    click('approve');
    credentials = { ...credentials, userId: 9 };
    answer(response);
    fixture.detectChanges();

    expect(api.getConfigurationVersions).toHaveBeenCalledTimes(1);
    expect(component.version()!.status).toBe('PENDING_APPROVAL');
    expect(component.notice()).toBeNull();
    expect(component.busy()).toBe(false);
    expect(text()).toContain('treasury.configuration.notices.signInChanged');
    expect(button('approve')!.disabled).toBe(true);
    expect(button('reject')!.disabled).toBe(true);
  });

  it('sends one decision at a time', () => {
    api.decideConfiguration.mockReturnValue(new Subject());
    create();
    click('approve');
    component.decide(false);
    expect(api.decideConfiguration).toHaveBeenCalledTimes(1);
    expect(button('reject')!.disabled).toBe(true);
  });

  it('keeps the confirmed result when the versions cannot be read again', () => {
    create();
    versions = throwError(() => new HttpErrorResponse({ status: 503 }));
    click('approve');
    expect(component.version()!.status).toBe('APPROVED');
    expect(text()).toContain('treasury.configuration.notices.APPROVED');
    expect(text()).toContain('treasury.errors.load');
  });

  it('shows the current state after somebody else decided first', () => {
    create();
    versions = of([
      { ...proposal, status: 'REJECTED', checkerId: 9 } as ConfigurationVersion,
      ...history
    ]);
    api.decideConfiguration.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    click('approve');
    expect(text()).toContain('treasury.configuration.refused.outdated');
    expect(component.version()!.status).toBe('REJECTED');
    expect(button('approve')).toBeNull();
  });

  describe('without an answer to the decision', () => {
    beforeEach(() => {
      create();
      api.decideConfiguration.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
    });

    it('reports the decision once the server confirms it', () => {
      versions = of([
        { ...proposal, status: 'APPROVED', checkerId: CHECKER } as ConfigurationVersion,
        ...history
      ]);
      click('approve');
      expect(api.decideConfiguration).toHaveBeenCalledTimes(1);
      expect(text()).toContain('treasury.configuration.notices.APPROVED');
    });

    it('does not claim the decision of somebody else', () => {
      versions = of([
        { ...proposal, status: 'APPROVED', checkerId: 9 } as ConfigurationVersion,
        ...history
      ]);
      click('approve');
      expect(text()).not.toContain('treasury.configuration.notices.APPROVED');
      expect(text()).toContain('treasury.configuration.refused.outdated');
    });

    it('draws no conclusion from what another sign-in can read', () => {
      const response = new Subject<ConfigurationVersion>();
      api.decideConfiguration.mockReturnValue(response);
      click('approve');
      credentials = { ...credentials, userId: 9 };
      response.error(new HttpErrorResponse({ status: 504 }));
      fixture.detectChanges();
      expect(api.getConfigurationVersions).toHaveBeenCalledTimes(1);
      expect(component.phase()).toBe('unverified');
      expect(text()).toContain('treasury.configuration.notices.unverified');
      expect(text()).toContain('treasury.configuration.notices.signInChanged');
    });

    it('draws no conclusion when the sign-in changes during the check', () => {
      const verification = new Subject<ConfigurationVersion[]>();
      versions = verification;
      click('approve');
      expect(component.phase()).toBe('checking');
      credentials = { ...credentials, userId: 9 };
      verification.next([
        proposal,
        ...history
      ]);
      fixture.detectChanges();
      expect(component.phase()).toBe('unverified');
      expect(text()).toContain('treasury.configuration.notices.unverified');
      expect(text()).toContain('treasury.configuration.notices.signInChanged');
      expect(button('approve')!.disabled).toBe(true);
    });

    it('lets the user decide again when nothing was recorded', () => {
      click('approve');
      expect(text()).toContain('treasury.configuration.notices.notDecided');
      expect(button('approve')!.disabled).toBe(false);
    });

    it('decides nothing more until the outcome is known', () => {
      versions = throwError(() => new HttpErrorResponse({ status: 0 }));
      click('approve');
      expect(component.phase()).toBe('unverified');
      expect(text()).toContain('treasury.configuration.notices.unverified');
      expect(button('approve')!.disabled).toBe(true);

      versions = of([
        proposal,
        ...history
      ]);
      component.verify();
      fixture.detectChanges();
      expect(button('approve')!.disabled).toBe(false);
    });
  });

  describe('opened by the editor after a proposal', () => {
    const notices = () => element().querySelector('.message.success, .message.info')?.textContent ?? '';

    beforeEach(() => {
      credentials = { userId: MAKER, permissions: ['UPDATE_TREASURY_CONFIGURATION'] };
      jest
        .spyOn(TestBed.inject(Router), 'getCurrentNavigation')
        .mockReturnValue({ extras: { state: { proposed: true } } } as unknown as Navigation);
    });

    it.each([
      [
        'PENDING_APPROVAL',
        'proposed'
      ],
      [
        'APPROVED',
        'APPROVED'
      ],
      [
        'REJECTED',
        'REJECTED'
      ]
    ] as const)('tells what became of a proposal that is %s', (status, notice) => {
      versions = of([
        { ...proposal, status },
        ...history
      ]);
      create();
      expect(notices()).toContain(`treasury.configuration.notices.${notice}`);
    });

    it('does not call an approved proposal in force after a newer one replaced it', () => {
      versions = of([
        configurationVersion(4),
        { ...proposal, status: 'APPROVED' },
        ...history
      ]);
      create();
      expect(component.notice()).toBeNull();
    });

    it('claims nothing until the version could be read, and says it once', () => {
      versions = throwError(() => new HttpErrorResponse({ status: 503 }));
      create();
      expect(component.notice()).toBeNull();

      versions = of([
        proposal,
        ...history
      ]);
      component.load();
      fixture.detectChanges();
      expect(notices()).toContain('treasury.configuration.notices.proposed');

      component.refresh();
      fixture.detectChanges();
      expect(component.notice()).toBeNull();
    });
  });

  it('says so when the version does not exist', () => {
    number = '99';
    create();
    expect(text()).toContain('treasury.configuration.refused.notFound');
  });
});
