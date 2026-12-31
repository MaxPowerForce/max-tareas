import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Solo se muestran nombres de archivo y líneas, nunca valores detectados.
const patterns = [
  ['clave privada', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['token GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['token Notion', /\b(?:secret_|ntn_)[A-Za-z0-9]{20,}/],
  ['token Cloudflare', /\b(?:cfut_|cfat_)[A-Za-z0-9_-]{20,}/],
  ['clave AWS', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['credenciales en URL', /https?:\/\/[^/\s:@]+:[^/\s@]+@/],
];
const files = process.argv[2] === '--files' ? process.argv.slice(3)
  : execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
let found = false;
for (const file of files) {
  if (/(^|\/)(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?)$/.test(file) &&
      !/\.(?:example|sample|template)$/.test(file) || /\.(?:pem|key)$/i.test(file)) {
    console.error(`${file}: archivo de credenciales`);
    found = true;
    continue;
  }
  const contents = readFileSync(file);
  if (contents.includes(0)) continue;
  for (const [index, line] of contents.toString('utf8').split('\n').entries()) {
    for (const [kind, pattern] of patterns) {
      if (pattern.test(line)) {
        console.error(`${file}:${index + 1}: ${kind}`);
        found = true;
      }
    }
  }
}
if (found) process.exitCode = 1;
else console.log('No se detectaron credenciales con los patrones configurados.');
