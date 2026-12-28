// Lists every file the app needs offline. Run it after adding a file: node tools/files.js
import { readdirSync, writeFileSync } from 'node:fs';

const folders = [
  'engine',
  'engine/rules',
  'samples',
  'ui',
  'ui/paper',
  'styles',
  'vendor',
  'fonts',
  'pictures',
];
const inside = folders.flatMap((folder) => readdirSync(folder).map((file) => `${folder}/${file}`));
const needed = inside.filter((file) => /\.(js|css|woff2|webp)$/.test(file)).sort();
writeFileSync(
  'files.json',
  `${JSON.stringify(['./', 'index.html', 'office.html', 'icon.svg', ...needed], null, 2)}\n`,
);
