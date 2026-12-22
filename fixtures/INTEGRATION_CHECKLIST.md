# ArcGIS Online synthetic-app integration checklist

- [ ] SDK OAuth: sign in through the configured SDK flow; verify the signed-in state and sign out cleanly. Keep credentials and tokens out of logs.
- [ ] Authorization: request a protected operation while signed out; confirm a clear unauthorized/401 response and no protected data exposure.
- [ ] Web tool: run one valid request and verify its expected result; run an invalid or unavailable-resource request and verify a handled failure (no crash or misleading success).
- [ ] Hosted layer: verify the created item is owned by the intended test user, has the expected hosted feature layer type, uses the intended sharing level, and retains its schema/features after reload.
- [ ] Pages deployment: verify the deployed URL works and asset/API links respect the configured base path (including a nested path, if applicable).
- [ ] Accessibility: keyboard-test primary flows; check visible focus, labels/names, contrast, and screen-reader status/error feedback.
- [ ] Credits: check estimated and actual usage before/after; keep the run within the 5-credit budget and stop before any operation that could exceed it.

Use only this synthetic fixture and a designated test environment. Do not access real user data or accounts; OAuth and hosted-layer checks require an authorized test setup.
