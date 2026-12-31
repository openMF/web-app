/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TREASURY_ROUTES } from '../treasury.routes';

@Component({ template: 'Organization menu' })
class OrganizationStubComponent {}

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

/** What a person reads: every piece of text, without the names of the icons. */
export function readable(element: Element): string {
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const found: string[] = [];
  while (texts.nextNode()) {
    const text = texts.currentNode.textContent!.trim();
    if (text && !texts.currentNode.parentElement!.closest('mat-icon, style')) {
      found.push(text);
    }
  }
  return found.join(' ').replace(/\s+/g, ' ');
}

/** The treasury screens behind their real routes, guard, service and English texts; only HTTP is replaced. */
export class TreasuryHarness {
  private constructor(
    readonly router: RouterTestingHarness,
    readonly http: HttpTestingController
  ) {}

  static async open(url: string, permissions: string[], userId = 5): Promise<TreasuryHarness> {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([
          { path: 'organization/treasury', children: TREASURY_ROUTES },
          { path: 'organization', component: OrganizationStubComponent }
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        DatePipe,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId, permissions }) } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    const router = await RouterTestingHarness.create('/organization/treasury' + url);
    return new TreasuryHarness(router, TestBed.inject(HttpTestingController));
  }

  get url(): string {
    return TestBed.inject(Router).url;
  }

  get element(): HTMLElement {
    return this.router.routeNativeElement!.ownerDocument.body;
  }

  text(): string {
    this.router.detectChanges();
    return readable(this.element);
  }

  button(name: string): HTMLButtonElement | undefined {
    this.router.detectChanges();
    return Array.from(this.element.querySelectorAll('button')).find((button) =>
      button.textContent!.trim().endsWith(name)
    );
  }

  /** Input or list of a filter by its label. */
  field(label: string): HTMLElement | undefined {
    this.router.detectChanges();
    return (
      Array.from(this.element.querySelectorAll('mat-form-field'))
        .find((field) => field.querySelector('mat-label')?.textContent!.trim() === label)
        ?.querySelector<HTMLElement>('input, mat-select') ?? undefined
    );
  }

  /** The one waiting request to a treasury path (without `/v2/treasury`) or to another API path. */
  request(path: string, match: (request: HttpRequest<unknown>) => boolean = () => true): TestRequest {
    this.router.detectChanges();
    const url = path.startsWith('/v') || path === '/currencies' || path === '/offices' ? path : `/v2/treasury${path}`;
    return this.http.expectOne((request) => request.url === url && match(request));
  }

  answer(path: string, body: object, match?: (request: HttpRequest<unknown>) => boolean): HttpRequest<unknown> {
    const test = this.request(path, match);
    test.flush(JSON.stringify(body));
    this.router.detectChanges();
    return test.request;
  }

  fail(path: string, status: number, body: object = {}): void {
    this.request(path).flush(JSON.stringify(body), { status, statusText: 'Error' });
    this.router.detectChanges();
  }

  /** Lets navigation, dialogs and the filter delay finish; an open request never becomes "stable", so this only waits. */
  async settle(milliseconds = 0): Promise<void> {
    for (const delay of [
      milliseconds,
      0,
      0
    ]) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      this.router.detectChanges();
    }
  }
}
