# SARPER Çalışma Paketi

Öğrenci giriş yapar, **sınıfını**, **çalışma tipini** (yazılıya hazırlık, konu tekrarı, LGS hazırlık, YKS hazırlık), **dersini** ve **konularını** seçer. Sistem ona şunları içeren bir çalışma paketi hazırlar:

- Gün gün çalışma planı
- Konu anlatımı ve önemli noktalar
- YouTube'da **izlenme ve beğeni sayısı en yüksek** konu anlatım videoları (site içinde oynatılır)
- Çalışma tipine göre seçilmiş örnek sorular (yazılıda klasik sorular önde, LGS/YKS'de test soruları)
- MEB'in ücretsiz e-kitapları ve resmî kaynakları; yayınevlerinin **kendi sitelerindeki ücretsiz bölümlere bağlantılar**
- Yazdır / PDF olarak kaydet, "Paketlerim" sayfasında eski paketleri görme

Tamamen ücretsiz katmanlarda çalışır: **Netlify** (site + `*.netlify.app` alan adı), **Supabase** (giriş + veritabanı), **YouTube Data API** (günlük 10.000 birim ücretsiz kota).

## Kurulum (yaklaşık 20 dakika)

### 1. Supabase
1. [supabase.com](https://supabase.com) üzerinde ücretsiz bir proje oluşturun.
2. **SQL Editor**'de önce `supabase/schema.sql`, sonra `supabase/seed.sql` dosyasının içeriğini çalıştırın.
3. **Project Settings → API** sayfasından şu üç değeri not edin: *Project URL*, *anon public* anahtarı, *service_role* anahtarı (bu sonuncusu gizlidir, kimseyle paylaşmayın).
4. Site yayına alındıktan sonra **Authentication → URL Configuration** içinde *Site URL* alanına Netlify adresinizi yazın (ör. `https://sarper.netlify.app`). E-posta onay bağlantıları bu adrese yönlenir.

### 2. YouTube API anahtarı
1. [console.cloud.google.com](https://console.cloud.google.com) üzerinde bir proje açın.
2. **APIs & Services → Library** içinden **YouTube Data API v3**'ü etkinleştirin.
3. **Credentials → Create credentials → API key** ile anahtar oluşturun; anahtarı yalnızca YouTube Data API v3 ile sınırlandırın.

Sonuçlar 7 gün önbellekte tutulur; aynı konuyu açan her öğrenci kotayı tekrar harcamaz. Bir arama ~101 birim tutar, yani günde yaklaşık 95 yeni konu araması ücretsizdir.

### 3. Netlify
1. Bu klasörü bir GitHub deposuna yükleyin.
2. [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project** ile depoyu seçin. Ayarlar `netlify.toml` içinde hazır, başka bir şey seçmenize gerek yok.
3. **Site configuration → Environment variables** bölümüne ekleyin:

| Değişken | Değer |
|---|---|
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_ANON_KEY` | anon public anahtarı |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role anahtarı |
| `YOUTUBE_API_KEY` | YouTube API anahtarı |

4. **Deploys → Trigger deploy**. **Site configuration → Change site name** ile adresi `ornek-ad.netlify.app` biçiminde ücretsiz seçebilirsiniz.

> Not: Netlify'ın "sürükle-bırak" yüklemesi fonksiyonları yayınlamaz; GitHub bağlantısı ya da Netlify CLI kullanın.

### 4. (İsteğe bağlı) Yapay zekâ ile konu anlatımı ve soru üretimi
Elle yazılmış anlatımı olmayan konular için anlatım ve 6 örnek soru otomatik üretilebilir. Her konu **bir kez** üretilir ve veritabanına kaydedilir. Ücretli bir Anthropic API anahtarı gerektirir.

```bash
npx supabase login
npx supabase link --project-ref <proje-kimliği>
npx supabase secrets set ANTHROPIC_API_KEY=<anahtar>
npx supabase functions deploy konu
```
Anahtar tanımlı değilse site sorunsuz çalışır; yalnızca anlatımı eklenmemiş konularda "henüz eklenmedi" yazar. Üretilen içerik "yapay zekâ ile hazırlandı" notuyla gösterilir; öğretmen kontrolü önerilir.

## İçerik ekleme
- **Konu listesi:** `supabase/mufredat.json` dosyasına yeni sınıf/ders ekleyin, `python3 supabase/build_seed.py` çalıştırın ve oluşan `seed.sql`'i SQL Editor'de çalıştırın. (Ya da Supabase **Table Editor**'den `topics` tablosuna doğrudan ekleyin.)
- **Konu anlatımı ve sorular:** `supabase/icerik.json` dosyası ya da `topic_content` / `questions` tabloları.
- **Yayınevi e-kitap bölümleri:** `resources` tablosuna satır ekleyin (`topic_id`, `kind = 'ekitap'`, `publisher`, `title`, `url`). Yayınevlerinin e-kitapları telif hakkıyla korunur; içerik kopyalanmaz, yalnızca yayınevinin kendi sitesindeki ücretsiz/örnek bölümün bağlantısı verilir.

Şu an hazır olan içerik: 8. sınıf (LGS) tüm dersler, YKS TYT ve AYT konu listeleri; 8. sınıf Matematik için konu anlatımları; 8. sınıf Matematik ve Fen için örnek sorular.

## Geliştirme
```bash
npm test          # birim testleri
npm run seed      # mufredat.json + icerik.json -> supabase/seed.sql
npx netlify dev   # yerelde çalıştırma (Netlify CLI)
```
