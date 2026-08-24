# Harvard Economics calendar ICS Worker

Serves the public Harvard Economics upcoming-events calendar as a subscribable
iCalendar feed at `/harvard-econ.ics`. The response is stored in Cloudflare's
edge cache for 24 hours. Harvard blocks ordinary server-side requests, so cache
misses use Cloudflare Browser Run's lightweight HTML content action. Images,
stylesheets, fonts, and media are not downloaded. The Worker uses the grid view,
follows every Drupal pager page, and includes each event's location and description.

## Deploy

1. Install dependencies: `npm install`
2. Authenticate: `npx wrangler login`
3. Deploy: `npx wrangler deploy`
4. In Cloudflare, add `ics.bobbyho.me` as a custom domain for this Worker.

The remote Browser Run binding is included in `wrangler.toml`. Cloudflare
currently includes a daily Browser Run allowance on the Workers Free plan.

Subscribe to: `https://ics.bobbyho.me/harvard-econ.ics`

Run the parser test with `npm test`.
