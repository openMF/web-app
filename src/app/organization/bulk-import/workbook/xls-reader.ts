/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Reads the text of an Excel 97-2003 workbook (.xls), the format of every bulk import template.
 *
 * The file is a compound document: a small file system whose "Workbook" stream holds a list of records.
 * Only the records that carry sheet names and cell values are read. Formatting is ignored, so a date
 * comes out as its serial number.
 */

/** The first bytes of every compound document. */
const COMPOUND_SIGNATURE = [
  0xd0,
  0xcf,
  0x11,
  0xe0,
  0xa1,
  0xb1,
  0x1a,
  0xe1
];

/** Sector numbers from here on mark the end of a chain or an unused sector. */
const FIRST_SPECIAL_SECTOR = 0xfffffffa;
const DIRECTORY_ENTRY_SIZE = 128;
const DIRECTORY_NAME_SIZE = 64;
const DIRECTORY_ROOT = 5;
const HEADER_FAT_ENTRIES = 109;

/** The record types that are read. */
enum RecordType {
  Formula = 0x0006,
  EndOfFile = 0x000a,
  FilePassword = 0x002f,
  Continue = 0x003c,
  BoundSheet = 0x0085,
  MultipleRk = 0x00bd,
  SharedStrings = 0x00fc,
  LabelSharedString = 0x00fd,
  Number = 0x0203,
  Label = 0x0204,
  BooleanOrError = 0x0205,
  FormulaString = 0x0207,
  Rk = 0x027e,
  BeginningOfFile = 0x0809
}

interface BiffRecord {
  type: number;
  start: number;
  end: number;
  next: number;
}

/** Chooses the sheet to read, by its position in the given names. */
export type SheetPicker = (sheetNames: string[]) => number;

/** The text of a workbook: the names of its sheets and the cells of one of them. */
export interface WorkbookText {
  sheetNames: string[];
  /** Cells of the sheet that was read. Rows and cells without a value are left out of the arrays. */
  rows: string[][];
}

/** Whether the bytes start like an Excel 97-2003 workbook. */
export function isXls(bytes: Uint8Array): boolean {
  return bytes.length >= 512 && COMPOUND_SIGNATURE.every((value, index) => bytes[index] === value);
}

/**
 * Reads the sheet names, and the first sheet or the one that `pickSheet` chooses. Throws when the file is damaged
 * or has a password.
 */
export function readXls(buffer: ArrayBuffer, pickSheet: SheetPicker = () => 0): WorkbookText {
  const bytes = new Uint8Array(buffer);
  if (!isXls(bytes)) {
    throw new Error('Not an Excel 97-2003 workbook');
  }
  return readWorkbookStream(
    readStream(bytes, [
      'Workbook',
      'Book'
    ]),
    pickSheet
  );
}

function damagedFile(): Error {
  return new Error('The file is damaged');
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Returns one stream of a compound document. */
function readStream(bytes: Uint8Array, names: string[]): Uint8Array {
  const view = viewOf(bytes);
  const sectorSize = 1 << view.getUint16(30, true);
  const miniSectorSize = 1 << view.getUint16(32, true);
  const miniStreamLimit = view.getUint32(56, true);
  const entriesPerSector = sectorSize / 4;
  const offsetOf = (sector: number) => (sector + 1) * sectorSize;

  // The first sectors of the allocation table are listed in the header, the rest in a chain of sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < HEADER_FAT_ENTRIES; i++) {
    fatSectors.push(view.getUint32(76 + 4 * i, true));
  }
  const fatSectorCount = view.getUint32(44, true);
  let extraSectors = view.getUint32(72, true);
  let extraSector = view.getUint32(68, true);
  // Without these limits, a damaged file could keep the browser busy forever.
  const sectorCount = Math.ceil(bytes.length / sectorSize);
  if (fatSectorCount > sectorCount || extraSectors > sectorCount) {
    throw damagedFile();
  }
  const visited = new Set<number>();
  while (extraSectors-- > 0 && extraSector < FIRST_SPECIAL_SECTOR) {
    if (visited.has(extraSector)) {
      throw damagedFile();
    }
    visited.add(extraSector);
    for (let i = 0; i < entriesPerSector - 1; i++) {
      fatSectors.push(view.getUint32(offsetOf(extraSector) + 4 * i, true));
    }
    extraSector = view.getUint32(offsetOf(extraSector) + sectorSize - 4, true);
  }
  const fat: number[] = [];
  for (const sector of fatSectors.slice(0, fatSectorCount)) {
    for (let i = 0; i < entriesPerSector; i++) {
      fat.push(view.getUint32(offsetOf(sector) + 4 * i, true));
    }
  }

  const readSectors = (first: number) =>
    readChain(first, fat, sectorSize, (sector) => bytes.subarray(offsetOf(sector), offsetOf(sector) + sectorSize));

  const directory = readSectors(view.getUint32(48, true));
  const entries = readDirectory(directory);
  const entry = entries.find((candidate) => names.includes(candidate.name));
  if (!entry) {
    throw new Error('The file has no workbook');
  }
  if (entry.size >= miniStreamLimit) {
    return readSectors(entry.start).subarray(0, entry.size);
  }

  // Small streams are stored in blocks inside the stream of the root entry.
  const root = entries.find((candidate) => candidate.type === DIRECTORY_ROOT);
  const miniStream = root ? readSectors(root.start) : new Uint8Array();
  const miniFatBytes = readSectors(view.getUint32(60, true));
  const miniFatView = viewOf(miniFatBytes);
  const miniFat = Array.from({ length: miniFatBytes.length / 4 }, (_, i) => miniFatView.getUint32(4 * i, true));
  return readChain(entry.start, miniFat, miniSectorSize, (sector) =>
    miniStream.subarray(sector * miniSectorSize, (sector + 1) * miniSectorSize)
  ).subarray(0, entry.size);
}

