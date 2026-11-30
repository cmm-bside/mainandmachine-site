import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apiRequest, getAllPosts, validatePost, combinePosts, sitemap, metadata, article, listing, handleBlog } from '../functions/blog.js';
const origin = 'https://www.mainandmachine.com';
const key = 'test-server-secret';
const post = (slug='new-post') => ({slug,title:`Title ${slug}`,canonicalPath:`/${slug}`,canonicalUrl:`${origin}/blog/${slug}/`,metaDescription:'A useful description of an article for readers.',heroImageUrl:'https://images.revnu.com/hero.png',authorName:'Christopher Myers',publishedAt:1760000000000,updatedAt:1760000001000});
const detail = p => ({post:{...p,body:{html:'<p>Rendered on the server.</p><table><tr><td>Data</td></tr></table>'},toc:[]},headMeta:{title:'Exact SEO title & text',description:'Exact description & text',canonical:p.canonicalUrl,robots:'index,follow',openGraph:{title:'Exact OG title',url:p.canonicalUrl,type:'article',image:{url:p.heroImageUrl,width:1200,height:630}},twitter:{card:'summary_large_image',image:{url:p.heroImageUrl}}},jsonLd:[{'@context':'https://schema.org','@type':'Article',headline:'A </script> test'}]});
const shell = '<!doctype html><html><head><title>Old</title><meta name="description" content="Old"><link rel="canonical" href="old"><meta property="og:url" content="old"><script type="application/ld+json">{}</script><link rel="stylesheet" href="/styles.css?v=1"></head><body><nav>Existing navigation</nav><main id="main">Old body</main><footer>Existing footer</footer><script type="module" src="/blog.js?v=1"></script></body></html>';
const legacy = [{slug:'original',url:'/blog/original/',title:'Original title',excerpt:'Original description',publishedAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-02T00:00:00Z',heroImage:{assetUrl:'/original.png'}}];
const encoded = data => new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
function api(posts=[post()], details={}) { return async (url,options) => {
  assert.equal(options.headers.Authorization,`Bearer ${key}`);
  assert.equal(options.redirect,'manual');
  if (new URL(url).pathname.endsWith('/posts')) return encoded({posts,cursor:null});
  const slug=decodeURIComponent(new URL(url).pathname.split('/').pop());
  return details[slug] ? encoded(details[slug]) : new Response('',{status:404});
}; }
function context(path) {return {request:new Request(`${origin}${path}`),env:{REVNU_CONTENT_API_KEY:key,ASSETS:{fetch:async input=>{
  const url = new URL(input.url || input);
  if (url.pathname === '/blog-data/index.json') return encoded({posts:legacy});
  if (url.pathname === '/blog/original/') return new Response('UNCHANGED ORIGINAL HTML',{headers:{'X-Legacy':'original'}});
  if (url.pathname === '/blog/original') return new Response(null,{status:308,headers:{Location:'/blog/original/'}});
  if (['/blog/','/blog/archive/'].includes(url.pathname)) return new Response(shell,{headers:{'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'",ETag:'old'}});
  return new Response('OLD 404',{status:404});
}}}};}

test('pagination consumes every cursor and keeps authorization server-side',async()=>{
 let calls=0; const posts=await getAllPosts(key,async(url,options)=>{
  calls++; assert.equal(options.headers.Authorization,`Bearer ${key}`);
  assert.equal(new URL(url).searchParams.get('cursor'),calls===1?null:'next page & token');
  assert.equal(new URL(url).searchParams.has('since'),false);
  return encoded(calls===1?{posts:Array.from({length:200},(_,i)=>post(`post-${i}`)),cursor:'next page & token'}:{posts:[post('last')],cursor:null});
 }); assert.equal(posts.length,201); assert.equal(calls,2);
});
test('malformed pagination, repeated cursors, partial fetch and foreign canonicals fail closed',async()=>{
 await assert.rejects(getAllPosts(key,async()=>encoded({posts:[],cursor:'loop'})),/Repeated/);
 await assert.rejects(getAllPosts(key,async()=>encoded({posts:[]})),/Invalid/);
 let calls=0; await assert.rejects(getAllPosts(key,async()=> ++calls===1?encoded({posts:[post()],cursor:'next'}):new Response('',{status:500})),/500/);
 assert.throws(()=>validatePost({...post(),canonicalUrl:'https://other.example/blog/new-post/'}));
 assert.throws(()=>validatePost({...post(),canonicalPath:'/../escape'}));
});
test('all legacy metadata wins until migration approval',()=>{
 const imported={...post('original'),title:'Changed title',canonicalUrl:`${origin}/blog/original/`};
 const combined=combinePosts(legacy,[imported,post()]);
 assert.equal(combined.length,2); const original=combined.find(p=>p.slug==='original');
 assert.equal(original.title,'Original title'); assert.equal(original.publishedAt,legacy[0].publishedAt); assert.deepEqual(original.heroImage,legacy[0].heroImage);
});
test('metadata preserves decoded values and safely embeds every JSON-LD entry',()=>{
 const d=detail(post()); const html=metadata(d);
 assert.match(html,/<title>Exact SEO title &amp; text<\/title>/);
 assert.match(html,/property="og:url" content="https:\/\/www.mainandmachine.com\/blog\/new-post\/"/);
 assert.match(html,/name="twitter:image" content="https:\/\/images.revnu.com\/hero.png"/);
 assert.deepEqual(JSON.parse(html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1]),d.jsonLd[0]);
 assert.doesNotMatch(html,/<\/script> test/);
});
test('article and all archive links exist in initial HTML, preserving chrome and tables',()=>{
 const p=post('guides/new-post'), d=detail(p);
 d.post.body.html+='<a href="/guides/new-post#answer">Read</a><a href="/blog/existing/">Existing</a><a href="/pricing/">Pricing</a>';
 const html=article(shell,d,[p]);
 assert.match(html,/<h1 class="essay__title">Title guides\/new-post<\/h1>/);
 assert.match(html,/<table>/); assert.match(html,/href="\/blog\/guides\/new-post\/#answer"/);
 assert.match(html,/href="\/pricing\/"/); assert.match(html,/Existing navigation/); assert.match(html,/Existing footer/);
 assert.equal((html.match(/rel="canonical"/g)||[]).length,1); assert.doesNotMatch(html,/Old body|src="\/blog.js/);
 const archive=listing(shell,combinePosts(legacy,[post()]),true);
 assert.match(archive,/href="\/blog\/original\/"/); assert.match(archive,/href="\/blog\/new-post\/"/); assert.match(archive,/method="get"/);
});
test('sitemap includes every current API post and protected legacy URL with exact date fallback',()=>{
 const p={...post(),updatedAt:null}; const xml=sitemap(legacy,[p]);
 assert.match(xml,new RegExp(new Date(p.publishedAt).toISOString())); assert.match(xml,/\/blog\/original\//); assert.match(xml,/\/blog\/new-post\//);
 assert.doesNotMatch(sitemap(legacy,[]),/new-post/);
});
test('legacy articles and redirects are unchanged even with a Revnu outage',async()=>{
 const offline=async()=>{throw new Error('must not fetch Revnu');};
 const r=await handleBlog(context('/blog/original/'),offline); assert.equal(await r.text(),'UNCHANGED ORIGINAL HTML'); assert.equal(r.headers.get('X-Legacy'),'original');
 const redirect=await handleBlog(context('/blog/original'),offline); assert.equal(redirect.status,308); assert.equal(redirect.headers.get('Location'),'/blog/original/');
});
test('new posts render, change immediately and disappear without a rebuild',async()=>{
 const p=post(); let d=detail(p);
 let r=await handleBlog(context('/blog/new-post/'),api([p],{'new-post':d})); assert.equal(r.status,200); assert.match(await r.text(),/Rendered on the server/);
 d.post.body.html='<p>Updated immediately.</p>';
 r=await handleBlog(context('/blog/new-post/'),api([p],{'new-post':d})); assert.match(await r.text(),/Updated immediately/);
 r=await handleBlog(context('/blog/new-post/'),api([],{'new-post':d})); assert.equal(r.status,404);
 r=await handleBlog(context('/blog/sitemap.xml'),api([])); assert.doesNotMatch(await r.text(),/new-post/);
});
test('redirects require a currently listed destination; no canonical guessing',async()=>{
 const p=post('guides/new-post'), d=detail(p); d.redirected=true;
 let r=await handleBlog(context('/blog/old-slug/'),api([p],{'old-slug':d})); assert.equal(r.status,301); assert.equal(r.headers.get('Location'),'/blog/guides/new-post/');
 r=await handleBlog(context('/blog/old-slug/'),api([],{'old-slug':d})); assert.equal(r.status,404);
 const d2=detail(post()); r=await handleBlog(context('/blog/wrong/new-post/'),api([post()],{'new-post':d2})); assert.equal(r.status,404);
});
test('failures are 503/noindex; secret never appears; images work without broadening scripts',async()=>{
 let r=await handleBlog(context('/blog/new-post/'),async()=>{throw new Error(key);}); assert.equal(r.status,503); assert.equal(r.headers.get('X-Robots-Tag'),'noindex'); assert.doesNotMatch(await r.text(),new RegExp(key));
 r=await handleBlog(context('/blog/'),async()=>{throw new Error(key);}); assert.equal(r.status,200); const fallback=await r.text(); assert.match(fallback,/Old body/); assert.match(fallback,/Unexpected renderer error/); assert.doesNotMatch(fallback,new RegExp(key));
 r=await handleBlog(context('/blog/'),api()); const html=await r.text(); assert.equal(r.status,200); assert.doesNotMatch(html,new RegExp(key)); assert.equal(r.headers.get('ETag'),null); assert.equal(r.headers.get('Cache-Control'),'no-store');
 assert.match(r.headers.get('Content-Security-Policy'),/img-src 'self' data: https:\/\/images.revnu.com/); assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self'$/);
});
test('all built legacy pages are returned byte-for-byte without touching Revnu',async()=>{
 if (!fs.existsSync('blog-data/index.json')) return;
 const {posts}=JSON.parse(fs.readFileSync('blog-data/index.json','utf8'));
 for (const p of posts) {
  const bytes=fs.readFileSync(`blog/${p.slug}/index.html`);
  const c=context(p.url); c.env.ASSETS.fetch=async()=>new Response(bytes);
  const r=await handleBlog(c,async()=>{throw new Error('must not fetch');});
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes,p.url);
 }
 assert.ok(posts.length>=74);
});

test('API redirects are rejected without forwarding the server credential',async()=>{
 let calls=0; await assert.rejects(apiRequest(key,'/posts',async(url,options)=>{
  calls++; assert.equal(options.redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://other.example/'}});
 }),/302/); assert.equal(calls,1);
});
