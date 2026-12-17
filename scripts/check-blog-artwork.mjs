import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { artwork } from '../src/data/blog-artwork.mjs';

const seen=new Set();
for(const [key,entry] of Object.entries(artwork)) {
  if(!/^\/blog\/(?:[A-Za-z0-9_-]+\/)+$/.test(key) || !entry.alt || !entry.sha256) throw new Error('Invalid artwork metadata');
  if(seen.has(entry.sha256)) throw new Error('Repeated artwork in manifest');
  seen.add(entry.sha256);
  if(!/^\/images\/editorial\/engravings\/[a-f0-9-]+-1200\.webp$/.test(entry.assetUrl)) throw new Error('Invalid artwork path');
  const base=entry.assetUrl.replace(/-1200\.webp$/,'');
  if(entry.srcset !== [320,640,1200].map(w=>`${base}-${w}.webp ${w}w`).join(', ')) throw new Error('Invalid responsive artwork');
  for(const width of [320,640,1200]) {
    const file=path.join(process.cwd(),`${base.slice(1)}-${width}.webp`);
    if(!fs.existsSync(file)) throw new Error('Missing artwork asset');
    const meta=await sharp(file).metadata();
    if(meta.width!==width || meta.height!==Math.round(width*2/3) || meta.format!=='webp') throw new Error('Invalid artwork dimensions');
  }
}
console.log(`Validated ${seen.size} unique responsive illustrations.`);
