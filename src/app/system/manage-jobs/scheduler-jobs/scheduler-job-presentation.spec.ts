/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from '@jest/globals';
import { SchedulerJob } from './models/scheduler-job.model';
import {
  JOB_RUN_STATE_LABELS,
  JOB_STATUS_FILTER_LABELS,
  compareJobsForDisplay,
  countJobsByStatus,
  jobRunState,
  jobSortValue,
  lastRunDuration,
  matchesSearch,
  matchesStatusFilter,
  summarizeJobError,
  timeOf
} from './scheduler-job-presentation';

function job(overrides: Partial<SchedulerJob> = {}): SchedulerJob {
  return {
    jobId: 1,
    displayName: 'Update Loan Arrears',
    shortName: 'LA_ARAG',
    cronExpression: '0 1 0 1/1 * ? *',
    active: true,
    currentlyRunning: false,
    nextRunTime: '2026-12-17T18:31:00Z',
    lastRunHistory: {
      version: 1,
      jobRunStartTime: '2026-12-16T18:31:00.034Z',
      jobRunEndTime: '2026-12-16T18:31:03.658Z',
      status: 'success',
      jobRunErrorMessage: null,
      triggerType: 'cron',
      jobRunErrorLog: null
    },
    ...overrides
  };
}

const failed = (message: string | null = 'boom') =>
  job({ lastRunHistory: { ...job().lastRunHistory, status: 'failed', jobRunErrorMessage: message } });

describe('jobRunState', () => {
  it('reports the outcome of the last run', () => {
    expect(jobRunState(job())).toBe('success');
    expect(jobRunState(failed())).toBe('failed');
    expect(jobRunState(job({ lastRunHistory: undefined }))).toBe('never');
  });

  it('counts any status other than success as a failure', () => {
    expect(jobRunState(job({ lastRunHistory: { ...job().lastRunHistory, status: 'aborted' } }))).toBe('failed');
  });
});

describe('quick filters', () => {
  const jobs = [
    job({ jobId: 1 }),
    job({ jobId: 2, active: false, nextRunTime: undefined, lastRunHistory: undefined }),
    { ...failed(), jobId: 3 },
    job({ jobId: 4, currentlyRunning: true })
  ];

  it('places each job under the filters it belongs to', () => {
    expect(jobs.filter((j) => matchesStatusFilter(j, 'ACTIVE')).map((j) => j.jobId)).toEqual([
      1,
      3,
      4
    ]);
    expect(jobs.filter((j) => matchesStatusFilter(j, 'INACTIVE')).map((j) => j.jobId)).toEqual([2]);
    expect(jobs.filter((j) => matchesStatusFilter(j, 'FAILED')).map((j) => j.jobId)).toEqual([3]);
    expect(jobs.filter((j) => matchesStatusFilter(j, 'NEVER_RUN')).map((j) => j.jobId)).toEqual([2]);
    expect(jobs.filter((j) => matchesStatusFilter(j, 'RUNNING')).map((j) => j.jobId)).toEqual([4]);
    expect(jobs.every((j) => matchesStatusFilter(j, 'ALL'))).toBe(true);
  });

  it('counts the jobs under every filter', () => {
    expect(countJobsByStatus(jobs)).toEqual({ ALL: 4, ACTIVE: 3, INACTIVE: 1, FAILED: 1, NEVER_RUN: 1, RUNNING: 1 });
    expect(countJobsByStatus([])).toEqual({ ALL: 0, ACTIVE: 0, INACTIVE: 0, FAILED: 0, NEVER_RUN: 0, RUNNING: 0 });
  });
});

describe('matchesSearch', () => {
  it('matches the name or the short name', () => {
    expect(matchesSearch(job(), 'arrears')).toBe(true);
    expect(matchesSearch(job(), 'la_ar')).toBe(true);
    expect(matchesSearch(job(), 'savings')).toBe(false);
  });

  it('matches everything when there is no search text, and tolerates a missing short name', () => {
    expect(matchesSearch(job(), '')).toBe(true);
    expect(matchesSearch(job({ shortName: undefined }), 'arrears')).toBe(true);
  });
});

describe('timeOf', () => {
  it('parses times and rejects missing or invalid ones', () => {
    expect(timeOf('2026-12-16T18:31:00Z')).toBe(Date.UTC(2026, 11, 16, 18, 31));
    expect(timeOf(null)).toBeNull();
    expect(timeOf(undefined)).toBeNull();
    expect(timeOf('')).toBeNull();
    expect(timeOf('not a date')).toBeNull();
  });
});

describe('lastRunDuration', () => {
  const run = (start: string, end: string) =>
    job({ lastRunHistory: { ...job().lastRunHistory, jobRunStartTime: start, jobRunEndTime: end } });

  it('formats the run length as hh:mm:ss, rounding up to whole seconds', () => {
    expect(lastRunDuration(job())).toBe('00:00:04');
    expect(lastRunDuration(run('2026-12-16T18:31:00.000Z', '2026-12-16T18:31:00.200Z'))).toBe('00:00:01');
    expect(lastRunDuration(run('2026-12-16T18:00:00Z', '2026-12-16T19:02:05Z'))).toBe('01:02:05');
    expect(lastRunDuration(run('2026-12-16T18:00:00Z', '2026-12-16T18:00:00Z'))).toBe('00:00:00');
  });

  it('has no duration without both ends of a run, or when it ends before it starts', () => {
    expect(lastRunDuration(job({ lastRunHistory: undefined }))).toBeNull();
    expect(lastRunDuration(run('2026-12-16T18:31:00Z', null))).toBeNull();
    expect(lastRunDuration(run('2026-12-16T18:31:05Z', '2026-12-16T18:31:00Z'))).toBeNull();
  });
});

