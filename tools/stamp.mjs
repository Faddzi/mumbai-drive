// Puts a content hash on the game.js script tag so browsers never use an old cached copy.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const v = createHash('sha1').update(readFileSync('game.js')).digest('hex').slice(0, 10);
const html = readFileSync('index.html', 'utf8').replace(/src="game\.js(\?v=[^"]*)?"/, `src="game.js?v=${v}"`);
writeFileSync('index.html', html);
console.log('game.js?v=' + v);
