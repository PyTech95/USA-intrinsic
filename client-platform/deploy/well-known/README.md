# Links that open the phone app (Phase 7)

When someone taps a portal link on their phone, the phone can open the app instead of the
browser. Apple and Google check two small files on the portal's host name for that. They are
served by `deploy/nginx-portal.conf` from `/var/www/client-platform/well-known/`.

Copy the two `.example` files there without the `.example` ending and fill in:

| File | What to fill in | Where it comes from |
|---|---|---|
| `apple-app-site-association` | `TEAMID.bundle.identifier` | Apple Developer account of Intrinsic Technology Group (Membership page), and the app identifier from `mobile/app.config.ts` |
| `assetlinks.json` | package name and the SHA-256 fingerprint of the signing certificate | Google Play Console, App integrity, App signing |

Also set `EXPO_PUBLIC_PORTAL_HOST` for the app build, so the app declares the same host name.

Both files must be reachable over https without a redirect. Check after deploying:

```
curl -sI https://<portal host>/.well-known/apple-app-site-association     # 200, application/json
curl -s  https://<portal host>/.well-known/assetlinks.json
```

These files belong to the launch of the store apps. They are not needed for the demo builds.