describe('summarizeJobError', () => {
  it('keeps the headline and each distinct cause of a Spring Batch failure, with how often it occurred', () => {
    const message = [
      'exitCode=FAILED;exitDescription=MultiException with 3 contained causes (details available)',
      '1.org.apache.fineract.portfolio.savings.exception.InsufficientAccountBalanceException: Insufficient account balance.',
      '\tat org.apache.fineract.portfolio.savings.domain.SavingsAccount.validate(SavingsAccount.java:1268)',
      '2.org.apache.fineract.portfolio.savings.exception.InsufficientAccountBalanceException: Insufficient account balance.',
      '3.org.apache.fineract.portfolio.loanproduct.exception.LinkedAccountRequiredException: OverdueCharge requires linked savings account for payment',
      ';exitException=null'
    ].join('\n');

    expect(summarizeJobError(message)).toEqual({
      headline: 'MultiException with 3 contained causes (details available)',
      causes: [
        { type: 'InsufficientAccountBalanceException', message: 'Insufficient account balance.', count: 2 },
        {
          type: 'LinkedAccountRequiredException',
          message: 'OverdueCharge requires linked savings account for payment',
          count: 1
        }
      ]
    });
  });

  it('uses the description as the headline when there are no numbered causes', () => {
    expect(
      summarizeJobError(
        'exitCode=FAILED;exitDescription=java.lang.NullPointerException: formatter\n;exitException=null'
      )
    ).toEqual({ headline: 'java.lang.NullPointerException: formatter', causes: [] });
  });

  it('falls back to the first line that is not a stack frame', () => {
    expect(summarizeJobError('Connection refused\n\tat java.net.Socket.connect(Socket.java:1)')).toEqual({
      headline: 'Connection refused',
      causes: []
    });
  });

  it('shortens long text and keeps at most five distinct causes', () => {
    const causes = Array.from({ length: 8 }, (_, i) => `${i + 1}.com.example.Error${i}: problem ${i}`);
    const summary = summarizeJobError(`exitDescription=${'x'.repeat(500)}\n${causes.join('\n')}`);
    expect(summary.headline.length).toBe(240);
    expect(summary.headline.endsWith('…')).toBe(true);
    expect(summary.causes.map((cause) => cause.type)).toEqual([
      'Error0',
      'Error1',
      'Error2',
      'Error3',
      'Error4'
    ]);
  });

  it('keeps long causes apart when only their shortened text is the same', () => {
    const prefix = 'y'.repeat(300);
    const summary = summarizeJobError(
      `1.com.example.Error: ${prefix} first\n2.com.example.Error: ${prefix} second\n3.com.example.Error: ${prefix} first`
    );
    expect(summary.causes).toHaveLength(2);
    expect(summary.causes.map((cause) => cause.count)).toEqual([
      2,
      1
    ]);
    expect(summary.causes[0].message).toBe(summary.causes[1].message);
  });

  it('has no summary without a message', () => {
    expect(summarizeJobError(null)).toBeNull();
    expect(summarizeJobError(undefined)).toBeNull();
    expect(summarizeJobError('  ')).toBeNull();
  });
});

describe('sorting', () => {
  it('sorts by each column, putting jobs that never ran or are not scheduled first', () => {
    expect(jobSortValue(job(), 'displayName')).toBe('update loan arrears');
    expect(jobSortValue(job({ lastRunHistory: undefined }), 'lastRun')).toBe(0);
    expect(jobSortValue(job({ nextRunTime: undefined }), 'nextRunTime')).toBe(0);
    expect(jobSortValue(job(), 'nextRunTime')).toBe(Date.UTC(2026, 11, 17, 18, 31));
    expect(jobSortValue(job({ active: false }), 'status')).toBeLessThan(jobSortValue(job(), 'status') as number);
    expect(jobSortValue(job(), 'status')).toBeLessThan(
      jobSortValue(job({ currentlyRunning: true }), 'status') as number
    );
  });

  it('lists active jobs first, then by name', () => {
    const jobs = [
      job({ displayName: 'Beta', active: false }),
      job({ displayName: 'Zeta' }),
      job({ displayName: 'Alpha' })
    ];
    expect(jobs.sort(compareJobsForDisplay).map((j) => j.displayName)).toEqual([
      'Alpha',
      'Zeta',
      'Beta'
    ]);
  });
});

describe('scheduler job labels', () => {
  const translationsDir = join(process.cwd(), 'src/assets/translations');
  const keys = [
    ...new Set([
      ...Object.values(JOB_STATUS_FILTER_LABELS),
      ...Object.values(JOB_RUN_STATE_LABELS)
    ])
  ];

  it.each(readdirSync(translationsDir).filter((file) => file.endsWith('.json')))('are translated in %s', (file) => {
    const catalog = JSON.parse(readFileSync(join(translationsDir, file), 'utf8'));
    for (const key of keys) {
      const [
        root,
        section,
        ...leaf
      ] = key.split('.');
      expect({ key, text: typeof catalog[root]?.[section]?.[leaf.join('.')] }).toEqual({ key, text: 'string' });
    }
  });
});
