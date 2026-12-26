// src/web/frame.ts
if (top !== self)
  throw document.body.replaceChildren(), new Error("STASH does not open inside another page.");

// src/lib/place.ts
var placeOf = (save) => save.place ?? save.id, byPlace = (a, b) => placeOf(b) - placeOf(a) || b.id - a.id;

// src/lib/picks.ts
function thisWeek(now = /* @__PURE__ */ new Date()) {
  let days = Math.floor((now.getTime() - now.getTimezoneOffset() * 6e4) / 864e5);
  return Math.floor((days + 3) / 7);
}
function mix(id, week) {
  let n = Math.imul(id ^ 2654435769, 2246822507) ^ Math.imul(week, 3266489909);
  return n = Math.imul(n ^ n >>> 15, 739982445), (n ^ n >>> 13) >>> 0;
}
var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function postedAt(url) {
  let status = url.match(/^https:\/\/x\.com\/.*\/status\/(\d{16,20})/)?.[1];
  if (status) return Number(BigInt(status) >> 22n) + 1288834974657;
  let code = url.match(/^https:\/\/www\.instagram\.com\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]{11})(?:\/|$)/)?.[1];
  if (!code) return null;
  let id = 0n;
  for (let letter of code) id = id * 64n + BigInt(ALPHABET.indexOf(letter));
  return Number(id >> 23n) + 1314220021721;
}
var JOB_OPEN = 60 * 864e5, closed = (save, now) => save.category === "JOB" && now - (postedAt(save.url) ?? now) > JOB_OPEN, NOT_A_PICK = ["UNCATEGORIZED", "FUNNY", "NEWS", "PHOTO"];
function picksFrom(saves, week, now = Date.now()) {
  let ready = saves.filter((save) => save.status === "new" && !NOT_A_PICK.includes(save.category) && save.caption && !closed(save, now)).sort((a, b) => byPlace(b, a)), older = new Set(ready.slice(0, Math.floor(ready.length / 2)).map((save) => save.id)), mixed = [...ready].sort((a, b) => mix(a.id, week) - mix(b.id, week)), picks = [], take = (from) => {
    let chosen = from.find((save) => !picks.includes(save) && !picks.some((pick) => pick.category === save.category)) ?? from.find((save) => !picks.includes(save));
    chosen && picks.push(chosen);
  };
  for (take(mixed.filter((save) => older.has(save.id))); picks.length < Math.min(3, ready.length); ) take(mixed);
  return picks;
}

// ../engine/lib/url.mjs
var TRACKING = /^(utm_.+|fbclid|gclid|igsh|igshid|mc_cid|mc_eid|si|ref_src|ref_url)$/i, hostOf = (url) => url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
function parse(input) {
  try {
    let url = new URL(input);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}
function instagramCode(input) {
  let url = parse(input);
  return !url || hostOf(url) !== "instagram.com" ? null : url.pathname.match(/^\/(?:(?!share\/)[^/]+\/)?(?:p|reels?|tv)\/(?!audio\/)([^/]+)/)?.[1] ?? null;
}
function xPost(url) {
  return /^(x|twitter)\.com$/.test(hostOf(url)) ? url.pathname.match(/^\/(?:i\/web|[^/]+)\/status\/(\d+)/)?.[1] ?? null : null;
}
function normalizeUrl(input) {
  if (!input) return null;
  let code = instagramCode(input);
  if (code) return `https://www.instagram.com/p/${code}/`;
  let url = parse(input);
  if (!url) return null;
  let post = xPost(url);
  if (post) return `https://x.com/i/status/${post}`;
  for (let key of [...url.searchParams.keys()])
    TRACKING.test(key) && url.searchParams.delete(key);
  return /^#[!/]/.test(url.hash) || (url.hash = ""), url.href;
}
function siteOf(input) {
  let url = parse(input);
  return url ? hostOf(url) : "";
}
var NOT_OWNERS = /^(topics|features|orgs|search|settings|marketplace|sponsors|collections|trending|login|about|apps)$/i;
function githubRepo(input) {
  let url = parse(input);
  if (!url || hostOf(url) !== "github.com") return null;
  let [owner, name2] = url.pathname.split("/").filter(Boolean);
  return owner && name2 && !NOT_OWNERS.test(owner) ? `${owner}/${name2.replace(/\.git$/, "")}` : null;
}

// src/lib/copy.ts
var STATUSES = ["new", "done", "archived"], MAX_TEXT = 5e3, COLUMNS = ["Title", "Kind", "Status", "Link", "Text", "Account", "Added", "Sorted by"], FORMULA = /(^|[;,\t\r\n][ \t]*)(?=[=+\-@])/g, UNDO_FORMULA = /(^|[;,\t\r\n][ \t]*)'(?=[=+\-@])/g;
function toCsv(saves) {
  let cell = (value) => `"${value.replace(FORMULA, "$1'").replace(/"/g, '""')}"`, rows = saves.map(
    (save) => [save.title, save.category, save.status, save.url, save.caption, save.account ?? "", save.created_at, save.by]
  );
  return [COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join(`\r
`);
}
function fromCsv(file, kinds2) {
  let rows = [[]], cells = /"((?:[^"]|"")*)"(,|\r?\n|$)/gy, text = file.replace(/^\uFEFF/, "").trimEnd();
  for (let match = cells.exec(text); match && (rows.at(-1).push(match[1].replace(/""/g, '"').replace(UNDO_FORMULA, "$1")), !!match[2]); match = cells.exec(text))
    match[2] !== "," && rows.push([]);
  if (rows[0]?.join() !== COLUMNS.join()) throw new Error("This isn't a copy that STASH made.");
  return rows.slice(1).flatMap(([title = "", kind = "", status = "", link = "", caption = "", account = "", added = "", by]) => {
    let url = normalizeUrl(link);
    if (!url) return [];
    let at = new Date(added);
    return [{
      url,
      title: title.slice(0, 300),
      caption: caption.slice(0, MAX_TEXT),
      account: account.slice(0, 100) || null,
      category: kinds2.includes(kind) ? kind : "UNCATEGORIZED",
      status: STATUSES.find((known) => known === status) ?? "new",
      by: by === "person" ? "person" : "words",
      created_at: Number.isNaN(at.getTime()) ? (/* @__PURE__ */ new Date()).toISOString() : at.toISOString()
    }];
  });
}

