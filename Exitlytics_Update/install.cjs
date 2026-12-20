// From your project root run node Exitlytics_Update/install.cjs for a preview.
// Only --apply writes changes. No downloads, dependency installs or .env edits.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const dashboardOnly = args.includes('--dashboard-only');
const root = process.cwd();
const target = rel => path.join(root, rel);
const exists = rel => fs.existsSync(target(rel));
const read = rel => fs.readFileSync(target(rel),'utf8');
const updates = [];
const notes = [];
function stage(file, text) {
  const before = exists(file) ? read(file) : null;
  if (before === text) return;
  const dest = target(file);
  // Don't follow project links out of the project during a patch.
  const real = fs.realpathSync(before === null ? path.dirname(dest) : dest);
  const rel = path.relative(fs.realpathSync(root),real);
  if (rel.startsWith('..') || path.isAbsolute(rel) || (before != null && fs.lstatSync(dest).isSymbolicLink())) {
    throw Error('Check the linked path '+file);
  }
  updates.push({file, before, text});
}
function fromZip(file) {
  stage(file, fs.readFileSync(path.join(__dirname, file),'utf8'));
}
function setTitle(folder, title) {
  const name = [folder+'/public/index.html',folder+'/index.html'].find(exists);
  if (name) stage(name, read(name).replace(/<title>[^<]*<\/title>/i,'<title>'+title+'</title>'));
}
function dashboard() {
  const components = 'dashboard/src/Components/';
  for (const file of ['listingComparison','exitSimulation','historyCache','historyApi','exitAnalysis']) {
    if (!exists('dashboard/src/utils/'+file+'.js')) throw Error('Missing '+file+'.js. Run this in the project root after installing the Listing Day update.');
  }
  for (const file of ['ipoHistoryPanel.js','listingDay.js','listingDay.css','exitSimulator.js','exitSimulator.css']) {
    if (!exists(components+file)) throw Error('Check your previous dashboard version. Missing '+components+file);
    fromZip(components+file);
  }
  if (dashboardOnly) return;
  setTitle('dashboard','Exitlytics | Dashboard');
  // Rename the visible wordmark only. Never change storage keys, API paths or imports.
  const names = fs.readdirSync(target(components)).filter(n=>/^(navbar|footer)\.jsx?$/i.test(n));
  if (!names.some(n=>/^navbar/i.test(n))) notes.push('Navbar source not detected. Check the visible dashboard name manually.');
  for (const name of names) {
    const file = components+name;
    const before = read(file);
    const changed = before
      .replace(/>Trade(\s*<span\b[^>]*>)Lens(<\/span>)/g,'>Exit$1lytics$2')
      .replace(/>Trade(<\/span>\s*<span\b[^>]*>)Lens(\s*<\/span>)/g,'>Exit$1lytics$2')
      .replace(/>([^<>{}\n]*?)\bTradeLens\b(?=[^<>{}\n]*<)/g,'>$1Exitlytics');
    if (before===changed && !/Exitlytics|>Exit\s*</.test(changed)) notes.push('Check the display name in '+file+'. Custom markup was left intact.');
    stage(file,changed);
  }
}
function landing() {
  const dir='frontend/src/';
  if (!exists(dir)) {
    notes.push('The frontend folder was not found. See the manual landing page instructions.');
    return;
  }
  for(const file of ['ExitlyticsLanding.jsx','exitlytics.css']) fromZip(dir+file);
  const names=fs.readdirSync(target(dir));
  const apps=names.filter(n=>/^app\.jsx?$/i.test(n));
  const entry=names.find(n=>/^(main|index)\.jsx?$/i.test(n));
  const usesApp=entry && /import\s+App\s+from\s*['"]\.\/app(?:\.jsx?)?['"]/i.test(read(dir+entry));
  const router=/<Route[s]?\b|create(?:Browser|Hash|Memory)Router|RouterProvider|useRoutes\s*\(|<Switch\b/;
  const next="export { default } from './ExitlyticsLanding';\n";
  if (apps.length===1 && usesApp && !router.test(read(dir+apps[0])) && !router.test(read(dir+entry))) {
    if (read(dir+apps[0])!==next) console.log('The standard frontend entry will switch to the new landing page. Use --dashboard-only to keep your current frontend.');
    stage(dir+apps[0],next);
    setTitle('frontend','Exitlytics | Intelligent Post-Trade Analytics');
  } else {
    notes.push('Custom frontend entry or router detected. The new landing component is supplied separately. See the route instructions in READ-ME-FIRST.txt.');
  }
}
function run() {
  if (args.some(a=>!['--apply','--dashboard-only'].includes(a))) throw Error('Supported options are --apply and --dashboard-only.');
  if (path.resolve(root) === path.resolve(__dirname) || !exists('dashboard/src')) {
    throw Error('Open a terminal in your project folder containing dashboard and frontend. Run node Exitlytics_Update/install.cjs from there.');
  }
  dashboard();
  if (!dashboardOnly) landing();
  for (const note of notes) console.log(note);
  if (!updates.length) { console.log('No file changes needed.'); return; }
  for (const u of updates) console.log((u.before===null?'Add     ':'Replace ')+u.file);
  if (!apply) { console.log('Preview only. Add --apply to install with a backup.'); return; }
  const base=path.join(os.homedir(),'Exitlytics-backups');
  fs.mkdirSync(base,{recursive:true});
  const backup=fs.mkdtempSync(path.join(base,new Date().toISOString().replace(/[:.]/g,'-')+'-'));
  console.log('Backup folder '+backup);
  for (const u of updates) {
    if (u.before===null) continue;
    const copy=path.join(backup,u.file);
    fs.mkdirSync(path.dirname(copy),{recursive:true});
    fs.copyFileSync(target(u.file),copy);
  }
  fs.writeFileSync(path.join(backup,'files-added.txt'), updates.filter(u=>u.before===null).map(u=>u.file).join('\n'));
  const attempted=[];
  try {
    for (const u of updates) {
      attempted.push(u);
      fs.writeFileSync(target(u.file),u.text);
      if (read(u.file)!==u.text) throw Error('Verification failed for '+u.file);
    }
  } catch (err) {
    for (const u of attempted.reverse()) {
      try {
        if (u.before===null) fs.rmSync(target(u.file),{force:true});
        else fs.copyFileSync(path.join(backup,u.file),target(u.file));
      } catch { console.error('Restore manually from backup for '+u.file); }
    }
    throw err;
  }
  console.log('Applied and verified '+updates.length+' files. Restart the updated React apps.');
}
try { run(); } catch (e) { console.error(e.message); process.exitCode=1; }
