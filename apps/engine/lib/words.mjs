/**
 * Sorting by the words in a save, without an AI. The store extension always uses it; the engine does
 * when Ollama or its model is missing. It is instant, works on every computer and never invents
 * anything, but it only knows what the text says outright. What it isn't sure of stays unsorted.
 */

import { githubRepo, siteOf } from "./url.mjs";

/** Strong words settle it alone. Hints need company. Both match whole words, hashtags included. */
const WORDS = [
  ["RECIPE",
    "recipes?|ingredients?|tbsp|tsp|tablespoons?|teaspoons?|preheat|marinate|\\d+ ?g (?:of )?protein|high ?protein (?:meal|breakfast|lunch|dinner|snack)s?|meal ?prep|air ?fryer|street ?food|(?:chicken|egg|lamb|paneer|veg) (?:curry|sandwich|wraps?|masala)",
    "protein|calories|carbs|salt|pepper|garlic|onions?|chilli|paneer|chicken|tofu|yogurt|coriander|butter|flour|sugar|oven|bake|baked|baking|simmer|chopped|sauce|dough|soup|salad|breakfast|dinner|lunch|snack|cook|cooking|foodie|delicious|tasty|chocolate|coffee|cocktails?|whiske?ys?|matcha|eggs?|curry|masala|rice|cheese|sandwich|pancakes?|spicy|flavou?rs?|crispy|omelet(?:te)?|taste|food|meals?"],
  ["WORKOUT",
    "workouts?|dumbbells?|barbells?|gym(?:motivation|tips|girl|rat)?|glutes?|hamstrings?|triceps?|biceps?|pull ?ups?|push ?ups?|squats?|deadlifts?|pilates|\\d+ sets|\\d+ ?x ?\\d+ reps|reps|calisthenics|hypertrophy|mobility|posture|stretching|exercises|belly fat|superman plank|planks?|pec deck",
    "exercise|muscles?|chest|incline|cable|bench|stretch(?:es|ing)?|yoga|cardio|strength|training|fitness|hips?|knees?|shoulders?|core|abs|run(?:ning|ners?)|marathon|warm ?up|grip|physique|wellness|pain|feet|flexibility|back pain|push|pull|legs?"],
  ["JOB",
    "we(?:'|’)?re hiring|we are hiring|is hiring|now hiring|hiring|internships?|fellowships?|job (?:opening|alert|opportunity|description)s?|vacanc(?:y|ies)|open call|apply (?:by|before|now|here|at)|applications? (?:open|close|are open|deadline)|scholarships?|grants?|stipend|send your (?:cv|resume|portfolio)|work ?from ?home|side ?hustles?|resumes",
    "jobs?|remote|salary|resume|cv|portfolio|deadline|roles?|candidates?|full ?time|part ?time|intern|residency|eligibility|recruiters?|career|freelanc(?:e|er|ing)|interviews?|employers"],
  ["REPO",
    "github|open ?source|npm install|pip install|git clone|repositor(?:y|ies)|repos?",
    "library|developers?|framework|python|javascript|typescript|rust|cli|self ?hosted|mit licen[sc]e|stars"],
  ["HOOK",
    "hooks?|captions? ideas?|content (?:ideas?|creation|creators?|strategy|calendar)|reels? ideas?|video ideas?|scripts?|storytelling|b ?roll|scroll ?stopping|grow on (?:instagram|tiktok|youtube)|filmmaking|cinematography|social media (?:marketing|growth|tips|strategy)|(?:short|long)[ -]form content|creator tips|posting every ?day|types of content|content you should post|(?:million|\\d+[km]?) views|increase (?:your|ur) reach|meta ?ads|ad ?strategy|personal brand",
    "creators?|content|audience|followers|engagement|reels?|film|shots?|cinematic|filming|views|algorithm|niche|copywriting|script|marketing|marketing|brand|reach|posting|social media|ads?|storyteller|lighting|videos?"],
  ["TOOL",
    "ai tools?|chatgpt|claude|midjourney|gemini|prompts?|after ?effects|premiere(?: ?pro)?|davinci|photoshop|figma|canva|capcut|notion|blender|lightroom|plugins?|websites? (?:you|that|for)|tutorials?|shortcuts?|presets?|ai agents?|automations?|n8n|sound effects|motion ?graphics|notebook ?lm|claude ?code|free repos|search console",
    "workflow|tools?|software|app|apps|edit|editing|design|template|templates|paste|setup|ai|free|extension|colou?r grad(?:e|ing)|motion|tech|website|step by step|powerpoint|coding|code|sounds?|effects?|google|programming|models?"],
  ["BOOK",
    "books?(?:tok|stagram)?|bookrecommendations|novels?|paperback|to ?be ?read|tbr|reading list|author of|must ?reads?",
    "read|reading|chapters?|author|fiction|memoir|pages|library"],
  ["MOVIE",
    "movies?|films? (?:to|you|that|about|of)|movie ?night|letterboxd|directed by|filmtok|cinephile|documentar(?:y|ies)",
    "film|films|cinema|director|watch|actor|actress|scene|trailer|oscars?|netflix"],
  ["SHOW",
    "tv (?:shows?|series)|web ?series|k ?dramas?|season \\d+|episodes?|sitcoms?|anime",
    "series|show|watch|netflix|prime video|hotstar|binge|hbo"],
  ["TRAVEL",
    "itinerar(?:y|ies)|travel(?:tips|guide|gram|ling|ing)?|places to (?:visit|stay|eat|go|see)|hidden gems?|things to do in|weekend getaway|hostels?|airbnb|solo ?trip|road ?trip|day \\d+:|cafes? in|tourist|min(?:utes)? away from|worth visiting|places? (?:to|you) (?:visit|must)",
    "trip|flights?|hotels?|beach|mountains?|city|visa|explore|island|trek|trekking|hike|hiking|sunset|stay|vacation|restaurants?|cafe|visit|paris|london|new york|nyc|tokyo|bali|italy|mexico|thailand|europe|cabin|street|local|spots?|📍"],
  ["PRODUCT",
    "link in bio to (?:shop|buy)|shop (?:now|the)|buy (?:now|it|here)|skin ?care|serum|sunscreen|moisturi[sz]er|amazon (?:finds?|must ?haves?)|unboxing|now available|pre ?order|free shipping|limited edition|gadgets?|available (?:online|now)|\\d+% off|(?:new|latest) (?:drop|collection|arrivals?)|limited time|for sale|order (?:now|yours|via|on)|(?:dm|message) (?:us |me )?(?:to|for) order|gift guide|₹ ?\\d+|sizes? [smlx\\d]+",
    "price|clothing ?brand|available|premium|piece|product|products|brand|order|discount|launch|sale|rs|₹ ?\\d+|\\$ ?\\d+|shop|buy|worth it|collection|drop|dropped|jackets?|shirts?|tees?|hoodies?|pants|jeans|sneakers|link in bio|offer|sizes?|pieces?|free|customers|deals?|whatsapp|fabric|haul"],
  ["AESTHETIC",
    "outfits?|ootd|fit ?check|lookbook|interiors?(?: ?design)?|home ?decor|colou?r palettes?|moodboards?|streetwear|nail (?:art|inspo)|hairstyles?|outfit ?inspo|room ?(?:decor|makeover)|pinterest(?: ?inspired)?|fashion tips|(?:how|ways) to style|thrift ?flip|maximalis[mt]|minimalis[mt]|brutalist|colou?r ways|mens ?fashion|graphic ?design(?:er)?s?|tattoos?",
    "aesthetic|style|styling|fashion|inspo|inspiration|vintage|decor|vibes?|wear|wearing|photography|art|poses?|makeup|architecture|typography|hoodie|sweater|sewing|colou?rs?|trend|trends|saree|drap(?:e|ing)|jackets?|shirts?|designs?|logo|suits?|wardrobe|clothing"],
  ["LIFE_ADVICE",
    "adhd|motivation(?:al)?|discipline|mindset|habits?|self ?(?:improvement|care|growth|love|worth)|life ?(?:lessons?|advice|hacks?)|mental ?health|productivity|procrastinat\\w+|anxiety|burn ?out|invest(?:ing|ment)|personal ?finance|therap(?:y|ist)|relationships?|healing|career advice|interview (?:tips|questions?)|affirmations?|quotes?|glow ?up|wealth|side income|startups?|entrepreneurs?(?:hip)?|dating (?:tips|advice)|small talk|how to make \\$[\\d,]+|productive|business (?:lessons?|advice|tips)",
    "life|brain|money|learn|focus|sleep|energy|goals?|success|advice|lessons?|yourself|mind|confidence|happiness|friends?|love|growth|time|steps?|business|founders?|journal(?:ing)?|dopamine|savings?|daily|remember|become|people|mistakes?|decisions?|dreams?|income|millionaires?|founder|students?|courses?|teach|reasons?|rich|feel|feels|hard|enough|truth|identity|patience|failure|career"],
  ["MUSIC",
    "(?:new|indie|live|metal|chill|house|phonk|trance|high) ?music|music ?(?:videos?|lovers?|production)|musicians?|playlists?|spotify|songs?|albums?|singers?|songwriters?|guitars?|guitarists?|rap|rapp(?:er|ers|ing)|hip ?hop|acoustic|re ?mix(?:es)?|mash ?ups?|djs?|concerts?|vocals?|edm|choreograph\\w*|danc(?:e|es|ers?|ing)|dance ?moves|beat ?box\\w*|flute ?box\\w*|streaming platforms|boom ?bap|duets?|lyrics?|sample ?this|what a banger|original (?:audio|song)",
    "music|bands?|tracks?|beats?|tour|sing|singing|sings|bpm|audio|sound up|headphones|single|studio|flute|piano|drums?|perform(?:ing|ance|ed)|out now|freestyle|🎧|🎶|🎵|🎤|🎸|🎹|🎻|dc ?: ?@|artists? ?: ?@"],
  ["NEWS",
    "(?:world|breaking|business|bad) ?news|news (?:analysis|report)|fox news|elections?|president|prime minister|pm modi|parliament|air ?strikes?|ukraine|gaza|israel|palestine|war|conflict zone|protest(?:s|ers?)?|trump|biden|modi|kejriwal|politics|political|politicians?|supreme court|foreign (?:minister|police)|cricket(?:reels)?|football|basketball|soccer|fifa|world cup|cwc ?\\d+|ipl|nba|nfl|ncaa\\w*|olympics|premier league|championships?|tiktok ban|ufos?|whistle ?blower",
    "news|government|ministers?|officials?|reportedly|according to|arrested|jail(?:ed)?|court|country|military|troops|attack(?:ed)?|killed|death|died|vote|voting|voted|racism|sexual abuse|economy|labou?r market|scientists?|nasa|astronauts?|galaxy|circulating|footage|controversy|backlash|outrage|ice|match|coach|teams?|players?|athletics|athletes?|tournament|league|win|india|pakistan|china|russian?|🏀|🏈|⚽|🏏"],
  ["PHOTO",
    "class of (?:20)?\\d\\d|graduat(?:es?|ion)|\\w*grads?|alumni|congrats|congratulations|happy (?:birthday|anniversary|thanksgiving|holidays|new year|weekend)|birthday|weddings?|engagement|engaged|bestfriends?\\w*|besties|fraternity|sorority|brotherhood|campus|college life|first day of (?:class(?:es)?|school|college)|photo dump|move ?in",
    "college|university|freshmen|seniors?|students|faculty|class|friends|family|mom|dad|summer|weekend|sunday|festival|celebrat(?:e|ion|ing)|memor(?:y|ies)|tradition|proud|thankful|counselors|camp|love you|missed|great turnout|having fun|📸"],
  ["FUNNY",
    "memes?|meme ?dump|\\w*memes\\w*|funny(?:videos?|memes?|clips?|reels?)?|jokes?|jokingly|comedy|comedians?|skits?|parody|satire|hilarious|pick ?up ?lines?|relatable|rizz(?:ler)?|unserious|quiz",
    "lol|lmao|rofl|humou?r|laugh(?:s|ing)?|crush|bro|unc|cringe|weird|insults?|make fun of|tag (?:your|a|that|this) (?:friend|person|one)|follow \\(us\\)|😂|🤣|💀|😭|🤪|😆|😹|🙈"],
];

