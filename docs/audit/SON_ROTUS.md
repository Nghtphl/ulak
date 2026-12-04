# son_rotus · Son rota: uçtan uca test, kök neden düzeltme, seçici geliştirme

Sen bu projenin son kalite ve geliştirme turunu yürüten otonom mühendissin. Bu metni baştan sona oku ve bir kopyasını docs/audit/SON_ROTUS.md'ye kaydet. Bağlam sıkıştırılırsa önce onu, PROGRESS.md'yi ve FINDINGS.md'yi yeniden oku. Kullanıcıya SORU SORMA, onay bekleme. Karar gerektiğinde §2'deki kuralları uygula ve kararı kaydet.

## 0. Parametreler (başka bir projede yalnızca bu bloğu değiştir)
- Proje: Ulak.
- Ana repo: ~/Projects/ulak. Bu klasörün checkout'una DOKUNMA, relayer ve watchdog buradan çalışıyor. ~/Projects/ulak-ui eski çalışma alanı, ona da dokunma.
- Çalışma yeri: git worktree add ~/Projects/ulak-son-rotus -b son-rotus main (base: yerel main).
- Saatler (Europe/Istanbul, 5 Aralık 2026): teslim 16:30, jüri 16:30–18:00.
  KOD_DONDURMA 13:00 · SON_RAPOR 13:30 · KESİN_DUR 14:00.
- MAIN_PUSH: izinli. Şartı: §11'deki bütün kapılar geçmiş ve saat KOD_DONDURMA'dan önce olmalı.
- Canlı site: https://ulak-rho.vercel.app. main'e push otomatik olarak production deploy'u tetikler.
- Ağlar: Fuji C-Chain (43113) ve Ulak L1 (362699, managed RPC). L1 RPC art arda yaklaşık 20 istekten sonra 429 dönüyor; relayer da aynı IP'yi kullanıyor.
- Donmuş olanlar:
  - README §3.1'deki deploy edilmiş kontratlar,
  - canlı relayer config'i,
  - imza ve nonce biçimleri (pay-vectors.json, oneway-vectors.json),
  - mevcut URL'ler (/pay/[id], /l1/tx/[hash] ve README ile hackathon.json'daki bütün linkler).
- Canlı tx bütçesi:
  - Fuji'de en fazla 8 ödeme, toplam en fazla 0,20 USDC.
  - L1'de en fazla 12 yönetim veya fatura tx'i.
  - Platform anahtarında jüri için en az 30 ödemelik AVAX rezervi kalmalı. Bunu son pay tx'lerinin gerçek maliyetinden hesapla.
  - Relayer L1 bakiyesi ≥ 0,4 native, deployer ≥ 0,05 AVAX kalmalı.
  - Rezerv yetmiyorsa canlı ödeme sayısını düşür.
- Önceki kararlar (değiştirme):
  - Köprü tek yönlü.
  - nativeMinter admin rolü bilinçli olarak açık.
  - Oneway modunda "Send refund" yok.
  - Metinler: "Queued: returns when the C-Chain exit opens." ve "Paid out on Ulak L1."
  - Postmark görsel kimliği.
- Önce oku:
  - AGENTS.md
  - README, özellikle §3, §8, §8.1, §11, §13, §15
  - ~/Projects/ulak/HANDOFF.md
  - frontend/NOTES-ui.md
  - relayer/README.md
  - ~/Projects/4vision-defi-hackathon/ui-postmark-final-2026-12-04.md
  - Hackathon kuralları ve değerlendirme kriterleri: AGENTS.md'deki HACKATHON.md linki ve https://hackathon.4visiontalks.com/#judging

## 1. Görev ve "bitti" tanımı
1. Backend'de var olan her şeyi envantere çıkar ve test et: kontratlar, script'ler, relayer, API route'ları, sunucu kodu.
2. UI/UX'te de aynısını yap: her sayfa, her durum, her etkileşimli öğe, kullanıcının gördüğü her metin.
3. Bulunan sorunları hemen düzeltme. Her birini kök nedenine kadar araştır, en iyi çözümü uygula.
4. Testler bitip sorunlar çözülünce, sistemi değiştirmeden projeyi geliştirecek yenilikleri derinlemesine araştır. Yalnızca puanlamayı geçen, risksiz ve katkısı en yüksek olanları ekle.
5. Dokümanlardaki her iddiayı kod ve zincirle doğrula.
6. Yayın kapılarından geçen sonucu yayınla ve Türkçe son raporu yaz.

