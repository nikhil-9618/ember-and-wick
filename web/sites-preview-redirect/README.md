# Sites preview redirect

The Freebuff Sites preview (`ember-amp-wick-bw6y8l-preview.freebuff.site`) runs on
Cloudflare Workers. The store in `../` needs MongoDB, and a Worker cannot open the
TCP connection the driver requires, so the app served there fell to its error
boundary on every database-backed page.

This tiny Next.js app is deployed to that preview in place of the store and
forwards every path to the deployment that can run it, keeping path and query.
The same code and build are also deployed to the site's **production**
environment (`https://ember-amp-wick-bw6y8l.freebuff.site`), so that link serves
the same redirect once production is published.

```bash
# from the repository root, with Sites tooling available
sites_prepare_next(projectDirectory: "web/sites-preview-redirect")
sites_deploy(manifestPath: "web/sites-preview-redirect/freebuff-sites-build/manifest.json")

# production environment: same manifest, environment "production"
```

Do not deploy the store itself to this environment: pages that read the database
will fail there. The production deployment is `https://ember-and-wick.vercel.app`
(Vercel, root directory `web`).