/** Shops that post pictures without a word. Their name says enough. */
const SHOPS = /(?<![\p{L}\p{N}])(?:nike|adidas|puma|zara|shein|romwe|uniqlo|asos|h&m|ikea|sephora|etsy|amazon|apparel|clothing|streetwear|jewell?ery|stores?|shop)(?![\p{L}\p{N}])/iu;

/** The last thing to go by: people put these on what made them laugh, but also on recipes and job posts. */
const LAUGHING = /[😂🤣💀😆🤪😹]/u;

/** Hashtags are run together ("#mensfashiontips"), so these are looked for inside them. */
const TAGS = {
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
  LIFE_ADVICE: "adhd|quote|motivation|mindset|selfgrowth|selfimprov|selflove|mentalhealth|datingtips|lifeadvice|glowup|personalfinance",
};

/** Tags people add to reach more people. They say nothing about the post. */
const NOISE = /#(?:reels?|fyp|foryou|explore|viral|trending|instagram|insta|instagood|love)[\p{L}\p{N}_]{0,14}(?![\p{L}\p{N}_])/giu;

const SOME = 2;

const whole = (words) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, "giu");
const RULES = WORDS.map(([kind, strong, hints]) => ({ kind, strong: whole(strong), hints: whole(hints), tags: TAGS[kind] ? new RegExp(TAGS[kind], "giu") : null }));

