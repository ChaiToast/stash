// src/lib/place.ts
var placeOf = (save) => save.place ?? save.id;
var onTop = (highest) => highest + 1e5;
function inOrderOf(list) {
  let places = list.map(placeOf).sort((a, b) => b - a);
  for (let i = 1; i < places.length; i += 1) places[i] = Math.min(places[i], places[i - 1] - 1e-3);
  return list.map((save, i) => ({ save, place: places[i] })).filter(({ save, place }) => placeOf(save) !== place);
}

// src/lib/picks.ts
function thisWeek(now = /* @__PURE__ */ new Date()) {
  let days = Math.floor((now.getTime() - now.getTimezoneOffset() * 6e4) / 864e5);
  return Math.floor((days + 3) / 7);
}
var JOB_OPEN = 60 * 864e5;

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
  let [owner, name] = url.pathname.split("/").filter(Boolean);
  return owner && name && !NOT_OWNERS.test(owner) ? `${owner}/${name.replace(/\.git$/, "")}` : null;
}

// src/lib/copy.ts
var MAX_TEXT = 5e3;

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
  let text = words.slice(0, 2200).normalize("NFKC").replace(NOISE, " "), start2 = text.slice(0, 160), tags = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).join(" "), scores = RULES.map(({ kind, strong, hints, tags: inTags }) => ({
    kind,
    // What a post opens with says more than its fortieth hashtag.
    score: kinds(strong, text) * STRONG + kinds(strong, start2) * 2 + kinds(hints, text) + (inTags ? kinds(inTags, tags) * 2 : 0)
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
var NOT_TITLE = /^[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D•·▪️➡→✨|*_~\-–—:.,"“”]+/u, NOT_A_LINE = /^(?:follow\b|ingredients\b.{0,12}$|save (?:this|for later)\b.{0,40}$|link in bio)/iu;
function titleOf(url, caption, account) {
  let by = photoBy(caption);
  if (by) return `Photo by ${by}`;
  caption = plainText(caption);
  let title = "";
  for (let line of caption.replace(/[\u200B\u2060-\u2064\uFEFF]/g, "").split(new RegExp("\\n|(?<=[.!?]) (?=\\p{Lu})", "u"))) {
    let words = line.replace(/(?<![\p{L}\p{N}])[#@][\p{L}\p{N}_.]+/gu, " ").replace(/(?:\s[.·•-]){2,}|\(\s*\)/g, " ").replace(NOT_TITLE, "").replace(/\s+/g, " ").trim();
    if (!((words.match(new RegExp("\\p{L}", "gu"))?.length ?? 0) < 4)) {
      if (NOT_A_LINE.test(words)) {
        if (title) break;
        continue;
      }
      if (title = title ? `${title} ${words}` : words, (title.match(new RegExp("\\p{L}", "gu"))?.length ?? 0) > 10) break;
    }
  }
  if (title.length > 90) return `${title.slice(0, 88).replace(/\s+\S*$/, "")}\u2026`;
  if (title) return title.replace(/[\s:,–—-]+$/u, "").replace(/(?<!\.)\.$/, "");
  let what = ["instagram.com", "x.com"].includes(siteOf(url)) ? /\/reel\//.test(url) ? "Reel" : "Post" : "Page";
  return account ? `${what} from @${account}` : `${what} from ${siteOf(url) || "the web"}`;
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
async function add(posts, part) {
  return inStore("readwrite", async (store) => {
    let count = { inserted: 0, deduped: 0 }, find = (url) => wait(store.index("url").get(url)), start2 = part?.after && normalizeUrl(part.after), above = start2 ? await find(start2) : void 0, last = above ? placeOf(above) : null, next = async () => last === null ? onTop((await wait(store.getAll())).reduce((most, save) => Math.max(most, placeOf(save)), 0)) : last - 1;
    for (let post of posts) {
      let url = normalizeUrl(post.post_url);
      if (!url) continue;
      let written = post.caption?.slice(0, MAX_TEXT) ?? "", caption = plainText(written), byName = post.collection_name ? kindOf2(post.post_url, `${caption}
${post.collection_name}`) : "UNCATEGORIZED", sorted = {
        caption,
        category: byName === "UNCATEGORIZED" ? kindOf2(post.post_url, written) : byName,
        title: titleOf(post.post_url, written, post.account_name)
      }, known = await find(url);
      if (known) {
        count.deduped += 1, part && (last = placeOf(known));
        let better = known.by === "words" && known.category === "UNCATEGORIZED" && sorted.category !== "UNCATEGORIZED";
        !known.caption && (caption || photoBy(written) && better) && await wait(store.put({ ...known, ...sorted, category: known.by === "person" ? known.category : sorted.category }));
        continue;
      }
      count.inserted += 1, last = await next(), await wait(
        store.add({
          ...sorted,
          url,
          account: post.account_name,
          status: "new",
          by: "words",
          place: last,
          created_at: (/* @__PURE__ */ new Date()).toISOString()
        })
      );
    }
    return count;
  });
}
async function arrange(addresses) {
  await inStore("readwrite", async (store) => {
    let list = /* @__PURE__ */ new Map();
    for (let address of addresses) {
      let url = normalizeUrl(address), save = url ? await wait(store.index("url").get(url)) : void 0;
      save && list.set(save.id, save);
    }
    for (let { save, place } of inOrderOf([...list.values()])) await wait(store.put({ ...save, place }));
  });
}
var PICTURE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/, MAX_PICTURE = 12e4;
async function withoutPicture(addresses) {
  return inStore("readonly", async (_saves, pictures) => {
    let missing = [];
    for (let address of addresses.slice(0, 100)) {
      let url = normalizeUrl(address);
      url && !await wait(pictures.getKey(url)) && missing.push(address);
    }
    return missing;
  });
}
async function addPictures(found) {
  await inStore("readwrite", async (_saves, pictures) => {
    for (let { url: address, data } of found.slice(0, 100)) {
      let url = normalizeUrl(address);
      url && data.length <= MAX_PICTURE && PICTURE.test(data) && await wait(pictures.put({ url, data }));
    }
  });
}
async function prunePictures() {
  await inStore("readwrite", async (saves, pictures) => {
    for (let url of await wait(pictures.getAllKeys()))
      await wait(saves.index("url").getKey(url)) || await wait(pictures.delete(url));
  });
}
async function erase() {
  (await open2()).close(), opened = null, await new Promise((resolve, reject) => {
    let request = indexedDB.deleteDatabase("stash");
    request.onsuccess = () => resolve(), request.onerror = () => reject(request.error);
  });
}

// src/lib/sites.ts
var SITES = {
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
  let name = pathname.match(/^\/([\w.]+)\/saved(?:\/|$)/)?.[1];
  return name ? `/${name}/saved/all-posts/` : null;
}
function accountName(site, name) {
  return name && (site === "x" ? /^\w{1,15}$/ : /^[\w.]{1,30}$/).test(name) ? name.toLowerCase() : null;
}
var listOf = (site, who) => site === "instagram" && who ? `https://www.instagram.com/${who}/saved/all-posts/` : SITES[site].home;
function missedSome(result) {
  return result.inserted > 0 && result.deduped === 0;
}
function isPostOf(site, address) {
  try {
    let { origin, pathname } = new URL(address);
    return origin === new URL(SITES[site].home).origin && /\/(p|reel|status)\/[\w-]+/.test(pathname);
  } catch {
    return !1;
  }
}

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
async function patchSite(site, patch) {
  let { sites } = await getStorage();
  await patchStorage({ sites: { ...sites, [site]: { ...sites[site], ...patch } } });
}

// src/web/read.ts
var FROM = { "https://www.instagram.com": "instagram", "https://x.com": "x" }, $ = (id) => document.getElementById(id);
function say(title, text, { count = null, done = !1 } = {}) {
  $("title").textContent !== title && ($("title").textContent = title), $("says").textContent !== text && ($("says").textContent = text), $("count").textContent = count === null ? "" : count.toLocaleString("en"), $("count").hidden = count === null, $("see").hidden = !done;
}
function start(site, port) {
  let { name, list } = SITES[site], mode = "all", added = 0, over = !1, owner = null, end = async (title, text, state, more = {}) => {
    over = !0, state && await patchSite(site, { error: null, checkedAt: (/* @__PURE__ */ new Date()).toISOString(), added, ...state }), await prunePictures(), say(title, text, more);
  }, ask = async (how) => {
    mode = how;
    let { sites } = await getStorage();
    owner = sites[site].who, how === "all" && await patchSite(site, { status: "unfinished" }), port.postMessage({ read: { type: "READ", site, mode, who: owner, tried: [] } });
  }, isOwner = async (said) => {
    let who = accountName(site, said);
    return !who || owner && owner !== who ? (await other(who), !1) : (owner || await patchSite(site, { on: !0, who: owner = who }), !0);
  }, other = (who) => end("Nothing was read", who ? `@${who} is signed in to ${name}. This library belongs to another account.` : `STASH can't tell which ${name} account is signed in.`, null);
  async function take(message) {
    if (over) return { stop: !0 };
    switch (message.type) {
      case "PAGE_WANTS":
        return { value: await withoutPicture(message.urls) };
      case "PAGE_PICTURES":
        return await addPictures(message.pictures.filter((picture) => isPostOf(site, picture.url))), {};
      case "PAGE_PROGRESS":
        return message.paused ? say(`Go back to ${name}`, `Reading only goes on while the ${name} page is in sight.`, { count: message.found }) : say(`Reading ${name}`, `Keep the ${name} page in sight. 1,000 saves take about 4 minutes.`, { count: message.found }), {};
      case "PAGE_WAITING":
        return message.for === "login" ? say(`Sign in to ${name}`, "Then press the STASH button again.") : say(`Open your ${list} page`, `Go to your ${list} page on ${name}, then press the STASH button again.`), {};
      case "PAGE_GOES":
        return await end("One more press", `Your ${list} page is opening. When you see your posts, press the STASH button again.`, null), {};
      case "PAGE_OTHER":
        return await other(accountName(site, message.who)), { stop: !0 };
      case "PAGE_FOUND": {
        if (!await isOwner(message.who)) return { stop: !0 };
        let posts = message.posts.filter((post) => isPostOf(site, post.post_url));
        return added += (await add(posts, { after: message.above[0] ?? null })).inserted, { value: "yes" };
      }
      case "PAGE_READ": {
        if (!await isOwner(message.who)) return { stop: !0 };
        let { posts, above, order, stillLoading } = message;
        if (!order.length)
          return await end("No saves yet", `Your ${list} page on ${name} is empty.`, { status: "empty" }), {};
        let rest = posts.filter((post) => isPostOf(site, post.post_url)), last = await add(rest, mode === "all" ? { after: above[0] ?? null } : void 0);
        if (added += last.inserted, mode === "new" && missedSome({ inserted: added, deduped: last.deduped }))
          return setTimeout(() => void ask("all"), 0), {};
        let whole2 = mode === "all" && !stillLoading;
        whole2 && await arrange(order);
        let { sites } = await getStorage(), complete = sites[site].complete || whole2;
        return await end(
          complete ? "Done" : "Not finished",
          complete ? added ? `${added.toLocaleString("en")} new ${added === 1 ? "save is" : "saves are"} in your library.` : "There is nothing new. Your library is up to date." : `${name} stopped loading. Press the STASH button again to read the rest.`,
          { complete, status: complete ? "ok" : "unfinished" },
          { done: !0 }
        ), {};
      }
      default:
        return {};
    }
  }
  let turn = Promise.resolve();
  port.onmessage = ({ data }) => {
    turn = turn.then(() => take(data.message)).then(
      (answer) => port.postMessage({ id: data.id, answer }),
      async (error) => {
        port.postMessage({ id: data.id, answer: { stop: !0 } }), await end("That didn't work", error instanceof Error ? error.message : "The saves could not be kept.", null);
      }
    );
  }, say(`Reading ${name}`, `Looking for your ${list} page.`), getStorage().then(({ sites }) => ask(sites[site].complete ? "new" : "all"));
}
navigator.storage?.persist?.();
var opener = window.opener;
Number(location.hash.slice(1)) < 1 ? say("Get the new button", "This STASH button is out of date. Remove it from the bookmarks bar, then open STASH and drag the new one there.", { done: !0 }) : opener && top === self && (addEventListener("message", (event) => {
  let site = FROM[event.origin];
  event.source !== opener || event.data !== "stash-port" || !site || !event.ports[0] || start(site, event.ports[0]);
}), opener.postMessage("stash-ready", "*"));