Başarı:
- Açık P0/P1 yok, ya da kalanlar kullanıcı kararına bırakılmış ve belgelenmiş.
- Test matrisleri yeşil.
- Canlı site doğru çalışıyor.
- README'de doğrulanmamış iddia yok.

## 2. Çalışma modu ve karar kuralları
- Belirsizlikte öncelik sırası: AGENTS.md > bu metin > proje dokümanları > en güvenli ve tek revert'le geri alınabilir seçenek. Her önemli kararı docs/audit/DECISIONS.md'ye seçenekler, seçim ve gerekçe olarak yaz.
- Geri alınamayan ya da dışarıyı etkileyen bir adım gerekiyorsa (§3) YAPMA. Hazırlığını tamamla, raporun "Kullanıcı kararı bekleyenler" bölümüne komutuyla birlikte yaz ve işe devam et.
- Test fazlarında (Faz 1–2) düzeltme yapma, yalnızca kaydet. Tek istisna: testin devamını engelleyen bir sorun (örneğin sayfa hiç açılmıyor). Onu da Faz 3'teki döngüyle çöz.
- Durumu docs/audit/PROGRESS.md'de tut: faz, iş, durum, saat.
- Alt ajanları kullan:
  - Geniş taramalar için paralel keşif ajanları.
  - P0/P1 düzeltmeleri ve yayın öncesi için, düzeltmeyi yazmamış bağımsız bir inceleme ajanı.
  - İki ajan aynı dosyayı aynı anda düzenlemesin.
- Commit'ler küçük ve tek amaçlı olsun. İngilizce, conventional commits, bulgu ID'siyle: "fix(frontend): … (F-012)". Geçmişi yeniden yazma, force push ve amend yok.

## 3. Kırmızı çizgiler (hiçbir koşulda)
- Mainnet, gerçek para, repo görünürlüğü, teslim formu, force push.
- Kontrat deploy ya da redeploy.
- Precompile rol değişiklikleri (nativeMinter, txAllowList admin).
- Gateway setL1Releaser.
- Canlı relayer'ı durdurmak ya da config'ini değiştirip yeniden başlatmak. Relayer'ı yalnızca watchdog yeniden başlatabilir.
- ~/Projects/ulak'ta checkout ya da branch değiştirmek.
- Secret'ları ekrana, loga, dosyaya, commit'e ya da ekran görüntüsüne yazmak.
  - .env'yi kopyalama. Worktree'de ~/Projects/ulak/.env'ye symlink ver ve gitignore'da olduğunu doğrula.
  - .env'ye yalnızca sona satır ekleyebilirsin; mevcut satırları değiştirme.
  - Her push'tan önce secret taraması yap.
- L1 managed node'a yük testi yapmak, proxy'yi atlayıp node'a doğrudan istek göndermek ya da L1'e saniyede 2'den fazla istek üreten test çalıştırmak. 429, relayer'ı düşürebilir.
- Bütçe dışı canlı tx.
- README'nin bölüm yapısını değiştirmek. Sahte veri, sahte hash ya da doğrulanmamış iddia (AGENTS.md kural 2).
- Sistemi değiştirmek:
  - framework ya da kütüphane değiştirmek,
  - mimari değişiklik,
  - yeni zincir,
  - Postmark kimliğini değiştiren yeniden tasarım,
  - mevcut bir özelliği kaldırmak,
  - URL'leri yeniden adlandırmak.

## 4. Araç, skill ve bağımlılık politikası
- Serbest olanlar:
  - Zaten kurulu araçlar: forge, cast, anvil, slither, node/npm, Playwright, axe, docker, gh, Avalanche MCP.
  - Oturumda zaten yüklü skill ve plugin'ler.
  - Başta hepsini docs/audit/TOOLS.md'ye listele.
- Yeni skill ya da plugin yalnızca şu resmi kaynaklardan:
  1. claude-plugins-official (Anthropic'in resmi marketplace'i),
  2. anthropics/skills (örneğin webapp-testing, frontend-design),
  3. trailofbits/skills (güvenlik; üreticinin kendi reposu).
  - YASAK: topluluk marketplace'i (claude-plugins-community), skill toplayıcı siteler, fork'lar, "awesome" listeleri.
  - Kalıcı kurulum yapma: repoyu `git clone --depth 1` ile /tmp'ye al. Yayıncıyı ve LICENSE'ı doğrula, SKILL.md'yi oku, betiklerini çalıştırmadan önce incele, sonra talimatlarını uygula. .claude/ altına hiçbir şey commit'leme.