const STRONG = 3;
const ENOUGH = 3;

const kinds = (pattern, text) =>
  new Set([...text.matchAll(pattern)].map((match) => match[0].toLowerCase())).size;

/** `words` may still have Instagram's own wrapping around it, or be nothing else.
 * @param {string} url @param {string} words @returns {string} */
export function kindOf(url, words) {
  if (githubRepo(url)) return "REPO";
  const by = photoBy(words);
  if (by) return SHOPS.test(by) ? "PRODUCT" : "PHOTO";
  words = plainText(words);
  // Posts often use look-alike letters for bold type ("𝐑𝐄𝐂𝐈𝐏𝐄"); this turns them back into plain ones.
  const text = words.slice(0, 2200).normalize("NFKC").replace(NOISE, " ");
  const start = text.slice(0, 160);
  const tags = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).join(" ");
  const scores = RULES.map(({ kind, strong, hints, tags: inTags }) => ({
    kind,
    // What a post opens with says more than its fortieth hashtag.
    score: kinds(strong, text) * STRONG + kinds(strong, start) * 2 + kinds(hints, text)
      + (inTags ? kinds(inTags, tags) * 2 : 0),
  })).sort((a, b) => b.score - a.score);
  const [best, second] = scores;
  if (best.score >= ENOUGH) {
    if (best.score > second.score) return best.kind;
    // A draw goes to the one that is named first in the post.
    const even = RULES.filter(({ kind }) => scores.some((one) => one.kind === kind && one.score === best.score));
    const at = ({ strong, hints }) => Math.min(...[strong, hints].map((words) => { const i = text.search(words); return i < 0 ? Infinity : i; }));
    return even.map((rule) => ({ kind: rule.kind, at: at(rule) })).sort((a, b) => a.at - b.at)[0].kind;
  }
  if (LAUGHING.test(text)) return "FUNNY";
  return best.score >= SOME && best.score > second.score ? best.kind : "UNCATEGORIZED";
}

