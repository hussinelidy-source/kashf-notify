// بينفذ طلبات حذف الحسابات وتغيير الباسورد اللي المالك بعتها من البرنامج.
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const PROTECTED = ['hussinelidy@gmail.com', 'husien@gmail.com'];

(async () => {
  const snap = await admin.firestore().collection('userReqs').get();
  for (const d of snap.docs) {
    const r = d.data();
    try {
      if (PROTECTED.includes(d.id)) throw { code: 'حساب محمي' };
      const u = await admin.auth().getUserByEmail(d.id);
      if (r.action === 'delete') await admin.auth().deleteUser(u.uid);
      else if (r.action === 'password') {
        await admin.auth().updateUser(u.uid, { password: r.pw });
        await admin.auth().revokeRefreshTokens(u.uid);
      }
      await d.ref.delete();
    } catch (e) {
      if (r.action === 'delete' && e.code === 'auth/user-not-found') await d.ref.delete();
      else await d.ref.update({ err: e.code || 'خطأ', pw: admin.firestore.FieldValue.delete() });
    }
  }
})().catch(e => { console.error(e.code || 'error'); process.exit(1); });
