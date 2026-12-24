// game.json with the untracked game.local.json merged over it (docs/10 §3). A public repo keeps test and placeholder ids in game.json;
// the real store, ad and console ids live in game.local.json on the build machine. A private repo needs no second file.
// Objects merge key by key; any other value in game.local.json replaces the one in game.json.
// Every tool that builds, checks or uploads a package reads the game through this file, never game.json alone.
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObj(v) && isObj(base[k]) ? merge(base[k], v) : v;
  return out;
}
function load(root) {
  const read = (name) => JSON.parse(readFileSync(join(root, name), 'utf8'));
  return existsSync(join(root, 'game.local.json')) ? merge(read('game.json'), read('game.local.json')) : read('game.json');
}

module.exports = load(join(__dirname, '..', '..'));
// Not enumerable: the exported object stays the plain game config
Object.defineProperty(module.exports, 'load', { value: load });
