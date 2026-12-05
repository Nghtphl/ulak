# son_rotus: son rapor (5 Aralık 2026)

## Özet (3 satır)
1. Otonom son QA/geliştirme turunda 1 P0 (yanlış faturaya ait makbuz), 5 P1 ve çok sayıda P2 bulundu; hepsi kök nedenden, önce başarısız test yazılarak düzeltildi. Kontrat kaynağı (`contracts/src`) ve canlı relayer'a dokunulmadı.
2. Kontrat tarafında yeni P0 yok. Mutation testinde 274 geçerli mutantın 272'si mevcut testlerle öldü; eklenen testlerle 274/274. İki P1 kullanıcı kararı bekliyor: SF-1 (relayer RPC) ve F-004 (kontrattan çıkamayan iadeler).
3. Chromium'da 241/241 test (+2 fork testi) (6 genişlik × sayfa × durum matrisi dahil) yeşil, axe 0 ihlal. README ve `hackathon.json` repodan kanıtlanabilen her yerde dolduruldu; demo videosu, pitch deck ve kişisel alanlar sizde.

## Test edilenler (sayılarla)
| Alan | Sonuç |
|---|---|
| Sayfa × durum × genişlik matrisi | 15 sayfa/durum × 6 genişlik (320, 390, 768, 1024, 1440, 1920) = 90 kombinasyon; tarayıcı başına koşuldu: chromium ve webkit, her biri hem taban çizgisi hem düzeltilmiş derlemede (4 × 90 = 360 axe kombinasyonu, düzeltilmiş derlemede 0 ihlal, `UI-MATRIX.md`). **Firefox bu makinede hiç açılmadı** (profil klasörü yok) |
| Playwright paketi | 241 test + 2 `@fork` testi (matris, klavye/odak, tercihler: reduced-motion, forced-colors, zoom %200/%400, yavaş 3G, bağlantılar, regresyonlar); chromium'da tek işçide 241/241 geçti; `fork` projesi (yerel anvil fork'larında açık fatura) 2/2. Paralel çalıştırmada proxy kuyruğundan kaynaklı zaman aşımı flake'leri var, bu yüzden tam koşu `--workers 1` |
| Öğe ve metin envanteri | 219 etkileşim öğesi (`inv-frontend.md`), 408 ekran metni (`COPY.md`), 84 API vakası (`inv-api.md`) |
| Frontend birim testi | 190 geçti + 3 atlandı (L-030, L-040, P-052; belgeli, kabul edilen sınırlar). Başlangıçta 116 |
| Kontrat testleri | forge 170/170 (RPC proxy ile fork dahil), RPC'siz 123; `ContractsDeep.t.sol` (17) ve Halmos (9 sembolik özellik) eklendi |
| Mutation skoru | Gambit: 272/274 = %99,3 (mevcut testler) → 274/274 = %100 (eklenen testlerle). Elle yazılan 16 modifier mutantı: 9/16 → 12/16 (kalan 4 `nonReentrant`, dağıtılan yapılandırmada eşdeğer) |
| Coverage | `forge coverage --no-match-test test_Gas_` (165 test; gaz ölçüm testleri enstrümantasyon altında eşiği aştığı için hariç): `src/` satır, ifade, dal ve fonksiyonlarda %100 |
| Statik analiz | Slither: yalnızca 21 informational (adlandırma), high/medium yok |
| Zincir invariantları | `e2e/scripts/invariants.mjs`, 2026-12-05 00:38Z: paid = minted = 1.120.000 usdc6, kilitli 6.119.947 usdc6 (teminat 4.999.947), 4 kontrol de doğru |
| Lighthouse (mobil) | ana sayfa 100/100/100/100; `/pay/1` perf 76 (değişmedi, CLS 0,144); `/l1/tx` perf 67 → 80, CLS 0,441 → 0,097 |
| Gerçek işlem | Fuji: 2 ödeme, 0,10 USDC; L1: 6 işlem (bütçe 8 / 0,20 USDC ve 12) |
| Preflight | 0 FAIL, 1 WARN (relayer günlüğünde 24 hata satırı; bilinen `getLogs` aralık hatası ve stake satırı) |

