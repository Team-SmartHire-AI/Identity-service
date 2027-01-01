import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const preloadUrl = pathToFileURL(path.join(currentDir, 'preload-sanitize-html.mjs')).href;
const preloadFlag = `--import=${preloadUrl}`;
const existingNodeOptions = process.env.NODE_OPTIONS?.trim() ?? '';
const nodeOptions = existingNodeOptions.includes(preloadFlag)
  ? existingNodeOptions
  : [existingNodeOptions, preloadFlag].filter(Boolean).join(' ');

const require = createRequire(import.meta.url);
const playwrightCli = require.resolve('@playwright/test/cli');

execFileSync(process.execPath, [playwrightCli, 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
  },
});
