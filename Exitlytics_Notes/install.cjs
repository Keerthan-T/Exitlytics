// From the original project root: node .\Exitlytics_Notes\install.cjs --apply
// Preview without --apply. Copy only the listed source files. Back up any replaced files first.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = fs.realpathSync(process.cwd());
const apply = process.argv.includes('--apply');
const targets = [
  "backend/accounts/ledger.js",
  "dashboard/public/exitlytics-pdf/LICENSE.txt",
  "dashboard/public/exitlytics-pdf/pdf.min.mjs",
  "dashboard/public/exitlytics-pdf/pdf.worker.min.mjs",
  "dashboard/src/Components/GmailPicker.js",
  "dashboard/src/Components/gmailFiles.js",
  "dashboard/src/Components/gmailPicker.css",
  "dashboard/src/Components/importModal.js",
  "dashboard/src/Components/noteReader.js"
];
const here = name => path.join(root,name);
function checkTarget(name) {
  let p = root;
  for (const segment of name.split('/')) {
    p = path.join(p,segment);
    let stat;
    try { stat = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (stat.isSymbolicLink()) throw new Error('Check the linked path ' + name + ' before applying the update.');
    if (p === here(name) && !stat.isFile()) throw new Error('Expected a regular file at ' + name);
  }
}
function install() {
  if (fs.realpathSync(__dirname) === root) throw new Error('Run this from your original project folder, one level above the update.');
  const missing=['dashboard/src/Components/GmailPicker.js','dashboard/src/Components/importModal.js'].concat('dashboard/src/Components/ipoFills.js','backend/accounts/ledger.js').filter(f=>!fs.existsSync(here(f)));
  if(missing.length)throw Error('Run from the project root with the Gmail update installed. Missing '+missing.join(', '));
  if(!fs.readFileSync(here('dashboard/src/app.js'),'utf8').includes('prepareReport') || fs.readFileSync(here('dashboard/src/app.js'),'utf8').includes('TEST_CMP'))throw Error('Apply Exitlytics_Import first.');
  const custom={};
  const changes = [];
  for (const name of targets) {
    checkTarget(name);
    const before = fs.existsSync(here(name)) ? fs.readFileSync(here(name)) : null;
    const after = Object.hasOwn(custom,name) ? Buffer.from(custom[name]) : fs.readFileSync(path.join(__dirname,name));
    if (before && after.equals(before)) continue;
    console.log(before ? 'Update' : 'Add   ',name);
    changes.push({name,before,after});
  }
  if (!changes.length) return console.log('All update files are already installed.');
  if (!apply) return console.log('Preview only. Add --apply to back up and install.');
  const backupRoot = path.join(os.homedir(),'Exitlytics-backups');
  fs.mkdirSync(backupRoot,{recursive:true});
  const backup = fs.mkdtempSync(path.join(backupRoot,'notes-'));
  console.log('Backup folder',backup);
  for (const {name,before} of changes) {
    if (!before) continue;
    const copy = path.join(backup,name);
    fs.mkdirSync(path.dirname(copy),{recursive:true});
    fs.writeFileSync(copy,before,{flag:'wx'});
  }
  fs.writeFileSync(path.join(backup,'ADDED-FILES.txt'),changes.filter(c => !c.before).map(c => c.name).join('\n'));
  const written = [];
  try {
    for (const change of changes) {
      const file = here(change.name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      written.push(change);
      fs.writeFileSync(file,change.after);
    }
  } catch (err) {
    for (const {name,before} of written.reverse()) {
      if (before) fs.writeFileSync(here(name),before);
      else fs.rmSync(here(name),{force:true});
    }
    throw err;
  }
  console.log('Installed', changes.length, 'files. Restart backend and dashboard with npm start.');
}
try { install(); } catch (e) { console.error(e.message); process.exitCode = 1; }