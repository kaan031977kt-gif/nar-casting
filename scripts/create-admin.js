// Komut satırından yönetici oluşturur: node scripts/create-admin.js
// Şifre ekranda istenir (koda/dosyaya yazılmaz). E-posta ve ad, ortam değişkeniyle de verilebilir.
const readline = require('readline');
const auth = require('../server/auth');
const { db } = require('../server/db');
const util = require('../server/util');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((r) => rl.question(q, r));

(async () => {
  const name = process.env.ADMIN_NAME || (await ask('Ad Soyad: ')).trim();
  const email = (process.env.ADMIN_EMAIL || (await ask('E-posta: '))).trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || (await ask('Şifre (en az 10 karakter, harf ve rakam): '));
  rl.close();
  if (!util.isEmail(email)) throw new Error('Geçerli bir e-posta girin.');
  const problem = auth.passwordProblem(password, email);
  if (problem) throw new Error(problem);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new Error('Bu e-posta ile bir kullanıcı zaten var.');
  const id = await auth.createUser({ email, name, password, role: 'admin' });
  console.log(`Yönetici oluşturuldu (id ${id}): ${email}`);
})().catch((e) => { console.error('Hata:', e.message); process.exit(1); });
