/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { PageQuery } from '../treasury.models';
import { TreasurySection } from './treasury-section';

const page = (offset: number): PageQuery => ({ offset, limit: 25, orderBy: 'amount', sortOrder: 'ASC' });

describe('TreasurySection', () => {
  let section: TreasurySection<string>;
  let answer: Subject<string>;

  const ask = (offset: number) => section.loadPage((answer = new Subject<string>()), page(offset));

  beforeEach(() => {
    section = new TreasurySection<string>(TestBed.inject(DestroyRef));
    ask(0);
    answer.next('first page');
  });

  it('keeps a page while it is asked for again, also when that fails', () => {
    ask(0);
    answer.error({ status: 500 });

    expect(section.value()).toBe('first page');
    expect(section.failure()).toBe('treasury.errors.load');
  });

  it('keeps the rows while another page loads, but not when it fails', () => {
    ask(25);
    expect(section.value()).toBe('first page');
    answer.error({ status: 500 });

    expect(section.value()).toBeUndefined();
    expect(section.failure()).toBe('treasury.errors.load');
  });

  it('still knows after a refresh that the rows are of another page', () => {
    ask(25);
    ask(25);
    answer.error({ status: 500 });

    expect(section.value()).toBeUndefined();
  });

  it('keeps the page on screen when the user comes back to it before another one has loaded', () => {
    ask(25);
    ask(0);
    answer.error({ status: 500 });

    expect(section.value()).toBe('first page');
    expect(section.failure()).toBe('treasury.errors.load');
  });

  it('does not blame another page for the failure of the last one', () => {
    ask(25);
    answer.error({ status: 500 });
    ask(50);

    expect(section.failure()).toBeNull();
    answer.next('third page');
    ask(50);
    answer.error({ status: 500 });
    expect(section.value()).toBe('third page');
  });

  it('forgets everything about the last question', () => {
    ask(0);
    answer.error({ status: 500 });
    ask(0);
    section.clear();

    expect(answer.observed).toBe(false);
    expect([
      section.value(),
      section.failure(),
      section.loading()
    ]).toEqual([
      undefined,
      null,
      false
    ]);
  });
});
