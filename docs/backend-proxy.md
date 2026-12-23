# Backend proxy

Usually when working on a web application you consume data from custom-made APIs.

To ease development with our development server integrating live reload while keeping your backend API calls working,
we also have setup a backend proxy to redirect API calls to whatever URL and port you want. This allows you:

- To develop frontend features without the need to run an API backend locally
- To use a local development server without [CORS](https://en.wikipedia.org/wiki/Cross-origin_resource_sharing) issues
- To debug frontend code with data from a remote testing platform directly

## How to configure

In the root folder you will find a `proxy.conf.js`, containing the backend proxy configuration.

The default configuration forwards the `/fineract-provider` prefix to the demo backend unchanged. For example,
`/fineract-provider/api/v1/clients` is forwarded to
`https://demo.mifos.community/fineract-provider/api/v1/clients`.

For other endpoints, `proxy.conf.js` uses `pathRewrite` to map `/external-nationalid` to
`/1.0/nationalid` and `/remittance-api` to `/1.0/remittance` on the upstream server.

To use a local Fineract instance instead, start the dev server with the provided local configuration:

```bash
ng serve --proxy-config proxy.localhost.conf.js
```

The `/fineract-provider` entry targets `https://localhost:8443` and disables certificate verification for local development.

Angular's Vite-based dev server does not register the configuration's `on.proxyReq` or `on.error` callbacks. The custom request log and 502 response in those callbacks therefore do not run. When the target is unreachable, Vite logs a proxy error and returns HTTP 500 with an empty response body. HTTP responses received from the backend are forwarded normally.

You can add multiple rules or change the `target` to point to other environments (demo, localhost, etc.).

For the complete set of options, see the `http-proxy-middleware`
[documentation](https://github.com/chimurai/http-proxy-middleware#options).

### Corporate proxy support

The repository configures a helper function in `proxy.conf.js` named `setupForProxy` which will attach an
`HttpsProxyAgent` to proxy entries when the `HTTP_PROXY` (or `http_proxy`) environment variable is present. This lets
the dev server forward requests through a corporate proxy when required.

**Behavior:**

- **When `HTTP_PROXY` is set:** Logs `"Using proxy server: <url>"` and configures the agent for corporate proxy forwarding
- **When `HTTP_PROXY` is not set:** Logs `"No proxy server configured. API requests will not be proxied."` — note that this refers only to corporate proxy forwarding; the Angular dev server proxy (forwarding `/fineract-provider` to the demo) still works normally

See `proxy.conf.js` for the exact implementation.

If your corporate proxy uses a custom SSL certificate you may need to set `secure: false` on the specific proxy entry
or configure your environment to trust the corporate CA.
