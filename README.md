# bungo（文豪）

bungo 是一個幫助 AI agent 撰寫文案的系統，以 Node 單檔 CLI 的形式實作。它帶著 AI agent 一步一步把文案做出來，適用於各種文案生成的需求，從題目、標題、hook 到腳本和社群貼文，上線後也能回頭檢討。

稿子由 AI agent 來寫；bungo 負責的是「現在該做哪一步、這一步要套哪些規則、做完的東西能不能採用」。真正開終端機、跑 agent 的事，交給 hc（herdr-core）。

> 狀態：設計階段，還沒開始實作。設計依據是內部設計稿 FLOW-v4（2026-11-20）。

## 為什麼要做

內容製作的規則越寫越多：標題怎麼下、封面字幾個、口白要多口語、事實要怎麼核、誰不能審自己的稿。規則散在各個 skill 和 repo 裡，同一條規則常常有兩個版本，agent 也不一定讀到對的那份。

bungo 想解決三件事：

1. **流程有唯一狀態**：每一份文案走到哪一關，只看 ledger，不靠記憶或聊天紀錄。
2. **規則有明確組合**：每一關要套哪些 skill，由 CLI 算出來，不靠 agent 自己挑。
3. **結果可以重現**：每次執行用了哪一版 skill、讀了哪些輸入，都鎖起來留證據。

## 文案的流程

```text
topic → outline → copy → script → social → ready → published → learned
題目     大綱      文案    腳本      社群      準備好    發佈         回頭學習
```

- 題目要先過「熱點確認」拿到 GO，之後才准寫正式的標題、封面字和 hook。
- 每一關都要通過檢查才能往下走；直接指定後面的關卡，也繞不過前面的 gate。
- 審稿一定是另一個 context 做，寫的人不審自己的稿。
- 發佈前要人類核准；agent 轉述「已經同意了」不算數。
- 上線後只留觀察和規則提案，不直接改有效規則。

## 兩個主要指令

```text
bungo next --story <id>            # 看下一步該做什麼（純預覽，不啟動任何東西）
bungo run <stage> --story <id>     # 組好這一關的工作包，交給 hc 執行
```

`next` 讀 ledger，找出最早一個還沒滿足的條件，告訴你下一步、會套哪些 skill。`run` 才會真的派工：凍結輸入和 skill、交給 agent、收回候選產物、驗證、通過才寫回 ledger。

## Skill 三軸組合

每一關要用的 skill 分成三軸：

| 軸 | 管什麼 | 例子 |
|---|---|---|
| `route` | 這一步做什麼、誰做、交出什麼 | 文案初稿、事實核對、獨立審查 |
| `style` | 品牌或頻道的聲音、視覺和格式 | indiehack in 中文語氣、Kinetic Light |
| `principles` | 跨關卡的品質底線 | unslop、問句標題原則、口語字卡 |

組合時由外往內疊：**共用 → 品牌／頻道 → 系列 → 單篇**，每層再疊該關卡的設定。

- 清單是聯集，上層漏寫不會把下層的要求刪掉。
- 要移除一個 skill，得明寫理由。
- 硬規則和必要的 gate 只能加強，不能拿掉。
- 同一個 skill 出現兩個不同版本，直接報衝突，不自己挑。

組好的結果寫進工作包，agent 拿到的是明確的 skill 路徑和摘要，不靠它自己去找。

## 版本鎖定

`project-rules/skills-lock.json` 記下每個 skill 的來源 commit、`SKILL.md` 的 sha256，以及整個資料夾（references、scripts、assets）的摘要。

- 每次執行前依鎖檔凍結 skill，存進這次 run 的紀錄。
- 舊的 run 永遠記得當時用的版本，skill 之後更新也不會改到舊紀錄。
- 來源不見、hash 對不上，就停下來，不帶著錯的規則往下跑。

## 跟 hc 的分工

| bungo 負責 | hc 負責 |
|---|---|
| 流程狀態、規則組合、版本鎖定 | 開終端機、送輸入、收輸出 |
| 組工作包、驗證產物、寫回 ledger | 跨機連線、回報 terminal 狀態 |

bungo 透過 `hc connect` 用 stdio 跟 hc 溝通。hc 回報「做完了」只代表 agent 這一輪結束；產物能不能用，由 bungo 驗過才算。

## 架構

- **core**：解析規則、組 skill、跑檢查和 gate。不碰檔案系統，也不直接連 hc。
- **CLI host**：讀寫檔案、開程序、當 hc 的 client。
- **agent adapters**：把模型、思考強度、權限轉成各家 agent CLI 的實際指令。
- 發佈成 esbuild 打包的單一 JS 檔，執行環境需要 Node。

## 專案裡的目錄（規劃）

```text
project-rules/     有效規則、品牌風格、skills 鎖檔
story-ledger/      唯一狀態、核准、審稿卡
story-roadmap/     計畫、研究、產物和每次執行的證據
```

## 授權

MIT License

Copyright (c) 2026 Ming-Cheng Ho

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
