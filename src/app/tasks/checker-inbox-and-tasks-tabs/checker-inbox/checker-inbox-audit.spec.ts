/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LegalFormId } from 'app/clients/models/legal-form.enum';
import {
  presentAudit,
  isPendingAudit,
  canReviewRequest,
  checkerPermission,
  clientLegalForm,
  personTypeSource,
  requestedLegalForm
} from './checker-inbox-audit';
import enUs from 'assets/translations/en-US.json';

describe('Safe requested audit presentation', () => {
  it.each([
    undefined,
    null,
    ''
  ])('handles empty payload %s', (command) => {
    expect(presentAudit(command)).toEqual({ malformed: false, json: '', fields: [] });
  });
  it.each([
    '{',
    '{"password":"secret"',
    'undefined',
    '{123: 1}',
    'x'.repeat(1000001)
  ])('hides malformed or oversized payloads without returning the raw text', (command) => {
    expect(presentAudit(command)).toEqual({ malformed: true, json: '', fields: [] });
  });
  it('redacts secret fields throughout objects, arrays and encoded JSON without mutating the input', () => {
    const command = JSON.stringify({
      password: 'secret-1',
      repeatPassword: 'secret-2',
      nested: { 'access-token': 'secret-3', private_key: 'secret-4' },
      items: [{ base64EncodedAuthenticationKey: 'secret-5', value: 1 }],
      body: JSON.stringify({ apiKey: 'secret-6' }),
      auth: 'secret-7',
      accessKey: 'secret-8'
    });
    const presentation = presentAudit(command);
    expect(presentation.json).not.toContain('secret-');
    expect(presentation.json).toContain('[REDACTED]');
    expect(command).toContain('secret-1');
    expect(presentation.json).not.toContain('[object Object]');
  });
  it('preserves nested values, dates, decimals and unsafe integer precision as exact text', () => {
    const presentation = presentAudit(
      '{"amount":90000.000000000001,"externalId":9007199254740993,"date":"18 November 2026","array":[false,null,12],"zero":0}'
    );
    expect(presentation.json).toContain('90000.000000000001');
    expect(presentation.json).toContain('9007199254740993');
    expect(presentation.json).toContain('18 November 2026');
    expect(presentation.fields.find((field) => field.key === 'zero').value).toBe('0');
    expect(presentation.fields.find((field) => field.key === 'array').value).toContain('false');
  });

  it('keeps original numeric lexemes unquoted while preserving strings and redacting embedded JSON', () => {
    const command = String.raw`{"amount":90000.000000000001,"text":"90000.000000000001","array":[-0,1e+999],"body":"{\"amount\":9007199254740993,\"password\":\"hidden\"}","broken":"{123: 1}"}`;
    const { json } = presentAudit(command);
    expect(json).toContain('"amount": 90000.000000000001');
    expect(json).toContain('"text": "90000.000000000001"');
    expect(json).toContain('-0,');
    expect(json).toContain('1e+999');
    const parsed = JSON.parse(json);
    expect(typeof parsed.body).toBe('string');
    expect(parsed.body).toContain('"amount": 9007199254740993');
    expect(parsed.body).not.toContain('hidden');
    expect(parsed.broken).toBe('[REDACTED]');
  });

  it('ignores inherited label keys and preserves declared translations', () => {
    const { fields } = presentAudit('{"constructor":1,"toString":2,"__proto__":3,"mobileNo":"55"}');
    expect(fields.map((field) => field.label)).toEqual([
      '',
      '',
      '',
      'labels.inputs.Mobile Number'
    ]);
  });
  it('never treats payload keys that resemble history as a verified before snapshot', () => {
    const presentation = presentAudit('{"oldValue":"unverified","newValue":"submitted","emailAddress":null}');
    expect(presentation.fields).toHaveLength(3);
    expect(presentation.fields.find((field) => field.key === 'emailAddress').value).toBeNull();
    expect(presentation).not.toHaveProperty('previous');
  });
  it('handles primitive, array and escaped HTML payloads as text', () => {
    expect(presentAudit('[1,2]').fields[0].value).toContain('1');
    expect(presentAudit('false').fields[0].value).toBe('false');
    expect(presentAudit('{"mobileNo":"<img src=x onerror=alert(1)>"}').fields[0].value).toContain('<img');
  });
  it('uses labels that exist in the English translation inventory', () => {
    const presentation = presentAudit(
      '{"mobileNo":"1","emailAddress":"a","firstname":"b","lastname":"c","officeId":1,"activationDate":"a","submittedOnDate":"b","externalId":"c","accountNo":"1","principal":2,"dateFormat":"d","locale":"e"}'
    );
    for (const field of presentation.fields) {
      let value: any = enUs;
      for (const key of field.label.split('.')) value = value?.[key];
      expect(typeof value).toBe('string');
    }
  });
  it('blocks malformed maker identities without throwing', () => {
    const credentials = { username: 'reviewer', permissions: ['ALL_FUNCTIONS'] } as any;
    for (const maker of [
      undefined,
      null,
      7,
      {},
      [],
      ''
    ]) {
      expect(canReviewRequest({ id: 1, maker, actionName: 'UPDATE', entityName: 'CLIENT' } as any, credentials)).toBe(
        false
      );
    }
  });
  it('lets a user check their own request only like Fineract does', () => {
    const own = { id: 1, maker: 'Maker', actionName: 'APPROVE', entityName: 'LOAN' };
    const checker = { username: 'maker', permissions: ['APPROVE_LOAN_CHECKER'] } as any;
    const superUser = { username: 'maker', permissions: ['CHECKER_SUPER_USER'] } as any;
    const admin = { username: 'maker', permissions: ['ALL_FUNCTIONS'] } as any;

    expect(canReviewRequest(own, checker)).toBe(false);
    expect(canReviewRequest(own, checker, true)).toBe(true);
    expect(canReviewRequest(own, superUser)).toBe(true);
    expect(canReviewRequest(own, admin)).toBe(true);
    expect(canReviewRequest(own, { username: 'maker', permissions: ['READ_LOAN'] } as any, true)).toBe(false);
  });
  it('recognizes only verified pending status encodings', () => {
    for (const processingResult of [
      'Awaiting Approval',
      'commandProcessingResultType.awaiting.approval'
    ]) expect(isPendingAudit({ id: 1, maker: 'm', actionName: 'CREATE', entityName: 'CLIENT', processingResult })).toBe(
        true
      );
    expect(isPendingAudit({ id: 1, actionName: 'CREATE', entityName: 'CLIENT', processingResult: 'Processed' })).toBe(
      false
    );
    expect(canReviewRequest({ id: 1, maker: 'm', actionName: 'CREATE', entityName: 'CLIENT' }, null)).toBe(false);
  });
});

