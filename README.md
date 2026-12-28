# UpdateRadar — Dependency Update Watcher for VS Code

See which of your npm dependencies are behind, by how much, in seconds.

## Features

- **Check Dependencies Now** — reads `package.json`, queries
  `registry.npmjs.org` for the latest published version of each package
  (5 at a time), and reports outdated packages grouped by bump size
  (major / minor / patch), plus unknown and ahead-of-registry entries
- Handles scoped packages and version ranges (`^`, `~`, `>=`, prereleases);
  unpinned ranges (`*`, `latest`, `file:`, `workspace:`) are reported as unknown
- **Export Report (Pro)** — save the results as a Markdown report file,
  reusing the last check when available

## Free vs Pro

| Feature | Free | Pro |
|---|:---:|:---:|
| Check dependencies against the registry | ✓ | ✓ |
| Grouped outdated report preview | ✓ | ✓ |
| Export report to a file | — | ✓ |

Pro is a one-time purchase licence sold through Gumroad:
<https://tabulane.gumroad.com/l/updateradar-pro>. Buy the licence there,
then run **UpdateRadar: Activate License Key** and paste the key from your receipt.
The Marketplace listing itself never asks for your legal name or address.

## Commands

- `UpdateRadar: Check Dependencies Now`
- `UpdateRadar: Export Report (Pro)`
- `UpdateRadar: Activate License Key`
- `UpdateRadar: Show License Status`

## Privacy

- The only network traffic is (a) package-name lookups to
  `registry.npmjs.org` when you run a check, and (b) license verification
  against Gumroad. Your source code is never sent anywhere.
- Results are cached locally in VS Code global state.
- The license key is stored in VS Code **SecretStorage**.
- Gumroad is the merchant of record; buyers see only the store/profile name
  and a support email.

## License & Terms

The source code in this repository is MIT licensed (see `LICENSE`).

Pro features are commercial software licensed to the purchaser through Gumroad:
one license key per purchaser (or per seat, where seat purchase is enabled),
for use on your own machines. Redistributing the packaged extension (.vsix),
sharing or reselling license keys, and removing copyright notices are not
permitted. Gumroad can revoke keys for purchases that are refunded or charged back.

## More from Tabulane

- [DataConvert](https://marketplace.visualstudio.com/items?itemName=tabulane.dataconvert) — Convert JSON, CSV, TSV and YAML locally.
- [MdTable](https://marketplace.visualstudio.com/items?itemName=tabulane.mdtable) — Format and convert Markdown tables.
- [EnvManager](https://marketplace.visualstudio.com/items?itemName=tabulane.envmanager-pro) — Mask and validate .env files.
- [RegexLab](https://marketplace.visualstudio.com/items?itemName=tabulane.regexlab) — Test regex, highlight matches and generate code.
- [CronExplain](https://marketplace.visualstudio.com/items?itemName=tabulane.cronexplain) — Explain cron expressions and preview next runs.
- [PortDeck](https://marketplace.visualstudio.com/items?itemName=tabulane.portdeck) — See listening ports and free busy ports.
- [DriftGuard](https://marketplace.visualstudio.com/items?itemName=tabulane.driftguard) — Scan for leaked secrets and .env drift.
- [ReleaseNote](https://marketplace.visualstudio.com/items?itemName=tabulane.releasenote) — Generate release notes from git history.
- [AiCommitMate](https://marketplace.visualstudio.com/items?itemName=tabulane.aicommitmate) — Generate commit messages from your staged diff (BYOK AI).
- [ApiDeck](https://marketplace.visualstudio.com/items?itemName=tabulane.apideck-runner) — Run .http requests and inspect API responses.
- [LogLens](https://marketplace.visualstudio.com/items?itemName=tabulane.loglens-plus) — Filter, summarize and export log files.
- [TeamConfigSync](https://marketplace.visualstudio.com/items?itemName=tabulane.teamconfigsync) — Share and compare VS Code settings with your team.

All run locally, with optional Pro licenses via Gumroad.
