# Demoing TheLedger

A guide for showing this project to a reviewer, interviewer or recruiter: why it exists, what to show, and in what order. Setup details are in the [main README](README.md); this page assumes the stack can start on your machine.

## The short version (30 seconds)

> Insurance software looks like CRUD, but the expensive bugs are in the parts that aren't: a premium nobody can explain, a policy change that rewrites history, a claim paid twice because a request was retried, a nightly batch that charges customers twice when it's rerun. TheLedger is a policy and claims backend I built to get those parts right, and to prove it with tests that race requests against each other.

## Why this project exists

Every insurer's core system has to answer questions that a typical web app never faces. TheLedger is built around five of them.

| The problem | What usually goes wrong | What TheLedger does |
| --- | --- | --- |
| **"Why is my premium this much?"** | The price comes out of a black box, and nobody can tell which rate table was used once the product changes. | Every quote stores the exact product version it was rated against and a line-by-line breakdown (base rate, age, members, region, riders, tax). |
| **"What cover did I have on 3 March, and what did you think it was at the time?"** | Updates overwrite rows, so the history is gone and audits and disputes can't be answered. | Policies are **bitemporal**: each change appends a version with a *valid-time* range and a *recorded-at* time, so you can ask both questions. |
| **"I clicked Pay twice and got charged twice."** | Network retries and double clicks repeat side effects. | Every money-moving request takes an `Idempotency-Key`. A retry returns the stored answer with `Idempotent-Replayed: true`, and payouts are keyed by claim. |
| **"Can a fraud ring or one employee push a payout through?"** | Claims are approved by whoever clicks first, and shared bank accounts across "different" people go unnoticed. | Pure triage rules decide straight-through vs. manual. Approval limits and the four-eyes rule are enforced in a chain of responsibility. A fraud graph links holders who share a phone, bank account or device, and those identifiers are stored only as HMACs. |
| **"The renewal job crashed halfway. Can we rerun it?"** | Rerunning a batch charges people twice or skips some. | Renewals run as a partitioned Spring Batch job per business date. Rerunning the same date replays the first result, and a failed run restarts where it stopped. |

**Who it's for:** reviewers who want to see backend engineering beyond CRUD: concurrency, idempotency, temporal data, event-driven messaging (transactional outbox to Kafka), batch processing, security and architecture tests.

## What to have ready before the demo

Do this 15 minutes before; the first Docker build can take around 10 minutes.

1. Start Docker, then start the stack and wait for it to be healthy:
   ```bash
   ./scripts/up.sh
   ```
2. Run the scripted demo once:
   ```bash
   ./scripts/demo.sh
   ```
   Besides checking that everything works (it ends with `demo passed`), this publishes the **`health-demo`** product. It's a copy of the seeded health product with no waiting period. You need it for the web demo: the seeded products have 15 and 30 day waiting periods, so a claim on a freshly bought policy would never settle automatically.
3. Start the web app in a second terminal:
   ```bash
   cd frontend && npm install && npm run dev
   ```
4. Open these browser tabs:
   - Web app: http://127.0.0.1:5173
   - Mailpit (the inbox that catches every email the app sends): http://127.0.0.1:8942
   - This repository on GitHub, for the code tour.

Identities used below (there are no passwords; the mock identity provider issues a token for any name):

| Identity | Role | How it gets the role |
| --- | --- | --- |
| `manager@demo.example.test` | Manager | Bootstrapped at startup |
| `customer1@demo.example.test` | Customer | Any unknown identity is a customer |
| `assessor@demo.example.test` | Assessor | You assign it on the Staff page in step 1 below |

## Option A: the 5-minute terminal demo

Best when time is short or the audience is technical. Run `./scripts/demo.sh` and talk over each section of its output:

| Output section | What to say |
| --- | --- |
| `== auth` | No token gives 401, and roles come from the token's subject plus the staff table. |
| `== product` | A manager publishes a versioned product as JSON. A customer trying the same gets 403. |
| `== quote and bind` | The premium is printed with its breakdown steps. Then the **bind is sent twice with the same `Idempotency-Key`**, and the second answer is a replay, so the card is charged once. A stranger asking for the policy gets 404, not 403, so policy ids don't leak. |
| `== bitemporal endorsement` | The sum insured is raised **from tomorrow**. Three reads show cover after the change, cover today (unchanged), and *what the system believed before the change was recorded*. That last one is the audit question most systems can't answer. |
| `== claim` | The claim is filed, the bill is uploaded straight to object storage through a presigned URL, and the claim is triaged and settled automatically. The upload callback is then sent again, and the claim is still paid once. |
| `== emails` | Policy issued, changed and claim paid emails arrive: written to an outbox in the same transaction, relayed to Kafka, sent by a consumer that skips duplicates. Show them in Mailpit. |
| `== renewals` | The renewal job runs for the date the policy falls due. Running the same date again returns `replayed: true` and the policy is renewed exactly once. |
| `== metrics` | Business counters are exposed to Prometheus. |

