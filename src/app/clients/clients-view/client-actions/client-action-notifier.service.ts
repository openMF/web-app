/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { PendingApprovalService, isPendingApproval } from 'app/core/maker-checker/pending-approval.service';

@Injectable({ providedIn: 'root' })
export class ClientActionNotifierService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly translateService = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly pendingApproval = inject(PendingApprovalService);

  notify(messageKey: string): void {
    this.snackBar.open(
      this.translateService.instant(messageKey),
      this.translateService.instant('labels.buttons.Close'),
      { duration: 3000 }
    );
  }

  notifyAndNavigate(messageKey: string, route: ActivatedRoute, response?: unknown, commands: any[] = ['../../']): void {
    // A command held for a checker has not run yet, so it must not be reported as a success.
    if (isPendingApproval(response)) {
      this.pendingApproval.notify(response);
    } else {
      this.notify(messageKey);
    }
    this.router.navigate(commands, { relativeTo: route });
  }
}
