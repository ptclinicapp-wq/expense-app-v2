const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist');
fs.mkdirSync(out,{recursive:true});
const assets=['index.html','styles.css','modern.css','storage.js','boot.js','finance-core.js','modern-core.js','app.js','modern.js','sw.js','manifest.webmanifest','icon.svg','apple-touch-icon.png','icon-192.png','icon-512.png'];
for(const f of assets){const from=path.join(root,f);if(fs.existsSync(from))fs.copyFileSync(from,path.join(out,f));}
fs.mkdirSync(path.join(out,'vendor'),{recursive:true});
for(const f of ['exceljs.min.js','exceljs.LICENSE.txt'])fs.copyFileSync(path.join(root,'vendor',f),path.join(out,'vendor',f));
const hash=crypto.createHash('sha256');for(const f of assets.filter(f=>f!=='sw.js'))if(fs.existsSync(path.join(out,f)))hash.update(fs.readFileSync(path.join(out,f)));
const sw=fs.readFileSync(path.join(out,'sw.js'),'utf8').replace(/const CACHE='[^']+';/,`const CACHE='krapao-rao-shell-${hash.digest('hex').slice(0,12)}';`);fs.writeFileSync(path.join(out,'sw.js'),sw);
console.log('Static build ready: dist/ (no personal records or backups included)');
