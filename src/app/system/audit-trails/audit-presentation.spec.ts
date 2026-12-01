/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  auditEvent,
  auditPage,
  auditDay,
  auditTone,
  checkerState,
  safeCommand,
  auditCsv,
  canReadAudit,
  validAuditRange
} from './audit-presentation';
const row = (extra = {}) => ({
  id: 12,
  entityName: 'OFFICE',
  resourceId: 3,
  actionName: 'UPDATE',
  maker: 'fixture',
  processingResult: 'Processed',
  madeOnDate: [
    2026,
    11,
    12,
    13,
    20
  ],
  ...extra
});
describe('audit presentation integrity', () => {
  it('projects metadata without command payloads', () => {
    expect(auditEvent(row({ commandAsJson: 'SECRET' }))).not.toHaveProperty('commandAsJson');
  });
  it('rejects rounded or mismatched IDs', () => {
    expect(() => auditEvent(row({ id: Number.MAX_SAFE_INTEGER + 1 }))).toThrow();
  });
  it('validates authoritative server pagination', () => {
    expect(auditPage({ pageItems: [row()], totalFilteredRecords: 50 }, 25).total).toBe(50);
    expect(() => auditPage({ pageItems: [row()], totalFilteredRecords: -1 }, 25)).toThrow();
    expect(() =>
      auditPage(
        { pageItems: [
            row(),
            row()
          ], totalFilteredRecords: 2 },
        25
      )
    ).toThrow();
  });
  it('groups reporting wall-clock dates and explicit offsets consistently', () => {
    expect(auditDay(auditEvent(row()))).toBe('2026-11-12');
    expect(auditDay(auditEvent(row({ madeOnDate: '2026-11-12T23:30:00-05:00' })))).toBe(
      auditDay(auditEvent(row({ madeOnDate: '2026-11-13T04:30:00Z' })))
    );
    expect(auditDay(auditEvent(row({ madeOnDate: null })))).toBe('');
  });
  it.each([
    '',
    'Processed',
    'Unknown',
    'awaitingXapproval'
  ])('never infers direct processing from a null checker: %s', (processingResult) => {
    expect(checkerState(auditEvent(row({ processingResult })))).toBe('missingChecker');
  });
  it.each([
    [
      'Pending',
      'pending'
    ],
    [
      'awaiting.approval',
      'pending'
    ],
    [
      'Awaiting.Approval',
      'pending'
    ],
    [
      'awaiting approval',
      'pending'
    ],
    [
      'awaiting review',
      'pending'
    ],
    [
      'Failed',
      'failed'
    ],
    [
      'Rejected',
      'failed'
    ]
  ])('maps %s honestly', (processingResult, state) => {
    expect(checkerState(auditEvent(row({ processingResult })))).toBe(state);
  });
  it('uses actual checker metadata', () => {
    expect(checkerState(auditEvent(row({ checker: 'reviewer' })))).toBe('reviewed');
  });
  it('does not invent an IP or processing success', () => {
    expect(auditEvent(row({ clientIp: 'NOT_THE_DTO_FIELD', processingResult: '' })).ip).toBe('');
    expect(auditTone('')).toBe('neutral');
    expect(auditTone('CREATE')).toBe('success');
  });
  it('requires audit-read permission even with menu RBAC disabled', () => {
    expect(canReadAudit({ authenticated: true, permissions: ['READ_CLIENT'] })).toBe(false);
    for (const permission of [
      'READ_AUDIT',
      'ALL_FUNCTIONS',
      'ALL_FUNCTIONS_READ'
    ]) {
      expect(canReadAudit({ authenticated: true, permissions: [permission] })).toBe(true);
    }
  });
  it.each([
    '{broken',
    '[]',
    'null',
    '42',
    '{"amount":NaN}',
    '{"amount":01}'
  ])('fails closed for invalid command %s', (command) => {
    expect(safeCommand(command).valid).toBe(false);
  });
  it('redacts secrets and unknown nested keys in submitted changes and JSON', () => {
    const result = safeCommand(
      JSON.stringify({ name: { password: 'SECRET', name: '<b>text</b>' }, amount: [
          1,
          { token: 'SECRET', amount: 2 }
        ], accessToken: 'SECRET', unknown: 'SECRET' })
    );
    expect(result.json).not.toContain('SECRET');
    expect(result.json).toContain('[Redacted]');
    expect(result.fields.map((field) => field.key)).toEqual([
      'name',
      'amount'
    ]);
    expect(result.json).toContain('<b>text</b>');
    expect(result.fields[0]).not.toHaveProperty('previousValue');
  });
  it('preserves number lexemes, nulls, arrays, booleans and empty strings', () => {
    const result = safeCommand(
      '{"amount":9007199254740993123.00001,"principal":1e-23,"active":false,"name":"","externalId":null,"openingDate":[2026,1,2]}'
    );
    expect(result.json).toContain('9007199254740993123.00001');
    expect(result.json).toContain('1e-23');
    expect(result.fields.find((field) => field.key === 'externalId').value).toBe('null');
    expect(result.fields.find((field) => field.key === 'name').value).toBe('""');
  });
  it('does not confuse numeric strings or escaped quotes with numbers', () => {
    expect(safeCommand('{"externalId":"00123","name":"x\\\" 123"}').json).toContain('00123');
    expect(safeCommand('{"name":"__audit_number_0","amount":2}').fields[0].value).toBe('"__audit_number_0"');
  });
  describe('Copilot turns', () => {
    const turn = JSON.stringify({
      conversation_id: 'conv-7f3a',
      user_id: 5,
      prompt: 'How much does Aisha still owe?',
      reasoning: 'Look the loan up first.\nThen the schedule.',
      response: '[Loan 42](https://example.org) has 500 outstanding.\n\nNext instalment: 1 March.',
      model: 'qwen/qwen3.6-27b',
      provider: 'groq',
      client_id: 9,
      accessToken: 'SECRET'
    });

    /** AI-249/AI-250: a supervisor reviewing a conversation has to be able to read it. */
    it("shows what was asked and answered on the Copilot datatable's own entries", () => {
      const result = safeCommand(turn, 'copilot_conversation');

      const value = (key: string) => result.fields.find((field) => field.key === key)?.value;
      const text = (key: string) => result.fields.find((field) => field.key === key)?.text;
      expect(result.fields.map((field) => field.key)).toEqual([
        'conversation_id',
        'user_id',
        'prompt',
        'reasoning',
        'response',
        'model',
        'provider',
        'client_id'
      ]);
      // As written: line breaks kept, and an answer opening with "[" is not taken for encoded JSON.
      expect(text('response')).toBe('[Loan 42](https://example.org) has 500 outstanding.\n\nNext instalment: 1 March.');
      expect(text('reasoning')).toBe('Look the loan up first.\nThen the schedule.');
      // The value stays JSON for every field, as every reader of it expects.
      expect(JSON.parse(value('response'))).toBe(text('response'));
      expect(value('model')).toBe('"qwen/qwen3.6-27b"');
      expect(text('model')).toBeUndefined();
      expect(value('client_id')).toBe('9');
      expect(result.json).toContain('How much does Aisha still owe?');
    });

    it('still redacts anything else on a Copilot entry', () => {
      const result = safeCommand(turn, 'copilot_conversation');

      expect(result.json).not.toContain('SECRET');
      expect(result.fields.map((field) => field.key)).not.toContain('accessToken');
    });

    it.each([
      undefined,
      'CLIENT',
      'other_datatable',
      'COPILOT_CONVERSATION'
    ])('keeps the same names redacted on any other entity (%s)', (entityName) => {
      const result = safeCommand(turn, entityName);

      expect(result.fields).toEqual([]);
      expect(result.json).not.toContain('Aisha');
      expect(result.json).not.toContain('qwen');
    });

    it('does not show a text field that arrives as something other than text', () => {
      const result = safeCommand(
        JSON.stringify({ prompt: { password: 'SECRET' }, response: { token: 'SECRET' } }),
        'copilot_conversation'
      );

      expect(result.json).not.toContain('SECRET');
    });
  });
  it('bounds command size and nesting', () => {
    expect(safeCommand(' '.repeat(65537)).valid).toBe(false);
  });
  it('validates partial dates, inverted ranges and invalid times without requests', () => {
    expect(validAuditRange('2026-11-12T10:00', '2026-11-12T11:00')).toBe(true);
    expect(validAuditRange('2026-11-12T12:00', '2026-11-12T11:00')).toBe(false);
    expect(validAuditRange('2026-11-12T25:00', '')).toBe(false);
    expect(validAuditRange('2026-02-30T10:00', '')).toBe(false);
  });
  it('quotes real CSV values and prevents formula injection including leading whitespace', () => {
    const csv = auditCsv([auditEvent(row({ maker: '  =HYPERLINK("x")', officeName: 'one,two\nthree' }))], ['ID']);
    expect(csv).toContain('"\'  =HYPERLINK(""x"")"');
    expect(csv).toContain('"one,two\nthree"');
    expect(csv).not.toContain('commandAsJson');
  });
  it.each([
    '192.0.2.1',
    '2001:db8::1',
    '::ffff:192.0.2.1'
  ])('retains valid backend IP %s', (ip) => {
    expect(auditEvent(row({ ip })).ip).toBe(ip);
  });
  it('rejects malformed IPs and whitespace-only checker metadata', () => {
    expect(auditEvent(row({ ip: '999.1.2.3', checker: '   ' })).ip).toBe('');
    expect(auditEvent(row({ checker: '   ' })).checker).toBe('');
  });
  it('preserves the merged list CSV schema while keeping extra detail metadata', () => {
    const event = auditEvent(row({ clientName: 'Synthetic Client' }));
    const headers = Array.from({ length: 10 }, (_, index) => 'Column ' + index);
    const csv = auditCsv([event], headers);
    expect(event.clientName).toBe('Synthetic Client');
    expect(csv.split('\r\n').map((line) => line.split(',').length)).toEqual([
      10,
      10
    ]);
  });
});
