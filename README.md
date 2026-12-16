# Live Word Cloud · TÜRKİYE

Gerçek zamanlı, girişsiz kelime bulutu.
- **Büyük ekran:** `/`  (QR kod, canlı bulut, Reset / Hide QR / Fullscreen)
- **Katılımcı (telefon):** `/join`  (kişi başı 3 kelime, max 25 karakter)

Özellikler: WebSocket ile anlık güncelleme (<1 sn), küfür filtresi (EN + TR),
"Kebab/kebab/KEBAB" ve "Türk kahvesi/turk kahvesi" aynı kelimede birleşir,
yeni kelime gelince patlama efekti, tekrarlandıkça büyüyüp altın rengine döner.
Ekrandaki bir kelimeye tıklarsan buluttan silebilirsin (moderasyon).

## En hızlı yol: Mac'te çalıştır + Cloudflare tüneli (hesap gerekmez)

```bash
brew install node cloudflared          # bir kere
cd live-word-cloud
npm install
ADMIN_KEY=turkiye2026 npm start        # sunucu: http://localhost:3000
```

Yeni bir terminal sekmesinde:

```bash
cloudflared tunnel --url http://localhost:3000
```

Çıktıda `https://xxxx-xxxx.trycloudflare.com` gibi bir adres çıkar.
Projeksiyondaki tarayıcıda **şunu** aç (localhost'u değil!):

```
https://xxxx-xxxx.trycloudflare.com/?key=turkiye2026
```

QR kod otomatik olarak bu adresin `/join` sayfasını gösterir.
Etkinlik boyunca Mac uyku moduna girmemeli ve internete bağlı kalmalı.
Tünel adresi her yeniden başlatmada değişir — etkinlikten hemen önce başlat.

## Alternatif: Render.com (ücretsiz, kalıcı link)

1. Klasörü bir GitHub reposuna yükle.
2. render.com → New → Web Service → repoyu seç.
3. Build: `npm install` · Start: `npm start`
4. Environment: `ADMIN_KEY=turkiye2026` (isteğe bağlı `PUBLIC_URL=https://senin-app.onrender.com`)
5. Ekranda `https://senin-app.onrender.com/?key=turkiye2026` aç.

Not: Ücretsiz planda 15 dk kullanılmazsa uyur; etkinlikten birkaç dakika önce aç.

## Ayarlar
| Değişken | Açıklama |
|---|---|
| `PORT` | Varsayılan 3000 |
| `ADMIN_KEY` | Verilirse Reset ve kelime silme sadece `/?key=...` ile çalışır |
| `PUBLIC_URL` | QR'ın göstereceği adresi sabitlemek için |

Soru metni `public/index.html` ve `public/join.html` içinde; küfür listesi `profanity.js` içinde.
Kelimeler `data.json`'a kaydedilir, sunucu yeniden başlasa da kaybolmaz. Ekrandaki **Reset** hepsini siler ve herkese yeniden 3 hak verir.
