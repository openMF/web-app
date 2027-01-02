/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';

import { HANDLE_HTTP_ERROR_LOCALLY } from '../../core/http/error-handler.interceptor';
import { COPILOT_CONFIG, DEFAULT_COPILOT_CONFIG } from '../copilot.config';
import { CopilotHistoryService, FiledConversation } from './copilot-history.service';
import { AuthenticationService } from '../../core/authentication/authentication.service';

/** A row as Fineract's datatable query returns it. */
function row(id: number, conversation: string, prompt: string, createdAt = '2026-12-01 18:47:20') {
  return {
    id,
    conversation_id: conversation,
    prompt,
    response: `Answer ${id}`,
    created_at: createdAt
  };
}

describe('CopilotHistoryService', () => {
  let http: HttpTestingController;
  let datatable: string;
  let gateway: string;
  let permissions: string[];

  function build(): CopilotHistoryService {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthenticationService, useFactory: () => ({ getCredentials: () => ({ permissions }) }) },
        {
          provide: COPILOT_CONFIG,
          useFactory: () => ({ ...DEFAULT_COPILOT_CONFIG, historyDatatable: datatable, mcpBaseUrl: gateway })
        }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(CopilotHistoryService);
  }

  beforeEach(() => {
    datatable = 'copilot_conversation';
    gateway = 'https://copilot.example.org';
    permissions = ['ALL_FUNCTIONS'];
  });

  afterEach(() => {
    http.verify();
  });

  function read(userId: number | undefined): FiledConversation[] {
    let result: FiledConversation[] = [];
    build()
      .conversationsOf(userId)
      .subscribe((conversations) => (result = conversations));
    return result;
  }

  it("asks Fineract for this officer's turns only, newest first", () => {
    build().conversationsOf(7).subscribe();

    const request = http.expectOne('/datatables/copilot_conversation/query');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.request.columnFilters).toEqual([
      { column: 'user_id', filters: [{ operator: 'EQ', values: ['7'] }] }
    ]);
    expect(request.request.body.sorts).toEqual([{ property: 'id', direction: 'DESC' }]);
    // A bounded read of what the list shows: the reasoning stays on the audit record, not on the wire.
    expect(request.request.body.size).toBe(100);
    expect(request.request.body.request.resultColumns).not.toContain('reasoning');
    request.flush({ content: [] });
  });

  /** A list nobody asked for must not interrupt them with an alert when it cannot be read. */
  it('handles its own errors rather than raising the global alert', () => {
    build().conversationsOf(7).subscribe();

    const request = http.expectOne('/datatables/copilot_conversation/query');
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    request.flush({ content: [] });
  });

  it('puts each conversation back together in the order it happened', () => {
    let result: FiledConversation[] = [];
    build()
      .conversationsOf(7)
      .subscribe((conversations) => (result = conversations));

    http.expectOne('/datatables/copilot_conversation/query').flush({
      content: [
        row(4, 'conv-b', 'Second question in b', '2026-12-01 18:50:00'),
        row(3, 'conv-a', 'Second question in a'),
        row(2, 'conv-b', 'First question in b'),
        row(1, 'conv-a', 'First question in a')
      ]
    });

    expect(result.map((conversation) => conversation.id)).toEqual([
      'conv-b',
      'conv-a'
    ]);
    expect(result[0].messages.map((message) => `${message.role}: ${message.content}`)).toEqual([
      'user: First question in b',
      'assistant: Answer 2',
      'user: Second question in b',
      'assistant: Answer 4'
    ]);
  });

  it('shows an answer without the follow-up suggestions the panel turned into chips', () => {
    let result: FiledConversation[] = [];
    build()
      .conversationsOf(7)
      .subscribe((conversations) => (result = conversations));

    http.expectOne('/datatables/copilot_conversation/query').flush({
      content: [
        {
          ...row(1, 'conv-a', 'Hello'),
          response: 'Client 9 owes 500.\n\n\n```suggest\n- Show the schedule\n- Record a repayment\n```'
        }
      ]
    });

    expect(result[0].messages[1].content).toBe('Client 9 owes 500.');
  });

  /** Fineract stamps rows in UTC without saying so; read as local time it is off by the offset. */
  it('reads the filing time as UTC', () => {
    let result: FiledConversation[] = [];
    build()
      .conversationsOf(7)
      .subscribe((conversations) => (result = conversations));

    http.expectOne('/datatables/copilot_conversation/query').flush({
      content: [row(1, 'conv-a', 'Hello', '2026-12-01 18:47:20')]
    });

    expect(result[0].timestamp).toBe(Date.UTC(2026, 11, 1, 18, 47, 20));
  });

  it('leaves out rows that are not shaped like a filed turn', () => {
    let result: FiledConversation[] = [];
    build()
      .conversationsOf(7)
      .subscribe((conversations) => (result = conversations));

    http.expectOne('/datatables/copilot_conversation/query').flush({
      content: [
        row(1, 'conv-a', 'Kept'),
        { ...row(2, 'conv-a', 'x'), prompt: 42 },
        { ...row(3, '', 'No conversation') },
        { ...row(4, 'conv-a', 'Bad time'), created_at: 'yesterday' },
        null,
        'not a row'
      ]
    });

    expect(result).toHaveLength(1);
    expect(result[0].messages.map((message) => message.content)).toEqual([
      'Kept',
      'Answer 1'
    ]);
  });

  it.each([
    [
      404,
      'datatable not set up'
    ],
    [
      403,
      'role without READ on it'
    ],
    [
      500,
      'Fineract failing'
    ]
  ])('is empty, not an error, when Fineract answers %s (%s)', (status) => {
    let result: FiledConversation[] | null = null;
    let failed = false;
    build()
      .conversationsOf(7)
      .subscribe({ next: (conversations) => (result = conversations), error: () => (failed = true) });

    http.expectOne('/datatables/copilot_conversation/query').flush({}, { status, statusText: 'x' });

    expect(failed).toBe(false);
    expect(result).toEqual([]);
  });

  describe('when long conversations fill a page', () => {
    /** A page as Fineract serves it since FINERACT-3425: at most 100 rows. */
    const full = (firstId: number, conversation: string, length = 100) =>
      Array.from({ length }, (_, i) => row(firstId - i, conversation, `Question ${firstId - i}`));
    const query = () => http.expectOne('/datatables/copilot_conversation/query');

    /** One busy conversation must not push the others out of Recent Chats after sign-out. */
    it('reads the next page for the conversations behind them', () => {
      let result: FiledConversation[] = [];
      build()
        .conversationsOf(7)
        .subscribe((conversations) => (result = conversations));

      const first = query();
      expect(first.request.body.page).toBe(0);
      first.flush({ content: full(1000, 'conv-long') });
      const second = query();
      expect(second.request.body.page).toBe(1);
      second.flush({ content: [row(5, 'conv-older', 'Asked before')] });

      expect(result.map((conversation) => conversation.id)).toEqual([
        'conv-long',
        'conv-older'
      ]);
    });

    /** The 20th conversation may have older turns on the next page. */
    it('keeps reading past 20 conversations while Fineract has more rows', () => {
      let result: FiledConversation[] = [];
      build()
        .conversationsOf(7)
        .subscribe((conversations) => (result = conversations));

      query().flush({
        content: Array.from({ length: 100 }, (_, i) => row(1000 - i, `conv-${i % 20}`, `Question ${i}`)),
        total: 101
      });
      query().flush({ content: [row(5, 'conv-19', 'Opening question')], total: 101 });

      const last = result.find((conversation) => conversation.id === 'conv-19');
      expect(last?.messages?.[0].content).toBe('Opening question');
    });

    it('stops after six pages', () => {
      build().conversationsOf(7).subscribe();

      [
        0,
        1,
        2,
        3,
        4,
        5
      ].forEach((page) => {
        const request = query();
        expect(request.request.body.page).toBe(page);
        request.flush({ content: full(10_000 - page * 100, 'conv-long'), total: 5000 });
      });

      http.expectNone('/datatables/copilot_conversation/query');
    });

    it('keeps reading when Fineract serves fewer rows per page than asked for', () => {
      let result: FiledConversation[] = [];
      build()
        .conversationsOf(7)
        .subscribe((conversations) => (result = conversations));

      query().flush({ content: full(1000, 'conv-long', 50), total: 51 });
      query().flush({ content: [row(5, 'conv-older', 'Asked before')], total: 51 });

      expect(result.map((conversation) => conversation.id)).toEqual([
        'conv-long',
        'conv-older'
      ]);
    });

    it('reads no further once it has every row Fineract counted', () => {
      build().conversationsOf(7).subscribe();

      query().flush({ content: full(1000, 'conv-long'), total: 100 });

      http.expectNone('/datatables/copilot_conversation/query');
    });

    /** A turn filed between two reads shifts the next page by one row. */
    it('counts a turn once when the next page repeats it, and reads the row it pushed out', () => {
      let result: FiledConversation[] = [];
      build()
        .conversationsOf(7)
        .subscribe((conversations) => (result = conversations));

      query().flush({ content: full(1000, 'conv-long'), total: 102 });
      query().flush({
        content: [
          row(901, 'conv-long', 'Question 901'),
          row(6, 'conv-older', 'Asked before')
        ],
        total: 102
      });
      const third = query();
      expect(third.request.body.page).toBe(2);
      third.flush({ content: [row(5, 'conv-oldest', 'Asked first')], total: 102 });

      expect(result.find((conversation) => conversation.id === 'conv-long')?.messages).toHaveLength(200);
      expect(result.map((conversation) => conversation.id)).toContain('conv-oldest');
    });

    it('keeps what it read when a later page fails', () => {
      let result: FiledConversation[] = [];
      build()
        .conversationsOf(7)
        .subscribe((conversations) => (result = conversations));

      query().flush({ content: full(1000, 'conv-long') });
      query().flush('unavailable', { status: 503, statusText: 'Service Unavailable' });

      expect(result.map((conversation) => conversation.id)).toEqual(['conv-long']);
    });
  });

  it('is empty for an answer that is not a page', () => {
    let result: FiledConversation[] | null = null;
    build()
      .conversationsOf(7)
      .subscribe((conversations) => (result = conversations));

    http.expectOne('/datatables/copilot_conversation/query').flush('<html>gateway timeout</html>');

    expect(result).toEqual([]);
  });

  it.each([
    undefined,
    0,
    -1,
    1.5
  ])('asks nothing without a real user id (%s)', (userId) => {
    expect(read(userId)).toEqual([]);
    http.expectNone(() => true);
  });

  /** An officer who may not read the record gets nothing back, so is not sent to ask. */
  it.each([
    [
      [],
      false
    ],
    [
      [
        'READ_CLIENT',
        'READ_AUDIT'
      ],
      false
    ],
    [
      ['READ_copilot_conversation'],
      true
    ],
    [
      ['ALL_FUNCTIONS_READ'],
      true
    ]
  ])('asks only when the officer may read the record (%j)', (granted, asks) => {
    permissions = granted as string[];
    const service = build();

    expect(service.available()).toBe(asks);
    service.conversationsOf(7).subscribe();
    if (asks) {
      http.expectOne('/datatables/copilot_conversation/query').flush({ content: [] });
    } else {
      http.expectNone(() => true);
    }
  });

  it('reads the permission for the configured datatable, not a fixed name', () => {
    datatable = 'branch_chats';
    permissions = ['READ_copilot_conversation'];

    expect(build().available()).toBe(false);
    http.verify();
    TestBed.resetTestingModule();
    permissions = ['READ_branch_chats'];
    expect(build().available()).toBe(true);
  });

  /** The gateway files each turn with the officer's own login, so filing needs CREATE. */
  it.each([
    [
      ['READ_copilot_conversation'],
      false
    ],
    [
      ['ALL_FUNCTIONS_READ'],
      false
    ],
    [
      [
        'READ_copilot_conversation',
        'CREATE_copilot_conversation'
      ],
      true
    ],
    [
      ['ALL_FUNCTIONS'],
      true
    ]
  ])('can file for %p: %p', (granted, expected) => {
    permissions = granted;

    expect(build().canFile()).toBe(expected);
  });

  /** Without a gateway nothing is filed, so the panel must not query Fineract for it. */
  it.each([
    '',
    'mock',
    '  '
  ])('asks nothing when there is no gateway (%p)', (url) => {
    gateway = url;

    expect(read(7)).toEqual([]);
    http.expectNone(() => true);
  });

  it.each([
    '../clients',
    'copilot_conversation/1',
    'Copilot',
    '',
    'a b'
  ])('asks nothing when the configured datatable is not a name Fineract accepts (%s)', (name) => {
    datatable = name;

    expect(read(7)).toEqual([]);
    http.expectNone(() => true);
  });
});
