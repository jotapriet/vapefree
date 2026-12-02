import {mkdir,copyFile,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {publicConfig} from './config-validation.js';
try{process.loadEnvFile('.env.local')}catch(error){if(error.code!=='ENOENT')throw error}
const config=publicConfig(process.env);
await mkdir('dist',{recursive:true});
await build({entryPoints:['app.js'],bundle:true,format:'esm',target:['es2022'],outfile:'dist/app.js',minify:true,
 plugins:[{name:'public-cloud-config',setup(builder){builder.onLoad({filter:/cloud-config\.js$/},()=>({contents:`export const cloudConfig=${JSON.stringify(config)}`,loader:'js'}))}}]});
const files=['index.html','model.js','wellbeing.js','wellbeing-ui.js','sounds.js','style.css','icon.svg','manifest.webmanifest'];
await Promise.all(files.map(file=>copyFile(file,`dist/${file}`)));
const assets=['app.js',...files];
const content=await Promise.all(assets.map(file=>readFile(`dist/${file}`)));
const hash=createHash('sha256');for(const buffer of content)hash.update(buffer);
const version=hash.digest('hex').slice(0,16);
let worker=await readFile('sw.js','utf8');
worker=worker.replace(/const CACHE=.*?;/,`const CACHE='vapefree-${version}';`);
worker=worker.replace(/const ASSETS=.*?;/,`const ASSETS=${JSON.stringify(['./',...assets.map(file=>'./'+file)])};`);
await writeFile('dist/sw.js',worker);
console.log(`VapeFree preparado en dist/ · nube ${config.url?'configurada':'desactivada (modo local)'}`);
