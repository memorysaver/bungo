/**
 * The term bank of `bungo reframe`: words from literary craft, rhetoric and
 * visual design for naming how a person wants a piece to feel. A person often
 * says "make it catchy" or "it should look warmer"; an agent proposes which of
 * these names says what they meant, and the person confirms or drops each one
 * (docs/design/bungo-design.md D-27).
 *
 * This is a vocabulary for naming a feeling. It is not a list of copy types,
 * hooks or templates (rule 5), it belongs to no genre (rule 14), and it says
 * nothing about how copy should be written (rule 19): a term only names what
 * the person meant, in the words of a field, once they have confirmed it. The
 * example phrases are hints in the proposer's prompt; the host never matches
 * them against anything a person says.
 *
 * Traditional Chinese first, the English name the field uses alongside. Ids
 * are stable: a record that names a bank term keeps its id.
 */

export interface TermCategory {
  id: string;
  zh: string;
  en: string;
  /**
   * True for terms about a picture or text set on one. bungo writes copy: a
   * writer applies such a term only to what the copy controls and leaves the
   * rest as a note for whoever makes the picture.
   */
  picture: boolean;
}

export const TERM_CATEGORIES: readonly TermCategory[] = [
  { id: "structure", zh: "結構與節奏", en: "structure and pacing", picture: false },
  { id: "rhetoric", zh: "修辭手法", en: "rhetorical figures", picture: false },
  { id: "stance", zh: "視角與距離", en: "point of view and distance", picture: false },
  { id: "text-on-image", zh: "文字上的畫面感", en: "text on the image", picture: true },
  { id: "visual", zh: "畫面美學", en: "visual aesthetics", picture: true },
];

export interface BankTerm {
  /** `<category>/<slug>`; never changes once shipped. */
  id: string;
  category: string;
  zh: string;
  en: string;
  /** One plain line, in Traditional Chinese. */
  meaning: string;
  /** The same line in English. */
  meaning_en: string;
  /** Vague phrases a person might use for it: hints for the proposer, never matched by the host. */
  hints: readonly string[];
}

