// Compile MindAR targets.mind from the 3 label images.
// Order MUST match TARGETS array in js/ar.js: Aram(0), Pap(1), Tigran(2)
import { OfflineCompiler } from 'mind-ar/src/image-target/offline-compiler.js';
import { loadImage } from '@napi-rs/canvas';
import { writeFileSync } from 'fs';
import { resolve } from 'path';

const IMAGES = [
  'assets/images/AramLabel.jpg',
  'assets/images/PapLabel.jpg',
  'assets/images/TigranLabel.jpg',
];

console.log('[compile] Loading images...');
const images = await Promise.all(IMAGES.map(p => loadImage(resolve(p))));
console.log('[compile] Images loaded:', images.map((im, i) => `${IMAGES[i]}: ${im.width}x${im.height}`).join(', '));

const compiler = new OfflineCompiler();
console.log('[compile] Compiling targets...');

await compiler.compileImageTargets(images, (progress) => {
  process.stdout.write(`\r[compile] Progress: ${progress.toFixed(1)}%   `);
});
console.log('\n[compile] Export...');

const buffer = compiler.exportData();
writeFileSync('assets/targets/targets.mind', Buffer.from(buffer));
console.log('[compile] Done → assets/targets/targets.mind (' + (buffer.byteLength / 1024).toFixed(1) + ' KB)');