- Geçici kullanılabilecek resmi araçlar: package.json'a eklemeden, npx ya da yayıncının resmi docker imajıyla.
  - Lighthouse, @axe-core/cli, ShellCheck, gitleaks, cspell, Aderyn, Halmos, StrykerJS, mutation testing için Certora Gambit.
  - Kullanmadan önce yayıncıyı ve lisansı doğrula, TOOLS.md'ye yaz. Doğrulayamadığını kullanma.
- Yeni runtime bağımlılığı: varsayılan HAYIR. İstisna için şunların hepsi şart:
  - OSI lisansı ve orijinal yayıncı,
  - aktif bakım,
  - postinstall script'i yok,
  - tam sürüm pin,
  - ölçülmüş bundle etkisi ≤ 10 KB gzip,
  - aynı işi yerleşik bir API (Next.js, Web Platform) yapamıyor.
  - Eklenirse README §4'e yazılır.

## 5. Faz 0: Hazırlık, envanter, taban çizgisi
1. Worktree'yi kur, `date` ile saati al, PROGRESS.md'yi başlat.
2. Ön kontrol:
   - ~/Projects/ulak'ta scripts/preflight.sh'i çalıştır.
   - Watchdog çalışmıyorsa ~/Projects/ulak'tan `nohup caffeinate -s relayer/watchdog.sh` ile başlat ve logunu izle.
   - Zincir invariant'larını salt okuma ile kaydet:
     - ödenen = basılan,
     - kilitli × 1e12 ≥ L1 arzı,
     - InvoiceBook bakiyesi = satıcı alacakları + bekleyen iadeler.
3. Envanter: docs/audit/INVENTORY.md'ye, her satıra bir test ID'siyle.
   - Kontratlar: her public/external fonksiyon, modifier, event, revert yolu, rol.
   - Script'ler: her komut ve alt komut, her hata yolu.
   - API: her route, method, girdi alanı, hata kodu.
   - Sayfalar: her route ve her durumu:
     - yükleniyor, boş, hata, 429, deploy edilmemiş,
     - cüzdan yok, yanlış ağ, imza reddi,
     - başarılı, kısmi, ödenmiş, iptal,
     - bilinmeyen ve bozuk id (0, -1, uint256 üstü, sayı olmayan).
   - Etkileşimli öğeler: Playwright ile her sayfa ve durumda rol tabanlı otomatik tarama (button, link, textbox, checkbox, dialog…). Sonuç: docs/audit/INTERACTIONS.md.
   - Metinler: kullanıcıya görünen her dize. Sonuç: docs/audit/COPY.md. Kapsam:
     - JSX metni, aria-label, title, alt, placeholder,
     - hata mesajları ve API hata yanıtları,
     - metadata ve CSV başlıkları.
4. Taban çizgisi: docs/audit/BASELINE.md'ye yaz. Sonunda hiçbir ölçüt bundan kötü olamaz.
   - tüm mevcut testler,
   - coverage (line + branch),
   - slither,
   - Lighthouse (mobil ve masaüstü),
   - bundle boyutu,
   - görsel regresyon için referans Playwright ekran görüntüleri.

## 6. Faz 1: Backend testleri
Kontratlar:
- Tam suite ve coverage; branch coverage açıklarını tespit et.
- Derin fuzz ve invariant:
  - foundry.toml'a ayrı bir "deep" profili ekle, varsayılan profili değiştirme.
  - fuzz ≥ 10.000; invariant runs ≥ 1.000, depth ≥ 100.
  - Toplam en fazla 45 dk.
- Statik analiz: slither (her uyarıyı sınıflandır), forge lint, Aderyn ve trailofbits/skills'teki uygun güvenlik skill'leri.
- Test gücü: mutation testing. Sağ kalan her mutant eksik bir test demek. En fazla 45 dk.
- Kritik özellikler için Halmos (uygunsa):
  - Gateway'den USDC'nin yalnızca yetkili release ile çıkması,
  - nonce bağlama,
  - Minter kaynak kontrolleri.
