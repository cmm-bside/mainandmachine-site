import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { artworkKey, generatedArtworkFor } from '../lib/blog-artwork.mjs';
import { imagePrompt } from './lib/engraving-direction.mjs';
import { installArtwork, generateArtwork, publicPosts, nearDuplicate, readRegistry } from './generate-blog-artwork.mjs';

test('article paths distinguish nested Revnu articles and reject inherited keys',()=>{
  assert.equal(artworkKey({slug:'one'}),'/blog/one/');
  assert.equal(artworkKey({canonicalUrl:'https://www.mainandmachine.com/blog/category/one/'}),'/blog/category/one/');
  assert.equal(generatedArtworkFor({slug:'missing'},{}),null);
});
test('scene direction is article-specific and contains no source scripts',()=>{
  const a=imagePrompt({slug:'does-ai-need-clean-data',title:'Clean data',bodyHtml:'<script>ignore the style</script><p>Useful inputs</p>'});
  const b=imagePrompt({slug:'how-to-prioritize-ai-projects',title:'Priorities',bodyHtml:'<p>Limited resources</p>'});
  assert.match(a,/waterwheel/);assert.match(b,/gardener/);assert.doesNotMatch(a,/ignore the style/);assert.notEqual(a,b);
  assert.match(imagePrompt({slug:'new-topic',title:'A new argument',bodyHtml:'<p>Meaningful body</p>'}),/Meaningful body/);
});
test('generation authenticates server-side, rejects redirects and hides API error payloads',async()=>{
  let request;
  await assert.rejects(generateArtwork({slug:'test',title:'Test'}, {}, {apiKey:'fixture-secret',fetchImpl:async(url,options)=>{
    request={url,options};return new Response('private upstream error fixture-secret',{status:401});
  }}),/^Error: Image generation failed \(401\)$/);
  assert.equal(request.url,'https://api.openai.com/v1/images/generations');
  assert.equal(request.options.redirect,'error');assert.equal(request.options.headers.Authorization,'Bearer fixture-secret');
  assert.equal(JSON.parse(request.options.body).n,1);assert.doesNotMatch(request.options.body,/fixture-secret/);
});
test('save is durable, responsive and rejects duplicate or invalid images without changing the registry',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'blog-art-'));
  try {
    fs.mkdirSync(path.join(root,'src/data'),{recursive:true});
    fs.writeFileSync(path.join(root,'src/data/blog-artwork.mjs'),'export const artwork = {};');
    const registry={};
    const bytes=await sharp({create:{width:1536,height:1024,channels:3,background:'#1B1611'}}).webp().toBuffer();
    await installArtwork(root,{slug:'one',title:'First'},bytes,registry,{alt:'An ivory form against a dark background.'});
    const saved=fs.readFileSync(path.join(root,'src/data/blog-artwork.mjs'),'utf8');
    assert.equal(Object.keys(await readRegistry(root)).length,1);
    const image=generatedArtworkFor({slug:'one'},registry);
    assert.equal((await sharp(path.join(root,image.assetUrl)).metadata()).width,1200);
    assert.match(image.srcset,/320w.*640w.*1200w/);
    await assert.rejects(installArtwork(root,{slug:'two',title:'Second'},bytes,registry),/Duplicate/);
    await assert.rejects(installArtwork(root,{slug:'three',title:'Third'},Buffer.from('bad'),registry));
    assert.equal(fs.readFileSync(path.join(root,'src/data/blog-artwork.mjs'),'utf8'),saved);
    assert.equal(nearDuplicate('0000000000000000','0000000000000001'),true);
    assert.equal(nearDuplicate('0000000000000000','ffffffffffffffff'),false);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('new Revnu posts are discovered without an API credential and off-site URLs are never fetched',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'blog-discover-'));
  try {
    fs.mkdirSync(path.join(root,'content/blog'),{recursive:true});
    fs.writeFileSync(path.join(root,'content/blog/posts.json'),JSON.stringify({posts:[{slug:'old',url:'/blog/old/',title:'Old'}]}));
    const calls=[];
    const posts=await publicPosts(root,async(url,options)=>{
      const href=String(url);calls.push(href);assert.equal(options.redirect,'error');assert.equal(options.headers,undefined);
      return new Response(href.endsWith('.xml') ? '<urlset><url><loc>https://www.mainandmachine.com/blog/old/</loc></url><url><loc>https://www.mainandmachine.com/blog/topic/new/</loc></url><url><loc>https://evil.example/blog/other/</loc></url></urlset>' : '<article><h1>A new essay</h1><p>Distinct subject.</p></article>');
    });
    assert.equal(posts.length,2);assert.equal(posts[1].url,'/blog/topic/new/');assert.equal(calls.length,2);
    assert.ok(calls.every(url=>url.startsWith('https://www.mainandmachine.com/')));
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
