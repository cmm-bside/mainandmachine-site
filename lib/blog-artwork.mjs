import { artwork } from '../src/data/blog-artwork.mjs';

export function artworkKey(post) {
  const path = post.canonicalUrl ? new URL(post.canonicalUrl).pathname : post.url || `/blog/${post.slug}/`;
  return path.replace(/\/+$/, '') + '/';
}

export function generatedArtworkFor(post, registry = artwork) {
  const entry = registry[artworkKey(post)];
  if (!entry) return null;
  return {assetUrl: entry.assetUrl, srcset: entry.srcset, width: 1200, height: 800,
    alt: entry.alt, credit: 'Original AI-assisted editorial illustration', motif: 'engraving'};
}