## Option B: the 15-minute web demo

Best for a mixed audience: it tells a story with a customer, an assessor and a manager.

### 1. Manager sets up the team (1 min)

1. Sign in as `manager@demo.example.test`.
2. Open **Staff & roles** and add `assessor@demo.example.test` with the role **Assessor**.
3. Open **Products**, then `health-demo`. Point out the rating table and claim rules (straight-through limit, waiting period, fraud score thresholds), and say that products are versioned: publishing a change never alters existing quotes.

> Talking point: permissions are enforced by the API, not the UI. The web app only hides what you can't use.

### 2. Customer buys a policy (3 min)

1. Sign out and sign in as `customer1@demo.example.test`.
2. **New quote**, then choose `health-demo`. Fill in the holder, sum insured **₹5,00,000**, age 34, 2 members, region `TIER2`, and tick the `MATERNITY` rider.
3. On the quote page, show **How the premium was built**: each step and the running premium. "This is stored with the quote, so the price can be explained years later even if the rate table changes."
4. **Bind and pay**: type any payment token, such as `tok_visa_demo`, and leave autopay ticked (the renewal step uses it). The backend uses a test gateway: tokens starting with `tok_decline` are declined, which is a quick way to show that a failed payment issues no policy. Mention that the request carried an `Idempotency-Key`, so a double click replays instead of charging twice.
5. Open Mailpit: the "policy is active" email has arrived through Kafka.

### 3. Change the policy and travel in time (3 min)

1. Open the new policy and click **Endorse**. Raise the sum insured to **₹8,00,000**, effective **tomorrow**. The toast shows the pro-rata extra premium that was charged.
2. Show **Version history**: the old version wasn't overwritten; its recorded-until time was closed and new versions were appended.
3. Use **Look at cover on another date**:
   - *Valid at* = the day after tomorrow shows ₹8,00,000.
   - Keep that, and set *As recorded at* = a minute before you endorsed: it shows ₹5,00,000. "This is what we believed at that moment. Regulators and claim disputes ask exactly this."

> Talking point: endorsements also use `If-Match` with the policy version, so two staff editing at once can't silently overwrite each other (the loser gets 412).

### 4. A claim that pays itself (2 min)

1. **Claims**, then **File a claim** on the policy: coverage `HOSPITALISATION`, amount **₹12,000**, loss time now, attach any small PDF as the document.
2. The file goes straight to object storage. When the last document lands, the claim is triaged by pure rules and, since every rule passes, it is **settled straight through**. Show the **Timeline** and the triage result.
3. Mailpit now has a "claim paid" email.

### 5. A claim that needs people (4 min)

1. Still as the customer, file a second claim for **₹1,00,000** and upload the document.
2. It goes **to an assessor**. Show *Why it needs a person*: it's over the ₹25,000 straight-through limit, and there's a prior claim on the policy in the last 90 days.
3. Sign in as `assessor@demo.example.test`, open the claim, and under **Work this claim** assess ₹1,00,000 with **Recommend approval**.
4. Click **Approve ₹1,00,000**. It is **escalated**, not approved: the assessor's limit for health is ₹50,000, and above that the approver can't be the person who assessed it (four-eyes).
5. Sign in as the manager, open the claim, **Approve**, then **Settle**. Show **Sign-offs**, then the claim paid email.

> Talking point: the approval rules are a small chain of responsibility in plain Java with no framework, so they're unit-tested in isolation. Above the manager's limit (₹5,00,000), two *different* managers must sign, and an integration test races two sign-offs to prove the claim is still paid once.

### 6. Operations (2 min)

1. As the manager open **Reports**: claims by status, triage routes, straight-through rate, and counters from Prometheus.
2. Under **Run renewals**, pick the date the policy falls due (one year from today) and run it. Because autopay was on, the policy is renewed and charged at the current product rate. Run the same date again: it's a replay, not a second charge.

### Optional: a fraud ring

Have a second customer buy a policy, then both customers file claims listing the **same phone number** under *Parties involved*. The second claim is held for an assessor, and its fraud signals say it "shares a phone, bank account or device with 1 other holder(s)". Mention that phone numbers, bank accounts and devices are stored only as keyed HMACs, so the database never holds the raw values. Garages and hospitals are only weak signals, because a busy garage would otherwise link everyone.

