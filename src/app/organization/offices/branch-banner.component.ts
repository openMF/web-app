/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, inject, Input, signal, Injector, OnChanges, HostListener } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, switchMap, catchError, of } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

import { OfficeDisabledService } from 'app/core/http/office-disabled.service';
import { OrganizationService } from '../organization.service';
import { Profile, reasonLabel } from './branch';

type CheckTrigger = 'check' | 'manual' | 'focus';

@Component({
  selector: 'mifosx-branch-banner',
  imports: [...STANDALONE_SHARED_IMPORTS],
  templateUrl: './branch-banner.component.html'
})
export class BranchBannerComponent implements OnChanges {
  readonly reasonLabel = reasonLabel;
  private injector = inject(Injector);
  private requests = new Subject<CheckTrigger>();
  private resolvedOffice?: string | number;
  private lastCheck = 0;

  private rejected = false;
  profile = signal<Profile | null>(null);
  error = signal('');
  warning = signal(false);
  blocked = signal(false);
  @Input() loanId?: string;
  @Input() workingCapital = false;
  @Input() officeId?: number | string | null;

  constructor() {
    inject(OfficeDisabledService)
      .rejections.pipe(takeUntilDestroyed())
      .subscribe((id) => {
        if (id !== null && id !== String(this.resolvedOffice)) return;
        if (id !== null) this.rejected = true;
        this.check();
      });
    this.requests
      .pipe(
        switchMap((trigger) => {
          this.error.set('');
          this.warning.set(false);
          if (!this.loanId && !this.officeId) return of(null);
          if (trigger !== 'focus') this.blocked.set(true);
          const api = this.injector.get(OrganizationService);
          const office: Observable<string | number | undefined> =
            this.loanId && !this.resolvedOffice
              ? api.getLoanOffice(this.loanId, this.workingCapital)
              : of(this.resolvedOffice);
          return office.pipe(
            switchMap((id) => {
              if (!id) {
                this.warning.set(true);
                return of(null);
              }
              this.resolvedOffice = id;
              return api.getOfficeProfile(id);
            }),
            catchError((e) => {
              // A manual retry may restore server-side checks when a teller cannot read profiles.
              // Never replay the rejected financial command or override a known disabled profile.
              // Proxies can return empty or HTML 404s for the optional profile endpoint.
              const unavailable = e?.status === 403 || (this.resolvedOffice != null && e?.status === 404);
              if (trigger === 'manual' && unavailable && this.profile()?.status !== 'DISABLED') this.rejected = false;
              if (this.rejected) this.error.set('branch.disabled');
              else if (e?.status >= 500 || (e?.status === 404 && !this.resolvedOffice)) this.warning.set(true);
              else if (!unavailable) this.error.set('branch.error');
              return of(null);
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((profile) => {
        if (profile) {
          this.profile.set(profile);
          this.rejected = profile.status === 'DISABLED';
        }
        this.blocked.set(this.rejected || !!this.error() || this.profile()?.status === 'DISABLED');
      });
  }

  ngOnChanges() {
    this.profile.set(null);
    this.error.set('');
    this.rejected = false;
    this.resolvedOffice = this.officeId ?? undefined;
    this.check();
  }

  @HostListener('window:focus')
  onFocus() {
    if (Date.now() - this.lastCheck >= 30000) this.check('focus');
  }
  refresh() {
    this.check('manual');
  }

  private check(trigger: CheckTrigger = 'check') {
    this.lastCheck = Date.now();

    this.requests.next(trigger);
  }
}
