import { generatedArtworkFor } from '../lib/blog-artwork.mjs';
// Server-only Revnu integration. Existing static articles and redirects win
// until Revnu verifies the migration. Never import this file in browser code.
const API = 'https://revnu.com/api/content/v1';
const ORIGIN = 'https://www.mainandmachine.com';
const ROOT = '/blog';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const routeKey = value => value.replace(/\/+$/, '') || '/';
const iso = value => value == null || value === '' ? null : new Date(value).toISOString();
const date = value => value ? new Date(value).toLocaleDateString('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}) : '';
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');

export async function apiRequest(key, suffix, fetchImpl = fetch) {
  if (!key) throw new Error('Revnu is not configured');
  const response = await fetchImpl(`${API}${suffix}`, {
    headers: {Authorization: `Bearer ${key}`, Accept: 'application/json'},
    redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Revnu request failed (${response.status})`);
  return response.json();
}

export function validatePost(post) {
  const p = post?.canonicalPath;
  if (typeof p !== 'string' || !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\/?$/.test(p)) throw new Error('Invalid Revnu path');
  if (['archive','rss.xml','sitemap.xml'].includes(p.split('/')[1])) throw new Error('Reserved Revnu path');
  const canonical = new URL(post.canonicalUrl);
  if (canonical.origin !== ORIGIN || routeKey(canonical.pathname) !== `${ROOT}${routeKey(p)}` || canonical.search || canonical.hash) throw new Error('Revnu canonical does not match this blog');
  if (!post.slug || !post.title) throw new Error('Incomplete Revnu post');
  iso(post.updatedAt ?? post.publishedAt);
  return post;
}

export async function getAllPosts(key, fetchImpl = fetch) {
  const posts = [], seen = new Set(), paths = new Set(), slugs = new Set();
  let cursor = null;
  do {
    const page = await apiRequest(key, `/posts?limit=200${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`, fetchImpl);
    if (!page || !Array.isArray(page.posts) || !(page.cursor === null || (typeof page.cursor === 'string' && page.cursor))) throw new Error('Invalid Revnu list');
    for (const post of page.posts) {
      validatePost(post);
      if (paths.has(routeKey(post.canonicalPath)) || slugs.has(post.slug)) throw new Error('Duplicate Revnu post');
      paths.add(routeKey(post.canonicalPath)); slugs.add(post.slug); posts.push(post);
    }
    cursor = page.cursor;
    if (cursor !== null && seen.has(cursor)) throw new Error('Repeated Revnu cursor');
    seen.add(cursor);
  } while (cursor !== null);
  return posts.sort((a,b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0));
}

// The static archive retains its exact public metadata until the audit passes.
export function combinePosts(legacy, revnu) {
  const entries = new Map(legacy.map(p => [routeKey(p.url), {...p, canonicalUrl: `${ORIGIN}${p.url}`} ]));
  for (const p of revnu) {
    const key = `${ROOT}${routeKey(p.canonicalPath)}`;
    if (!entries.has(key)) entries.set(key, {
      ...p, url: new URL(p.canonicalUrl).pathname, excerpt: p.metaDescription || '',
      heroImage: p.heroImageUrl ? {assetUrl:p.heroImageUrl,alt:p.title} : null,
    });
  }
  return [...entries.values()].sort((a,b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0));
}

export function sitemap(legacy, posts) {
  const entries = new Map(legacy.map(p => [routeKey(p.url), {canonicalUrl:`${ORIGIN}${p.url}`,updatedAt:p.updatedAt,publishedAt:p.publishedAt}]));
  for (const p of posts) entries.set(`${ROOT}${routeKey(p.canonicalPath)}`,p);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...entries.values()].map(p => {
    const modified = iso(p.updatedAt ?? p.publishedAt);
    return `<url><loc>${esc(p.canonicalUrl)}</loc>${modified ? `<lastmod>${modified}</lastmod>` : ''}</url>`;
  }).join('\n')}\n</urlset>`;
}

function metaTag(name, content, property = false) {
  return content == null ? '' : `<meta ${property ? 'property' : 'name'}="${esc(name)}" content="${esc(content)}" />`;
}

// Preserve the supplied values. HTML escaping and JSON script escaping do not
// change their decoded content. Only canonical and og:url are authoritative
// from post.canonicalUrl, per the Content API contract.
export function metadata({post, headMeta, jsonLd}) {
  if (!headMeta || !Array.isArray(jsonLd)) throw new Error('Missing Revnu metadata');
  let result = `<title>${esc(headMeta.title)}</title>\n<link rel="canonical" href="${esc(post.canonicalUrl)}" />\n`;
  result += metaTag('description',headMeta.description) + metaTag('robots',headMeta.robots);
  const names = {siteName:'site_name', publishedTime:'published_time',modifiedTime:'modified_time',expirationTime:'expiration_time'};
  function flatten(prefix, value, property) {
    if (Array.isArray(value)) return value.map(v => flatten(prefix,v,property)).join('');
    if (value && typeof value === 'object') return Object.entries(value).map(([k,v]) => flatten(k === 'url' && /:(image|video|audio)$/.test(prefix) ? prefix : `${prefix}:${names[k] || k}`,v,property)).join('');
    return metaTag(prefix,value,property);
  }
  for (const [k,v] of Object.entries(headMeta)) {
    if (['title','description','canonical','robots','openGraph','twitter'].includes(k)) continue;
    result += flatten(k,v,false);
  }
  for (const [k,v] of Object.entries(headMeta.openGraph || {})) {
    if (k !== 'url') result += flatten(['publishedTime','modifiedTime','expirationTime','authors','section','tags'].includes(k) ? `article:${({authors:'author',tags:'tag'})[k] || names[k] || k}` : `og:${names[k] || k}`,v,true);
  }
  result += metaTag('og:url',post.canonicalUrl,true);
  for (const [k,v] of Object.entries(headMeta.twitter || {})) result += flatten(`twitter:${names[k] || k}`,v,false);
  result += jsonLd.map(ld => `<script type="application/ld+json">${json(ld)}</script>`).join('\n');
  return result;
}

export function replaceShell(shell, main, headContent) {
  if (!/<main\b[^>]*>[\s\S]*?<\/main>/i.test(shell)) throw new Error('Missing blog shell');
  let html = shell.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, () => `<main id="main" tabindex="-1">${main}</main>`);
  // blog.js implements client-only archive tabs/search. The new list uses a
  // normal GET form and contains every link in the initial server response.
  html = html.replace(/<script\b[^>]*src=["'][^"']*\/blog\.js[^"']*["'][^>]*>[\s\S]*?<\/script>/gi,'');
  if (headContent != null) {
    const match = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
    if (!match) throw new Error('Missing blog head');
    let cleaned = match[1].replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,'')
      .replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|og:[^"']*|twitter:[^"']*)["'][^>]*>/gi,'')
      .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi,'')
      .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,'');
    html = html.replace(match[0], () => `<head>${cleaned}\n${headContent}</head>`);
  }
  return html;
}

function imageTag(p, featured = false) {
  const artwork = generatedArtworkFor(p);
  const image = artwork?.assetUrl || p.heroImage?.assetUrl || p.heroImageUrl;
  if (!image) return '';
  return `<div class="${featured ? 'feed__featured-img':'feed__card-img'}"><img src="${esc(image)}" alt="${esc(artwork?.alt || p.heroImage?.alt || p.title)}" ${artwork ? `width="1200" height="800" srcset="${esc(artwork.srcset)}" sizes="${featured ? '(max-width: 768px) 100vw, 55vw':'(max-width: 768px) 100vw, 33vw'}"` : ''} loading="${featured ? 'eager':'lazy'}" decoding="async" /></div>`;
}

export function listing(shell, posts, archive, query = '') {
  const q = query.trim().slice(0,200);
  const filtered = q ? posts.filter(p => `${p.title} ${p.excerpt} ${p.searchText || ''}`.toLowerCase().includes(q.toLowerCase())) : posts;
  const featured = !archive && !q ? filtered[0] : null;
  const cards = (featured ? filtered.slice(1,7) : filtered).map(p => `<a class="feed__card" href="${esc(p.url)}">${imageTag(p)}<div class="feed__card-body"><span class="feed__date">${esc(date(p.publishedAt))}</span><h3 class="feed__card-title">${esc(p.title)}</h3><p class="feed__card-excerpt">${esc(p.excerpt)}</p></div></a>`).join('\n');
  const hero = featured ? `<a class="feed__featured crop" href="${esc(featured.url)}">${imageTag(featured,true)}<div class="feed__featured-body"><span class="tick-lbl">Latest dispatch · ${esc(date(featured.publishedAt))}</span><h2 class="feed__featured-title">${esc(featured.title)}</h2><p class="feed__excerpt">${esc(featured.excerpt)}</p><span class="feed__read">Read the essay</span></div></a>` : '';
  const body = `<section class="section paper bloghero"><div class="wrap"><span class="kicker">Writing / ${archive ? 'Archive':'The Ampersand'}</span><h1 class="ampersand-title">${archive ? 'The full archive.':'The Ampersand.'}</h1><p class="lead">Plain-English essays on how AI works, where it helps a business, and the decisions a machine should never make. Written by Christopher Myers.</p><form method="get" action="/blog/archive/" role="search"><div class="blogsearch"><input type="search" name="q" aria-label="Search The Ampersand" placeholder="Search The Ampersand" value="${esc(q)}" /></div><button class="btn btn--secondary" type="submit">Search</button></form></div></section><section class="section paper-2"><div class="wrap">${hero}<div class="feed__bar"><span class="tick-lbl">${archive || q ? `${filtered.length} essays`:'Recent dispatches'}</span><a href="/blog/archive/" class="tick-lbl">Full archive</a></div><div class="feed__grid">${cards}</div>${filtered.length ? '' : '<p>No essays found.</p>'}</div></section>`;
  const canonical = `${ORIGIN}/blog/${archive ? 'archive/':''}`;
  const ld = {'@context':'https://schema.org','@type':'CollectionPage',url:canonical,name:archive ? 'The Ampersand archive':'The Ampersand',mainEntity:{'@type':'ItemList',itemListElement:posts.map((p,i)=>({'@type':'ListItem',position:i+1,url:p.canonicalUrl,name:p.title}))}};
  const head = metadata({post:{canonicalUrl:canonical},headMeta:{title:archive?'Essay Archive: The Ampersand | Main & Machine':'The Ampersand: Plain-English AI Essays for Business Owners',description:'Plain-English essays on how AI works, where it helps a business, and the decisions a machine should never make.',robots:q?'noindex,follow':'index,follow',openGraph:{type:'website',title:'The Ampersand',image:{url:`${ORIGIN}/images/og/blog.png`}}},jsonLd:[ld]});
  return replaceShell(shell,body,head);
}

export function article(shell, detail, posts) {
  const p = validatePost(detail.post);
  if (typeof p.body?.html !== 'string' || !p.body.html.trim()) throw new Error('Missing Revnu article');
  // Rewrite only known article routes. Leave site navigation, fragment links,
  // external links and already-prefixed /blog links unchanged.
  const routes = new Map(posts.map(post => [routeKey(post.canonicalPath),new URL(post.canonicalUrl).pathname]));
  const body = p.body.html.replace(/href=(["'])(\/[^"']*)\1/g,(match,quote,href)=>{
    if (href.startsWith('//') || href.startsWith('/blog/')) return match;
    const u = new URL(href,ORIGIN), target = routes.get(routeKey(u.pathname));
    return target ? `href=${quote}${esc(target + u.search + u.hash)}${quote}` : match;
  });
  const toc = (p.toc || []).map(item=>`<li><a href="#${esc(item.slug)}">${esc(item.text)}</a></li>`).join('');
  const artwork = generatedArtworkFor(p);
  const heroUrl = artwork?.assetUrl || p.heroImageUrl;
  const hero = heroUrl ? `<figure class="essay__hero"><img src="${esc(heroUrl)}" alt="${esc(artwork?.alt || p.title)}" ${artwork ? `width="1200" height="800" srcset="${esc(artwork.srcset)}" sizes="(max-width: 768px) 100vw, 1000px"` : ''} fetchpriority="high" decoding="async" /></figure>` : '';
  const content = `<article class="section paper"><div class="wrap essay essay--solo"><a class="essay__back" href="/blog/">The Ampersand</a><header class="essay__head"><span class="kicker">The Ampersand</span><h1 class="essay__title">${esc(p.title)}</h1><p class="essay__dek">${esc(p.metaDescription)}</p><div class="essay__meta"><span>${esc(p.authorName)}</span><span>Published <time datetime="${esc(iso(p.publishedAt))}">${esc(date(p.publishedAt))}</time></span>${p.updatedAt ? `<span>Updated <time datetime="${esc(iso(p.updatedAt))}">${esc(date(p.updatedAt))}</time></span>`:''}${p.readingMinutes ? `<span>${esc(p.readingMinutes)} min read</span>`:''}</div></header>${hero}<div class="essay__grid essay__grid--solo"><div class="essay__col">${toc ? `<nav aria-label="In this essay"><ul>${toc}</ul></nav>`:''}<div class="prose">${body}</div></div></div></div></article>`;
  return replaceShell(shell,content,metadata(detail));
}

function response(body, status = 200, contentType = 'text/html; charset=utf-8', baseHeaders) {
  const headers = new Headers(baseHeaders);
  for (const h of ['content-length','content-encoding','etag','last-modified','location']) headers.delete(h);
  headers.set('Content-Type',contentType);
  headers.set('Cache-Control','no-store');
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('X-Revnu-Renderer','server');
  if (status >= 400) headers.set('X-Robots-Tag','noindex');
  return new Response(body,{status,headers});
}

function htmlResponse(html, baseHeaders) {
  const headers = new Headers(baseHeaders);
  // Permit only HTTPS image origins actually present in this response. Keep
  // script/connect policies unchanged; the Content API key never reaches HTML.
  const origins = new Set();
  for (const [,src] of html.matchAll(/<img\b[^>]*src=["'](https:\/\/[^"']+)["']/gi)) {
    origins.add(new URL(src.replace(/&amp;/g,'&')).origin);
  }
  for (const name of ['Content-Security-Policy','Content-Security-Policy-Report-Only']) {
    const policy = headers.get(name);
    if (policy && origins.size) headers.set(name,policy.replace(/img-src\s+([^;]+)/i,(match)=>`${match} ${[...origins].join(' ')}`));
  }
  return response(html,200,'text/html; charset=utf-8',headers);
}

export async function handleBlog(context, fetchImpl = fetch) {
  const {request,env} = context;
  const url = new URL(request.url), route = routeKey(url.pathname);
  if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
  // Static pages are fetched from ASSETS, never via the public origin (which
  // would recursively invoke this function). ASSETS also preserves redirects.
  const asset = await env.ASSETS.fetch(new Request(url,{method:'GET'}));
  const index = route === '/blog' || route === '/blog/archive';
  const map = route === '/blog/sitemap.xml';
  if (!index && !map && asset.status !== 404) return asset;
  if (index && asset.status >= 300 && asset.status < 400) return asset;
  try {
    const [legacyResponse, revnu] = await Promise.all([
      env.ASSETS.fetch(new Request(new URL('/blog-data/index.json',url))),
      getAllPosts(env.REVNU_CONTENT_API_KEY,fetchImpl),
    ]);
    if (!legacyResponse.ok) throw new Error('Missing protected archive');
    const legacy = await legacyResponse.json();
    if (!Array.isArray(legacy.posts) || !legacy.posts.length) throw new Error('Invalid protected archive');
    if (map) return response(sitemap(legacy.posts,revnu),200,'application/xml; charset=utf-8');
    const shell = index ? asset : await env.ASSETS.fetch(new Request(new URL('/blog/',url)));
    if (!shell.ok) throw new Error('Missing blog shell');
    const shellHtml = await shell.text();
    if (index) return htmlResponse(listing(shellHtml,combinePosts(legacy.posts,revnu),route === '/blog/archive',url.searchParams.get('q') || ''),shell.headers);
    const match = revnu.find(p => `${ROOT}${routeKey(p.canonicalPath)}` === route);
    const slug = match?.slug || route.split('/').pop();
    if (!/^[A-Za-z0-9_-]+$/.test(slug || '')) return response('Not found',404,'text/plain; charset=utf-8');
    const detail = await apiRequest(env.REVNU_CONTENT_API_KEY,`/posts/${encodeURIComponent(slug)}`,fetchImpl);
    if (!detail) return response('Not found',404,'text/plain; charset=utf-8');
    validatePost(detail.post);
    // Never resurrect a removed article from a stale detail endpoint.
    const listed = revnu.find(p => p.slug === detail.post.slug && routeKey(p.canonicalPath) === routeKey(detail.post.canonicalPath));
    if (!listed || (!match && !detail.redirected)) return response('Not found',404,'text/plain; charset=utf-8');
    const target = new URL(detail.post.canonicalUrl).pathname;
    if (detail.redirected || url.pathname !== target) return new Response(null,{status:301,headers:{Location:target,'Cache-Control':'no-store'}});
    return htmlResponse(article(shellHtml,detail,revnu),shell.headers);
  } catch (error) {
    const known = ['Revnu is not configured','Invalid Revnu path','Reserved Revnu path','Revnu canonical does not match this blog','Incomplete Revnu post','Invalid Revnu list','Duplicate Revnu post','Repeated Revnu cursor','Missing protected archive','Invalid protected archive','Missing blog shell'];
    const message = String(error?.message || '');
    const code = known.includes(message) ? message : /^Revnu request failed \(\d{3}\)$/.test(message) ? message : /cache/i.test(message) ? 'Runtime cache option unsupported' : 'Unexpected renderer error';
    console.warn('Revnu blog unavailable', code);
    if (index && asset.ok) {
      const fallback = (await asset.text()).replace('</head>', `<meta name="revnu-status" content="${esc(code)}" /></head>`);
      return response(fallback,200,'text/html; charset=utf-8',asset.headers);
    }
    // No API payload, token, URL containing credentials, or raw exception is
    // logged or returned. Existing articles were already returned above.
    return response('The blog is temporarily unavailable. Please try again shortly.',503,'text/plain; charset=utf-8');
  }
}

export async function onRequest(context) {
  const result = await handleBlog(context);
  return context.request.method === 'HEAD' ? new Response(null,{status:result.status,headers:result.headers}) : result;
}
