/**
 * An invented piece that says its whole-piece rules again in every shot, in
 * the same words and in others, the way a writer who is afraid the model
 * forgets does: what the near-repeat pointers and the final pass are for
 * (D-84). A grey cat, a teapot and a wind-up duck; nothing in it comes from
 * any real piece or channel.
 */
export function repetitivePiece(): Record<string, any> {
  const shots = [
    ["wide", "The teapot lid rattles on the shelf", "Mochi's ears turn toward the shelf"],
    ["medium", "The wind-up duck walks past the teapot", "Mochi lowers her chin to the table"],
    [
      "close-up",
      "Steam lifts the teapot lid a finger's width",
      "Mochi leans back on her hind legs",
    ],
    ["medium", "The duck bumps the teapot and tips over", "Mochi stretches one paw to the duck"],
    ["wide", "The teapot pours itself over the table edge", "Mochi lifts both paws out of the tea"],
    ["close-up", "The duck's key turns by itself", "Mochi looks from the key to the lens"],
    ["medium", "The duck stands up in the puddle", "Mochi pushes the lid back with her nose"],
    ["wide", "The duck walks off the table", "Mochi sits down in the puddle"],
  ] as const;
  return {
    schema: "bungo-script/v1",
    goal_ref: "goal-1",
    piece: {
      total_seconds: 40,
      art_direction:
        "Soft gouache painting with visible paper grain. Warm cream and sage palette, thin brown outlines.",
      cards: [],
      extra_cards: [
        {
          id: "mochi",
          names: "Mochi",
          text: "a small grey cat with a folded left ear and a red wool collar; the collar never comes off",
        },
        {
          id: "teapot",
          names: "the teapot",
          text: "round white enamel, a blue rim, one chipped spout",
        },
      ],
      performance: "Mochi keeps a flat, unimpressed face from the first second to the last.",
      sound: "Quiet kitchen room tone, a clock ticking far away. No background music.",
      negatives: [
        "no background music",
        "a collar that comes off the grey cat",
        "a teapot without the chipped spout",
        "a second cat",
      ],
      continuity: {
        space: "The table runs left to right; the teapot stays screen left of Mochi.",
        light: "Morning light falls from the window on the right.",
      },
      punchline: {
        seconds: [35, 40],
        setup: "Mochi has waited for her tea all morning.",
        beat: "The duck leaves.",
        reaction: "Mochi sits in the tea.",
      },
    },
    scenes: shots.map(([size, event, reply], k) => ({
      id: `scene-${k + 1}`,
      picture: `The grey cat with the folded left ear and the red wool collar sits at the table, the teapot screen left of her. ${event}, then ${reply.toLowerCase()}`,
      voiceover: null,
      timing_seconds: 5,
      on_screen: null,
      camera: {
        shot_size: size,
        camera_move: "locked off",
        motivation: "the duck",
        lens: "50mm",
        focus: "deep",
        light: `Morning light from the window on the right, warm cream and sage palette${k % 2 === 0 ? "" : ", thin brown outlines"}`,
        transition_in: k === 0 ? "cut in from black" : "hard cut",
        transition_out: k === 7 ? "cut to black" : "hard cut",
        vfx: null,
      },
      beats: [
        {
          seconds: [0, 2.5],
          action: `${event}.`,
          camera: "Locked-off frame, the camera does not move",
          performance: "Mochi's face stays flat and unimpressed.",
          sound: "The clock ticking far away in the quiet kitchen.",
        },
        {
          seconds: [2.5, 5],
          action: `${reply}.`,
          performance: "Still the same flat, unimpressed face; one slow blink.",
        },
      ],
    })),
  };
}

/** The brand anchor of the comedy piece, as a person would write it in a layer: kept word for word. */
export const COMEDY_ANCHOR =
  "日本 2D 手繪動畫劇場版的質感：賽璐珞一層底色加一層硬邊陰影，墨線粗細有變化；平常一拍二，衝刺時一拍一，高速動作用殘影張和撞擊張，背景是不透明水彩，看得到紙紋和筆觸。";

