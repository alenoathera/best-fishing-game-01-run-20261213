import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT = resolve(import.meta.dirname);
const OUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryDir(name: string): void {
  const src = join(ROOT, name);
  const dst = join(OUT_DIR, name);
  if (!existsSync(src)) {
    console.error(`Missing required directory: ${src}`);
    process.exit(1);
  }
  cpSync(src, dst, { recursive: true, force: true });
}

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const name of ['game', 'screenshots', 'dossier.json']) {
    rmSync(join(OUT_DIR, name), { recursive: true, force: true });
  }

  copyEntryDir('game');
  copyEntryDir('screenshots');

  try {
    const dossierBytes = buildDossier(OUT_DIR, CAPS);
    const dossierPath = join(OUT_DIR, 'dossier.json');
    writeFileSync(dossierPath, dossierBytes);
    console.log(`Built ${dossierPath} (${dossierBytes.byteLength} bytes)`);
  } catch (err) {
    if (err instanceof DossierError) {
      const tag = err.limit ? ` [${err.limit}]` : '';
      console.error(`Dossier refusal${tag}: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}

main();