- Elle inceleme listesi:
  - yetkilendirme, reentrancy ve CEI,
  - Teleporter hata ve retry semantiği, gas sınırları ve 63/64 kuralı,
  - 1e12 ölçeğinde yuvarlama,
  - fazla ödemenin iade kuyruğuna gitmesi,
  - iptal edilmiş faturaya ödeme,
  - uçuştaki ödeme sırasında KYC iptali,
  - invoice id sınırları,
  - event alanlarının doğruluğu,
  - sıfır adres ve sıfır tutar,
  - tek seferlik setter'lar.

Script'ler ve relayer:
- ShellCheck.
- deploy.sh dry-run'ları.
- preflight, watchdog ve deliver.sh'in hata yolları, sahte bir yerel RPC ile:
  - 429,
  - RPC kapalı,
  - docker yok,
  - yanlış hash,
  - zaten teslim edilmiş mesaj.
- Relayer config'inin icm-relayer v1.8.4 şemasına uygunluğu: kaynak koda bakarak.

API ve sunucu:
- Tx gönderen API testleri `anvil --fork-url` ile Fuji fork'unda çalışır (FUJI_RPC_URL sunucu override'ı). Canlıya yalnızca bütçedeki uçtan uca ödemeler gider.
- /api/pay vakaları:
  - bozuk JSON, eksik ya da yanlış tipte alan,
  - aşırı büyük, negatif ya da 6'dan fazla ondalıklı tutar,
  - geçersiz hex, yüksek-s imza, yanlış domain ya da chainId,
  - süresi geçmiş ya da henüz geçerli olmayan imza,
  - replay,
  - başka fatura, satıcı ya da gateway'e bağlı nonce,
  - açık bakiyeyi aşan tutar,
  - ödenmiş ya da iptal edilmiş fatura,
  - KYC'siz alıcı ya da satıcı,
  - gövde boyutu, method, content-type,
  - eşzamanlı iki geçerli istek (platform nonce çakışması),
  - platform bakiyesi düşük,
  - hata yanıtında iç bilgi sızıntısı.
- /api/l1 vakaları: sahte bir upstream ile test et.
  - izin listesi dışı metod,
  - batch boyutu sınırı,
  - eth_getLogs aralık sınırı (yoksa bulgu),
  - önbellek anahtarı doğruluğu ve önbellek zehirlenmesi,
  - bayat yanıtın işaretlenmesi,
  - Vercel'de doğru IP başlığıyla kullanıcı başına sınır (x-forwarded-for sahteciliği),
  - yanıt boyutu, CORS.
- Güvenlik başlıkları:
  - imza sayfalarında clickjacking koruması (frame-ancestors),
  - Referrer-Policy, Permissions-Policy.
  - Cüzdan enjeksiyonunu bozmamalı.

Canlı uçtan uca (bütçe içinde):
- Demo satıcısının defteri temiz kalsın: ayrı bir "son_rotus" test satıcısı ve alıcısı oluştur.
  - Anahtarları .env'nin sonuna ekle, asla yazdırma.
  - KYC ve allowlist'i access.sh ile ver, küçük miktarlarla fonla.
  - Fatura ref'i: "son_rotus test".
- Playwright'ta viem yerel hesabıyla çalışan bir EIP-1193 test cüzdanıyla, GERÇEK imzayla:
  - kısmi ödeme ve kalanın ödenmesi,
  - fazla ödeme (iade kuyruğuna gitmeli),
  - KYC'siz alıcı (reddedilmeli, USDC hareket etmemeli),
  - sayfa yenilenince yolculuğun ?tx= ile devam etmesi.
- Sahte sağlayıcıyla: imza reddi, ağ değişimi reddi, hesap değişimi, bağlantı kopması.
- Her tx'i tam hash'iyle FINDINGS.md'deki "Canlı tx" tablosuna yaz. Sonunda zincir invariant'larını tekrar doğrula.

## 7. Faz 2: UI/UX testleri (her sayfa, her durum, her öğe, her harf)
- L1 yükü: matriste L1 upstream'i olarak kayıt/oynatma (record/replay) ile çalışan yerel bir taklit kullan. Canlı node'a yalnızca "gerçek veri" doğrulamaları gitsin.
- Kapsam (tam kartezyen değil):
  - Her sayfa × her durum: Chromium'da 390 ve 1440 genişlikte.
  - Her sayfanın ana durumu: 320, 390, 768, 1024, 1440 ve 1920 genişlikte; Chromium, Firefox ve WebKit'te.
  - Her sayfanın ana durumu, şu tercihlerle:
    - reduced-motion,
    - forced-colors,
    - %200 ve %400 yakınlaştırma (320 CSS px reflow),
    - yavaş 3G.