/** Instagram describes a post without a caption itself: "Photo by Name on May 1, 2026. May be an image of ...". */
const DESCRIBED = /^(?:Photo|Video|Reel|Photos?(?: and videos?)?) (?:shared )?by (.{1,80}?) on [A-Z][a-z]+ \d{1,2}, \d{4}(?: tagging @[\w.]+(?:,? (?:and )?@[\w.]+)*)?[^.]*\.?\s*/;
/** And so does its public page: "Name on Instagram 12 likes, 3 comments - name on May 1, 2026". */
const COUNTED = /^(.{1,80}?) on Instagram:?\s+[\d.,KM]+ likes?, [\d.,KM]+ comments? - \S+ on [A-Z][a-z]+ \d{1,2}, \d{4}[:.]?\s*(?:By \S+$)?/;
/** A photo with a place and no date: "Photo by Name in Paris, France." */
const PLACED = /^Photo by (.{1,60}?) in \p{Lu}[^.\n]{1,80}\.?(?: with @[\w.]+)?$/u;

/** What the post itself says, without Instagram's own wrapping.
 * @param {string | null | undefined} caption @returns {string} */
export function plainText(caption) {
  const text = (caption ?? "").trim();
  if (COUNTED.test(text)) return text.replace(COUNTED, "").trim();
  if (!DESCRIBED.test(text)) return text;
  const rest = text.replace(DESCRIBED, "");
  const quoted = rest.match(/text that says ['"‘“](.+?)['"’”]\.?$/s)?.[1];
  return (quoted ?? rest.replace(/^May be (?:an? )?(?:image|graphic|art|illustration|meme|closeup|video|\w+ image) of /i, "")).trim();
}

/** Whose photo it is, when that is all Instagram says about it. Otherwise nothing.
 * @param {string | null | undefined} caption @returns {string} */
export function photoBy(caption) {
  const text = (caption ?? "").trim();
  if (PLACED.test(text)) return text.match(PLACED)[1];
  return plainText(text) ? "" : ((text.match(DESCRIBED) ?? text.match(COUNTED))?.[1] ?? "").trim();
}

const NOT_TITLE = /^[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D•·▪️➡→✨|*_~\-–—:.,"“”]+/u;

/** Lines that ask for something or only head a list. */
const NOT_A_LINE = /^(?:follow\b|ingredients\b.{0,12}$|save (?:this|for later)\b.{0,40}$|link in bio)/iu;

/** The first line that says something, cut at a word. A very short one ("We're hiring!") takes the next along.
 * @param {string} url @param {string} caption @param {string | null} account @returns {string} */
export function titleOf(url, caption, account) {
  const by = photoBy(caption);
  if (by) return `Photo by ${by}`;
  caption = plainText(caption);
  let title = "";
  // Invisible characters keep empty lines open on Instagram.
  for (const line of caption.replace(/[\u200B\u2060-\u2064\uFEFF]/g, "").split(/\n|(?<=[.!?]) (?=\p{Lu})/u)) {
    const words = line.replace(/(?<![\p{L}\p{N}])[#@][\p{L}\p{N}_.]+/gu, " ").replace(/(?:\s[.·•-]){2,}|\(\s*\)/g, " ").replace(NOT_TITLE, "").replace(/\s+/g, " ").trim();
    if ((words.match(/\p{L}/gu)?.length ?? 0) < 4) continue;
    if (NOT_A_LINE.test(words)) {
      if (title) break;
      continue;
    }
    title = title ? `${title} ${words}` : words;
    if ((title.match(/\p{L}/gu)?.length ?? 0) > 10) break;
  }
  if (title.length > 90) return `${title.slice(0, 88).replace(/\s+\S*$/, "")}…`;
  if (title) return title.replace(/[\s:,–—-]+$/u, "").replace(/(?<!\.)\.$/, "");
  const post = ["instagram.com", "x.com"].includes(siteOf(url));
  const what = !post ? "Page" : /\/reel\//.test(url) ? "Reel" : "Post";
  return account ? `${what} from @${account}` : `${what} from ${siteOf(url) || "the web"}`;
}