## Option C: the code tour (for engineers)

Pick three or four, depending on what the reviewer cares about.

| Topic | Where to look | What to point out |
| --- | --- | --- |
| Architecture | [`ArchitectureTest.java`](src/test/java/com/theLedger/ArchitectureTest.java) | Hexagonal layout enforced by tests: domain code can't import Spring, JDBC, Kafka or S3. |
| Pure business rules | [`Triage.java`](src/main/java/com/theLedger/claim/domain/Triage.java) | One pure function: same facts, same answer, and every failed rule becomes a human-readable reason. |
| Approval policy | [`ApprovalChain.java`](src/main/java/com/theLedger/claim/domain/ApprovalChain.java) | Chain of responsibility: the order of the links *is* the policy (no double sign-off, four-eyes, limits, dual control). |
| Rating | [`RatingEngine.java`](src/main/java/com/theLedger/product/domain/rating/RatingEngine.java), [`Steps.java`](src/main/java/com/theLedger/product/domain/rating/Steps.java) | Each step records a breakdown line; money uses `BigDecimal` and banker's rounding. |
| Idempotency | [`IdempotencyService.java`](src/main/java/com/theLedger/idempotency/application/IdempotencyService.java) | Same key and same request replays. Same key with a different request is rejected. A key whose request is still running is refused until it finishes. |
| Bitemporal data | [`PolicyService.java`](src/main/java/com/theLedger/policy/application/PolicyService.java), [`BitemporalIT.java`](src/test/java/com/theLedger/policy/BitemporalIT.java) | Valid time vs. recorded time, optimistic locking with 412, and pro-rata charges and refunds. |
| Fraud graph | [`FraudGraph.java`](src/main/java/com/theLedger/fraud/domain/FraudGraph.java), [`PartyHasher.java`](src/main/java/com/theLedger/fraud/application/PartyHasher.java) | Union-find over hashed identifiers, with hubs weighted separately. |
| Reliable events | [`OutboxRelay.java`](src/main/java/com/theLedger/outbox/adapter/OutboxRelay.java), [`NotificationListener.java`](src/main/java/com/theLedger/notification/adapter/NotificationListener.java) | Transactional outbox to Kafka, with a processed-event table on the consumer side. |
| Batch | [`RenewalJobConfig.java`](src/main/java/com/theLedger/renewal/adapter/RenewalJobConfig.java) | Partitioned Spring Batch job (lapse, renew, remind), restartable, one run per business date. |
| Concurrency tests | [`PolicyConcurrencyIT.java`](src/test/java/com/theLedger/policy/PolicyConcurrencyIT.java), [`ClaimIT.java`](src/test/java/com/theLedger/claim/ClaimIT.java) | Real PostgreSQL, Kafka and S3 via Testcontainers, with requests deliberately raced against each other. |

Mention the numbers: 43 unit and architecture tests and 29 integration tests, run in CI along with an image vulnerability scan, a full Docker Compose smoke test (the same `demo.sh`) and a frontend lint and build.

## Questions you're likely to get

**Why not just use a `status` column and update rows?**
Because insurance needs history you can query. An update destroys "what did we believe on date X". Append-only versions make audits, back-dated changes and disputes answerable, at the cost of more complex queries (indexes on both time ranges keep reads in single-digit milliseconds locally; see the Numbers section of the README).

**Why an outbox instead of publishing to Kafka directly?**
Writing to the database and publishing to Kafka can't be one transaction. If the app crashes between the two, you either lose the event or send one for a change that was rolled back. The outbox row commits with the change, and a relay publishes it afterwards.

**Why HMAC the phone numbers instead of encrypting them?**
The fraud graph only needs equality ("do these two claims share a phone?"), not the original value. A keyed hash supports matching without the database ever holding the raw identifier, and the key lives outside the database.

**Is this production-ready?**
No, and the README says so. The [Limitations](README.md#limitations) section lists what I'd change: an in-memory rate limiter and fraud graph per instance, renewals run on the request thread, a fake payment gateway, and at-least-once emails. Being explicit about trade-offs was part of the exercise.

**What would you do next?**
Move the rate limiter to Redis, run renewals asynchronously with polling, add a retry job for failed refunds, update the fraud graph from events instead of periodic rebuilds, and replace the mock identity provider with authorization code + PKCE.

## Resetting between demos

`demo.sh` can be rerun at any time; it uses fresh identities each run. For a completely clean slate:

> **This permanently deletes all local data** (policies, claims, payments, uploaded documents).

```bash
docker compose --env-file ~/.config/theLedger/compose.env down -v
```
```bash
./scripts/up.sh && ./scripts/demo.sh
```
