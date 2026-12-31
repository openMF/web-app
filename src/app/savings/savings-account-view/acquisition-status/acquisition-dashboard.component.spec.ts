/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import enUs from 'assets/translations/en-US.json';
import type {
  AcquisitionAging,
  AcquisitionDashboard,
  AcquisitionJourneyStage
} from '../../models/acquisition-board.model';
import { AcquisitionDashboardComponent } from './acquisition-dashboard.component';
import { completedDashboard, pendingDashboard, pendingFileIndex, withoutCrm } from './acquisition-dashboard.fixtures';
import type { AcquisitionFileIndexView } from './acquisition-file-index.component';

describe('AcquisitionDashboardComponent', () => {
  let fixture: ComponentFixture<AcquisitionDashboardComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'yyyy-MM-dd',
            datetimeFormat: 'yyyy-MM-dd HH:mm',
            decimals: 2,
            language: { code: 'en', name: 'en-US' }
          }
        }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', enUs);
    translate.use('en-US');
  });

  function show(dashboard: AcquisitionDashboard, fileIndex?: AcquisitionFileIndexView): HTMLElement {
    fixture = TestBed.createComponent(AcquisitionDashboardComponent);
    fixture.componentRef.setInput('dashboard', dashboard);
    fixture.componentRef.setInput('readAt', '2026-12-16T16:00:10Z');
    if (fileIndex) fixture.componentRef.setInput('fileIndex', fileIndex);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  /** The dashboard with other values for one stage. */
  function withStage(
    dashboard: AcquisitionDashboard,
    code: AcquisitionJourneyStage['code'],
    changes: Partial<AcquisitionJourneyStage>
  ): AcquisitionDashboard {
    return {
      ...dashboard,
      stages: dashboard.stages.map((stage) => (stage.code === code ? { ...stage, ...changes } : stage))
    };
  }

  const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const node = (root: HTMLElement, code: string) => root.querySelector(`[data-stage="${code}"]`) as HTMLElement;
  const details = (root: HTMLElement, code: string) => root.querySelector(`[data-details="${code}"]`) as HTMLElement;
  const banner = (root: HTMLElement) => root.querySelector('.banner') as HTMLElement;
  const requirement = (root: HTMLElement, code: string) => text(root.querySelector(`[data-requirement="${code}"]`));
  const region = (root: HTMLElement, id: string) => root.querySelector(`[aria-labelledby="${id}"]`) as HTMLElement;

  function fact(root: Element, label: string): string {
    const term = Array.from(root.querySelectorAll('dt')).find((item) => text(item) === label);
    return text(term?.nextElementSibling);
  }

  describe('pending investment with an old proof of address', () => {
    it('explains the required action, its reason and the days without action', () => {
      const root = show(pendingDashboard);

      expect(banner(root).classList).toContain('tone-orange');
      expect(text(banner(root))).toContain('Action required');
      expect(text(banner(root))).toContain('Proof of address is 5 months old; the maximum is 3');
      expect(text(banner(root))).toContain('Days without action: 7');
      const compliance = details(root, 'COMPLIANCE');
      expect(text(compliance)).toContain('Reason for action: Proof of address is 5 months old; the maximum is 3');
      expect(text(compliance)).toContain('Recent proof of address');
      expect(fact(compliance, 'Days without action')).toBe('7');
    });

    it('shows the application, the masked idHash and where the prospect came from', () => {
      const overview = region(show(pendingDashboard), 'acquisition-overview-title');

      expect(fact(overview, 'Application ID')).toBe('SOL-26-05031');
      expect(fact(overview, 'Client idHash')).toBe('e81b…07c4');
      expect(fact(overview, 'Legal form')).toBe('Individual');
      expect(fact(overview, 'Branch')).toBe('South');
      expect(fact(overview, 'Commercial executive')).toBe('Luis Torres');
      expect(fact(overview, 'Account status')).toBe('Submitted and pending approval');
      expect(fact(overview, 'Current balance')).toBe('MXN 0.00');
      expect(text(overview)).toContain('Comes from the stopped credit application SOL-26-03980');
      expect(text(overview)).toContain('Twenty CRM: Up to date');
      expect(overview.querySelectorAll('time')[0].getAttribute('datetime')).toBe('2026-12-16T16:00:00Z');
      expect(overview.querySelectorAll('time')[1].getAttribute('datetime')).toBe('2026-12-16T16:00:10Z');
    });

    it('renders the six stages in business order, with one current step', () => {
      const root = show({ ...pendingDashboard, stages: [...pendingDashboard.stages].reverse() });

      expect(
        Array.from(root.querySelectorAll<HTMLElement>('.track > li')).map((item) => item.dataset['stage'])
      ).toEqual([
        'ONBOARDING',
        'COMPLIANCE',
        'APPROVAL',
        'ACTIVATION',
        'DEPOSIT',
        'WITHDRAWAL'
      ]);
      expect(root.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
      expect(node(root, 'COMPLIANCE').getAttribute('aria-current')).toBe('step');
      expect(text(node(root, 'COMPLIANCE').querySelector('.marker'))).toBe('7 d');
      expect(text(node(root, 'APPROVAL').querySelector('.marker'))).toBe('3');
      expect(text(region(root, 'acquisition-journey-title'))).toContain('1 of 6 stages completed');
    });

    it('lists the bank statements of an individual as optional', () => {
      const root = show(pendingDashboard);

      expect(requirement(root, 'IDENTIFICATION')).toContain('Validated');
      expect(requirement(root, 'PROOF_OF_ADDRESS')).toContain('Action required');
      expect(requirement(root, 'BANK_STATEMENTS')).toContain('Optional');
      expect(text(root)).toContain('Individual: bank statements are optional.');
    });

    it('does not turn missing dates or transactions into zeros', () => {
      const root = show(pendingDashboard);
      const operations = region(root, 'acquisition-operations-title');

      expect(text(operations)).toContain('No deposits or withdrawals have been posted.');
      expect(fact(operations, 'From registration to first deposit')).toBe('Not available');
      expect(text(region(root, 'acquisition-retention-title'))).toContain(
        'No period is configured for deposit documents. The ten-year period applies only to credit files.'
      );
    });
  });

  it('requires the bank statements of a legal entity', () => {
    const root = show({
      ...pendingDashboard,
      account: { ...pendingDashboard.account, legalForm: 'ENTITY' },
      requirements: pendingDashboard.requirements.map((item) =>
        item.document === 'BANK_STATEMENTS' ? { ...item, required: true, status: 'PENDING_VALIDATION' } : item
      )
    });

    expect(requirement(root, 'BANK_STATEMENTS')).toContain('Pending validation');
    expect(text(root)).toContain('Legal entity: the bank statements of the last 3 months are mandatory.');
  });

  describe('completed journey', () => {
    it('shows an active account with its milestones, durations and operations', () => {
      const root = show(completedDashboard);

      expect(text(banner(root))).toContain('Account active and operating');
      expect(text(banner(root))).toMatch(/Activated on 2026-12-08\. First deposit on 2026-12-1[01] \d{2}:\d{2}\./);
      expect(root.querySelectorAll('[data-status="COMPLETED"]')).toHaveLength(6);
      expect(root.querySelectorAll('[aria-current="step"]')).toHaveLength(0);
      expect(fact(details(root, 'ONBOARDING'), 'Duration')).toBe('1 d 2 h');
      expect(fact(details(root, 'ACTIVATION'), 'Duration')).toBe('Same day');
      expect(fact(details(root, 'ACTIVATION'), 'Completed on')).toBe('2026-12-08');
      expect(text(details(root, 'ACTIVATION'))).toContain('Account 000000031 active in Mifos X');
      expect(fact(details(root, 'DEPOSIT'), 'Duration')).toBe('2 days');
      expect(text(details(root, 'DEPOSIT'))).toContain('+ MXN 20,000.00');
      expect(text(details(root, 'WITHDRAWAL'))).toContain('− MXN 2,000.00');
    });

    it('labels a teller operation only when the backend proves it, and links to the transactions', () => {
      const [
        withdrawal,
        deposit
      ] = completedDashboard.operations.recent;
      const root = show({
        ...completedDashboard,
        operations: {
          ...completedDashboard.operations,
          recent: [
            withdrawal,
            { ...deposit, channel: null, teller: null, cashier: null, branch: null, paymentType: 'Cash' }
          ]
        }
      });
      const operations = region(root, 'acquisition-operations-title');
      const [
        first,
        second
      ] = Array.from(operations.querySelectorAll('[data-transaction]'));

      expect(text(first)).toContain('First withdrawal');
      expect(text(first)).toContain('Teller · Caja Sur · M. Ortiz · South');
      expect(text(first)).toContain('Balance MXN 18,000.00');
      expect(text(second)).toContain('First deposit');
      expect(text(second)).not.toContain('Teller');
      expect(text(second)).toContain('Cash');
      expect(fact(operations, 'Deposits (1)')).toBe('MXN 20,000.00');
      expect(fact(operations, 'From registration to first deposit')).toBe('9 days');
      expect(operations.querySelector('.view-all')?.getAttribute('href')).toBe('/transactions');
      expect(first.querySelector('a')?.getAttribute('href')).toBe('/transactions/502');
    });

    it('marks human decisions with who took them', () => {
      const events = region(show(completedDashboard), 'acquisition-timeline-title').querySelectorAll('[data-event]');

      expect(Array.from(events).map((event) => (event as HTMLElement).dataset['event'])).toEqual([
        'WITHDRAWAL',
        'FIRST_DEPOSIT',
        'ACCOUNT_ACTIVATED',
        'HUMAN_REVIEW'
      ]);
      expect(text(events[3])).toContain('Human decision');
      expect(text(events[3])).toContain('R. Salas · Internal control');
      expect(text(events[3])).toContain('Twenty CRM');
      expect(events[2].querySelector('time')?.textContent?.trim()).toBe('2026-12-08');
    });
  });

  it('keeps Won without an active account in the activation stage', () => {
    const root = show(
      withStage(
        withStage(
          withStage(
            {
              ...completedDashboard,
              status: 'IN_PROGRESS',
              currentStage: 'ACTIVATION',
              account: { ...completedDashboard.account, status: 'APPROVED', activatedOn: null }
            },
            'ACTIVATION',
            { status: 'CURRENT', completedAt: null, aging: { days: 0, trafficLight: 'NONE', source: 'x' } }
          ),
          'DEPOSIT',
          { status: 'PENDING', completedAt: null }
        ),
        'WITHDRAWAL',
        { status: 'PENDING', completedAt: null }
      )
    );

    expect(text(banner(root))).toContain('Pending activation');
    expect(text(banner(root))).toContain('the account has not been activated in Mifos X');
    expect(node(root, 'ACTIVATION').dataset['status']).toBe('CURRENT');
    expect(text(details(root, 'ACTIVATION'))).not.toContain('active in Mifos X');
  });

  it.each<{ days: number; trafficLight: AcquisitionAging['trafficLight']; tone: string; overdue: boolean }>([
    { days: 0, trafficLight: 'NONE', tone: 'current', overdue: false },
    { days: 1, trafficLight: 'YELLOW', tone: 'yellow', overdue: false },
    { days: 5, trafficLight: 'YELLOW', tone: 'yellow', overdue: false },
    { days: 6, trafficLight: 'ORANGE', tone: 'orange', overdue: false },
    { days: 10, trafficLight: 'ORANGE', tone: 'orange', overdue: false },
    { days: 11, trafficLight: 'RED', tone: 'red', overdue: true }
  ])('shows $days days without action as $trafficLight', ({ days, trafficLight, tone, overdue }) => {
    const root = show(
      withStage({ ...pendingDashboard, crmState: 'UNDER_VERIFICATION' }, 'COMPLIANCE', {
        status: 'CURRENT',
        actionRequiredReason: null,
        aging: { days, trafficLight, source: 'TWENTY_CRM_TIMELINE' }
      })
    );

    expect(node(root, 'COMPLIANCE').dataset['tone']).toBe(tone);
    expect(fact(details(root, 'COMPLIANCE'), 'Days without action')).toBe(String(days));
    expect(text(banner(root)).includes('Overdue')).toBe(overdue);
    expect(text(root)).toContain('No prospect should remain unattended for more than 10 days.');
  });

  it('reports an unknown last action as unavailable instead of zero days', () => {
    const root = show(
      withStage(pendingDashboard, 'COMPLIANCE', {
        lastActionAt: null,
        aging: { days: null, trafficLight: 'UNKNOWN', source: 'TWENTY_CRM_TIMELINE' }
      })
    );

    expect(fact(details(root, 'COMPLIANCE'), 'Days without action')).toBe('Not available');
    expect(node(root, 'COMPLIANCE').dataset['tone']).toBe('orange');
    expect(text(banner(root))).toContain('Action required');
    expect(text(banner(root))).not.toContain('Days without action');
  });

  it('keeps the known dates of a stage that the CRM left without evidence of its completion', () => {
    const compliance = details(
      show(withStage(completedDashboard, 'COMPLIANCE', { status: 'UNAVAILABLE', completedAt: null })),
      'COMPLIANCE'
    );

    expect(text(compliance)).toContain('Status unavailable');
    expect(compliance.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-02T18:11:00Z');
  });

  it('turns an overdue required action red', () => {
    const root = show(
      withStage(pendingDashboard, 'COMPLIANCE', {
        aging: { days: 12, trafficLight: 'RED', source: 'TWENTY_CRM_TIMELINE' }
      })
    );

    expect(banner(root).classList).toContain('tone-red');
    expect(text(banner(root))).toContain('Action required');
    expect(text(banner(root))).toContain('12 days without action in the stage File. The limit is 10 days.');
  });

  it.each<{ sourceStatus: AcquisitionDashboard['sourceStatus']; title: string; chip: string }>([
    { sourceStatus: 'UNAVAILABLE', title: 'Twenty CRM is not available', chip: 'Not available' },
    { sourceStatus: 'STALE', title: 'The Twenty CRM information is out of date', chip: 'Out of date' },
    { sourceStatus: 'NOT_LINKED', title: 'No linked Opportunity', chip: 'Not linked' },
    { sourceStatus: 'AMBIGUOUS', title: 'More than one linked Opportunity', chip: 'Ambiguous link' }
  ])('keeps the account and its transactions when the CRM is $sourceStatus', ({ sourceStatus, title, chip }) => {
    const root = show(withoutCrm(sourceStatus));
    const overview = region(root, 'acquisition-overview-title');

    expect(text(banner(root))).toContain(title);
    expect(text(root)).not.toContain('Account active and operating');
    expect(text(overview)).toContain(`Twenty CRM: ${chip}`);
    expect(fact(overview, 'Application ID')).toBe('Not available');
    expect(fact(overview, 'Current balance')).toBe('MXN 18,000.00');
    expect(node(root, 'COMPLIANCE').dataset['status']).toBe('UNAVAILABLE');
    expect(details(root, 'COMPLIANCE').querySelector('dl')).toBeNull();
    expect(node(root, 'DEPOSIT').dataset['status']).toBe('COMPLETED');
    expect(text(region(root, 'acquisition-timeline-title'))).toContain('The events of Twenty CRM are not shown now.');
    // Without a current Opportunity there is no file to open.
    expect(root.querySelector('button')).toBeNull();
  });

  it('explains a lost Opportunity, a blocked account and an unknown CRM state', () => {
    expect(text(banner(show({ ...pendingDashboard, crmState: 'LOST', status: 'LOST', currentStage: null })))).toContain(
      'Opportunity lost'
    );
    expect(
      text(banner(show({ ...pendingDashboard, crmState: 'UNKNOWN', status: 'UNKNOWN', currentStage: null })))
    ).toContain('Unknown CRM state');
    expect(text(banner(show(withStage(pendingDashboard, 'ACTIVATION', { status: 'BLOCKED' }))))).toContain(
      'The acquisition is blocked at Activation.'
    );
  });

  it('keeps every significant digit of an amount and shows a missing one as not available', () => {
    const overview = region(
      show({
        ...completedDashboard,
        account: { ...completedDashboard.account, balance: '9007199254740.123456', availableBalance: null }
      }),
      'acquisition-overview-title'
    );

    expect(fact(overview, 'Current balance')).toBe('MXN 9,007,199,254,740.123456');
    expect(fact(overview, 'Available balance')).toBe('Not available');
  });

  it('warns when the data on screen could not be refreshed', () => {
    const root = show(completedDashboard);
    fixture.componentRef.setInput('refreshFailed', true);
    fixture.detectChanges();

    const alert = root.querySelector('[role="alert"]');
    expect(text(alert)).toMatch(/could not be refreshed\. This information was read on 2026-12-1[67] \d{2}:\d{2}/);
  });

  it('shows the retention period only when one is configured', () => {
    const root = show({ ...completedDashboard, retention: { periodYears: 5, policyReference: 'MX-DEP-05' } });

    expect(fact(region(root, 'acquisition-retention-title'), 'Retention period')).toBe('5 years · MX-DEP-05');
  });

  it('falls back to translated labels for values it does not know', () => {
    const root = show(
      withStage(
        {
          ...completedDashboard,
          account: { ...completedDashboard.account, status: 'INTERNAL_STATUS' },
          timeline: [{ ...completedDashboard.timeline[0], type: 'INTERNAL_EVENT' as never }]
        },
        'APPROVAL',
        { status: 'INTERNAL_STAGE' as never }
      )
    );

    expect(text(node(root, 'APPROVAL'))).toContain('Status unavailable');
    expect(text(root)).not.toContain('INTERNAL_');
  });

  describe('file index', () => {
    const index = (root: HTMLElement) => region(root, 'acquisition-file-index-title');

    it('offers to open the index without reading it, and reports the missing items', () => {
      const root = show(pendingDashboard);
      const toggled: boolean[] = [];
      fixture.componentInstance.fileIndexToggled.subscribe((open) => toggled.push(open));

      expect(text(index(root))).toContain('Missing items: 1');
      expect(text(index(root))).toContain('Documents required so far: 3. Indexed: 2.');
      expect(index(root).querySelector('table')).toBeNull();
      const button = index(root).querySelector('button') as HTMLButtonElement;
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(toggled).toEqual([]);
      button.click();
      expect(toggled).toEqual([true]);
    });

    it('lists system, external ID, custodian and status, and who consulted the index', () => {
      const root = show(pendingDashboard, { kind: 'open', index: pendingFileIndex });
      const rows = Array.from(index(root).querySelectorAll('tbody tr')).map((row) =>
        Array.from(row.querySelectorAll('td')).map(text)
      );

      expect(rows).toHaveLength(7);
      expect(rows[0]).toEqual([
        'Official identification',
        'DIDIT',
        'did_e81b07c4',
        'Compliance',
        'check Indexed'
      ]);
      expect(rows[2].slice(2)).toEqual([
        'Not available',
        'Compliance',
        'error_outline Missing'
      ]);
      expect(rows[3][4]).toBe('remove Optional');
      expect(rows[5][4]).toBe('schedule Not yet required');
      expect(text(index(root).querySelector('.access-log'))).toContain('A. Vega · Compliance');
      expect(text(index(root))).toContain('Consultations made in other systems are not listed.');
      expect(index(root).querySelectorAll('a, input')).toHaveLength(0);
    });

    it('counts the documents of the open index, which can be newer than the board', () => {
      const root = show(pendingDashboard, {
        kind: 'open',
        index: {
          ...pendingFileIndex,
          status: 'COMPLETE',
          indexedCount: 3,
          missingCount: 0,
          entries: pendingFileIndex.entries!.map((entry) =>
            entry.document === 'PROOF_OF_ADDRESS' ? { ...entry, externalId: 'did_e81b09a2', status: 'INDEXED' } : entry
          )
        }
      });

      expect(text(index(root).querySelector('.panel-header .status-chip'))).toBe('check Complete');
      expect(text(index(root))).toContain('Documents required so far: 3. Indexed: 3.');
      expect(text(index(root))).not.toContain('Missing');
    });

    it('does not call a file complete while no document is required', () => {
      const root = show({
        ...pendingDashboard,
        fileIndexSummary: { status: 'COMPLETE', indexedCount: 0, requiredCount: 0, missingCount: 0 }
      });

      expect(text(index(root).querySelector('.status-chip'))).toBe('schedule Not yet required');
      expect(text(index(root))).toContain('No documents are required yet.');
    });

    it('reports an index without a current Opportunity as not available', () => {
      const root = show(pendingDashboard, {
        kind: 'open',
        index: { ...pendingFileIndex, applicationId: null, status: 'UNKNOWN', entries: null, accessLog: null }
      });

      expect(text(index(root))).toContain('The file index is not available now.');
      expect(index(root).querySelector('.access-log')).toBeNull();
    });
  });

  it('is read-only: the only control opens the file index', () => {
    const root = show(completedDashboard);

    expect(root.querySelectorAll('input, select, textarea, form, mat-checkbox, mat-slide-toggle')).toHaveLength(0);
    expect(root.querySelectorAll('button')).toHaveLength(1);
  });
});
