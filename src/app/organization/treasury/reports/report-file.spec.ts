/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { reportFile, safeFileName, withReadBody } from './report-file';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function answer(body: Blob | null, headers: Record<string, string> = { 'Content-Type': XLSX }) {
  return new HttpResponse<Blob>({ body, headers: new HttpHeaders(headers) });
}

describe('reportFile', () => {
  const content = new Blob(['PK'], { type: XLSX });

  it('takes the content and the name the backend states', () => {
    const file = reportFile(
      answer(content, {
        'Content-Type': `${XLSX};charset=UTF-8`,
        'Content-Disposition': 'attachment; filename="treasury-report-2026-12-01-to-2026-12-28.xlsx"'
      }),
      'fallback.xlsx'
    );

    expect(file).toEqual({ content, name: 'treasury-report-2026-12-01-to-2026-12-28.xlsx' });
  });

  it.each([
    [
      'none',
      undefined,
      'fallback.xlsx'
    ],
    [
      'an empty one',
      'attachment; filename=""',
      'fallback.xlsx'
    ],
    [
      'one without quotes',
      'attachment; filename=report.xlsx; size=9',
      'report.xlsx'
    ],
    [
      'one with folders',
      'attachment; filename="../../.ssh/config"',
      'config.xlsx'
    ]
  ])('copes with a name like %s', (_, disposition, expected) => {
    const headers: Record<string, string> = { 'Content-Type': XLSX };
    if (disposition) {
      headers['Content-Disposition'] = disposition;
    }
    expect(reportFile(answer(content, headers), 'fallback.xlsx').name).toBe(expected);
  });

  it.each([
    [
      'an error as JSON',
      answer(new Blob(['{}'], { type: 'application/json' }), { 'Content-Type': 'application/json' })
    ],
    [
      'the page of a proxy',
      answer(new Blob(['<html>'], { type: 'text/html' }), { 'Content-Type': 'text/html' })
    ],
    [
      'an empty file',
      answer(new Blob([], { type: XLSX }))
    ],
    [
      'no file',
      answer(null)
    ]
  ])('never saves %s as a spreadsheet', (_, response) => {
    expect(() => reportFile(response, 'fallback.xlsx')).toThrow('not a spreadsheet');
  });
});

describe('safeFileName', () => {
  it.each([
    [
      'report.XLSX',
      'report.xlsx'
    ],
    [
      'C:\\Users\\x\\report.xlsx',
      'report.xlsx'
    ],
    [
      'report.xlsx.exe',
      'report.xlsx.exe.xlsx'
    ],
    [
      'a\u0000b\u202Egnp.xlsx',
      'a_b_gnp.xlsx'
    ],
    [
      'x'.repeat(300),
      'x'.repeat(120) + '.xlsx'
    ],
    [
      '...',
      null
    ],
    [
      '/',
      null
    ],
    [
      null,
      null
    ]
  ])('turns %j into %j', (name, expected) => {
    expect(safeFileName(name)).toBe(expected);
  });
});

describe('withReadBody', () => {
  const failure = (body: unknown) =>
    new HttpErrorResponse({ error: body, status: 403, statusText: 'Forbidden', url: '/v2/treasury/reports/export' });

  it('reads the reason of a refusal, which came as a file', async () => {
    const reason = { errors: [{ userMessageGlobalisationCode: 'error.msg.treasury.export.too.large' }] };
    const read = (await firstValueFrom(withReadBody(failure(new Blob([JSON.stringify(reason)]))))) as HttpErrorResponse;

    expect(read.status).toBe(403);
    expect(read.error).toEqual(reason);
  });

  it('passes on what it cannot read', async () => {
    const page = failure(new Blob(['<html>']));
    expect(await firstValueFrom(withReadBody(page))).toBe(page);

    const other = new Error('timeout');
    expect(await firstValueFrom(withReadBody(other))).toBe(other);
  });
});
