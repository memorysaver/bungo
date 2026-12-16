# One video, 30 seconds, in one generation request

This sheet is for you, not for the video model. The text to paste is the final-pass copy, filed beside this sheet once the pass is made: final-prompt.md, or, when the pass was made again, the copy bungo filed last (final-prompt-2.md comes after it). bungo gives the path of each copy it files; a file here that it never said it filed is not one to paste. video-prompt.md is the assembled draft it is cut from: do not paste that one.

7 shots over 30 seconds, generated together as one video and joined by the cuts and transitions the shots give; not one continuous take. Every second in the model prompt counts from the start of the video.

For: Kling 4.5

- Shot 1 (0–3.5 s): switch
- Shot 2 (3.5–5.5 s): first-drawer
- Shot 3 (5.5–11.5 s): knock
- Shot 4 (11.5–17 s): candle
- Shot 5 (17–23.5 s): keys-lit
- Shot 6 (23.5–25.5 s): turn-it
- Shot 7 (25.5–30 s): no-answer
- Set the duration to 30 seconds in Kling 4.5: the setting decides the length, not the text.
- Length of the assembled draft: 5685 characters, 20% of what Kling 4.5 takes.
- Longest camera text: 194 characters, from scenes.keys-lit.camera (the limit you set: 120).

## To check

