/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { Provider, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';

/** What a user sees on a list page. For tests only. */
export class ListPageHarness {
  constructor(readonly fixture: ComponentFixture<unknown>) {}

  get element(): HTMLElement {
    return this.fixture.nativeElement;
  }

  /** Text of an element, with the white space collapsed. */
  text(node: Element | null | undefined): string {
    return node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  /** Text of the cells of each row, without the actions. */
  rows(): string[][] {
    return this.rowElements().map((row) =>
      Array.from(row.querySelectorAll('td'))
        .slice(0, -1)
        .map((cell) =>
          Array.from(cell.children)
            .map((line) => this.text(line))
            .join(' ')
        )
    );
  }

  /** Text of the first cell of each row. */
  names(): string[] {
    return this.rowElements().map((row) => this.text(row.querySelector('.list-page-value')));
  }

  rowElements(): HTMLElement[] {
    return Array.from(this.element.querySelectorAll<HTMLElement>('.list-page-row'));
  }

  headers(): string[] {
    return Array.from(this.element.querySelectorAll('th')).map((header) => this.text(header));
  }

  select(name: string): void {
    this.click(this.rowElements()[this.names().indexOf(name)]);
  }

  sort(header: string): void {
    this.click(
      this.element.querySelectorAll<HTMLElement>('th .mat-sort-header-container')[this.headers().indexOf(header)]
    );
  }

  /** The facts of the details panel, as "label: value". Null when it is closed. */
  details(): string[] | null {
    const panel = this.panel();
    return (
      panel &&
      Array.from(panel.querySelectorAll('dt')).map(
        (term) => `${this.text(term)}: ${this.text(term.nextElementSibling)}`
      )
    );
  }

  panel(): HTMLElement | null {
    return this.element.querySelector<HTMLElement>('.list-page-detail');
  }

  /** The button with this text or label. */
  button(name: string): HTMLButtonElement | undefined {
    return Array.from(this.element.querySelectorAll('button')).find(
      (button) => this.text(button) === name || button.getAttribute('aria-label') === name
    );
  }

  click(target: HTMLElement | undefined): void {
    target!.click();
    this.fixture.detectChanges();
  }
}

/**
 * Creates a component that shows a list page.
 * @param component The component.
 * @param providers Providers of the services it loads the items from.
 * @param permissions Permissions of the user.
 */
export function createListPage(
  component: Type<unknown>,
  providers: Provider[],
  permissions = ['ALL_FUNCTIONS']
): ListPageHarness {
  TestBed.configureTestingModule({
    imports: [
      component,
      TranslateModule.forRoot()
    ],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      DatePipe,
      { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } },
      { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
      ...providers
    ]
  });
  TestBed.inject(FaIconLibrary).addIconPacks(fas);
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return new ListPageHarness(fixture);
}
