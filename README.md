# TheLedger

An insurance policy and claims backend I built to practise the parts of insurance software that are easy to get wrong: rating that can be explained line by line, policies whose history you can query as of any date, claims that pay out exactly once, and renewal batches that can be rerun safely.

Java 21, Spring Boot 3.5, PostgreSQL, Kafka, S3-compatible object storage, Spring Batch. All data in this repo is synthetic; every email address ends in `example.test`.

**Showing this project to someone?** [DEMO.md](DEMO.md) explains the problem it solves and gives a step-by-step demo script (terminal, web app and code tour).

## Live demo

**<https://20-204-17-83.sslip.io>**: sign in with one click as the manager (`manager@demo.example.test`) or as a customer. There are no passwords; it's a mock identity provider and all data is synthetic.

The demo runs on a VM that is stopped outside demos to save credit (it also shuts down every night at 23:00 IST), so the link may not answer. If it doesn't, run it locally (below) or ask me to start it.

| | Where it runs |
|---|---|
| Host | Azure for Students, one `Standard_B2als_v2` VM (2 vCPU, 4 GiB), Ubuntu 24.04, Central India |
| Backend | The same Docker Compose stack as locally: API, PostgreSQL, Kafka, RustFS, mock OAuth, Mailpit |
| Frontend | Built with Vite and served by [Caddy](deploy/Caddyfile), which also proxies `/v1`, `/oauth` and `/s3` |
| HTTPS | Let's Encrypt certificate from Caddy, on a free `sslip.io` hostname |
| Exposure | Only ports 80 and 443 are public; every other service listens on `127.0.0.1` |

[DEPLOY.md](DEPLOY.md) has the step-by-step setup, why a VM rather than a free PaaS tier, and how to redeploy.

## What it does

- **Products and rating.** Managers publish versioned products (health and motor) as JSON: coverages, riders, a rating table and claim rules. A quote stores the product version it was rated against plus a step-by-step premium breakdown (for health: `base`, `age`, `members`, `region`, riders, `tax`; motor uses engine size, fuel, vehicle age and a no-claim bonus), so a quote can always be re-explained later.
- **Bind and pay.** Binding a quote charges a (fake) payment gateway and issues the policy in one request, guarded by an `Idempotency-Key`. A retried bind returns the stored response with `Idempotent-Replayed: true` and never charges twice. Receipts and a policy schedule are rendered as PDFs.
- **Bitemporal policies.** Every endorsement appends a new version with a valid-time range and a recorded-at time. `GET /v1/policies/{id}?validAt=…&asOf=…` answers both "what cover applies on this date" and "what did we believe on that date". Endorsements charge or refund the pro-rata premium difference and use `If-Match` for optimistic concurrency (412 on a stale version).
- **Claims.** FNOL returns presigned S3 upload URLs for the documents the claim needs. When the last document is uploaded the claim is triaged by pure rules (waiting period, report delay, straight-through limit, coverage limit and deductible, prior claims, document count, fraud score). Claims that pass everything settle straight through; the rest go to an assessor, amounts over an assessor's authority need a manager's sign-off, and amounts over a manager's authority need two different managers. Payouts are keyed by claim, so a settlement can't be paid twice.
- **Fraud signals.** Party details on a claim (phone, bank account, device, garage, hospital) are stored only as HMACs. A union-find graph links holders who share a personal identifier; a shared garage or hospital is only a weak, weighted signal. The score and its reasons feed triage.
- **Renewals.** A partitioned Spring Batch job per business date lapses unpaid policies past grace, renews autopay policies at the current product version's rate, marks the rest payment-due, and sends reminders. Running the same date twice returns the first run (`replayed: true`).
- **Events and email.** State changes go into a transactional outbox, are relayed to Kafka, and a consumer sends emails (issued, changed, claim paid, renewed, reminders) with a processed-event table to skip duplicates.
- **Access.** OAuth2 resource server (JWT). Customers see only their own policies and claims (404 otherwise); agents, assessors and managers are assigned through `/v1/staff`. Quotes are rate limited per subject.

## Layout

Each module (`product`, `quote`, `policy`, `payment`, `claim`, `document`, `fraud`, `renewal`, `notification`, `outbox`, `idempotency`, `staff`) is split into `application` and `adapter` packages, plus a `domain` package for the modules with business rules of their own (`product`, `quote`, `policy`, `payment`, `claim`, `fraud`). ArchUnit tests keep the domain free of Spring, JDBC and other frameworks, and keep application services away from adapters and infrastructure (S3, Kafka, JDBC, PDF, Batch), so they only talk to ports.

## Run it locally (Linux, Docker Compose)