// ../engine/lib/words.mjs
var WORDS = [
  [
    "RECIPE",
    "recipes?|ingredients?|tbsp|tsp|tablespoons?|teaspoons?|preheat|marinate|\\d+ ?g (?:of )?protein|high ?protein (?:meal|breakfast|lunch|dinner|snack)s?|meal ?prep|air ?fryer|street ?food|(?:chicken|egg|lamb|paneer|veg) (?:curry|sandwich|wraps?|masala)",
    "protein|calories|carbs|salt|pepper|garlic|onions?|chilli|paneer|chicken|tofu|yogurt|coriander|butter|flour|sugar|oven|bake|baked|baking|simmer|chopped|sauce|dough|soup|salad|breakfast|dinner|lunch|snack|cook|cooking|foodie|delicious|tasty|chocolate|coffee|cocktails?|whiske?ys?|matcha|eggs?|curry|masala|rice|cheese|sandwich|pancakes?|spicy|flavou?rs?|crispy|omelet(?:te)?|taste|food|meals?"
  ],
  [
    "WORKOUT",
    "workouts?|dumbbells?|barbells?|gym(?:motivation|tips|girl|rat)?|glutes?|hamstrings?|triceps?|biceps?|pull ?ups?|push ?ups?|squats?|deadlifts?|pilates|\\d+ sets|\\d+ ?x ?\\d+ reps|reps|calisthenics|hypertrophy|mobility|posture|stretching|exercises|belly fat|superman plank|planks?|pec deck",
    "exercise|muscles?|chest|incline|cable|bench|stretch(?:es|ing)?|yoga|cardio|strength|training|fitness|hips?|knees?|shoulders?|core|abs|run(?:ning|ners?)|marathon|warm ?up|grip|physique|wellness|pain|feet|flexibility|back pain|push|pull|legs?"
  ],
  [
    "JOB",
    "we(?:'|\u2019)?re hiring|we are hiring|is hiring|now hiring|hiring|internships?|fellowships?|job (?:opening|alert|opportunity|description)s?|vacanc(?:y|ies)|open call|apply (?:by|before|now|here|at)|applications? (?:open|close|are open|deadline)|scholarships?|grants?|stipend|send your (?:cv|resume|portfolio)|work ?from ?home|side ?hustles?|resumes",
    "jobs?|remote|salary|resume|cv|portfolio|deadline|roles?|candidates?|full ?time|part ?time|intern|residency|eligibility|recruiters?|career|freelanc(?:e|er|ing)|interviews?|employers"
  ],
  [
    "REPO",
    "github|open ?source|npm install|pip install|git clone|repositor(?:y|ies)|repos?",
    "library|developers?|framework|python|javascript|typescript|rust|cli|self ?hosted|mit licen[sc]e|stars"
  ],
  [
    "HOOK",
    "hooks?|captions? ideas?|content (?:ideas?|creation|creators?|strategy|calendar)|reels? ideas?|video ideas?|scripts?|storytelling|b ?roll|scroll ?stopping|grow on (?:instagram|tiktok|youtube)|filmmaking|cinematography|social media (?:marketing|growth|tips|strategy)|(?:short|long)[ -]form content|creator tips|posting every ?day|types of content|content you should post|(?:million|\\d+[km]?) views|increase (?:your|ur) reach|meta ?ads|ad ?strategy|personal brand",
    "creators?|content|audience|followers|engagement|reels?|film|shots?|cinematic|filming|views|algorithm|niche|copywriting|script|marketing|marketing|brand|reach|posting|social media|ads?|storyteller|lighting|videos?"
  ],
  [
    "TOOL",
    "ai tools?|chatgpt|claude|midjourney|gemini|prompts?|after ?effects|premiere(?: ?pro)?|davinci|photoshop|figma|canva|capcut|notion|blender|lightroom|plugins?|websites? (?:you|that|for)|tutorials?|shortcuts?|presets?|ai agents?|automations?|n8n|sound effects|motion ?graphics|notebook ?lm|claude ?code|free repos|search console",
    "workflow|tools?|software|app|apps|edit|editing|design|template|templates|paste|setup|ai|free|extension|colou?r grad(?:e|ing)|motion|tech|website|step by step|powerpoint|coding|code|sounds?|effects?|google|programming|models?"
  ],
  [
    "BOOK",
    "books?(?:tok|stagram)?|bookrecommendations|novels?|paperback|to ?be ?read|tbr|reading list|author of|must ?reads?",
    "read|reading|chapters?|author|fiction|memoir|pages|library"
  ],
  [
    "MOVIE",
    "movies?|films? (?:to|you|that|about|of)|movie ?night|letterboxd|directed by|filmtok|cinephile|documentar(?:y|ies)",
    "film|films|cinema|director|watch|actor|actress|scene|trailer|oscars?|netflix"
  ],
  [
    "SHOW",
    "tv (?:shows?|series)|web ?series|k ?dramas?|season \\d+|episodes?|sitcoms?|anime",
    "series|show|watch|netflix|prime video|hotstar|binge|hbo"
  ],
  [
    "TRAVEL",
    "itinerar(?:y|ies)|travel(?:tips|guide|gram|ling|ing)?|places to (?:visit|stay|eat|go|see)|hidden gems?|things to do in|weekend getaway|hostels?|airbnb|solo ?trip|road ?trip|day \\d+:|cafes? in|tourist|min(?:utes)? away from|worth visiting|places? (?:to|you) (?:visit|must)",
    "trip|flights?|hotels?|beach|mountains?|city|visa|explore|island|trek|trekking|hike|hiking|sunset|stay|vacation|restaurants?|cafe|visit|paris|london|new york|nyc|tokyo|bali|italy|mexico|thailand|europe|cabin|street|local|spots?|\u{1F4CD}"
  ],
  [
    "PRODUCT",
    "link in bio to (?:shop|buy)|shop (?:now|the)|buy (?:now|it|here)|skin ?care|serum|sunscreen|moisturi[sz]er|amazon (?:finds?|must ?haves?)|unboxing|now available|pre ?order|free shipping|limited edition|gadgets?|available (?:online|now)|\\d+% off|(?:new|latest) (?:drop|collection|arrivals?)|limited time|for sale|order (?:now|yours|via|on)|(?:dm|message) (?:us |me )?(?:to|for) order|gift guide|\u20B9 ?\\d+|sizes? [smlx\\d]+",
    "price|clothing ?brand|available|premium|piece|product|products|brand|order|discount|launch|sale|rs|\u20B9 ?\\d+|\\$ ?\\d+|shop|buy|worth it|collection|drop|dropped|jackets?|shirts?|tees?|hoodies?|pants|jeans|sneakers|link in bio|offer|sizes?|pieces?|free|customers|deals?|whatsapp|fabric|haul"
  ],
  [
    "AESTHETIC",
    "outfits?|ootd|fit ?check|lookbook|interiors?(?: ?design)?|home ?decor|colou?r palettes?|moodboards?|streetwear|nail (?:art|inspo)|hairstyles?|outfit ?inspo|room ?(?:decor|makeover)|pinterest(?: ?inspired)?|fashion tips|(?:how|ways) to style|thrift ?flip|maximalis[mt]|minimalis[mt]|brutalist|colou?r ways|mens ?fashion|graphic ?design(?:er)?s?|tattoos?",
    "aesthetic|style|styling|fashion|inspo|inspiration|vintage|decor|vibes?|wear|wearing|photography|art|poses?|makeup|architecture|typography|hoodie|sweater|sewing|colou?rs?|trend|trends|saree|drap(?:e|ing)|jackets?|shirts?|designs?|logo|suits?|wardrobe|clothing"
  ],
  [
    "LIFE_ADVICE",
    "adhd|motivation(?:al)?|discipline|mindset|habits?|self ?(?:improvement|care|growth|love|worth)|life ?(?:lessons?|advice|hacks?)|mental ?health|productivity|procrastinat\\w+|anxiety|burn ?out|invest(?:ing|ment)|personal ?finance|therap(?:y|ist)|relationships?|healing|career advice|interview (?:tips|questions?)|affirmations?|quotes?|glow ?up|wealth|side income|startups?|entrepreneurs?(?:hip)?|dating (?:tips|advice)|small talk|how to make \\$[\\d,]+|productive|business (?:lessons?|advice|tips)",
    "life|brain|money|learn|focus|sleep|energy|goals?|success|advice|lessons?|yourself|mind|confidence|happiness|friends?|love|growth|time|steps?|business|founders?|journal(?:ing)?|dopamine|savings?|daily|remember|become|people|mistakes?|decisions?|dreams?|income|millionaires?|founder|students?|courses?|teach|reasons?|rich|feel|feels|hard|enough|truth|identity|patience|failure|career"
  ],
  [
    "MUSIC",
    "(?:new|indie|live|metal|chill|house|phonk|trance|high) ?music|music ?(?:videos?|lovers?|production)|musicians?|playlists?|spotify|songs?|albums?|singers?|songwriters?|guitars?|guitarists?|rap|rapp(?:er|ers|ing)|hip ?hop|acoustic|re ?mix(?:es)?|mash ?ups?|djs?|concerts?|vocals?|edm|choreograph\\w*|danc(?:e|es|ers?|ing)|dance ?moves|beat ?box\\w*|flute ?box\\w*|streaming platforms|boom ?bap|duets?|lyrics?|sample ?this|what a banger|original (?:audio|song)",
    "music|bands?|tracks?|beats?|tour|sing|singing|sings|bpm|audio|sound up|headphones|single|studio|flute|piano|drums?|perform(?:ing|ance|ed)|out now|freestyle|\u{1F3A7}|\u{1F3B6}|\u{1F3B5}|\u{1F3A4}|\u{1F3B8}|\u{1F3B9}|\u{1F3BB}|dc ?: ?@|artists? ?: ?@"
  ],
  [
    "NEWS",
    "(?:world|breaking|business|bad) ?news|news (?:analysis|report)|fox news|elections?|president|prime minister|pm modi|parliament|air ?strikes?|ukraine|gaza|israel|palestine|war|conflict zone|protest(?:s|ers?)?|trump|biden|modi|kejriwal|politics|political|politicians?|supreme court|foreign (?:minister|police)|cricket(?:reels)?|football|basketball|soccer|fifa|world cup|cwc ?\\d+|ipl|nba|nfl|ncaa\\w*|olympics|premier league|championships?|tiktok ban|ufos?|whistle ?blower",
    "news|government|ministers?|officials?|reportedly|according to|arrested|jail(?:ed)?|court|country|military|troops|attack(?:ed)?|killed|death|died|vote|voting|voted|racism|sexual abuse|economy|labou?r market|scientists?|nasa|astronauts?|galaxy|circulating|footage|controversy|backlash|outrage|ice|match|coach|teams?|players?|athletics|athletes?|tournament|league|win|india|pakistan|china|russian?|\u{1F3C0}|\u{1F3C8}|\u26BD|\u{1F3CF}"
  ],
  [
    "PHOTO",
    "class of (?:20)?\\d\\d|graduat(?:es?|ion)|\\w*grads?|alumni|congrats|congratulations|happy (?:birthday|anniversary|thanksgiving|holidays|new year|weekend)|birthday|weddings?|engagement|engaged|bestfriends?\\w*|besties|fraternity|sorority|brotherhood|campus|college life|first day of (?:class(?:es)?|school|college)|photo dump|move ?in",
    "college|university|freshmen|seniors?|students|faculty|class|friends|family|mom|dad|summer|weekend|sunday|festival|celebrat(?:e|ion|ing)|memor(?:y|ies)|tradition|proud|thankful|counselors|camp|love you|missed|great turnout|having fun|\u{1F4F8}"
  ],
  [
    "FUNNY",
    "memes?|meme ?dump|\\w*memes\\w*|funny(?:videos?|memes?|clips?|reels?)?|jokes?|jokingly|comedy|comedians?|skits?|parody|satire|hilarious|pick ?up ?lines?|relatable|rizz(?:ler)?|unserious|quiz",
    "lol|lmao|rofl|humou?r|laugh(?:s|ing)?|crush|bro|unc|cringe|weird|insults?|make fun of|tag (?:your|a|that|this) (?:friend|person|one)|follow \\(us\\)|\u{1F602}|\u{1F923}|\u{1F480}|\u{1F62D}|\u{1F92A}|\u{1F606}|\u{1F639}|\u{1F648}"
  ]
], SHOPS = /(?<![\p{L}\p{N}])(?:nike|adidas|puma|zara|shein|romwe|uniqlo|asos|h&m|ikea|sephora|etsy|amazon|apparel|clothing|streetwear|jewell?ery|stores?|shop)(?![\p{L}\p{N}])/iu, LAUGHING = /[😂🤣💀😆🤪😹]/u, TAGS = {
  RECIPE: "recipe|foodie|cooking|baking|curry|masala|paneer|mealprep|breakfast|homemade",
  WORKOUT: "workout|fitness|exercise|kneepain|backpain|gymlife|yoga|pilates|calisthenic",
  JOB: "hiring|jobsearch|jobalert|internship|workfromhome|sidehustle",
  HOOK: "contentcreat|socialmedia|reelstips|marketing|storytell|videography|filmmak",
  TOOL: "aitool|chatgpt|claude|openai|motiongraphic|videoedit|photoshop|automation",
  BOOK: "bookclub|bookstagram|booktok|bookrec|reading",
  MOVIE: "movie|cinema|filmtok",
  TRAVEL: "travel|wanderlust|itinerar|tourism|flighthack",
  PRODUCT: "skincare|hairfall|haircare|unboxing|giftguide|musthave",
  AESTHETIC: "fashion|outfit|streetwear|decor|interior|thrift|maximalism|ootd|styling|menswear",
  LIFE_ADVICE: "adhd|quote|motivation|mindset|selfgrowth|selfimprov|selflove|mentalhealth|datingtips|lifeadvice|glowup|personalfinance"
}, NOISE = /#(?:reels?|fyp|foryou|explore|viral|trending|instagram|insta|instagood|love)[\p{L}\p{N}_]{0,14}(?![\p{L}\p{N}_])/giu, SOME = 2, whole = (words) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, "giu"), RULES = WORDS.map(([kind, strong, hints]) => ({ kind, strong: whole(strong), hints: whole(hints), tags: TAGS[kind] ? new RegExp(TAGS[kind], "giu") : null })), STRONG = 3, ENOUGH = 3, kinds = (pattern, text) => new Set([...text.matchAll(pattern)].map((match) => match[0].toLowerCase())).size;
function kindOf(url, words) {
  if (githubRepo(url)) return "REPO";
  let by = photoBy(words);
  if (by) return SHOPS.test(by) ? "PRODUCT" : "PHOTO";
  words = plainText(words);
  let text = words.slice(0, 2200).normalize("NFKC").replace(NOISE, " "), start = text.slice(0, 160), tags = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).join(" "), scores = RULES.map(({ kind, strong, hints, tags: inTags }) => ({
    kind,
    // What a post opens with says more than its fortieth hashtag.
    score: kinds(strong, text) * STRONG + kinds(strong, start) * 2 + kinds(hints, text) + (inTags ? kinds(inTags, tags) * 2 : 0)
  })).sort((a, b) => b.score - a.score), [best, second] = scores;
  if (best.score >= ENOUGH) {
    if (best.score > second.score) return best.kind;
    let even = RULES.filter(({ kind }) => scores.some((one) => one.kind === kind && one.score === best.score)), at = ({ strong, hints }) => Math.min(...[strong, hints].map((words2) => {
      let i = text.search(words2);
      return i < 0 ? 1 / 0 : i;
    }));
    return even.map((rule) => ({ kind: rule.kind, at: at(rule) })).sort((a, b) => a.at - b.at)[0].kind;
  }
  return LAUGHING.test(text) ? "FUNNY" : best.score >= SOME && best.score > second.score ? best.kind : "UNCATEGORIZED";
}
var DESCRIBED = /^(?:Photo|Video|Reel|Photos?(?: and videos?)?) (?:shared )?by (.{1,80}?) on [A-Z][a-z]+ \d{1,2}, \d{4}(?: tagging @[\w.]+(?:,? (?:and )?@[\w.]+)*)?[^.]*\.?\s*/, COUNTED = /^(.{1,80}?) on Instagram:?\s+[\d.,KM]+ likes?, [\d.,KM]+ comments? - \S+ on [A-Z][a-z]+ \d{1,2}, \d{4}[:.]?\s*(?:By \S+$)?/, PLACED = new RegExp("^Photo by (.{1,60}?) in \\p{Lu}[^.\\n]{1,80}\\.?(?: with @[\\w.]+)?$", "u");
function plainText(caption) {
  let text = (caption ?? "").trim();
  if (COUNTED.test(text)) return text.replace(COUNTED, "").trim();
  if (!DESCRIBED.test(text)) return text;
  let rest = text.replace(DESCRIBED, "");
  return (rest.match(/text that says ['"‘“](.+?)['"’”]\.?$/s)?.[1] ?? rest.replace(/^May be (?:an? )?(?:image|graphic|art|illustration|meme|closeup|video|\w+ image) of /i, "")).trim();
}
function photoBy(caption) {
  let text = (caption ?? "").trim();
  return PLACED.test(text) ? text.match(PLACED)[1] : plainText(text) ? "" : ((text.match(DESCRIBED) ?? text.match(COUNTED))?.[1] ?? "").trim();
}

// src/lib/rules.ts
var kindOf2 = (url, words) => kindOf(url, words);

// src/lib/shelf.ts
var wait = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result), request.onerror = () => reject(request.error);
}), opened = null;
function open2() {
  return opened ??= new Promise((resolve, reject) => {
    let request = indexedDB.open("stash", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("saves", { keyPath: "id", autoIncrement: !0 }).createIndex("url", "url", { unique: !0 }), request.result.createObjectStore("pictures", { keyPath: "url" });
    }, request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close(), opened = null;
      }, resolve(request.result);
    }, request.onerror = () => {
      opened = null, reject(request.error);
    };
  }), opened;
}
async function inStore(mode, work) {
  let transaction = (await open2()).transaction(["saves", "pictures"], mode), done = new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(), transaction.onabort = () => reject(transaction.error ?? new Error("The save could not be kept."));
  });
  done.catch(() => {
  });
  let result = await work(transaction.objectStore("saves"), transaction.objectStore("pictures"));
  return await done, result;
}
var everything = async () => (await inStore("readonly", (store) => wait(store.getAll()))).sort(byPlace);
async function sortAgain() {
  return inStore("readwrite", async (store) => {
    let moved = 0;
    for (let save of await wait(store.getAll())) {
      if (save.by !== "words" || save.category !== "UNCATEGORIZED" || !save.caption) continue;
      let category = kindOf2(save.url, save.caption);
      category !== "UNCATEGORIZED" && (await wait(store.put({ ...save, category })), moved += 1);
    }
    return moved;
  });
}
async function tally() {
  let all = await everything(), kinds2 = /* @__PURE__ */ new Map();
  for (let { category } of all) kinds2.set(category, (kinds2.get(category) ?? 0) + 1);
  return {
    total: all.length,
    used: all.filter((save) => save.status === "done").length,
    unused: all.filter((save) => save.status === "new" && save.category !== "UNCATEGORIZED").length,
    kinds: [...kinds2].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count)
  };
}
var withPictures = (saves) => inStore(
  "readonly",
  (_saves, pictures) => Promise.all(
    saves.map(async (save) => ({
      ...save,
      picture: (await wait(pictures.get(save.url)))?.data ?? null
    }))
  )
);
async function library({ category, q, status, limit }) {
  let all = await everything(), words = q.toLowerCase().split(/\s+/).filter(Boolean), found = all.filter((save) => {
    if (status === "ACTIVE" ? save.status === "archived" : save.status !== status) return !1;
    let text = `${save.title}
${save.caption}
${save.account ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  }), counts = /* @__PURE__ */ new Map();
  for (let save of found) counts.set(save.category, (counts.get(save.category) ?? 0) + 1);
  let shown = category === "ALL" ? found : found.filter((save) => save.category === category);
  return {
    kinds: [...counts].map(([kind, count]) => ({ category: kind, count })).sort((a, b) => +(a.category === "UNCATEGORIZED") - +(b.category === "UNCATEGORIZED") || b.count - a.count),
    items: await withPictures(shown.slice(0, limit)),
    total: shown.length,
    picks: await withPictures(picksFrom(all, thisWeek()))
  };
}
async function change(id, to) {
  await inStore("readwrite", async (store) => {
    let save = await wait(store.get(id));
    if (!save) throw new Error("That save is gone.");
    await wait(store.put({ ...save, ...to, by: to.category ? "person" : save.by }));
  });
}
async function erase() {
  (await open2()).close(), opened = null, await new Promise((resolve, reject) => {
    let request = indexedDB.deleteDatabase("stash");
    request.onsuccess = () => resolve(), request.onerror = () => reject(request.error);
  });
}
var asCsv = async () => toCsv(await everything());
async function bringBack(saves) {
  return inStore("readwrite", async (store) => {
    let added = 0;
    for (let save of [...saves].reverse())
      await wait(store.index("url").getKey(save.url)) || (await wait(store.add(save)), added += 1);
    return added;
  });
}

// src/lib/sites.ts
var SITE_IDS = ["instagram", "x"], SITES = {
  instagram: {
    name: "Instagram",
    list: "Saved",
    origin: "https://www.instagram.com/*",
    home: "https://www.instagram.com/"
  },
  x: {
    name: "X",
    list: "Bookmarks",
    origin: "https://x.com/*",
    home: "https://x.com/i/bookmarks"
  }
};
function allPostsPath(pathname) {
  let name2 = pathname.match(/^\/([\w.]+)\/saved(?:\/|$)/)?.[1];
  return name2 ? `/${name2}/saved/all-posts/` : null;
}
function accountName(site, name2) {
  return name2 && (site === "x" ? /^\w{1,15}$/ : /^[\w.]{1,30}$/).test(name2) ? name2.toLowerCase() : null;
}
var listOf = (site, who) => site === "instagram" && who ? `https://www.instagram.com/${who}/saved/all-posts/` : SITES[site].home;

// src/web/chrome.ts
var KEY = "stash", listeners = /* @__PURE__ */ new Set(), changed = () => listeners.forEach((listener) => listener({}, "local")), read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}, write = (patch) => {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })), changed();
};
addEventListener("storage", (event) => {
  event.key === KEY && changed();
});
async function sendMessage(message) {
  return message.type === "SEEN" && write({ seenWeek: thisWeek() }), message.type === "READ_ALL" && open(listOf(message.site, read().sites?.[message.site]?.who ?? null), "_blank", "noopener"), message.type === "ERASE" && (await erase(), localStorage.removeItem(KEY), changed()), { ok: !0 };
}
globalThis.stashChrome = {
  storage: {
    local: { get: async () => read(), set: async (patch) => write(patch) },
    onChanged: { addListener: (listener) => listeners.add(listener) }
  },
  runtime: { id: "web", sendMessage },
  tabs: { create: async ({ url }) => void open(url, "_blank", "noopener") }
};

