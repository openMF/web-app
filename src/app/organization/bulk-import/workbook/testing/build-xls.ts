/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A cell: a text, a number, or the text result of a formula. */
export type XlsCell = string | number | { formula: string } | null;

export interface XlsSheet {
  name: string;
  rows: XlsCell[][];
}

export interface XlsOptions {
  /** Stores the workbook in the blocks for small streams, as Excel does below 4096 bytes. */
  small?: boolean;
  /** Splits the table of shared texts into records of at most this many bytes. */
  stringSegmentSize?: number;
}

const SECTOR = 512;
const MINI_SECTOR = 64;
const END_OF_CHAIN = 0xfffffffe;
const FAT_SECTOR = 0xfffffffd;
const FREE = 0xffffffff;

const u16 = (value: number) => [
  value & 0xff,
  (value >> 8) & 0xff
];
const u32 = (value: number) => [
  ...u16(value & 0xffff),
  ...u16(value >>> 16)
];
const f64 = (value: number) => Array.from(new Uint8Array(new Float64Array([value]).buffer));
const wide = (text: string) => Array.from(text).flatMap((character) => u16(character.charCodeAt(0)));
const record = (type: number, body: number[]) => [
  ...u16(type),
  ...u16(body.length),
  ...body
];

/** Builds the bytes of an Excel 97-2003 workbook, for tests. */
export function buildXls(sheets: XlsSheet[], options: XlsOptions = {}): ArrayBuffer {
  const stream = buildWorkbookStream(sheets, options.stringSegmentSize ?? 8000);
  return new Uint8Array(options.small ? inMiniStream(stream) : inSectors(stream)).buffer;
}

function buildWorkbookStream(sheets: XlsSheet[], segmentSize: number): number[] {
  const texts = [...new Set(sheets.flatMap((sheet) => sheet.rows.flat()).filter((cell) => typeof cell === 'string'))];
  const bodies = sheets.map((sheet) => buildSheet(sheet, texts));
  const start = record(0x0809, new Array(16).fill(0));
  const strings = buildSharedStrings(texts, segmentSize);
  const boundSize = sheets.reduce((sum, sheet) => sum + 4 + 8 + 2 * sheet.name.length, 0);

  let offset = start.length + boundSize + strings.length + 4;
  const bounds = sheets.flatMap((sheet, index) => {
    const bound = record(0x0085, [
      ...u32(offset),
      0,
      0,
      sheet.name.length,
      1,
      ...wide(sheet.name)
    ]);
    offset += bodies[index].length;
    return bound;
  });
  return [
    ...start,
    ...bounds,
    ...strings,
    ...record(0x000a, []),
    ...bodies.flat()
  ];
}

function buildSheet(sheet: XlsSheet, texts: string[]): number[] {
  const cells = sheet.rows.flatMap((row, rowIndex) =>
    Array.from(row, (cell, column) => {
      const position = [
        ...u16(rowIndex),
        ...u16(column),
        0,
        0
      ];
      if (cell == null) {
        return [];
      }
      if (typeof cell === 'string') {
        return record(0x00fd, [
          ...position,
          ...u32(texts.indexOf(cell))
        ]);
      }
      if (typeof cell === 'number') {
        return record(0x0203, [
          ...position,
          ...f64(cell)
        ]);
      }
      return [
        ...record(0x0006, [
          ...position,
          0,
          0,
          0,
          0,
          0,
          0,
          0xff,
          0xff,
          0,
          0
        ]),
        ...record(0x0207, [
          ...u16(cell.formula.length),
          1,
          ...wide(cell.formula)
        ])
      ];
    }).flat()
  );
  return [
    ...record(0x0809, new Array(16).fill(0)),
    ...cells,
    ...record(0x000a, [])
  ];
}

/** Texts are cut in the middle, and the next record starts by saying that its characters take two bytes. */
function buildSharedStrings(texts: string[], segmentSize: number): number[] {
  const segments: number[][] = [[
      ...u32(texts.length),
      ...u32(texts.length)
    ]];
  for (const text of texts) {
    if (segments[segments.length - 1].length + 5 > segmentSize) {
      segments.push([]);
    }
    segments[segments.length - 1].push(...u16(text.length), 1);
    for (const character of text) {
      if (segments[segments.length - 1].length + 2 > segmentSize) {
        segments.push([1]);
      }
      segments[segments.length - 1].push(...u16(character.charCodeAt(0)));
    }
  }
  return segments.flatMap((segment, index) => record(index ? 0x003c : 0x00fc, segment));
}

function padded(bytes: number[], size: number): number[] {
  return [
    ...bytes,
    ...new Array((size - (bytes.length % size)) % size).fill(0)
  ];
}

function chain(first: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => (index === count - 1 ? END_OF_CHAIN : first + index + 1));
}

function table(entries: number[]): number[] {
  return [
    ...entries,
    ...new Array(SECTOR / 4 - entries.length).fill(FREE)
  ].flatMap(u32);
}

function directoryEntry(name: string, type: number, start: number, size: number): number[] {
  const entry = new Array(128).fill(0);
  entry.splice(0, 2 * name.length, ...wide(name));
  entry.splice(64, 2, ...u16(2 * (name.length + 1)));
  entry[66] = type;
  entry.splice(116, 8, ...u32(start), ...u32(size));
  return entry;
}

function fileHeader(miniFat: number): number[] {
  const header = new Array(SECTOR).fill(0);
  header.splice(0, 8, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  header.splice(30, 4, ...u16(9), ...u16(6));
  header.splice(44, 8, ...u32(1), ...u32(1));
  header.splice(56, 20, ...u32(4096), ...u32(miniFat), ...u32(1), ...u32(END_OF_CHAIN), ...u32(0));
  header.splice(76, 436, ...u32(0), ...new Array(108).fill(FREE).flatMap(u32));
  return header;
}

function inSectors(stream: number[]): number[] {
  const content = padded(
    [
      ...stream,
      ...new Array(Math.max(0, 4096 - stream.length)).fill(0)
    ],
    SECTOR
  );
  const directory = [
    ...directoryEntry('Root Entry', 5, END_OF_CHAIN, 0),
    ...directoryEntry('Workbook', 2, 2, content.length)
  ];
  const fat = [
    FAT_SECTOR,
    END_OF_CHAIN,
    ...chain(2, content.length / SECTOR)
  ];
  return [
    ...fileHeader(END_OF_CHAIN),
    ...table(fat),
    ...padded(directory, SECTOR),
    ...content
  ];
}

function inMiniStream(stream: number[]): number[] {
  const content = padded(padded(stream, MINI_SECTOR), SECTOR);
  const directory = [
    ...directoryEntry('Root Entry', 5, 3, content.length),
    ...directoryEntry('Workbook', 2, 0, stream.length)
  ];
  const fat = [
    FAT_SECTOR,
    END_OF_CHAIN,
    END_OF_CHAIN,
    ...chain(3, content.length / SECTOR)
  ];
  const miniFat = table(chain(0, Math.ceil(stream.length / MINI_SECTOR)));
  return [
    ...fileHeader(2),
    ...table(fat),
    ...padded(directory, SECTOR),
    ...miniFat,
    ...content
  ];
}