- Warning: Beat 3 (counting from 0) of scene knock (8.75–9.5 s) is shorter than a second and carries an action, a performance and the start of a spoken line at once; a video model rarely shows them all in that time. Give it more time, or move one of them to the next beat.
- Warning: The camera text from scenes.switch.camera has 170 characters, over the 120 you set. It is in the prompt anyway; a shorter camera line reads better to a video model.
- Warning: The camera text from scenes.first-drawer.camera has 142 characters, over the 120 you set. It is in the prompt anyway; a shorter camera line reads better to a video model.
- Warning: The camera text from scenes.knock.camera has 181 characters, over the 120 you set. It is in the prompt anyway; a shorter camera line reads better to a video model.
- Warning: The camera text from scenes.candle.camera has 145 characters, over the 120 you set. It is in the prompt anyway; a shorter camera line reads better to a video model.
- Warning: The camera text from scenes.keys-lit.camera has 194 characters, over the 120 you set. It is in the prompt anyway; a shorter camera line reads better to a video model.
- Warning: The camera text from scenes.no-answer.camera has 164 characters, over the 120 you set. It is in the prompt anyway; a shorter camera line reads better to a video model.
- Warning: The rewrite's reviewer did not pass its camera check (partly): "knock「膝上景，下緣在膝蓋下方，側面看得到兩膝一前一後」能看出重心停住，拍不到「腳步只跨到一半。」兩膝分開也可能已經站穩。"; "knock 結尾「他停在鞋櫃側邊半步外，門在鞋櫃再過去一步。」中間 candle 只拍手，keys-lit 已是「離門一步。」接著「男生往門前跨一步，站定。」仍留「門鎖在右手前方一個前臂遠。」這幾處換了量距起點，若按同一步幅沿牆量，半步差距沒有動作可接。"; "candle「左手端起碟子時切」接 keys-lit「接端起碟子的動作」，但起始狀態已是「左手端碟子在胸口高度，右手垂著，離門一步。」上一鏡只寫「左手伸進畫面，端起碟子。」「端得很慢」，未交代切時已到胸口，接動作容易跳過抬升的一截。"; "keys-lit「中景，大腿以上」配「男生往門前跨一步，站定。」能從門鎖和褲腰的相對位置看出人靠近，腳落在哪裡、是否踩穩都在框外。"; "keys-lit「燭光由下往上照臉、胸前和鑰匙」把三處寫成同一方向。碟子最低只到「腰的高度」，鑰匙卻「垂在牛仔褲口袋前面」，火苗在鑰匙上方。整鏡都寫鑰匙受光，也提前洩露了移低才亮的線索。"; "turn-it「頭後畫面左緣一條冷的窗光邊」在臉部特寫另添冷光，與最新方向指定這一鏡只看見從下方照上來的暖光不合。".
- Warning: The rewrite's reviewer did not pass its video prompt check (partly): "switch 的「他按牆上的電燈開關，燈不亮。他再按一次，燈還是暗的。」加上「第二下按得比較慢，按完手指停在開關上，抬眼看燈。」把兩次按壓、停指和抬眼擠在 1.5 秒，違反一拍一件事。"; "first-drawer 的「手指靠觸摸認東西，碰到一樣，捏一下，放開。」要在 1.25 秒內翻到電池和膠帶並逐件捏放，還把無法拍出的辨認過程寫進表演。"; "knock 的「他朝門開口。」「聲音壓低，很短。」與「誰？」同在 0.75 秒內起頭，開口、壓低聲音和起句分列三項。這一拍的動作欄重說台詞已帶出的開口。"; "candle 的「右手拉開抽屜，伸進去摸。」只給 1 秒，還有「木頭抽屜卡了一下才滑開。」卡住、拉開、伸手摸全在同一拍。"; "candle 的「右手摸到蠟燭碟子，拿出來放在檯面上。」只有 1 秒，表演另有「手先停一下，認出是什麼，才拿起來。」觸到、停、取出和放穩沒有分拍，「認出是什麼」也無法由手部特寫直接看見。"; "candle 的「右手從同一個抽屜拿出塑膠打火機，湊到燭芯，按著。」把取出、對準、點火壓在 1.25 秒。下一個 1.25 秒「燭芯接到火，火苗晃兩下，站穩，照亮檯面和手背。右手把打火機擱在檯面上。」又讓火苗站穩和擱下打火機共用一拍。"; "candle 最後 1 秒「左手伸進畫面，端起碟子。」還要「端得很慢，火苗歪一下又直起來。」切到 keys-lit 已是「左手端碟子在胸口高度」，慢端至此的時間和高度沒接實。"; "knock 的「腳步只跨到一半。」和 keys-lit 的「男生往門前跨一步，站定。」分別要求「膝蓋以上」和「大腿以上」的鏡頭交代腳下動作。其間「他停在鞋櫃側邊半步外，門在鞋櫃再過去一步。」到「離門一步。」的距離變化也缺少畫面依據。"; "keys-lit 的「燭光由下往上照臉、胸前和鑰匙」在碟子還在胸前時就給了鑰匙底光。這和「整串鑰匙亮起來。」的指定時機及腰下金屬受光方向衝突。"; "turn-it 的「頭後畫面左緣一條冷的窗光邊」違背該鏡只見下方暖光的指定。"; "全片美術的「燭火點著以前畫面裡只有灰藍」重述既定色調。"; "全片已寫「鑰匙的細碎金屬聲只在男生身體移動時出現，混在雨聲裡。」switch「帶著很輕的鑰匙聲。」、knock「腰間又跟著輕輕響。」和 keys-lit「鑰匙跟著輕響。」反覆寫走動帶聲。敲門及握緊時聲音停下才是變化。"; "七鏡都另寫剪接點，違反本輪攝影只寫景別、機位、運動與焦點的限制。依序有「最後一步在抽屜旁踩實時切」「空手抽出畫面下緣時切」「右手碰到抽屜把手時切」「左手端起碟子時切」「手指握緊、金屬聲停時切」「嘴閉上後切」「停在這格到片尾」。"; "switch 的「小客廳的全身景」和「全景，頭到腳」重複景別。「後牆邊矮櫃拉開的抽屜在他畫面右邊幾步外」又在首鏡起始狀態寫成「後牆邊矮櫃的抽屜已經拉開，在他畫面右邊幾步外。」片頭沒有上一鏡要接。"; "first-drawer 的「矮櫃拉開的抽屜佔住畫面中間，他的右手在抽屜裡。」與「同一個拉開的抽屜，右手剛伸進去」及「矮櫃抽屜已經拉開，右手剛伸進去。」三次指定入鏡手位。「手空著從抽屜裡抽出來。」又與「空手抽出畫面下緣時切」重複。"; "knock 的「膝蓋以上」重複「膝上景」。鏡頭欄和終點都寫「他停在鞋櫃側邊半步外，門在鞋櫃再過去一步」。「第一聲他就停住」又寫成「整個人一下子停死」，「右手往前摸」又寫成「只有手慢慢在摸。」"; "knock 的「門外的人回話。」、keys-lit 的「門外的人又說話。」和 turn-it 的「他對著門說話。」都在動作欄再報一次同拍已有的發話。"; "candle 的「斜著往下看鞋櫃的檯面和抽屜」與「從他右肩外側斜俯」重複角度。「接右手碰把手，同手同位置」重述「右手在抽屜把手上」。「火著後暖光落在檯面、碟子和手背」重述「照亮檯面和手背。」終點的「打火機在檯面上，抽屜開著。」下鏡沒有取景或動作要接。"; "keys-lit 最後 1.25 秒內「他收回右手，握住整串鑰匙。」「手指一根一根收緊，握住後不再動。」逐指收攏和停住的時間偏緊。"; "keys-lit 的「從他右前方看過去的中景，大腿以上」重複攝影的「中景，大腿以上」和「在他右前方」。動作「他低頭，看見鑰匙，右手停在門鎖前面，差一點就碰到。」又在表演重講「頭先低下去，手才停。」"; "turn-it 的「他的臉部特寫」與「特寫，下巴到額頭」重複景別，「說完嘴就閉上。」又寫成「嘴閉上後切」。"; "no-answer 的「門鎖在畫面右邊的前景，旋鈕看得清楚；他站在左邊」重複「旋鈕在右前景，他在左邊中景」。「聽門外的人離開」重述聲音已交代的離去，鏡頭只能看見他移動視線。「鑰匙還握在他手裡」與「握著的手沒有鬆開」重複。"; "全片「風、雨、窗框震動從頭到尾都在。」到了 knock「屋裡突然安靜，只剩外面的風雨。」及 no-answer「門外沒有回答，只有風雨。」「腳步聲沒了，剩下風雨。」若照字面只留風雨，持續的窗框聲會被切斷。"; "轉折說明「鑰匙真的在門外，對方就轉得開。」超出鏡頭能證實的範圍。模型收到的是「燭光裡，門鎖一動也不動。」和離去的腳步，足以呈現試探，未交代外側開鎖條件。".
- Warning: The prompt is made from the script as it stands. If what the reviewer found above matters to you, say how the piece reads, and it is written again to mend it.

