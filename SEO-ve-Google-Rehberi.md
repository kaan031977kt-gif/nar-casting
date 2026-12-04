# SEO ve Google Search Console Rehberi — NAR CASTING & MENAJERLİK

Hepsi ücretsizdir. Panel içinde aynı yönergeler **Yönetim > SEO & Google** sayfasında da bulunur.

## 1. Alan adını girin
Yönetim > **Site İçeriği** > "Site adresi" alanına gerçek alan adınızı yazın (ör. `https://alanadiniz.com`).
Bu girilene kadar canonical, sitemap ve paylaşım adresleri üretilmez (örnek adres kullanılmaz).

## 2. Search Console'da mülk ekleyin
1. https://search.google.com/search-console → Google hesabınızla girin.
2. **Mülk ekle → URL öneki** → `https://alanadiniz.com/`
3. Doğrulama (birini seçin):
   - **HTML etiketi:** Google'ın verdiği `content="..."` kodunu **SEO & Google** sayfasındaki Yöntem A alanına yapıştırıp kaydedin.
   - **HTML dosyası:** Google'ın verdiği dosya adını (ör. `google1234567890abcdef.html`) Yöntem B alanına yazıp kaydedin. Dosya içeriğini site kendisi üretir.
   - **DNS (alan adı mülkü):** Alan adı sağlayıcınızda TXT kaydı ekleyin; sitede bir şey girmeniz gerekmez.
4. Search Console'da **Doğrula**'ya basın.

## 3. Sitemap gönderimi
Search Console > **Site Haritaları** > `sitemap.xml` yazın > **Gönder**. Yeni oyuncu yayınladıkça sitemap kendiliğinden güncellenir.

## 4. İsteğe bağlı
**URL Denetimi**'ne ana sayfa adresini yapıştırıp "Dizine eklenmesini iste". Dizine girme birkaç gün–birkaç hafta sürebilir.

## Otomatik yapılanlar
- Her sayfa için ayrı başlık/açıklama; her oyuncu için otomatik (isteğe bağlı elle) SEO başlığı, açıklaması, düzenlenebilir URL (eski URL 301 ile yönlenir).
- Open Graph / Twitter kartları; varsayılan 1200×630 görsel, oyuncu sayfalarında kendi kapak fotoğrafı.
- Schema.org: Organization, WebSite, ProfilePage/Person, BreadcrumbList, ItemList.
- Yönetim paneli, giriş, teşekkür sayfaları ve CV PDF'leri noindex; doğum tarihi/iletişim/notlar hiçbir sayfada veya şemada yok.
