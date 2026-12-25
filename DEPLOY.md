# Deploying CROWN & PALISADE (`bestgame.strml.net`)

**CROWN & PALISADE** is a 100% client-side static web application built with Vite, React, TypeScript, and Canvas 2D. It is pre-configured to deploy cleanly to `bestgame.strml.net`.

## Why It Is Ready Out of the Box

- **Root-domain asset paths:** `vite.config.ts` sets `base: '/'`, so all JS/CSS bundle paths resolve cleanly at the `bestgame.strml.net` subdomain root.
- **Custom domain `CNAME`:** `public/CNAME` contains `bestgame.strml.net` and is copied directly to `dist/CNAME` during `npm run build`.
- **Zero external network requests:** All styling, system geometric/monospace font stacks, inline SVG data-URI favicon, bespoke SVG heraldic icons, and procedural Web Audio effects are bundled locally. No external CDNs, font APIs, or backend services are required.

---

## Option A — GitHub Pages (Recommended)

`strml.net` already uses GitHub Pages (`185.199.108.153` - `185.199.111.153`), making GitHub Pages the cleanest host for `bestgame.strml.net`.

### 1. Configure DNS for `strml.net`

Add a `CNAME` record at your DNS provider for the `bestgame` subdomain:

| Type | Name | Value / Target |
|---|---|---|
| `CNAME` | `bestgame` | `<github-username>.github.io` |

*(If your DNS provider requires `A` records instead of a `CNAME`, point `bestgame` to GitHub Pages' four IPv4 addresses: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.)*

### 2. Enable GitHub Actions Pages Deployment

The repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which runs on every push to `main` (and via manual `workflow_dispatch`):

1. Runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.
2. Uploads `dist/` (including `dist/CNAME`) as a Pages artifact.
3. Deploys via `actions/deploy-pages@v4`.

In your GitHub repository:

1. Open **Settings -> Pages**.
2. Under **Build and deployment -> Source**, select **GitHub Actions**.
3. Under **Custom domain**, enter `bestgame.strml.net` and save.
4. Once DNS propagates and TLS certificate provisioning completes, enable **Enforce HTTPS**.
5. Push to `main` (or trigger **Deploy to GitHub Pages** manually in the **Actions** tab).

---

## Option B — Static Hosting (Caddy, Nginx, S3, Cloudflare Pages)

Any static file host or reverse proxy serving the `dist/` directory works with zero server-side runtime.

### Caddy (`Caddyfile`)

Caddy provisions and renews TLS certificates for `bestgame.strml.net` automatically:

```caddyfile
bestgame.strml.net {
  root * /var/www/bestgame/dist
  encode zstd gzip

  @assets path /assets/*
  header @assets Cache-Control "public, max-age=31536000, immutable"

  try_files {path} /index.html
  file_server
}
```

### Nginx

Serve `dist/` with TLS on `bestgame.strml.net` (replace the certificate paths with your Let's Encrypt / ACME cert paths):

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name bestgame.strml.net;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name bestgame.strml.net;

    ssl_certificate     /etc/letsencrypt/live/bestgame.strml.net/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bestgame.strml.net/privkey.pem;

    root /var/www/bestgame/dist;
    index index.html;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### S3 / CloudFront or Cloudflare Pages

- **Cloudflare Pages:** Connect the repository, set build command to `npm run build` and output directory to `dist`, and attach custom domain `bestgame.strml.net`.
- **AWS S3 + CloudFront:** Run `npm run build`, sync `dist/` to your S3 bucket (`aws s3 sync dist/ s3://<bucket> --delete`), set `index.html` as the default root object, and attach an ACM certificate for `bestgame.strml.net` on CloudFront.

---

## Local Production Verification

Before deploying, verify the exact static bundle locally:

```bash
# 1. Run TypeScript checks and engine tests
npm run typecheck
npm test

# 2. Build self-contained static output into dist/
npm run build

# 3. Confirm dist/CNAME contains bestgame.strml.net
cat dist/CNAME

# 4. Preview the built dist/ bundle on http://127.0.0.1:4173
npm run preview

# 5. Run the headless browser E2E suite against the served dist/ build
npm run test:e2e
```
