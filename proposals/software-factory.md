# Touchline software factory

| | |
|---|---|
| **Type** | Proposal |
| **Date** | 2026-12-16 |
| **Status** | For review. Nothing in this document has been implemented. |
| **Scope** | How Touchline moves from AI-assisted coding to an AI agentic software development lifecycle (SDLC) |
| **Baseline** | `main` at `e912f2d`; GitHub and OpenSpec documentation as of 2026-12-16 |

## 1. Summary

Touchline already has the hard parts of a delivery pipeline:

- strict required CI over real PostgreSQL;
- browser tests and season simulations;
- multi-architecture images;
- continuous deployment to a Raspberry Pi.

What it lacks is a **structured way for agents to take work from intent to production safely**.

This proposal builds that "software factory" almost entirely from **native GitHub Copilot and GitHub features**, with **[OpenSpec](https://openspec.dev) as the single source of intent**.

- **Humans** decide *what* should be true: they approve OpenSpec changes, set risk lanes and own protected paths.
- **Agents** do the work of getting there:
  - the Copilot cloud agent and custom agents plan, build and repair;
  - Copilot code review and Autofix review and fix;
  - GitHub Agentic Workflows triage and react to events.
- **Fixed automation decides** whether work may merge and ship. That covers required checks, rulesets, code owners, deployment environments and the deploy script. No agent output is ever treated as permission.

The end state has three lanes:

| Lane | Who writes | Who decides | Example |
|---|---|---|---|
| **Automatic** | gh-aw builder | Required checks + scope check + clean Copilot review, then native auto-merge | Wording fix in a UI text helper |
| **Agent-assisted** | Copilot cloud agent | A maintainer reviews and merges | New game rule from an approved OpenSpec change |
| **Human** | Anyone | A code owner, plus production approval for schema releases | Migrations, auth, CI, deploy, agent configuration |

The rollout has five phases, and each can be reversed on its own. **Phase 0 adds no agents**: it makes recovery, tests and permissions trustworthy first.

### Design principles

1. **Native first.** Use a built-in Copilot or GitHub capability before adding a tool. Add third-party orchestration only for a proven gap.
2. **One record of intent.** GitHub Issues track work. OpenSpec records behaviour. No second ticket system, no second spec format.
3. **Approved intent lives on `main`.** Builders read acceptance criteria from the default branch. A builder cannot edit the criteria it is judged by.
4. **Checks decide; agents propose.** Labels, comments and review verdicts from agents are inputs, never authority.
5. **Recover before you automate.** Unattended merge comes after a tested backup and restore. Unattended deploy comes after automatic rollback.

---

## 2. Where Touchline is today

```mermaid
flowchart TD
  dev["Maintainer opens a PR"] --> ci["Required CI<br/>lint · unit · SQL · browser · simulation"]
  ci --> merge["Merge to main<br/>0 approvals required"]
  merge --> image["Build image<br/>GHCR, amd64 + arm64"]
  image --> deploy["Deploy on the Pi<br/>self-hosted runner"]
  deploy --> migrate["Migrate PostgreSQL<br/>per world, no backup step"]
  migrate --> live["App live<br/>liveness only"]
  classDef human fill:#fff4ce,stroke:#9a6700,color:#3b2300
  classDef auto fill:#ddf4ff,stroke:#0969da,color:#0a3069
  classDef risk fill:#ffebe9,stroke:#cf222e,color:#82071e
  class dev human
  class ci,merge,image,deploy auto
  class migrate,live risk
```

**Legend:** yellow is a person, blue is automated, red is a gap.

| Area | Today | Why it matters for agents |
|---|---|---|
| Repository | Public, personal account, GitHub Free; two maintainers | Merge queue and Copilot automations aren't available (see §9) |
| Protection | Strict `Required CI`, conversation resolution, admins included, no force-push or deletion. 0 required approvals. Auto-merge allowed. | Any green PR can merge, and merging deploys |
| Tests | 75 Vitest files on PostgreSQL 19, 3 Playwright specs, world and season checks | Strong breadth. No coverage baseline. PRs can change their own test selection and assertions. |
| Deploy | Newest verified commit to the Pi, plus a 6-hour reconcile | Without a freeze, a reconcile can reinstall a release that failed |
| Data | 11 forward-only migrations, applied per world before start-up | No mandatory backup before migrating. Rolling back the image doesn't undo data changes. |
| Health | Liveness only; plain-text error logs on the host | A database outage can look healthy |
| Security | CodeQL default setup, Dependabot, secret scanning, push protection | Outstanding high-severity findings must be triaged before agents get write access |
| Agent config | One Dagger skill. An example MCP file references a package that doesn't exist on npm. Stale labels from an earlier agent tool. | Starting point for the context layer; the example MCP file must go |

---

## 3. The factory at a glance

```mermaid
flowchart TD
  intent["Intent<br/>Issues + OpenSpec changes"]:::human
  context["Context<br/>instructions · skills · memory"]:::control
  agents["Agents<br/>cloud agent · custom agents · gh-aw"]:::agent
  review["Review<br/>Copilot code review · Autofix"]:::agent
  gate["Gate<br/>checks · rulesets · code owners"]:::control
  release["Release<br/>CD · backup · rollback"]:::control
  operate["Operate<br/>probe · counters · incident issues"]:::control
  triage["Triage<br/>gh-aw ops agent"]:::agent

  intent --> agents
  context -.-> agents
  agents --> review --> gate --> release --> operate --> triage
  triage -->|"known safe fix"| agents
  triage -->|"anything else"| intent

  classDef human fill:#fff4ce,stroke:#9a6700,color:#3b2300
  classDef agent fill:#fbefff,stroke:#8250df,color:#3e1f79
  classDef control fill:#ddf4ff,stroke:#0969da,color:#0a3069
```

**Legend:** yellow is a person, purple is agents, blue is fixed automation (no AI).

### Native capabilities used

| Layer | Capability | Role in the factory | Configured in | Available here? |
|---|---|---|---|---|
| Intent | Issue forms, issue types and fields, sub-issues, Projects | Structured requests, the lane and the OpenSpec change ID on every issue | `.github/ISSUE_TEMPLATE/`, account issue settings | Yes |
| Intent | **OpenSpec 2.4** | Proposal, design, tasks and spec deltas for behaviour changes | `openspec/`, `.agents/skills/openspec-*` | Yes (open source) |
| Context | Repository and path-specific instructions | Conventions, commands and red lines for every agent | `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` | Yes |
| Context | Agent skills | Repeatable procedures: OpenSpec, testing, migrations, Dagger, incident triage | `.github/skills/`, `.agents/skills/` | Yes |
| Context | Copilot Memory, Copilot Spaces | Facts learned from the repo, with citations and 90-day expiry; a curated planning Space | Settings | Yes, with a paid licence |
| Build | **Copilot cloud agent** | Implements assigned issues in an isolated environment and opens draft PRs | `copilot-setup-steps.yml`, Settings → Copilot | Yes, with a paid licence |
| Build | Custom agents | Role-specific profiles (planner, builder) with limited tools | `.github/agents/*.agent.md` | Yes |
| Build | Hooks | Deny dangerous tool calls before they run | `.github/hooks/*.json` | Yes |
| Build | Firewall and MCP settings | Restrict the cloud agent's network and tools | Settings → Copilot | Yes |
| Review | **Copilot code review** | Automatic review of every PR; unresolved threads block merge | Ruleset, review instructions | Yes, with a paid licence |
| Fix | Copilot Autofix for CodeQL | Suggested fixes for code-scanning alerts | Code scanning settings | Yes (classic Autofix) |
| Fix | Agent Merge ("Watch and fix") | Fixes failing checks and conflicts on a watched PR | PR merge box | **Untested here** (§9) |
| Events | **GitHub Agentic Workflows (gh-aw)** | Event-driven agents: read-only, firewalled, write only through declared safe outputs | `.github/workflows/*.md` compiled to `.lock.yml` | Yes |
| Gate | Rulesets, CODEOWNERS, required checks, auto-merge | Enforced merge policy | Settings → Rules, `.github/CODEOWNERS` | Yes |
| Gate | Native stacked PRs | Large OpenSpec changes split into reviewable layers | `gh stack`, Stacks API | Yes |
| Release | Deployment environments with required reviewers | Production hold; schema-release approval | Settings → Environments | Yes (public repo) |

---

## 4. Intent layer: OpenSpec

### Why OpenSpec

OpenSpec keeps **current behaviour** in `openspec/specs/<capability>/spec.md`. Each **proposed change** lives in `openspec/changes/<id>/`:

- `proposal.md`
- `design.md`
- `tasks.md`
- spec **deltas** marked `ADDED`, `MODIFIED`, `REMOVED` or `RENAMED`

Archiving a change folds its deltas into the current specs and moves the folder to `openspec/changes/archive/`. Everything is plain Markdown in the repo, it works with Copilot through skills, and it can be validated in CI without AI ([concepts](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/concepts.md), [CLI](https://openspec.dev/docs/cli)).

Requirements use `### Requirement:` with a `SHALL` or `MUST` statement and at least one `#### Scenario:`. Each scenario is a trigger and an observable outcome, and maps directly to a Vitest or Playwright test ([writing specs](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/writing-specs.md)).

### Install and pin

| Where | How | Notes |
|---|---|---|
| Maintainer machines | `curl -fsSL https://openspec.dev/cli/install.sh \| OPENSPEC_VERSION=v2.4.1 sh`, then `openspec --version` | The installer checks `SHA256SUMS`. To verify a release asset independently: `gh attestation verify <asset> --repo Fission-AI/OpenSpec` ([installation](https://openspec.dev/docs/installation)) |
| CI and cloud agent | `@fission-ai/openspec` as a **pinned dev dependency** in `package.json`, run with `npx openspec` | The lockfile fixes the version and Dependabot proposes updates. Node ≥ 22.20 is required; Touchline uses 24. |
| Telemetry | `OPENSPEC_TELEMETRY=0` in CI and in the cloud agent's setup steps; `openspec config set telemetry.enabled false` locally | By default, outside CI, it sends the command name, the version and a random ID ([telemetry source](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/src/telemetry/index.ts)) |

### Set up the project

```sh
openspec init --scope project --profile core --tools github-copilot --copilot-cloud
```

| Flag | Why |
|---|---|
| `--scope project` | Skills are committed to the repo, so the hosted cloud agent can see them; machine-wide skills are invisible to it |
| `--tools github-copilot` | Skips the interactive picker |
| `--copilot-cloud` | Opts in to cloud-agent support |

This writes ([setup](https://openspec.dev/docs/setup), [supported tools](https://openspec.dev/docs/supported-tools)):

- `openspec/config.yaml`, `openspec/specs/` and `openspec/changes/`;
- `.agents/skills/openspec-*/SKILL.md`;
- `.github/agents/openspec.agent.md`;
- `.github/workflows/copilot-setup-steps.yml`.

The generated setup workflow installs OpenSpec **unpinned**. Merge it into Touchline's own setup steps and pin the version (§5); OpenSpec preserves customised files.

**Profile:** `core` gives explore, propose, apply, update, sync and archive. Add **verify** with `openspec config profile`, then `openspec update`, so agents can check their implementation against the change before opening a PR ([profiles](https://openspec.dev/docs/profiles)). In Copilot these are invoked as skills, for example `/openspec-propose` and `/openspec-apply-change`.

### Configure it for Touchline

`openspec/config.yaml` carries project context and per-artifact rules ([project config](https://openspec.dev/docs/project-config)):

- **Context:**
  - TypeScript, React, Node 24 and PostgreSQL 19;
  - British English;
  - test commands (`npm run verify`, `npm test`, `npm run test:e2e`);
  - "migrations are expand-only".
- **Proposal rules:** state the lane (`auto`, `assisted` or `human`), the risk and the affected capabilities.
- **Task rules:** every behaviour task names the test that proves it. Schema tasks include the backup and compatibility notes.
- **Spec rules:** each scenario must be checkable by an automated test.

These rules guide agents; they are not enforcement. Enforcement lives in CI and rulesets (§6).

### Brownfield adoption

Don't backfill the whole game. OpenSpec recommends starting with one real change and growing specs where work happens ([existing projects](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/existing-projects.md)).

1. **Seed two capabilities** from `REQUIREMENTS.md`, for example `standings` and `loans`.
2. **Add more capabilities only when a change touches them.** Candidates:
   - careers and navigation;
   - match engine;
   - transfers and market;
   - loans;
   - standings and competitions;
   - internationals and call-ups;
   - youth and growth;
   - finance and ownership;
   - accounts and sign-in;
   - saves and worlds;
   - administration.
3. **Keep `REQUIREMENTS.md`** as the overview, linking to specs as they appear.

### How a change flows

```mermaid
flowchart TD
  issue["Feature issue<br/>type: Feature"]:::human
  propose["Planner agent<br/>/openspec-propose"]:::agent
  intentpr["Intent PR<br/>openspec/changes/id only"]:::agent
  approve["Maintainer approves intent<br/>code owner"]:::human
  build["Cloud agent builds<br/>/openspec-apply-change"]:::agent
  verify["CI + openspec validate<br/>+ /openspec-verify-change"]:::control
  review["Copilot code review<br/>+ maintainer"]:::agent
  archive["Archive PR after merge<br/>/openspec-archive-change"]:::agent

  issue --> propose --> intentpr --> approve --> build --> verify --> review --> archive

  classDef human fill:#fff4ce,stroke:#9a6700,color:#3b2300
  classDef agent fill:#fbefff,stroke:#8250df,color:#3e1f79
  classDef control fill:#ddf4ff,stroke:#0969da,color:#0a3069
```

1. **Intent PR first.** The planner drafts the change and opens a PR containing only `openspec/changes/<id>/`. A maintainer reviews the proposal, the deltas and the tasks, and merges. **The approved criteria are now on `main`.**
   - OpenSpec's own convention is one change per PR, reviewed before implementation ([team workflow](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/team-workflow.md)). Splitting it into an intent PR and an implementation PR is a stricter variant: the builder can't change what it is judged against.
2. **Implementation PR.** The cloud agent is assigned the issue and applies the approved change. Before opening the PR it runs `/openspec-verify-change`. The PR must not edit `openspec/changes/<id>/specs/`; code owners enforce that (§6).
3. **Archive after merge.** A follow-up PR runs the archive, which folds the deltas into `openspec/specs/`. OpenSpec recommends archiving after merge ([team workflow](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/team-workflow.md)).
4. **Large changes use stacked PRs.** Split them into layers with `gh stack`, for example schema expand, then server, then UI. Each layer is reviewed separately and lands as one stack.

**Small fixes skip OpenSpec.** A bug issue with expected behaviour, actual behaviour and a reproduction is the contract. `skip_specs: true` is available for changes that don't alter behaviour.

### Rules for headless agents

From OpenSpec's [agent contract](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/agent-contract.md):

- Use `openspec status --json` and `openspec instructions` to find the next ready artifact. **"Planning complete" does not mean "tasks complete".**
- Never pass `--yes` to `archive` while tasks are incomplete: it skips that confirmation.
- A failed archive may still have changed files. Inspect the diff before retrying.

**Not yet verified:** that the cloud agent runs the generated skills end to end in Touchline. This is a Phase 1 exit test.

---

## 5. Context and agents

### Instructions

| File | Applies to | Content |
|---|---|---|
| `.github/copilot-instructions.md` | All agents and code review | What Touchline is; how to build, test and verify; British English; "read the approved OpenSpec change on `main`"; red lines (never edit protected paths unless the issue says so; never merge; never deploy) |
| `.github/instructions/server.instructions.md` | `server/**`, `shared/**` | Query patterns, rate limiting, error codes, test location |
| `.github/instructions/migrations.instructions.md` | `server/sql-schema.ts`, `scripts/db-migrate.ts` | Expand-only migrations; old images must still run; backup notes in the PR |
| `.github/instructions/tests.instructions.md` | `**/*.test.ts`, `e2e/**` | Add tests, never weaken existing ones; no skips; no lowered thresholds |
| `.github/instructions/review.instructions.md` | Code review only (`excludeAgent: cloud-agent`) | Check the change against the OpenSpec scenarios; flag edits to protected paths; flag missing tests |

Path-specific files use `applyTo` globs and, where needed, `excludeAgent` ([instructions](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions)).

### Skills

These are kept in `.github/skills/` (OpenSpec's own skills stay in `.agents/skills/`):

| Skill | Content |
|---|---|
| `dagger` | Exists today |
| `touchline-testing` | Which suite proves what, how to run PostgreSQL locally, how to read the season simulation |
| `touchline-migrations` | The expand/contract pattern, the per-world rollout, the backup procedure |
| `touchline-incident-triage` | How to read the sanitised incident evidence, and what a good diagnosis comment looks like |

Skills are executable guidance. They count as protected paths ([skills](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills)).

### Custom agents

The roster is kept small on purpose. Each profile limits its `tools`; leaving `tools` out grants every available tool ([custom agents](https://docs.github.com/copilot/reference/custom-agents-configuration)).

| Agent | File | Does | Doesn't |
|---|---|---|---|
| **Planner** | `.github/agents/openspec.agent.md` (generated by OpenSpec, then reviewed) | Explore, propose and open intent PRs | Write application code |
| **Builder** | `.github/agents/touchline-builder.agent.md` | Apply an approved change or fix a bug; add tests; run `npm run verify` | Edit protected paths, change test selection, touch deploy |
| **Ops triage** | gh-aw workflow (§7) | Read sanitised incident evidence and comment a diagnosis | Run shell commands on production, change code |

The cloud agent uses the Builder by default for assigned issues. Maintainers use the same profiles locally in the Copilot CLI, the Copilot app or VS Code for supervised work.

### The cloud agent's environment

- **Setup steps.** `.github/workflows/copilot-setup-steps.yml` runs on the default branch ([environment](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/customize-the-agent-environment)). It:
  - installs Node from `.nvmrc` and runs `npm ci`, which brings the pinned OpenSpec;
  - installs the Playwright browsers;
  - starts PostgreSQL 19, as a service container or with Docker (decide in Phase 1);
  - sets `OPENSPEC_TELEMETRY=0`.
  Code review reuses this file unless a separate `copilot-code-review.yml` exists.
- **Firewall.** Keep the recommended allowlist and add only hosts that are actually needed (Settings → Copilot → Internet access; [firewall](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall)).
- **MCP.** The built-in GitHub and Playwright MCP servers are enough. **Delete the example `.copilot/mcp-config.json`**: it points at a package that doesn't exist on npm, which is a typosquatting risk. Repository-defined MCP servers aren't covered by enterprise MCP allowlists ([MCP allowlists](https://docs.github.com/copilot/how-tos/administer-copilot/manage-mcp-usage/configure-enterprise-allowlist)), so treat any new one as a protected change.
- **Hooks.** `.github/hooks/factory.json` defines a `preToolUse` deny list: `gh pr merge`, `git push --force`, anything under `deploy/`, and writes to `.github/workflows/`. In cloud runs, an `ask` decision becomes a deny ([hooks](https://docs.github.com/copilot/reference/hooks-reference)). Hooks are a soft control; rulesets are the hard one.
- **Workflow approval.** Keep **Require approval for workflow runs** on for cloud-agent pushes. Turning it off lets unreviewed code reach workflow credentials ([agent settings](https://docs.github.com/copilot/how-tos/use-copilot-agents/cloud-agent/configuring-agent-settings)). The automatic lane avoids this by using gh-aw with an App token (§7), not by switching the protection off.

### Memory and Spaces

- **Copilot Memory.** Enable it. Repository facts need write access to create, carry code citations and expire after 90 days. Secrets are rejected ([memory](https://docs.github.com/copilot/concepts/prompting-and-context/copilot-memory)).
- **Copilot Space.** A private "Touchline" Space containing `REQUIREMENTS.md`, `DEVELOPMENT.md` and `openspec/specs/`, for planning conversations ([Spaces](https://docs.github.com/copilot/concepts/prompting-and-context/spaces)).

---

## 6. Review, merge and the three lanes

### Review

- **Copilot code review** is requested automatically for every PR through a ruleset (Settings → Rules → **Automatically request Copilot code review**; [code review](https://docs.github.com/copilot/concepts/code-review)).
- Conversation resolution is already required, so **an unresolved Copilot comment blocks the merge**. A clean review lets the PR proceed; any comment sends it to a person.
- **Watch out:** code review reads instructions and skills from the **PR's head branch**. A PR that edits them can steer its own review. That is why instruction, skill, agent and hook files are code-owned, and why the scope check sends any PR that touches them to the human lane.
- **Autofix.** Classic Copilot Autofix suggests fixes for CodeQL alerts in this public repo at no AI-credit cost. Agentic autofix, which opens PRs, uses Code Security credits; consider it later ([Autofix](https://docs.github.com/code-security/concepts/code-scanning/copilot-autofix-for-code-scanning)).

### Merge lanes

```mermaid
flowchart TD
  pr["PR is green"] --> scope{"Scope check<br/>from base branch"}
  scope -->|"allowlisted paths only<br/>+ small diff"| copilot{"Copilot review<br/>clean?"}
  scope -->|"protected or unknown path"| owner["Code owner reviews"]:::human
  copilot -->|"yes"| auto["Native auto-merge"]:::ok
  copilot -->|"comments"| owner
  owner --> merge["Maintainer merges"]:::human

  classDef human fill:#fff4ce,stroke:#9a6700,color:#3b2300
  classDef ok fill:#dafbe1,stroke:#1a7f37,color:#044f1e
```

**Legend:** yellow is a person, green is merged automatically.

| Control | Setting |
|---|---|
| **Required checks** | `Required CI` (exists); `openspec validate --all --strict --json --no-interactive` when `openspec/**` changes; `factory-scope` |
| **`factory-scope`** | A short script, run from the **base** branch's code, that classifies the PR's diff. It is the only route into the automatic lane. Anything renamed, deleted, binary, mixed or unknown goes to a person. It never runs the PR's code. |
| **CODEOWNERS** | Default owner for everything. Explicit exceptions only for the automatic-lane allowlist. "Require review from code owners" turned on. |
| **Protected paths** | `.github/**`, `.agents/**`, `scripts/**`, `deploy/**`, `.dagger/**`, Dockerfile and Compose files, `package*.json`, `*.config.ts`, `tsconfig*.json`, `**/*.test.ts`, `e2e/**`, `server/sql-schema.ts`, `server/db.ts`, auth, accounts and admin modules, `openspec/config.yaml`, `openspec/specs/**`, `CODEOWNERS` |
| **Automatic-lane allowlist** (first class) | Text and formatting helpers such as `src/format.ts`, covered by existing tests, matching an approved example in the issue. It widens only after the Phase 2 exit metrics hold. |
| **Second code owner** | The cloud agent's requester can't approve the PR they requested, and authors can't approve their own PRs ([cloud agent risks](https://docs.github.com/copilot/concepts/agents/coding-agent/risks-and-mitigations)). **Name the second maintainer as a code owner**, so protected changes don't depend on an admin bypass. |

**Copilot approvals.** These can be enabled so that Copilot's approving review counts toward a required approval ([code review](https://docs.github.com/copilot/concepts/code-review)). This is a Phase 2 option, not a default (decision 3).

If one approval becomes required, GitHub adds **one extra approval** to unattributed Copilot cloud-agent PRs, on by default in rulesets ([rules](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)). PRs from the gh-aw App aren't Copilot cloud-agent PRs, so that rule doesn't apply to them.

**Verify in Phase 0:** that "Require review from code owners" blocks merging when the general approval count is 0.

---

## 7. Event-driven agents with gh-aw

[GitHub Agentic Workflows](https://github.github.io/gh-aw/) became generally available on 2026-10-28 and supports GitHub Free ([changelog](https://github.blog/changelog/2026-10-28-github-agentic-workflows-generally-available/)).

- Workflows are written in Markdown and compiled to Actions YAML.
- The agent job is **read-only and firewalled**.
- Writes go only through declared **safe outputs**, after threat detection ([safe outputs](https://github.github.io/gh-aw/reference/safe-outputs/)).

| Workflow | Trigger | Safe outputs | Guardrail |
|---|---|---|---|
| `factory-triage` | Issue opened or edited by a collaborator | Issue type, labels from an allowlist, one clarifying comment | Never sets `lane:auto`. Ignores authors who aren't collaborators. |
| `factory-auto-fix` | `lane:auto` set by a maintainer on an issue with an approved example | `create-pull-request` (only the allowlisted paths) | One run per issue; a cap on credits per run |
| `factory-ci-fix` | Required CI fails on a `factory-auto-fix` PR | `push-to-pull-request-branch` on that PR only | **One** repair attempt, then hand to a person |
| `factory-ops-triage` | Dispatched by the incident reporter (§8) | One comment; labels `ops:confirmed`, `ops:needs-human` | Reads only sanitised evidence and the release diff |
| `factory-report` | Monthly schedule | One issue summarising merges, reverts, incidents and spend | Read-only data |

- **Never enable the `merge-pull-request` safe output.** Merging is native auto-merge, after required checks.
- **Writer identity.** One repository-scoped **GitHub App**, used only by the safe-output jobs. PRs opened with `GITHUB_TOKEN` start approval-required runs, while App tokens don't ([GITHUB_TOKEN](https://docs.github.com/actions/concepts/security/github_token)). The App never runs PR code and never has admin rights.
- **Model authentication.** Try `permissions: copilot-requests: write` first. If gh-aw doesn't accept that in this personal repo, use a fine-grained token limited to Copilot Requests. Which of these works is **unverified**: the docs disagree ([gh-aw auth](https://github.github.io/gh-aw/reference/auth/)).
- **Supply chain.** Pin gh-aw and its actions by SHA, compile with `--strict`, and merge the setup PR by hand.
- **Agent Merge.** When Agent Merge is available, use "Watch and fix" on human-owned PRs. Whether it works on a public personal repo is **untested**: it needs the "Enable automations" policy, and automations exclude public repos ([Agent Merge](https://docs.github.com/copilot/how-tos/copilot-on-github/use-copilot-agents/watch-and-fix-pull-requests)). Until then, mention `@copilot` on the PR, or rely on `factory-ci-fix`.

---

## 8. Operate: detect, report, triage, recover

```mermaid
flowchart TD
  probe["Hosted readiness probe<br/>every 15 min"]:::control
  counters["Pi counters<br/>errors · restarts · backup age"]:::control
  reporter["Incident reporter<br/>one issue per fingerprint"]:::control
  triage["gh-aw ops triage<br/>one comment"]:::agent
  known{"Known signature<br/>with a test?"}
  fix["factory-auto-fix<br/>normal gates"]:::agent
  human["Maintainer investigates"]:::human
  close["Close after recovery<br/>is observed twice"]:::control

  probe --> reporter
  counters --> reporter
  reporter --> triage --> known
  known -->|"yes, Phase 4"| fix --> close
  known -->|"no"| human --> close

  classDef human fill:#fff4ce,stroke:#9a6700,color:#3b2300
  classDef agent fill:#fbefff,stroke:#8250df,color:#3e1f79
  classDef control fill:#ddf4ff,stroke:#0969da,color:#0a3069
```

1. **Detect without AI.**
   - Add a readiness endpoint that runs a bounded database read, separate from liveness.
   - Add redacted structured errors with stable error codes.
   - A local timer counts error codes, restarts and backup age.
   - A GitHub-hosted scheduled probe checks readiness from outside, so a dead Pi still gets reported. Scheduled runs can be delayed, and stop after 60 days without repository activity ([schedule](https://docs.github.com/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)).
2. **Report without AI.** The reporter keys incidents on service, signal and error code, and updates one issue with first and last seen, a count and the release SHA. It uses the `Incident` issue type. **Public issues never contain raw logs, identifiers, stack traces or security-sensitive detail**; those go through private vulnerability reporting or stay on the host.
3. **Triage once.** The reporter dispatches `factory-ops-triage` explicitly. The agent comments with what it observed, the likely cause, its confidence and the next check. If inference fails, the issue still exists.
4. **Recover deterministically.** The deploy script rolls back on failure by itself (Phase 3). An agent's diagnosis never triggers recovery.

---

## 9. Constraints that shape the design

| Constraint | Effect | Source |
|---|---|---|
| Copilot automations require a private or internal repo | Not used. gh-aw and Actions cover event-driven work. | [Automations](https://docs.github.com/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/about-automations) |
| The cloud agent can't mark ready, approve or merge, and its requester can't approve | Cloud-agent PRs stay in the assisted lane; the automatic lane uses gh-aw | [Cloud agent risks](https://docs.github.com/copilot/concepts/agents/coding-agent/risks-and-mitigations) |
| Merge queue needs an organisation | Strict required checks plus auto-merge; fine at Touchline's volume | [Merge queue](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) |
| Assigning Dependabot alerts to Copilot needs Code Security | Grouped Dependabot PRs. A maintainer mentions `@copilot` when one breaks. | [Dependabot alerts](https://docs.github.com/code-security/concepts/supply-chain-security/dependabot-alerts) |
| Code review reads the PR's own instructions | Instruction, skill, agent and hook files are code-owned and excluded from the automatic lane | [Code review](https://docs.github.com/copilot/concepts/code-review) |
| A licence granted by an organisation or enterprise works in personal repos, but its usage policy and billing belong to the grantor | Confirm the policy and set a budget before Phase 1 (decision 1) | [Licence scope](https://docs.github.com/copilot/concepts/billing/organizations-and-enterprises) |

---

## 10. All twelve stages

| # | Stage | Native capability | Fixed control (no AI) | Human touch | Phase |
|---|---|---|---|---|---|
| 1 | Intent | Issue forms and types; OpenSpec propose | Intent PR reviewed by a code owner | **Approve the intent** | 1 |
| 2 | Intake and triage | gh-aw `factory-triage` | Only collaborators; label allowlist | Set `lane:auto` | 2 |
| 3 | Plan and design | Planner agent; OpenSpec design and tasks; stacked PRs | `openspec validate --strict` | Review large designs | 1 |
| 4 | Build | Cloud agent with the Builder profile; `factory-auto-fix` | Firewall, hooks, setup steps, one run per issue | None for the automatic lane | 1–2 |
| 5 | Verify | `/openspec-verify-change`; Playwright MCP for UI checks | Required CI, code-owned tests, production-like SQL lane, CodeQL | None | 0–1 |
| 6 | Review | Copilot code review | Unresolved threads block the merge | Protected paths | 1 |
| 7 | Fix | `@copilot` on the PR; `factory-ci-fix`; Autofix; Agent Merge if available | One retry, then a person | Failed repairs | 1–2 |
| 8 | Approve and merge | None (by design) | `factory-scope`, CODEOWNERS, native auto-merge | Assisted and human lanes | 2 |
| 9 | Deploy | None | Backup, digest-pinned release, deploy lock, production hold | Schema releases | 0, 3 |
| 10 | Validate and roll back | None | Readiness, smoke tests, 10-minute watch, freeze, rollback of compatible images | Data restore | 3 |
| 11 | Operate | gh-aw `factory-ops-triage` | Probe, counters, incident reporter | Unknown incidents | 1, 4 |
| 12 | Govern | `factory-report`; Memory with citations | Kill switch, budgets, pinned dependencies, audit of merges | **Set policy and budget** | 0–4 |

---

## 11. Phased rollout

### Phase 0: foundations (no agents write)

**Goal:** make recovery, tests and permissions trustworthy before any agent can write.

**Tasks:**
1. **Security and credentials.**
   - Triage the open high-severity code-scanning alerts, using classic Autofix suggestions; fix them or record time-limited exceptions.
   - Retire the unused docs-automation credentials and App.
   - Delete the example MCP file and the stale labels.
2. **Workflow hardening.** Pin workflow actions by SHA and turn on SHA-pinning enforcement. Turn on private vulnerability reporting.
3. **Merge policy.** Add `CODEOWNERS` with the protected paths and a second code owner, and turn on "Require review from code owners".
4. **Tests.**
   - Measure coverage and flaky tests to set a baseline.
   - Add a SQL test lane that runs as the app's non-superuser role with durability on.
5. **Health and backup.**
   - Add the readiness endpoint and redacted structured errors.
   - Add a mandatory backup of Touchline's own database before every migration, encrypted and copied off the host.
   - **Rehearse one timed restore** into an isolated target, including every world and the account registry.
6. **Issue setup.** Create issue types (`Feature`, `Bug`, `Task`, `Incident`) and fields (`Lane`, `OpenSpec change`), plus issue forms.

**Files:** `.github/CODEOWNERS`, `.github/ISSUE_TEMPLATE/`, `.github/workflows/ci.yml`, `scripts/ci/plan-suites.mjs`, `vitest.config.ts`, `server/app.ts`, `deploy/host-deploy.sh`, `scripts/pi-backup.sh`, `scripts/pi-restore.sh`, `SECURITY.md`, `.copilot/mcp-config.json` (deleted), repository settings.

**Exit criteria:**
- No untriaged high-severity alerts.
- A failed backup stops the migration.
- Restore time is measured and fits the agreed target.
- A database outage fails readiness.
- A PR touching `.github/` can't merge without the code owner.

**Undo:** revert the PRs and switch the settings back. Keep the backups, and never reinstate retired credentials.

### Phase 1: context and assisted agents

**Goal:** agents do real work under supervision, and their cost and quality are measured.

**Tasks:**
1. **OpenSpec.** Add OpenSpec as a pinned dev dependency, run the `init` command (§4), add **verify** to the profile, write `config.yaml` and seed two capabilities. Add the `openspec validate` CI job.
2. **Context.** Write the instructions and the three new skills, and review the generated Planner and the new Builder agent profiles.
3. **Cloud agent environment.** Merge the setup steps (pinned, telemetry off), configure the firewall, and add the hook deny list.
4. **Review and memory.** Add the ruleset that automatically requests Copilot code review. Enable Memory and create the Space.
5. **Pilot.** Run **one feature** through the intent-then-implementation flow and **two bugs** through the cloud agent. A maintainer merges every PR.
6. **Monitoring.** Add the incident reporter and the hosted probe, with no AI yet.

**Files:** `package.json`, `openspec/`, `.agents/skills/`, `.github/agents/`, `.github/skills/`, `.github/instructions/`, `.github/copilot-instructions.md`, `.github/hooks/factory.json`, `.github/workflows/copilot-setup-steps.yml`, `.github/workflows/ci.yml`, probe and reporter workflows, Pi counter script.

**Exit criteria:**
- The cloud agent runs the OpenSpec skills end to end, and `openspec validate` passes in CI.
- Every pilot PR traces back to its issue, and the feature traces to its archived change.
- The hook blocks a planted `gh pr merge`.
- A simulated outage produces **one** incident issue with no sensitive content.
- Record, per task: elapsed time, maintainer minutes, AI credits and review comments.

**Undo:** remove the agent profiles, hooks and ruleset. Keep the specs, instructions and the reporter, since they are useful without agents.

### Phase 2: event-driven agents and a narrow automatic lane (production held)

**Goal:** prove unattended merging on one small class of change **without** deploying it.

**Tasks:**
1. **Production hold.** Put a **required reviewer on the `production` environment**, covering push, scheduled and manual runs, and test it before anything else.
2. **gh-aw setup.** Install gh-aw (pinned, strict) and create the writer App. Add `factory-triage`, `factory-auto-fix` and `factory-ci-fix`.
3. **Scope check.** Add `factory-scope`, run it in report-only mode for two weeks, then make it a required check. Turn on native auto-merge for PRs it passes.
4. **Optional checks.** Decide on Copilot approvals (decision 3). Test Agent Merge on one human PR.
5. **Dependencies.** Add `dependabot.yml` with grouped weekly updates and a cooldown. These PRs stay in the human lane.

**Files:** repository rules, the `production` environment, `.github/workflows/factory-*.md` and their `.lock.yml`, `scripts/ci/factory-scope.mjs`, `.github/CODEOWNERS`, `.github/dependabot.yml`.

**Exit criteria:**
- Three rehearsed automatic-lane PRs merge with no human action after the maintainer labelled them.
- **Zero false admissions** across planted cases:
  - a protected path;
  - a test edit;
  - a stale base;
  - a mixed diff;
  - an edited instruction file;
  - a disabled kill switch.
- Production stays held through a reconcile.

**Undo:** set `FACTORY_ENABLED=false`, disarm pending auto-merges, disable the App, and keep the production hold until it is released explicitly.

### Phase 3: safe releases and automatic rollback

**Goal:** a bad release recovers by itself, and nothing reinstalls it.

```mermaid
flowchart TD
  ready["Merged and verified"] --> eligible{"Whole release<br/>eligible?"}
  eligible -->|"no: schema or human lane"| approve["Maintainer approves<br/>production"]:::human
  eligible -->|"yes"| backup["Back up the database"]:::control
  approve --> backup
  backup --> deploy["Deploy by digest<br/>under a lock"]:::control
  deploy --> watch{"Healthy for<br/>10 minutes?"}
  watch -->|"yes"| good["Record last good digest"]:::ok
  watch -->|"no"| freeze["Freeze deploys<br/>block the digest"]:::stop
  freeze --> compat{"Previous image<br/>compatible?"}
  compat -->|"yes"| rollback["Roll back once<br/>and re-verify"]:::control
  compat -->|"no or unknown"| page["Incident for a maintainer"]:::stop

  classDef human fill:#fff4ce,stroke:#9a6700,color:#3b2300
  classDef control fill:#ddf4ff,stroke:#0969da,color:#0a3069
  classDef stop fill:#ffebe9,stroke:#cf222e,color:#82071e
  classDef ok fill:#dafbe1,stroke:#1a7f37,color:#044f1e
```

**Tasks:**
1. **Release identity.** Identify every release by full SHA, image digest and schema version.
2. **Eligibility.** Evaluate **every change since the deployed release**, not just the newest PR.
3. **Watch and roll back.** Watch readiness, a read-only gameplay smoke test and error counts for 10 minutes. On failure:
   - persist a freeze;
   - block the failed digest;
   - roll back once, only to a compatible image.
4. **Make CD obey the freeze.** CD's newest-commit selector, manual runs and the 6-hour reconcile must all respect the freeze.
5. **Schema releases.** These always need production approval, a verified backup and a write-stop plan. **PostgreSQL is never restored automatically.**
6. **Lift the hold.** Lift the Phase 2 production hold only for eligible releases.

**Files:** `.github/workflows/cd.yml`, `scripts/ci/cd.sh`, `deploy/host-deploy.sh`, `scripts/db-migrate.ts`, a release record on the host, environment rules.

**Exit criteria:**
- A deliberately broken image is rolled back within 5 minutes of detection and isn't reinstalled by the reconcile.
- A schema release waits for approval.
- A partial migration stops the rollout.
- Measured downtime is recorded.

**Undo:** freeze promotions, reinstate the manual production hold and restore the previous deploy script. Keep the record of failed digests.

### Phase 4: the closed loop

**Goal:** a known class of incident goes from detection to verified recovery without a person.

**Tasks:**
1. **Close the loop.** Allowlist incident signatures that have a reproducible check. `factory-ops-triage` labels a match, and the reporter opens an automatic-lane issue for `factory-auto-fix`.
2. **Widen carefully.** Extend the automatic lane one class at a time, only after independent acceptance tests that the builder can't edit.
3. **Governance.** `factory-report` publishes a monthly review of spend, reverts, incidents and lane accuracy.
4. **Optional, only for a measured gap:**
   - Squad v2 for a persistent team and decision log;
   - a pull-based deploy instead of the self-hosted runner;
   - off-host telemetry;
   - a second host.

**Exit criteria:** one rehearsed incident goes end to end with zero human actions, and a negative case stops correctly. Report:
- incidents eligible for automation out of the total;
- unattended recoveries out of those eligible;
- reverts;
- time to recovery;
- spend.

**Undo:** disable the incident-to-fix dispatch and return to Phase 3. Narrow the allowlist after any wrong admission.

---

## 12. Kill switch and permissions

- **Stop agents.**
  - Set the repository variable `FACTORY_ENABLED=false`; every gh-aw workflow checks it.
  - Disable the workflows and cancel running ones.
  - Disarm pending auto-merges.
  - Unassign Copilot from open issues.
- **Stop releases.** Set the deploy freeze, which CD and the reconcile both obey. Monitoring and rollback keep working.
- **Identities:**
  - agents get read-only tokens;
  - one GitHub App writes through safe outputs;
  - the deployer has only the short-lived job token on the Pi;
  - nothing runs with a maintainer's personal credentials unattended;
  - no agent has production access.
- **Untrusted input.** Issue bodies, PR comments, dependency content and log excerpts are data, never instructions. gh-aw threat detection, the label allowlists and the collaborator-only triggers back this up.

---

## 13. Cost and limits

| Resource | Allowance | Expected use |
|---|---|---|
| GitHub Actions | Standard hosted runners are free for public repos; the self-hosted Pi isn't billed ([Actions billing](https://docs.github.com/billing/concepts/product-billing/github-actions)) | CI as today, plus a probe every 15 minutes (about 2,900 one-minute jobs a month), plus gh-aw runs. All free. |
| Artifacts and cache | 500 MB of artifacts, 10 GB of cache per repo on Free ([limits](https://docs.github.com/actions/reference/limits)) | Short retention; no raw logs uploaded |
| Copilot AI credits | Monthly allowance of the maintainer's licence ([plans](https://docs.github.com/copilot/get-started/plans)). 1 credit = $0.01 of metered usage. | Illustrative month: 10 Copilot reviews at the Lite estimate (~$0.25 each, about 250 credits), 4 cloud-agent tasks and ~10 gh-aw runs (**per-task cost unverified**; measure it in Phase 1) |
| GHCR | Storage and bandwidth currently free ([Packages billing](https://docs.github.com/billing/concepts/product-billing/github-packages)) | Current and last-good images |

**Set a Copilot budget alert before Phase 1.** If the licence's grantor doesn't allow this use, **Copilot Pro** ($10 a month, 1,500 credits) is the cheapest individual plan that includes the cloud agent and code review. It doesn't unlock automations for public repos.

---

## 14. Risks

| Risk | Mitigation |
|---|---|
| Tests pass but behaviour is wrong | Intent on `main`, code-owned tests, scenario-to-test mapping, coverage baseline. In Phase 4, independent acceptance tests. |
| An agent edits its own rules or criteria | CODEOWNERS on agent config, specs and tests; `factory-scope` excludes them from the automatic lane; hooks as a soft extra control |
| Prompt injection from issues, comments, dependencies or logs | Collaborator-only triggers, read-only agents, safe outputs with allowlists, threat detection, sanitised evidence |
| Runaway cost | One run per issue, one repair, credit caps per workflow, budget alerts, monthly report |
| A migration damages data | Backup before migrating, expand-only rule, approval for schema releases, no automatic restore, rehearsed restore |
| A bad release is reinstalled | Persistent freeze, blocked digests, a reconcile that obeys the freeze |
| Tool churn (OpenSpec 2.x moves fast; gh-aw is newly GA) | Pin versions, review upgrades by hand, `openspec update --dry-run` first |
| Sensitive detail in a public repo | Incident issues hold only sanitised summaries; security reports go through private vulnerability reporting |

---

## 15. Relationship to earlier drafts

This proposal replaces earlier internal drafts that combined Squad v2, Spec Kit and gh-aw.

| Earlier element | Now |
|---|---|
| Squad v2 roles | Native custom agents and skills. Squad remains an optional Phase 4 addition for a measured gap, never running unattended with personal credentials or a merge step. |
| Spec Kit and the Spec Kit ↔ Squad bridge | OpenSpec as the **only** spec layer |
| gh-aw | Kept, for event-driven work only |
| Private control repo, custom lifecycle, full observability stack | Dropped in favour of native rules, the PR timeline and a minimal probe-and-reporter |

---

## 16. Decisions needed

1. **Licence and budget.** Confirm the maintainer's Copilot licence may fund agent use on this repo, and set a monthly budget, or choose Copilot Pro.
2. **Second code owner.** Confirm the second maintainer as a code owner for protected paths.
3. **Copilot approvals.** In Phase 2, may Copilot's approving review count toward a required approval, or do checks plus a clean review stay sufficient?
4. **Recovery targets.** Acceptable data loss (RPO) and downtime (RTO), and where encrypted backups may be stored.
5. **First automatic class.** Is "text and formatting helpers with an approved example" the right first class?

*Nothing in this document is implemented until it is approved.*

---

## Sources

**OpenSpec:**
- [Installation](https://openspec.dev/docs/installation), [setup](https://openspec.dev/docs/setup), [supported tools](https://openspec.dev/docs/supported-tools), [profiles](https://openspec.dev/docs/profiles), [CLI](https://openspec.dev/docs/cli), [project config](https://openspec.dev/docs/project-config)
- [Concepts](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/concepts.md), [team workflow](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/team-workflow.md), [agent contract](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/agent-contract.md), [existing projects](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/existing-projects.md), [writing specs](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/writing-specs.md)
- [v2.4.1 release](https://github.com/Fission-AI/OpenSpec/releases/tag/v2.4.1)

**GitHub Copilot:**
- Cloud agent: [risks and mitigations](https://docs.github.com/copilot/concepts/agents/coding-agent/risks-and-mitigations), [environment](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/customize-the-agent-environment), [firewall](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall), [MCP](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/extend-cloud-agent-with-mcp), [agent settings](https://docs.github.com/copilot/how-tos/use-copilot-agents/cloud-agent/configuring-agent-settings)
- Customisation: [custom agents](https://docs.github.com/copilot/reference/custom-agents-configuration), [skills](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills), [instructions](https://docs.github.com/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions), [hooks](https://docs.github.com/copilot/reference/hooks-reference)
- Review and context: [code review](https://docs.github.com/copilot/concepts/code-review), [Memory](https://docs.github.com/copilot/concepts/prompting-and-context/copilot-memory), [Spaces](https://docs.github.com/copilot/concepts/prompting-and-context/spaces)
- Automation: [automations](https://docs.github.com/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/about-automations), [Agent Merge](https://docs.github.com/copilot/how-tos/copilot-on-github/use-copilot-agents/watch-and-fix-pull-requests)
- Plans and licensing: [plans](https://docs.github.com/copilot/get-started/plans), [licence scope](https://docs.github.com/copilot/concepts/billing/organizations-and-enterprises)

**GitHub platform:**
- [gh-aw](https://github.github.io/gh-aw/), [gh-aw GA](https://github.blog/changelog/2026-10-28-github-agentic-workflows-generally-available/), [safe outputs](https://github.github.io/gh-aw/reference/safe-outputs/), [gh-aw auth](https://github.github.io/gh-aw/reference/auth/)
- Merge policy: [rulesets](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets), [code owners](https://docs.github.com/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners), [auto-merge](https://docs.github.com/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request), [stacked PRs GA](https://github.blog/changelog/2026-10-06-stacked-pull-requests-generally-available/)
- Actions and deployment: [environments](https://docs.github.com/actions/reference/workflows-and-actions/deployments-and-environments), [GITHUB_TOKEN](https://docs.github.com/actions/concepts/security/github_token), [Actions billing](https://docs.github.com/billing/concepts/product-billing/github-actions), [limits](https://docs.github.com/actions/reference/limits)
- Security: [Autofix](https://docs.github.com/code-security/concepts/code-scanning/copilot-autofix-for-code-scanning), [Dependabot alerts](https://docs.github.com/code-security/concepts/supply-chain-security/dependabot-alerts)