## Bulgular
| ID | Şiddet | Durum | Kök neden (tek satır) |
|---|---|---|---|
| F-001 | P0 | düzeltildi | `useJourney` iyi biçimli her `?tx=` değerini devam ettiriyordu; makbuzun hangi faturayı ödediği (`PaymentSent` logu) karşılaştırılmıyordu |
| F-002 | P1 | düzeltildi | `ConnectButton` bağlayıcı listesini çiziyordu: sunucuda 1, tarayıcıda 2 (EIP-6963) → #418 hydration ve iki düğme |
| F-003 | P1 | düzeltildi (instance başına) | `/api/pay` açık bakiyeyi yalnızca L1'den okuyordu; L1 Fuji işleminden saniyeler geride |
| F-004 | P1 | **açık, kullanıcı kararı** | Dağıtılmış `InvoiceBook` (Rail.Minter) kuyruktaki iadeyi hiçbir yoldan çıkaramıyor; kontrat donuk. README §8.1/§13'e dürüst satır eklendi |
| F-005 | P1 | düzeltildi | `timeout` ve uygulanmayan sonuçlarda ödeme paneli sonsuza dek gizli kalıyordu; açık çıkış düğmeleri eklendi |
| F-006 | P1 | düzeltildi | `.catch(() => null)` her RPC hatasını "işlem hiç gönderilmedi"ye çeviriyordu; `readReceipt` yalnızca gerçek "yok" için null döner |
| F-007 | P2 | düzeltildi | kısmi ödeme 0 < kalan < 0,01 USDC bırakabiliyordu; API ve form aynı `unpayableRest` kuralını kullanır |
| F-008 | P2 | düzeltildi | `ensureChain` cüzdanın 4001 reddini "imzayı iptal ettiniz" diye gösteriyordu |
| F-009/010 | P2 | düzeltildi (metin) | yanlış iddialar ("yalnızca KYC'li cüzdanlar işlem yapabilir", "ağ ücretini Ulak öder") ve belirsiz "invoice number" etiketi |
| F-011 | P2 | düzeltildi | belirsiz gönderim hatasında "imzanız kullanılmadı, tekrar deneyin" deniyordu; node metni sızıyor ve viem 429'u 3 kez deniyordu |
| F-012 | P2 | düzeltildi | güvenlik başlıkları yoktu (script CSP nonce gerektirdiği için bilerek yok) |
| F-013 | P2 | düzeltildi | `/api/l1` her blok aralığına ve her boyutta yanıta izin veriyordu |
| F-014 | P2 | kısmen | `/l1/tx` CLS düştü; `/pay/N` min-height denemesi durumu kötüleştirdi, geri alındı |
| F-016, F-017, F-021 | P2/P3 | düzeltildi | Retry düğmesi; limit bayt ve toplu istek başına sayılır; `typecheck` taze klonda route tiplerini üretir |
| F-018, F-019, F-020 | P3 | düzeltildi (Faz 4) | sayfa başlıkları + OG kartı, stilli 404/hata, yazdırma CSS'i |
| F-022 | P2 | belgelendi | imzayı elinde tutan herkes `UlakGateway.pay`'i doğrudan çağırabilir (tasarım gereği, tek yönlü köprü); README §8.1 |
| F-023 | P3 | belgelendi | `setRequiredGasLimit` üst sınırı yok (yalnızca owner); README §8.1 |
| UM-1 | P2 | düzeltildi | `.events/.facts` ızgara izleri `max-content`; 320 px'te yatay kaydırma |
| UM-3 | P3 | düzeltildi | "Skip to content" bağlantısı eklendi; odaklıyken başlığın altında kalıyordu (z-index yükseltildi) |
| SF-1 | **P1** | **açık, kullanıcı kararı** | icm-relayer v1.8.4 200 blokluk `eth_getLogs` ister, genel Fuji RPC 100 ile sınırlı; relayer WS kopması ya da boşta geçen saatten sonra çıkıp Docker ile zincir başından yeniden başlar. Bu pencerede gelen ödeme atlanır, watchdog ~2 dk içinde teslim eder |
| SF-3/4/7/12 | P2 | düzeltildi | `deliver.sh` ve `check-submission.mjs` (sıfır tx hash, `--async`, host başına 600 ms aralık) |
| Açık, düşük öncelik | P2/P3 | açık | F-015 (imza düğmesi yükleniyor durumu/odak), UM-4 (odak kaybı), UM-5…UM-11, L-030/L-040/P-052 (kabul edilen sınırlar), `/pay/N` CLS |

