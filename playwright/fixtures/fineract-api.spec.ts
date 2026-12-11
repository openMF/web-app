/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect } from '@playwright/test';

import { FineractApiClient } from './fineract-api';

/**
 * Pure-logic unit spec for {@link FineractApiClient} URL construction —
 * no live backend, no browser. The request context is replaced with a
 * recorder so the assertion is on the URL the client *would* send.
 *
 * Regression target: `productId: 0` is a valid product scope. A
 * truthiness guard (`if (productId)`) drops it, silently downgrading the
 * template request to an unscoped one. These tests pin the explicit
 * `!== undefined` guard in `getLoanTemplate` / `getSavingsAccountTemplate`.
 */

/**
 * Build a client whose request context records the URL of the next GET
 * and returns a minimal OK/JSON response, so template methods resolve
 * without touching the network.
 *
 * @param record - Receives the URL passed to `ctx.get`.
 * @returns A `FineractApiClient` with its private context stubbed.
 */
function clientRecordingGetUrl(record: (url: string) => void): FineractApiClient {
  const client = new FineractApiClient('http://localhost', 'default', 'user', 'pass');
  // The request context is a private field created in `init()`; the unit
  // under test is URL construction, so a recording stub stands in for it.
  (client as unknown as { ctx: unknown }).ctx = {
    get: async (url: string) => {
      record(url);
      return { ok: () => true, json: async () => ({}) };
    }
  };
  return client;
}

test.describe('FineractApiClient · template product scoping', () => {
  test('getSavingsAccountTemplate sends productId=0 rather than dropping it', async () => {
    let requestedUrl = '';
    const client = clientRecordingGetUrl((url) => (requestedUrl = url));

    await client.getSavingsAccountTemplate(1, 0);

    expect(requestedUrl).toContain('productId=0');
  });

  test('getLoanTemplate sends productId=0 rather than dropping it', async () => {
    let requestedUrl = '';
    const client = clientRecordingGetUrl((url) => (requestedUrl = url));

    await client.getLoanTemplate(1, 0);

    expect(requestedUrl).toContain('productId=0');
  });

  test('getSavingsAccountTemplate omits productId when it is undefined', async () => {
    let requestedUrl = '';
    const client = clientRecordingGetUrl((url) => (requestedUrl = url));

    await client.getSavingsAccountTemplate(1);

    expect(requestedUrl).not.toContain('productId');
  });
});

/**
 * Stand-in for the request context of a client: answers GET /glaccounts
 * from `accounts` and records every POST. `failFirstPost` makes the
 * first create answer like a create that lost to another worker.
 */
function clientWithGlAccounts(
  accounts: Array<{ id: number; glCode: string }>,
  options: { failFirstPost?: () => void; failAllPosts?: boolean; failureBody?: string } = {}
): { client: FineractApiClient; posted: Array<Record<string, unknown>>; listings: () => number } {
  const client = new FineractApiClient('http://localhost', 'default', 'user', 'pass');
  const posted: Array<Record<string, unknown>> = [];
  let listings = 0;
  let failNext = options.failFirstPost !== undefined;
  const failureBody = options.failureBody ?? 'duplicate';
  (client as unknown as { ctx: unknown }).ctx = {
    get: async () => {
      listings += 1;
      return { ok: () => true, json: async () => [...accounts] };
    },
    post: async (_url: string, body: { data: Record<string, unknown> }) => {
      if (failNext || options.failAllPosts) {
        failNext = false;
        options.failFirstPost?.();
        return { ok: () => false, status: () => 403, statusText: () => 'Forbidden', text: async () => failureBody };
      }
      posted.push(body.data);
      const id = 100 + posted.length;
      accounts.push({ id, glCode: String(body.data.glCode) });
      return { ok: () => true, json: async () => ({ resourceId: id }) };
    }
  };
  // The retry pause is real time; nothing to wait for against a stub.
  (client as unknown as { waitForCreateRaceRetry: () => Promise<void> }).waitForCreateRaceRetry = async () => {};
  return { client, posted, listings: () => listings };
}

test.describe('FineractApiClient · accounting seed', () => {
  const definitions = Object.values(FineractApiClient.E2E_GL_ACCOUNTS);

  test('ensureE2EGlAccounts creates every account on an empty chart, from one listing', async () => {
    const { client, posted, listings } = clientWithGlAccounts([]);

    const ids = await client.ensureE2EGlAccounts();

    expect(posted.map((data) => data.glCode)).toEqual(definitions.map((definition) => definition.glCode));
    expect(new Set(Object.values(ids)).size).toBe(definitions.length);
    expect(listings()).toBe(1);
  });

  test('ensureE2EGlAccounts reuses accounts that exist and creates only the missing ones', async () => {
    const gl = FineractApiClient.E2E_GL_ACCOUNTS;
    const existing = definitions
      .filter((definition) => definition.glCode !== gl.interestOnSavings.glCode)
      .map((definition, index) => ({ id: index + 1, glCode: definition.glCode }));
    const { client, posted } = clientWithGlAccounts(existing);

    const ids = await client.ensureE2EGlAccounts();

    expect(posted.map((data) => data.glCode)).toEqual([gl.interestOnSavings.glCode]);
    expect(ids.cash).toBe(1);
    expect(ids.interestOnSavings).toBe(101);
  });

  test('ensureE2EGlAccounts takes the account another worker created first', async () => {
    const gl = FineractApiClient.E2E_GL_ACCOUNTS;
    const accounts: Array<{ id: number; glCode: string }> = [];
    const { client, posted } = clientWithGlAccounts(accounts, {
      // The other worker's account appears between this worker's listing and its create.
      failFirstPost: () => accounts.push({ id: 77, glCode: gl.cash.glCode })
    });

    const ids = await client.ensureE2EGlAccounts();

    expect(ids.cash).toBe(77);
    expect(posted.map((data) => data.glCode)).not.toContain(gl.cash.glCode);
  });

  test('a lost create reported as a data integrity issue is treated as a race too', async () => {
    const gl = FineractApiClient.E2E_GL_ACCOUNTS;
    const accounts: Array<{ id: number; glCode: string }> = [];
    const { client } = clientWithGlAccounts(accounts, {
      // What Fineract on PostgreSQL answers for some duplicate names.
      failureBody: '{"defaultUserMessage":"Unknown data integrity issue with savings product."}',
      failFirstPost: () => accounts.push({ id: 78, glCode: gl.cash.glCode })
    });

    expect((await client.ensureE2EGlAccounts()).cash).toBe(78);
  });

  test('a create that keeps failing ends in an error that names the cause', async () => {
    const { client } = clientWithGlAccounts([], { failAllPosts: true, failureBody: 'duplicate glCode' });

    await expect(client.ensureE2EGlAccounts()).rejects.toThrow(/ensureE2EGlAccounts.*Last error.*duplicate glCode/s);
  });

  test('getJournalEntries filters by one account and unwraps the page', async () => {
    let requestedUrl = '';
    const client = clientRecordingGetUrl((url) => (requestedUrl = url));

    expect(await client.getJournalEntries({ loanId: 7 })).toEqual([]);
    expect(requestedUrl).toContain('/journalentries?loanId=7');

    await client.getJournalEntries({ savingsId: 9 });
    expect(requestedUrl).toContain('/journalentries?savingsId=9');
  });

  test('getJournalEntries refuses to read the whole ledger', async () => {
    const client = clientRecordingGetUrl(() => {});

    await expect(client.getJournalEntries({})).rejects.toThrow(/exactly one/);
    await expect(client.getJournalEntries({ loanId: 1, savingsId: 2 })).rejects.toThrow(/exactly one/);
  });
});
