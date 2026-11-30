# Revnu Content API

The blog uses Cloudflare Pages Functions to render Revnu content on each request.
The existing static marketing site and permanent article archive remain in place.
No client request is sent to Revnu. No rebuild hook is needed for Revnu publication,
updates or removals because Revnu posts are not static build outputs.

## Production configuration

Set `REVNU_CONTENT_API_KEY` as an encrypted secret in Cloudflare Pages, project
`mainandmachine-site`, production environment. Never put its value in source,
client JavaScript, public JSON, logs, or a committed environment file. Deploy after
setting a secret so the function receives the binding. Preview environments need
their own binding if they are used for end-to-end Revnu checks.

`functions/blog.js` handles the index; `functions/blog/[[path]].js` handles nested
article routes, the archive and `/blog/sitemap.xml`. The entire unfiltered list is
read, following cursors to null. A detail is served only if its canonical path and
slug are present in that current list. No stale cache can resurrect a removed
Revnu article. Unknown routes return 404. During an upstream failure, existing index/archive HTML stays available; unavailable new articles and the live sitemap return 503/noindex. Redirects from the authenticated API are rejected without forwarding the credential.

The site shell is read through the ASSETS binding and reused for server-rendered
content. Styles, fonts, navigation and footer stay native to Main & Machine.
Article metadata and JSON-LD are supplied by Revnu, with canonical and og:url
using `post.canonicalUrl`. All archive links and article bodies exist in the
initial HTML; archive search uses a normal GET form. Only image origins appearing
in the actual response are added to its image CSP. Script and connect policies
are unchanged.

## Existing posts: migration is deliberately protected

Any existing static article or redirect is returned unchanged before contacting
Revnu. This is an intentional exception to removal synchronization while the
migration is awaiting verification. Overlapping listings retain the original
metadata and image. Nonimportable posts continue to be served from the archive.

Do not remove archive entries, change their URLs, replace the static renderer, or
change redirect rules until Revnu's agent has verified every previous URL and
reported its findings. A subsequent cutover must inventory those verified URLs
explicitly; it must not remove all static posts or enable a blanket takeover.

The legacy Soro synchronization workflow is still intact. It is not used to fetch
Revnu content and must not be confused with a Revnu rebuild hook.

## Verification

Run `npm run test:revnu` and `npm run build:static`. The tests cover pagination,
metadata, nested paths, legacy preservation, redirects, failures and immediate
updates/removals. When built articles exist, each one is checked byte-for-byte
through the handler. After deployment, load `/blog/`, `/blog/archive/`, and
`/blog/sitemap.xml`; check a previous article and a new Revnu article if one is
published. Then click **I've Connected It** in Revnu to request its live audit.
