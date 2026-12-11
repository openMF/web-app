/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** Custom Services */
import { HANDLE_HTTP_ERROR_LOCALLY } from '../../core/http/error-handler.interceptor';
import { AuthenticationService } from '../../core/authentication/authentication.service';

/** Copilot Core */
import { COPILOT_CONFIG } from '../copilot.config';
import { ChatMessage } from '../core/models/chat-message.model';

/**
 * Turns read back each time Recent Chats opens: the most recent, enough for the conversations it
 * shows. Kept modest because the read crosses branch links on every open.
 */
const MAX_TURNS = 200;

/**
 * The datatable names the gateway accepts (it validates the same setting with the same pattern),
 * which also keeps a setting from reshaping the request path.
 */
const DATATABLE_NAME = /^[a-z][a-z0-9_]{0,49}$/;

/** One conversation as the gateway filed it, oldest message first. */
export interface FiledConversation {
  id: string;
  messages: ChatMessage[];
  /** When its latest turn was filed. */
  timestamp: number;
}

/** A row of the datatable, as far as this service relies on it. */
interface FiledTurn {
  id: number;
  conversation_id: string;
  prompt: string;
  response: string | null;
  created_at: string;
}

function isFiledTurn(value: unknown): value is FiledTurn {
  const row = value as FiledTurn | null;
  return (
    !!row &&
    typeof row === 'object' &&
    Number.isInteger(row.id) &&
    typeof row.conversation_id === 'string' &&
    row.conversation_id.length > 0 &&
    typeof row.prompt === 'string' &&
    (row.response == null || typeof row.response === 'string') &&
    typeof row.created_at === 'string'
  );
}

/**
 * Fineract stamps a datatable row with a UTC time and no zone, as "yyyy-MM-dd HH:mm:ss".
 * Read as local time it would be off by the officer's whole offset.
 */
function filedAt(createdAt: string): number {
  return Date.parse(`${createdAt.replace(' ', 'T')}Z`);
}

/**
 * The answer as the panel showed it. The record keeps the model's fenced follow-up suggestions,
 * which the panel turned into chips at the time, so they are taken out of the prose the same way.
 */
function shownAnswer(response: string | null): string {
  return (response ?? '')
    .replace(/```suggest\s*[\s\S]*?```/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Reads back the conversations the gateway filed in Fineract for the signed-in officer.
 *
 * <p>The gateway writes each finished turn to a datatable with the officer's own credential, so
 * Fineract's audit names them. This is the other half: it is how a conversation is still there
 * after the officer signs out, when the copy in this browser has been wiped.
 */
@Injectable({ providedIn: 'root' })
export class CopilotHistoryService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(COPILOT_CONFIG);
  private readonly authenticationService = inject(AuthenticationService);

  /**
   * Whether there is anything to read back: a gateway filing turns, a datatable it could be
   * filing them in, and an officer allowed to read it. Without a gateway nothing is filed at all.
   */
  available(): boolean {
    const gateway = (this.config.mcpBaseUrl ?? '').trim();
    const datatable = this.config.historyDatatable ?? '';
    if (!gateway || gateway === 'mock' || !DATATABLE_NAME.test(datatable)) {
      return false;
    }
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.some(
      (permission) =>
        permission === 'ALL_FUNCTIONS' || permission === 'ALL_FUNCTIONS_READ' || permission === `READ_${datatable}`
    );
  }

  /**
   * The officer's conversations, newest first.
   *
   * <p>Empty, never an error, when they cannot be read: the datatable not set up yet, a role
   * without READ on it, or Fineract unreachable. The panel then works as it did before, from the
   * copy in this browser, and the officer is not shown an alert about a list they did not ask for.
   *
   * @param userId the signed-in officer's Fineract user id, from their own credentials
   */
  conversationsOf(userId: number | undefined): Observable<FiledConversation[]> {
    const datatable = this.config.historyDatatable;
    if (!this.available() || !Number.isInteger(userId) || userId <= 0) {
      return of([]);
    }
    const query = {
      request: {
        resultColumns: [
          'id',
          'conversation_id',
          'prompt',
          'response',
          'created_at'
        ],
        columnFilters: [{ column: 'user_id', filters: [{ operator: 'EQ', values: [String(userId)] }] }]
      },
      page: 0,
      size: MAX_TURNS,
      sorts: [{ property: 'id', direction: 'DESC' }],
      dateTimeFormat: 'yyyy-MM-dd HH:mm:ss',
      locale: 'en'
    };
    return this.http
      .post<{ content?: unknown }>(`/datatables/${datatable}/query`, query, {
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
      })
      .pipe(
        map((page) => this.group(page?.content)),
        catchError(() => of([]))
      );
  }

  /** Newest-first rows into conversations, each told in the order it happened. */
  private group(content: unknown): FiledConversation[] {
    const rows = Array.isArray(content) ? content.filter(isFiledTurn) : [];
    const byConversation = new Map<string, FiledTurn[]>();
    for (const row of rows) {
      if (Number.isNaN(filedAt(row.created_at))) {
        continue;
      }
      const turns = byConversation.get(row.conversation_id) ?? [];
      turns.push(row);
      byConversation.set(row.conversation_id, turns);
    }
    return [...byConversation.entries()].map(
      ([
        id,
        newestFirst
      ]) => {
        const turns = [...newestFirst].sort((a, b) => a.id - b.id);
        const messages = turns.flatMap((turn): ChatMessage[] => {
          const at = filedAt(turn.created_at);
          return [
            { id: `filed-${turn.id}-q`, role: 'user', content: turn.prompt, timestamp: at },
            {
              id: `filed-${turn.id}-a`,
              role: 'assistant',
              content: shownAnswer(turn.response),
              timestamp: at
            }
          ];
        });
        return { id, messages, timestamp: filedAt(turns[turns.length - 1].created_at) };
      }
    );
  }
}
