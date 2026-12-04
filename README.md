# NAR CASTING & MENAJERLİK — Web sitesi ve yönetim paneli (Aşama 2)

Bağımlılıksız Node.js uygulaması (Node 22.5+). Veritabanı: SQLite (`data/nar.sqlite`), yüklemeler: `data/uploads/`.

## Çalıştırma (Windows)
1. `Baslat.bat` dosyasına çift tıklayın (siyah pencere açılır, kapatmayın).
2. İlk çalıştırmada pencerede **kurulum adresi** yazar (tarayıcı otomatik açılır). Orada yönetici e-posta ve şifrenizi belirleyin.
3. Site: http://localhost:3000 — Yönetim: http://localhost:3000/yonetim/

Komut satırı: `npm start`, `npm run create-admin`, `npm run backup`, `npm test`.

## Güvenlik özeti
- Şifreler scrypt ile özetlenir; kodda/yapılandırmada şifre veya anahtar yok (`data/secret.key` ilk çalışmada rastgele üretilir — paylaşmayın).
- Oturum çerezi HttpOnly + SameSite=Lax (HTTPS arkasında `COOKIE_SECURE=1` ile Secure). CSRF jetonları, Origin denetimi, hız sınırı, honeypot.
- Yüklemeler web kökünün dışında; tür (magic byte), boyut, ölçü kontrolü; SVG kabul edilmez; rastgele dosya adları.
- Doğum tarihi, iletişim bilgileri, notlar ve başvuru dosyaları yalnızca yönetim panelinde.

## Yayına alırken
`HOST=0.0.0.0`, HTTPS (ters proxy) + `COOKIE_SECURE=1 TRUST_PROXY=1`, `data/` klasörünü düzenli yedekleyin, KVKK metnini hukuk danışmanına inceletin, Site İçeriği'nden gerçek site adresini girin.

## Taslak site (GitHub Pages)
`docs/` klasörü, sunucusuz çalışan statik taslak önizlemedir (formlar gönderilmez). Gerçek site için Node sunucusu kullanılır. Bu depoda veri, veritabanı veya şifre yoktur.
