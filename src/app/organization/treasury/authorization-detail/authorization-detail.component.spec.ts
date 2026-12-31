/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TreasuryHarness } from '../testing/treasury-harness';
import { CHECKER, CONFLICT, LINES, RED, RawDetail, event, rawDetail, refusal } from '../testing/treasury.fixtures';
import { AuthorizationDetailComponent } from './authorization-detail.component';

const PATH = '/authorizations/3';
const APPROVER = [
  'READ_TREASURY',
  'APPROVE_TREASURY_BATCH'
];
const signature = (decision: string, reason: string | null = null) => ({
  user: CHECKER,
  decision,
  reason,
  decidedAt: '2026-12-28T18:00:00Z'
});

describe('AuthorizationDetailComponent', () => {
  let screen: TreasuryHarness;

  async function open(detail: RawDetail = rawDetail(), permissions = APPROVER, userId = 5): Promise<void> {
    screen = await TreasuryHarness.open(PATH, permissions, userId);
    answerAll(detail);
  }
  function answerAll(detail: RawDetail, history: object[] = [event(1)]): void {
    screen.answer(PATH, detail);
    answerParts(history);
  }
  function answerParts(history: object[] = [event(1)]): void {
    screen.answer(`${PATH}/transactions`, LINES);
    screen.answer(`${PATH}/history`, history);
  }
  const component = () =>
    screen.router.fixture.debugElement.query(By.directive(AuthorizationDetailComponent))
      .componentInstance as AuthorizationDetailComponent;
  const dialog = () => screen.element.querySelector('mifosx-treasury-decision-dialog');

  /** Opens the dialog of a decision, writes the reason and confirms. */
  async function decide(name: string, reason = ''): Promise<void> {
    screen.button(name)!.click();
    await screen.settle();
    const field = dialog()!.querySelector('textarea')!;
    field.value = reason;
    field.dispatchEvent(new Event('input'));
    screen.router.detectChanges();
    await confirmDecision();
  }

  async function confirmDecision(): Promise<void> {
    const buttons = dialog()!.querySelectorAll('button');
    buttons[buttons.length - 1].click();
    await screen.settle();
  }

  function switchUser(): void {
    const auth = TestBed.inject(AuthenticationService);
    jest.spyOn(auth, 'getCredentials').mockReturnValue({ ...auth.getCredentials(), userId: 6 });
  }

  afterEach(() => screen.http.verify());

  describe('review', () => {
    it('shows the batch, its totals and its limits', async () => {
      await open(rawDetail({ ...RED }));
      const text = screen.text();

      for (const expected of [
        'LOT-20261228-000011',
        'Request no. 3',
        '300.30 MXN',
        'BANORTE-CUSTOMERS',
        'TEST-POLICY-1',
        '988179f94c081e1ae89db9217ba205b1ce54b927213cab0e63134098428e8a70',
        'Customer withdrawal Transactions: 2',
        'Approval by a checker and an executive, with reasons',
        'Largest transaction: Over the limit',
        'Agreed with the customer',
        '1,500.50 MXN',
        '2,000.00 MXN'
      ]) {
        expect(text).toContain(expected);
      }
      // A limit on the number of transactions is not an amount.
      expect(text).toMatch(/Transactions in the batch 2 — 80 100/);
    });

    it('keeps authorization and processing apart, and never calls an authorized batch paid', async () => {
      await open(
        rawDetail(
          { status: 'AUTHORIZED', permittedActions: [] },
          { checker: signature('APPROVED'), authorizedAmount: 300.3 }
        )
      );

      expect(screen.text()).toContain('Authorization status Authorized');
      expect(screen.text()).toContain('Processing status Draft');
      expect(screen.text()).toContain('Authorized does not mean paid: this batch has not been sent to the bank.');
      expect(screen.text()).toContain('Mariana Checker Approved');
    });

    it('shows customer data only as the backend sends it', async () => {
      await open();
      const [
        masked,
        clear
      ] = Array.from(screen.element.querySelectorAll('.lines tr.mat-mdc-row')).map((row) => row.textContent);

      expect(masked).toContain('Hidden');
      expect(clear).toContain('Client no. 1');
      expect(clear).toContain('Loan no. 7');
      expect(clear).toContain('BENEFICIARY-1');
      expect(screen.text()).toContain('because you do not have permission to see clients');
    });

    it('pages the transactions on the server', async () => {
      await open();
      component().changeLinesPage({ pageIndex: 2, pageSize: 10, length: 60 });

      expect(screen.answer(`${PATH}/transactions`, LINES).params.toString()).toBe('offset=20&limit=10');
    });

    it('shows the history without the address of its actors, and loads the rest after the last event', async () => {
      screen = await TreasuryHarness.open(PATH, APPROVER);
      const first = Array.from({ length: 50 }, (_, index) => event(index + 1));
      answerAll(rawDetail(), first);

      expect(screen.text()).toContain('Status changed Not submitted → changed to Pending checker');
      expect(screen.text()).toContain('Ana Maker');
      expect(screen.text()).not.toContain('10.0.0.8');

      screen.button('Show more')!.click();
      const request = screen.answer(`${PATH}/history`, [event(51, { reason: 'Wrong account', actor: null })]);

      expect(request.params.toString()).toBe('afterId=50&limit=50');
      expect(component().history.value()).toHaveLength(51);
      expect(screen.text()).toContain('System');
      expect(screen.text()).toContain('Wrong account');
      expect(screen.button('Show more')).toBeUndefined();
    });

    it('names a classification in its history by the type of the transaction', async () => {
      screen = await TreasuryHarness.open(PATH, APPROVER);
      answerAll(rawDetail(), [
        event(1, { dimension: 'CLASSIFICATION', fromStatus: 'UNCLASSIFIED', toStatus: 'SUPPLIER_PAYMENT' })
      ]);

      expect(screen.text()).toContain('Not classified → changed to Supplier payment');
    });

    it('explains why an expired request can only be rejected', async () => {
      await open(rawDetail({ risk: 'RED', problems: ['AUTHORIZATION_EXPIRED'], permittedActions: ['REJECT'] }));

      expect(screen.text()).toContain('The time to authorize this batch is over');
      expect(screen.button('Approve')).toBeUndefined();
      expect(screen.button('Reject')).toBeDefined();
    });

    it('shows a request that does not exist, or that another branch owns', async () => {
      screen = await TreasuryHarness.open(PATH, APPROVER);
      screen.fail(PATH, 404, refusal('authorization.not.found'));
      screen.fail(`${PATH}/transactions`, 404, refusal('authorization.not.found'));
      screen.fail(`${PATH}/history`, 404, refusal('authorization.not.found'));

      expect(screen.text()).toContain('belongs to a branch you cannot see');
      expect(screen.button('Approve')).toBeUndefined();
    });
  });

  describe('who may decide', () => {
    it('never lets makers decide on their own request, not even in code', async () => {
      await open(rawDetail(), ['ALL_FUNCTIONS'], 4);
      component().decide('APPROVE');
      component().decide('REJECT');
      await screen.settle();

      expect(dialog()).toBeNull();
      expect(screen.button('Approve')).toBeUndefined();
      expect(screen.text()).toContain('You submitted this request, so another user has to review it.');
    });

    it('needs the permission to approve', async () => {
      await open(rawDetail(), ['READ_TREASURY']);
      component().decide('APPROVE');
      await screen.settle();

      expect(dialog()).toBeNull();
      expect(screen.text()).toContain('you do not have permission to authorize it');
    });

    it('leaves the exception to an executive', async () => {
      await open(
        rawDetail({
          ...RED,
          status: 'PENDING_EXCEPTION',
          permittedActions: [
            'APPROVE_EXCEPTION',
            'REJECT_EXCEPTION'
          ]
        })
      );

      expect(screen.text()).toContain('An executive now has to decide on the exception.');
      expect(component().decisions()).toEqual([]);
    });
  });

  describe('decision', () => {
    it('blocks decisions when the transactions failed to load', async () => {
      screen = await TreasuryHarness.open(PATH, APPROVER);
      screen.answer(PATH, rawDetail());
      screen.answer(`${PATH}/history`, [event(1)]);
      expect(screen.button('Approve')!.disabled).toBe(true);

      screen.fail(`${PATH}/transactions`, 500);
      expect(screen.button('Approve')!.disabled).toBe(true);
      expect(screen.button('Reject')!.disabled).toBe(true);
      component().decide('APPROVE');
      await screen.settle();
      expect(dialog()).toBeNull();
      screen.http.expectNone(() => true);

      screen.button('Retry')!.click();
      screen.answer(`${PATH}/transactions`, LINES);
      expect(screen.button('Approve')!.disabled).toBe(false);
    });

    it('signs the content on the page and shows the answer', async () => {
      await open();
      await decide('Approve');
      const approve = screen.request(`${PATH}/approve`);

      expect(approve.request.body).toEqual({
        contentHash: rawDetail().contentHash,
        reason: null,
        idempotencyKey: expect.stringMatching(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/)
      });

      approve.flush(
        JSON.stringify(rawDetail({ status: 'AUTHORIZED', permittedActions: [] }, { checker: signature('APPROVED') }))
      );
      answerParts([
        event(1),
        event(2, { fromStatus: 'PENDING_CHECKER', toStatus: 'AUTHORIZED', actor: CHECKER })
      ]);

      expect(screen.text()).toContain('The batch is authorized. Nothing has been sent to the bank.');
      expect(screen.button('Approve')).toBeUndefined();
      expect(component().history.value()).toHaveLength(2);
    });

    it('sends nothing when the dialog is cancelled', async () => {
      await open();
      screen.button('Approve')!.click();
      await screen.settle();
      dialog()!.querySelector('button')!.click();
      await screen.settle();

      screen.http.expectNone(() => true);
    });

    it('blocks confirmation when another user signs in while the dialog is open', async () => {
      await open();
      screen.button('Approve')!.click();
      await screen.settle();
      switchUser();
      await confirmDecision();

      screen.http.expectNone(() => true);
      expect(screen.text()).toContain('Your sign-in changed. Reopen this request to review it again.');
    });

    it('needs a reason to reject', async () => {
      await open();
      await decide('Reject');
      expect(dialog()!.textContent).toContain('Enter a reason.');
      screen.http.expectNone(() => true);

      const field = dialog()!.querySelector('textarea')!;
      field.value = 'Wrong account';
      field.dispatchEvent(new Event('input'));
      const buttons = dialog()!.querySelectorAll('button');
      buttons[buttons.length - 1].click();
      await screen.settle();
      const reject = screen.request(`${PATH}/reject`);
      expect(reject.request.body).toMatchObject({ reason: 'Wrong account' });
      reject.flush(
        JSON.stringify(rawDetail({ status: 'REJECTED', processingStatus: 'CANCELLED', permittedActions: [] }))
      );
      answerParts();

      expect(screen.text()).toContain('Its transactions can be corrected and submitted in a new batch.');
    });

    it('refers a batch over its limits to an executive', async () => {
      await open(rawDetail({ ...RED }));
      await decide('Approve and refer', 'Known supplier');
      const refer = screen.request(`${PATH}/approve`);
      expect(refer.request.body).toMatchObject({ reason: 'Known supplier' });
      refer.flush(JSON.stringify(rawDetail({ ...RED, status: 'PENDING_EXCEPTION', permittedActions: [] })));
      answerParts();

      expect(screen.text()).toContain('The batch now waits for an executive.');
      expect(component().decisions()).toEqual([]);
    });

    it('cannot be sent twice', async () => {
      await open();
      await decide('Approve');

      expect(screen.button('Approve')!.disabled).toBe(true);
      expect(screen.button('Reject')!.disabled).toBe(true);
      component().decide('APPROVE');
      await screen.settle();
      expect(dialog()).toBeNull();

      screen.answer(`${PATH}/approve`, rawDetail({ status: 'AUTHORIZED', permittedActions: [] }));
      answerParts();
    });

    it('repeats an unanswered decision with the same key and allows no other one meanwhile', async () => {
      await open();
      await decide('Approve');
      const first = screen.request(`${PATH}/approve`);
      first.error(new ProgressEvent('error'));

      expect(screen.text()).toContain('The server did not confirm your decision');
      expect(screen.button('Reject')!.disabled).toBe(true);
      expect(screen.button('Refresh')!.disabled).toBe(true);

      screen.button('Send again')!.click();
      const second = screen.request(`${PATH}/approve`);
      expect(second.request.body).toEqual(first.request.body);
      second.flush(JSON.stringify(rawDetail({ status: 'AUTHORIZED', permittedActions: [] })));
      answerParts();

      expect(screen.text()).toContain('The batch is authorized.');
      expect(screen.text()).not.toContain('did not confirm');
    });

    it('blocks retrying an unanswered decision under a different user', async () => {
      await open();
      await decide('Approve');
      screen.request(`${PATH}/approve`).error(new ProgressEvent('error'));
      switchUser();
      screen.button('Send again')!.click();

      screen.http.expectNone(() => true);
      expect(screen.button('Send again')!.disabled).toBe(true);
    });

    it('uses a new key for a new decision', async () => {
      await open();
      await decide('Approve');
      const first = screen.request(`${PATH}/approve`);
      first.flush('', { status: 503, statusText: 'Unavailable' });
      screen.router.detectChanges();

      screen.button('Check the request')!.click();
      answerAll(rawDetail());
      expect(screen.text()).toContain('The request is still pending.');
      expect(component().canDecide('APPROVE')).toBe(false);

      screen.button('I have reviewed it')!.click();
      await decide('Approve');
      const second = screen.request(`${PATH}/approve`);
      expect((second.request.body as { idempotencyKey: string }).idempotencyKey).not.toBe(
        (first.request.body as { idempotencyKey: string }).idempotencyKey
      );
      second.flush(JSON.stringify(rawDetail({ status: 'AUTHORIZED', permittedActions: [] })));
      answerParts();
    });

    it('finds out that an unanswered decision was recorded', async () => {
      await open();
      await decide('Approve');
      screen.request(`${PATH}/approve`).flush('', { status: 504, statusText: 'Timeout' });
      screen.router.detectChanges();

      screen.button('Check the request')!.click();
      answerAll(rawDetail({ status: 'AUTHORIZED', permittedActions: [] }));

      expect(screen.text()).toContain('The request is no longer pending.');
      expect(component().unanswered()).toBeNull();
    });

    it('stops after a conflict until the user has reviewed the current request', async () => {
      await open();
      await decide('Approve');
      screen.fail(`${PATH}/approve`, 409, CONFLICT);
      answerAll(rawDetail({ amount: 999.99 }, { contentHash: 'f'.repeat(64) }));

      expect(screen.text()).toContain('The request changed or somebody else decided first.');
      expect(screen.text()).toContain('999.99 MXN');
      expect(screen.button('Approve')).toBeUndefined();
      component().decide('APPROVE');
      await screen.settle();
      expect(dialog()).toBeNull();

      screen.button('I have reviewed it')!.click();
      await decide('Approve');
      const approve = screen.request(`${PATH}/approve`);
      expect(approve.request.body).toMatchObject({ contentHash: 'f'.repeat(64) });
      approve.flush(JSON.stringify(rawDetail({ status: 'AUTHORIZED', permittedActions: [] })));
      answerParts();
    });

    it('clears prior transactions after a conflict and requires the new first page before confirming review', async () => {
      await open();
      component().changeLinesPage({ pageIndex: 2, pageSize: 10, length: 60 });
      screen.answer(`${PATH}/transactions`, { ...LINES, totalFilteredRecords: 60 });
      expect(screen.text()).toContain(LINES.pageItems[0].reference);

      await decide('Approve');
      screen.fail(`${PATH}/approve`, 409, CONFLICT);
      screen.answer(PATH, rawDetail({ amount: 999.99 }, { contentHash: 'f'.repeat(64) }));
      screen.answer(`${PATH}/history`, [event(1)]);

      expect(screen.button('I have reviewed it')!.disabled).toBe(true);
      expect(screen.text()).not.toContain(LINES.pageItems[0].reference);
      const reload = screen.request(`${PATH}/transactions`);
      expect(reload.request.params.toString()).toBe('offset=0&limit=10');
      reload.flush('', { status: 500, statusText: 'Error' });
      expect(screen.button('I have reviewed it')!.disabled).toBe(true);
      component().confirmReview();
      expect(screen.button('Approve')).toBeUndefined();
      expect(screen.text()).not.toContain(LINES.pageItems[0].reference);

      screen.button('Retry')!.click();
      screen.answer(`${PATH}/transactions`, {
        totalFilteredRecords: 1,
        pageItems: [{ ...LINES.pageItems[0], reference: 'NEW-TRANSACTION' }]
      });
      expect(screen.text()).toContain('NEW-TRANSACTION');
      expect(screen.button('I have reviewed it')!.disabled).toBe(false);
    });

    it.each([
      [
        'authorization.expired',
        'The time to authorize this batch is over.'
      ],
      [
        'configuration.changed',
        'The treasury configuration changed'
      ],
      [
        'content.changed',
        'The content of the batch changed'
      ],
      [
        'self.approval',
        'You cannot decide on a request you submitted yourself.'
      ]
    ])('explains the refusal %s and loads the request again', async (code, explanation) => {
      await open();
      await decide('Approve');
      screen.fail(`${PATH}/approve`, 403, refusal(code));
      answerAll(rawDetail({ permittedActions: ['REJECT'] }));

      expect(screen.text()).toContain(explanation);
      expect(component().unanswered()).toBeNull();
      expect(component().decisions()).toEqual(['REJECT']);
    });
  });
});
