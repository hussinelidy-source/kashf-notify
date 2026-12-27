// بيبعت إشعار فوري للعملاء عن الحركات اللي اتضافت (المستندات الجديدة في notifs).
const admin = require('firebase-admin');

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!sa.project_id) { console.error('FIREBASE_SERVICE_ACCOUNT مش متضبط'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) });

const db = admin.firestore();
const BASE = (process.env.SITE_URL || '').replace(/\/$/, '');
const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en-US');
const DEAD = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'];

const amtL = (m, d) => (m ? fmt(m) + ' جنيه عليك' : '') + (m && d ? ' و ' : '') + (d ? fmt(d) + ' جنيه سداد' : '');
function line(r) {
  if (r.k === 'del') return 'اتلغت حركة «' + (r.s || '') + '»: ' + amtL(r.m, r.d);
  if (r.k === 'edit') return 'اتعدلت حركة «' + (r.s || '') + '»: كانت ' + amtL(r.m0, r.d0) + ' وبقت ' + amtL(r.m, r.d);
  const a = [];
  if (r.m) a.push((r.s || 'حركة') + ': ' + fmt(r.m) + ' جنيه عليك');
  if (r.d) a.push((r.s || 'سداد') + ': ' + fmt(r.d) + ' جنيه سداد، شكراً');
  return a.join(' — ');
}
const netTxt = n => n > 0 ? fmt(n) + ' جنيه عليك' : n < 0 ? fmt(-n) + ' جنيه ليك' : 'مسدّد ✓';

(async () => {
  const snap = await db.collection('notifs').where('sent', '==', false).get();
  const groups = {};
  snap.docs.forEach(d => { const x = d.data(); (groups[x.tok] = groups[x.tok] || []).push({ ref: d.ref, x }); });
  let customers = 0, sent = 0, failed = 0, removed = 0, noDev = 0;
  for (const tok of Object.keys(groups)) {
    const items = groups[tok].sort((a, b) => a.x.at - b.x.at);
    const rows = [].concat(...items.map(i => i.x.r || []));
    const net = items[items.length - 1].x.net;
    const share = await db.doc('shares/' + tok).get();
    let note = '';
    if (!share.exists) note = 'اللينك اتوقف';
    else {
      const devs = await share.ref.collection('devices').get();
      const tokens = devs.docs.map(x => x.data().t).filter(Boolean);
      if (!tokens.length) { note = 'العميل مفعلش الإشعارات'; noDev++; }
      else {
        customers++;
        const sp = items.some(i => i.x.sup);
        const shown = rows.slice(0, 3).map(r => sp ? [r.m ? 'توريد ' + fmt(r.m) + ' جنيه' : '', r.d ? 'دفعنالك ' + fmt(r.d) + ' جنيه' : ''].filter(Boolean).join(' — ') : line(r)).filter(Boolean);
        const more = rows.length > 3 ? ' + ' + (rows.length - 3) + ' حركات تانية' : '';
        const body = shown.join('\n') + more + '\nالرصيد الحالي: ' + (sp ? (net > 0 ? fmt(net) + ' جنيه ليك' : net < 0 ? fmt(-net) + ' جنيه عليك' : 'مسدّد ✓') : netTxt(net));
        const res = await admin.messaging().sendEachForMulticast({
          tokens,
          notification: { title: 'تحديث على حسابك — ' + ((share.data() || {}).cn || 'المركز'), body },
          webpush: { fcmOptions: { link: BASE + '/s/' + tok }, notification: { icon: BASE + '/icon-192.png', dir: 'rtl', lang: 'ar' } }
        });
        sent += res.successCount; failed += res.failureCount;
        for (let i = 0; i < res.responses.length; i++) {
          const r = res.responses[i];
          if (r.success) continue;
          const code = r.error && r.error.code;
          if (DEAD.includes(code)) { await devs.docs[i].ref.delete(); removed++; } else console.log('فشل إرسال:', code);
        }
      }
    }
    for (const i of items) await i.ref.update({ sent: true, sentAt: Date.now(), note });
  }
  // تنظيف: امسح اللي اتبعت من أكتر من 3 أيام
  const old = await db.collection('notifs').where('sent', '==', true).get();
  const cut = Date.now() - 3 * 86400000;
  for (const d of old.docs) if ((d.data().sentAt || 0) < cut) await d.ref.delete();
  console.log(JSON.stringify({ عملاء: customers, اتبعت: sent, فشل: failed, 'أجهزة اتشالت': removed, 'من غير إشعارات': noDev }));
})().catch(e => { console.error(e); process.exit(1); });
