# ASTARTES II — RETRIBUTORS // 淨化行動

非官方、非商業的同人 3D 網頁第一／第三人稱爆彈槍射擊遊戲，靈感來自 Warhammer+ 動畫《Astartes II》與 Syama Pedersen 的《Astartes》同人系列。所有模型、貼圖、音效與場景皆為本專案程序化生成，未使用官方素材。Warhammer 40,000 與 Astartes 相關智慧財產權屬於 Games Workshop。

## 玩法

在哥德式空間廢船中肅清異形蟲群，撐過五波攻勢，擊倒 Broodlord，開啟撤離閘門並前往綠色撤離點。

- 六波：5、7、9、11、13 隻異形，最後一波為 Broodlord。
- 爆彈槍：彈匣 30 發、備彈 270 發；可撿取彈藥補充。
- 頭部命中造成更高傷害與分數。
- 血量歸零即失敗；擊倒 Broodlord 後閘門開啟，站在撤離點即可過關。

## 操作

| 按鍵 | 動作 |
| --- | --- |
| W A S D | 移動 |
| SHIFT | 衝刺 |
| 滑鼠左鍵 | 射擊 |
| 滑鼠右鍵 | 瞄準（ADS） |
| V | 切換第一／第三人稱 |
| C | 蹲下／站立 |
| SPACE | 跳躍 |
| Q / E | 側身探頭 |
| R | 裝填 |
| M | 音效開關 |
| ESC / P | 暫停／繼續 |

點擊畫面可鎖定滑鼠視角；若瀏覽器不支援指標鎖定，可用方向鍵轉向。

### 觸控操作（手機／平板）

| 控制 | 動作 |
| --- | --- |
| 左下虛擬搖桿 | 移動；推到底自動衝刺 |
| 右側畫面拖曳 | 轉向瞄準 |
| FIRE | 射擊（按住連發） |
| ADS | 按住瞄準 |
| JUMP | 跳躍 |
| R | 裝填 |
| C | 蹲下／站立 |
| V | 切換第一／第三人稱 |
| PAUSE | 暫停／繼續 |

觸控介面會依裝置自動啟用；桌面瀏覽器維持鍵盤滑鼠操作。

## 執行

### 網頁版（已部署）

- 公開網址：https://astartes-ii.pages.dev/
- 原始碼：https://github.com/penink-WH/astartes-ii
- 下載版 Release：https://github.com/penink-WH/astartes-ii/releases/tag/v1.0.0
- 可安裝 PWA：桌面 Chrome／Edge 或 Android Chrome 可「安裝應用程式」；iOS Safari 可「加入主畫面」。Service Worker 僅在 HTTPS 且非 Capacitor／非 QA 模式時註冊。

直接以瀏覽器開啟 `index.html` 也可執行（單一檔案，模型與貼圖已內嵌，支援 `file://`）。若要本機伺服器：

```bash
python3 -m http.server 8080
# 開啟 http://127.0.0.1:8080/index.html
```

### 桌面下載版（Electron）

建置產物位於 `downloads/`（不納入 git）：

- `ASTARTES-II-macOS-universal.zip`：macOS（Apple Silicon／Intel）
- `ASTARTES-II-Windows-x64.zip`：Windows x64
- `ASTARTES-II-Linux-x64.tar.gz`：Linux x64

重新封裝：

```bash
cp index.html electron/index.html
npx @electron/packager electron "ASTARTES-II" --platform=darwin --arch=universal --out=downloads --icon=electron/icon.icns --overwrite
npx @electron/packager electron "ASTARTES-II" --platform=win32 --arch=x64 --out=downloads --icon=electron/icon.ico --overwrite
npx @electron/packager electron "ASTARTES-II" --platform=linux --arch=x64 --out=downloads --overwrite
```

### Android 下載版

- `downloads/ASTARTES-II-Android-debug.apk`：Android 8.0+（minSdk 26）除錯簽章 APK，可直接側載安裝。
- 重新建置：

```bash
cp index.html www/index.html
npx cap sync android
cd android
JAVA_HOME=/opt/homebrew/opt/openjdk@21 ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew clean assembleDebug --no-daemon
```

### iOS

目前環境沒有完整 Xcode 與簽章憑證，無法產生 IPA。iOS 使用者可先透過 Safari 開啟網頁版並「加入主畫面」；若要原生 iOS 版，需在具備 Xcode 與 Apple Developer 帳號的環境執行 `npx cap add ios` 後簽章建置。

### 校驗碼

`downloads/SHA256SUMS.txt` 包含 macOS、Windows、Linux 與 Android 產物的 SHA-256。

## 開發

```bash
npm install
npm run assets   # 重新產生 src/assets/*.glb 與 src/assets.js
npm run build    # 產生根目錄 index.html
npm test         # 無頭 Chrome 完整 QA（需本機 Chrome）
```

- `src/`：遊戲模組（`main.js`、`player.js`、`weapon.js`、`entities.js`、`arena.js`、`textures.js`、`audio.js`）。
- `tools/exporter.js`：程序化模型生成器（爆彈槍、異形、Retributor）。
- `tools/preview.js`、`tools/preview.mjs`：獨立模型預覽與多角度截圖。
- `test/qa.mjs`：Playwright 無頭 Chrome 完整 QA（桌面流程、第三人稱、Boss、勝敗、手機寬度）。
- `test/touch.mjs`：Playwright 觸控操作 QA（搖桿、射擊、瞄準、跳躍、裝填、蹲下、視角、拖曳轉向、暫停）。
- `test/deploy-check.mjs`：檢查 Cloudflare Pages 公開網址、Service Worker 與 manifest。
- `test/electron-check.mjs`：啟動封裝後的 macOS Electron App，透過 CDP 驗證操作。

## 已知限制

- 角色與場景為程序化低中階細節模型，非動畫電影級高模；外觀是依參考圖與設定資料製作的同人風格近似。
- 音效為 WebAudio 即時合成，無外部音檔。
- 無頭瀏覽器通常無法真正取得指標鎖定；實際操作請以有焦點的桌面瀏覽器開啟。
- Android 版目前為除錯簽章 APK；iOS 原生版受環境限制尚未提供。
- 桌面版以 Electron 封裝單一 HTML，首次啟動需載入內嵌模型，可能需數秒。
- 公開網頁版以 Cloudflare Pages 為準；GitHub Pages 仍受建置流程限制。

## 授權

同人、非商業、非官方專案。Warhammer 40,000、Astartes 及相關名稱與標誌屬於 Games Workshop。請勿將本專案用於商業用途或冒充官方產品。
