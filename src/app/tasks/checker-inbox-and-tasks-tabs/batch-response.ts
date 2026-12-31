/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** One answer in the response of the batch API. */
export interface BatchItem {
  requestId: number;
  statusCode: number;
  body?: string;
}

/** The parts of a Fineract error that can be shown to the user. */
interface FineractError {
  defaultUserMessage?: string;
  errors?: { defaultUserMessage?: string }[];
}

/** The error in the body of a batch item, or nothing when the body is not JSON. */
function readError(body?: string): FineractError {
  try {
    return JSON.parse(body || '{}') ?? {};
  } catch {
    return {};
  }
}

/**
 * The commands of a batch that Fineract refused, as the index of the request and the reason.
 * The batch itself answers 200, so a refused command is only visible in its own item.
 */
export function refusedCommands(response: BatchItem[]): { index: number; reason?: string }[] {
  return response
    .filter((item) => Number(item.statusCode) >= 400)
    .map((item) => {
      const error = readError(item.body);
      return {
        index: item.requestId - 1,
        reason: error.errors?.[0]?.defaultUserMessage ?? error.defaultUserMessage
      };
    });
}