The stack is six containers: the API (`app`), PostgreSQL (`db`), Kafka (`kafka`), RustFS object storage (`s3`), Mailpit (`mailpit`) and a mock OAuth server (`oauth`). The compose stack serves the JSON API only; the optional web app in `frontend/` runs separately (see [Web frontend](#web-frontend)).

### 1. Prerequisites

- Docker Engine with the Compose v2 plugin (`docker compose version` should print v2 or later). Your user must be able to run `docker` without `sudo`, or run every command below with `sudo`.
- `git`, `curl`, `jq` and `openssl`.
- About 4 GB of free RAM and ports 8940–8943 free on 127.0.0.1.

### 2. Clone the repository

```bash
git clone https://github.com/Anxhul10/theLedger.git
```
```bash
cd theLedger
```

### 3. Environment variables

You don't need to create a `.env` file. On its first run `./scripts/up.sh` writes four random secrets (database password, object storage keys, the HMAC key for fraud signals) to `~/.config/theLedger/compose.env` with mode 600, outside the repository. Later runs reuse that file.

Every `docker compose` command needs that file, because `compose.yaml` refuses to run without the secrets. Set this in each new terminal:

```bash
export ENV_FILE=~/.config/theLedger/compose.env
```

Optional settings can be added to the same file, one `NAME=value` per line, and take effect on the next `./scripts/up.sh`:

| Variable | Default | What it does |
| --- | --- | --- |
| `theLedger_BOOTSTRAP_MANAGERS` | `manager@demo.example.test` | Token subjects made managers at startup |
| `theLedger_QUOTES_PER_MINUTE`, `theLedger_QUOTES_BURST` | `30`, `10` | Quote rate limit per caller |

To keep the secrets somewhere else, set `theLedger_ENV_FILE=/path/to/file` before running `./scripts/up.sh`, and use that path as `ENV_FILE`.

### 4. Build and start

```bash
./scripts/up.sh
```

This builds the `theledger:local` image if it doesn't exist, starts all six containers, and waits until they are healthy (up to 300 seconds; for a slow machine use `WAIT=600 ./scripts/up.sh`). The first build downloads every Maven dependency and can take around 10 minutes.

`docker compose up` does not rebuild an image that already exists. After changing the code, rebuild and restart with:

```bash
./scripts/up.sh --build
```

### 5. Check that everything is healthy

```bash
docker compose --env-file "$ENV_FILE" ps
```

Every service should show `Up`, and all except `oauth` (which has no health check) should also show `(healthy)`. Then ask the API itself:

```bash
curl -s http://127.0.0.1:8940/actuator/health/readiness
```

It should print `{"status":"UP"}`. For a full walk-through with assertions, run `./scripts/demo.sh` (it ends with `demo passed`).

### 6. Local URLs and ports

Everything is bound to 127.0.0.1, so it is reachable only from this machine. PostgreSQL and Kafka are not published to the host.

| Service | URL | Notes |
| --- | --- | --- |
| API | http://127.0.0.1:8940 | `/v1/...` needs a bearer token; `/actuator/health` and `/actuator/prometheus` are open |
| Mock OAuth server | http://127.0.0.1:8941 | Issues demo tokens; any `client_id` becomes the token subject |
| Mailpit inbox | http://127.0.0.1:8942 | Web UI showing every email the app sends |
| Object storage (S3 API) | http://127.0.0.1:8943 | Target of presigned upload and download links; not a web page |

To call the API, get a token for the bootstrapped manager and use it. The `Host: oauth:8080` header is required: the app only accepts tokens whose issuer is its in-network name `http://oauth:8080/theLedger`.

```bash
TOKEN=$(curl -sf -H "Host: oauth:8080" -d grant_type=client_credentials -d client_id=manager@demo.example.test -d client_secret=unused -d scope=theLedger http://127.0.0.1:8941/theLedger/token | jq -r .access_token)
```
```bash
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8940/v1/me
```

The second command prints the subject and `"role":"MANAGER"`. Any other `client_id` gives you a customer. `scripts/lib.sh` has more helpers.

### 7. Logs, stopping and restarting

Follow the API's logs (Ctrl+C to stop following); leave off `app` to see every service:

```bash
docker compose --env-file "$ENV_FILE" logs -f app
```

Stop the containers and keep them:

```bash
docker compose --env-file "$ENV_FILE" stop
```

Start them again (also brings back anything that is missing):

```bash
./scripts/up.sh
```

Restart only the API:

```bash
docker compose --env-file "$ENV_FILE" restart app
```

Remove the containers and network. Your data stays in Docker volumes and comes back on the next `./scripts/up.sh`:

```bash
docker compose --env-file "$ENV_FILE" down
```

Containers use `restart: unless-stopped`, so a running stack comes back after a crash or reboot; a stack you stopped stays stopped.

### 8. Reset everything

> **Warning: this permanently deletes all local data**: the database (policies, claims, payments, staff), Kafka's events, and every uploaded document. It cannot be undone.

```bash
docker compose --env-file "$ENV_FILE" down -v
```

Then start fresh with `./scripts/up.sh`. Keep `compose.env` unless you also ran `down -v`: the database password is fixed when its volume is first created, so new secrets with an old volume will not work.

### 9. Troubleshooting

- **`required variable theLedger_... is missing a value`**: the `docker compose` command was run without `--env-file "$ENV_FILE"`, or `ENV_FILE` isn't set in this terminal.
- **`permission denied ... docker.sock`**: your user can't reach Docker. Add it to the `docker` group (`sudo usermod -aG docker $USER`, then log out and in) or use `sudo`.
- **`address already in use` / port is already allocated**: something else uses 8940–8943. Find it with `ss -ltnp | grep 894` and stop it.
- **`up.sh` times out or `app` is `unhealthy`**: read `docker compose --env-file "$ENV_FILE" logs app`. On a slow machine retry with `WAIT=600 ./scripts/up.sh`. Containers killed with exit code 137 usually mean the machine ran out of memory.
- **`password authentication failed for user "theLedger"`** in the app logs: `compose.env` was recreated while the old database volume was kept. Restore the old file, or reset with `down -v` (deletes all data, see step 8).
- **Code changes don't show up**: the old image is still in use; run `./scripts/up.sh --build`.
- **API returns 401 with a token**: the token was requested without `-H "Host: oauth:8080"`, so its issuer doesn't match. Tokens also expire; fetch a new one.
- **`repository name must be lowercase`**: you are on an old checkout that tagged the image `theLedger:local`. Pull the latest code.

### Demo and benchmark

```bash
./scripts/demo.sh
```
```bash
./scripts/bench.sh
```

`bench.sh` prints rough local numbers (`POLICIES=200 QUERIES=300` by default). The demo publishes a `health-demo` product with no waiting period, because the seeded products have 15 and 30 day waiting periods and a freshly bound policy could never settle straight through. It then quotes and binds, replays the bind, endorses the sum insured from tomorrow and reads it back across valid and recorded time, files a claim, uploads its bill to object storage, sees it settle, checks the emails in Mailpit, and runs renewals for the date the new policy falls due.

## Web frontend

`frontend/` is a separate React + TypeScript app (Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query). It uses only the existing API endpoints and holds no business data of its own; every permission is still checked by the API.

### Run it

Needs Node.js 20.19+ or 22.12+ (for Vite) and the compose stack running (`./scripts/up.sh`).

```bash
cd frontend
```
```bash
npm install
```
```bash
npm run dev
```

Open http://127.0.0.1:5173. Docker Compose needs no changes: the Vite dev server forwards requests to the published ports, because the API has no CORS configuration and the object store sends no CORS headers.

| Browser path | Forwarded to | Why |
| --- | --- | --- |
| `/v1`, `/actuator` | `http://127.0.0.1:8940` | The API |
| `/oauth/...` | `http://127.0.0.1:8941/...` with `Host: oauth:8080` | Tokens must carry the issuer the API accepts |
| `/s3/...` | `http://127.0.0.1:8943/...` | Presigned claim-document uploads; path, query and host are kept, so the signature stays valid |

Point it at other ports with `THELEDGER_API`, `THELEDGER_OAUTH` or `THELEDGER_STORAGE`, e.g. `THELEDGER_API=http://127.0.0.1:9000 npm run dev`. Other scripts: `npm run build` (type-check and production build into `frontend/dist`), `npm run lint`.

### Signing in

The login screen asks for an identity, or offers one-click buttons for the manager and a demo customer, and gets a token from the mock OAuth server (client-credentials grant, `client_id` = identity, no password or secret). The app shows whatever role `/v1/me` reports: `manager@demo.example.test` is a manager by default, and any other identity is a customer until a manager assigns a staff role on the Staff page. The token is kept in `sessionStorage` and dropped when it expires or the API answers 401. This sign-in only suits the local mock identity provider; a real deployment needs an authorization-code + PKCE login against a real identity provider.

### Pages

| Page | Backed by |
| --- | --- |
| Dashboard | `/v1/policies`, `/v1/claims`, payments per policy, `/v1/products` |
| Policies, policy detail | `/v1/policies`, `/v1/policies/{id}?validAt=&asOf=` (cover as of any date), `/history`, `/endorsements` (with `If-Match`), `/payments`, `/renewals`, `/schedule` |
| New quote, quote | `/v1/products/{id}` (the form is generated from the rating table), `/v1/quotes`, `/v1/quotes/{id}/bind` |
| Claims, file a claim, claim detail | `/v1/claims`, FNOL with presigned uploads, triage, assess, approve, settle |
| Products | `/v1/products`, product versions; managers can publish a new version |
| Payments & receipts | Payments per policy, `/v1/payments/{id}/receipt` (PDF) |
| Documents | Policy schedules, receipts, claim documents |
| Reports (assessors, managers) | Claims analytics from `/v1/claims`, counters from `/actuator/prometheus`, `/v1/renewals/run` (managers) |
| Staff & roles (managers) | `/v1/staff` |

Writes send an `Idempotency-Key`, so a double click replays instead of repeating a charge.

### What the API doesn't offer, so the app doesn't show it

- **Invoices.** The API issues receipts after payment, not invoices; the app has Payments & receipts instead.
- **Organisation-wide policy or payment lists.** `/v1/policies` returns only policies the caller holds or sold, and payments are listed per policy. Customers and agents see their newest 200 policies; assessors and managers open other policies by id or from a claim.
- **Quote list and renewal-run history.** Quotes can only be fetched by id, and past renewal runs only by running the same date again (which replays it).
- **All-time reporting.** Claim lists are capped at the newest 200, so the reports describe that sample; Prometheus counters reset when the API restarts.
- **Customer accounts.** Users live in the identity provider; the API only manages staff roles.
- **Adding documents after filing.** A claim's documents are declared when it is filed; failed uploads can be retried from the claim.

## Tests

```bash
mvn verify
```

43 unit and architecture tests and 29 integration tests. CI runs them, then builds and scans the Docker image, smoke-tests the Compose stack with `demo.sh` and `bench.sh`, and lints and builds the frontend. The integration tests use Testcontainers (PostgreSQL, Kafka, the S3 server, Mailpit, a mock OAuth server) and cover concurrent binds and endorsements on one policy, idempotent replays and conflicting reuse of a key, double settlement attempts, renewal reruns and partitions, the outbox relay, duplicate Kafka deliveries, access rules and the rate limiter.

## Numbers

From `bench.sh` on one shared development box against the compose stack (one app instance, fake payment gateway):

| What | Result |
| --- | --- |
| Coverage-as-of reads (`GET /v1/policies/{id}?validAt=`), 300 sequential requests | p50 3.03 ms, p95 4.20 ms, p99 6.10 ms (client side, includes curl) |
| Bind 200 policies sequentially (token + quote + bind each) | 11.1 s |
| One renewal run over 200 due policies | 200 renewed in 294 ms |

These are small runs on a machine shared with other work. Treat them as a sanity check, not capacity figures. I haven't measured a straight-through rate: with synthetic claims it only reflects how I chose the test mix.

## Limitations

Things I know about and haven't fixed:

- The quote rate limiter is in memory, so each instance has its own budget.
- The endorsement refund is issued after the endorsement commits. If the refund call fails, the endorsement stands and the refund has to be retried by hand; there is no retry job.
- The fake payment gateway keeps its idempotency memo in memory; a real gateway would hold that state.
- The fraud graph is held in memory per instance. Each instance adds its own claims straight away, but claims taken by other instances only arrive with the next rebuild from the database (every 10 minutes by default), so with several instances a brand-new shared party can be missed until then.
- Replaying an FNOL returns the original upload URLs, which may have expired; clients should request fresh ones from `/documents/{id}/upload-url`.
- Replaying an approval that escalated to a manager returns 200 rather than the original 202.
- `POST /v1/renewals/run` runs the job on the request thread. Fine for a demo; a real deployment would launch it asynchronously and poll.
- Renewal re-rates with the inputs captured at bind or last endorsement; ages aren't advanced a year.
- Emails are sent at least once. The duplicate check and the send share a transaction, but a crash after the SMTP send and before commit sends the mail again.
- Event payloads carry ids rather than contact details, and the notification consumer looks the contact up when it sends. An email therefore goes to the holder's current address, not the one at the time of the event.
- The image scan ignores seven CVEs that have no fix on the versions this app uses (Spring Framework 6.2.x and kafka-clients 3.9.x; the fixes are in Spring Framework 7.0 and kafka-clients 4.2). Each one needs something the app doesn't have: XSLT views, SSE, WebFlux on Jetty, data binding of request parameters onto objects, or a Kafka broker running in the app's process. [`.trivyignore`](.trivyignore) gives the reason for each; moving to Spring Boot 4 would clear them all.