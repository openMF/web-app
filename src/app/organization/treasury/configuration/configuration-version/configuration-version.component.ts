/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';

import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasurySection } from '../../shared/treasury-section';
import { TreasurySignIn } from '../../shared/treasury-sign-in';
import { TreasuryStatusComponent } from '../../shared/treasury-status.component';
import { TreasuryUserComponent } from '../../shared/treasury-user.component';
import { canUseTreasury } from '../../treasury-access';
import { TreasuryNotice, isOutcomeUnknown } from '../../treasury-errors';
import { TreasuryService } from '../../treasury.service';
import {
  ConfigurationDecisionDialogComponent,
  ConfigurationDecisionDialogData,
  ConfigurationDecisionDialogResult
} from '../configuration-decision-dialog/configuration-decision-dialog.component';
import { configurationRefusal } from '../configuration-errors';
import { PolicyChangesComponent } from '../policy-changes/policy-changes.component';
import { activeVersion, previousVersion } from '../treasury-policy';
import { ConfigurationVersion } from '../treasury-policy.models';

/** One version of the policy, what it changes, and the second signature while it is a proposal (WEB-1704). */
@Component({
  selector: 'mifosx-configuration-version',
  templateUrl: './configuration-version.component.html',
  styleUrls: ['./configuration-version.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatIcon,
    MatProgressBar,
    PolicyChangesComponent,
    TreasuryStatusComponent,
    TreasuryUserComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ConfigurationVersionComponent {
  private readonly api = inject(TreasuryService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly signIn = new TreasurySignIn();
  private readonly credentials = this.signIn.credentials;
  readonly number = Number(inject(ActivatedRoute).snapshot.paramMap.get('version'));
  readonly versions = new TreasurySection<ConfigurationVersion[]>(this.destroyRef);
  readonly phase = signal<'ready' | 'sending' | 'checking' | 'unverified'>('ready');
  readonly notice = signal<TreasuryNotice | null>(null);
  /** The editor opened this page for a proposal it sent, until the page has told what became of it. */
  private proposed = !!inject(Router).getCurrentNavigation()?.extras.state?.['proposed'];
  /** The decision whose answer never arrived, while nobody knows whether it was recorded. */
  private approving = false;

  readonly busy = computed(() => this.phase() === 'sending' || this.phase() === 'checking');
  readonly version = computed(() => this.versions.value()?.find(({ version }) => version === this.number) ?? null);
  readonly previous = computed(() => {
    const version = this.version();
    return version ? previousVersion(this.versions.value(), version) : null;
  });
  readonly inForce = computed(() => activeVersion(this.versions.value() ?? [])?.version === this.number);
  /**
   * The API sends no permitted actions for a proposal. These are its own conditions, which it checks
   * again: the permission, and a user other than the one who proposed it.
   */
  readonly undecidable = computed(() => {
    const version = this.version();
    if (version?.status !== 'PENDING_APPROVAL') {
      return null;
    }
    if (version.makerId === this.credentials?.userId) {
      return 'treasury.configuration.decision.own';
    }
    return canUseTreasury(this.credentials?.permissions ?? [], 'APPROVE_TREASURY_CONFIGURATION')
      ? null
      : 'treasury.configuration.decision.noPermission';
  });
  readonly decidable = computed(() => this.version()?.status === 'PENDING_APPROVAL' && !this.undecidable());
  readonly canDecide = computed(
    () =>
      this.decidable() &&
      !this.signIn.changed() &&
      this.phase() === 'ready' &&
      !this.versions.loading() &&
      !this.versions.failure()
  );

  constructor() {
    this.load();
  }

  load(): void {
    this.versions.load(this.api.getConfigurationVersions(), () => this.announceProposal());
  }

  refresh(): void {
    this.notice.set(null);
    this.load();
  }

  decide(approve: boolean): void {
    const version = this.version();
    if (!version || !this.canDecide() || !this.signIn.check()) {
      return;
    }
    this.dialog
      .open<ConfigurationDecisionDialogComponent, ConfigurationDecisionDialogData, ConfigurationDecisionDialogResult>(
        ConfigurationDecisionDialogComponent,
        {
          data: {
            approve,
            version: version.version,
            previous: this.previous()?.configuration ?? null,
            proposed: version.configuration
          },
          width: '800px',
          maxWidth: '96vw'
        }
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result && this.version() === version && this.canDecide() && this.signIn.check()) {
          this.send(approve, result.reason);
        }
      });
  }

  /** The decision has no key that would make sending it twice safe, so its outcome is read instead. */
  verify(): void {
    if (!this.signIn.check()) {
      this.leaveUnverified();
      return;
    }
    this.phase.set('checking');
    this.notice.set({ key: 'treasury.configuration.notices.checking', tone: 'info' });
    this.versions.load(this.api.getConfigurationVersions(), (error) => {
      if (!this.signIn.check() || error) {
        this.leaveUnverified();
        return;
      }
      this.phase.set('ready');
      const { status, checkerId } = this.version() ?? {};
      const own = checkerId === this.credentials?.userId && status === (this.approving ? 'APPROVED' : 'REJECTED');
      this.notice.set(
        own
          ? { key: `treasury.configuration.notices.${status}`, tone: 'success' }
          : {
              key:
                status === 'PENDING_APPROVAL'
                  ? 'treasury.configuration.notices.notDecided'
                  : 'treasury.configuration.refused.outdated',
              tone: 'error'
            }
      );
    });
  }

  /** Somebody may have decided the proposal before this page opened, so the loaded version tells its state. */
  private announceProposal(): void {
    const status = this.version()?.status;
    if (!this.proposed || !status) {
      return;
    }
    this.proposed = false;
    if (status === 'PENDING_APPROVAL') {
      this.notice.set({ key: 'treasury.configuration.notices.proposed', tone: 'success' });
    } else if (status === 'REJECTED' || this.inForce()) {
      this.notice.set({
        key: `treasury.configuration.notices.${status}`,
        tone: status === 'REJECTED' ? 'info' : 'success'
      });
    }
  }

  /** An answer belongs to whoever sent the decision, so for another sign-in the page has to be opened again. */
  private signInReplaced(): boolean {
    if (this.signIn.check()) {
      return false;
    }
    this.phase.set('unverified');
    return true;
  }

  private leaveUnverified(): void {
    this.phase.set('unverified');
    this.notice.set({ key: 'treasury.configuration.notices.unverified', tone: 'error' });
  }

  private send(approve: boolean, reason: string | null): void {
    this.phase.set('sending');
    this.notice.set(null);
    this.approving = approve;
    this.api
      .decideConfiguration(this.number, approve, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (decided) => {
          if (this.signInReplaced()) {
            return;
          }
          this.phase.set('ready');
          // Shown even when the list cannot be read again right after the decision.
          this.versions.value.update((versions) =>
            versions.map((version) => (version.version === decided.version ? decided : version))
          );
          this.notice.set({ key: `treasury.configuration.notices.${decided.status}`, tone: 'success' });
          this.load();
        },
        error: (error: unknown) => {
          if (isOutcomeUnknown(error)) {
            this.verify();
            return;
          }
          if (this.signInReplaced()) {
            return;
          }
          this.phase.set('ready');
          this.notice.set(configurationRefusal(error));
          this.load();
        }
      });
  }
}