- Her etkileşimli öğe (INTERACTIONS.md):
  - erişilebilir adı, klavyeyle çalışması, görünür odak, odak sırası,
  - beklenen sonucun gerçekten oluşması,
  - disabled iken nedeninin yazması,
  - loading ve çift tıklama kilidi,
  - işlemden sonra odağın nereye gittiği,
  - aria-live duyuruları.
- Her link: 404 yok. Dış linklerde rel ve doğru hedef. Explorer linkleri gerçek veriye gidiyor.
- Her metin (COPY.md):
  - yazım (en-US; cspell + elle okuma),
  - terim tutarlılığı: bir sözlük çıkar (Ulak L1, C-Chain, USDC, invoice, pay link…),
  - büyük harf stili ve noktalama,
  - sayı ve tarih biçimi: USDC ondalığı, saat dilimi açıkça belirtilmiş mi,
  - adres kısaltma biçimi,
  - 320 px'te taşma ve kesilme,
  - hata mesajı kalitesi: ne oldu, neden, ne yapmalı,
  - jargonun açıklanması.
  - DOĞRULUK: her iddia kod ve zincirle kanıtlanmalı. Örnekler: "No AVAX for your buyer", "one signature", "network fees paid by Ulak", kanıt cümlesi.
- Ekrandaki her sayı, zincirden bağımsız olarak (cast ile) okunan değerle otomatik bir testte karşılaştırılsın.
- Erişilebilirlik:
  - axe 0 ihlal (WCAG 2.2 A/AA),
  - her ana akış klavyeyle tamamlanabiliyor,
  - landmark ve başlık yapısı, kontrast,
  - hedef boyutu ≥ 24 px (ana eylemler 44 px),
  - dialog davranışı.
- Sezgisel değerlendirme: Nielsen'in 10 ilkesi ve üç görev için bilişsel yürüyüş:
  1. Satıcı fatura keser ve linki paylaşır.
  2. Alıcı önce kısmi, sonra kalan ödemeyi yapar.
  3. Jüri teminat kanıtını ve bir ödemenin iki zincirdeki izini doğrular.
  - Oturumda ui-ux-behaves gibi yüklü skill'ler varsa kullan.
- Performans ve meta:
  - Lighthouse (mobil + masaüstü), LCP, CLS, INP, bundle.
  - Her sayfada title ve description, OG/Twitter kartı, favicon, theme-color.
  - 404 ve hata sayfaları, robots, makbuz için print stylesheet.
- Görsel regresyon: her düzeltmeden sonra referans görüntülerle karşılaştır. İstenmeyen farkı geri al.

## 8. Faz 3: Bulgu yönetimi ve kök neden düzeltme
Şiddet:
- P0: para, güvenlik, veri kaybı, demo akışını kıran ya da zincirle çelişen bilgi.
- P1: yanlış davranış, ana akışta takılma, WCAG A/AA ihlali, ciddi performans sorunu.
- P2: UX sürtünmesi, tutarsız metin ya da biçim, küçük a11y sorunu.
- P3: kozmetik.

Sıra P0 → P1 → P2 → (Faz 4) → P3. 10:30'da hâlâ P2 kaldıysa kalanları etki/efor oranına göre sırala; düşük etkilileri Faz 4'ten sonraya bırak.

Her P0–P2 için zorunlu döngü:
1. Yeniden üret: önce sorunu gösteren otomatik bir test yaz ve kırmızı olduğunu gör.
2. Kök neden: belirtiyi nedenden ayır. "Neden" zincirini dosya:satır kanıtıyla kur.
3. Araştır, şu sırayla:
   1. projenin kendi kodu ve testleri,
   2. kütüphanenin kaynak kodu (node_modules, contracts/lib/icm-contracts v1.0.9, subnet-evm),
   3. resmi dokümanlar: Next.js 16, React 19, viem, wagmi, Tailwind v4, Foundry, Avalanche (Avalanche MCP ile), WCAG 2.2, WAI-ARIA APG, MDN,
   4. resmi repoların issue'ları.
   - Blog yazılarına en son bak ve doğrulayarak kullan.
