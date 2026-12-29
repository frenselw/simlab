# 小小航天家：火箭升空與返航

現行版本見[全程美術改造及驗收紀錄](42-rocket-explorer-world-art-plan.md)。普通入口及舊的 `#launch-site` 都由空白工廠開始。「試看發射場」臨時使用示範火箭，返回工廠保留自己的組裝。畫風已延伸至地球各尺度、軌道、月球及返航。

## 2026-12-22 地球發射場美術預覽（歷史版本，入口行為已取代）

沿用獨立探索工作台，無評核、評分、提交、SCORM 或持久快照。一般入口由工廠開始，預覽入口 #launch-site 在地形就緒後展示一枚未點火的示範火箭，可返回工廠修改。載入失敗沿用重試，組裝中的設計優先。保持飛行、地勢、天體與接地模型。

在日間近地跟隨視角試用水粉雲層、草甸與分層光影。使用原有 Three.js、地形及材質快取，避免全屏後處理。低畫質減少近景，減少動態效果或暫停時不推進風動。夜間、升空、軌道及登月沿用對應光照。用現有發射鏡頭、場地及畫質回歸，加上預覽入口的桌面、手機可信觸控點火、返回及繪製負荷對照。實機幀率另驗。

第一版已部署到[私人預覽](https://simlab-meadow-launch.ieyp.chatgpt.site)。Sites 專用首頁以 `data-launch-site` 開啟示範。部署檔案保留飛行所需的啟動地形，省略未啟用的串流細節圖塊和獨立地形樣本。獨立 ZIP 仍按完整清單建立。發射場的遠景山影是天空的一部分，沒有加入碰撞。近地跟隨鏡頭在離地 12–190 m 過渡回原有俯角。

Chrome 159 在本地以部署檔案通過 390×844 和 844×390 可信觸控、1280×800 滑鼠的點火、離地、暫停及返回工廠。Windows 顯示卡曾報地表著色器 X4000，改用明確紋理梯度及單一回傳後重測沒有警告。以同一示範火箭、390×844、DPR 1、自動畫質最高級及各版預設鏡頭對照，每幀繪製由 138 降到 127 次，三角形由 117,442 降到 116,558，估算紋理用量由 45.2 增至 47.3 MiB。證據見 `output/playwright/rocket-side-booster-lab/meadow-original.json` 和 `meadow-site.json`。這是整體構圖比較，未量度實體手機幀率。Sites 已回報部署成功，未能在已登入的瀏覽器驗證線上畫面。

沿用已登記的發射鏡頭、場地及畫質檢查。修正後原始碼及解壓 ZIP 共 10 個流程通過，包含夜間照明，沒有 JavaScript 或 HTTP 錯誤，見 `output/playwright/rocket-side-booster-lab/meadow-regression.json`。火箭 Node 測試、修正後美術與光照測試、`npm run check:tests`（309 個入口）及 `git diff --check` 通過。

## 既有月球任務

[月球飛掠試作計劃](42-rocket-explorer-lunar-flyby.md)記錄三維物理、可行航線和燃料餘量。P2 由工廠的「月球飛掠」進入，沿用現有火箭並加入精準關機和途中修正。

[一鍵奔月、自動入軌與手動登月計劃](42-rocket-explorer-lunar-landing.md)記錄下一階段的任務設計。玩家由地球發射台出發，待飛控完成環月軌道驗證後接手登月艙。

2026-11-21，直接以 `file://` 開啟入口時，頁面會顯示本機伺服器的開啟連結及啟動方法。Chrome 已驗證源碼及解壓 ZIP 的檔案提示，並確認解壓 ZIP 透過本機 HTTP 渲染 3D 場景及啟用「一鍵登月」。測試證據見 `output/reports/rocket-local-open.json`。

## 太空艙頭燈與引擎尾焰

太空艙眼珠在陰影中亮起，加入暖白光暈，低空另有沿太空艙前方的短光束，隨大氣變薄淡出。引擎點火時加亮尾焰的白熱核心及外焰，示範火箭的二級藍白尾焰更明顯。涵蓋發射台、升空、分級、分艙及關機後滑行。沿用原有飛行狀態、素材及封裝依賴。評核、評分、存檔及 SCORM 不適用。

沿用瀏覽器的發射鏡頭與推進特效回歸，在原始碼及獨立封裝核對日夜頭燈、二級點火／關機和尾焰畫面，並保留桌面及手機尺寸的截圖。

Chrome 157 的原始碼與解壓獨立版共 8 個流程通過，沒有 JavaScript 或 HTTP 錯誤。兩版的夜間頭燈及二級尾焰截圖相同，已檢視 390×844 手機尺寸與 1280×800 桌面畫面。5 組 Node 測試、`npm run check` 及 `npm run check:tests`（309 個登記入口）通過。已重建 `output/packages/rocket-explorer-standalone.zip`，封裝內容逐檔與源碼比對。瀏覽器證據見 `output/playwright/rocket-side-booster-lab/headlights-exhaust-report.json`。實體手機待驗。

## 發射煙霧、低空尾流及再入光效原型

範圍為本工作台的 `scene.js` 與 `scene-art.js`。沿用 Three.js、程序煙霧貼圖、場景畫質級別及既有推力、大氣密度、姿態與熱流數據。全程零新增網絡素材及請求；首屏 JavaScript 增量以 gzip 後 5 KiB 為上限。純探索，評核、rubric、權威快照及 SCORM 皆 N/A。發射、飛行、再入的視覺資料暫存於場景，運行中推進，暫停時停止，回工廠及新試飛清除。

點火後在導焰槽入口和出口生成不同速度及大小的煙團，槽口煙沿地面擴散並升起；推力與近地高度控制新煙。飛行尾焰沿噴嘴，形狀隨油門和空氣密度連續調整；尾流粒子保留噴出時的地面參考位置和方向。助推器附著及分離後沿各自噴嘴繪製。太空艙再入分成迎風弓形光層、沿艙流走的尾流及盾面餘熱；只在飛行且傘收妥時呈現等離子光。視覺參考為 [Falcon Heavy 發射](https://science.nasa.gov/image-detail/europa-clipper-lifts-off-on-a-spacex-falcon-heavy-rocket/)、[尾流隨高度變化](https://aviationsystems.arc.nasa.gov/publications/2014/NASA-TM-2014-216622.pdf#page=50)及 [Orion 再入](https://www.nasa.gov/news-release/video-gives-astronauts-eye-view-inside-nasas-orion-spacecraft/)。

驗證用既有火箭瀏覽器 job 對照源碼／解壓獨立版：0／2／4 助推器、地面煙消散、低空轉向／關機／分離、稀薄大氣、正向與偏斜再入／減速、低畫質及暫停。記錄可信操作、相同鏡位前後截圖、冷載入請求及程式碼體積；實機幀時間待實體手機確認。

實測源碼與解壓獨立版共 8 個瀏覽器流程，JavaScript／HTTP 錯誤各 0。四組新版截圖在兩種交付逐位元一致。低畫質煙團上限 20，正常畫質上限 56。首屏 JavaScript 及獨立 ZIP 各增 2,093 bytes（壓縮後），首屏兩版各 31 個請求。附帶執行 activity art／recovery／runtime、獨立包契約、`check` 及 `check:tests`（307 entries）。本地工作樹相對 `07286ed1` 的選取預覽為 affected／單一活動／265 entries，見 `output/reports/rocket-propulsion-selection.json`。截圖及瀏覽器紀錄在 `output/playwright/rocket-side-booster-lab/`，其中 `propulsion-regression-report.json` 為新版測試，`propulsion-comparison-report.json` 為同鏡位對照。

獨立執行的冷載入對照使用 Chrome 390×844、70 ms 延遲與 1 MiB/s 下載；兩版各五次，工廠可組裝中位時間由 2,066 ms 到 2,141 ms，完成飛行準備前的資源路徑集合相同。完整數字見 `propulsion-startup-report.json`。桌面同鏡位的四助推器發射 draw calls 由 108 到 106，低空由 96 到 95；實體手機及平板的幀時間待驗。

### 發射節奏及再入迎風面修訂

點火後在台上預備 1.5 秒並建立蒸汽雲，離台首 6 秒保持 1×，近地跟隨鏡頭從以發射台為參照逐漸接回火箭。預備屬播放流程，解鎖後開始飛行時間與燃料積分。沿用煙池大小，放大近火箭的蒸汽團並保留槽口煙，目標是離地初段遮住約半支火箭。再入尾跡沿現有氣流方向，發光層在艙側與隔熱盾附近隨入射角變形。純探索，評核、存檔及 SCORM N/A。驗證暫停續播、離地加速及倍率，擷取發射台與 45° 手機截圖，核對粒子上限及零新增網絡素材。

四助推器對照在點火定格及 T+0.9 秒可見蒸汽遮罩，T+2.1 秒火箭已穿出煙團並升到 28.9 m。圖組在 `output/playwright/rocket-side-booster-lab/` 的 `source-boosted-*.png`。以 `07286ed1` 為基準，累計首屏 JavaScript gzip 增量 2,765 bytes，資產清單相同。Node runtime、model、recovery 及 `check:tests`（307 entries）通過。工作樹選取預覽 affected／265 entries，見 `output/reports/rocket-boosted-propulsion-selection.json`。物理參考為 [NASA Falcon 9 發射程序](https://www.nasa.gov/commercial-crew-program-press-kit/)與 [Orion 艙體 Mach 5 風洞圖組](https://ntrs.nasa.gov/citations/20140007360)。

最終源碼與解壓獨立版的特效流程均通過，HTTP 及 JavaScript 錯誤各 0，四組截圖逐位元相同。證據為同目錄的 `boosted-propulsion-report.json`。390 px 截圖為 Chrome 手機尺寸模擬，實體手機幀時間待驗。

起飛跟隨鏡頭按目前畫面比例和縮放限制發射台偏移，並隨高度、時間及離台水平距離平滑淡出。保留最初離地的地面參照，維持快升火箭的艙頂畫面空間。純探索，評核、存檔及 SCORM N/A。以短火箭及四助推器火箭檢查手機、桌面與放大時的逐幀構圖。

源碼與解壓獨立版在 390×844／1280×800、1×／1.75× 鏡頭縮放共擷取 336 次構圖，最小艙頂空間為畫幅 4.3%，連續樣本的最大中心位移為畫幅 5.7%。JavaScript 及 HTTP 錯誤皆為零，`check:tests`（307 entries）與 runtime 測試通過。證據見 `output/playwright/rocket-side-booster-lab/launch-camera-report.json`。

## 其他現行專項

### 日心圖與手機效能

地月任務分艙後，可從鏡頭選單開啟日心圖，沿用原操控。太陽外觀、關機預測、手機效能及原有任務回歸結果見[第零及第一階段計劃與驗證](42-rocket-explorer-heliocentric.md)。

### 星空、銀河與地球夜面照明

星空、海陸、雲及機體已共用恆星方向和月光。近地機體的補光在地月轉移途中逐漸退出。源碼及解壓包的夜面測試通過，實體手機效能待驗。見[專項計劃與實作證據](42-rocket-explorer-night-sky-lighting.md)。

### 發射場道路取樣與等離子光強度

各尺寸共用 512×2048 程序道路貼圖，使用道路座標導數及斜視角取樣，保留原道路位置。等離子外觀以速度平滑修正熱流亮度，普通上升速度時淡出，高速下降及高速上升仍可顯示。3–5 km/s 是視覺漸變區間。純探索，評核、存檔及 SCORM N/A。測試道路連通、貼地及手機取樣，對照同高度的普通上升、高速上升與再入。

源碼及解壓獨立版各通過 574 個道路中心取樣，斷點為零。57 km 的 2.45 km/s 上升案例無等離子光，高速上升及 7.24 km/s 再入案例仍顯示。測試報告位於 `output/playwright/rocket-side-booster-lab/` 的 `road-and-plasma-report.json` 及最終共用貼圖的 `sharper-road-final-report.json`。本輪 JavaScript gzip 增量 103 bytes，程序道路貼圖 mipmap 預算增約 2.7 MiB。Recovery、`check` 及 `check:tests` 通過。實體手機渲染效能待驗。

[地形下載精簡與畫質保留計劃](42-rocket-explorer-terrain-download-optimization.md) 記錄 5 MB 地形容量目標、多層格點壓縮、近場精度、無損法線補載及畫質與碰撞驗收。實際格式、格點誤差及交付證據記在該專項的實作紀錄。

[飛行事件與分段載入計劃](42-rocket-explorer-flight-events-and-loading.md) 記錄三種尺寸的事件列、工廠先行及按視角補載的實作與驗收決定。

[日地月運動、光照與天空觀測](42-rocket-explorer-sun-earth-moon.md) 記錄首版實作、星曆資料及獨立版驗證。

地貌重新設計：[自然地貌重新設計方案](42-rocket-explorer-natural-terrain-redesign.md)。2026-11-08 使用者指出首版有格仔及橫直交叉紋，視覺品質需重做；本輪獲授權先實作40km獨立預覽，主模擬全區等待使用者視覺確認後才擴展；樣本驗證及發佈記於專項。首版實作與發佈紀錄保留於[原地貌計劃](42-rocket-explorer-terrain-vegetation.md)。

目前專項：[視覺座標、升空鏡頭與着陸一致性修正計劃](42-rocket-explorer-visual-consistency.md)。2026-11-08 已重現並實作修正高度／配置依賴的模型放大、已着陸零速度仍隨時間移動的地景，以及着陸姿態帶動鏡頭；專項文件記錄根因、固定地球決定、修正次序及跨時間驗收。實際驗證與部署結果記於專項及本文件末尾，下方舊證據只代表各次歷史變更。

本計劃取代此slug先前SCORM活動及評核計劃。使用者明確要求改為純探索、兒童及學生可反覆遊玩，移除全部評分、提交、成果紀錄與Moodle流程。原rocket-space-mission-lab保持不變；原Site project／網址保留。

依共用設計plans/00-shared-platform-and-style.md與docs/simulation-scorm-production-guide.md的scope-and-shared-cores契約：本次是非評核workbench。風險／rubric／正式提交／答案snapshot／LMS resume／分數信任：全部N/A；不再建立attempt或SCORM套件。重新整理回空白工廠，沒有localStorage／LMS自動還原；不新增匯入匯出。保留物理、音效、鏡頭、助推器／分級／太空艙與返航、10°／10%與±1%油門、fullscreen。

## 產品與狀態

完整主題「小小航天家：火箭升空與返航」。單行約49px頂欄只放品牌／短副題、音效及fullscreen；刪除任務tabs與狀態列。控制區不再放評核目標，閉合飛行指南放下方，飛行設定不再重複標題；返航標題與動作同一行。手機320／390短屏及844橫屏均保留44px按鈕、獨立控制面板捲動與原手勢所有權。

只保留workshop→pad→ascent／coast→ended；variant固定0，模型只持有設計及當前flight，無records／check／schema／result。返回工廠可保留設計反覆試飛，清空設計只在工廠可用；頁面refresh fresh。Orbit提示僅描述物理及提供指引，不以分數或過關判定限制探索。Technical failure顯示載入／操作提示，不聲稱已保存或已提交。

## 範圍與依賴

替換ui-runtime為純記憶體play controller，main／index移除評核UI與分支；model移除評核phase/actions。移除本slug的scoring／persistence／legacy／lifecycle測試及SCORM manifest；shared scorm／activity-flow保留供其他活動但本工具不載入。assets.json成為唯一standalone執行檔宣告，tools/package-rocket-explorer.js產生standalone ZIP、無imsmanifest.xml。更新catalogue、Site標題與dist，不改原活動或其他workbench。

## 驗證決策

保留並遷移物理Node測試（發射、軌道、solid／staging、返航、熱防護、傘、撞地、聲音、互動／素材），刪除已失效評分／LMS codec測試，以workbench controller測試覆蓋新啟動／reset／pause／非法command及frame budget。Browser由SCORM attempt fixtures改為source與解壓standalone；檢查API存在也零讀寫、無評分提交DOM／scripts、refresh fresh、反覆試飛，手機緊湊頂欄及trusted touch／fullscreen／dial-fader、助推器／二級／太空艙轉向與分離、開傘平滑鏡頭及安全返航，保留WebGL錯誤／遺漏資產檢查。registry與selection-preview隨刪除的assessed owners更新，不假稱舊58 cases仍完整執行；與assets一致的ZIP／Site closure及原481檔hash驗證。真手機未驗證；真Moodle readiness對本工具N/A。

### 姿態控制與太空艙接地規則

完整火箭、分級後的上級與分艙後仍可操控的火箭本體，以及太空艙，共用免計推進劑的姿態控制（RCS）模型。兩對凹入外殼的噴口各自提供相反扭矩。角加速度為 20°/s²，轉速上限為 12°/s。較大幅轉向時，起轉與煞停各噴射約 0.6 模擬秒，中間關閉噴口滑轉。噴流和音效讀取當前施加的扭矩。太空艙剩餘燃料只供返航引擎使用，開傘後由氣流及傘繩穩定姿態。

太空艙接觸地面或水面一刻的總速率低於 20 m/s 判為安全着陸，涵蓋未開傘的情況。達到 20 m/s 判為撞毀。已有的觸地法向、側向速度與坡度繼續供傾側和浮沉動畫使用。下方 6／5 m/s 分量門檻是舊版本的驗證記錄。

沿用返航、音效、飛行和着陸測試。覆蓋有油和零油時的姿態控制、返航引擎耗油及鎖定、無傘與開傘時門檻兩側的觸地、着陸與撞地事件，並驗證既有完整返航流程。

凹入式噴口及反向煞停的驗證包括 14 個活動 Node 測試檔，以及來源與解壓獨立版合共 30 個 Chromium 流程。兩種交付均確認四個凹槽向內、噴流從開口發出、零油滑轉與反噴、到位時角速度為零。瀏覽器及資源載入錯誤均為零。沿用已登記的測試入口。[瀏覽器報告](../output/playwright/rocket-side-booster-lab/explorer-report.json)

本機 14 個火箭 Node 測試檔、`npm run check` 和 `npm run check:tests` 通過。來源與解壓獨立版各通過 14 個 Chromium 流程，確認零油仍可轉向及顯示噴流，無傘以 19.9 m/s 接地安全着陸，以 20.1 m/s 接地判撞毀。完整的開傘返航流程也通過。[瀏覽器報告](../output/reports/rocket-capsule-rcs-landing-browser.json)

## 已執行驗證

- 8 個模擬 Node 測試檔及 standalone browser/package contract 共 9 項通過；registry／selection 另 2 項通過。`npm run check` 與 `npm run check:tests` 通過（301 entries：258 Node、43 browser；48 helpers、2 manual）。
- source 與解壓 standalone 各 14 個 browser flows，共 28 個通過：六種 viewport layout、trusted assembly、四 viewport 10°／10%／±1% controls、fullscreen popup、雙飛船控制／分離、完整再入及兩級降落傘返航、平滑開傘鏡頭和二級觸地。Runtime errors／HTTP 資產錯誤均為零。
- 最後標題置中及刪除舊計分說明後，額外重新跑 source／standalone 各六 viewport layout；API／Storage trap 零讀寫。純網頁 refresh fresh、保留設計重新試飛、無舊評核 DOM／scripts。
- 瀏覽器報告：`output/playwright/rocket-side-booster-lab/explorer-full-report.json`（完整流程）及 `explorer-report.json`（最後 layout）。Node／registry／layout console 在 `output/reports/rocket-explorer-*.txt`。
- 原活動 481 個 protected files SHA-256 全部一致。實體手機尚未驗證；本工具無 Moodle readiness gate。

## 本次交付

- Runtime commit：`cc4dc9d3908db08f5fa1c6ee7c93fe810d3e28fd`。Committed selection-preview：`output/reports/rocket-explorer-selection.json`（base `f7bef6047641f8193253db1528699dfbdb08885c`）；此為選測預覽，不宣稱全庫套件已執行。
- 手機及桌面六種尺寸最終 header 實測52px；主題及音效／fullscreen同一行。
- Standalone ZIP：`output/packages/rocket-explorer-standalone.zip`，471 entries、15,980,471 bytes；無 imsmanifest.xml、scoring／persistence／shared SCORM runtime。SHA-256 `d4155347b08038b482c918ecaab4328b845f02ae330d96485bcee600bc10965f`。
- Final ordered runtime SHA-256：`920c639e8e2b1e1195a2b1f4282470910506db8df2504a29e277ef30d31ff495`；source／解壓standalone與Site dist 471檔一致；Site另有root entry及build-info，共473靜態檔。
- 同一private Site：`appgprj_6aeca66555b481919803e437687c4fa8`；網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。Owner-private audience保持，Site顯示標題已更新。
- 官方helper將目前新檔建立並推送 Site commit `885c82d53d564d3f841382ff37b1376756d5dfb4`；其後部署該SHA之archive。Version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_1bb256bdf8dc8191a104480bab71204f`；deployment `appgdep_6aef50aa080081919338f94c53557513`，server回傳 succeeded（2026-11-08 00:24 +08）。
- 部署前自動審核曾因opening receipt為舊SHA而拒絕helper input；核對helper先commit／push current source的流程與471檔一致證據後，同一官方helper重試通過。沒有部署舊SHA或回退。

## Subagent 審查跟進

本次限定審查探索版模擬，不改原火箭活動。已重現：太空艙燒毀後，仍存活二級可用1000×，但frame loop錯用已終止太空艙的下落速度限縮步長，導致實際約0.8×。修正邊界限速只檢查仍飛行本體；驗證已終止太空艙＋存活二級、原有正常再入及frame budget。狀態／rubric／SCORM仍N/A，無新功能。審查其餘結論及執行證據於完成後補錄。

Subagent確認兩項P2，均已修正：

1. 太空艙在65 km再入燒毀、二級仍在200 km手動滑行時，原1000×實際只達0.8×；frame邊界檢查排除已終止本體。
2. 太空艙離開100,000 km模型界線、二級仍在200 km時，原每次繼續只運行2模擬秒便暫停；radius-stop亦只對仍飛行太空艙生效，保留七日上限與全部結束停止。

修正前regression已失敗；修正後Node/package九檔通過。Chrome在source及解壓standalone各執行雙飛船控制、沿軸分離、RCS和兩種終止太空艙＋存活二級1000×操作；均通過、無runtime／HTTP errors。證據`output/reports/rocket-explorer-audit-node.txt`、`rocket-explorer-audit-browser.txt`及browser report。

另以真實Web Audio native-click啟動，確認穩定軌道音樂有非零RMS訊號，真空飛行音效為零；暫停、實際繼續按鈕恢復及靜音通過。證據`output/reports/rocket-explorer-audit-audio.json`（驗證音訊圖訊號，沒有量測揚聲器）。Subagent未再重現組裝、分離動量、自動離軌、開傘、熱防護或套件重大缺陷；不宣稱無bug。原二維及簡化姿控／熱劑量限制保留；實體手機仍未驗證。

審查修正交付：runtime commit `a00456f760694f112cb08901100515f0917d48ab`，Site新source commit `1561a7a20ef302cd82bfd1c5c320338682ddc5b8`。部署 `appgdep_6aef52fb41e48191ad73d187f6e5532d`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_0c9aacf4c7348191b8c9066a8559b25c`，server回傳 succeeded（2026-11-08 00:34 +08），同一owner-private網址。

`npm run check`／`check:tests`通過，registry仍301 entries；committed selection-preview `output/reports/rocket-explorer-audit-selection.json`（base `8b0dbb64ace3b746d4fb491b714382097577e200`），不宣稱全庫測試執行。審查browser報告 `output/playwright/rocket-side-booster-lab/explorer-audit-report.json`。本次ordered runtime SHA-256 `dc58f21698ef8366bae97ec1cf58fe1b6f2aab541691e126f2c6b65e186cb50b`；ZIP471 entries／15,980,482 bytes，SHA-256 `268223e281b06cd62cb74e7980ed5f2c518743e5bc5c1f0a25e041f106e30ab5`，source／解壓standalone／Site471檔一致。原481檔hash不變。

## 飛行操作重新分區

依使用者要求：油門與360°轉向盤必須是flightPanel第一個可見內容；將操控對象、繼續／暫停、點火、分離、降落傘待命與時間倍率移至header同一固定toolbar。至少960px的主題及toolbar採一行；720–959px將主題行保留、toolbar另排一行；低於720px的toolbar用三欄兩行：操控／繼續／倍速，以及點火／分離／降落傘；44px目標、不橫向藏掣。降落傘位置固定，分艙前／操控二級時禁用，維持原有待命及安全自動開傘物理。近／遠地點及T+保留成controls-pane頂部的小型讀數列，狀態說明與返航細節移至主操控之後。

本次不改物理、聲音、倍速規則或探索狀態；評分／SCORM仍N/A。驗證source與standalone的workshop／flight／detached／ended header排版、六viewport無重疊及所有按鈕可見、panel首項位置與捲動、trusted touch／fullscreen兩個popup、native點火分離及開傘流程。既有Node／package、registry及原481檔hash需保持。

操作列重排驗證：9個Node／package測試檔通過；`npm run check`及`check:tests`通過，registry仍301 entries。source及解壓standalone完整瀏覽器共40 flows通過（每邊12個workshop／detached layout、native assembly、4尺寸controls／fullscreen、兩飛船／終止狀態、完整返航與effects）；runtime／HTTP錯誤零。24 layout flows確認六尺寸全部8個header按鈕（6飛行操作＋聲音／fullscreen）至少44px且無重疊、toolbar在panel捲動時不移動、flightControls是flightPanel第一項、native切換操控與降落傘待命成功。Pad／ended亦由真實發射與安全着陸流程覆蓋。

Header實測：workshop各尺寸52px；flight桌面1280為52px、844橫屏99px、320／375／390手機147px。手機兩排操作列沒有橫向藏掣；390×460短屏仍有167px場景及109px可捲控制面板，390×844有373px場景及288px面板。報告`output/playwright/rocket-side-booster-lab/explorer-toolbar-report.json`，console／build／selection在`output/reports/rocket-explorer-toolbar-*`。Committed選測預覽 base `a0d51df39611bba0e79230e7b4058e49627aeca8` → runtime commit `331f315c371d34936592c10eed0ac710d45501f6`；這是選測預覽，不是全庫測試執行。

Runtime ordered SHA-256 `d8cbb2964a17b0bc8d3d3a75da4a9cc627e1ed9b5d82085a3e9df5777addc3dd`；standalone ZIP471 entries／15,980,584 bytes、SHA-256 `af5a155f37b9f2119e3c53a3de2b129faca482bf9b3ce0f9c30d157d1994226e`；source／解壓ZIP／Site471檔一致。舊火箭活動481個hash不變。實體手機仍未驗證。

重排版本已發佈至同一owner-private Site，官方helper新source commit `1c65ee5a0e14f633d071e7109d5fafb5facd844c`；deployment `appgdep_6aef56db6a4c8191a024490501890ab8`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_4a3475379e748191ae0adf395de2013b`，server回傳 succeeded（2026-11-08 00:50 +08）。原網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。

## 降落傘觸地連續動畫

使用者指出下降及觸地塌傘過渡生硬。確認現行landed分支會以零速度重新計風向、強制flow=1，scene亦將艙身瞬間擺正。改為捕捉最後空中傘形／風向／繩長，在觸地首幀保持幾何及艙身朝向；其後用約5.5秒獨立視覺時間分段鬆繩、失壓、側傾下沉、接觸地面及皺摺阻尼收尾。保留紅白花紋、24繩、現有開傘條件／阻力／安全落地物理，不改snapshot或探索狀態。Reduced-motion採0.45秒淡出／淡入、無快速側移或飄動；背景不推進，物理暫停時容許觸地視覺收尾；同一任務切換操控保留正在塌落的傘，不重新跳到終點。布及繩以艙身朝向及地面法線投影，避免穿地。

驗證production Three幾何首幀差異、鬆繩／洩氣／接地／收尾中間幀、無模型狀態變動、30/60FPS一致、reduced-motion、斜艙／斜坡接地、操控切換連續，以及實際完整返航（包括20×下降）的source及standalone。新增於既有browser owner的parachute case；不新增依賴／部件／物理模組。既有9個Node/package測試、registry及protected481檔維持。

視覺驗證另修正：最後接地採漸進法線貼地，避免斜坡上高側懸空；洩氣過程傘瓣逐步摺曲，並避開艙身外形，避免硬碟般翻倒或穿過太空艙。

觸地動畫驗證：9個Node/package檔案、`npm run check`及`check:tests`通過（仍301 registry entries）。最終source與解壓standalone共14個針對性browser flows：8個parachute（1280桌面60／30FPS、390手機60FPS、reduced-motion）及各2個完整20×返航、effects／鏡頭、雙飛船／終止狀態。全部報告runtime hash一致、runtime／HTTP錯誤為零；沒有重跑本次不涉及的其餘完整layout／assembly／controls cases，不宣稱全庫測試。

所有觸地首幀布／繩幾何最大差為0，艙身角度不跳；正常60FPS每幀最大傘面位移約0.152m、30FPS約0.305m，最後幾何30／60FPS一致。普通塌落5.5秒，坡面布／繩不穿近似接地面，最後布面最高約0.368m；兩次native切換操控後仍同一canopy／相同landingAge。視覺收尾前後模型JSON不變。Reduced-motion .45秒以低透明度切換形狀，首幀亦無跳變、沒有快速可見側移。Normal及reduced-motion截圖已目視；背景凍結沿用既有document.hidden guard，未新增實體手機背景測試。

報告`output/playwright/rocket-side-booster-lab/explorer-chute-report.json`、同前綴`return/effects/flight-report.json`；console及build／committed selection-preview在`output/reports/rocket-explorer-chute-*`。Runtime commit `36a867982d65e004fff03b12f92016a955370654`，selection base `611d56d`；預覽不是全庫執行證據。Ordered runtime SHA-256 `0318987830cfef1bf95061954bd51440a117a0743eade2dc5fd834edae965321`。Standalone ZIP471 entries／15981844 bytes，SHA-256 `98406dcb986647b450190bb28fe453d684f8cbc0f6458c7a95ef6e89026ac18a`；source／解壓ZIP／Site471檔一致，舊火箭481檔hash不變。實體手機未驗證。

觸地動畫更新已發佈至原owner-private Site：source commit `690a180168f9b47a55d03cdafe0dea5d0aebc749`；deployment `appgdep_6aef604f77d48191afe9dab99327e0f9`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_85f3f60571748191b7f9089932a2f832`，server回傳 succeeded（2026-11-08 01:31 +08）。網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。發佈前source credential過期，更新同一Site憑證後官方helper正常完成；沒有更改audience或原火箭活動。

## 手機標題列再縮一行

使用者圖片指出主題下方空白及六掣三排佔位。低於720px的flight header改為兩排：第一排主題＋操控對象／繼續／倍速＋音效／fullscreen；第二排只放點火／分離／降落傘，三等欄。保留全部44px觸控目標，不橫向藏掣；飛行手機副題／操控前綴收起，320px用13px主題及12px操控標籤。Workshop及720px以上現有版面保持；dropdown與fullscreen marker沿用原元件，只有HTML分組及CSS重排，不改物理／動畫／模型狀態。驗證六viewport header減至約100px內、首排對齊、全部按鈕無重疊／截字、1000×長標籤、切換操控／開傘、pad轉場、可信觸控及fullscreen。

縮排驗證：source及解壓standalone共26個針對性browser flows通過（24 layout及2組裝／點火／助推器和級間分離／回工廠）；runtime／HTTP errors為零。新版layout另檢查手機首排五個次要／系統操作與標題對齊、三個主要動作同第二排、1000×不截字、shared fullscreen row marker切換不改高度、390手機及1280桌面真實fullscreen內選倍率及切換操控。所有按鈕至少44px、無重疊，Control Panel首項仍為flightControls。

Header實測：320px為97px、375／390手機為98px（原147px），844橫屏仍99px、1280桌面仍52px，workshop保持52px；並已目視320及390截圖。Package contract、JS syntax及check:tests通過，registry仍301 entries；本次純HTML/CSS重排，沒有重跑無關物理／音效／塌傘整套測試。原481 protected files hash不變。實體Safari／手機未驗證。報告`output/playwright/rocket-side-booster-lab/explorer-compact-header-layout-report.json`及`assembly-report.json`；console在`output/reports/rocket-explorer-compact-header-*`。

手機縮排已發佈至同一owner-private Site：runtime commit `abdfe295f2eabb74d9839b8597df528f5b5848e3`，Site source commit `de7aa550c2f5450a1895b494378c376d639d5345`；deployment `appgdep_6aefd2f9369481919f9b81189d0d4466`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_2241ab41141c8191902366d997a03e87`，server回傳 succeeded（2026-11-08T01:40:16.197079+00:00）。原網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。

Committed selection-preview base `4956bfe7431e816bf3ac966ea93aee03bfb6bafc` → `abdfe295f2eabb74d9839b8597df528f5b5848e3`，在`output/reports/rocket-explorer-compact-header-selection.json`。Ordered runtime SHA-256 `b384b50af23ab741e73b0c1887ae8ca7948bd58def039183a7aaf60f2bdd75ed`；standalone ZIP471 entries／15,982,090 bytes，SHA-256 `d199b38498c8636f605123e7755f7bc78950874c8ecb4868f387799d701fd0df`。source／解壓ZIP／Site471檔一致。實際browser報告為`output/playwright/rocket-side-booster-lab/explorer-compact-header-layout-report.json`及`explorer-compact-header-assembly-report.json`。

## iPad Safari 橫屏鏡頭控制

使用者回報iPad Safari橫屏看不到左下角全景／軌道，直屏可見。先補iPad 1024／1194／1366橫直轉向、觸控hit-test及可視範圍短於layout viewport的遮擋fixture；本機無實體iPad／Safari，不把Chromium尺寸測試當作實機重現。Apple viewport文件亦指出layout與visible area可不同，作為相容性設計依據。

範圍：以未縮放的visualViewport／window尺寸約束app實際高度，監聽轉向／resize／fullscreen；保留pinch zoom時原layout尺寸。將鏡頭footer放回實際stage內的定位層，清楚在canvas上方及safe-area之內，不新增操作列高度、不更改頂欄或主控制。全景／軌道持續顯示可觸控；原模型／音效／降落傘／探索狀態及SCORM N/A維持。測試原生觸控切換、orientation同頁resize、viewport縮短／恢復、放大不重排、全螢幕、source與standalone及package／registry，保護原481檔。

根因及修正：shared/styles.css 的 `.sim-app{min-height:100vh}` 令app即使設定較小的可見高度也仍被撐到layout viewport底部；本模擬覆寫min-height為0。可見viewport fixture在修正前的全景掣y=715–759，而可見下界640；這是受控重現，不能確認使用者裝置的唯一成因。App高度與visualViewport同步，pinch-only縮放不重排；真正layout尺寸改變時仍更新。Footer改放stage內並保留44px觸控及safe-area。相容性依據：[Apple viewport文件](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/UsingtheViewport/UsingtheViewport.html)。

驗證完成：source及解壓standalone共50 browser flows通過（26 cameras＋24 layout）。鏡頭檢查涵蓋1024×768、1194×834、1366×1024、1024×600及各自直屏、同頁轉向、真實fullscreen進出、640／700／768可見高度變更、pinch不重排及zoom時layout轉向更新；全景／軌道／跟隨全部44px或以上且通過elementFromPoint與原生touch切換，模型JSON不變。640px可見下界時全景掣移至y=587–631。既有手機緊湊頂欄、切換操控、開傘、倍率及fullscreen選單layout仍通過，console／HTTP errors為零。已目視1024×768可見640及1194×834截圖。Package contract、兩份JS syntax、check:tests通過（301 entries）；原481 protected hashes不變。沒有重跑無關物理／音效套件，實體iPad Safari未驗證。報告在output/playwright/rocket-side-booster-lab/explorer-ipad-cameras-report.json、explorer-ipad-layout-report.json；console及registry／package證據為output/reports/rocket-explorer-ipad-*。

已部署至同一owner-private Site，runtime commit `3a77d236eb11cbfcba01796a5f62ecef3db4d06d`，Site source commit `52a51b99406c0cb2922c85592743cc3459e32915`；deployment `appgdep_6aefd808ad3c8191927807760efc7c69`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_e8e53a45ac748191ae9dbfae7722b850`，server回傳 succeeded（2026-11-08T02:01:51.816376+00:00）。網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。Ordered runtime SHA-256 `65b7a1332e665afd70db2f3f9f79963d41dd875dafaaba5999c1963b08a27167`；ZIP471 entries／15982463 bytes，SHA-256 `3311bca268561972f514f64e4c372eeea51c45ec4db2ae933cc3694aa84d90e7`。source／解壓ZIP／Site471檔一致。Committed selection-preview base `2fd61952f3d75db20ccc955431f04c2bbf22d14d` → `3a77d236eb11cbfcba01796a5f62ecef3db4d06d`，在output/reports/rocket-explorer-ipad-selection.json；預覽不是全庫執行證據。實體iPad Safari仍待使用者驗證。

## 開傘後開放全部倍率

使用者要求降落傘打開後所有既有倍率1／5／10／20／100／1000×均可用。從drogue-opening到main四種實際展傘階段開放1000×上限；只待命而未開傘維持原一般飛行20×限制。修正共用warpLimit及advanceFrame的大氣邊界限步，UI沿用同一規則並更新選單說明／狀態文字；不改積分器精度、每frame800步預算、觸地判定或傘動畫。測試各傘階段／倍率、未開傘／大氣邊界原限制、正常速率對照、高倍率觸地停止，以及手機／桌面原生選倍率與實際下降、source／standalone closure、原481檔。純探索的rubric／LMS／submission仍N/A。

開傘倍率驗證：runtime測試24種phase／rate組合（四種傘階段×六倍率），以同等細步1×積分作對照；只待命仍20×，另一級燃燒／自動離軌不阻止已開傘的1000×。800步預算仍生效，100／1000×觸地後速度零、貼地、停止計時。原一般發射／真空／120km下降邊界與terminal-capsule/live-upper測試保留通過。Runtime、recovery、expansion、browser/package contract四個Node檔通過，JS syntax及check:tests通過（301 entries）。

Source／解壓standalone共4 browser flows（390×844及1024×768），可信觸控選六倍率、四傘階段全部可選；100×及1000×實際t推進，選定值不被重設，1000×下降至landed並停止，速度0／surface clearance約0。無runtime／HTTP errors。已目視390px的1000×下降截圖。報告output/playwright/rocket-side-booster-lab/explorer-chute-warp-report.json，console在output/reports/rocket-explorer-chute-warp-*；原481 protected hashes不變。沒有重跑無關排版／音效／鏡頭套件，實體iPad Safari未驗證。

已發佈至同一owner-private Site，runtime commit `da339e5e54fcf0ee2d9e1ca1a465e02e1a2fd864`；Site source commit `927c0d4c2d6679ca2873fe6482f1b66e5c0a31e2`。Deployment `appgdep_6aefd9d7ffc4819198ccd372e2d62c7a`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_076a48dcb4bc819197ebcdb8faef9d9f`，server回傳 succeeded（2026-11-08T02:09:35.662838+00:00）。原網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。Ordered runtime SHA-256 `d18f1df004891c2ca89f294d5bfcd057b1e35cae667ad9ca1de0a41a3e2ae614`，ZIP471 entries／15982524 bytes，SHA-256 `f475f9e1ee72441224e0256d08b4a1883debbe1b8c90872255d154207123dd75`。Source／解壓ZIP／Site471檔一致。Committed selection-preview base `1c17610d1e28e2e5c6518e55c615fc65c0705fc4` → `da339e5e54fcf0ee2d9e1ca1a465e02e1a2fd864`，在output/reports/rocket-explorer-chute-warp-selection.json；預覽不是全庫執行證據。

## 輕量海面與陸地材質

依使用者要求實作輕微自然波紋／柔和反光及陸地色差，完成commit及原Sites部署。沿用現有groundLight／terrainLighting，單一128px可平鋪程式生成法線／色差貼圖供地球海面、regional、global、contact共用；以統一地表座標、旋轉與光源維持接縫一致。只改受光及色彩，不改幾何高度／物理水面／碰撞／貼地。波紋按實際秒推進，暫停／背景／reduced-motion時停止；不隨倍速加快。像素足跡淡出遠處細節，既有quality降級減少／關閉細節。無反射場景額外pass、無shadow map／後處理／新依賴；貼圖含mipmaps約86KiB。陸地保留既有坡面光照，低對比色差以地表座標平滑分布。

驗證決策：source及standalone渲染shader編譯、海岸／近地contact與regional／global切換、全景／軌道、iPad橫直尺寸；可信鏡頭觸控、畫質降級、暫停／減少動態／倍速時鐘、context恢復、模型JSON不變；同視角效果開關對照與draw calls／triangles／texture預算。CPU／GPU耗時只記本機Chromium觀察，不聲稱真實iPad效能。Package／registry／原481檔保護；評核／SCORM及rubric N/A。

材質驗證完成：source及解壓standalone共20 flows（1024×768／768×1024各海面20m、海岸1500m、陸地1200m、高空200km共16；4組時鐘／品質／鏡頭檢查）。Shader均編譯成功，runtime／HTTP／console errors為零。160×120離屏對照中海面有約4000 pixels隨8秒時間變化，高空movingPixels=0；contact海面開關平均RGB差約3.7–3.9/255，沒有大面積硬邊色塊。效果開關draw calls／triangles完全一致，沒有額外reflection pass；128²RGBA貼圖65536 bytes，連mip約87381 bytes，另有每vertex4bytes的水陸遮罩。

波紋實秒時鐘0.5秒測試、pause／document.hidden／reduced-motion停止、quality2細節0及停止時鐘、1000秒無縫週期wrap通過；物理JSON不變。原生觸控全景／軌道／跟隨，以及兩次真實WebGL context loss／restore後重編譯均通過。已目視橫屏海面前後對照及陸地／海岸截圖；色差及反光採低對比，沒有改幾何／水面碰撞。Art／package contract兩個Node檔、六個JS syntax及check:tests通過（301 entries）；原481 protected hashes不變。

報告output/playwright/rocket-side-booster-lab/explorer-surface-report.json，截圖同目錄surface前綴；console／Node／registry在output/reports/rocket-explorer-surface-*。renderReadbackMs包括首次shader編譯及SwiftShader讀回，並非穩態FPS或iPad效能benchmark；實體iPad Safari未驗證，無關物理／音效套件未重跑。

材質更新已部署至原owner-private Site。Runtime commit `19b90bd3ed2904dbbbc17d786ae2ab6e80e6941b`，Site source commit `eb12758a26cb621bfaef27e1efd0e529bfbaf8b5`；deployment `appgdep_6aefe13a5664819190ca43041c9cc880`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_4b569972305c8191872e80733d3ec719`，server回傳 succeeded（2026-11-08T02:41:05.297500+00:00）。網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。Ordered runtime SHA-256 `1304813e64f5b0f96be1c1c6056633a327139c5c4b34ce8e460383ec02ae459a`，standalone ZIP471 entries／15984009 bytes，SHA-256 `e2d1c98168f34e7a8839467b5392da9be1148b6c912752770953b452cb69895f`。Source／解壓ZIP／Site471檔一致。Committed selection-preview base `0b7f3eab9b92d4d9faa3a4992ecc5f489b18991b` → `19b90bd3ed2904dbbbc17d786ae2ab6e80e6941b`，在output/reports/rocket-explorer-surface-selection.json；非全庫執行證據。

## 太空艙觸地傾側與水面浮沉

使用者要求按觸地運動呈現傾側／翻側及落水浮沉。保留現有安全着陸normal≤6／tangent≤5與高速撞毀；觸地資料增加有號橫向速度及局部坡度。共用recovery提供解析、阻尼式着陸姿態：低側速搖晃回穩，較高側速及坡度可向慣性方向側倒；水面先入水下沉再小幅浮沉／搖擺。此為觸地後簡化被動姿態收尾，飛行位置／速度仍按現有終止契約停止，不增加通用剛體／流體求解器。

Scene沿用既有hull支撐及降落傘landing wall-clock：首幀連續、陸地不穿地、水面允許合理浸水；降落傘反向補償艙身旋轉並用實際地表平面夾限，水波圈保持水平及漸淡。切換操控攜帶着陸動畫狀態；reduced-motion縮短收尾並關閉持續浮沉，背景不推進；海上穩定後只近景且最多30Hz重畫。純探索，SCORM／rubric／submission N/A。驗證解析姿態方向／幅度／時間連續、真實接觸資料、左右側速／坡地／落水、30／60FPS、切換操控、降落傘／地面接觸、撞毀維持、source／standalone／package／registry及原481檔；實體iPad性能不作已驗證聲稱。

觸地姿態驗證完成：recovery／runtime／browser-package contract三個Node檔、三份JS syntax及check:tests通過（301 entries）。解析姿態覆蓋正負側速0／0.3／4.5m/s、逐幀連續、陸地回穩／翻側、坡面法線、水面浸水及持續小幅浮沉、reduced-motion靜止；模型JSON不變。真實觸地保存有號lateral／slope，normal及tangent的安全判定原值不變。

Source／解壓standalone共28 browser flows：20 landing（390×844／30FPS及1024×768／60FPS，每個低側速、左／右側速、海上及高速撞毀）＋8既有parachute。首幀附加angle／heave為0；landed hull不穿接觸平面，左右方向正確；海上約0.48m浸水並繼續浮沉。切換操控保存同一motion物件／age，降落傘cloth／rope維持地表上方，30／60FPS及source／standalone最終pose一致。高速側速仍impact及一次爆炸，沒有floating motion。持續浮沉不超過30次draw／秒，reduced-motion .45秒後不再重畫；原有5.5秒塌傘、reduced-motion淡出、30／60FPS幾何一致及首幀連續檢查通過。

Runtime／HTTP／console errors為零。已目視390px左右側倒及海上收傘截圖。測試中間幀保留CPU姿態／布面更新、暫停GPU提交，關鍵階段真正render與截圖；不能用這些測試推論實體iPad幀率。報告output/playwright/rocket-side-booster-lab/explorer-landing-report.json、explorer-landing-parachute-report.json；console及Node／registry為output/reports/rocket-explorer-landing-*。原481 protected hashes不變，無新增依賴／runtime檔，standalone仍471檔。未跑無關海面／音效全套，實體iPad Safari未驗證；本次是基於觸地條件的輕量姿態／浮沉收尾，不是完整剛體／流體求解。

着陸姿態更新已部署至原owner-private Site。Runtime commit `b0b6560ec8538d18548c29214ff13bb8af719fcd`，Site source commit `76fdd4f6b25fa0c74b7b1c69e3c7a61776e8cbf9`；deployment `appgdep_6aefebdbb5fc8191b52831d726535bd9`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_a7c10a7b4d48819188bd5349c03436e5`，server回傳 succeeded（2026-11-08T03:26:26.106560+00:00）。網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。Ordered runtime SHA-256 `19560152a64e1ddcd0b74c90fbf4e92baa86bb9e5660e6dec4004b6d3c90f6d6`，standalone ZIP471 entries／15985396 bytes，SHA-256 `d258b6c836c5d96af291446c01d3481ddf98a7836fa277eb52108ad3104ff661`。Source／解壓ZIP／Site471檔一致。Committed selection-preview base `09788d35bc59db81b39c8b57e93172e001ca686c` → `b0b6560ec8538d18548c29214ff13bb8af719fcd`，在output/reports/rocket-explorer-landing-selection.json；非全庫執行證據。

## 視覺座標、比例及接地穩定性修正

依[專項計劃](42-rocket-explorer-visual-consistency.md)修正：固定地球／二維物理的地形方向一致，取消未配套的時間自轉；所有跟隨飛船及分離一級同尺度，鏡頭按物體尺寸／FOV／aspect平滑構圖；接地焦點獨立於艙身側倒／浮沉，另一飛船亦不跟着漂移；防穿地不改用戶pitch。撞地速度真正歸零，HUD讀模型值。保留原傘、返航、熱防護、海面材質、版面及原481檔；不加入SCORM／評分。

Runtime commit `880585a80738cdf82d29bf8469d0ad193d3d00ca`。9個Node/package檔、check／registry通過；source及standalone各102、合計204 flows以續跑組合報告完成，不是一條完整命令一次通過。舊warp等待條件曾把提早安全着陸判成逾時，修正fixture／等待後重跑及完成其餘打包版檢查。相同runtime hash下覆蓋480個高度／配置樣本、20組陸地／海上接地後各倍率及原完整飛行／返航／鏡頭／材質／觸控檢查；地標、接地鏡頭及另一飛船位移最大0。另16張高度／HUD畫面核對通過。報告 `output/playwright/rocket-side-booster-lab/explorer-visual-report.json` 及 `explorer-visual-photos-report.json`，明列partial與續跑來源。實體iPad Safari、裝置FPS及完整剛體物理未驗證，沒有全庫測試聲稱。

原Site已部署成功，權限不變。Site source `d91ea7b9d2af2df8b3f0864754f78295c36d71ec`，deployment `appgdep_6af0016cd8788191bc82890f396ff15b`，version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_665cf8fdb8048191a51ed9ec624fa271`，succeeded於2026-11-08T04:58:27.402379+00:00。Ordered runtime SHA-256 `4387ae26a52fabd5e8d6fb4ddfca4015002f4975d0e72636211482373dbec290`；471檔、ZIP15985549 bytes，SHA-256 `70f6e196e5fb3047a8487ce565c18499684a205b4faf0138e61a00e4cb312677`。Source／ZIP／Site檔案一致，原481 hashes不變。Committed selection-preview `0c0ffdb`→`880585a` 在output/reports/rocket-explorer-visual-selection.json。

## 軌道畫面及單行軌道讀數

使用者要求移除重疊飛船的太空艙／二級名稱標籤，保留模型、軌道路徑及操控選單。刪除marker DOM、定位更新及專用CSS。近／遠地點各為固定位置的單行色框，名稱11px、數值預設14px；時間獨立固定寬度，避免長數字擠走軌道框。以實際文字寬度只縮小溢出的數值，內容／框寬未變不重測，ResizeObserver覆蓋轉向／fullscreen尺寸變更；完整數字保留，不用省略號或改變物理值。範圍僅index／styles／main及既有browser owner；SCORM、rubric、snapshot N/A。驗證source／ZIP六種viewport的單行、一般／極長／着陸／非束縛讀數、縮小後恢復、orbit／plane與body切換無marker、resize／fullscreen；原471 runtime closure及481 protected files不變。

Source／解壓standalone各6、共12 flows通過：320×568、390×844、844×390、768×1024、1024×768、1280×800。一般、極長apo／604800秒、負近地點、非束縛、着陸及恢復正常讀數均不換行／截字，色框左右位置及寬度固定；縮字後恢復、兩種軌道視角、body切換、同頁resize往返及390／1024 fullscreen通過。Readout fitting按目前字形與浮點框寬計算，不先重設字號，框尺寸觀察器涵蓋細分像素變更；browser驗收等候ResizeObserver排版完成。Bar最高33px；runtime／HTTP／console errors為0。已目視390正常及320極長讀數。報告output/playwright/rocket-side-booster-lab/explorer-readouts-report.json，console／package／registry在output/reports/rocket-explorer-readouts-*。Package contract、JS syntax及check:tests（301 entries）通過，原481檔不變。沒有重跑無關飛行物理全套，實體iPad Safari未驗證。

已commit及部署原owner-private Site，權限不變。Runtime commit `d44da3918792b0384a2cc5fb1dc3f9c492ee9657`，Site source `a4eb598187a39d62bcb519f9e4acd75b7d1512fd`；deployment `appgdep_6af00dcc79408191a0507b9db7c9a585`／version `appgprj_6aeca66555b481919803e437687c4fa8~appgver_a3465cacbfbc819188bee5b8beafdf90`，server回傳 succeeded（2026-11-08T05:51:16.260663+00:00）。網址 https://simlab-rocket-side-booster.ieyp.chatgpt.site 。Source／ZIP／Site471 runtime檔一致；ordered SHA-256 `8abdde58b36e0db7ffdb7473e3687566af9be7515f70836c4ae623fdc105f145`。ZIP471 entries／15985686 bytes，SHA-256 `ad26964872915a91f4965f0dac7915ae9d8e8302f34cfafcab082cc6aff2e5ec`。Committed selection-preview `2a864b3`→`d44da39` 在output/reports/rocket-explorer-readouts-selection.json；非全庫測試證據。

## 已接受的自然地形擴展

使用者已確認40km真實高程樣本自然，按[自然地形專項計劃](42-rocket-explorer-natural-terrain-redesign.md)整合至現有480×480km主模擬區域及全球過渡。主飛行、碰撞、接地細網格、森林根部及受光共用同一份高程；樣本入口繼續保留作比較。來源、預算、測試限制及最後部署收據集中記錄於該專項計劃，其他地區維持示意地貌。

## 全球地形及夜面

依[全球地形與日夜專項計劃](42-rocket-explorer-global-terrain-and-night.md)將原先區域以外的示意高程改為NOAA ETOPO全球高程，保留已接受的USGS區域及樣本。天空、海陸、雲、森林及飛船共用太陽方向，並計算地球對飛船的遮光；資料預算、檢查及部署收據集中於專項計劃。先前「其他地區維持示意地貌」屬歷史狀態，植被仍為示意。

## 全球按視野載入表面細節

使用者要求飛出原480km區域後繼續有較精細山勢，依[全球細節分塊計劃](42-rocket-explorer-streamed-global-detail.md)加入約1km取樣的真實全球坡面normal tiles。按視錐／畫面焦點載入，沿飛行方向預讀，共用4 active mesh／6 cached／2 pending預算；較低畫質保留坡面細節，原區域117m資料及物理碰撞格保留。資料來源、精度界線、驗證及部署收據集中在該計劃。

## 固定下載與光影原型

`codex/rocket-lighting-preview` 在準備階段載入固定的基本地景。飛行、轉動鏡頭及縮放沿用基本地景，停用全球網格和坡面瓦片串流、GeoTIFF 補載及手機地球圖自動升級。區域材質及海面波紋在本機生成。遠離發射區後沿用全球基本地形，沒有高精細瓦片的解析度。

沿用太陽與地球遮光模型，按太陽高度調整光色，並以平滑曲線控制曝光。地面以現有高程的坡向加強明暗，按觀察距離加入薄霧。海面以既有本機波紋計算反光。驗證涵蓋日夜與曝光過渡、海面材質、遠距鏡頭、返航，以及基本載入完成後的網路請求。這是非評分工作台，無評分或作答快照。

Chrome 關閉快取後，手機及桌面首次載入的回應主體分別為 5,700,948 及 5,798,238 bytes，各比 main 少 12,655 bytes。由基本地景就緒至起飛、不同高度、遠距視角與縮放，兩種視窗都沒有再發出 HTTP 請求。來源版 `surface`、`local-transfer`、`distant-camera` 瀏覽器案例及照明、天文、地形、飛行模型檢查通過。對照圖及量度在 `output/playwright/rocket-side-booster-lab/lighting-preview/`。手機用 Chrome 模擬，未量度實機效能。

預覽分支後續修正離岸開傘時的白塊。接觸地面的水面頂點保持海平面，避免過渡到低於海面的全球地形三角網而露出天空底色。發射場道路改用現有路線直接繪製路肩和標線，按螢幕取樣範圍平滑邊緣。設施以共用的幾何批次增加窗、門、簷、支架，地面陰影跟隨太陽。沒有新增素材檔案。Chrome 在三個離岸位置驗證開傘畫面，測試中額外 HTTP 請求為零。截圖與檢查記錄在 `output/playwright/rocket-side-booster-lab/site-polish/`。

後續即時陰影原型沿用同一個太陽方向，將一張陰影深度圖集中在受控火箭附近。手機指標使用 512²，桌面使用 1024²。火箭、發射設施及鄰近樹木以現有模型投影，接觸地面和發射台接收陰影。陰影只減弱直射光，保留環境光，邊緣在陰影圖範圍內淡出。最低畫質、軌道、夜面及高於 520 m 的飛行不執行陰影繪製。沒有下載新貼圖。原型證據在 `output/playwright/rocket-side-booster-lab/live-shadows/`，手機實機效能未量度。

## 2026-12-23 操控及鏡頭修訂

按第三版走查接入實際模擬。沿用上述非評核、無快照合約。工廠保留自由裝配及快捷任務，練習任務使用獨立飛行器，回工廠不覆寫設計。手機直向用固定場景與可捲面板，寬屏或橫向將面板移到右方。飛行主控靠近拇指，詳細資料可捲動，專注模式保留暫停及退出。沿用共享全螢幕。相機與面板各自處理手勢，拖桿與角度盤擷取手指，單按一步、長按連調，取消時停止。既有裝配預覽保留，數值顯示在手指之外。

以原有 model、ui-runtime、lunar-flight 為唯一指令與飛行狀態來源。環月、下降、自動接手、恢復降落均沿用當時飛行狀態及燃料。選鏡與選控制對象分開，顯示速度參考系及實際／預測路徑，暫停、倍率及分離計時不受鏡頭影響。測試覆蓋普通飛行、分級、環地、自由返回、月球交接、數值輸入、手機橫直向及桌面。沿用既有註冊測試與封裝清單。

2026-12-24 本機驗證。19 項 Node 測試與 `npm run check:tests` 通過，沿用已註冊的 controls、layout 和飛行模型測試。來源版 Chrome 的 layout 在 320×568、375×600、390×460、390×844、844×390、1280×800 通過，controls 在 320×568、390×844、844×390、1280×800 通過。已測試觸控拖動、微調、取消、無效輸入、Enter 套用、全螢幕及切換受控對象。390×844 手動飛行場景高 670 px，直接環月和自動登月時高 738 px，專注模式高 844 px。

另在 Sites 靜態輸出啟動本機 Chrome，以觸控及模擬器加速步進測試兩條航線。離月面 149.3 m 時暫停接管，恢復自動後成功登月。自由返回途經月球，切換月心圖後安全返回地球。月心圖以每個預測時刻的月球位置為基準，實線為過去軌跡，虛線為關機後的預測。分離同框為非等比例示意，突出顯示不轉移控制權。證據在 `output/playwright/rocket-side-booster-lab/rocket-live.png` 及同目錄的 `world-live-*`，獨立版在 `output/packages/rocket-explorer-standalone.zip`。未測實體手機、真人操作或 Moodle。

### 2026-12-24 簡化飛行介面

沿用非評核及無快照合約。飛行場景只留單一讀數列，點按展開完整儀表，鏡頭與次要功能按需展開。手動操控固定位置，依階段顯示分離、降落傘或接管。自動下降保留相對速度及接管，選鏡不改變操控對象。驗證工廠、發射、分級、入軌、登月交接、專注及返回，檢查細屏觸控、橫屏、桌面、倍率選單、讀數和鏡頭互斥。沿用既有資產及註冊測試。

本輪取代上版的捲動控制區與常駐鏡頭列。點按頂部讀數可暫停並展開飛行數據，關閉後沿用先前的播放狀態。打開精準輸入後保持暫停，避免數值未確認就繼續加速。角度與油門的方向鍵、輕按微調均為一步，轉盤每 10° 一格。分艙後在飛行選單切換操控對象。手機橫屏與桌面均採上下排列，飛行事件、時間、軌道及進階操控在同一面板。

本機 Chrome 來源版 controls、layout 通過，覆蓋 320×568 至 1280×800 共六個尺寸，包含觸控與全螢幕。19 項 Node 測試及 `npm run check:tests` 通過。Sites 靜態版另在 390×844、844×390 驗證點火前後按鈕座標一致、專注模式及自由返回，並在直屏測試接管及恢復登月。390×844 手動飛行場景高 716 px，當中包括頂部 102 px 操作與讀數列。截圖在 `output/playwright/rocket-side-booster-lab/rocket-refined.png`。未驗證實體手機效能及真人使用感受。

### 2026-12-24 手機瀏覽器可見高度

沿用非評核、無快照及原有全螢幕合約。只修正火箭工作台的根頁面與可見視窗對齊，保留零件面板和對話框獨立捲動、雙指縮放及場景手勢。沿用 layout 註冊案例，模擬 382×674 可見區、較高 95 px 的傳統視窗單位及捲動還原，另核對工具列伸縮、旋轉、進出全螢幕、工廠與飛行切換。

Chrome 手機模擬以 769 px 的 body 最小高度及捲動還原重現問題，舊版標題頂部 −95 px、面板底部 579 px。修正後分別是 0 及 674 px，觸控捲動零件面板 122 px 時整頁維持 0。進出全螢幕、轉向、起飛、回工廠、環月與自動登月均通過邊界檢查。來源版 layout 七個尺寸、check:tests 及獨立封裝檢查通過。對照圖位於 `output/playwright/rocket-side-booster-lab/rocket-viewport.png`，另有 `rocket-viewport-flight.png`。模擬可見區高度差及捲動，未在實體手機瀏覽器驗證。

### 2026-12-24 手動飛行取景及操控

沿用非評核、無快照及現有回歸測試合約。跟隨鏡頭在地面限制眼睛位置，保留飛行器中心與環繞方位，反拖不應有空程。正常飛行固定顯示高度、總速率、主動級燃料、水平與垂直速度、近遠點及相應單位，沿用詳細面板的地心或月心數據。手動推力及姿態調整保持單按、連按、精確輸入與取消。用 launch-camera、layout、controls 及手機觸控試飛檢查不同角度、階段、窄屏、橫屏與桌面，核對進入軌道及月球切換時數字與標籤。

驗證記錄（本機 Chrome 模擬，未在實機驗證）：

- `launch-camera,controls,layout source` 通過。短箭及帶助推器的長箭以 1×、1.75× 起飛，另測向上連拖及反拖。七種視窗由 320×568 至 1280×800，包括 382×674、390×460 及橫向 844×390，核對儀表與詳細讀數、全螢幕、控制區及畫面邊界。
- Sites 靜態包以瀏覽器觸控重現仰角。382×674 連拖後火箭在 405 px 高畫面內佔 y=101–299。320 及 382 px 闊度均試過 0° → 359° → 0° 和油門 100% → 99% → 100%，離台後調至 1°、99%，七項數值沒有裁切。另檢視繞地、環月、自動降落與手動接管。對照圖存於 `output/playwright/rocket-side-booster-lab/rocket-pilot.png`。
- 19 個 Node 測試檔通過，`npm run check:tests` 通過。沿用現有測試註冊。

### 2026-12-24 飛行介面美術調整

沿用非評核、無快照的工作台及現有測試。維持七項飛行數據和手動輸入路徑，以清晰的數字、次要單位、插畫和一致的操控位置呼應發射場。驗證起飛、軌道及月球模式，檢查觸控、橫向、窄屏、彈出選單和全螢幕。

本機 Chrome 驗證紀錄：七種尺寸的 layout、四種尺寸的 controls（source）通過，另在 320×568、382×674 及 680×375 透過 Sites 靜態包檢查仰角、觸控微調、點火、軌道、環月、自動登月與接管。對照圖見 `output/playwright/rocket-side-booster-lab/rocket-meadow-flight.png`。沿用測試註冊，`npm run check:tests` 通過。並行讀取地形檔一度遇到 EPERM，單獨重試及降低並行數後 19 個 Node 測試檔全數通過。未在實體手機驗證。

### 2026-12-24 室內裝配廠及一鍵專注

沿用非評核工作台、無快照合約。室內場景與發射台分開，沿用本機 Three.js，以靜態批次幾何建造廠房。組裝入口保留任務及九種零件、順序提示、檢查推重比、點按與拖拉接合。飛行頂欄直接切換專注及操控，不改變播放狀態。驗證窄屏、橫屏、桌面、零件裝拆、雙級及發射、專注來回與包裝依賴。

驗證（本機 Chrome 模擬，未在實體手機驗證）：既有 `assembly,layout,preparation source` 通過，涵蓋七種尺寸、兩級組裝、分離、回廠、延遲載入及 WebGL 恢復。最終 Sites 靜態包另在 382×674、320×568、1280×800 驗證廠房與發射台互斥、手動組裝、旋轉、飛行中專注來回、返回工廠與暫停環月。在兩款手機尺寸亦以瀏覽器觸控拖拉引擎和燃料箱、取消及重試。空廠房首個視角錄得 7 次繪製呼叫，並非實機幀率。19 個 Node 測試檔及 `npm run check:tests` 通過，沿用現有測試註冊。截圖見 `output/playwright/rocket-side-booster-lab/rocket-hangar-preview.png` 及同目錄 `rocket-focus.png`。

### 2026-12-24 軌道取景及月面近景

沿用非評核工作台合約，無評分、快照或新增相依。發射台及月面保留防穿地，太空近景及軌道圖測試越頂旋轉、雙指轉單指、地月取景轉換及加速後月心追蹤。沿用原有飛行、導航、地形及著陸判定，對照約 53 米、近地噴流及著陸後多角度，檢查坑緣、逆光、暫停及停機後塵埃消散。

驗證（本機 Chrome，非真機）：19 個 Node 測試檔及 check:tests 通過。發射台取景、獨立 cameraFreedom 及 cameras（13 組視窗／全螢幕狀態）通過。近景、全景及軌道在正上方橫拖 60 px 均轉動約 27.5°。382 × 674 觸控模擬驗證兩款環月視角由雙指縮放接續單指旋轉、移動月心的相對偏移、模擬跨越 300 km 邊界後還原構圖。直接環月至自動著陸對照 52.9 m、3 m 和接地側視，停機後 1.1 秒無殘留粒子。證據保留於 output/playwright/rocket-side-booster-lab/（camera-freedom-report.json、selenium-camera.json、selenium-final.json、rocket-lunar-view.png）。私人 Sites v17。

### 2026-12-24 工場遮擋及分級追蹤

沿用非評核、無快照合約，無新外部依賴。按相機與實際組裝範圍判斷障礙物，驗證旋轉、變焦、拖動預覽及還原。地球飛行保留原有分離滑行狀態，地月任務使用已有軌跡。已分離級段提供近景而不接管引擎，讀數與觀察對象同步。測試分級、分艙、終止、返回、觸控及重開，檢查切換不改變任務及操控狀態。

驗證（本機 Chrome，非真機）：沿用 launch-camera 案例加入柱身遮擋、復原、可信觸控切換、觀察前後模型比對及返回工場。來源版 launch-camera、19 個 Node 測試檔與 check:tests 通過。另於 382 × 674、320 × 568、844 × 390 試分離與分艙觀察，地月任務推進至約 92 km 環月分離，核對上級及登月艙讀數。追蹤使用原有無動力滑行模型，無一級回收操控。證據位於 output/playwright/rocket-side-booster-lab/（explorer-report.json、selenium-watch.json、selenium-moonwatch2.json、rocket-stage-views.png）。私人 Sites v18。

### 2026-12-24 近景水平及分組燃料

沿用非評核工作台合約，無評分、快照及新增相依。近景以當地鉛直方向為準，驗證 21.5 km、跨越 20 km、環月及高軌道的橫直拖動、回正，保留全景與軌道自由轉動。讀取各級、助推器及艙的現有燃料狀態，驗證點火、燃盡、提早分離、剩餘燃料、分艙後觀察與接管、登月任務及窄屏佈局。

驗證（本機 Chrome 模擬，非真機）沿用 stageCamera、cameraFreedom 案例，來源版兩項針對性測試及 19 個 Node 測試檔、check:tests 均通過。在 19.9、21、21.5、10,500 km 測試交替轉向及俯仰，近景保持水平，可信觸控回正不改變模型。測試一級 68%、四枚助推器合計 2,880 / 12,000 kg、提早分離一級剩餘 13%、太空艙及二級互換。Sites 本機包測試地球及約 92 km 環月分艙、登月艙 260 kg 與二級不足 1% 切換，320、382、680、844、1100、1280 px 佈局。證據見 output/playwright/rocket-side-booster-lab/（horizon-fuel-report.json、selenium-fuel.json、selenium-lunarhud.json、rocket-fuel-views.png）。私人 Sites v19。

### 2026-12-24 平滑回正與轉向刻度尺

沿用非評核工作台，無新增依賴、評分或快照。小圖標保留 44 px 觸控區。回正沿用繪圖迴圈，驗證近景、軌道、縮放、暫停、打斷及不改變任務。橫向拖曳以相對角度取代 10° 轉盤，驗證跨零、拖動預覽、放手套用、取消、鍵盤、±1° 及不同畫幅。

本機 Chrome 驗證（非真機）沿用 controls 及 distant-camera 的 cameraFreedom 案例，來源版通過 320×568、390×844、844×390、1280×800 轉向、跨零、取消與鍵盤操作，以及回正中間值、打斷、任務狀態不變和手勢檢查。Sites 本機包另測 320×568、382×674、844×390 的 67° 拖動預覽和放手套用，取樣兩種地圖平移與 3 倍縮放、鎖定地球後的回正。19 個 Node 測試檔及 check:tests 通過。證據位於 output/playwright/rocket-side-booster-lab/（steer-reset-report.json、selenium-steer2.json、rocket-steering-views.png）。私人 Sites v20。

### 2026-12-24 工場機械組裝

沿用非評核工作台，沒有新增評分、快照或外部資源。機械臂、吊機、轉台僅呈現已接受的組裝指令。接合預覽不提交，取消還原，快速連按及離開工場不等待動畫。用現有 Three.js 及音效開關。測試第一級、第二級、兩對助推器、移位與拆卸、拖放取消、快速加裝、減少動態效果、即時發射及返回。檢查可信觸控、旋轉遮擋、閒置重畫與畫面尺寸，安排使用者角度、3D 與狀態審核。

驗證與審核（三位獨立審核員，私人 Sites v21）修正了拖放接合重播、移動中零件取選與遮擋、連續點選手臂退回、腕部超出可達距離、太空艙吊夾與拆卸構圖。既有 assembly 瀏覽器案例加入可信觸控、拖放取消與接合、分級、雙對助推器、拆除、減少動態效果、運動中發射和關節連接檢查。本機 Chrome 來源版 assembly 及 stageCamera 通過，另有 19 個 Node 測試檔及 check:tests 通過。沿用現有註冊，assets.json 加入 assembly-rig.js。證據在 output/playwright/rocket-side-booster-lab/rig-final-report.json、rocket-assembly.png、rocket-assembly.mp4。短片以實際工場按動畫進度取樣，播放速度不代表手機幀率。機械動畫按組裝接點編排，未建模完整工業碰撞或搬運倉庫。未驗實體手機。

## 2026-12-24 長按微調、噴流及回收姿態

沿用非評核獨立工作台、無評分、無存檔及無新依賴。微調四鍵按下立即一步，持續按下自動重複，放手、移出、取消、失焦或換艙即停止。繼續支援鍵盤單步與角度跨零。

噴嘴出口沿引擎軸線，外段按轉動和大氣橫流估算偏移，已排出的煙保留發射時的運動。不得用相機方向改變動力學。回收時依相對氣流核對艙底迎風角及轉速。姿態不合時保持待命，主傘須等減速傘穩定艙身。角度和角速度是本教學模型的設定。以原有飛行、回收及瀏覽器案例檢驗觸控連發、單步、取消、轉向、真空、正倒及側向、再入、着陸和月球返航。

### 可觀察的物理效果及限制

- 噴流以 [NASA Glenn 噴嘴原理](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/nozzle-design/) 和[火箭推力](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-thrust/)為背景。以比衝乘標準重力估有效排氣速度，按焰長估飛行時間，從轉速估較早排出時的軸向。垂直噴嘴軸線的相對氣流影響較遠的混合層。偏移按距離平方增加，噴嘴切線維持固定。空氣稀薄時減弱橫流項，真空中的平移不會令噴流向後彎。升空煙霧在取樣時繼承噴嘴速度及排放方向，再衰減。這是簡化的短時近似，沒有求解震波、燃燒化學或獨立風場，亦不將可見尾流當作推力方向。
- [NASA Orion 降落傘測試](https://www.nasa.gov/missions/artemis/orion/nasa-completes-orion-parachute-development-tests/)說明減速傘先減速、穩定艙身，主傘其後展開。本模擬以動壓、下降、速度、高度、姿態及轉速判定是否准許抽傘。艙底迎風偏角上限為小傘 60°、主傘 30°，角速率上限 8°/s，最低動壓 5 Pa。門檻由本工作台選定，不代表真實船型規格。受阻時保留原階段阻力及手動轉向能力，已開小傘時由傘繩穩定艙身。暫未模擬纏繩、破傘或隨機故障。

本輪驗證通過 19 個 Node 測試，`npm run check:tests` 核對 310 個登記項目。Chrome 159 以模擬觸控檢查四鍵長按、單步、移出及取消，另檢查轉向噴流、助推器分離、倒轉暫緩開傘、修正姿態和再入着陸。結果見 `output/playwright/rocket-side-booster-lab/rocket-flow-report.json`。未以實體手機量測。私人 Sites 第 24 版部署成功。

## 地球邊緣與尾焰

沿用非評核工作台，無新依賴或存檔。保持大氣光暈的深度測試，固定在雲層之後、火箭尾焰之前繪製。用現有 propulsion-art 案例重現二級火箭在 174.9 km、13% 油門及 346° 時的近景，檢查鏡頭略向上及向下時的實際繪製次序與手機截圖。

原版在微仰視時將地球球心排到鏡頭後，光暈因而後畫並遮暗尾焰。固定次序後，按噴流膨脹程度逐漸減少亮背景穿透焰心，海平面保留原有加亮效果。Chrome 159 手機比例檢查 90、174.9、250、400 km，繪製次序與 propulsion-art 測試均通過。證據見 `output/playwright/rocket-side-booster-lab/` 下的 `limb-zero-original.png`、`limb-fixed.png`、`rocket-limb-report.json` 和 `rocket-limb-propulsion-report.json`。19 個 Node 測試通過，`npm run check:tests` 核對 310 個項目，未實測手機硬件。

## 逆向點火及低壓噴流

沿用非評核工作台與原有測試登記，不增加依賴、存檔或評分。飛行求解器照舊。用噴嘴座標分解相對氣流，以迎面動壓與每個噴口推力面密度之比估算焰心收縮、外層回流。環境壓力以現有大氣密度比例近似，隨高度連續改變噴流張角，真空不受平移速度影響。參考 [NASA 低壓噴流](https://ntrs.nasa.gov/citations/20110015765)及[逆向推進風洞研究](https://fun3d.larc.nasa.gov/papers/srp_cfd_jsr_larc.pdf)。這是視覺化近似，沒有機種實測出口壓力、激波或燃燒化學求解。

在 propulsion-art 測試內比較同引擎、油門、鏡頭的靜止、上升逆噴、下降順流及真空，檢查側風、油門、低壓寬度、地平線疊色、分離後助推器與太空艙噴口。以手機比例截圖核對形狀、連續過渡及噴流方向。

Chrome 159 測試通過。固定正交鏡頭、二級引擎、75% 油門及同一亮度門檻，海平面靜止和 175 km 真空的可見噴流最大寬度分別為 30 至 31、96 像素（不同火焰動畫時間取樣）。10 km 逆向上升 500 m/s、靜止、下降 500 m/s 時可見軸向長度分別為 46、126、135 像素。像素只作渲染比較，不是實測噴流尺度。完整 propulsion-art、heldControls 及 19 個 Node 測試通過，`npm run check:tests` 核對 310 個項目。報告在 `output/playwright/rocket-side-booster-lab/` 下的 `counterflow-regression-report.json`、`counterflow-check-report.json` 和 `counterflow-comparison.html`。未在實體手機量測效能。

## 2026-12-25 工作台跨流程審核

維持無評核、無存檔、無新依賴。以實際可到達的操作驗證工廠拆裝、觀察與操控權、開傘後手控二級、分離及接地。延續開傘快轉的設計，玩家手動點火或切至低空二級時優先保障操控。組裝指引須與模型准許的動作一致。分離物件的存在及接地不應由鏡頭決定。沿用已登記的 Node 與 Chrome 案例，另以手機比例實際觸控檢驗修正。

- 組裝接點和移除區共用拆件條件。助推器鎖定下級引擎或最後一個燃料箱時先提示。太空艙已蓋着缺燃料箱的設計，先提示取下太空艙。
- 觀察模式禁止誤發操控命令。單級分艙後統稱主級。零油門點火保留開關，明示零推力及加油門方法。固體助推器獨自燃燒時另行顯示。
- 太空艙開傘後，操控另一級點火或進入低空限制 20×，切回太空艙但手動點火尚未關閉亦保留限制。只觀察開傘下降及背景自動離軌繼續支援 1000×。
- 助推器生命週期跟隨任務，登月任務沿用慣性座標碎片狀態。已分離的一級以接頭至噴嘴長度、級身半徑及地面斜率近似接地，逐步判定，毋須繪製該物件。

驗證通過 19 個 Node 測試和 `npm run check:tests`（310 個登記項目）。Chrome 159 手機比例核對轉換鏡頭與接地、組裝限制、登月艙零油門與加油門、登月發射四枚助推器、長按控制和機械臂組裝共六組，無瀏覽器錯誤。證據見 `output/playwright/rocket-side-booster-lab/audit-25-verified-report.json`。未進行實體手機測試。

### 工廠鏡頭縮放

保留按組裝高度取景。手動縮放只改變鏡頭視角，保持火箭、工作台、機械臂和廠房之間的相對比例。進入發射台後沿用原本的飛行鏡頭。無評核、無保存狀態、無新增依賴。沿用已登記的 assembly 瀏覽器測試，核對載入前後的投影、雙指操作、組裝及發射切換。

Chrome 390 × 844 雙指縮放至 1.588×，另核對 0.4×、1×、1.6×、2.5× 及載入時的繪製分支（1.4×）。各倍率下火箭、後牆、機械臂與工作台的投影寬度相對 1× 的倍率誤差均小於 0.000001。切換發射台後鏡頭倍率復原，機械臂組裝和分級鏡頭案例通過，瀏覽器無錯誤。19 個 Node 測試及 `npm run check:tests`（310 項）通過。證據見 `output/playwright/rocket-side-booster-lab/optical-verified-report.json`。未進行實體手機測試。

### 發射場建築、道路及植被

沿用無評核、無存檔的工作台，不變更物理、地形高度或外部依賴。改善發射架、近處工作站、水塔、山坡廠房和出入口，由路旁、發射台及升空視角檢視。以共享幾何、頂點色和現有實例批次改良樹冠，保留地面定位、低畫質降級及場地淨空。比較同一場景改動前後的圖元、繪圖呼叫、檔案大小，沿用 site-ground 確認道路連續、樹根貼地和分級表現。

- 發射場 420 棵樹共用松樹、闊葉樹及簡化遠樹造型。場外樹林採交錯三角環，保持每棵 18 個三角形，改由頂點按距離收細樹冠和樹幹，避免透明雜點。廠房牆身和屋頂合批，整組近景維持 12 批，三角形由 20,220 減至 18,892。
- Chrome 159 對照地面、12、116、385、880 米及三種畫質。390 × 844 中畫質的地面樣本由 114,197 變為 111,118 個三角形，繪圖呼叫由 115 變為 116。各視角整幀呼叫差 0 至 2 次。656 個道路採樣點無缺口，樹根定位、投影、返航及畫質切換通過。對照報告見 `output/playwright/rocket-side-booster-lab/grove-before-report.json` 和 `grove-verified-report.json`。未測實體手機幀率。
- 51 個部署檔案合計由 6,874,046 增至 6,880,977 bytes，逐檔 gzip 估算差額 2,968 bytes，實際傳輸視快取及伺服器壓縮而定。19 個 Node 測試及 `npm run check:tests`（310 項）通過。

### 撞擊、升空天空和分級操控

沿用無評核、無存檔的工作台。撞擊前記錄質量和速度，陸地及月面以能量近似可見坑徑，海面及安全着陸不造坑。限本次飛行，維持原有碰撞基準。檢查大氣層邊界前後的色彩。手動分級後以任務狀態記錄各級油量、姿態與引擎，切換控制不可誤觸另一級，保留自動任務導航。沿用已登記的火箭 Node 與瀏覽器測試，核對分離、再點火、接地、重置和不同高度畫面。

- 本機 Chrome 手機尺寸及觸控模擬通過。使用同一鏡頭由 79.9 至 80.1 km 四個天空像素的藍色通道由 [112,101,82,57] 變成 [111,101,82,57]。分級後實按一級油門、轉向和點火，再切換二級與太空艙。已確認一級獨立消耗燃料及轉向，二級指令維持不變。
- 同一測試火箭由近地面以 25、240 m/s 向下飛行，落地時坑半徑約 3.84、10.96 m。登月艙以 24、150 m/s 撞擊，坑半徑約 3.47、8.20 m。地球以局部地面開口及凹面呈現，月面改變局部網格。數值只用於示意，不影響接地判定。
- 19 組 Node 測試和 `npm run check:tests`（310 項）通過。瀏覽器證據在 `output/playwright/rocket-side-booster-lab/main-verify-report.json` 及 `main-proof-report.json`。未測實體手機。

#### 低地撞擊及多級先後撞地

沿用上面的工作台和瀏覽器測試。以近海平面的深坑檢查不同俯角及旋轉後的坑底，保留海面遮擋。二級先撞地時，一級仍可飛行。二級消失後，一級再撞地及切換視角都不可讓二級重現。

- Chrome 手機尺寸對照中，二級先撞地，煙塵散去後一級才撞地。舊版三個視角中央區域分別有 1,217、1,132、2,051 個淺色像素。修正後三個視角均為零，海面深度遮擋仍然啟用。樹林場景亦已檢查坑內樹木。對照記錄見 `output/playwright/rocket-side-booster-lab/depth-late-report.json` 和 `depth-render-report.json`。

### 手動轉向的參考方向

沿用非評核工作台，不增加依賴、答題或存檔。左下角單鍵切換當地垂直及慣性指向，地球、月球使用各自的當地垂直方向。保留獨立數字輸入、刻度尺及長按微調，不增加操作區高度。切換取當刻實際指向，不改位置、速度、引擎、角速度或燃料。沿用分艙安全保持、自動導航和開傘鎖定。用已登記的飛行模型、登月及瀏覽器測試核對繞行、切換、分級、精確輸入和手機觸控。

- 地球及月球軌道測試分別推進四分之一圈，核對慣性軸、當地角度和切換瞬間姿態。月面測試在設定接地位置及姿態後才接管，避免沿用軌道上的參考方向。原有接地預測精度要求不變。
- 本機 19 組 Node 測試和 `npm run check:tests`（310 項）通過。Chrome 觸控模擬涵蓋 320、360、390 像素闊度、角度輸入、刻度尺、兩級獨立切換及手動環月，切換前後直向操作區同為 127 像素高。證據見 `output/playwright/rocket-side-booster-lab/reference-mobile-report.json`。未測實體手機。

### 高空近景鏡頭與下降過渡

這次修訂取代原有全程限制近景俯仰的做法。地球離地 25 至 80 公里、月面以上 5 至 20 公里逐漸放寬上下旋轉，以兩者較嚴格的限制為準。高空可以連續上下翻轉，低空保留 89° 軟限制及地形避讓。下降時按實際畫面時間逐步扶正，倍速不會加快鏡頭回正。釋放天體鎖定時若舊視角已超出當前範圍，從鎖定畫面平滑回正。接管自動飛越時保留原來視線並逐步消除側傾。「飛越太陽」的立體近景亦可轉整圈。工廠、軌道圖、日心圖及飛行物理保持原有操作。

沿用已登記的測試與本地 Three.js，沒有新增依賴、資源、評核或存檔。本機 32 項 Node 測試通過，`npm run check:tests` 登記 315 項。已提交版本 `1a4d073d..2604bbc7` 的 `test:affected --plan` 包括探測器測試、火箭瀏覽器及網站瀏覽器測試。

Chrome 的 `distant-camera source` 檢查五種尺寸、觸控拖動、雙向完整旋轉、倒轉回正、鎖定後解鎖及地面限制。網站 `--service` 以 16 毫秒步長檢查倒轉下降時的月面鏡頭，並重測組裝、分離及登月。`--probe` 檢查越過正上方與完成整圈。高度邊界使用測試狀態重現，沒有量度實體手機幀率。

### 首次開啟鏡頭選單即可鎖定天體

飛行選單並列「近景」和「鎖定 ▾」，取代重複選擇近景的操作。展開選項不改變視角，選定天體才切換跟隨並鎖定。鎖定月球和月球全景分開標示。沿用既有按鈕群組及天文資料失效時的限制，沒有新增依賴或評核。

沿用 sky 和 service-camera 瀏覽器測試。檢查首次開啟、軌道圖直接鎖月、返回自由近景、環月待命及手機觸控。Chrome 使用模擬尺寸，未測實體手機。npm run check:tests 共 315 項，已提交版本 db498b88..e4e70017 的 test:affected --plan 選中火箭及網站瀏覽器測試。

### 工廠任務選單和近太陽探測儀表

工廠只保留頂部「更多任務／收起任務」入口。月球、地球及深空各有三項任務。直接環月從軌道開始，一鍵登月從地球升空。月球飛掠的示範設計、奔月發射台和中途起點集中在選單底部的進階設定。自組火箭的試飛按鈕仍在組裝區。保留載入狀態、重試提示及原有航線。

探測器繼續按需載入，沿用普通飛行的主儀表、導引列、鏡頭圖示和操控區背景。寬度達 1100 像素時把儀表置中並與工具列共用一行。手機直屏分兩行，窄橫屏並列熱警報及操作提示，保留回盾和專注控制。模型、燃料、熱控和時間倍率規則不變，沒有新增執行依賴、評核或存檔。

本機 31 項火箭 Node 測試通過。沿用現有瀏覽器案例，`npm run check:tests` 共 315 項，`test:affected --plan` 在 `e886208f..0c34dd3a` 選中火箭、網站瀏覽器和探測器測試。Chrome 模擬視窗檢查 320 至 1467 像素寬度，包括任務選單、日心圖、手動燃燒、熱警報和返回工廠。667 × 320 過熱時的飛行區高度由 51 增至 128 像素。沒有測量實體手機效能。 任務測試另涵蓋奔月飛掠、環月載入失敗重試、一鍵登月起飛、離月挑戰及兩款服務艙。

### 任務選單與近太陽探測操作覆核

四位審核員分別從任務選擇、載入與取消、探測器操控、手機橫直屏佈局檢查。工廠頂部入口改為「選擇任務」，補充示範試飛、服務艙與離月挑戰的說明。短橫屏改用左側分類，保留九個任務和飛掠進階設定。按選單外只收起選單。取消或收起時中止待處理的任務，延遲回應不能覆蓋新選擇。

過熱時可按「準備回盾」再按「開始回盾」。回盾使用 1×，加速飛越由玩家另行選擇。專注模式保留關機操作，切換手動會顯示油門與轉向。短橫屏把熱警報和提示並排，568 × 320 過熱時的飛行區高度從 2 增至 128 像素。沿用現有物理與按需載入機制，沒有新增執行依賴、評核或存檔。

沿用已登記案例。`npm run check:tests` 共 315 項，已提交版本 `b03aa779..1cf62d4a` 的 `test:affected --plan` 選中火箭瀏覽器、網站瀏覽器和探測器測試。31 項火箭 Node 測試及獨立版依賴檢查通過。Chrome 模擬觸控與視窗尺寸檢查涵蓋選單、延遲載入取消、轉屏、倍率、角度輸入、關機、過熱回盾及返回工廠。網站版通過近太陽探測和四個服務艙案例，獨立版通過近太陽探測及登月案例。未以實體手機驗證。
