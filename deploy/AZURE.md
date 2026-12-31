# Deploying the demo on Azure for Students

One small Linux VM runs the whole compose stack, with Caddy in front serving the web app over HTTPS.
Azure for Students gives US$100 of credit with no card. A `Standard_B2s` VM (2 vCPU, 4 GB) uses roughly a
third of that per month if left on all the time; stop it between demos and the credit lasts much longer.

This is a demo deployment: the token server is a mock, so **anyone can sign in as anyone, including the
manager**. Use synthetic data only.

## 1. Get the credit

1. Go to <https://azure.microsoft.com/free/students> and sign up with your college email (18+).
2. In the portal, search **Subscriptions** and check that "Azure for Students" is listed.
3. Optional but wise: **Cost Management → Budgets → Add**, set something like $20 with an email alert.

## 2. Create the VM

Portal → **Virtual machines → Create → Azure virtual machine**.

**Basics**
- Resource group: new, `theledger`
- Name: `theledger`
- Region: one near you (for example Central India). If B2s isn't offered there, try another region.
- Image: **Ubuntu Server 24.04 LTS - x64 Gen2**
- Size: **Standard_B2s** (2 vCPU, 4 GiB). Smaller sizes run out of memory: Postgres, Kafka, the app,
  object storage and the token server all run here, and the first build runs Maven too.
- Authentication: **SSH public key**, username `azureuser`, "Generate new key pair" (download the `.pem`
  when asked), or paste your own `~/.ssh/id_ed25519.pub`.
- Inbound ports: allow **SSH (22), HTTP (80), HTTPS (443)**.

**Disks**: OS disk Standard SSD, the default size is fine.

**Management**: turn on **Auto-shutdown** (for example 23:00 your time) so a forgotten VM doesn't eat the credit.

**Review + create → Create**. When it's done, open the VM and copy its **Public IP address**.

Then tighten SSH: VM → **Networking → Network settings**, open the SSH (22) rule and set Source to
**My IP address**. Leave 80 and 443 open to everyone.

## 3. Install Docker

From your laptop (use the `.pem` path if Azure generated the key):

```bash
chmod 600 ~/Downloads/theledger_key.pem
ssh -i ~/Downloads/theledger_key.pem azureuser@<PUBLIC_IP>
```

On the VM:

```bash
sudo apt-get update && sudo apt-get install -y git jq openssl curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker azureuser
```

Add 4 GB of swap so the first build doesn't run out of memory:

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Log out (`exit`) and SSH in again so the docker group applies.

## 4. Start the stack

```bash
git clone https://github.com/Anxhul10/theLedger.git
cd theLedger
WAIT=600 ./scripts/up.sh
```

The first run builds the image and takes several minutes. Then check everything works end to end; this also
publishes the `health-demo` product the walkthrough in [DEMO.md](../DEMO.md) uses:

```bash
./scripts/demo.sh
```

It should end with `demo passed`.

## 5. Build the web app

Node runs in a throwaway container, so nothing else needs installing:

```bash
docker run --rm -v "$PWD/frontend:/app" -w /app node:22-alpine sh -c "npm ci && npm run build"
```

## 6. Put Caddy in front, with HTTPS

[sslip.io](https://sslip.io) turns any IP into a hostname for free, which is enough for Let's Encrypt.
For IP `20.40.60.80` the hostname is `20-40-60-80.sslip.io`:

```bash
SITE=$(echo "<PUBLIC_IP>" | tr . -).sslip.io
docker run -d --name caddy --restart unless-stopped --network host \
  -e SITE_ADDRESS="$SITE" \
  -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -v "$PWD/frontend/dist:/srv:ro" \
  -v caddy_data:/data \
  caddy:2
echo "https://$SITE"
```

Open that URL. The first request can take a few seconds while Caddy gets the certificate; `docker logs caddy`
shows how it went. Put this link on your résumé or README.

What's public: only Caddy on 80/443. The API, Postgres, Kafka, object storage, Mailpit and the token server
stay bound to `127.0.0.1` on the VM, as `compose.yaml` sets them.

## 7. Seeing the emails (Mailpit)

Mailpit isn't public. To show it during a demo, tunnel it over SSH from your laptop:

```bash
ssh -i ~/Downloads/theledger_key.pem -L 8942:127.0.0.1:8942 azureuser@<PUBLIC_IP>
```

and open <http://127.0.0.1:8942> on your laptop.

## Day to day

- **Stop between demos**: portal → VM → **Stop**. That deallocates it and compute billing stops (the disk and
  IP still cost a little). **Start** brings it back; the containers start on their own, so wait a minute or two.
  The public IP stays the same, so the link keeps working.
- **Update after pushing changes**:
  ```bash
  cd ~/theLedger && git pull
  ./scripts/up.sh --build
  docker run --rm -v "$PWD/frontend:/app" -w /app node:22-alpine sh -c "npm ci && npm run build"
  docker restart caddy
  ```
- **Logs**: `docker compose --env-file ~/.config/theLedger/compose.env logs --tail 100 app`
- **Reset all data**: `docker compose --env-file ~/.config/theLedger/compose.env down -v`, then `./scripts/up.sh`
  and `./scripts/demo.sh` again.
- **Done with it for good**: delete the `theledger` resource group; that removes the VM, disk and IP together.
