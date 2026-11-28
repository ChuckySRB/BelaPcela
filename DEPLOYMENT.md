# Deploy BelaPcela

BelaPcela runs on this server as the `belapcela-origin.service` user service.
It serves the production Vite build from `dist/` through Nginx.

| Cloudflare origin | Listener |
| --- | --- |
| HTTP | `http://192.168.0.32:8082` |
| HTTPS | `https://192.168.0.32:8092` |

The HTTPS origin uses the existing Cloudflare Origin CA wildcard certificate
for `*.chuckylab.com` from Buckit's `private/` directory. The certificate and
key stay at their existing paths. The published application for
`belapcela.chuckylab.com` uses the shared tunnel that serves
`buckit.chuckylab.com`.

## Build and start

Run from the app root as the deployment user. The Nginx config uses this
server's LAN address, checkout path, and certificate paths. The service is
enabled at login and boot through the user's existing systemd linger setting.

```bash
npm ci
npm run build
systemctl --user enable --now "$PWD/belapcela-origin.service"
systemctl --user status belapcela-origin.service
```

Nginx serves a rebuilt `dist/` directly. After changing the Nginx config, use
`systemctl --user restart belapcela-origin.service` to rerun the syntax check
and apply it. If the service fails to start, inspect
`journalctl --user -u belapcela-origin.service -n 30`.

The root Dockerfile and `nginx.conf` support an HTTP-only container origin.
The reusable React files for both setups are in
[deploy/react](deploy/react/README.md).

## Verify

```bash
curl -sSI http://belapcela.chuckylab.com/
curl -fsSI https://belapcela.chuckylab.com/
curl -fsSI https://belapcela.chuckylab.com/sw.js
curl -fsSI https://belapcela.chuckylab.com/manifest.webmanifest
curl -fsSI https://buckit.chuckylab.com/
```

Expect an HTTP-to-HTTPS redirect and HTTP 200 for the HTTPS checks.
Open `https://belapcela.chuckylab.com/#/settings` directly in a browser to
verify the app route. An HTTP request omits the fragment.
