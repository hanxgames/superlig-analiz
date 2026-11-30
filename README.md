# Süper Lig Maç Analizi

Süper Lig'de oynanacak her maç için formül tabanlı tahmin ve maç analizi üreten statik site.
Eğlence ve içerik üretimi amaçlıdır; kesinlik taşımaz, bahis tavsiyesi değildir.

## Nasıl çalışır

| Adım | Komut | Ne yapar |
|---|---|---|
| Veri | `node scripts/fetch.mjs --fresh` | ESPN ve FotMob'dan fikstür, sonuç, maç istatistiği, kadro, xG, sakat/cezalı, hakem verisini çeker (`raw/`) |
| Model | `node scripts/build.mjs` | Takım güçlerini, tahminleri, sezon simülasyonunu ve geriye dönük testi hesaplar (`site/data.json`) |
| Paket | `node scripts/pages.mjs` | `site/` içeriğini yayına hazır hâle getirir (`dist/`) |

Node 22 ve `curl` dışında bağımlılık yoktur.

## Otomatik güncelleme

`.github/workflows/yayinla.yml` yaklaşık saatte bir (ve `main` dalına her gönderimde) veriyi yeniden çeker,
modeli çalıştırır ve GitHub Pages'e yayınlar. Elle tetiklemek için: Actions → "Veriyi güncelle ve yayınla" → Run workflow.

Kurulum için depo ayarlarında **Settings → Pages → Source: GitHub Actions** seçilmelidir.

## Model özeti

- Zaman ağırlıklı Poisson (Dixon–Coles) hücum/savunma katsayıları; hedef değer gol ve xG karışımı (5 sezon, xG verisi 2022-23'ten itibaren)
- İlk 11 piyasa değeri farkı (son 5 maç ortalaması) ve son 5 maç formu düzeltmeleri
- Skor matrisi üzerinden sonuç, gol sayısı ve karşılıklı gol olasılıkları
- Oyuncu bazında gol payı; sakat ve cezalıların beklenen gole etkisi
- 20.000 tekrarlı sezon simülasyonu ve yalnızca geçmiş veriyle yapılan geriye dönük test

Bir faktör ancak geriye dönük testte hem eski sezonlarda hem son iki sezonda tahmini iyileştiriyorsa modele alınır.
Denenip kapalı tutulanlar: takıma özgü saha avantajı, Elo harmanlaması, penaltısız xG, kaleci performansı, bitiricilik,
dinlenme süresi, olasılık keskinleştirme, bahis oranlarıyla harmanlama. Deneyleri yeniden çalıştırmak için:

```
node scripts/fetch.mjs --tum-oranlar
DENEY=1 node scripts/build.mjs
```

Ayrıntılar sitedeki **Model** sayfasında.

GitHub zamanlanmış çalıştırmaları sık sık geciktirdiği ve atladığı için iş akışı 20 dakikada bir tetiklenir; son yayın
50 dakikadan yeniyse hiçbir şey yapmadan biter. Sezon değiştiğinde güncel sezon ESPN'den otomatik okunur. İş akışı ayda bir küçük bir zaman damgası göndererek
GitHub'ın hareketsiz depolarda zamanlamayı durdurmasını önler. Bir çalıştırma hata verirse önceki yayın olduğu gibi kalır
ve GitHub hesap sahibine e-posta gönderir.

## Tahmin arşivi ve karne

Başlamasına 3 saatten az kalan her maçın o anda sitede görünen tahmini `arsiv/tahminler.json` dosyasına yazılır ve iş akışı
tarafından depoya işlenir; kayıt maç başlayana kadar tazelenir, sonra değiştirilmez. Sitedeki **Karne** sayfası oynanan maçlarda bu
yayınlanmış tahmini kullanır. Arşivde kaydı olmayan (site kurulmadan önce oynanmış ya da çalıştırma kaçırılmış) maçlarda
bugünkü modelin yalnızca o tarihten önceki veriyle ürettiği "geriye dönük" tahmin gösterilir ve öyle etiketlenir.

## Giriş kilidi (isteğe bağlı)

Depoda `KULLANICILAR` adlı bir Actions gizli anahtarı (Settings → Secrets and variables → Actions) tanımlıysa
site giriş ekranıyla açılır ve veri şifreli yayınlanır; tanımlı değilse site herkese açıktır.

Her satıra bir hesap yazılır:

```
kullaniciadi:sifre
misafir:baska-bir-sifre:2026-12-31
```

Üçüncü alan isteğe bağlı son geçerlilik tarihidir (o gün dahil, Türkiye saati). Hesap eklemek, silmek ya da şifre
değiştirmek için gizli anahtarın değeri güncellenir; değişiklik bir sonraki yayında (en geç üç saat içinde, ya da
Actions → Run workflow ile hemen) geçerli olur.

Veri her yayında yeni bir anahtarla AES-256-GCM ile şifrelenir; bu anahtar her hesap için kullanıcı adı ve şifreden
PBKDF2 ile türetilen anahtarla sarılır. Şifreler depoda ya da yayında yer almaz. Kaba kuvvet denemelerine karşı
uzun şifre (en az 12 karakter) kullanın.
