#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { artworkKey } from '../lib/blog-artwork.mjs';
import { STYLE_VERSION, DIRECTIONS, imagePrompt, plainText } from './lib/engraving-direction.mjs';

const ORIGIN = 'https://www.mainandmachine.com';
export const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const manifestPath = root => path.join(root, 'src/data/blog-artwork.mjs');

export async function readRegistry(root) {
  return structuredClone((await import(`${pathToFileURL(manifestPath(root))}?v=${Date.now()}`)).artwork);
}
export function saveRegistry(root, registry) {
  const destination = manifestPath(root);
  fs.writeFileSync(`${destination}.tmp`, `// Generated public artwork metadata. Never put credentials here.\nexport const artwork = ${JSON.stringify(registry,null,2)};\n`);
  fs.renameSync(`${destination}.tmp`, destination);
}

export async function perceptualHash(bytes) {
  const pixels = await sharp(bytes).resize(9,8,{fit:'fill'}).greyscale().raw().toBuffer();
  let hash = 0n;
  for (let y=0;y<8;y++) for (let x=0;x<8;x++) hash = (hash << 1n) | BigInt(pixels[y*9+x] > pixels[y*9+x+1]);
  return hash.toString(16).padStart(16,'0');
}
export function nearDuplicate(a,b) {
  if (!a || !b) return false;
  let bits=BigInt(`0x${a}`)^BigInt(`0x${b}`), count=0;
  while(bits) {count++;bits &= bits-1n;}
  return count <= 3;
}

export async function installArtwork(root, post, bytes, registry, {alt, model='manual', prompt}={}) {
  const metadata = await sharp(bytes).metadata();
  if (!metadata.width || metadata.width < 1200 || !metadata.height || metadata.height < 800) throw new Error('Artwork must be at least 1200 by 800 pixels');
  const sha256 = digest(bytes), phash = await perceptualHash(bytes);
  const key = artworkKey(post);
  for (const [other,entry] of Object.entries(registry)) if (other !== key && (entry.sha256===sha256 || nearDuplicate(phash,entry.phash))) throw new Error('Duplicate artwork rejected');
  const id=digest(key).slice(0,16), base=`/images/editorial/engravings/${id}-${sha256.slice(0,12)}`;
  fs.mkdirSync(path.join(root,'images/editorial/engravings'),{recursive:true});
  for (const width of [320,640,1200]) {
    const destination=path.join(root,`${base.slice(1)}-${width}.webp`);
    await sharp(bytes).resize(width,Math.round(width*2/3),{fit:'cover',position:'centre'}).webp({quality:86}).toFile(`${destination}.tmp`);
    fs.renameSync(`${destination}.tmp`,destination);
  }
  registry[key]={assetUrl:`${base}-1200.webp`,srcset:[320,640,1200].map(w=>`${base}-${w}.webp ${w}w`).join(', '),
    alt:alt || DIRECTIONS[post.slug]?.[1] || `An engraved interpretation of ${plainText(post.title)}.`,
    title:post.title, styleVersion:STYLE_VERSION, sha256,phash,model,createdAt:new Date().toISOString(),
    promptHash:prompt ? digest(prompt) : null};
  // Save only after all responsive files exist. A failed request never replaces good art.
  saveRegistry(root,registry);
  return registry[key];
}

export async function publicPosts(root, fetchImpl=fetch) {
  const posts=JSON.parse(fs.readFileSync(path.join(root,'content/blog/posts.json'),'utf8')).posts.filter(p=>!p.hiddenFromFeed);
  const known=new Set(posts.map(artworkKey));
  // Read only already-public articles. No Revnu key is copied into CI or sent to the image provider.
  const map=await fetchImpl(`${ORIGIN}/blog/sitemap.xml`,{redirect:'error',signal:AbortSignal.timeout(30000)});
  if (!map.ok) throw new Error(`Public article discovery failed (${map.status})`);
  const xml=await map.text();
  if (!/<urlset\b/.test(xml)) throw new Error('Invalid public article sitemap');
  const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1].replace(/&amp;/g,'&'));
  if (urls.length>2000) throw new Error('Unexpected sitemap size');
  for (const address of urls) {
    const url=new URL(address);
    if (url.origin!==ORIGIN || !/^\/blog\/(?:[a-zA-Z0-9_-]+\/)+$/.test(url.pathname) || url.search || url.hash || /\/(?:archive)\/$/.test(url.pathname) || known.has(url.pathname)) continue;
    const response=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!response.ok) throw new Error(`Public article read failed (${response.status})`);
    const html=await response.text();
    const title=plainText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
    const bodyHtml=html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
    if(!title || !bodyHtml) throw new Error('Public article lacks title or body');
    posts.push({slug:url.pathname.split('/').filter(Boolean).at(-1),url:url.pathname,title,bodyHtml});
    known.add(url.pathname);
  }
  return posts;
}

export async function generateArtwork(post, registry, {apiKey, fetchImpl=fetch,model='gpt-image-2.5-flare'}={}) {
  if(!apiKey) throw new Error('OPENAI_API_KEY is required');
  const prompt=imagePrompt(post,Object.values(registry));
  const response=await fetchImpl('https://api.openai.com/v1/images/generations',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(300000),
    headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
    body:JSON.stringify({model,prompt,n:1,size:'1536x1024',quality:'medium',output_format:'webp',output_compression:90,background:'opaque'}),
  });
  // Never log upstream payloads, authorization headers, or a full error object.
  if(!response.ok) throw new Error(`Image generation failed (${response.status})`);
  const result=await response.json(), encoded=result.data?.[0]?.b64_json;
  if(typeof encoded!=='string' || encoded.length>40000000) throw new Error('Invalid image generation response');
  return {bytes:Buffer.from(encoded,'base64'),prompt,model};
}

async function main() {
  const root=process.cwd(), args=process.argv.slice(2), registry=await readRegistry(root);
  const limit=Number(process.env.ARTWORK_BATCH_SIZE || 10);
  if(!Number.isInteger(limit) || limit<1 || limit>100) throw new Error('ARTWORK_BATCH_SIZE must be 1 to 100');
  const local=JSON.parse(fs.readFileSync(path.join(root,'content/blog/posts.json'),'utf8')).posts;
  const posts=args.includes('--offline') ? local : await publicPosts(root);
  const pending=posts.filter(p=>!registry[artworkKey(p)]);
  console.log(`Artwork: ${posts.length} articles, ${posts.length-pending.length} ready, ${pending.length} pending.`);
  if(args.includes('--dry-run')) {for(const p of pending.slice(0,limit)) console.log(p.url || `/blog/${p.slug}/`);return;}
  if(pending.length && !process.env.OPENAI_API_KEY) throw new Error('Set the OPENAI_API_KEY repository secret before running artwork generation');
  let completed=0;
  const deadline=Date.now()+60*60*1000;
  for(const post of pending.slice(0,limit)) {
    if(Date.now()>deadline) {console.log('Run time budget reached; remaining artwork resumes next run.');break;}
    const result=await generateArtwork(post,registry,{apiKey:process.env.OPENAI_API_KEY,model:process.env.ARTWORK_MODEL || 'gpt-image-2.5-flare'});
    await installArtwork(root,post,result.bytes,registry,result);
    completed++;console.log(`Saved ${artworkKey(post)}`);
  }
  console.log(`Saved ${completed}; remaining ${pending.length-completed}. Existing illustrations were reused.`);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(error=>{console.error(error.message);process.exitCode=1;});
