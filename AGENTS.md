# Agent notes

- Obsidian plugin in TypeScript, bundled with esbuild into `main.js` (not tracked).
- The one check: `./scripts/check.sh` (shared `check-obsidian.sh`: manifest, versions, build, `node --test`, official lint). CI and the pre-push hook run it too.
- Domain rules live in `src/contacts.ts`, free of Obsidian, and are tested in `test/`. A missing date stays unknown; the plugin never invents a last contact or birthday.
- The plugin only changes the properties it owns on a contact note (last contact, frequency, snooze) and creates one note per logged contact. It never rewrites the body of a contact note.
- No network access, no telemetry.
- Never commit real contacts: tests, fixtures and screenshots use made-up people.
- Work goes Issue → branch → pull request with green CI → merge. Releases follow `RELEASING.md`.
- GitHub Actions is unavailable on this account (support ticket open). CI: push the branch, run `./scripts/ci-local.sh`; main requires the `ci/local` status. Releases: `./scripts/release-local.sh <version>`, only on the maintainer's instruction. Keep the Actions workflows intact for when it returns.
