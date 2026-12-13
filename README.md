# JARVIS · 3D Particle Visor HUD & Interactive Audio Showcase

**JARVIS Cybernetic HUD**, saf kızıl (`#FF1E2D`), obsidyen siyah (`#040406`) ve beyaz (`#F4F4F6`) paletle tasarlanmış; **Three.js WebGL derinlik parçacık kafası**, **manyetik curl-noise alan bulutu**, **Gemini Live sesli asistan** ve **MediaPipe el izleme (Air Mouse)** özelliklerini birleştiren etkileşimli bir masaüstü & portfolyo vitrini uygulamasıdır.

## Öne Çıkan Özellikler

- **Gerçek 3B Video Derinlik Parçacık Kafası (`THREE.Points`):** Canlı video karelerinden gerçek zamanlı örneklenen ~23.700+ parçacıklı (mobil ve yazılım GL için adaptif yoğunluklu) hacimsel 3B büst.
  - **Mouse / Air Mouse Parçalanma Fiziği:** İmleç kafa üzerinde gezdirildiğinde veya tıklandığında parçacıklar 3B uzayda dağılır ve yaylı-sönümlemeli (spring-damper) fizikle pürüzsüzce eski formuna geri birleşir.
  - **Ses Tepkili Vokal Dalga:** Mikrofon girişi ve Gemini Live ses çıkışı yüz konturlarında Z-ekseni akustik dalga ve parlaklık artışı oluşturur.
- **Manyetik Curl-Noise Bulutu:** 3B kafa büstünün altında dipolar manyetik alan çizgileri boyunca akan, ses frekanslarına ve fare çekim/itme alanına tepki veren dinamik parçacık bulutu.
- **Düzenlenebilir Tam Genişlik Piksel LED Matris Şeridi:** Alt kenarda ses seviyesine duyarlı kayan LED diyot matrisi (`EDIT LED` ile metin düzenlenebilir ve `localStorage` üzerinde saklanır).
- **Showcase (Vitrin) Modu (`H` Kısayolu):** LinkedIn ve GitHub demo kayıtları için yan/alt HUD panellerini tek tuşla gizleyerek 3B sahneyi tam ekrana yaklaştıran sade görünüm.
- **Gemini Live API + MediaPipe Air Mouse + Apple M2 Telemetri:** Çift yönlü sesli komutlar, parmak hareketleriyle imleç/tıklama kontrolü ve yerel Python ajanı (`jarvis_mac_agent.py`) ile macOS donanım telemetrisi.

## Kurulum ve Çalıştırma

```bash
npm install
npm run dev
```

Yerel macOS kontrol köprüsünü çalıştırmak için:

```bash
python3 -m venv ~/Downloads/jarvis-env
~/Downloads/jarvis-env/bin/pip install fastapi uvicorn psutil openpyxl
~/Downloads/jarvis-env/bin/python3 ~/Downloads/jarvis_mac_agent.py
```
