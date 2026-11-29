# Serving the web app

**The app and the API must be on the SAME ORIGIN** (one address, e.g. `https://exams.college.edu`, with the API under `/api`). The refresh cookie is
`SameSite=Strict`, so a client on another site could not sign in or stay signed in. In development the Vite dev server does this with a proxy.

## Development (Windows)
```powershell
npm run dev:server     # API on http://localhost:4000
npm run dev:client     # app on http://localhost:5173 (proxies /api to the API)
```
Open http://localhost:5173. `CLIENT_ORIGIN` in `server/.env` must be exactly `http://localhost:5173`.

## Production
1. Build: `npm run build -w client` produces `client/dist` (static files: `index.html`, hashed JS/CSS in `assets/`).
2. A reverse proxy serves `client/dist` at `/` and forwards `/api/` to the API instances. Example (Nginx):
```nginx
server {
  listen 443 ssl http2;
  server_name exams.college.edu;
  # ssl_certificate ... ssl_certificate_key ...  (TLS 1.2+)

  root /var/www/cognition-iq/client;            # the contents of client/dist
  include /etc/nginx/snippets/ciq-security-headers.conf;   # see below: repeated in each location that sets its own headers

  location /api/    { proxy_pass http://ciq_api; proxy_http_version 1.1; proxy_set_header Host $host;
                      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme;
                      proxy_read_timeout 30s; client_max_body_size 3m; include /etc/nginx/snippets/ciq-security-headers.conf; }
  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; include /etc/nginx/snippets/ciq-security-headers.conf; }
  location /        { try_files $uri /index.html; add_header Cache-Control "no-store"; include /etc/nginx/snippets/ciq-security-headers.conf; }
}
upstream ciq_api { server 10.0.0.11:4000; server 10.0.0.12:4000; keepalive 64; }
```
`ciq-security-headers.conf` (Nginx does not inherit `add_header` into a location that defines its own, hence the include):
```nginx
add_header Strict-Transport-Security "max-age=31536000" always;
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy no-referrer always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
```
The app has no inline scripts or styles, so this strict policy works as it is.

## API settings that must match
| Setting | Value |
|---|---|
| `CLIENT_ORIGIN` | exactly the public address, `https://exams.college.edu` (https is enforced outside development) |
| `COOKIE_SECURE` | `true` |
| **`TRUST_PROXY_HOPS`** | the number of proxies/load balancers between the internet and the API: Nginx only = **1**; a cloud load balancer in front of Nginx = **2**. Wrong value = wrong client IPs: too low and the whole college shares one IP and the per-IP login limit locks everyone out; too high and an attacker can fake their IP. Check with a test login and the audit log's IP column |

## After a release
`index.html` is never cached (`no-store`) and the JS/CSS names change with every build, so students get the new version on their next page load. **Do not deploy during an exam window**: a student
who reloads mid-exam would load the new build (their answers are safe, but avoid surprises).