/** Joins the sectors of a chain. */
function readChain(
  first: number,
  table: number[],
  sectorSize: number,
  read: (sector: number) => Uint8Array
): Uint8Array {
  const sectors: number[] = [];
  let sector = first;
  while (sector < FIRST_SPECIAL_SECTOR) {
    // A chain longer than its table runs in a circle.
    if (sector >= table.length || sectors.length > table.length) {
      throw damagedFile();
    }
    sectors.push(sector);
    sector = table[sector];
  }
  const joined = new Uint8Array(sectors.length * sectorSize);
  sectors.forEach((current, index) => joined.set(read(current), index * sectorSize));
  return joined;
}

function readDirectory(directory: Uint8Array): { name: string; type: number; start: number; size: number }[] {
  const view = viewOf(directory);
  const entries = [];
  for (let offset = 0; offset + DIRECTORY_ENTRY_SIZE <= directory.length; offset += DIRECTORY_ENTRY_SIZE) {
    const nameLength = Math.max(0, view.getUint16(offset + 64, true) / 2 - 1);
    entries.push({
      name: readCharacters(directory, offset, nameLength, true, offset + DIRECTORY_NAME_SIZE),
      type: directory[offset + 66],
      start: view.getUint32(offset + 116, true),
      size: view.getUint32(offset + 120, true)
    });
  }
  return entries;
}

/** Reads characters stored as one byte each, or as two when `wide`. Throws when they go past `end`. */
function readCharacters(bytes: Uint8Array, offset: number, count: number, wide: boolean, end: number): string {
  if (offset + count * (wide ? 2 : 1) > end) {
    throw damagedFile();
  }
  const codes: number[] = [];
  for (let i = 0; i < count; i++) {
    codes.push(wide ? bytes[offset + 2 * i] | (bytes[offset + 2 * i + 1] << 8) : bytes[offset + i]);
  }
  return codes.map((code) => String.fromCharCode(code)).join('');
}

function readWorkbookStream(stream: Uint8Array, pickSheet: SheetPicker): WorkbookText {
  const view = viewOf(stream);
  const recordAt = (offset: number): BiffRecord | null => {
    if (offset + 4 > stream.length) {
      return null;
    }
    const end = offset + 4 + view.getUint16(offset + 2, true);
    return end > stream.length ? null : { type: view.getUint16(offset, true), start: offset + 4, end: end, next: end };
  };

  const sheets: { name: string; offset: number }[] = [];
  let sharedStrings: string[] = [];
  let record = recordAt(0);
  while (record && record.type !== RecordType.EndOfFile) {
    switch (record.type) {
      case RecordType.FilePassword:
        throw new Error('The file has a password');
      case RecordType.BoundSheet:
        sheets.push({
          offset: view.getUint32(record.start, true),
          name: readCharacters(
            stream,
            record.start + 8,
            stream[record.start + 6],
            (stream[record.start + 7] & 1) === 1,
            record.end
          )
        });
        break;
      case RecordType.SharedStrings: {
        // Long tables go on in the "continue" records that follow.
        const segments = [stream.subarray(record.start, record.end)];
        let next = recordAt(record.next);
        while (next?.type === RecordType.Continue) {
          segments.push(stream.subarray(next.start, next.end));
          record = next;
          next = recordAt(next.next);
        }
        sharedStrings = readSharedStrings(segments);
        break;
      }
    }
    record = recordAt(record.next);
  }
  if (!sheets.length) {
    throw new Error('The workbook has no sheets');
  }

  const sheetNames = sheets.map((sheet) => sheet.name);
  return {
    sheetNames,
    rows: readSheet(stream, view, recordAt, sheets[pickSheet(sheetNames)].offset, sharedStrings)
  };
}