// ../engine/public/labels.js
var INK = "#06282a", RED = "#d3222f", YELLOW = "#ffc31f", TEAL = "#00716a", BLUE = "#1f4fa8", PINK = "#f26a9b", GREEN = "#2f7d3b", ORANGE = "#f47b20", SKY = "#8fd3e8", KINDS = {
  RECIPE: { name: "Recipes", one: "Recipe", ground: YELLOW, accent: RED, art: '<path class="k" d="M24 45h52v5H24z"/><path class="a" d="M22 50h56c0 22-10 32-28 32S22 72 22 50z"/><path class="w" d="M31 56h6c0 8 2 13 6 17-8-2-12-8-12-17z"/><path class="k" d="M14 50h12v6H14zM74 50h12v6H74z"/><path class="w" d="M36 39c-6-7 5-10 0-18 9 6 1 11 6 18zM50 39c-6-7 5-10 0-18 9 6 1 11 6 18zM64 39c-6-7 5-10 0-18 9 6 1 11 6 18z"/>' },
  WORKOUT: { name: "Workouts", one: "Workout", ground: BLUE, accent: YELLOW, art: '<path class="k" d="M34 47c-8-28 40-28 32 0l-8-2c4-16-20-16-16 0z"/><circle class="a" cx="50" cy="60" r="23"/><path class="w" d="M34 56c2-7 7-11 13-12-4 4-7 8-8 13z"/><path class="k" d="M39 80h22v5H39z"/>' },
  BOOK: { name: "Books", one: "Book", ground: GREEN, accent: YELLOW, art: '<path class="a" d="M16 34h68v44H16z"/><path class="w" d="M20 29c12-4 23-3 30 4v41c-8-6-18-7-30-4zM80 29c-12-4-23-3-30 4v41c8-6 18-7 30-4z"/><path class="k" d="M26 38c7-2 13-1 18 2v3c-5-3-11-4-18-2zM26 48c7-2 13-1 18 2v3c-5-3-11-4-18-2zM74 38c-7-2-13-1-18 2v3c5-3 11-4 18-2zM74 48c-7-2-13-1-18 2v3c5-3 11-4 18-2z"/>' },
  MOVIE: { name: "Films", one: "Film", ground: RED, accent: SKY, art: '<circle class="a" cx="37" cy="32" r="14"/><circle class="a" cx="63" cy="35" r="11"/><circle class="k" cx="37" cy="32" r="5"/><circle class="k" cx="63" cy="35" r="4"/><path class="w" d="M22 46h46v28H22z"/><path class="k" d="M68 56l16-9v26l-16-9zM42 74h6l7 14h-6l-4-9-4 9h-6z"/><circle class="k" cx="33" cy="60" r="5"/>' },
  SHOW: { name: "Shows", one: "Show", ground: PINK, accent: BLUE, art: '<path class="k" d="M36 16l14 16 14-16 4 3-14 17h-8L32 19z"/><rect class="a" x="16" y="34" width="68" height="44" rx="7"/><rect class="w" x="22" y="40" width="42" height="32" rx="9"/><path class="k" d="M36 47l16 9-16 9z"/><circle class="w" cx="74" cy="47" r="4"/><circle class="w" cx="74" cy="59" r="4"/><path class="k" d="M26 78h8l-3 8h-7zM66 78h8l2 8h-7z"/>' },
  LIFE_ADVICE: { name: "Advice", one: "Advice", ground: TEAL, accent: ORANGE, art: '<path class="a" d="M24 22l14 8h24l14-8v36c0 17-10 27-26 27S24 75 24 58z"/><circle class="w" cx="38" cy="43" r="12"/><circle class="w" cx="62" cy="43" r="12"/><circle class="k" cx="39" cy="43" r="6"/><circle class="k" cx="61" cy="43" r="6"/><path class="k" d="M45 53h10l-5 9z"/><path class="w" d="M38 66l5 4 5-4 4 4 5-4 5 4c-2 7-7 10-12 10s-10-3-12-14z"/>' },
  HOOK: { name: "Hooks and ideas", one: "Hook", ground: SKY, accent: RED, art: '<path class="k" d="M58 12h6v42c0 26-38 26-38 2l12-10v10h-6c1 14 26 14 26-2z"/><circle class="k" cx="61" cy="14" r="6"/><circle class="w" cx="61" cy="14" r="2.500"/><path class="a" d="M44 72c10-13 28-13 38-2l9-8v22l-9-8c-10 11-28 9-38-4z"/><circle class="w" cx="54" cy="71" r="3"/><path class="w" d="M66 66c3 4 3 9 0 13 6-2 6-11 0-13z"/>' },
  TOOL: { name: "Tools and how-tos", one: "Tool", ground: ORANGE, accent: TEAL, art: '<path class="w" d="M28 16l27 40-7 6zM72 16L45 56l7 6z"/><circle class="a" cx="35" cy="73" r="14"/><circle class="a" cx="65" cy="73" r="14"/><circle class="g" cx="35" cy="73" r="7"/><circle class="g" cx="65" cy="73" r="7"/><path class="a" d="M43 64l7-9 7 9-7 6z"/><circle class="k" cx="50" cy="53" r="3"/>' },
  REPO: { name: "GitHub repos", one: "GitHub repo", ground: INK, accent: GREEN, art: '<path class="w" d="M46 86V62L30 48l4-5 12 10V30h8v29l12-10 4 5-16 14v18z"/><circle class="a" cx="50" cy="25" r="13"/><circle class="a" cx="27" cy="42" r="12"/><circle class="a" cx="74" cy="47" r="12"/><circle class="y" cx="50" cy="25" r="5"/><circle class="y" cx="27" cy="42" r="5"/><circle class="y" cx="74" cy="47" r="5"/><path class="w" d="M30 84h40v5H30z"/>' },
  JOB: { name: "Jobs", one: "Job", ground: RED, accent: YELLOW, art: '<path class="k" d="M36 34V22h28v12h-6v-6H42v6z"/><rect class="a" x="14" y="33" width="72" height="46" rx="4"/><path class="w" d="M14 51c22 11 50 11 72 0v6c-22 11-50 11-72 0z"/><rect class="k" x="43" y="52" width="14" height="13" rx="2"/>' },
  PRODUCT: { name: "Things to buy", one: "Thing to buy", ground: GREEN, accent: PINK, art: '<path class="k" d="M34 42V31c0-20 32-20 32 0v11h-6V31c0-12-20-12-20 0v11z"/><path class="a" d="M22 38h56l6 46H16z"/><path class="w" d="M50 74L36 61c-5-9 9-14 14-5 5-9 19-4 14 5z"/>' },
  TRAVEL: { name: "Places", one: "Place", ground: BLUE, accent: RED, art: '<path class="k" d="M48 12h4v54h-4z"/><path class="w" d="M46 18v42H18c14-10 23-24 28-42z"/><path class="a" d="M54 24c4 16 13 28 28 36H54z"/><path class="y" d="M14 65h72c-4 11-11 16-20 16H34c-9 0-16-5-20-16z"/><path class="w" d="M10 84c10-6 14 4 27 0s16-4 26 0 17 6 27 0v5H10z"/>' },
  AESTHETIC: { name: "Style and looks", one: "Look", ground: PINK, accent: RED, art: '<path class="k" d="M48 54h4v34h-4z"/><path class="t" d="M50 80c-4-14-15-16-26-14 4 13 14 18 26 14zM50 74c4-12 14-14 24-12-4 11-13 16-24 12z"/><path class="a" d="M50 14c9 0 12 9 9 15 7-2 15 3 14 11s-10 10-15 6c1 7-3 13-8 13s-9-6-8-13c-5 4-14 2-15-6s7-13 14-11c-3-6 0-15 9-15z"/><circle class="y" cx="50" cy="38" r="8"/>' },
  MUSIC: { name: "Music and dance", one: "Music", ground: RED, accent: SKY, art: '<path class="a" d="M20 30c20-14 42-16 60-10L58 46c-12-6-24-9-38-16z"/><path class="k" d="M54 40h7v24h-7z"/><rect class="w" x="22" y="66" width="56" height="16" rx="3"/><ellipse class="k" cx="50" cy="65" rx="25" ry="6"/><circle class="y" cx="50" cy="64" r="3"/><path class="k" d="M26 82h8v5h-8zM66 82h8v5h-8z"/>' },
  NEWS: { name: "News and sport", one: "News", ground: TEAL, accent: YELLOW, art: '<path class="a" d="M26 20h58v60H26z"/><path class="w" d="M16 28h58v54H22c-4 0-6-3-6-6z"/><path class="k" d="M23 36h44v9H23zM23 52h19v4H23zM23 60h19v4H23zM23 68h19v4H23z"/><path class="a" d="M47 52h20v20H47z"/>' },
  PHOTO: { name: "Photos and moments", one: "Photo", ground: GREEN, accent: ORANGE, art: '<path class="k" d="M36 24h28l5 12H31z"/><rect class="a" x="14" y="34" width="72" height="46" rx="6"/><path class="w" d="M14 46h72v8H14z"/><circle class="k" cx="50" cy="57" r="18"/><circle class="w" cx="50" cy="57" r="12"/><circle class="k" cx="50" cy="57" r="7"/><circle class="w" cx="47" cy="54" r="2.500"/><circle class="y" cx="76" cy="41" r="3.500"/>' },
  FUNNY: { name: "Funny", one: "Funny", ground: SKY, accent: YELLOW, art: '<circle class="a" cx="50" cy="52" r="33"/><path class="k" d="M27 46c2-10 14-10 16 0h-5c-1-4-5-4-6 0zM57 46c2-10 14-10 16 0h-5c-1-4-5-4-6 0z"/><path class="k" d="M27 54h46c0 14-10 24-23 24S27 68 27 54z"/><path class="w" d="M32 54h36v7H32z"/><path class="r" d="M37 73c6-8 20-8 26 0-8 7-18 7-26 0z"/>' },
  UNCATEGORIZED: { name: "Unsorted", one: "Unsorted", ground: "#b9d6cf", accent: TEAL, art: '<path class="a" d="M18 36l32-14 32 14v36L50 86 18 72z"/><path class="w" d="M18 36l32 14 32-14-32-14z"/><path class="k" d="M48 50h4v36h-4z"/>' },
  PENDING: { name: "Being sorted", one: "Being sorted", ground: "#b9d6cf", accent: RED, art: '<path class="w" d="M46 40h8v46h-8z"/><path class="a" d="M50 14c14 12 16 32 0 32s-14-20 0-32z"/><path class="y" d="M50 26c7 7 7 16 0 16s-7-9 0-16z"/>' }
}, BURNT = '<g transform="translate(50 50) rotate(52)"><path fill="#fff" d="M-5.500 45.500v-73q-2-4-2-10.500c0-17 15-17 15 0q0 6.500-2 10.500v73z"/><path fill="#c9a27a" d="M-3-22h6v65h-6z"/><path fill="#1d1614" d="M-3 2v-26q-2-3-2-10c0-14 10-14 10 0q0 7-2 10V-4z"/></g>';
function labelSvg(kind, used = !1) {
  let k = KINDS[kind] || KINDS.UNCATEGORIZED, css = { a: k.accent, w: "#fff", k: k.ground === INK ? "#fff" : INK, g: k.ground, y: YELLOW, t: TEAL, r: RED }, art = k.art.replace(/class="(\w)"/g, (_, c) => `fill="${css[c]}"`);
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path fill="${k.ground}" d="M0 0h100v100H0z"/><path fill="none" stroke="${k.ground === YELLOW || k.ground === SKY || k.ground === "#b9d6cf" ? INK : "#fff"}" stroke-width="1.500" d="M5 5h90v90H5z"/>${art}${used ? BURNT : ""}</svg>`;
}
function inkOn(kind) {
  return [YELLOW, SKY, PINK, ORANGE, "#b9d6cf"].includes((KINDS[kind] || KINDS.UNCATEGORIZED).ground) ? INK : "#fff";
}