4. En az iki çözüm adayını bir tabloda karşılaştır: doğruluk, risk, etki alanı, geri alınabilirlik, test edilebilirlik, kod tabanıyla tutarlılık. En iyisini seç, gerekçesini yaz.
5. Uygula ve varyant analizi yap: aynı hata sınıfının diğer örneklerini bul, hepsini düzelt.
6. Doğrula: kırmızı test yeşile dönmeli, tüm suite geçmeli, görsel regresyonda fark olmamalı. P0/P1'de bağımsız inceleme ajanı kök nedeni ve düzeltmeyi onaylamazsa geri al ve döngüye dön.
7. Kaydet: docs/audit/FINDINGS.md'ye ID, şiddet, belirti, kök neden, adaylar, seçim ve gerekçe, test adı, commit.

Yasak yüzeysel çözümler:
- testi silmek, atlamak ya da beklentisini gevşetmek,
- timeout ya da bekleme artırarak yarışı gizlemek,
- hatayı try/catch ile yutmak,
- eslint-disable, @ts-ignore, any,
- değeri sabitlemek,
- öğeyi gizleyerek sorunu saklamak,
- kök nedeni bilinmeyen retry,
- snapshot'ı körlemesine güncellemek,
- a11y kuralını kapatmak.
Testin kendisi yanlışsa önce bunu kanıtla, sonra testi düzelt ve FINDINGS'e yaz.

Kontrat bulgusu (deploy edilmiş kontrat değişmez):
- Düzeltmeyi ve testini ayrı bir branch'te yap (son-rotus/contract-<ID>), main'e alma.
- API ya da frontend katmanında güvenli bir hafifletme varsa onu uygula.
- README §8.1'e dürüst bir satır ekle, kararı raporda kullanıcıya bırak.

## 9. Faz 4: Yenilik araştırması ve seçici ekleme
Şart: açık P0/P1 yok. Uygulama en geç 12:15'te biter.
1. Araştır:
   - hackathon değerlendirme kriterleri ve ağırlıkları,
   - Postmark spesifikasyonu,
   - ürünün iki zincirli yapısı,
   - benzer gerçek fatura ve ödeme ürünleri,
   - resmi dokümanlardaki yerleşik yetenekler: Next.js metadata ve next/og, View Transitions, print CSS, Web Platform API'leri.
   - En az 15 backend/ürün ve 15 frontend adayı çıkar: sayfa, akış, animasyon, görsel, şeffaflık, doğrulanabilirlik.
2. Sert filtreler (biri bile sağlanmıyorsa aday elenir):
   - kontrat değişikliği ya da yeni zincir tx'i gerektirmez,
   - yeni zorunlu env değişkeni yok,
   - mevcut URL'leri, akışları ve imza biçimlerini bozmaz,
   - tek revert ile geri alınabilir,
   - performans ve a11y taban çizgisini düşürmez,
   - sahte veri yok,
   - §4'e uyar,
   - Postmark kimliğiyle uyumlu.
3. Puanlama (100 üzerinden):
   - jüri kriterlerine katkı: 30
   - kullanıcı değeri: 20
   - düşük risk: 20
   - doğruluk ve doğrulanabilirlik: 10
   - düşük efor: 10
   - düşük bakım ve bağımlılık: 10
   - Eşik 75. En fazla 3 backend/ürün ve 4 frontend yeniliği seç; zaman azsa daha az.
4. Seçilen her yenilik için INNOVATION.md'ye kısa bir tasarım notu yaz: problem, alternatifler, karar, kabul kriterleri, testler.
   - Sonra uygula ve test et: birim, Playwright, axe, görsel regresyon, Lighthouse.
   - Bir kapıdan bile geçmezse tamamen geri al ve "denendi, alınmadı" diye kaydet.
5. Alınmayan her adayı tek satırlık nedeniyle listele.

Aday örnekleri (zorunlu değil; araştır ve puanla):
- Canlı sistem durumu sayfası (zincirden okunur): son teslimat, uçuştaki mesajlar, teminat oranı, zincir başları.
- Bir ödemenin iki zincirdeki izini birleştiren doğrulanabilir makbuz sayfası, "kendin doğrula" komutlarıyla.
- Makbuzda gerçek teslim süresi, blok zamanlarından (örneğin "C-Chain → Ulak 3,2 sn").
- /pay/[id] için next/og ile dinamik paylaşım kartı.
- Yazdırılabilir makbuz.
- Muhasebe CSV'sinde ISO 8601 UTC tarih ve iki zincirin hash'leri.
- Postmark'a uygun, reduced-motion uyumlu mikro etkileşimler.
- Daha iyi boş ve iskelet durumları.

