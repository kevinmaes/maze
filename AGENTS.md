# Pull requests

- Follow applicable instructions and the repository's PR template. When available,
  read DevKit's `create-pr` skill and follow its references and required validation,
  evidence, and review gates. Report required skills or tools that are unavailable.
- Target `kevinmaes/maze` with base `dev` for feature PRs. Preserve the current
  branch name. Use the `kevinmaes` GitHub account through existing routing or a
  process-scoped token; do not switch the globally active account. Pass the
  repository explicitly to GitHub CLI commands.
- Follow `DEPLOYMENT.md`, `.changeset/config.json`, and the current release and
  deploy workflows in `.github/workflows/`. Preserve the Changesets release train;
  create entries with `bun run changeset` and leave versioning to release automation.
  The workflows define the current release mechanics when deployment prose differs.
- Use the Node.js version in `.nvmrc` and Bun version in `package.json`. Run the
  applicable CI checks from `.github/workflows/ci.yml` and `e2e.yml`: formatting,
  lint, typecheck, Knip, unit tests with coverage, build, and Chromium smoke tests.
  Report actual outcomes, including failed, skipped, or unavailable checks.
- Unless a repository template requires otherwise, use `## Summary` with 2–4 short
  bullets explaining the problem and resulting behavior, then `## Validation` with
  1–3 short bullets stating checks and outcomes. Keep routine descriptions to 150
  words or fewer, with blank lines between headings and lists. Reread the final
  description and remove details a reviewer does not need.

## Conductor setup and verification

Current local Conductor stores repository settings in the app and does not read
`.conductor/settings.toml`. That file is a reference prompt, not active configuration.
In Conductor Settings, select `maze`, open Actions, and copy the `create_pr` string
contents into the PR creation prompt preference. Managed settings take precedence.
Merging this repository change does not activate the prompt.

After merging, use a workspace containing the merged `AGENTS.md` and a real change
ready for a PR. Click Create PR and confirm the agent reads these instructions,
uses DevKit's `create-pr` skill if available (or reports it unavailable), targets
`kevinmaes/maze` with base `dev`, follows the validation and Changesets workflow,
and produces the Summary/Validation format above. Record the PR URL and observed
behavior before marking button verification complete.