/** Reads the texts that cells point to. A text can start in one segment and end in a later one. */
function readSharedStrings(segments: Uint8Array[]): string[] {
  let segment = 0;
  let position = 8;
  const total = viewOf(segments[0]).getUint32(4, true);

  const moveOn = () => {
    while (segment < segments.length && position >= segments[segment].length) {
      position -= segments[segment].length;
      segment++;
    }
    return segment < segments.length;
  };
  const readNumber = (size: number) => {
    let value = 0;
    for (let i = 0; i < size; i++) {
      moveOn();
      value += (segments[segment]?.[position++] ?? 0) * 2 ** (8 * i);
    }
    return value;
  };

  const strings: string[] = [];
  while (strings.length < total && moveOn()) {
    let remaining = readNumber(2);
    let flags = readNumber(1);
    const formattingSize = flags & 8 ? readNumber(2) * 4 : 0;
    const extensionSize = flags & 4 ? readNumber(4) : 0;

    let text = '';
    while (remaining > 0 && segment < segments.length) {
      const wide = (flags & 1) === 1;
      const available = Math.floor((segments[segment].length - position) / (wide ? 2 : 1));
      const count = Math.min(remaining, available);
      text += readCharacters(segments[segment], position, count, wide, segments[segment].length);
      position += count * (wide ? 2 : 1);
      remaining -= count;
      if (remaining > 0) {
        // The rest is in the next segment, which starts by saying how its characters are stored.
        segment++;
        position = 1;
        flags = segments[segment]?.[0] ?? 0;
      }
    }
    strings.push(text);
    position += formattingSize + extensionSize;
  }
  return strings;
}

function readSheet(
  stream: Uint8Array,
  view: DataView,
  recordAt: (offset: number) => BiffRecord | null,
  offset: number,
  sharedStrings: string[]
): string[][] {
  const rows: string[][] = [];
  const setCell = (row: number, column: number, value: string) => {
    if (value !== '') {
      (rows[row] ??= [])[column] = value;
    }
  };

  let depth = 0;
  let formulaCell: [
        number,
        number
      ] | null = null;
  for (let record = recordAt(offset); record; record = recordAt(record.next)) {
    const { type, start, end } = record;
    if (type === RecordType.BeginningOfFile) {
      depth++;
      continue;
    }
    if (type === RecordType.EndOfFile) {
      if (--depth <= 0) {
        break;
      }
      continue;
    }
    // Charts are stored inside the sheet, with cells of their own.
    if (depth > 1) {
      continue;
    }

    const row = end - start >= 4 ? view.getUint16(start, true) : 0;
    const column = end - start >= 4 ? view.getUint16(start + 2, true) : 0;
    switch (type) {
      case RecordType.LabelSharedString:
        setCell(row, column, sharedStrings[view.getUint32(start + 6, true)] ?? '');
        break;
      case RecordType.Label:
        setCell(row, column, readUnicodeString(stream, view, start + 6, end));
        break;
      case RecordType.Number:
        setCell(row, column, String(view.getFloat64(start + 6, true)));
        break;
      case RecordType.Rk:
        setCell(row, column, String(decodeRk(view.getUint32(start + 6, true))));
        break;
      case RecordType.MultipleRk:
        for (let cell = start + 4, index = 0; cell + 6 <= end - 2; cell += 6, index++) {
          setCell(row, column + index, String(decodeRk(view.getUint32(cell + 2, true))));
        }
        break;
      case RecordType.BooleanOrError:
        setCell(row, column, stream[start + 7] ? '' : stream[start + 6] ? 'TRUE' : 'FALSE');
        break;
      case RecordType.Formula:
        // Results that are not a number are marked, and a text result is in the record that follows.
        if (view.getUint16(start + 12, true) === 0xffff) {
          formulaCell = stream[start + 6] === 0 ? [
                  row,
                  column
                ] : null;
        } else {
          setCell(row, column, String(view.getFloat64(start + 6, true)));
        }
        break;
      case RecordType.FormulaString:
        if (formulaCell) {
          // A text that is too long for one record goes on in the next, which is not read.
          setCell(formulaCell[0], formulaCell[1], readUnicodeString(stream, view, start, end, true));
          formulaCell = null;
        }
        break;
    }
  }
  return rows;
}

/** Reads a text that starts with its length. With `clip`, a text that goes past `end` is cut off there. */
function readUnicodeString(stream: Uint8Array, view: DataView, offset: number, end: number, clip = false): string {
  const start = offset + 3;
  const wide = (stream[offset + 2] & 1) === 1;
  const length = view.getUint16(offset, true);
  const count = clip ? Math.max(0, Math.min(length, Math.floor((end - start) / (wide ? 2 : 1)))) : length;
  return readCharacters(stream, start, count, wide, end);
}

/** Decodes a number that was shortened to four bytes. */
function decodeRk(rk: number): number {
  let value: number;
  if (rk & 2) {
    value = (rk | 0) >> 2;
  } else {
    const view = new DataView(new ArrayBuffer(8));
    view.setUint32(4, rk & 0xfffffffc, true);
    value = view.getFloat64(0, true);
  }
  return rk & 1 ? value / 100 : value;
}
