/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
'use strict';

/**
 * Proxy configuration for running the app against a local Fineract instance.
 * Usage:
 *   ng serve --proxy-config proxy.localhost.conf.js
 */

module.exports = [
  {
    context: ['/fineract-provider'],
    target: 'https://localhost:8443',
    changeOrigin: true,
    secure: false,
    logLevel: 'debug',
    on: {
      proxyReq: function (proxyReq, req, res) {
        console.log('[Proxy] Proxying:', req.method, req.url, '->', 'https://localhost:8443' + req.url);
      },
      error: function (err, req, res) {
        console.error(
          '[Proxy] Error while proxying request:',
          req && req.method,
          req && req.url,
          '-> https://localhost:8443 -',
          err && err.message
        );
        if (res && !res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('Proxy error: ' + (err && err.message ? err.message : 'Unknown error'));
        }
      }
    }
  }
];
