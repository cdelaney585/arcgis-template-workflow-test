# Synthetic ArcGIS template workflow test

This is a test-only static app for the accompanying app-creation template. It
counts synthetic points strictly inside polygons using a private ArcGIS Online
notebook web tool and attempts to save results as a private hosted feature
layer. Discovery is intentionally limited to feature services tagged
`synthetic-template-test`; it is not a production app.

## Deploy and configure

1. Publish a notebook web tool as described in `notebook/PUBLISHING.md`. Share
   it only with authorized users. Web-tool executions and hosted storage can
   consume ArcGIS Online credits.
2. Register a browser OAuth application in the target ArcGIS Online portal.
   Register the exact HTTPS app directory URL (including its trailing slash)
   as a redirect URI. Users need access to the web tool, permission to run it,
   and permission to create hosted feature layers. Sign-in is performed with
   ArcGIS IdentityManager. Do not put an app secret or access token in a static
   site or repository.
3. Set `config.js` to the portal URL, public client ID, asynchronous GP **task**
   URL, and an allowlist of exact HTTPS origins for that portal, tool, and
   intended feature services. Origin validation is not redirect enforcement.
   The test configuration references private items in its original organization;
   replace it when deploying elsewhere.
4. In GitHub, enable Pages with **GitHub Actions** as the source. Push this
   project's files to `main`; `.github/workflows/pages.yml` publishes only the
   static app and synthetic fixture. Open the Actions run and confirm deployment.
5. To host on another web server, serve those same static files over HTTPS,
   preserving the `fixtures` directory. Register the new exact directory URL as
   an OAuth redirect. Serve JavaScript with a JavaScript MIME type and allow
   required ArcGIS endpoints and cross-origin requests. Do not use `file://`.
6. Follow the in-app help and `fixtures/INTEGRATION_CHECKLIST.md` to validate
   sign-in, synthetic submission, counts, item ownership and sharing, reloading,
   and sign-out. Verify costs and stop before exceeding the approved budget.

The current app limits input and output size, requires matching spatial
references, and only publishes results in WKID 4326. It reports partial
resources rather than deleting them. Inspect any such item before retrying.
Cross-organization use requires suitable item sharing, privileges, and separately
verified trusted service origins.
