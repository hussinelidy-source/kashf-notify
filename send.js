// بيبعت إشعار سداد لكل عميل عليه فلوس وفعّل الإشعارات من صفحة حسابه.
const admin = require('firebase-admin');

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!sa.project_id) { console.error('FIREBASE_SERVICE_ACCOUNT مش متضبط'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) });

const db = admin.firestore();
const BASE = (process.env.SITE_URL || '').replace(/\/$/, '');
const MIN = Number(process.env.MIN_AMOUNT || 1);
const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en-US');
const DEAD = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'];

(async () => {
  const snap = await db.collection('shares').get();
  let people = 0, sent = 0, failed = 0, removed = 0;
  for (const d of snap.docs) {
    const s = d.data();
    if (s.k === 's' || !(Number(s.net) >= MIN)) continue;
    const devs = await d.ref.collection('devices').get();
    const tokens = devs.docs.map(x => x.data().t).filter(Boolean);
    if (!tokens.length) continue;
    people++;
    const link = BASE + '/s/' + d.id;
    const res = await admin.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: 'إشعار سداد — ' + (s.cn || 'المركز'),
        body: 'المطلوب سداده لحد النهاردة ' + fmt(s.net) + ' جنيه. اضغط لعرض حسابك.'
      },
      webpush: { fcmOptions: { link }, notification: { icon: BASE + '/icon-192.png', dir: 'rtl', lang: 'ar' } }
    });
    sent += res.successCount; failed += res.failureCount;
    for (let i = 0; i < res.responses.length; i++) {
      const r = res.responses[i];
      if (r.success) continue;
      const code = r.error && r.error.code;
      if (DEAD.includes(code)) { await devs.docs[i].ref.delete(); removed++; } else console.log('فشل إرسال:', code);
    }
  }
  console.log(JSON.stringify({ عملاء: people, اتبعت: sent, فشل: failed, 'أجهزة اتشالت': removed }));
})().catch(e => { console.error(e); process.exit(1); });
