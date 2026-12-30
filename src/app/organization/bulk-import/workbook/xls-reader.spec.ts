/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { buildXls } from './testing/build-xls';
import { isXls, readXls } from './xls-reader';

describe('readXls', () => {
  const sheets = [
    {
      name: 'Offices',
      rows: [
        [
          'Office Name*',
          'Opened On Date*',
          'Status'
        ],
        [
          'Zürich – 事務所',
          45000,
          { formula: 'Imported' }
        ],
        [],
        [
          'Pune',
          0.5,
          null
        ]
      ]
    },
    { name: 'Staff', rows: [['Not read']] }
  ];

  it('reads the sheet names and the cells of the first sheet', () => {
    const { sheetNames, rows } = readXls(buildXls(sheets));

    expect(sheetNames).toEqual([
      'Offices',
      'Staff'
    ]);
    expect(rows[0]).toEqual([
      'Office Name*',
      'Opened On Date*',
      'Status'
    ]);
    expect(rows[1]).toEqual([
      'Zürich – 事務所',
      '45000',
      'Imported'
    ]);
    expect(rows[2]).toBeUndefined();
    expect(rows[3]).toEqual([
      'Pune',
      '0.5'
    ]);
  });

  it('reads a workbook that is stored as a small stream', () => {
    const small = [{ name: 'Users', rows: [
          ['Name'],
          ['Asha']
        ] }];

    expect(readXls(buildXls(small, { small: true }))).toEqual({ sheetNames: ['Users'], rows: [
        ['Name'],
        ['Asha']
      ] });
  });

  it.each([
    20,
    21,
    22,
    23,
    40
  ])('joins texts that are split over records of %i bytes', (stringSegmentSize) => {
    const { rows } = readXls(buildXls(sheets, { stringSegmentSize }));

    expect(rows[0]).toEqual([
      'Office Name*',
      'Opened On Date*',
      'Status'
    ]);
    expect(rows[1][0]).toBe('Zürich – 事務所');
  });

  it('refuses other files', () => {
    const text = new TextEncoder().encode('name,office\n'.repeat(100));

    expect(isXls(text)).toBe(false);
    expect(() => readXls(text.buffer as ArrayBuffer)).toThrow();
  });

  it('reads another sheet when asked to', () => {
    expect(readXls(buildXls(sheets), (names) => names.indexOf('Staff')).rows).toEqual([['Not read']]);
  });

  it('refuses a file whose list of extra table sectors runs in a circle', () => {
    const buffer = buildXls(sheets);
    const view = new DataView(buffer);
    view.setUint32(68, 1, true);
    view.setUint32(72, 2, true);
    // The last number of a sector names the next one: here, itself.
    view.setUint32(3 * 512 - 4, 1, true);

    expect(() => readXls(buffer)).toThrow('The file is damaged');
  });

  it.each([
    44,
    72
  ])('refuses a file that claims more table sectors than it has (byte %i)', (offset) => {
    const buffer = buildXls(sheets);
    new DataView(buffer).setUint32(offset, 0xffffffff, true);

    expect(() => readXls(buffer)).toThrow('The file is damaged');
  });

  describe('with a text that claims to be longer than its place in the file', () => {
    /** Finds a record by its type and size. The workbook starts in the third sector after the header. */
    const findRecord = (buffer: ArrayBuffer, type: number, size: number) => {
      const view = new DataView(buffer);
      for (let offset = 3 * 512; offset < buffer.byteLength - 4; offset++) {
        if (view.getUint16(offset, true) === type && view.getUint16(offset + 2, true) === size) {
          return offset;
        }
      }
      throw new Error('No such record');
    };

    it('refuses the name of a stream', () => {
      const buffer = buildXls(sheets);
      new DataView(buffer).setUint16(2 * 512 + 128 + 64, 0xffff, true);

      expect(() => readXls(buffer)).toThrow('The file is damaged');
    });

    it('refuses the name of a sheet', () => {
      const buffer = buildXls(sheets);
      const sheet = findRecord(buffer, 0x0085, 8 + 2 * 'Offices'.length);
      new DataView(buffer).setUint8(sheet + 4 + 6, 0xff);

      expect(() => readXls(buffer)).toThrow('The file is damaged');
    });

    it('refuses the text of a cell', () => {
      const buffer = buildXls(sheets);
      const cell = findRecord(buffer, 0x0203, 14);
      // Turns the number into a text.
      new DataView(buffer).setUint16(cell, 0x0204, true);
      new DataView(buffer).setUint16(cell + 4 + 6, 0xffff, true);

      expect(() => readXls(buffer)).toThrow('The file is damaged');
    });

    it('cuts off the result of a formula, which can go on in another record', () => {
      const buffer = buildXls(sheets);
      const result = findRecord(buffer, 0x0207, 3 + 2 * 'Imported'.length);
      new DataView(buffer).setUint16(result + 4, 0xffff, true);

      expect(readXls(buffer).rows[1][2]).toBe('Imported');
    });
  });

  it('refuses a file that was cut off', () => {
    expect(() => readXls(buildXls(sheets).slice(0, 1024))).toThrow();
  });
});
