/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TreasuryService } from '../../treasury.service';
import { configurationVersion, pendingProposal, treasuryConfiguration } from '../treasury-configuration.fixtures';
import { ConfigurationVersion } from '../treasury-policy.models';
import { PolicyEditorComponent } from './policy-editor.component';

const USER_ID = 4;

describe('PolicyEditorComponent', () => {
  let fixture: ComponentFixture<PolicyEditorComponent>;
  let component: PolicyEditorComponent;
  let versions: Observable<ConfigurationVersion[]>;
  let confirmed: boolean | undefined;
  let credentials: { userId: number; permissions: string[]; sessionId: string };
  let api: { getConfigurationVersions: jest.Mock; proposeConfiguration: jest.Mock; getCurrencyDigits: jest.Mock };
  let dialog: { open: jest.Mock };
  let navigate: jest.SpyInstance;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent!;
  const create = () => {
    fixture = TestBed.createComponent(PolicyEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const field = (group: number, name: string) =>
    element().querySelectorAll('[role="group"]')[group].querySelectorAll<HTMLInputElement>('mifosx-policy-field input')[
      [
        'warningBatchAmount',
        'maximumBatchAmount',
        'maximumTransactionAmount',
        'maximumBatchItems',
        'ceilingBatchAmount',
        'ceilingTransactionAmount',
        'ceilingBatchItems'
      ].indexOf(name)
    ];
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const review = () => {
    element().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    versions = of([
      configurationVersion(2),
      configurationVersion(1)
    ]);
    confirmed = true;
    credentials = { userId: USER_ID, permissions: ['UPDATE_TREASURY_CONFIGURATION'], sessionId: 'first-session' };
    api = {
      getConfigurationVersions: jest.fn(() => versions),
      proposeConfiguration: jest.fn(() => of(pendingProposal(3))),
      getCurrencyDigits: jest.fn(() => of({ MXN: 2, USD: 2 }))
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(confirmed) })) };
    TestBed.configureTestingModule({
      imports: [
        PolicyEditorComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: TreasuryService, useValue: api },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => credentials }
        }
      ]
    }).overrideProvider(MatDialog, { useValue: dialog });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('proposes the complete configuration with only the typed limit replaced', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '2500.25');
    review();

    const expected = treasuryConfiguration();
    expected.services[0].limits.maximumBatchAmount = '2500.25';
    expect(api.proposeConfiguration).toHaveBeenCalledTimes(1);
    expect(api.proposeConfiguration).toHaveBeenCalledWith(2, expected);
    expect(dialog.open.mock.calls[0][1].data).toEqual({
      version: 2,
      previous: treasuryConfiguration(),
      proposed: expected
    });
    expect(navigate).toHaveBeenCalledWith(
      [
        '../versions',
        3
      ],
      expect.objectContaining({ state: { proposed: true } })
    );
  });

  it('reads each amount back below its field, and leaves short counts as they are', () => {
    create();
    const below = (name: string) =>
      field(0, name)
        .closest('mat-form-field')!
        .querySelector('.mat-mdc-form-field-subscript-wrapper mat-hint')
        ?.textContent!.trim();
    type(field(0, 'maximumBatchAmount'), '12500.25');
    type(field(0, 'maximumBatchItems'), '80');
    expect(below('maximumBatchAmount')).toBe('12,500.25 MXN');
    expect(below('maximumBatchItems')).toBeUndefined();

    type(field(0, 'maximumBatchItems'), '1200');
    expect(below('maximumBatchItems')).toBe('1,200');
  });

  it('sends nothing until the review is confirmed', () => {
    confirmed = undefined;
    create();
    type(field(0, 'maximumBatchAmount'), '2500');
    review();
    expect(dialog.open).toHaveBeenCalled();
    expect(api.proposeConfiguration).not.toHaveBeenCalled();
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('does not review values that break the policy rules, and names the problem', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '6000.01');
    review();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.configuration.notices.invalid');
    expect(text()).toContain('treasury.configuration.errors.belowMaximum');
  });

  it('does not propose a configuration in which nothing changed', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '2000.00');
    review();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.configuration.notices.unchanged');
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('asks for ceilings as soon as exceptions are allowed', () => {
    const configuration = treasuryConfiguration({
      authorization: { policyReference: 'TEST-POLICY-1', limitExceeded: 'PROHIBITED' }
    });
    configuration.services[0].limits.ceilingBatchAmount = null;
    versions = of([configurationVersion(1, { configuration })]);
    create();
    expect(component.valid()).toBe(true);
    component.form()!.controls.authorization.controls.limitExceeded.setValue('EXCEPTION_APPROVAL');
    expect(component.valid()).toBe(false);
    expect(component.limitErrors()[0]).toEqual({ ceilingBatchAmount: 'ceilingRequired' });
  });

  it('keeps one daily limit for all groups in each currency that services pay in', () => {
    create();
    component.removeDailyLimit(2);
    fixture.detectChanges();
    expect(component.missingDailyLimits()).toEqual(['USD']);
    expect(text()).toContain('treasury.configuration.errors.missingDailyLimit');

    component.addDailyLimit();
    const added = component.form()!.controls.dailyLimits.at(2);
    added.patchValue({
      currencyCode: 'USD',
      warningAmount: '10',
      maximumAmount: '20',
      maximumOperations: '2',
      ceilingAmount: '30',
      ceilingOperations: '3'
    });
    fixture.detectChanges();
    expect(component.valid()).toBe(true);

    added.patchValue({ currencyCode: 'MXN' });
    expect(component.duplicateDailyLimit()).toBe(true);
    expect(component.valid()).toBe(false);
  });

  it.each([
    [
      'none',
      [pendingProposal(1)]
    ],
    [
      'pending',
      [
        pendingProposal(2),
        configurationVersion(1)
      ]
    ],
    [
      'incomplete',
      [
        configurationVersion(1, {
          configuration: treasuryConfiguration({
            hostToHost: { ...treasuryConfiguration().hostToHost, signingKeyReference: null }
          })
        })
      ]
    ]
  ])('offers no form when the starting point is %s', (blocker, answer) => {
    versions = of(answer);
    create();
    expect(component.blocker()).toBe(blocker);
    expect(element().querySelector('form')).toBeNull();
    expect(text()).toContain(`treasury.configuration.blocked.${blocker}`);
  });

  it('sends a proposal once, however often it is confirmed', () => {
    const answer = new Subject<ConfigurationVersion>();
    api.proposeConfiguration.mockReturnValue(answer);
    create();
    type(field(0, 'maximumBatchAmount'), '2500');
    review();
    review();
    component.review();
    expect(api.proposeConfiguration).toHaveBeenCalledTimes(1);
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it.each([
    [
      'another user',
      { userId: 9 }
    ],
    [
      'a new session of the same user',
      { sessionId: 'second-session' }
    ]
  ])('sends nothing after a sign-in by %s while the review was open', (_, change) => {
    const confirmation = new Subject<boolean>();
    dialog.open.mockReturnValue({ afterClosed: () => confirmation });
    create();
    type(field(0, 'maximumBatchAmount'), '2500');
    review();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    credentials = { ...credentials, ...change };
    confirmation.next(true);
    fixture.detectChanges();

    expect(api.proposeConfiguration).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.configuration.notices.signInChanged');
    expect(element().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('opens no review after the sign-in changed', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '2500');
    credentials = { ...credentials, userId: 9 };
    review();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.configuration.notices.signInChanged');
  });

  it('does not complete the proposal for another sign-in', () => {
    const response = new Subject<ConfigurationVersion>();
    api.proposeConfiguration.mockReturnValue(response);
    create();
    type(field(0, 'maximumBatchAmount'), '3000');
    review();
    credentials = { ...credentials, userId: 9 };
    response.next(pendingProposal(3));
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect(component.phase()).toBe('unverified');
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(text()).toContain('treasury.configuration.notices.signInChanged');
    expect(text()).not.toContain('treasury.configuration.notices.unverified');
  });

  describe('without an answer to the proposal', () => {
    const lost = () => throwError(() => new HttpErrorResponse({ status: 0 }));
    const submit = () => {
      create();
      type(field(0, 'maximumBatchAmount'), '3000');
      api.proposeConfiguration.mockImplementation(lost);
      review();
    };

    it('finds the recorded proposal instead of sending it again', () => {
      create();
      versions = of([
        pendingProposal(3),
        configurationVersion(2),
        configurationVersion(1)
      ]);
      type(field(0, 'maximumBatchAmount'), '3000');
      api.proposeConfiguration.mockImplementation(lost);
      review();
      expect(api.proposeConfiguration).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(
        [
          '../versions',
          3
        ],
        expect.anything()
      );
    });

    it('does not recover a matching rejected proposal that was present before submission', () => {
      versions = of([
        pendingProposal(3, { status: 'REJECTED' }),
        configurationVersion(2)
      ]);
      submit();
      expect(navigate).not.toHaveBeenCalled();
      expect(component.phase()).toBe('editing');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('locks all edits during submission and uncertain recovery until editing can safely resume', () => {
      const response = new Subject<ConfigurationVersion>();
      api.proposeConfiguration.mockReturnValue(response);
      create();
      type(field(0, 'maximumBatchAmount'), '2500');
      const expectLocked = (locked: boolean) => {
        const form = element().querySelector('form')!;
        form.querySelectorAll('mat-card').forEach((card) => {
          expect(card.hasAttribute('inert')).toBe(locked);
        });
        expect(form.querySelector<HTMLButtonElement>('.add-daily-limit')!.disabled).toBe(locked);
      };

      review();
      expect(component.phase()).toBe('sending');
      expectLocked(true);

      versions = lost();
      response.error(new HttpErrorResponse({ status: 0 }));
      fixture.detectChanges();
      expect(component.phase()).toBe('unverified');
      expectLocked(true);

      const verification = new Subject<ConfigurationVersion[]>();
      versions = verification;
      component.verify();
      fixture.detectChanges();
      expect(component.phase()).toBe('checking');
      expectLocked(true);

      verification.next([configurationVersion(2)]);
      fixture.detectChanges();
      expect(component.phase()).toBe('editing');
      expectLocked(false);
      expect(field(0, 'maximumBatchAmount').value).toBe('2500');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('does not take the proposal of another user for its own', () => {
      create();
      versions = of([
        pendingProposal(3, { makerId: 9 }),
        configurationVersion(2)
      ]);
      type(field(0, 'maximumBatchAmount'), '3000');
      api.proposeConfiguration.mockImplementation(lost);
      review();
      expect(navigate).not.toHaveBeenCalled();
      expect(component.phase()).toBe('outdated');
      expect(text()).toContain('treasury.configuration.refused.outdated');
    });

    it('draws no conclusion from what another sign-in can read', () => {
      const response = new Subject<ConfigurationVersion>();
      api.proposeConfiguration.mockReturnValue(response);
      create();
      type(field(0, 'maximumBatchAmount'), '3000');
      review();
      credentials = { ...credentials, userId: 9 };
      response.error(new HttpErrorResponse({ status: 0 }));
      fixture.detectChanges();
      expect(api.getConfigurationVersions).toHaveBeenCalledTimes(1);
      expect(component.phase()).toBe('unverified');
      expect(text()).toContain('treasury.configuration.notices.unverified');
      expect(text()).toContain('treasury.configuration.notices.signInChanged');
    });

    it('does not complete a proposal it finds after the sign-in changed', () => {
      const verification = new Subject<ConfigurationVersion[]>();
      create();
      versions = verification;
      type(field(0, 'maximumBatchAmount'), '3000');
      api.proposeConfiguration.mockImplementation(lost);
      review();
      expect(component.phase()).toBe('checking');
      credentials = { ...credentials, sessionId: 'second-session' };
      verification.next([
        pendingProposal(3),
        configurationVersion(2)
      ]);
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(component.phase()).toBe('unverified');
      expect(component.hasUnsavedChanges()).toBe(true);
      expect(text()).toContain('treasury.configuration.notices.unverified');
      expect(text()).toContain('treasury.configuration.notices.signInChanged');
    });

    it('says that nothing was recorded and keeps what was typed', () => {
      submit();
      expect(component.phase()).toBe('editing');
      expect(text()).toContain('treasury.configuration.notices.notRecorded');
      expect(field(0, 'maximumBatchAmount').value).toBe('3000');
    });

    it('claims neither success nor failure while the versions cannot be read', () => {
      create();
      versions = lost();
      type(field(0, 'maximumBatchAmount'), '3000');
      api.proposeConfiguration.mockImplementation(lost);
      review();
      expect(component.phase()).toBe('unverified');
      expect(text()).toContain('treasury.configuration.notices.unverified');
      review();
      expect(api.proposeConfiguration).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  it('starts again from the current policy after a version conflict', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '2500');
    api.proposeConfiguration.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { errors: [{ userMessageGlobalisationCode: 'error.msg.treasury.conflict' }] }
          })
      )
    );
    review();
    expect(component.phase()).toBe('outdated');
    review();
    expect(api.proposeConfiguration).toHaveBeenCalledTimes(1);

    const changed = treasuryConfiguration();
    changed.services[0].limits.maximumBatchAmount = '1999';
    versions = of([
      configurationVersion(3, { configuration: changed }),
      configurationVersion(2)
    ]);
    component.load();
    fixture.detectChanges();
    expect(component.base()!.version).toBe(3);
    expect(field(0, 'maximumBatchAmount').value).toBe('1999');
  });

  it('shows which value the server refused, and why', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '2500');
    api.proposeConfiguration.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              errors: [
                {
                  parameterName: 'services[0].limits.maximumBatchAmount',
                  defaultUserMessage: 'Use at most <b>two</b> fractional digits.'
                }
              ]
            }
          })
      )
    );
    review();
    expect(component.phase()).toBe('editing');
    const alert = element().querySelector('.message.error')!.textContent!;
    expect(alert).toContain('treasury.configuration.refused.invalid');
    expect(alert).toContain('CUSTOMER_PAYMENTS');
    expect(alert).toContain(
      'treasury.configuration.fields.maximumBatchAmount: Use at most <b>two</b> fractional digits.'
    );
    expect(alert).not.toContain('services[0]');
  });

  it('checks the decimals that the currency has', () => {
    create();
    type(field(0, 'maximumBatchAmount'), '2500.505');
    expect(component.limitErrors()[0]).toEqual({ maximumBatchAmount: 'precision' });
  });

  it('stays usable while the currencies are not known yet', () => {
    api.getCurrencyDigits.mockReturnValue(NEVER);
    create();
    type(field(0, 'maximumBatchAmount'), '2500.505');
    expect(component.valid()).toBe(true);
  });
});