/** A card of the comedy's series layer. */
export const COMEDY_CARD = {
  id: "granny",
  kind: "角色",
  names: "婆婆",
  text: "七十多歲，身高只到阿傑的胸口，銀白短髮用黑夾子夾在耳後，圓臉，眼角皺紋很深；磚紅色圍裙，深藍袖套，灰色布鞋；聲音低而平，說話很慢，台灣口音",
  expressions: [{ name: "理所當然", text: "眼皮半垂，嘴唇輕輕抿著，眉毛一點也不動" }],
};

/**
 * An invented cel-animation comedy (D-95): a courier chases the last steamed
 * bun of a market stall as if the world hung on it. A performance tone for
 * the whole piece, six spoken lines, music that gains a layer at a time, a
 * silence before the beat, and a callback. Nothing in it comes from any real
 * piece or channel.
 */
export function comedyPiece(goalRef: string | null = "goal-1"): Record<string, any> {
  return {
    schema: "bungo-script/v1",
    goal_ref: goalRef,
    piece: {
      total_seconds: 42,
      art_direction:
        "畫面用英雄史詩的規格認真拍，不擠眉弄眼，好笑來自事情本身太小。誇張透視只給阿傑伸出去的手和那顆肉包，其他東西比例正常。淺黃色只屬於那顆肉包，磚紅色只屬於婆婆的圍裙，其他顏色都退到灰藍和灰綠。鏡頭調性：低角度、廣角、構圖穩，速度感靠殘影張，不靠晃動。越往高處，背景的筆觸越大、細節越少，顏色越淡，到最高的地方只剩下紙的白。",
      cards: ["granny"],
      extra_cards: [
        {
          id: "jie",
          kind: "角色",
          names: "阿傑",
          text: "二十八歲的外送員，瘦高，短黑髮被安全帽壓扁；灰藍色防風外套，黑色長褲，左膝有一塊方形補丁，白色球鞋；聲音乾淨有力，像在對千軍萬馬喊話",
          expressions: [
            { name: "決意", text: "眉頭壓低，眼睛盯著前方不眨，下巴往前收緊" },
            { name: "當機", text: "眼睛睜圓，瞳孔縮小，嘴巴微微張開，整張臉停住" },
          ],
        },
        {
          id: "kid",
          kind: "角色",
          names: "小學生",
          text: "八歲女生，齊瀏海，黃色書包比背還寬，手上一直拿著一盒豆漿；聲音平平的，像在念課文",
        },
        {
          id: "queue",
          kind: "角色",
          names: "三個鄰居",
          text: "一個戴漁夫帽的老先生，一個抱著報紙的大叔，一個穿格子睡衣外面套毛背心的太太；三個人都提著竹菜籃，站姿一模一樣，從頭到尾只看著前面那個人的後腦勺，不說話",
        },
        {
          id: "bun",
          kind: "道具",
          names: "那顆肉包",
          text: "拳頭大，淺黃色，頂上有十八道摺，摺口偏左有一個小小的油點；沒有臉，沒有手腳，只會照物理滾動和彈跳",
        },
        {
          id: "cable",
          kind: "道具",
          names: "纜車",
          text: "老式的方形車廂，米白色烤漆有幾塊鏽斑，車頂是平的，中間一根鋼架吊在鋼索上，車廂底有一根橫桿；走得很慢，會左右輕輕晃",
        },
        {
          id: "cart",
          kind: "道具",
          names: "包子攤車",
          text: "鐵皮推車，三層竹蒸籠，右邊把手掛一個銅鈴；銅鈴搖起來是固定的五個音，收攤和開攤都是這五個音",
        },
      ],
      performance:
        "全片用拯救世界的認真來演。沒有人對肉包滾上屋頂、飛進雲裡表示驚訝。聲音切斷以前，阿傑一鏡比一鏡用力；切斷以後，所有人的動作又少又小。",
      sound:
        "音樂只有一個樂句，就是銅鈴的那五個音；英雄主題是同一個樂句的管弦樂版，跟著高度一層一層加上去，阿傑接住肉包的瞬間全部切斷。最後只有銅鈴回來，和片頭一模一樣。腳步、鐵皮和風的聲音都要實，不要卡通音效。",
      negatives: ["字幕", "照片質感或 3D 算圖質感的畫面", "肉包長出臉或手腳", "第二顆掉出來的肉包"],
      continuity: {
        space: "阿傑一路從畫面左邊往右邊追，肉包永遠在他右前方；婆婆的攤車在石階最下面",
        light: "清晨的太陽一直在畫面右後方，影子往左前方拉長",
        hands: "阿傑用右手去抓，左手一直抱著安全帽；小學生右手拿豆漿",
      },
      dialogue_lock: {
        no_narration: true,
        lines: [
          { speaker: "婆婆", line: "慢慢來。" },
          { speaker: "阿傑", line: "最後一顆！" },
          { speaker: "小學生", line: "叔叔加油。" },
          { speaker: "阿傑", line: "交給我！" },
          { speaker: "阿傑", line: "我接住了！" },
          { speaker: "婆婆", line: "那顆是樣品。" },
        ],
      },
      punchline: {
        seconds: [32, 42],
        setup: "阿傑相信那是世界上最後一顆肉包。",
        escalation: "石階、屋頂、纜車、雲海，一鏡比一鏡高。",
        silence: "他接住以後，所有聲音切斷。",
        beat: "婆婆說那顆是樣品。",
        reaction: "阿傑停住，婆婆掀開蒸籠，裡面滿滿都是肉包。",
        callback: "片頭的銅鈴和「慢慢來」。",
      },
    },
    scenes: [
      {
        id: "scene-1",
        picture:
          "山城清晨的石階市場，灰藍色的屋頂一層一層往上疊，石階中間的排水溝還留著一點昨晚的雨水；包子攤車停在石階最下面，婆婆站在蒸籠後面，三個鄰居提著菜籃安靜地排隊，彼此隔著一樣的距離",
        voiceover: null,
        timing_seconds: 5,
        on_screen: null,
        camera: {
          shot_size: "全景，機位在膝蓋高度，看得到整段石階",
          camera_move: "鎖定機位",
          motivation: "讓觀眾先看清楚石階有多長",
          lens: "28mm",
          focus: "深焦，攤車和最上面的屋頂都清楚",
          transition_in: "從全黑直接切入",
          transition_out: "硬切，在阿傑的鞋尖踩進畫面的時候",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        state: {
          start: "最上層的蒸籠開著一半，只露出一顆淺黃色的肉包",
          end: "阿傑站在攤車前面，右手伸到一半",
        },
        beats: [
          {
            seconds: [0, 2.5],
            action:
              "婆婆用右手搖了一下銅鈴，再把鈴鐺按住不讓它晃，蒸氣從蒸籠邊緣慢慢冒出來，繞過她的袖套往上飄。",
            performance: "婆婆的臉是「理所當然」，只有手腕在動。",
            sound: "銅鈴的五個音，乾乾淨淨，後面是很輕的蒸氣聲。",
          },
          {
            seconds: [2.5, 5],
            action:
              "阿傑從畫面左邊大步跑進來，在攤車前面煞住，身體停了，外套還往前飄了一下，右手伸向那顆肉包。",
            performance:
              "他的胸口還在起伏，眼睛已經釘在肉包上，吞了一下口水；鄰居沒有一個人回頭，只有最前面的那一個把菜籃換到另一隻手。",
            sound: "球鞋在石板上磨出短短一聲。",
          },
        ],
        dialogue: [{ speaker: "婆婆", line: "慢慢來。", at_seconds: 3.5 }],
      },
      {
        id: "scene-2",
        picture:
          "蒸籠口佔滿畫面下半部，竹片的紋路一條一條看得見，那顆肉包在最前面，大得像一座山，阿傑的臉在蒸氣後面，只看得清楚兩隻眼睛",
        voiceover: null,
        timing_seconds: 5,
        on_screen: null,
        camera: {
          shot_size: "特寫，機位貼著蒸籠邊緣往上看",
          camera_move: "推近到肉包頂上的油點",
          motivation: "看清楚他要的就是這一顆",
          lens: "24mm",
          focus: "一開始對在肉包，鈴聲停的時候換到阿傑的眼睛",
          transition_in: "硬切",
          transition_out: "硬切，在肉包離開畫面的時候",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        beats: [
          {
            seconds: [0, 2],
            action:
              "阿傑的指尖碰到肉包，肉包轉了半圈，油點慢慢轉到正前方，停了一下，從蒸籠邊緣滑出去。",
            performance:
              "他的手指停在原來的位置，慢了一拍才收緊，什麼也沒抓到；眼睛跟著肉包往右邊轉過去。",
            sound: "竹蒸籠「嘎」的一聲，低音弦樂從這裡進來，拉銅鈴那五個音。",
          },
          {
            seconds: [2, 5],
            action:
              "肉包掉到石階上彈起來，往右邊滾，阿傑轉身追出去，外套下襬甩成一片殘影，帶起來的風把三個鄰居的菜籃一起吹歪，又一起擺正。",
            performance: "他的臉換成「決意」。",
            sound: "肉包落在石板上，一聲悶悶的「噗」。",
            keyframe: true,
          },
        ],
        dialogue: [{ speaker: "阿傑", line: "最後一顆！", at_seconds: 3 }],
      },
      {
        id: "scene-3",
        picture:
          "石階中段，兩邊是還沒開門的店，鐵捲門都拉著，遮雨棚一片接一片往後退，晾在竹竿上的衣服被風吹得往左邊飄；小學生靠在右邊的欄杆上喝豆漿",
        voiceover: null,
        timing_seconds: 5,
        on_screen: null,
        camera: {
          shot_size: "全景，機位在石階上，離地一個手掌高",
          camera_move: "橫移，和肉包一樣快，肉包一直在畫面右邊三分之一",
          motivation: "跟著肉包的速度",
          lens: "24mm",
          focus: "深焦",
          transition_in: "硬切",
          transition_out: "硬切",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        beats: [
          {
            seconds: [0, 2.2],
            action:
              "肉包一階一階往上彈，每彈一下就在石板上留下一個圓圓的油印；阿傑三階併一步追在後面，鞋底拖出長長的殘影，右手每一次都差一個指節。",
            performance:
              "他咬緊牙，臉頰的肉跟著腳步一震一震，額頭上的汗往後面甩出去，拉成三條細細的線。",
            sound: "太鼓加進來，一步一聲，和他的腳步對齊。",
          },
          {
            seconds: [2.2, 5],
            action:
              "肉包從小學生的鞋尖前面彈過去，阿傑從她頭上翻過去，她把豆漿往旁邊移了五公分，繼續喝。",
            performance: "小學生的眼睛沒有離開吸管，說話的時候也沒有抬頭。",
            sound: "外套從她頭上掃過去的風聲。",
          },
        ],
        dialogue: [{ speaker: "小學生", line: "叔叔加油。", at_seconds: 3.4 }],
      },
      {
        id: "scene-4",
        picture:
          "一整片灰藍色的鐵皮屋頂，斜斜往右上方延伸，上面壓著舊輪胎和幾盆蔥，盡頭是纜車站的鋼架和發白的天空",
        voiceover: null,
        timing_seconds: 6,
        on_screen: null,
        camera: {
          shot_size: "大遠景，機位在屋頂邊緣往上看，阿傑很小，影子很長",
          camera_move: "上搖，從鐵皮屋頂搖到纜車站",
          motivation: "讓人看到還有多高",
          lens: "20mm",
          focus: "深焦",
          transition_in: "硬切",
          transition_out: "硬切，在他的手抓住車廂底的時候",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        beats: [
          {
            seconds: [0, 2.6],
            action:
              "肉包沿著屋脊往上滾，鐵皮被壓得一格一格凹下去又彈回來，阿傑踩著同一條線跑，兩隻睡在屋頂上的貓同時往旁邊讓開，又同時躺回原來的位置，眼睛都沒有睜開。",
            performance:
              "他的身體往前傾到快要貼住屋頂，每一步都把那幾盆蔥震得跳起來，抱著安全帽的左手一次也沒有鬆開。",
            sound: "鐵皮被踩得轟轟響，銅管加進來，還是那五個音。",
          },
          {
            seconds: [2.6, 6],
            action:
              "肉包從屋脊頂端彈進半空，越過整條山谷，落在一節纜車的車頂；阿傑從屋頂跳出去，人在空中停了一格，右手抓住車廂底的橫桿。",
            performance:
              "起跳前他蹲低，停了一下，肩膀往後收，喊完才整個人拉直，像一支剛離開弓的箭。",
            sound: "纜車鋼索「錚」的一聲繃緊。",
          },
        ],
        dialogue: [{ speaker: "阿傑", line: "交給我！", at_seconds: 3 }],
      },
      {
        id: "scene-5",
        picture:
          "纜車衝出雲海，雲面像海浪一樣往左邊退，山城只剩下雲縫裡幾點灰藍色的屋頂；太陽又大又低，車頂上那顆肉包閃著油光，車廂裡坐著兩個看報紙的乘客，誰也沒有抬頭",
        voiceover: null,
        timing_seconds: 6,
        on_screen: null,
        camera: {
          shot_size: "全景，機位在車廂外面，和車頂一樣高",
          camera_move: "環繞車廂半圈，停在阿傑的正面",
          motivation: "把他拍成史詩裡的英雄",
          lens: "35mm",
          focus: "對在肉包和他的手上，雲是軟的",
          transition_in: "硬切",
          transition_out: "硬切",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        beats: [
          {
            seconds: [0, 3],
            action:
              "阿傑翻上車頂，半跪著，一步一步往肉包爬，風把他的外套整片吹向左邊；肉包跟著車廂的晃動左右滾，每一次都停在車頂的邊緣。",
            performance: "他瞇著眼，嘴唇抿成一條線，手臂在發抖，每往前一步就停一下，等車廂晃完。",
            sound: "所有樂器一起進來，還是同一個樂句，風聲壓在音樂下面，鋼索規律地喀、喀響。",
          },
          {
            seconds: [3, 6],
            action:
              "車廂晃了一下，肉包彈上天空，在太陽正前面慢慢轉了一圈，十八道摺一道一道亮起來；阿傑蹬著車頂跳起來，身體拉成一條長長的弧線。",
            performance: "他的眼睛睜大，五根手指張到最開，指尖和肉包之間只剩一顆油點的距離。",
            sound: "合唱加進來，停在那五個音的最後一個音上，一直不放。",
            keyframe: true,
          },
        ],
      },
      {
        id: "scene-6",
        picture:
          "純白的天空，什麼都沒有，連雲的線條也沒有，只有阿傑的右手從畫面下方伸進來，手掌大得佔掉半個畫面，掌紋是一條一條粗細不同的墨線",
        voiceover: null,
        timing_seconds: 5,
        on_screen: null,
        camera: {
          shot_size: "大特寫，機位在肉包的正後方，看向他的手和臉",
          camera_move: "鎖定機位",
          motivation: "把時間停在這一刻",
          lens: "50mm",
          focus: "先在指尖，抓住以後換到他的臉",
          transition_in: "硬切",
          transition_out: "硬切，直接回到攤車前面",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        beats: [
          {
            seconds: [0, 2],
            action:
              "五根手指一根一根合起來，影子先蓋到肉包上，接著掌心才碰到它，把它輕輕包住，畫面閃過兩格黑白的撞擊張。",
            performance:
              "他的手很用力，手背的筋一條一條浮起來，碰到肉包的時候卻很輕，肉包的摺一道也沒有扁。",
            sound: "合唱衝到最大聲。",
          },
          {
            seconds: [2, 5],
            action: "所有聲音一起切斷，完全安靜；他把肉包舉到眼前，停在半空，一動也不動。",
            performance:
              "他慢慢吐氣，肩膀一點一點放下來，嘴角往上抬了一點，眼眶是濕的；說話很小聲，像怕把它吵醒。",
            keyframe: true,
          },
        ],
        dialogue: [{ speaker: "阿傑", line: "我接住了！", at_seconds: 3.6 }],
      },
      {
        id: "scene-7",
        picture:
          "又回到石階最下面的攤車前，排隊的三個鄰居一步也沒有移動，蒸氣還是慢慢往上飄；阿傑站在最前面，雙手捧著肉包，像捧著一座獎盃",
        voiceover: null,
        timing_seconds: 5,
        on_screen: null,
        camera: {
          shot_size: "中景，機位和婆婆的眼睛一樣高，兩個人側面對著，中間只隔著那顆肉包",
          camera_move: "鎖定機位",
          motivation: "讓兩個人的大小差距自己說話",
          lens: "50mm",
          focus: "深焦，兩個人都清楚",
          transition_in: "硬切",
          transition_out: "硬切",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        state: { start: "阿傑的外套破了一個洞，頭髮裡還有一小片雲" },
        beats: [
          {
            seconds: [0, 2.4],
            action: "還是完全安靜；婆婆從蒸籠後面走出來，站定以後，低頭看了一眼他手上的肉包。",
            performance: "婆婆的臉還是「理所當然」，站定以後才開口。",
          },
          {
            seconds: [2.4, 5],
            action: "兩個人都不動，蒸氣從他們中間飄過去；過了很久，後面的鄰居往前站了半步。",
            performance: "阿傑的臉變成「當機」，捧著肉包的手停在胸口。",
            sound: "很遠的地方有一隻鳥叫了一聲。",
          },
        ],
        dialogue: [{ speaker: "婆婆", line: "那顆是樣品。", at_seconds: 1.4 }],
      },
      {
        id: "scene-8",
        picture:
          "同一個攤車的正面，婆婆在左邊，阿傑在右邊，排隊的人在他後面，石階上多了一條從最上面一路滾下來的油印",
        voiceover: null,
        timing_seconds: 5,
        on_screen: null,
        camera: {
          shot_size: "全景，機位在膝蓋高度，和片頭同一個位置",
          camera_move: "拉遠到看得見整段石階",
          motivation: "回到片頭的構圖",
          lens: "28mm",
          focus: "深焦",
          transition_in: "硬切",
          transition_out: "切到黑",
          vfx: null,
          light: "清晨低角度的暖光，陰影偏藍",
        },
        state: { end: "阿傑站在隊伍最後面，雙手垂下來，蒸氣慢慢蓋過三層蒸籠" },
        beats: [
          {
            seconds: [0, 2.5],
            action:
              "婆婆把三層蒸籠一層一層掀開，每一層都擠滿一樣的肉包，每一顆頂上都有一樣的十八道摺，白白的蒸氣往上冒，把她的臉遮掉一半。",
            performance: "婆婆的動作和片頭一樣慢，沒有看他，只用袖套擦了一下蒸籠的邊。",
            sound: "竹蓋子放到鐵皮上，輕輕的三聲。",
          },
          {
            seconds: [2.5, 5],
            action:
              "阿傑把樣品放回最上面，用指尖把它轉正，讓油點朝前，然後走到隊伍的最後面，站到小學生後面。",
            performance:
              "他的肩膀垂下來，腳步很小，走過每一個鄰居的時候都點一下頭；小學生頭也不回，把吸管咬扁了一點。",
            sound: "婆婆搖了一下銅鈴，同樣的五個音，和片頭一模一樣。",
          },
        ],
      },
    ],
  };
}

/**
 * The comedy as a script wrote it before the template of 0.24.1 (D-99): a
 * card's expression by its bare name in a performance, the concrete
 * negatives a chase like this one needs, two of them twice, and beats on
 * half seconds. Invented, like the comedy itself.
 */
export function detailedPiece(): Record<string, any> {
  const doc = comedyPiece();
  doc.scenes[0].beats[0].performance = "婆婆理所當然，只有手腕在動。";
  doc.scenes[1].beats[1].performance = "側臉對著鏡頭，是決意，下巴朝肉包抬起。";
  doc.scenes[6].beats[0].performance = "婆婆還是理所當然，站定以後才開口。";
  doc.scenes[6].beats[1].performance = "阿傑當機，捧著肉包的手停在胸口。";
  doc.piece.negatives = [
    "字幕、片名、浮水印，或其他疊在畫面上的字",
    "照片質感或 3D 算圖質感的畫面",
    "旁白，或台詞以外的說話聲",
    "罐頭笑聲",
    { text: "小學生入鏡", except: "石階中段的那一個鏡頭" },
    "安全帽掉下來或不見",
    "直升機、無人機、熱氣球",
    "不要罐頭笑聲",
    "小學生入鏡",
    "肉包長出臉或手腳",
    { text: "多一隻或少一隻的手、多出來的手指", except: "阿傑的手被殘影拉長" },
  ];
  return doc;
}

/**
 * The comedy as a script times it on whole seconds (D-101): beats of whole
 * seconds under a shot's own, a move that starts on a later beat and runs
 * on, one the shot and its first beat both tell, and lines on whole
 * seconds. Invented, like the comedy itself.
 */
export function timedPiece(): Record<string, any> {
  const doc = detailedPiece();
  const [first, , , fourth] = doc.scenes;
  first.camera.shot_size = "高角度大全景降到全景，看得到整段石階";
  first.camera.camera_move = "Crane down，從屋頂降到攤車旁的人眼高度";
  first.beats = [
    {
      seconds: [0, 2],
      action: "婆婆用右手搖了一下銅鈴，再把鈴鐺按住不讓它晃。",
      camera: "Crane down：從石階上方的屋頂降到攤車旁的人眼高度，落在平視的全景",
      performance: "婆婆理所當然，只有手腕在動。",
      sound: "銅鈴的五個音，乾乾淨淨。",
    },
    {
      seconds: [2, 3],
      action: "阿傑從畫面左邊大步跑進來，在攤車前面煞住。",
      sound: "球鞋在石板上磨出短短一聲。",
    },
    {
      seconds: [3, 5],
      action: "他的右手伸向那顆肉包，外套還往前飄了一下。",
      performance: "他的胸口還在起伏，眼睛已經釘在肉包上。",
    },
  ];
  first.dialogue = [{ speaker: "婆婆", line: "慢慢來。", at_seconds: 4 }];
  fourth.camera.camera_move = "起幅不動；他拍下按鈕以後 crane up 跟著貨梯上升";
  fourth.beats = [
    {
      seconds: [0, 2],
      action: "肉包沿著屋脊滾到屋頂邊的貨梯上，阿傑跨過欄杆，站進貨梯。",
      performance: "先蹲低一下，再一口氣跨過去。",
      sound: "貨梯的鐵架哐的一聲。",
    },
    {
      seconds: [2, 3],
      action: "他用右手拍下柱子上的紅色按鈕，貨梯猛地離地。",
      camera: "Crane up：跟著貨梯沿鋼架同速上升，阿傑和頭頂的纜車都在畫面裡",
      camera_through: "end",
      performance: "身體往下一沉，隨即挺直。",
      sound: "手掌拍上按鈕的一響，馬達拉高的嗚聲。",
    },
    {
      seconds: [3, 6],
      action: "他探出欄杆，貨梯追近頭頂的纜車，右手抓住車廂底的橫桿。",
      performance: "側臉朝右，是決意，下巴朝纜車抬起。",
      sound: "銅管加進來，還是那五個音。",
    },
  ];
  fourth.dialogue = [{ speaker: "阿傑", line: "交給我！", at_seconds: 3 }];
  return doc;
}
