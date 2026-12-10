import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [diretorio, base] = process.argv.slice(2);
if (!diretorio || !base || !base.startsWith('/') || !base.endsWith('/')) {
  console.error('Uso: node scripts/ajustar-base.mjs <diretorio> </subcaminho/>');
  process.exit(1);
}

const regras = {
  '.html': [
    [/(\s(?:href|src|action|content|poster)=)(["'])\/(?!\/)/g, (_, atributo, aspas) => `${atributo}${aspas}${base}`],
    [/(url\(\s*["']?)\/(?!\/)/g, (_, inicio) => `${inicio}${base}`],
  ],
  '.css': [[/(url\(\s*["']?)\/(?!\/)/g, (_, inicio) => `${inicio}${base}`]],
  '.js': [[/(["'`])\/(?!\/)/g, (_, aspas) => `${aspas}${base}`]],
  '.webmanifest': [[/"\/(?!\/)/g, () => `"${base}`]],
};

async function listar(dir) {
  const resultado = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) resultado.push(...(await listar(full)));
    else resultado.push(full);
  }
  return resultado;
}

const arquivos = await listar(diretorio);
const indexHtml = await readFile(path.join(diretorio, 'index.html'), 'utf8');
if (indexHtml.includes(`"${base}`)) {
  throw new Error(`O diretório já contém ${base}; gere o site novamente antes de ajustar.`);
}

let alterados = 0;
for (const arquivo of arquivos) {
  const conjunto = regras[path.extname(arquivo)];
  if (!conjunto) continue;
  const original = await readFile(arquivo, 'utf8');
  let atualizado = original;
  for (const [padrao, substituto] of conjunto) atualizado = atualizado.replace(padrao, substituto);
  if (atualizado !== original) {
    await writeFile(arquivo, atualizado, 'utf8');
    alterados++;
  }
}

console.log(`Base ${base} aplicada em ${alterados} arquivos de ${diretorio}.`);
