# Deploying this for more than one person

This version is a local, single-user tool and is not safe to expose as-is. Every item below is work that does not
exist today.

## Identity and tenancy

- **Authentication and sessions.** There is no login. Every request is trusted.
- **Tenancy in the data model.** Every table would need an owner or organisation column, and every query a tenancy
  predicate. Today a project id is enough to read anything.
- **Authorisation.** Who may accept a decision, accept a version, remove evidence or start a run are different
  permissions, and the decision layer only means something if "only you can accept" becomes "only an authorised person
  can accept", recorded as a named actor rather than the literal string `user`.

## Secrets and provider usage

- The API key is read from the environment by one process. Multi-user means per-tenant keys or a shared key with
  per-tenant budgets, rate limits and a spend ceiling enforced before a run starts, not after.
- Runs are unbounded in cost today beyond the context budget and `max_tokens`. A hosted version needs a per-tenant
  quota, a queue, and a way to stop a run that is spending.

## Data protection

- Evidence is whatever a user pastes — plausibly contracts, customer notes or source code. Hosting it means
  encryption at rest, a retention policy, export and deletion, and a data processing agreement.
- The provider sees evidence content. That needs to be disclosed, and controlled per tenant.
- Content hashes are stored for staleness detection. The content itself is stored in full, so there is no
  privacy-preserving mode today.

## Operational

- **SQLite with a single writer** suits one process. Several app instances need Postgres, and the migration runner
  would need to handle concurrent startup.
- **Runs are tracked in memory.** A restart marks them interrupted; a second instance would not know about the first
  instance's runs. Hosted, this becomes a job queue with leases and idempotent stage execution.
- No metrics, structured logs, tracing or alerting. Today the run record is the log.
- Uploads are parsed in the browser and posted as JSON with a 12 MB limit. A hosted version needs real upload limits,
  type checking, virus scanning and streaming.

## Product questions that change the design

- **Does a team share a project record?** Then decisions need review requests, not just acceptance, and the history
  needs an actor per event.
- **Does staleness notify?** Right now a version is marked needs review and waits to be noticed. For a team, that is a
  notification with an owner.
- **Is the evidence shared or personal?** A shared project with per-user evidence visibility would change snapshots:
  a run's snapshot would have to record what the runner could see.

None of this is hard in isolation. It is listed because a portfolio piece that claims to be production-ready without
it would be exactly the kind of unsupported claim this tool is built to flag.
