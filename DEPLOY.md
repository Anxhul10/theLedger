# Deploying TheLedger for free (Azure for Students)

This is how the [live demo](README.md#live-demo) runs: one small Linux VM runs the whole Docker Compose stack,
and Caddy in front of it serves the web app over HTTPS. It costs nothing out of pocket. Azure for Students
gives US$100 of credit a year with no credit card, and the VM uses about $18 of it a month if left on all the
time, much less if you stop it between demos.

> This is a demo deployment. The token server is a mock, so **anyone can sign in as anyone, including the
> manager**. Use synthetic data only.

## Why a VM, and not Render, Railway or Vercel

The backend is six programs that run together: the Spring Boot app, PostgreSQL, Kafka, S3-compatible
storage (RustFS), a mock OAuth server and Mailpit. Together they need about 3 GB of RAM, and all of them
must stay awake.

| | Free PaaS tiers (Render and similar) | One VM |
|---|---|---|
| Memory | 512 MB per service | 4 GB for everything |
| Sleeping | Sleeps after ~15 min idle, about a minute to wake | Always on while running |
| Kafka | Not offered; free hosted Kafka is being shut down | Runs in Compose |
| Disk for uploads | None on the free plan | 30 GB |
| Database | Free Postgres expires after 30 days | Persistent volume |

Vercel can host only the frontend. It can't run Java, Kafka or Postgres, and the backend has no CORS, so one
machine serving both is simpler.

## What gets deployed

| Setting | Value |
|---|---|
| Cloud | Azure, subscription "Azure for Students" |
| Region | Central India |
| VM size | `Standard_B2als_v2`: 2 vCPU, 4 GiB RAM (about $0.025/hour) |
| OS | Ubuntu Server 24.04 LTS, x64 |
| Disk | 30 GiB Standard SSD (`StandardSSD_LRS`) plus a 4 GB swap file |
| Open ports | 80 and 443 to everyone; 22 (SSH) restricted to your own IP |
| Runtime | Docker Engine and Compose, started by [`scripts/up.sh`](scripts/up.sh) |
| Web server | [Caddy 2](deploy/Caddyfile) in Docker: serves `frontend/dist`, proxies the API, gets a Let's Encrypt certificate |
| Hostname | `<ip-with-dashes>.sslip.io`, a free DNS name that points at the IP; no domain needed |
| Shutdown | Azure auto-shutdown every night at 23:00 IST |

Only Caddy is reachable from the internet. Postgres, Kafka, the API port, object storage, Mailpit and the
token server stay bound to `127.0.0.1` on the VM, as [`compose.yaml`](compose.yaml) sets them.

```
browser ──HTTPS──▶ Caddy :443 ─┬─ /            → frontend/dist (static files)
                               ├─ /v1, /actuator → API        127.0.0.1:8940
                               ├─ /oauth        → token server 127.0.0.1:8941
                               └─ /s3           → object store 127.0.0.1:8943 (presigned uploads)
```

Caddy does what the Vite dev proxy does locally (see [`frontend/vite.config.ts`](frontend/vite.config.ts)).
On `/oauth` it sends `Host: oauth:8080` and `X-Forwarded-Proto: http`, because the API only accepts tokens
whose issuer is exactly `http://oauth:8080/theLedger`, and the mock server builds the issuer from those
headers. Without the scheme override, tokens fetched over HTTPS get an `https://` issuer and every API call
answers 401.

## 1. Get the credit

1. Go to <https://azure.microsoft.com/free/students> and sign up with your college email (18+). No card.
2. In the portal open **Subscriptions** and check that it says **Azure for Students**. If it says Free Trial
   or Pay-As-You-Go, a card may be attached; stop and check before going on.
3. Optional: **Cost Management → Budgets → Add**, for example $20 with an email alert.

## 2. Create the VM

Portal → **Virtual machines → Create → Azure virtual machine**. If the new "preview" form is confusing, the
link at its top opens the classic one.

**Basics**
- Resource group: new, for example `theledger-0`
- Name: for example `theledger-0vm`
- Region: Central India, or any region that offers the size below
- Image: **Ubuntu Server 24.04 LTS - x64 Gen2**
- Size: **Standard_B2als_v2** (4 GiB). Alternatives: B2s (4 GiB) or B2as_v2 (8 GiB).
  **The portal often preselects `B2ats_v2` or `B1s`. Those have 1 GiB and won't run this stack.**
- Authentication: **SSH public key**, username `azureuser`, generate a new key pair named `theledger_key`
- Public inbound ports: **SSH (22), HTTP (80), HTTPS (443)**

**Disks**
- OS disk type: **Standard SSD**. The default may be Premium SSD, which costs about twice as much, and
  disks are billed even while the VM is stopped.
- Delete with VM: ticked. No data disks.

**Networking**: defaults, with a new public IP. Ticking "Delete public IP and NIC when VM is deleted" is a good idea.

**Review + create**: check the size, disk type and ports, then **Create**. Click **Download private key and
create resource** and keep `theledger_key.pem`; it can't be downloaded again.

The "authorize Microsoft to bill my current payment method" text appears on every VM. On Azure for Students
the payment method is the credit; when it runs out, resources are switched off, not charged.

## 3. Right after it's created

- **Auto-shutdown**: VM → **Operations → Auto-shutdown** → On, 23:00, (UTC+05:30), **Save**.
- **Lock SSH to your IP**: VM → **Networking → Network settings** → the SSH rule → Source **My IP address**.
  Leave 80 and 443 open to everyone.
- Copy the **Public IP address** from the VM's Overview page.

## 4. Connect

On your laptop, replacing `20.204.17.83` with your VM's IP (type the real numbers; there are no `< >`):

```bash
chmod 600 ~/Downloads/theledger_key.pem
```

```bash
ssh -i ~/Downloads/theledger_key.pem azureuser@20.204.17.83
```

Answer `yes` to the fingerprint question. The prompt becomes `azureuser@theledger-0vm:~$`.

## 5. Install Docker and add swap

On the VM:

```bash
sudo apt-get update && sudo apt-get install -y git jq openssl curl
```

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
sudo usermod -aG docker azureuser
```

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Run `exit`, SSH in again so the docker group applies, then check with `docker run --rm hello-world`.

## 6. Start the stack

```bash
git clone https://github.com/Anxhul10/theLedger.git && cd theLedger
```

```bash
WAIT=600 ./scripts/up.sh
```

The first run builds the image (about 5 minutes on this VM) and pulls the other images. Every container
should end up `Healthy`. Then run the end-to-end check, which also publishes the `health-demo` product the
web walkthrough in [DEMO.md](DEMO.md) uses:

```bash
./scripts/demo.sh
```

It should end with `demo passed`. `up.sh` keeps generated secrets in `~/.config/theLedger/compose.env` on the VM.

## 7. Build the web app

Node runs in a throwaway container, so nothing else needs installing:

```bash
docker run --rm -v "$PWD/frontend:/app" -w /app node:22-alpine sh -c "npm ci && npm run build"
```

## 8. Start Caddy

Write the IP with dashes and add `.sslip.io`. For `20.204.17.83` that's `20-204-17-83.sslip.io`:

```bash
docker run -d --name caddy --restart unless-stopped --network host -e SITE_ADDRESS=20-204-17-83.sslip.io -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$PWD/frontend/dist:/srv:ro" -v caddy_data:/data caddy:2
```

Check that the certificate was issued (it takes a few seconds):

```bash
docker logs caddy 2>&1 | grep -i "certificate obtained"
```

Open `https://20-204-17-83.sslip.io` and sign in with one of the demo buttons.

## Redeploying after a push

```bash
cd ~/theLedger && git pull
```

Frontend changed:

```bash
docker run --rm -v "$PWD/frontend:/app" -w /app node:22-alpine sh -c "npm ci && npm run build" && docker restart caddy
```

Backend changed (`src/`, `pom.xml`, `compose.yaml`); data in the volumes is kept:

```bash
./scripts/up.sh --build
```

Caddyfile changed: `docker restart caddy`.

## Day to day

- **Stop between demos**: portal → VM → **Stop**. Compute billing stops; the disk and IP cost a few cents a
  day. **Start** brings everything back by itself in 1–2 minutes, at the same address, because the public IP
  is static and every container has `restart: unless-stopped`.
- **Emails**: Mailpit isn't public. Tunnel it from your laptop with
  `ssh -i ~/Downloads/theledger_key.pem -L 8942:127.0.0.1:8942 azureuser@20.204.17.83` and open
  <http://127.0.0.1:8942>.
- **Logs**: `docker compose --env-file ~/.config/theLedger/compose.env logs --tail 100 app`, and `docker logs caddy --tail 50`.
- **Reset all data**: `docker compose --env-file ~/.config/theLedger/compose.env down -v`, then
  `./scripts/up.sh` and `./scripts/demo.sh` again.
- **Tear down for good**: delete the resource group. That removes the VM, disk, IP and network together.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `zsh: parse error near '\n'` on `ssh` | The command still contains a `<IP>` placeholder; type the real IP |
| `ssh: connect ... timed out` | Port 22 isn't open to your IP; check the VM's network rules (your IP may have changed) |
| `permission denied ... docker.sock` | Log out and back in after `usermod -aG docker` |
| Build or containers get killed | The VM has 1 GiB; resize it to a 4 GiB size and make sure the swap file is on |
| Site doesn't load / certificate errors | Ports 80 and 443 must be open; check `docker logs caddy` |
| Signed in, but every page says "A valid bearer token is required" | Caddy isn't overriding `X-Forwarded-Proto` on `/oauth`; use the Caddyfile from this repo and `docker restart caddy` |
| `git pull` refuses because `deploy/Caddyfile` would be overwritten | You created it by hand earlier; `rm deploy/Caddyfile` and pull again |