// ../engine/public/shelf.js
var $ = (id) => document.getElementById(id), PAGE = 40;
function el(tag, props = {}, ...children) {
  let n = document.createElement(tag);
  for (let [k, v] of Object.entries(props))
    v == null || v === !1 || (k.startsWith("on") ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v === !0 ? "" : v));
  return n.append(...children.flat().filter((c) => c != null && c !== !1)), n;
}
var label = (kind, used) => {
  let n = el("i");
  return n.innerHTML = labelSvg(kind, used), n.firstChild;
}, web = (url) => /^https?:\/\//i.test(url || "") ? url : null, kindOf3 = (p) => KINDS[p.category] || KINDS.UNCATEGORIZED, name = (p) => p.title || p.caption.split(`
`)[0].slice(0, 90) || p.url || "Untitled save", toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer), $("toast").replaceChildren(el("span", {}, text), undo ? el("button", { type: "button", onclick: () => {
    $("toast").hidden = !0, undo();
  } }, "Undo") : ""), $("toast").hidden = !1, toastTimer = setTimeout(() => {
    $("toast").hidden = !0;
  }, 6e3);
}
function shelf({ source, words, onClosed = (_why) => {
}, onErased }) {
  let view = { category: "ALL", q: "", status: "ACTIVE" }, shown = PAGE, request = 0, last = "", timer;
  function close(why) {
    clearTimeout(timer), request += 1, last = "", document.querySelectorAll("dialog[open]").forEach((d) => d.close()), $("app").hidden = !0, $("closed").hidden = !1, onClosed(why);
  }
  let fail = (err) => err.closed ? close(err.message) : toast(err.message);
  async function change2(p, to, text, back) {
    try {
      await source.change(p.id, to), $("detail").close(), await load2(), toast(text, back && (() => change2(p, back, "Undone.")));
    } catch (err) {
      fail(err);
    }
  }
  let photo = (p) => /^data:image\/(webp|jpeg|png);base64,/.test(p.picture || "") ? el("img", { src: p.picture, alt: "" }) : null, art = (p, used) => {
    let seen = photo(p);
    return seen ? el("span", { class: "photo" }, seen, label(p.category, used)) : label(p.category, used);
  };
  function pick(p) {
    return el("li", {}, el(
      "button",
      { type: "button", "data-key": `s${p.id}`, style: `background:${kindOf3(p).ground};color:${inkOn(p.category)}`, onclick: () => detail(p) },
      art(p),
      el("span", { class: "says" }, el("strong", {}, name(p)), el("small", {}, p.next_step || kindOf3(p).one))
    ));
  }
  function row(p) {
    let waiting = p.category === "PENDING", says = p.summary || (p.caption.length > name(p).length + 5 ? p.caption : "");
    return el("li", {}, el(
      "button",
      { type: "button", "data-key": `p${p.id}`, onclick: () => detail(p) },
      art(p, p.status === "done"),
      el(
        "div",
        {},
        el("strong", {}, name(p)),
        waiting ? el("span", {}, "Being sorted") : says ? el("span", {}, says) : null,
        el("small", {}, [kindOf3(p).one, p.status === "done" && "used", p.status === "archived" && "put away"].filter(Boolean).join(", "))
      )
    ));
  }
  function draw(data) {
    let key = document.activeElement?.dataset?.key, total = data.kinds.reduce((n, k) => n + k.count, 0), chip = (kind, text, count) => el(
      "button",
      { type: "button", "data-key": `k${kind}`, "aria-pressed": String(view.category === kind), onclick: () => {
        view.category = kind, shown = PAGE, load2();
      } },
      kind === "ALL" ? null : label(kind),
      text,
      el("b", {}, String(count))
    ), left = $("kinds").scrollLeft;
    $("kinds").replaceChildren(chip("ALL", "All", total), ...data.kinds.map((k) => chip(k.category, KINDS[k.category].name, k.count))), $("kinds").scrollLeft = left, $("start").hidden = !data.picks.length, $("picks").replaceChildren(...data.picks.map(pick)), $("list").replaceChildren(...data.items.length ? data.items.map(row) : [el(
      "li",
      { class: "empty" },
      el("h3", {}, view.q ? `Nothing matches \u201C${view.q}\u201D` : "Nothing here yet"),
      el("p", {}, view.q ? "Try one word, such as an ingredient or a city." : words.empty)
    )]), $("more").hidden = data.items.length >= data.total, key && document.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: !0 });
  }
  async function load2() {
    let mine = ++request;
    clearTimeout(timer);
    let soon = 8e3;
    try {
      let data = await source.library({ ...view, limit: shown });
      if (mine !== request) return;
      $("app").hidden = !1, $("closed").hidden = !0;
      let now = JSON.stringify([data, view]);
      now !== last && (last = now, draw(data)), data.kinds.some((k) => k.category === "PENDING") && (soon = 1500);
    } catch (err) {
      if (mine !== request) return;
      if (err.closed || $("app").hidden) {
        close(err.message);
        return;
      }
      toast(err.message);
    }
    timer = setTimeout(() => document.hidden ? null : load2(), soon);
  }
  document.addEventListener("visibilitychange", () => {
    !document.hidden && !$("app").hidden && load2();
  });
  function detail(p) {
    let shut = el("button", { class: "icon", type: "button", "aria-label": "Close", onclick: () => $("detail").close() });
    shut.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    let move = el(
      "select",
      { id: "move", onchange: (e) => change2(p, { category: e.target.value }, `Moved to ${KINDS[e.target.value].name}.`, { category: p.category }) },
      Object.entries(KINDS).filter(([k]) => k !== "PENDING").map(([k, v]) => el("option", { value: k, selected: k === p.category }, v.name))
    ), used = p.status === "done", away = p.status === "archived";
    $("detail-body").replaceChildren(
      el("div", { class: "d-label", style: `background:${kindOf3(p).ground};color:${inkOn(p.category)}` }, label(p.category, used), el("div", {}, el("h2", { id: "detail-h" }, name(p)), el("p", {}, kindOf3(p).one)), shut),
      el(
        "div",
        { class: "d-body" },
        photo(p) ? el("div", { class: "d-photo" }, photo(p)) : null,
        p.next_step ? el("div", {}, el("h3", {}, "Start here"), el("p", { class: "step" }, p.next_step)) : null,
        p.caption ? el("div", {}, el("h3", {}, words.given), el("p", { class: "d-text", tabindex: "0" }, p.caption)) : null,
        words.where(p) ? el("p", { class: "where" }, words.where(p)) : null,
        el(
          "div",
          { class: "d-acts" },
          web(p.url) ? el("a", { class: "primary", href: p.url, target: "_blank", rel: "noopener noreferrer" }, words.open(p)) : null,
          el("button", { class: "quiet", type: "button", onclick: () => change2(p, { status: used ? "new" : "done" }, used ? "Back in your library." : "Marked as used.", { status: p.status }) }, used ? "Not used yet" : "I used this"),
          el("button", { class: "quiet", type: "button", onclick: () => change2(p, { status: away ? "new" : "archived" }, away ? "Back in your library." : "Put away.", { status: p.status }) }, away ? "Bring back" : "Put away")
        ),
        p.category === "PENDING" ? null : [el("label", { for: "move" }, "In the wrong place? Move it to"), move]
      )
    ), $("detail").showModal();
  }
  let typing;
  return $("search").addEventListener("input", () => {
    clearTimeout(typing), typing = setTimeout(() => {
      view.q = $("search").value.trim(), shown = PAGE, load2();
    }, 200);
  }), $("status").addEventListener("change", () => {
    view.status = $("status").value, shown = PAGE, load2();
  }), $("more").addEventListener("click", () => {
    shown += PAGE, load2();
  }), $("erase").addEventListener("click", () => {
    $("erase-error").textContent = "", $("erase-ask").showModal();
  }), $("erase-no").addEventListener("click", () => $("erase-ask").close()), $("erase-yes").addEventListener("click", async () => {
    try {
      await source.erase(), $("erase-ask").close(), onErased();
    } catch (err) {
      $("erase-error").textContent = err.message;
    }
  }), { load: load2, close };
}

// src/lib/card.ts
var W = 1200, H = 1200, SHORT = {
  TOOL: "tools",
  AESTHETIC: "looks",
  PRODUCT: "to buy",
  REPO: "repos",
  HOOK: "hooks",
  LIFE_ADVICE: "advice",
  MUSIC: "music",
  NEWS: "news",
  PHOTO: "photos"
}, INK2 = "#06282a", COLOURS = {
  red: { name: "Red", ground: "#c91f2c", line: "#ffc31f", text: "#fff" },
  yellow: { name: "Yellow", ground: "#ffc31f", line: "#a81723", text: INK2 },
  green: { name: "Green", ground: "#00645f", line: "#ffc31f", text: "#fff" },
  pink: { name: "Pink", ground: "#f78fb3", line: "#8c1220", text: INK2 }
}, HOME = "chaitoast.github.io/stash";
function labelPicture(kind, size) {
  let svg = labelSvg(kind).replace("<svg", `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"`), image = new Image();
  return image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`, image.decode().then(() => image);
}
async function drawCard(canvas, { total, used, kinds: kinds2 }, colour = "red") {
  let { ground, line: accent, text } = COLOURS[colour];
  await Promise.all([document.fonts.load("100px Shrikhand"), document.fonts.load('700 40px "Anek Latin"')]);
  let pictures = await Promise.all(kinds2.map(({ kind }) => labelPicture(kind, 400)));
  canvas.width = W, canvas.height = H;
  let pen = canvas.getContext("2d");
  pen.fillStyle = ground, pen.fillRect(0, 0, W, H), pen.strokeStyle = accent, pen.lineWidth = 8, pen.strokeRect(32, 32, W - 64, H - 64);
  let number = (n) => n.toLocaleString("en"), lines = [
    [`${number(total)} saved.`, text],
    [used ? `${number(used)} used.` : "None used yet.", accent]
  ], size = 190, wide = () => Math.max(...lines.map(([line]) => pen.measureText(line).width));
  do
    pen.font = `${size -= 4}px Shrikhand`;
  while (wide() > W - 176);
  pen.textBaseline = "alphabetic";
  let y = 96 + size * 0.86;
  for (let [line, colour2] of lines)
    pen.fillStyle = colour2, pen.fillText(line, 88, y), y += size * 1.02;
  let top2 = y - size * 0.6, bottom = H - 150, across = kinds2.length <= 3 ? Math.max(kinds2.length, 1) : kinds2.length <= 4 ? 2 : kinds2.length <= 6 ? 3 : 4, down = Math.max(1, Math.ceil(kinds2.length / across)), gap = 28, caption = 58, tile = Math.min((W - 176 - gap * (across - 1)) / across, (bottom - top2 - gap * (down - 1)) / down - caption), left = 88, spread = Math.min((W - 176 - tile * across) / Math.max(1, across - 1), tile * 0.6);
  kinds2.forEach(({ kind, count }, index) => {
    let x = left + index % across * (tile + spread), at = top2 + Math.floor(index / across) * (tile + caption + gap);
    pen.drawImage(pictures[index], x, at, tile, tile), pen.fillStyle = text, pen.font = '700 34px "Anek Latin"';
    let name2 = SHORT[kind] ?? (count === 1 ? KINDS[kind].one : KINDS[kind].name).toLowerCase();
    pen.fillText(`${number(count)} ${name2}`, x, at + tile + 42);
  }), pen.fillStyle = text, pen.font = '800 38px "Anek Latin"', pen.fillText("STASH", 88, H - 84);
  let after = 88 + pen.measureText("STASH").width + 18;
  pen.font = '600 34px "Anek Latin"', pen.fillText(HOME, after, H - 84), pen.textAlign = "right", pen.fillText("What did you save?", W - 88, H - 84), pen.textAlign = "left", canvas.setAttribute(
    "aria-label",
    `${lines.map(([line]) => line).join(" ")} ${kinds2.map(({ kind, count }) => `${KINDS[kind].name}: ${count}`).join(", ")}.`
  );
}
var saveCard = (canvas) => new Promise(
  (resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The picture could not be made.")), "image/png")
), copyCard = (canvas) => navigator.clipboard.write([new ClipboardItem({ "image/png": saveCard(canvas) })]);

// src/lib/constants.ts
var NEW_SITE = {
  on: !1,
  status: "off",
  complete: !1,
  checkedAt: null,
  added: 0,
  error: null,
  who: null
}, DEFAULT_STORAGE = {
  sites: { instagram: NEW_SITE, x: NEW_SITE },
  job: null,
  due: [],
  engineDown: !1,
  seenWeek: null,
  dashboardUrl: ""
};
var SIGNED_OUT_WAIT_MS = 720 * 60 * 1e3;
var PERSON_WAIT_MS = 600 * 1e3;

// src/lib/storage.ts
function whoFrom(old) {
  return !old || old.who || !old.listUrl ? old?.who ?? null : accountName("instagram", allPostsPath(new URL(old.listUrl).pathname)?.split("/")[1]);
}
async function getStorage() {
  let stored = await stashChrome.storage.local.get(null);
  return {
    ...DEFAULT_STORAGE,
    ...stored,
    sites: {
      instagram: { ...DEFAULT_STORAGE.sites.instagram, ...stored.sites?.instagram, who: whoFrom(stored.sites?.instagram) },
      x: { ...DEFAULT_STORAGE.sites.x, ...stored.sites?.x }
    }
  };
}
async function patchStorage(patch) {
  await stashChrome.storage.local.set(patch);
}
async function goToReader({ tabId }) {
  let tab = await stashChrome.tabs.update(tabId, { active: !0 }).catch(() => {
  });
  tab && await stashChrome.windows.update(tab.windowId, { focused: !0 }).catch(() => {
  });
}

// src/library.ts
var $2 = (id) => document.getElementById(id), SITE_NAMES = { "instagram.com": "Instagram", "x.com": "X" };
async function notice() {
  let { job, sites } = await getStorage();
  if (job?.mode === "all") {
    let { name: name2 } = SITES[job.site];
    return {
      says: job.waiting === "login" ? `Sign in to ${name2} in its tab. Reading starts by itself.` : job.waiting ? `Open your ${SITES[job.site].list} page in the ${name2} tab. Reading starts by itself.` : `Reading ${name2}: ${job.found} ${job.found === 1 ? "save" : "saves"} so far. It only goes on while the ${name2} tab is in front.`,
      button: `Go to the ${name2} tab`,
      press: () => goToReader(job)
    };
  }
  let half = SITE_IDS.find((id) => sites[id].on && sites[id].status === "unfinished");
  return half ? {
    says: `Not every ${SITES[half].name} save is here yet. Open your ${SITES[half].list} page and press the STASH button until it says Done.`,
    button: `Open ${SITES[half].name}`,
    press: () => stashChrome.runtime.sendMessage({ type: "READ_ALL", site: half })
  } : null;
}
var press = null;
async function showNotice() {
  let now = await notice();
  $2("reading").hidden = !now, press = now?.press ?? null, now && $2("reading-says").textContent !== now.says && ($2("reading-says").textContent = now.says), now && ($2("reading-do").textContent = now.button);
}
$2("reading-do").addEventListener("click", () => void press?.());
var again;
stashChrome.storage.onChanged.addListener((_changes, area) => {
  area === "local" && (showNotice(), clearTimeout(again), again = setTimeout(() => void load(), 1e3));
});
var SORTER = 2;
(await getStorage()).sortedWith !== SORTER && (await sortAgain(), await patchStorage({ sortedWith: SORTER }));
var anyOn = !1, { load } = shelf({
  source: {
    library: async (view) => {
      let [found, { sites }] = await Promise.all([library(view), getStorage()]);
      return anyOn = SITE_IDS.some((id) => sites[id].on), $2("share").hidden = !found.kinds.some((one) => one.category !== "UNCATEGORIZED"), { ...found, anyOn };
    },
    change: (id, to) => change(id, to),
    async erase() {
      let answer = await stashChrome.runtime.sendMessage({ type: "ERASE" });
      if (!answer?.ok) throw new Error(answer?.error ?? "That did not work. Try again.");
    }
  },
  words: {
    get empty() {
      return anyOn ? "Saves appear here as STASH reads them." : "Press the STASH button on your Instagram or X page, and your saves appear here.";
    },
    given: "What it says",
    open: (save) => SITE_NAMES[siteOf(save.url)] ? `Open on ${SITE_NAMES[siteOf(save.url)]}` : `Open ${siteOf(save.url)}`,
    where: (save) => save.caption ? "" : "This post came without any text. Open it to see what it is."
  },
  onClosed(why) {
    $2("closed-why").textContent = `${why} Restart the browser and try again.`;
  },
  onErased() {
    toast("Everything is deleted."), load();
  }
});
function download(file, name2) {
  let url = URL.createObjectURL(file), link = document.createElement("a");
  link.href = url, link.download = name2, link.click(), setTimeout(() => URL.revokeObjectURL(url), 1e4);
}
$2("copy").addEventListener("click", async () => {
  download(new Blob(["\uFEFF", await asCsv()], { type: "text/csv" }), "stash-library.csv");
});
$2("back").addEventListener("click", () => $2("back-file").click());
$2("back-file").addEventListener("change", async (event) => {
  let input = event.target, file = input.files?.[0];
  if (input.value = "", !!file)
    try {
      let added = await bringBack(fromCsv(await file.text(), Object.keys(KINDS)));
      toast(added ? `${added} ${added === 1 ? "save is" : "saves are"} back.` : "Everything in that copy is already here."), await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "That file could not be read.");
    }
});
var PRIVATE_FIRST = ["JOB", "LIFE_ADVICE"], hidden = new Set(PRIVATE_FIRST);
async function showCard() {
  let [numbers, { cardColour }] = await Promise.all([tally(), getStorage()]), colour = cardColour && cardColour in COLOURS ? cardColour : "red";
  $2("card-colours").hidden = !cardColour;
  let kinds2 = numbers.kinds.filter((one) => one.kind !== "UNCATEGORIZED");
  await drawCard($2("card"), {
    total: numbers.total,
    used: numbers.used,
    kinds: kinds2.filter((one) => !hidden.has(one.kind)).slice(0, 8)
  }, colour), $2("card-swatches").replaceChildren(
    ...Object.keys(COLOURS).map((id) => {
      let { name: name2, ground, line } = COLOURS[id], row = document.createElement("label"), dot = document.createElement("input");
      return dot.type = "radio", dot.name = "card-colour", dot.value = id, dot.checked = id === colour, dot.style.setProperty("--swatch", ground), dot.style.setProperty("--swatch-line", line), dot.addEventListener("change", async () => {
        await patchStorage({ cardColour: id }), await showCard(), $2("card-swatches").querySelector(`[value="${id}"]`)?.focus();
      }), row.append(dot, name2), row;
    })
  ), $2("card-kinds").replaceChildren(
    ...kinds2.map(({ kind }) => {
      let row = document.createElement("label"), box = document.createElement("input");
      return box.type = "checkbox", box.checked = !hidden.has(kind), box.addEventListener("change", () => {
        box.checked ? hidden.delete(kind) : hidden.add(kind), showCard().then(() => $2("card-kinds").querySelector(`[value="${kind}"]`)?.focus());
      }), box.value = kind, row.append(box, KINDS[kind].name), row;
    })
  );
}
async function made(what) {
  let first = !(await getStorage()).cardColour;
  first && await patchStorage({ cardColour: "red" }), await showCard(), $2("card-done").textContent = first ? `${what} Thank you for making one. Here are three more colours for it.` : what;
}
$2("share").addEventListener("click", async () => {
  $2("card-done").textContent = "", await showCard(), $2("card-ask").showModal();
});
$2("card-close").addEventListener("click", () => $2("card-ask").close());
var card = () => $2("card"), savePicture = async () => download(await saveCard(card()), "what-i-saved.png"), copyPicture = () => copyCard(card()).then(() => !0, () => !1);
$2("card-save").addEventListener("click", async () => {
  await savePicture(), await made("Saved in your Downloads. For Instagram, send it to your phone and add it to your story.");
});
$2("card-copy").addEventListener("click", async () => {
  await copyPicture() ? await made("Copied. Paste it into a post.") : $2("card-done").textContent = "Chrome didn't allow copying. Save the picture instead.";
});
$2("card-x").addEventListener("click", async () => {
  let copied = await copyPicture();
  copied || await savePicture(), await made(copied ? "The picture is copied. Paste it into the post on X." : "The picture is in your Downloads. Add it to the post on X.");
  let text = "I counted everything I've saved. What did you save?";
  await stashChrome.tabs.create({ url: `https://x.com/intent/post?${new URLSearchParams({ text, url: `https://${HOME}/chrome.html` })}` });
});
await showNotice();
await load();
stashChrome.runtime.sendMessage({ type: "SEEN" });

// src/web/add.ts
var $3 = (id) => document.getElementById(id), asked = location.hash === "#add";
async function show() {
  let [{ total }, { sites }] = await Promise.all([tally(), getStorage()]), fresh = !total && !sites.instagram.on && !sites.x.on;
  $3("add").hidden = !fresh && !asked, $3("app").classList.toggle("fresh", fresh);
}
$3("set-up").addEventListener("click", (event) => {
  event.preventDefault(), asked = $3("add").hidden || !asked, show().then(() => $3("add").hidden || $3("add").scrollIntoView());
});
$3("button").addEventListener("click", (event) => {
  event.preventDefault(), $3("button-says").textContent = "Don't click it here. Hold the mouse button down and drag it to the bookmarks bar.";
});
/Windows|Linux|CrOS/.test(navigator.userAgent) && ($3("bar-keys").textContent = "Ctrl + Shift + B");
(/Android|iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)) && document.body.classList.add("on-phone");
stashChrome.storage.onChanged.addListener(() => void show());
await show();
