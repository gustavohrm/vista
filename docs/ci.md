---
status: IMPLEMENTED
last_updated: 2026-12-03
scope: Continuous integration, the pinned toolchain, action pinning, dependency updates, the checks that report on pull requests, and the Claude review asked for on one.
---

# Continuous integration

`.github/workflows/ci.yml` verifies every pull request, every merge-queue check, and every push to `main`. It runs the same root and package scripts a contributor runs locally, so a green run means those scripts passed rather than some CI-only approximation of them. It runs what `pnpm verify` runs, and the end-to-end tests besides. [Workspace](workspace.md) says what each check guarantees.

## Toolchain

Local and CI runs resolve the same versions, each declared once; [Workspace](workspace.md#toolchain) lists where.

CI reads those same files rather than repeating a version: `pnpm/action-setup` takes pnpm from `packageManager`, `actions/setup-node` takes Node from `.nvmrc`, and `rustup toolchain install` takes Rust from `rust-toolchain.toml`. A version is raised in one place, and a machine that cannot satisfy it is told at install time instead of failing later in a way nobody can reproduce.

`rust-toolchain.toml` sits at the repository root rather than in `apps/native/` because rustup resolves it from the working directory, and the Rust scripts run cargo from the package with `--manifest-path`, so the root file applies to every Rust command.

`engineStrict` is deliberate friction. A patch-level difference rarely matters, and the one time it does, the failure looks like a bug in the change under review rather than a difference in the runtime. It is set in `pnpm-workspace.yaml` because pnpm 11 ignores `engine-strict` in `.npmrc`, where an install outside `engines` would only warn.

## Jobs

| Job                 | Runner           | Runs                                                                                                                                                                                                                          |
| ------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Web`               | `ubuntu-latest`  | `pnpm versions:check`, `pnpm changelog:check`, `pnpm format:check`, `pnpm lint:check`, `pnpm typecheck`, `pnpm test`, `pnpm build:site`, `pnpm build:web`, `pnpm build:native`, `pnpm test:e2e`, then `Working tree is clean` |
| `Rust`              | `windows-latest` | `pnpm --filter=@vista/native` `format:rust:check`, `lint:rust:check`, then `Working tree is clean`                                                                                                                            |
| `Desktop (Windows)` | `windows-latest` | `pnpm --filter=@vista/native build:desktop`, then `Working tree is clean`, then uploads the NSIS installer                                                                                                                    |
| `Desktop (Linux)`   | `ubuntu-22.04`   | `pnpm --filter=@vista/native lint:rust:check`, `build:desktop`, then `Working tree is clean`, then uploads the `.deb`, `.rpm`, and AppImage                                                                                   |

Every job runs on every pull request, every merge-queue check, and every push to `main`, in parallel. There is no change-based selection: the repository is one application, and a check that skips half of it on a pull request is a check that lets the other half reach `main` unverified.

The `Web` job covers the shared interface in `packages/app` and the web host in `apps/web`, along with the repository-wide format, lint, typecheck, and test scripts. Those parts are platform-independent, so they run on the fastest, cheapest runner. End-to-end tests run Chromium only, through the Playwright configuration in `apps/web`, which builds the site and the web app and starts both Cloudflare Workers locally before the tests run.

The `Rust` job runs on Windows because Windows is the platform the native layer is built and used on. It runs the Rust scripts in `apps/native` without building the frontend first, so the `frontendDist` directory is not produced before the Rust checks.

The `Rust` job also sets up Node and the dependencies, because the Rust scripts are run through `pnpm --filter`, which needs the workspace installed.

The `Desktop` jobs build the installers a release ships, with `tauri build` in the release profile, so a change that breaks bundling fails its pull request instead of a release. They are the slowest jobs, and run beside the others rather than after them. Windows is the primary desktop platform and Linux the second; macOS is not built. The Linux job runs on the oldest supported Ubuntu, because an AppImage runs only on systems whose glibc is at least as new as the one it was built against, and installs WebKitGTK 4.1 and the libraries Tauri's Linux bundles need. It also runs Clippy, which the `Rust` job runs only on Windows, so code that compiles only there is caught. Each job uploads its installers as a workflow artifact kept for seven days, so a change can be tried before it merges; they are unsigned, and are not releases.

`Working tree is clean`, the last step of each job, fails when a check has left a tracked or untracked file changed. A check that writes has changed what it was checking, so it is reported rather than passing. On the Windows runner the step runs under `bash`, so both jobs run the same command.

Runs for the same pull request cancel each other, because only the newest push is worth a verdict. A merge-queue run or a push to `main` is never cancelled to make way for a newer one: each is the authoritative check of a commit, so each is grouped by its commit rather than its branch. Grouping by branch would not hold that: a concurrency group holds one running and one pending run, and GitHub cancels the pending one when a third arrives, whatever `cancel-in-progress` says, so three quick pushes to `main` would leave the second without a verdict. The cost is that runs on `main` can run in parallel. The `merge_group` trigger never fires while the repository has no merge queue. Requiring one would make the `push` trigger redundant: the queue lands the exact commit it checked, so a push run would only repeat a passed check. The workflow's token is read-only (`permissions: contents: read`); a job that needs more asks for it on that job alone.

## Releases

`.github/workflows/release.yml` publishes a release when a tag named `v` and the version, such as `v0.2.0`, is pushed. It runs one release at a time and never cancels one halfway.

1. `Check the tag` runs `scripts/check-versions.mjs` and fails unless the tag names the version in `package.json`, then fails unless `docs/changelog/` has a complete entry for it, with `scripts/changelog.mjs check`, as [the changelog spec](specs/changelog.md#the-check) defines. It installs the pinned Node.js first, since that script loads TypeScript through Node's type stripping.
2. `Build (Windows)` and `Build (Linux)` run `tauri build` with `createUpdaterArtifacts`, signing each installer with the private key, which only that step can read. Windows ships the NSIS installer only; Linux ships the `.deb`, `.rpm`, and AppImage.
3. `Publish` flattens the downloaded bundle folders, refuses a version that is already published, since its files are served as never changing, and writes `latest.json` with `scripts/release-manifest.mjs`, which fails before anything is uploaded when an installer or its `.sig` is missing, and sets its `notes` to the changelog entry's description and its `vista_notes` to the translated entries' descriptions, which the app shows when it offers the update. It uploads the installers to the R2 bucket under the version's folder, deploys the app's Worker, and only then uploads `latest.json`, so a client is never told about files the Worker cannot serve. Last, `scripts/release-retention.mjs` deletes old releases.
4. `Site` calls the site's deploy hook, as [The site's deploys](#the-sites-deploys) describes, once `Publish` has uploaded `latest.json`, so the download page never names a version the app's Worker can't serve yet. It runs `.github/workflows/site.yml`, the workflow a push to `main` runs.
5. `GitHub release` creates the GitHub release for the tag, with the changelog entry's body and a link to the downloads but no installers, marked as a prerelease when the version has a suffix such as `-beta.1`. It is the only job with `contents: write`, and it installs no dependencies, so no install script ever runs beside that token. It is a job of its own so a failed call to GitHub is retried by rerunning it alone, after the release is already served; it leaves a GitHub release that already exists as it is.

The Worker in `apps/web` serves the bucket: `/releases/latest.json` for the updater, `/releases/<version>/<file>` for the files, and `/download/windows`, `/download/linux` (the AppImage), `/download/deb`, and `/download/rpm` as links to the current installer. `/download/` itself is the site's download page, which the Worker hands to the site's Worker. The web app and the desktop releases therefore move together: the app's Worker is deployed by a release, not by a merge to `main`. The site is a Worker of its own on the same origin, as [the site spec, Deploying](specs/site.md#deploying) records.

The manifest has one entry per kind of install, `windows-x86_64-nsis`, `linux-x86_64-appimage`, `linux-x86_64-deb`, and `linux-x86_64-rpm`, because the updater looks up `{os}-{arch}-{bundle type}` first: each install is updated with a package of its own kind. A `.deb` or `.rpm` update asks for the administrator password, through `pkexec` or a graphical sudo prompt. No `{os}-{arch}` fallback entry is written, so an install of a kind the manifest does not list finds no update rather than a package it cannot install. MSI is not built: WiX fails where VBScript is unavailable, which Windows 11 is removing. If MSI is added later, it is an extra download only; the updater keeps serving NSIS, because NSIS installs per user and MSI per machine, and switching an install from one to the other would leave two copies.

**Retention.** The bucket stays inside the R2 free tier by keeping few releases. Before 1.0, only the version just published is kept. From 1.0 on, every release of the newest major is kept and older majors are deleted. A version newer than the one published is never deleted, and a folder whose name is not a version is left alone. Retention runs after `latest.json` points at the new version, so an updater that started downloading the previous version a moment before can get a 404; the next check offers the update again.

**Secrets** live in the `release` environment, not in repository secrets, so only the release jobs can read them. The environment allows deployments from tags matching `v*` only, so a workflow on a branch cannot reach them either. Create it under Settings, Environments, set Deployment branches and tags to "Selected branches and tags" with the tag rule `v*`, and add:

| Secret                               | Holds                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `TAURI_SIGNING_PRIVATE_KEY`          | The updater's private signing key; the public key is in `tauri.conf.json`     |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password                                                                  |
| `CLOUDFLARE_API_TOKEN`               | A token with Workers Scripts Edit and Workers R2 Storage Write on the account |
| `CLOUDFLARE_ACCOUNT_ID`              | The Cloudflare account the Worker and bucket belong to                        |

The bucket name, `vista-releases`, is in `release.yml` and `apps/web/wrangler.json`; change both together. Losing the private key means installed apps can never be updated again, only reinstalled, so keep a copy outside GitHub.

### The site's deploys

The site's Worker, `vista-site`, deploys without a Cloudflare token in the repository. Cloudflare Workers Builds builds and deploys it from the repository, and `.github/workflows/site.yml` starts each build by calling its deploy hook: on every push to `main`, from the release's `Site` job, and by hand from the Actions tab. The hook builds the head of `main`. The workflow has no permissions and installs nothing; it only sends the hook a `POST`, and fails when the call does.

Part of this setup is dashboard state, which no file in the repository records. In the Cloudflare dashboard, under Workers & Pages, `vista-site`, Settings, Builds:

- **Git repository:** connected to this repository, with the root directory `apps/site`, no build command, and the deploy command `pnpm run deploy`, which builds the site and runs `wrangler deploy` with `apps/site/wrangler.json`. The build image must run the Node.js in `.nvmrc` and the pnpm in `packageManager`; set its build variables, such as `NODE_VERSION`, when its defaults differ.
- **Builds on push:** off for every branch, so only the hook starts a build. A build on push would publish a merge to `main` without the workflow, and a build of another branch would publish that branch.
- **Deploy hook:** one, for the branch `main`. Its URL is its only credential: it is the repository secret `SITE_DEPLOY_HOOK` (Settings, Secrets and variables, Actions, Repository secrets), not a secret of the `release` environment, since pushes to `main` call it too. If it leaks, delete the hook, create another, and replace the secret.

The routes live in the two Wrangler configurations, not in the dashboard: `vista.coden.dev/*` for the site in `apps/site/wrangler.json`, and `vista.coden.dev/app`, `/app/*`, `/releases/*`, and `/download/*` for the app in `apps/web/wrangler.json`. Cloudflare sends a request to the most specific route that matches. Both need a proxied DNS record for `vista.coden.dev`; a custom domain on either Worker would claim the whole hostname.

### Moving to two Workers

Until release 0.0.5, `vista` is one Worker on the custom domain `vista.coden.dev`. The move takes these steps, in this order, because the app's Worker can't deploy before the site's exists, which its service binding names, and the site's route `vista.coden.dev/*` must not go live before the app's routes, or it would answer `/app/` and `/releases/latest.json` with its 404 page. `<test-host>` stands for a hostname on a zone of the account, with a proxied DNS record.

1. **Try both Workers on `<test-host>`.** Signed in with `wrangler login`, run `VISTA_SITE_DOCS=working-tree pnpm build:site`, then `pnpm exec wrangler deploy --route "<test-host>/*"` in `apps/site`. This creates the real `vista-site`, answering only the test host. Then run `pnpm build:web`, and in `apps/web` `pnpm exec wrangler deploy --name vista-trial --route "<test-host>/app" --route "<test-host>/app/*" --route "<test-host>/releases/*" --route "<test-host>/download/*" --var "PUBLIC_ORIGIN:https://<test-host>"`. Check `/`, `/app/`, `/app/workspace/example` (the app), `/download/`, `/download/windows`, `/releases/latest.json`, `/no-such-page` and `/pt-BR/no-such-page` (the 404 pages), then delete the trial Worker with `pnpm exec wrangler delete --name vista-trial`. The site is built from the working tree because no release before 0.0.5 has the feature docs in `packages/app/docs/`, so a build from the released tag fails on the guides' links to them, as [the site spec](specs/site.md#the-docs-sources) intends; the trial host is not public, and step 3 replaces this deploy with one built from the 0.0.5 tag. Run on 2026-12-07: every address above answered as expected, and `/download/`, handed to `vista-site` through the binding, carried its `_headers`.
2. **Release 0.0.5.** `Publish` deploys `vista` with its routes and its binding to `vista-site`. Wrangler leaves the custom domain in place, since it manages only the custom domains its configuration lists, and a route runs before a custom domain, so the app's paths reach `vista` by route and every other path still reaches it through the custom domain, where it hands it to the site. Nothing goes missing in between. The release's `Site` job fails, since the hook doesn't exist yet.
3. **Connect Workers Builds and add the hook,** as [The site's deploys](#the-sites-deploys) describes, only now: with the secret in place, a push to `main` deploys the site's route. Rerun the release's `Site` job. The build replaces the site's trial route with `vista.coden.dev/*`.
4. **Replace the custom domain with a DNS record.** Under `vista`, Settings, Domains & Routes, remove the custom domain `vista.coden.dev`, then add a proxied DNS record for it, such as `AAAA vista 100::`, so the routes keep matching. Removing the custom domain may remove the record it created, so add the new one at once and check `/` and `/app/` straight after.

## Claude review

`.github/workflows/claude-review.yml` answers an `@claude` mention on a pull request, such as `@claude review`, through `anthropics/claude-code-action`, one of the on-demand reviewers [Contributing](../CONTRIBUTING.md#ai-review) lists. A comment that mentions it starts a run, so does a second mention after new pushes; any other comment starts a job that its condition skips at once. Each run spends the maintainer's Claude subscription, and the action is the gate: it ignores a mention from anyone without write access to the repository, and from bots, since `allowed_non_write_users` and `allowed_bots` are left unset. The job's condition also skips a comment from anyone who is not an owner, member, or collaborator before the job joins its per-pull-request queue: a queue holds one pending run and a newer one replaces it, so a mention the action would reject could otherwise discard a maintainer's queued review. Rejected: a label as the trigger. Adding one takes triage access, a gate no stronger in practice, and a label cannot carry instructions, such as what to focus on, nor ask again without being removed first.

A comment run holds the secret whatever branch it reads, so its first step stops on a pull request from a fork, whose text could steer Claude toward the token. One worth a review is pushed to a branch here first. CodeQL reports the checkout of the pull request's head below as untrusted code in a privileged run (`actions/untrusted-checkout`, `actions/untrusted-checkout-toctou`); the alerts are dismissed as won't fix. Only a commenter with write access starts a run, a branch here can only be pushed by someone who already has it, nothing in the run executes the checkout, and the action restores `.claude/` and `.mcp.json` from a trusted branch before Claude reads them.

The job comments as the Claude GitHub App, which the action reaches through the run's OIDC token (`id-token: write`); the app is installed on the repository. It reads the repository and writes only comments. Claude may read files and run `gh pr view`, `gh pr diff`, and `gh pr comment`, and Claude Code also runs read-only commands, such as `cat`, `head`, and `grep`, that the list leaves out. `--permission-mode default` keeps it from running anything else, where the action's default, auto mode, may run a tool the list leaves out.

The workflow passes a `prompt`, which runs the action in agent mode rather than the tag mode a bare mention gets. Tag mode posts a progress comment that Claude fills in as it works, with a checklist and an account of what it read, so a review read like a reply in a conversation; it also grants its own `git add`, `commit`, `push`, and `rm` wrappers, which push with the Claude GitHub App's token whatever the job's `contents: read` says. Agent mode posts only what the prompt asks for: one inline comment per finding and one summary comment of a fixed shape, a line with the head commit and the count, then one line per finding. The action checks the commenter's write access in either mode. `--disallowedTools` still denies file edits and those git commands, in case a later version of the action grants them here too. The checkout is the pull request's head, since a comment run otherwise checks out the default branch. Claude can read the Claude GitHub App's token during a run, as the action's `docs/security.md` describes: it is in Claude's environment, where `gh` needs it, and the action also writes it into the `origin` URL in `.git/config`, whatever `use_commit_signing` says, a file Claude's read-only commands reach. The token stops working when the run ends. The repository is public, so anyone can leave a comment, and a comment Claude reads through `gh pr view` could ask it to repeat the token in its review; what keeps that unlikely is that the prompt tells Claude to read only the diff, the description, and the request, never the pull request's comments, and never to print a token. Those are instructions Claude usually follows, not a guarantee. The checkout saves no token of its own (`persist-credentials: false`). Rejected: denying reads of `.git` tool by tool, since any read-only command left off the list gets past it. The mention's text reaches Claude through an environment variable, so a mention can add a focus, as in `@claude review, focus on the cache`. It is the only comment Claude reads, so context the review needs from the conversation, such as a decision reached in a thread, goes in the mention itself.

It holds one secret, `CLAUDE_CODE_OAUTH_TOKEN`, made with `claude setup-token` while signed in to the Claude account the reviews should be billed to; which account installed the GitHub App does not matter. It can spend a paid allowance: replace it at once if a run's log ever shows it, and revoke it from the Claude account when the workflow is removed. It is not a required check: a review is asked for, never awaited.

## Changing the workflow

Prefer adding a script to `package.json` over adding a step to the workflow. A step only CI can run is a step nobody can reproduce before pushing, and that is how CI turns into a second build system.

Workspace setup — pnpm, Node, and a frozen-lockfile install — lives in `.github/actions/setup`, so the jobs cannot drift apart. `--locked` on the Rust scripts is the Rust half of the same rule: a `Cargo.lock` that disagrees with `Cargo.toml` fails rather than being rewritten in CI.

### Pinning third-party actions

Every action from another repository is referenced by full commit SHA, with the release it corresponds to in a trailing comment:

```yaml
uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```

A tag is a mutable pointer. `@v5` resolves to whatever its owner last pointed it at, so a compromised or simply retagged release changes what runs here without any change landing in this repository. A SHA cannot move, which turns an action upgrade into a reviewable diff. The comment carries the human-readable version, because a bare SHA says nothing about how far behind it is.

The rule is all or nothing on purpose. Pinning some actions and not others is worse than pinning none: a reader cannot tell a reference that was reviewed from one that was missed. Adding an action means resolving its SHA in the same change. The repository's Actions settings can enforce the rule, refusing any workflow that references another repository's action by anything but a full SHA; that setting is dashboard state, turned on by hand, and is on for this repository.

`./.github/actions/setup` is deliberately not pinned. It is a path in this repository, already versioned by the commit under test.

For a hand upgrade, resolve the new SHA with `gh` and update the comment alongside it:

```sh
gh api repos/actions/checkout/commits/v7.0.1 --jq .sha
```

## Dependency updates

`.github/dependabot.yml` proposes weekly updates for the GitHub Actions, including the composite action under `.github/actions/`, for the npm dependencies in the workspace, and for the Rust crates in `apps/native/src-tauri`. It moves an action's SHA and its version comment together, so a pin and its label cannot drift apart. Every update pull request is labelled `type:chore`.

The groups take minor and patch updates only, so a week is one grouped pull request per ecosystem and directory. Dependabot groups each listed directory on its own, so the workflows and `.github/actions/*` can each get one: two pull requests for the actions in one week is the configuration working, not a duplicate. A major update arrives as a pull request of its own: it is a decision that may need code changes, and inside a group it would hold the routine updates back until it is dealt with.

A dependency held back for a known breakage gets an `ignore` entry with the reason and the condition for removing it.

Rejected: relying on hand upgrades alone, which the procedure above stays for, such as an update Dependabot cannot make. Dependabot moves the SHA pin and its version comment together, so an automated upgrade is still a pinned, reviewable diff, without the cost of tracking every action's releases. Renovate does the same job and was rejected: it runs as a GitHub App with a configuration of its own, while Dependabot is built into GitHub and already raises the repository's security updates.

## Labels

`.github/labels.json` is the source for the repository's labels, and [Contributing](../CONTRIBUTING.md#issues) describes the groups and how they are synced to GitHub. Dependabot's pull requests and the issue forms apply labels from that list, so a label they name must exist on GitHub first.

## Branch protection

The workflow reports; it does not block on its own. What blocks is the `main` ruleset on the default branch, repository settings no file here can enforce. A classic branch protection rule would do the same job; a ruleset gives more control, and either works if nobody can bypass it. The ruleset holds:

| Setting                | Value                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Required status checks | `Web` and `Rust`, from the GitHub Actions app, so no other integration can report a passing check under those names |
| Up-to-date branches    | Required: a pull request merges only after its checks ran against the current `main`                                |
| Pull requests          | Required before merging, with every review thread resolved; no approval is required, since one maintainer reviews   |
| Merge method           | Merge commits only, so `main` keeps each pull request's commits as they were checked                                |
| Enforced for admins    | Yes, with no bypass actors                                                                                          |
| Force pushes, deletion | Refused                                                                                                             |

`Desktop (Windows)` and `Desktop (Linux)` are not required yet: adding them to the ruleset is a change in the repository settings. The check names are the job `name:` values in `ci.yml`. If a job is renamed, the required check must be updated to match, or the renamed check will never report as required.

Admin enforcement is what makes the rest hold: without it, a maintainer's direct push to `main` is stopped only by the `pre-push` hook, which `--no-verify` skips.

Up-to-date branches are required so that what CI checked is what lands: a branch behind `main` was checked without the commits it will merge onto. A merge queue would check the merge result without the extra update, but GitHub offers merge queues only on repositories owned by an organization, and this one belongs to a user. "Allow updating pull request branches" is on, so bringing a branch up to date is one button.

"Automatically delete head branches" is on too. Deleting a merged branch is what makes GitHub retarget a pull request built on it to that branch's own base. With the branch left behind, the next pull request merges into it and never reaches `main`.

## Security settings

These are repository settings, not files, and are on for this repository:

- **Dependabot alerts and security updates.** An alert opens for a vulnerable dependency, and Dependabot opens a pull request that fixes it when it can, outside the weekly schedule above.
- **CodeQL default setup**, for the workflows, JavaScript and TypeScript, and Rust. It runs on pull requests and on `main`, and reports to code scanning; its check is not required.
- **Secret scanning with push protection.** A push that contains a recognized secret is refused before it lands.
- **Private vulnerability reporting**, which [`SECURITY.md`](../SECURITY.md) points reporters to.
- **Actions restricted to SHA-pinned references**, as [Pinning third-party actions](#pinning-third-party-actions) describes, with the default workflow token read-only.

## Not covered yet

- **Native builds on macOS and mobile.** `build:desktop` on macOS, `build:android`, and `build:ios` run from a developer's machine.
