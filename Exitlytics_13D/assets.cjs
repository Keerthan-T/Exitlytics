'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
for(const app of ['frontend','dashboard']){
  const dir=path.join(root,app,'build');
  const prefix=app==='dashboard'?'/dashboard/':'/';
  const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
  const paths=[...html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)].map(m=>m[1].split(/[?#]/)[0])
    .filter(p=>p.startsWith('/')&&!p.startsWith('//')&&/\.(?:js|css|svg|mjs|ico|json)$/i.test(p));
  if(!paths.some(p=>p.startsWith(prefix+'static/js/')))throw Error('Missing entry script at '+prefix+'static/js/');
  if(app==='dashboard'&&fs.existsSync(path.join(root,app,'src/Components/noteReader.js'))){
    for(const file of ['pdf.min.mjs','pdf.worker.min.mjs'])paths.push(prefix+'exitlytics-pdf/'+file);
  }
  for(const p of paths){
    if(!p.startsWith(prefix))throw Error(app+' has an incorrect public path: '+p);
    const f=path.resolve(dir,p.slice(prefix.length));
    if(!f.startsWith(dir+path.sep)||!fs.existsSync(f)||!fs.statSync(f).size)throw Error('Missing or empty asset: '+p);
  }
  console.log(app+' assets verified at '+prefix+' ('+paths.length+')');
}