Düzeltme başına bağımsız inceleme: F-001/002/003/005/006 için engelleyici bulgu çıkmadı; "düzeltilmeli" maddeleri `a15438d` ile kapatıldı.

## Yenilikler (Faz 4)
Sayfa başlıkları ve paylaşım kartı (yalnızca marka görseli, fatura verisi yok), yazdırılabilir makbuz, stilli 404/hata sayfaları, "Skip to content" bağlantısı, ödeme sonrası "Delivered in N seconds" satırı (iki zincirin blok zamanından). Aday listesi ve puanlar: `INNOVATION.md`.

## Doğruluk düzeltmeleri (Faz 5)
README ve `hackathon.json` repodan kanıtlanabilen her yerde dolduruldu; sayılar zincirden yeniden okundu; test sayıları güncellendi; QA turunun 4. fatura işlemleri eklendi; §8.1'e yeni riskler (eşzamanlı ödeme, yabancı `?tx=`, başlıklar, doğrudan `pay`, gaz limiti) ve §13/§8.1'e F-004 ile SF-1 düzeltmesi yazıldı. Relayer yeniden başlamaları: 2026-12-05 04:45 UTC itibarıyla 11; 22:26 UTC'den beri neredeyse tam saatte bir (01:44, 02:44, 03:45, 04:45). Önceki "5 saat boyunca yok" düzeltmem TRT/UTC karışıklığından kaynaklı yanlıştı (01:31 UTC'deki okumayı 04:31 UTC sandım); README ve relayer/README düzeltildi.

