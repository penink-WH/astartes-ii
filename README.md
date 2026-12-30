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

## 執行

直接以瀏覽器開啟 `index.html` 即可（單一檔案，模型與貼圖已內嵌，支援 `file://`）。若要本機伺服器：

```bash
python3 -m http.server 8080
# 開啟 http://127.0.0.1:8080/index.html
```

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
- `test/qa.mjs`：Playwright 無頭瀏覽器 QA。

## 已知限制

- 角色與場景為程序化低中階細節模型，非動畫電影級高模；外觀是依參考圖與設定資料製作的同人風格近似。
- 音效為 WebAudio 即時合成，無外部音檔。
- 無頭瀏覽器通常無法真正取得指標鎖定；實際操作請以有焦點的桌面瀏覽器開啟。
- 目前僅提供網頁版；桌面與行動下載版為後續工作。

## 授權

同人、非商業、非官方專案。Warhammer 40,000、Astartes 及相關名稱與標誌屬於 Games Workshop。請勿將本專案用於商業用途或冒充官方產品。