## Punchline

- 19–30 s
  - Setup: 停電的晚上，門外的人好心提醒他鑰匙插在門外，開門拿一下就好。這句話聽起來可信，他也準備開門。
  - Escalation: 燭光先照到他褲腰上的整串鑰匙，觀眾比他早知道門外的人在說謊，而他的手還在往門鎖伸。接著他低頭看見，手停住，把鑰匙握緊。
  - Silence before the beat: 鑰匙握進掌心，金屬聲停了，開口之前只剩風雨。
  - The beat: 「那你幫我轉開。」鑰匙真的在門外，對方就轉得開。
  - Reaction hold: 門鎖一動也不動，沒有人回答，腳步聲不快不慢下樓走遠。他站在原地，鑰匙還握在手裡。
  - Callback: 前段混在雨聲裡的細碎金屬聲和腰間那一點反光，就是這串鑰匙。他一路在找的蠟燭，最後讓他沒有開門。
- The model is not given this section: the shots over these seconds have to show it.

## Said more than once? Pointers for the final pass

These read alike, and bungo cut none of them: only a reader can tell whether they mean the same. Where they do, the final pass keeps the most exact one.

- Art direction: "窗在畫面左側". Again, as "夜色從畫面左側": Art direction.
- Art direction: "從頭到尾關著". Again, as "全是現場聲：風、雨、窗框震動從頭到尾都在": Audio.
- Art direction: "點火、伸向門鎖". Again, as "很慢的推近，跟著伸向門鎖的手": Shot 5 from 20 s, camera.
- Characters and props: "大門 (prop): 深色木門。門把上方有一個金屬門鎖，屋內這一面是一片橫著的旋鈕，高度比男生的褲腰高一點". Again, as "褲腰高度": Shot 5, camera.
- Shot 1, camera: "後牆邊矮櫃拉開的抽屜在他畫面右邊幾步外". Again, as "在他畫面右邊幾步外": Shot 1, state as it starts.
- Shot 2, entry: "右手剛伸進去". Again, in the same words: Shot 2, state as it starts.
- Shot 2, camera: "捏一下、放開". Again, as "捏一下，放開": Shot 2, performance.
- Shot 3, camera: "35mm； 他停在鞋櫃側邊半步外". Again, as "他停在鞋櫃側邊半步外": Shot 3, state as it ends.
- Shot 3, camera: "門在鞋櫃再過去一步". Again, in the same words: Shot 3, state as it ends.
- Shot 3, camera: "對在朝鏡頭的那隻眼睛". Again, in the same words: Shot 6, camera.
- Shot 3, state as it ends: "右手搭在鞋櫃抽屜的把手上". Again, as "右手在抽屜把手上": Shot 4, state as it starts.
- Shot 4, exit: "左手端起碟子時切". Again, as "端起碟子": Shot 4 from 16 s, action.
- Shot 5, picture: "從他右前方看過去的中景". Again, as "略仰，在他右前方": Shot 5, camera.
- Shot 5, picture: "大腿以上". Again, as "中景，大腿以上": Shot 5, camera.
- Shot 5, picture: "他的臉、褲腰和右邊的門鎖同在畫面裡". Again, as "褲腰、門鎖都還在畫面裡": Shot 5 from 20 s, camera.
- Art direction: "左手按開關、扶牆、端蠟燭碟子。右手翻抽屜、點火、伸向門鎖、握鑰匙". Again, as "左手端著點燃的蠟燭碟子": Shot 4, state as it ends.