## Sizin karar vermeniz gerekenler
1. **SF-1 (relayer RPC):** 200 blokluk `eth_getLogs` kabul eden bir Fuji RPC doğrulayıp `~/Projects/ulak/relayer/config.json` içindeki `source-blockchains[0].rpc-endpoint` alanını değiştirmek (canlı relayer'a dokunduğu için ben yapmadım). Jüri penceresinde Mac'i prize takılı tutun (`caffeinate -s` pilde uyanık tutmaz) ve watchdog'u çalışır bırakın.
2. **F-004 (iadeler):** kuyruktaki iadeler kontrattan çıkamıyor. Seçenek: ayrı bir kontrat-düzeltme dalı (yeniden dağıtım gerekir) veya kuyruğu operatör tarafında yeniden mint ile karşılamak. Şimdilik yalnızca dürüst README satırı var.
3. **Doğrulayıcı (validator) bakiyesi:** preflight'a göre 0,2015 AVAX, yaklaşık 2026-12-09 14:48 UTC'de bitiyor (jüri sonrası); gerekirse AVAX ile besleyin.
4. **Kullanıcı içeriği (TODO olarak bırakıldı):** demo videosu (README satırı ve `hackathon.json` `links.demoVideo`), pitch deck, §5 Problem, İş modeli, iletişim (X/LinkedIn), "After the hackathon". `node scripts/check-submission.mjs` yalnızca bunlarla (3 madde) başarısız oluyor; zincir doğrulamaları hepsi geçiyor.
5. **Firefox bu makinede test edilemedi** (tarayıcı profili açılmıyor); gerekirse başka makinede `npx playwright test --project firefox`.

## Bağımsız inceleme (son diff)
Karar: ONAY, engelleyici yok. Düşük notlar: (a) `frame-ancestors 'none'` uygulamanın Safe gibi bir cüzdanın iframe'i içinde çalışmasını engeller (bilinçli); (b) `/api/pay` rezervasyonu gönderim sonrası yalnızca L1 yakalayınca ya da 10 dk TTL ile düşer (güvenli taraf, `inflight.ts` başlığında belgeli); (c) önizleme dağıtımlarında OG görseli production alanına işaret eder (kozmetik); (d) `rate-limit.ts` tablo tamamen sınırı aşan 10 bin anahtarla dolarsa büyür (kuramsal).

## İkinci tur (08:20 sonrası, "eksik gedik" taraması)
- **Düzeltildi (önce kırmızı test):** F-015 (imzala'ya basınca odak `<body>`'ye düşüyordu; artık makbuz başlığına, Try again / start over / reddedilen imzadan sonra ödeme paneline gidiyor; `?tx=` ile açılan makbuz odağı çalmıyor), UM-4 (Connect ↔ Disconnect odağı; "Try another invoice" ve başka sayfadaki "Pay an invoice" fatura alanına odaklanıyor, elle yazılan `/#pay` odak çalmıyor), UM-5 (hero "Pay an invoice" artık buton, Space çalışıyor), UM-10 (forced-colors'ta yalnızca geçerli sayfanın alt çizgisi), UM-11 (başlıktaki bağlan düğmeleri 44 px).
- **Yeni test altyapısı:** `fork` Playwright projesi: yerel anvil fork'larında açık fatura, KYC'li alıcı ve Fuji USDC ile imza akışı (canlı işlem yok).
- **Doküman düzeltmeleri:** "üç tarayıcı" → Chromium ve WebKit (Firefox 159 bu macOS'ta profil oluşturamıyor; sandbox dışında da denendi); ücretlerin yakılması ve hazineye gitmesi netleştirildi (`rewardManager` ödül adresi hazine; 53.295.000.053.295 wei ödül adresi ayarlanmadan önce yakılmış, hazinede 6.456.921.006.456.921 wei); coverage yeniden ölçüldü; relayer saatlik yeniden başlama doğru haliyle.
- **SF-1 için doğrulanmış aday:** `https://avalanche-fuji-c-chain-rpc.publicnode.com` 200 ve 2.000 blokluk `eth_getLogs`'u yanıtladı (2.000 blokta QA ödemelerinin 2 mesajı döndü) ve `wss://…publicnode.com` `newHeads` aboneliğini kabul etti. dRPC (ücretsiz planda 100 blok), Blast (kapanmış), Ankr ve BlockPI (anahtar gerekli), Omniatech (521) uygun değil. Canlı relayer'ı değiştirmek sizin kararınız.
- **Bilerek ertelendi:** L-030/L-040 (önbellek semantiği, risk), `/pay/N` CLS (önceki deneme kötüleştirdi), UM-6…UM-9 (soft 404 mimari değişiklik), `rate-limit.ts` dolu tabloda büyüme (10 bin engelli IP gerektirir, kuramsal).

## SF-1 uygulandı (kullanıcı kararı, 2026-12-05 08:44 UTC)
- Preflight: uçuşta ödeme yoktu. `config.json` yedeklendi (`~/Projects/ulak/relayer/config.json.bak-sf1`), yalnızca Fuji kaynak `rpc` ve `ws` adresleri publicnode yapıldı (inode korunarak yerinde yazıldı), relayer bir kez yeniden başlatıldı.
- `watchdog.sh` ve `deliver.sh` Fuji'yi `.env` `FUJI_RPC_URL` (`api.avax-test.network`) üzerinden okuyor; yedek yol bağımsız, değişiklik gerekmedi.
- Doğrulama: canlı 0,01 USDC ödeme (fatura 5; L1 oluşturma `0xa35235e6…`, Fuji `0x50cf0699…` → L1 `0xa1c4c7ea…`), relayer'ın kendisi **3 sn**'de teslim etti (blok zamanları), watchdog günlüğünde kayıt yok, fatura 5 Paid. 08:44–09:52 UTC arası yeniden başlama 0, dinleyici hatası 0; önceden her saat başı çöken catch-up bu kez sorunsuz geçti.
- Bütçe: Fuji 3 ödeme / 0,11 USDC (≤8 / 0,20), L1 7 işlem (≤12).
- Geri dönüş: `cd ~/Projects/ulak/relayer && cat config.json.bak-sf1 > config.json && docker restart ulak-icm-relayer`.
- Not: `~/Projects/ulak` checkout'unda `relayer/config.json` artık commit edilmemiş değişiklik olarak görünür (aynı değişiklik main'de `9e71209`); orada `git pull` öncesi `git checkout relayer/config.json` gerekebilir, içerik aynıdır.
- Zincir sayıları artık paid = minted = 1.130.000 usdc6 (README §3.2'deki 00:38 UTC okuması tarihli olarak doğru).