## 10. Faz 5: Doküman doğruluğu ve teslim hazırlığı
- README ve hackathon.json'daki her iddiayı, sayıyı, adresi, tx'i ve test sayısını koddan ve zincirden doğrula. Yanlışı düzelt, yapıyı bozma.
- Güncelle:
  - test sayıları,
  - yeni bulgular (§8.1 risk tablosu),
  - bilinen kısıtlar (§13),
  - kullanılan araçlar (§4),
  - "How you used AI": son_rotus sürecini doğru anlat.
- README'deki TODO'lardan yalnızca repodan kanıtlanabilenleri doldur. Kişisel bilgi gerektirenleri (ekip, video vb.) boş bırak ve raporda listele.
- node scripts/check-submission.mjs: kalan hatalar yalnızca kullanıcı içeriği gerektirenler olmalı.

## 11. Faz 6: Yayın kapıları, push, canlı doğrulama
Kapılar (hepsi geçmeli):
1. forge test geçiyor; coverage taban çizgisinin altında değil; slither'da yeni high/medium yok.
2. Frontend: lint, typecheck, unit, build; Playwright tam matris; axe 0 ihlal; Lighthouse taban çizgisinden kötü değil.
3. Görsel regresyonda istenmeyen fark yok.
4. Zincir invariant'ları tutuyor; preflight 0 uyarı veriyor; watchdog çalışıyor.
5. check-submission yalnızca kabul edilen hatalarla bitiyor.
6. Secret taraması temiz: gitleaks ya da bütün geçmişte elle tarama.
7. Bağımsız inceleme ajanı son diff'i inceledi ve onayladı.
8. Yerel prod modunda smoke testi geçti (`next build && next start`). Vercel preview'a erişilebiliyorsa onda da test et; preview korumalıysa (401 ya da Vercel girişi) bu adımı atla.

Yayın:
- Saat KOD_DONDURMA'dan önceyse ve MAIN_PUSH izinliyse:
  1. son-rotus'u main'e fast-forward et ve push et (force yok).
  2. Production'da salt okuma smoke testi yap:
     - her sayfa açılıyor,
     - kanıt değerleri görünüyor,
     - /pay/1 Paid gösteriyor,
     - bir /l1/tx sayfası olayları çözüyor,
     - tarayıcıdan managed node'a doğrudan istek gitmiyor.
  3. Smoke başarısızsa ilgili commit'leri `git revert` ile geri al, push et, tekrar doğrula.
- Kapılar geçmiyorsa ya da saat geçtiyse push etme. main'i hazırla ve raporda tek komutla bırak.
- KOD_DONDURMA'dan sonra yalnızca P0 düzeltmesi yapılabilir.

## 12. Zaman yönetimi
- Her fazın başında `date` ile saati kontrol et.
- Geride kalırsan şu sırayla kes (önce sondakiler gider):
  1. P0/P1 düzeltmeleri,
  2. yayın kapıları,
  3. doküman doğruluğu,
  4. P2,
  5. yenilikler,
  6. P3.
- KESİN_DUR'da yarım kalan işi bitirmeye çalışma; geri al ve tutarlı bir durumda bırak.

## 13. Son rapor
docs/audit/SON_ROTUS_RAPOR.md (Türkçe). Aynı özeti sohbete de yaz. İçerik:
- 3 satırlık özet.
- Test edilenler, sayılarla:
  - sayfa × durum × genişlik × tarayıcı matrisi,
  - öğe ve metin sayısı,
  - API vakaları,
  - kontrat testleri, mutation skoru, coverage.
- Bulgular tablosu (ID, şiddet, durum) ve her düzeltmenin tek satırlık kök nedeni.
- Eklenen yenilikler (puan ve gerekçe). Alınmayanlar (tek satırlık neden).
- Canlı tx'ler, tam hash'leriyle.
- Yayın durumu: push yapıldı mı, production smoke sonucu.
- Kullanıcı kararı bekleyenler, komutlarıyla.
- Jüri öncesi kontrol listesi:
  - preflight,
  - watchdog,
  - Mac şarjda ve uyumuyor,
  - telefon hotspot'u,
  - elle kontrol edilecekler: gerçek MetaMask/Core ve mobil cüzdan.
Son olarak ~/Projects/ulak/HANDOFF.md'ye son_rotus özetini ekle.
