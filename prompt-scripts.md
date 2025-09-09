### Prompt: SPA routing fallback so `/host` works on Vercel (and similar)

Goal
- Make direct navigation/refresh to `/host` (and nested paths like `/host/abc`) work in production deployments (e.g., Vercel) by routing unknown paths to `index.html` while keeping static assets served normally.

Implementation steps (exact edits/files)

1) Add Vercel rewrites for SPA fallback
- File: `vercel.json` (new at repo root)
```json
{
  "rewrites": [
    { "source": "/host", "destination": "/index.html" },
    { "source": "/host/(.*)", "destination": "/index.html" },
    { "source": "/((?!assets|favicon.ico|robots.txt|.*\\.(?:js|css|png|jpg|jpeg|gif|svg|webp|ico|map)).*)", "destination": "/index.html" }
  ]
}
```
- Notes:
  - Vercel serves existing files first; the regex excludes common static assets so they aren’t rewritten.
  - The explicit `/host` and `/host/(.*)` rules guarantee the host route works even if other rules change later.

2) Ensure build output matches Vercel static build
- File: `package.json`
- Confirm there is a standard build script and that output dir is `dist` (Vite default):
```json
"scripts": {
  "build": "vite build"
}
```

3) Optional: Netlify/Cloudflare equivalents (if you deploy there)
- File: `public/_redirects` (Netlify)
```
/host      /index.html   200
/host/*    /index.html   200
/*         /index.html   200
```
- File: `public/_routes.json` (Cloudflare Pages) or use project routing to send unknown paths to `/index.html`.




