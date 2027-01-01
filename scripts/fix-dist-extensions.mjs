import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const distDir = path.resolve(process.cwd(), 'dist');
const KNOWN_EXT_RE = /\.(?:mjs|cjs|js|json|node)$/i;
const SPECIFIER_RE = /(from\s+|import\s*\(\s*)(['"])(\.\.?\/[^'"]+)(\2)/g;

function walkJsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

function resolveWithExtension(fromFile, specifier) {
  if (KNOWN_EXT_RE.test(specifier)) {
    return specifier;
  }
  const baseDir = path.dirname(fromFile);
  const candidate = path.resolve(baseDir, specifier);
  if (fs.existsSync(`${candidate}.js`)) {
    return `${specifier}.js`;
  }
  if (fs.existsSync(path.join(candidate, 'index.js'))) {
    return `${specifier.replace(/\/$/, '')}/index.js`;
  }
  return specifier;
}

if (!fs.existsSync(distDir)) {
  throw new Error(`dist directory not found: ${distDir}`);
}

let updatedFiles = 0;
let updatedImports = 0;

for (const file of walkJsFiles(distDir)) {
  const original = fs.readFileSync(file, 'utf8');
  let fileChanges = 0;
  const rewritten = original.replace(SPECIFIER_RE, (full, prefix, quote, specifier, closeQuote) => {
    const next = resolveWithExtension(file, specifier);
    if (next === specifier) {
      return full;
    }
    fileChanges += 1;
    return `${prefix}${quote}${next}${closeQuote}`;
  });
  if (fileChanges > 0) {
    fs.writeFileSync(file, rewritten, 'utf8');
    updatedFiles += 1;
    updatedImports += fileChanges;
  }
}

process.stdout.write(`Rewrote ${updatedImports} relative imports in ${updatedFiles} dist files.\n`);
