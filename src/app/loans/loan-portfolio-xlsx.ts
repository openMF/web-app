/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { strToU8, Zip, ZipDeflate } from 'fflate';
import { sanitizeCsvValue } from '../core/utils/csv.utils';

const SPREADSHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE_RELS_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const ZIP32_SIZE_LIMIT = 0xffffffff;
const WORKSHEET_FOOTER = strToU8('</sheetData></worksheet>');

export const MAX_LOAN_EXPORT_ROWS = 1_048_575;

/** Encodes loan rows as inline strings and retains only the compressed XLSX output. */
export class LoanPortfolioWorkbook {
  private readonly chunks: Uint8Array<ArrayBuffer>[] = [];
  private readonly zip = new Zip((error, data) => {
    if (error) throw error;
    this.chunks.push(new Uint8Array(data));
  });
  private readonly sheet = new ZipDeflate('xl/worksheets/sheet1.xml');
  private readonly columnNames: string[];
  private row = 0;
  private worksheetBytes = 0;

  constructor(headers: string[]) {
    this.columnNames = headers.map((_, index) => this.columnName(index + 1));
    this.part(
      '[Content_Types].xml',
      '<Types xmlns="' +
        CONTENT_TYPES_NS +
        '"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
    );
    this.part(
      '_rels/.rels',
      '<Relationships xmlns="' +
        PACKAGE_RELS_NS +
        '"><Relationship Id="rId1" Type="' +
        OFFICE_RELS_NS +
        '/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    );
    this.part(
      'xl/workbook.xml',
      '<workbook xmlns="' +
        SPREADSHEET_NS +
        '" xmlns:r="' +
        OFFICE_RELS_NS +
        '"><sheets><sheet name="Loans" sheetId="1" r:id="rId1"/></sheets></workbook>'
    );
    this.part(
      'xl/_rels/workbook.xml.rels',
      '<Relationships xmlns="' +
        PACKAGE_RELS_NS +
        '"><Relationship Id="rId1" Type="' +
        OFFICE_RELS_NS +
        '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
    );
    this.zip.add(this.sheet);
    this.pushWorksheet(strToU8('<worksheet xmlns="' + SPREADSHEET_NS + '"><sheetData>'));
    this.addRow(headers);
  }

  addRow(values: string[]): void {
    this.row++;
    const cells = values.map(
      (value, index) =>
        '<c r="' +
        this.columnNames[index] +
        this.row +
        '" t="inlineStr"><is><t xml:space="preserve">' +
        this.text(value) +
        '</t></is></c>'
    );
    this.pushWorksheet(strToU8('<row r="' + this.row + '">' + cells.join('') + '</row>'));
  }

  finish(): Blob {
    this.pushWorksheet(WORKSHEET_FOOTER, true);
    this.zip.end();
    return new Blob(this.chunks, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  private pushWorksheet(bytes: Uint8Array, final = false): void {
    const size = this.worksheetBytes + bytes.byteLength;
    if (size + (final ? 0 : WORKSHEET_FOOTER.byteLength) >= ZIP32_SIZE_LIMIT) {
      throw new Error('Loan export exceeds the XLSX worksheet size limit');
    }
    this.worksheetBytes = size;
    this.sheet.push(bytes, final);
  }

  private part(path: string, xml: string): void {
    const file = new ZipDeflate(path);
    this.zip.add(file);
    file.push(strToU8(xml), true);
  }

  private columnName(position: number): string {
    let name = '';
    while (position > 0) {
      position--;
      name = String.fromCharCode(65 + (position % 26)) + name;
      position = Math.floor(position / 26);
    }
    return name;
  }

  private text(value: string): string {
    return String(sanitizeCsvValue(value))
      .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  }
}
