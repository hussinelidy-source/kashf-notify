// كل يوم الصبح: يفكّر صاحب المركز بمواعيد التحصيل اللي جه ميعادها.
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const BASE = (process.env.SITE_URL || '').replace(/\/$/, '');

(async () => {
  const db = admin.firestore();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const due = (await db.collection('rem').get()).docs.map(d => d.data()).filter(r => r.d && r.d <= today);
  const devs = (await db.collection('ownerDevices').get()).docs;
  const tokens = devs.map(d => d.data().t).filter(Boolean);
  if (!due.length || !tokens.length) return;
  const res = await admin.messaging().sendEachForMulticast({
    tokens,
    notification: { title: 'مواعيد تحصيل: ' + due.length, body: due.slice(0, 5).map(r => r.name + (r.a ? ' — ' + r.a + ' جنيه' : '')).join('\n') },
    webpush: { fcmOptions: { link: BASE + '/' }, notification: { icon: BASE + '/icon-192.png', dir: 'rtl', lang: 'ar' } }
  });
  console.log(JSON.stringify({ sent: res.successCount, failed: res.failureCount }));
})().catch(e => { console.error(e.code || 'error'); process.exit(1); });