export const TERM_BANK: readonly BankTerm[] = [
  // 結構與節奏 (structure and pacing)
  {
    id: "structure/suspense",
    category: "structure",
    zh: "懸念",
    en: "suspense",
    meaning: "先不給答案，讓讀者想知道後來怎樣而看下去。",
    meaning_en: "Hold back the outcome so the reader stays to find out.",
    hints: ["想要吸引人", "不要一次講完", "讓人想看下去"],
  },
  {
    id: "structure/contrast",
    category: "structure",
    zh: "反差",
    en: "contrast",
    meaning: "把兩個很不一樣的事實或語氣放在一起，讓兩邊都更鮮明。",
    meaning_en: "Set two unlike facts or tones side by side so each gets sharper.",
    hints: ["要有衝擊", "前後差很多比較會看", "要有落差感"],
  },
  {
    id: "structure/leaving-unsaid",
    category: "structure",
    zh: "留白",
    en: "leaving things unsaid",
    meaning: "刻意不說滿，留一拍或一句讓讀者自己補上。",
    meaning_en: "Leave a beat or a line unsaid so the reader fills it in.",
    hints: ["不要寫太滿", "讓人自己想", "點到為止"],
  },
  {
    id: "structure/foreshadowing",
    category: "structure",
    zh: "伏筆",
    en: "foreshadowing",
    meaning: "前面先放一個細節，後面再讓它有回報。",
    meaning_en: "Plant a detail early that pays off later.",
    hints: ["前面要埋一下", "後面才知道為什麼", "看到最後會懂"],
  },
  {
    id: "structure/callback",
    category: "structure",
    zh: "呼應",
    en: "callback",
    meaning: "把前面出現過的一句話或畫面在後面帶回來，變了樣或被完成。",
    meaning_en: "Bring an earlier line or image back later, changed or fulfilled.",
    hints: ["前面有講後面要再接到", "頭尾要接起來", "收得漂亮"],
  },
  {
    id: "structure/climax",
    category: "structure",
    zh: "層遞",
    en: "climax",
    meaning: "一層一層往上推到一個高點，而不是每一點都一樣重。",
    meaning_en: "Build in steps toward one peak instead of giving every point the same weight.",
    hints: ["愈來愈強", "最後再給重的", "要有堆疊"],
  },
  {
    id: "structure/pacing",
    category: "structure",
    zh: "節奏",
    en: "pacing",
    meaning: "哪裡放慢停留、哪裡加快帶過的速度安排。",
    meaning_en: "Where the piece slows down to linger and where it moves fast.",
    hints: ["太拖", "要有節奏感", "一下子就講完了"],
  },
  // 修辭手法 (rhetorical figures)
  {
    id: "rhetoric/metaphor",
    category: "rhetoric",
    zh: "比喻",
    en: "figurative comparison",
    meaning: "用讀者已經有感覺的東西，去說明一個新的東西；明喻、隱喻、借喻都算。",
    meaning_en:
      "Explain a new thing as something the reader already knows the feel of; simile and metaphor both count.",
    hints: ["講人話", "用生活的東西比喻", "好懂一點"],
  },
  {
    id: "rhetoric/synesthesia",
    category: "rhetoric",
    zh: "通感",
    en: "synesthesia",
    meaning: "用一種感官的字去寫另一種感官，例如用溫度寫聲音。",
    meaning_en: "Describe one sense in the words of another, like a sound told as a temperature.",
    hints: ["讓人有感覺", "文字要有畫面", "要有溫度"],
  },
  {
    id: "rhetoric/parallelism",
    category: "rhetoric",
    zh: "排比",
    en: "parallelism",
    meaning: "三句以上同樣句型接連出現，累積出氣勢。",
    meaning_en: "Three or more clauses of the same shape in a row, building momentum.",
    hints: ["要有氣勢", "一句一句推上去", "好記一點"],
  },
  {
    id: "rhetoric/hypophora",
    category: "rhetoric",
    zh: "提問",
    en: "hypophora",
    meaning: "先自己提一個問題再回答，打開一個讀者想補上的缺口。",
    meaning_en: "Ask a question and answer it yourself, opening a gap the reader wants closed.",
    hints: ["先問一個問題抓住人", "開頭要勾人", "讓人想知道答案"],
  },
  {
    id: "rhetoric/irony",
    category: "rhetoric",
    zh: "反諷",
    en: "irony",
    meaning: "字面說一件事，真正的意思在它和事實之間的落差。",
    meaning_en: "The line says one thing and means the gap between that and what is true.",
    hints: ["用反的講", "酸一點", "不要正經八百"],
  },
  {
    id: "rhetoric/hyperbole",
    category: "rhetoric",
    zh: "誇飾",
    en: "hyperbole",
    meaning: "刻意說得比實際大，讓感受一眼就清楚。",
    meaning_en: "Overstate on purpose so the feeling is plain at once.",
    hints: ["要誇張一點", "更有張力", "太平淡了"],
  },
  // 視角與距離 (point of view and distance)
  {
    id: "stance/narrative-distance",
    category: "stance",
    zh: "敘事距離",
    en: "narrative distance",
    meaning: "敘述的聲音離當下那一刻有多近：在現場，還是從外面總結。",
    meaning_en:
      "How close the voice stands to the moment: inside the scene or summing up from outside.",
    hints: ["近一點看", "不要遠遠在講", "太像旁觀者"],
  },
  {
    id: "stance/scene",
    category: "stance",
    zh: "場景",
    en: "scene",
    meaning: "寫出一個正在發生的時刻，而不是把事情概述一遍。",
    meaning_en: "Show one moment as it happens instead of summarising what happened.",
    hints: ["像看到當下", "不要流水帳", "要有畫面"],
  },
  {
    id: "stance/limited-point-of-view",
    category: "stance",
    zh: "限知視角",
    en: "limited point of view",
    meaning: "只寫某一個人當下能知道、能看到的事。",
    meaning_en: "Tell only what one person could know or see at the time.",
    hints: ["用當事人的眼睛", "不要全知", "代入感"],
  },
  {
    id: "stance/second-person",
    category: "stance",
    zh: "第二人稱",
    en: "second person",
    meaning: "直接用「你」對讀者說話，把讀者放進情境裡。",
    meaning_en: "Address the reader as “you” and put them in the situation.",
    hints: ["要跟讀者講話", "拉近一點", "像在對我說"],
  },
  {
    id: "stance/free-indirect-discourse",
    category: "stance",
    zh: "自由間接引語",
    en: "free indirect discourse",
    meaning: "敘述不加引號地滑進人物自己的想法和口吻。",
    meaning_en:
      "The narration slips into a character's own thoughts and voice without quotation marks.",
    hints: ["像他自己在想", "有內心戲", "不要那麼客觀"],
  },
  {
    id: "stance/tone",
    category: "stance",
    zh: "語氣",
    en: "tone",
    meaning: "說話的人對題材和讀者的態度：認真、調侃、溫柔或冷靜。",
    meaning_en:
      "The attitude the voice takes to the subject and the reader: earnest, wry, warm, cool.",
    hints: ["口氣不對", "太硬", "要親切一點"],
  },
  // 文字上的畫面感 (text on the image)
  {
    id: "text-on-image/typographic-hierarchy",
    category: "text-on-image",
    zh: "文字層級",
    en: "typographic hierarchy",
    meaning: "用字的大小和粗細，讓眼睛先讀主標再讀副標。",
    meaning_en: "Size and weight of the type decide that the title is read before the subtitle.",
    hints: ["主標題要跳出來", "分不出主次", "字都一樣大"],
  },
  {
    id: "text-on-image/line-breaks",
    category: "text-on-image",
    zh: "斷行",
    en: "line breaks",
    meaning: "一行字在哪裡換到下一行；斷點決定讀的人在哪裡停頓、哪幾個字落在行尾。",
    meaning_en:
      "Where a title or a line of text is broken; the break sets where the reader pauses and which words end a line.",
    hints: ["斷行要好念", "斷得很怪", "一行不要塞兩件事"],
  },
  {
    id: "text-on-image/white-space",
    category: "text-on-image",
    zh: "版面留白",
    en: "white space",
    meaning: "封面或標題區不塞滿字，讓那一行有呼吸的空間。",
    meaning_en: "Keep the cover or title block from filling up with text so the line can breathe.",
    hints: ["封面字不要太多", "不要擠", "太滿了"],
  },
  {
    id: "text-on-image/reading-path",
    category: "text-on-image",
    zh: "視覺動線",
    en: "reading path",
    meaning: "眼睛在封面上一行一行走過去的順序。",
    meaning_en: "The order in which the eye is meant to walk the lines on a cover.",
    hints: ["先看到哪一句要清楚", "眼睛不知道看哪", "很亂"],
  },
  {
    id: "text-on-image/tracking-and-leading",
    category: "text-on-image",
    zh: "字距與行距",
    en: "tracking and leading",
    meaning: "字與字、行與行之間的距離，決定文字看起來擠還是鬆。",
    meaning_en:
      "The space between letters and between lines, which makes text look cramped or loose.",
    hints: ["看起來很擠", "太鬆散", "字黏在一起"],
  },
  // 畫面美學 (visual aesthetics)
  {
    id: "visual/color-tone",
    category: "visual",
    zh: "色調",
    en: "color tone",
    meaning: "整體顏色給人的感覺：偏暖或偏冷、濃或淡。",
    meaning_en: "The overall feel of the colors: warm or cool, rich or washed out.",
    hints: ["感覺很溫暖", "偏冷一點", "有電影感"],
  },
  {
    id: "visual/saturation",
    category: "visual",
    zh: "飽和度",
    en: "saturation",
    meaning: "顏色有多鮮豔，從純色到接近灰。",
    meaning_en: "How vivid the colors are, from pure color to nearly grey.",
    hints: ["太鮮豔", "灰灰的", "顏色很吵"],
  },
  {
    id: "visual/color-contrast",
    category: "visual",
    zh: "色彩對比",
    en: "color contrast",
    meaning: "用對立的顏色搭配，讓某個東西跳出來。",
    meaning_en: "Pair colors that pull against each other so one thing stands out.",
    hints: ["要跳出來", "對比要強", "糊成一片"],
  },
  {
    id: "visual/composition",
    category: "visual",
    zh: "構圖",
    en: "composition",
    meaning: "東西在畫面裡放在哪裡，以及眼睛怎麼被帶著看過去。",
    meaning_en: "Where things sit in the frame and how the eye is led across them.",
    hints: ["看起來不平衡", "很擠", "重點不明顯"],
  },
  {
    id: "visual/focal-point",
    category: "visual",
    zh: "視覺焦點",
    en: "focal point",
    meaning: "畫面上眼睛第一個落下的地方。",
    meaning_en: "The place in the frame where the eye lands first.",
    hints: ["主體要突出", "不知道要看哪裡", "重點被吃掉了"],
  },
  {
    id: "visual/depth-of-field",
    category: "visual",
    zh: "景深",
    en: "depth of field",
    meaning: "畫面裡多少是清楚的、多少是模糊的，告訴眼睛該看哪裡。",
    meaning_en: "How much of the frame is sharp and how much soft, telling the eye where to look.",
    hints: ["背景糊一點", "主體要清楚", "太平了"],
  },
  {
    id: "visual/lighting",
    category: "visual",
    zh: "光影",
    en: "light and shadow",
    meaning: "光從哪裡來、多硬、明暗對比多強，造出氣氛和立體感。",
    meaning_en:
      "Where the light comes from, how hard it is and how strong the contrast, which make mood and volume.",
    hints: ["要有氛圍", "更戲劇化", "太平光"],
  },
  {
    id: "visual/negative-space",
    category: "visual",
    zh: "負空間",
    en: "negative space",
    meaning: "主體周圍的空白，用來襯出主體。",
    meaning_en: "The empty area around the subject that frames it.",
    hints: ["要透氣", "不要塞滿", "太擁擠"],
  },
  {
    id: "visual/visual-hierarchy",
    category: "visual",
    zh: "視覺層次",
    en: "visual hierarchy",
    meaning: "靠大小、輕重、明暗安排，什麼先看、什麼後看。",
    meaning_en: "What is seen first, second and third, by size, weight and contrast.",
    hints: ["資訊太平", "分不出主次", "沒有層次"],
  },
  {
    id: "visual/texture",
    category: "visual",
    zh: "質感",
    en: "texture",
    meaning: "表面給人的材質感：顆粒、紙、玻璃、筆觸。",
    meaning_en: "The feel of a surface: grain, paper, glass, brushwork.",
    hints: ["看起來很廉價", "要有手作感", "太塑膠"],
  },
  {
    id: "visual/motion",
    category: "visual",
    zh: "動態",
    en: "motion",
    meaning: "畫面裡東西怎麼動：速度、緩急、方向、誰先動。",
    meaning_en: "How things move on screen: speed, easing, direction, what moves first.",
    hints: ["要有節奏感", "卡卡的", "很順"],
  },
  {
    id: "visual/film-language",
    category: "visual",
    zh: "鏡頭語言",
    en: "shot language",
    meaning: "用景別和角度說話：遠景、特寫、仰角、過肩。",
    meaning_en: "What shot size and angle say: wide, close-up, low angle, over the shoulder.",
    hints: ["要有臨場感", "像在旁邊看", "太死板"],
  },
  {
    id: "visual/editing-rhythm",
    category: "visual",
    zh: "剪輯節奏",
    en: "editing rhythm",
    meaning: "鏡頭的長短和順序，以及剪點落在拍子或台詞的哪裡。",
    meaning_en: "The length and order of the cuts, and where they land on the beat or the line.",
    hints: ["太拖", "要俐落", "剪得很碎"],
  },
];

export function termCategory(id: string): TermCategory | undefined {
  return TERM_CATEGORIES.find((c) => c.id === id);
}

export function bankTerm(id: string): BankTerm | undefined {
  return TERM_BANK.find((t) => t.id === id);
}

/** How a term is shown and named: the Traditional Chinese term first, the English name in parentheses. */
export function termText(term: { zh: string; en: string }): string {
  return `${term.zh} (${term.en})`;
}