describe('Type of person resolution', () => {
  const clientCommand = (actionName: string, commandAsJson: unknown, entityName = 'CLIENT') =>
    ({ id: 9, actionName, entityName, commandAsJson }) as any;

  it('reads the legal form only from a verified client_id, never from resourceId or names', () => {
    expect(personTypeSource({ id: 1, actionName: 'UPDATE', entityName: 'CLIENT', clientId: 52 })).toEqual({
      kind: 'client',
      clientId: 52
    });
    expect(
      personTypeSource({ id: 2, actionName: 'APPROVE', entityName: 'LOAN', clientId: 7, loanId: 49, resourceId: 49 })
    ).toEqual({ kind: 'client', clientId: 7 });
    for (const clientId of [
      '52',
      0,
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      null
    ]) expect(personTypeSource({ id: 3, actionName: 'UPDATE', entityName: 'CLIENT', clientId } as any).kind).not.toBe(
        'client'
      );
    expect(personTypeSource({ id: 4, actionName: 'APPROVE', entityName: 'LOAN', resourceId: 49, loanId: 49 })).toEqual({
      kind: 'unresolved'
    });
  });

  it('separates pending client creation, unverified customer requests and requests without a customer', () => {
    expect(personTypeSource({ id: 1, actionName: 'CREATE', entityName: 'CLIENT' })).toEqual({ kind: 'pendingClient' });
    for (const entityName of [
      'CLIENTIDENTIFIER',
      'LOAN',
      'SAVINGSACCOUNT',
      'ACCOUNTTRANSFER'
    ]) expect(personTypeSource({ id: 1, actionName: 'CREATE', entityName }).kind).toBe('unresolved');
    expect(
      personTypeSource({ id: 1, actionName: 'DEPOSIT', entityName: 'SAVINGSACCOUNT', savingsAccountNo: '000000012' })
        .kind
    ).toBe('unresolved');
    for (const entityName of [
      'ACCOUNTINGRULE',
      'CONFIGURATION',
      'LOANPRODUCT',
      'GROUP',
      'OFFICE',
      ''
    ]) expect(personTypeSource({ id: 1, actionName: 'CREATE', entityName }).kind).toBe('notApplicable');
    expect(personTypeSource(null).kind).toBe('notApplicable');
  });

  it('maps only the authoritative legalForm.id of the requested client', () => {
    expect(clientLegalForm({ id: 52, legalForm: { id: 1, value: 'PERSON' } }, 52)).toBe(LegalFormId.PERSON);
    expect(clientLegalForm({ id: 52, legalForm: { id: 2, value: 'ENTITY' } }, 52)).toBe(LegalFormId.ENTITY);
    for (const legalForm of [
      undefined,
      null,
      {},
      { id: 3 },
      { id: '1' },
      { value: 'PERSON' }
    ]) expect(clientLegalForm({ id: 52, legalForm }, 52)).toBe('unknown');
    expect(clientLegalForm({ id: 53, legalForm: { id: 1 } }, 52)).toBeUndefined();
    expect(clientLegalForm({ legalForm: { id: 1 } }, 52)).toBeUndefined();
    expect(clientLegalForm(null, 52)).toBeUndefined();
    expect(clientLegalForm('{"id":52}', 52)).toBeUndefined();
  });

  it('reads an explicitly submitted legalFormId from CLIENT create and update payloads', () => {
    expect(requestedLegalForm(clientCommand('CREATE', '{"firstname":"Synthetic","legalFormId":1}'))).toBe(
      LegalFormId.PERSON
    );
    expect(requestedLegalForm(clientCommand('CREATE', '{"fullname":"Synthetic SA","legalFormId":2}'))).toBe(
      LegalFormId.ENTITY
    );
    expect(requestedLegalForm(clientCommand('UPDATE', '{"legalFormId":2.0}'))).toBe(LegalFormId.ENTITY);
    expect(requestedLegalForm(clientCommand('UPDATE', '{"legalFormId":"1"}'))).toBe(LegalFormId.PERSON);
  });

  it('never defaults a missing, unsupported or malformed legalFormId to Individual', () => {
    for (const command of [
      '{"firstname":"Synthetic"}',
      '{"legalFormId"',
      '[{"legalFormId":1}]',
      '1',
      '',
      null,
      42
    ]) expect(requestedLegalForm(clientCommand('CREATE', command))).toBeUndefined();
    for (const value of [
      'null',
      '3',
      '1.5',
      '0',
      '"PERSON"',
      '" 1"',
      '{"id":1}',
      '10e-1'
    ]) expect(requestedLegalForm(clientCommand('CREATE', `{"legalFormId":${value}}`))).toBe('unknown');
  });

  it('ignores legalFormId in commands that cannot set a client legal form', () => {
    expect(requestedLegalForm(clientCommand('ACTIVATE', '{"legalFormId":2}'))).toBeUndefined();
    expect(requestedLegalForm(clientCommand('CREATE', '{"legalFormId":2}', 'LOAN'))).toBeUndefined();
    expect(requestedLegalForm(null)).toBeUndefined();
  });

  it('keeps the technical permission built from the action and entity names', () => {
    expect(checkerPermission({ id: 1, actionName: 'CREATE', entityName: 'CLIENT' })).toBe('CREATE_CLIENT_CHECKER');
    expect(checkerPermission({ id: 2, actionName: 'approve', entityName: 'loan' })).toBe('APPROVE_LOAN_CHECKER');
  });
});
