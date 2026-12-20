// Offline installer checks use temporary example projects only.
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

function project(t, extension='js') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'exitlytics-check-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir='dashboard/src/Components/';
  const file=p=>path.join(root,p);
  const put=(p,s)=>{fs.mkdirSync(path.dirname(file(p)),{recursive:true});fs.writeFileSync(file(p),s)};
  const read=p=>fs.readFileSync(file(p),'utf8');
  const app='frontend/src/App.'+extension;
  for (const name of fs.readdirSync(path.join(__dirname,dir))) put(dir+name,'previous '+name);
  for (const name of ['listingComparison','exitSimulation','historyCache','historyApi','exitAnalysis']) {
    put('dashboard/src/utils/'+name+'.js','unchanged');
  }
  put(dir+'navbar.js','const key="tradelens:cache"; const brand=<h1>Trade<span className="green">Lens</span></h1>');
  put(dir+'footer.js','const footer=<footer>© 2026 TradeLens</footer>');
  put('dashboard/public/index.html','<title>TradeLens</title><link href="existing.css">');
  put('dashboard/.env','TEST_UNCHANGED=1');
  put(dir+'home.js','Original');
  put('frontend/src/'+(extension==='js'?'index.js':'main.jsx'),"import App from './App';");
  put(app,'export default function App(){return <main>Old landing page</main>}');
  put(extension==='js'?'frontend/public/index.html':'frontend/index.html','<title>React App</title>');
  const run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'install.cjs'),...args], {
    cwd:root,encoding:'utf8',env:{...process.env,HOME:root,USERPROFILE:root}
  });
  return {file,put,read,run,app,dir};
}
test('Preview leaves the project and backups untouched',t=>{
  const {run,file,read,dir}=project(t);
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/Preview only/);
  assert.equal(read(dir+'listingDay.js'),'previous listingDay.js');
  assert.equal(fs.existsSync(file('Exitlytics-backups')),false);
});
for(const extension of ['js','jsx']) test('Back up, install, verify and repeat for .'+extension,t=>{
  const {file,run,read,dir,app}=project(t,extension);
  const before=read(app);
  const installed=run('--apply');
  assert.equal(installed.status,0,installed.stderr);
  const folders=fs.readdirSync(file('Exitlytics-backups'));
  const saved='Exitlytics-backups/'+folders[0]+'/';
  assert.equal(read(saved+app),before);
  assert.equal(read(saved+dir+'listingDay.js'),'previous listingDay.js');
  assert.match(read(saved+'files-added.txt'),/ExitlyticsLanding.jsx/);
  assert.match(read(dir+'navbar.js'),/>Exit<span className="green">lytics/);
  assert.match(read(dir+'navbar.js'),/tradelens:cache/);
  assert.match(read(dir+'footer.js'),/2026 Exitlytics/);
  assert.match(read('dashboard/public/index.html'),/Exitlytics \| Dashboard<\/title><link/);
  assert.equal(read(dir+'home.js'),'Original');
  assert.equal(read('dashboard/.env'),'TEST_UNCHANGED=1');
  assert.match(read(app),/ExitlyticsLanding/);
  assert.match(read('frontend/src/ExitlyticsLanding.jsx'),/localhost:3001/);
  assert.match(read(dir+'listingDay.css'),/ld-target/);
  assert.match(run('--apply').stdout,/No file changes needed/);
  assert.equal(fs.readdirSync(file('Exitlytics-backups')).length,1);
});
test('Custom routes are preserved and the manual integration is reported',t=>{
  const {app,put,read,run}=project(t);
  const router='const content=<Routes><Route path="/" element={<Home/>}/></Routes>';
  put(app,router);
  const result=run('--apply');
  assert.equal(result.status,0,result.stderr);
  assert.equal(read(app),router);
  assert.match(result.stdout,/Custom frontend/);
  assert.match(read('frontend/src/ExitlyticsLanding.jsx'),/ExitlyticsLanding/);
});
test('Dashboard-only updates leave both the name and landing entry unchanged',t=>{
  const {app,read,run,dir}=project(t);
  const before=read(app);
  assert.equal(run('--apply','--dashboard-only').status,0);
  assert.equal(read(app),before);
  assert.match(read(dir+'navbar.js'),/>Trade<span/);
  assert.match(read(dir+'listingDay.css'),/ld-target/);
});
test('A missing prerequisite fails before any replacement',t=>{
  const {run,file,dir,read}=project(t);
  fs.unlinkSync(file('dashboard/src/utils/listingComparison.js'));
  assert.notEqual(run('--apply').status,0);
  assert.equal(read(dir+'listingDay.js'),'previous listingDay.js');
});
