# Automatic editorial illustrations

The Ampersand's artwork uses dark copperplate engraving, warm ivory highlights,
dramatic light, and a distinct visual metaphor grounded in each essay. The site
keeps its existing cream, charcoal, and rust design. Artwork contains no titles,
logos, diagrams, or generic checklist drawings.

## Activation

Add `OPENAI_API_KEY` as a GitHub Actions repository secret. The key must have
access to the OpenAI Images API and a funded API account. ChatGPT subscription
access does not supply this credential. Monitor API spending using the provider's project budget alerts. No secret belongs in source or a public file.

Run **Generate distinct blog illustrations** in GitHub Actions with batch size
`100` to process the existing archive. Each run stops starting new requests after
one hour; any remainder resumes on the next run. The normal schedule checks every three hours,
generates at most ten missing images per run, and automatically publishes successful
images through the existing GitHub-to-Cloudflare connection. New Revnu articles
are discovered from the public blog sitemap and rendered public article, so this
job does not need the Revnu credential. Articles remain immediately available;
their custom artwork arrives after the next successful scheduled run and deploy.
GitHub scheduling and provider failures can delay this interval.

Current status: the first cover is supplied and the integration is prepared.
The remaining archive and unattended production run require the repository secret.

## Persistence and recovery

`src/data/blog-artwork.mjs` is the registry of completed art, keyed by full canonical
article path. Static and Revnu renderers both use it. Images are generated once,
saved in the repository at three WebP sizes, and reused across visits and rebuilds.
New content never triggers a paid API request in a reader's browser. A changed
article title does not automatically spend money regenerating its image.

The generator rejects exact and very close perceptual duplicates. Scene direction
includes the article and previous artwork descriptions to discourage repetitive
compositions. This is not a guarantee of perfect artistic quality; review the
first automated batch and refine the direction if required.

Each successful image is checkpointed after all sizes exist. Failed generation
preserves the previous illustration and stops the batch. CI saves successful work
before reporting failure, and the next scheduled run resumes pending articles.
An artifact checkpoint is retained for 14 days if a later Git conflict prevents
the commit. Never force-push over another site's update.

Default model: `gpt-image-2.5-flare`, medium quality, 1536 by 1024. The script accepts
`ARTWORK_MODEL` and `ARTWORK_BATCH_SIZE` environment variables. API usage is billed
by OpenAI. A dry run makes no image-generation calls:

```
node scripts/generate-blog-artwork.mjs --dry-run --offline
node --test scripts/test-blog-artwork.mjs
node scripts/check-blog-artwork.mjs
npm run build:static
```

The public sitemap is fetched only when `--offline` is omitted. Public article
text is sent to the Images API as subject matter. No email, CRM records, customer
documents, or other private business information are read by this job.
