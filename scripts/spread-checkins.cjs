// Restarts the pending personal check-ins (اطمئنان) after a backlog: every client with a pending
// check-in gets a new date, PER_DAY clients a day per owner, oldest first, Fridays skipped.
// Only `nextCheckInDate` is written; the on/off state and normal follow-ups are untouched.
// After that the usual rule applies: done -> next one 14 days later.
//
//   KEY=... node scripts/spread-checkins.cjs --start=YYYY-MM-DD [--per-day=10]      (dry run)
//   KEY=... node scripts/spread-checkins.cjs --start=YYYY-MM-DD --execute
//   KEY=... node scripts/spread-checkins.cjs --restore=<backup file>
//
// --execute writes ~/backups/spread-checkins-<time>.json first. --restore puts the old dates
// back, skipping clients whose check-in date changed since.
const fs = require('fs');
const path = require('path');
const admin = require(process.env.ADMIN_PATH || 'firebase-admin');
const PROJECT = 'sg-crm-e3a38';
const KEY = process.env.KEY;
admin.initializeApp(KEY ? { credential: admin.credential.cert(require(path.resolve(KEY))), projectId: PROJECT } : { projectId: PROJECT });
const db = admin.firestore();

const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=');
const EXECUTE = process.argv.includes('--execute');
const PER_DAY = Number(arg('per-day') || 10);
const START = arg('start');
const DAY = 86400000;
const noonCairo = (utcMidnight) => utcMidnight + 10 * 3600000; // 12:00 at UTC+2, as utils/autoFollowUp
const label = (ms) => new Date(ms).toISOString().slice(0, 10);

(async () => {
  const restoreFile = arg('restore');
  if (restoreFile) {
    const backup = JSON.parse(fs.readFileSync(path.resolve(restoreFile), 'utf8'));
    let restored = 0, skipped = 0;
    for (let i = 0; i < backup.clients.length; i += 400) {
      const rows = backup.clients.slice(i, i + 400);
      const snaps = await db.getAll(...rows.map((r) => db.collection('clients').doc(r.id)));
      const batch = db.batch(); let n = 0;
      rows.forEach((r, k) => {
        if (!snaps[k].exists || snaps[k].get('nextCheckInDate') !== r.new) { skipped++; return; }
        batch.update(snaps[k].ref, { nextCheckInDate: r.old }); n++;
      });
      if (n) await batch.commit();
      restored += n;
    }
    console.log(`restored ${restored}; skipped ${skipped} (changed since)`);
    return;
  }

  const first = Date.parse(`${START}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isInteger(PER_DAY) || PER_DAY < 1) throw new Error('need --start=YYYY-MM-DD and a positive --per-day');
  if (noonCairo(first) < Date.now()) throw new Error('--start must not be in the past');

  const snap = await db.collection('clients').where('nextCheckInDate', '>', 0).select('nextCheckInDate', 'salesAgentId', 'autoFollowUp').get();
  const owners = {};
  snap.docs.filter((d) => d.get('autoFollowUp.enabled') === true).forEach((d) => {
    (owners[d.get('salesAgentId') || ''] ||= []).push({ id: d.id, old: d.get('nextCheckInDate') });
  });

  const rows = [];
  for (const [owner, list] of Object.entries(owners)) {
    list.sort((a, b) => a.old - b.old || a.id.localeCompare(b.id));
    let day = first, used = 0;
    const perDay = {};
    for (const c of list) {
      if (used === PER_DAY) { day += DAY; used = 0; }
      if (new Date(day).getUTCDay() === 5) day += DAY;
      rows.push({ ...c, new: noonCairo(day) }); used++;
      perDay[label(day)] = (perDay[label(day)] || 0) + 1;
    }
    console.log(`owner ${owner.slice(0, 5)}: ${list.length} clients`, perDay);
  }
  console.log(`total ${rows.length}`);
  if (!EXECUTE) { console.log('dry run, nothing written (pass --execute)'); return; }
  if (!rows.length) return;

  const dir = path.join(process.env.HOME || '.', 'backups'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `spread-checkins-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ at: Date.now(), project: PROJECT, start: START, perDay: PER_DAY, clients: rows }, null, 1));
  console.log(`backup saved: ${file}`);
  for (let i = 0; i < rows.length; i += 400) {
    const batch = db.batch();
    rows.slice(i, i + 400).forEach((r) => batch.update(db.collection('clients').doc(r.id), { nextCheckInDate: r.new }));
    await batch.commit();
  }
  await db.collection('logs').add({ userId: 'system:migrate', userName: 'سكريبت توزيع الاطمئنان',
    action: `إعادة توزيع مواعيد الاطمئنان لـ ${rows.length} عميل من ${START} (${PER_DAY} في اليوم لكل مسؤول). النسخة الاحتياطية: ${path.basename(file)}`,
    targetId: 'MIGRATION', targetName: 'check-ins', timestamp: Date.now() });
  console.log(`done. undo: node scripts/spread-checkins.cjs --restore=${file}`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
