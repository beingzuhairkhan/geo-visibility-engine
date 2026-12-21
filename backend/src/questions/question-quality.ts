const HAIR_TOPIC = /\b(?:hair|hair[\s-]*(?:fall|loss|growth)|hairfall|hairloss|scalp|shampoo|serum|rosemary|dandruff|alopecia|follicle)\b/i;
const GOOGLE_HOST = /^(?:[a-z0-9-]+\.)*google\.(?:com|[a-z]{2,3}|(?:co|com)\.[a-z]{2})$/i;
const IRRELEVANT = /\b(?:my life|school life|relationship advice|career advice)\b/i;
const CONCEPTS: Record<string, RegExp> = {
  hairLoss: /\b(?:hair[\s-]*(?:fall|loss|shedding)|hairfall|hairloss|fall|falling|loss|losing|shedding|shed|thinning|thin|bald(?:ing|ness)?|alopecia)\b/i,
  hairGrowth: /\b(?:hair[\s-]*growth|growth|grow|growing|regrowth|regrow)\b/i,
  shampoo: /\bshampoo\b/i,
  serum: /\bserum\b/i,
  oil: /\b(?:oil|rosemary)\b/i,
  scalp: /\bscalp\b/i,
  dandruff: /\bdandruff\b/i,
  breakage: /\bbreakage\b/i,
  routine: /\broutine\b/i,
  product: /\bproducts?\b/i,
};

function concepts(text: string) {
  return new Set(Object.entries(CONCEPTS).filter(([, pattern]) => pattern.test(text)).map(([concept]) => concept));
}

export function isValidHairQuestion(question: string) {
  const text = question.trim();
  return text.length >= 12
    && text.length <= 240
    && text.endsWith('?')
    && HAIR_TOPIC.test(text)
    && !IRRELEVANT.test(text)
    && !/\bstop hair growth\b/i.test(text)
    && concepts(text).size > 0;
}

export function isHairFallGrowthSignal(text: string) {
  const value = text.trim();
  if (!value || IRRELEVANT.test(value)) return false;
  const hairTopic = HAIR_TOPIC.test(value);
  const hairConcern = /\b(?:hair[\s-]*(?:fall|loss|growth)|hairfall|hairloss|scalp|shedding|thinning|bald(?:ing|ness)?|alopecia|rosemary|shampoo|serum|dandruff|breakage)\b/i.test(value);
  return hairTopic && hairConcern;
}

export function signalRejectionReason(text: string, sourceUrl?: string) {
  if (!isHairFallGrowthSignal(text)) return 'Not relevant to hair fall or hair growth';
  if (!sourceUrl || !discussionSourceUrls([sourceUrl]).length) return 'Not a direct Reddit or Quora discussion thread';
  if (/\b(?:clinic|transplant|surgeon)\b/i.test(`${text} ${sourceUrl}`)) return 'Clinic or transplant content is out of scope';
  return undefined;
}

export function normalizedQuestionForGrouping(question: string) {
  const normalized = question
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/\b(?:hair[\s-]*(?:fall|loss|shedding)|hairfall|hairloss)\b/g, 'hairloss')
    .replace(/\bhair[\s-]*growth\b|\bregrowth\b|\bregrow(?:ing)?\b/g, 'hairgrowth')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const ignored = new Set([
    'a', 'about', 'and', 'any', 'can', 'do', 'does', 'how', 'i', 'in', 'is', 'it',
    'me', 'my', 'of', 'should', 'that', 'the', 'there', 'to', 'what', 'which', 'are',
    'who', 'why', 'with', 'you', 'your', 'please', 'help', 'need', 'needed',
    'solution', 'solutions', 'tips', 'advice', 'severe', 'nonstop', 'excessive',
    'much', 'many', 'lot', 'stop', 'stopping', 'prevent', 'prevention', 'reduce',
    'reducing', 'control', 'controlling', 'manage', 'managing', 'promote',
    'promoting', 'improve', 'improving', 'work', 'works', 'best',
  ]);
  const aliases: Record<string, string> = { products: 'product', shampoos: 'shampoo', serums: 'serum', oils: 'oil' };
  const tokens = normalized.split(/\s+/)
    .map((token) => aliases[token] ?? token)
    .filter((token) => !ignored.has(token));
  if (tokens.includes('fall') || tokens.includes('loss')) tokens.push('hairloss');
  if (tokens.includes('growth') || tokens.includes('grow')) tokens.push('hairgrowth');
  return [...new Set(tokens)].sort().join(' ');
}

export function isQuestionSupportedBySignal(question: string, evidence: string) {
  if (!isValidHairQuestion(question) || !HAIR_TOPIC.test(evidence)) return false;
  const evidenceConcepts = concepts(evidence);
  return [...concepts(question)].some((concept) => evidenceConcepts.has(concept));
}

export function directSourceUrls(urls: string[]) {
  return [...new Set(urls.filter((source) => {
    try {
      const url = new URL(source);
      const host = url.hostname.toLowerCase();
      return url.protocol === 'https:'
        && !url.username
        && !url.password
        && !GOOGLE_HOST.test(host);
    } catch {
      return false;
    }
  }))];
}

export function discussionSourceUrls(urls: string[]) {
  return directSourceUrls(urls).filter((source) => {
    const url = new URL(source);
    const host = url.hostname.toLowerCase();
    const redditThread = (host === 'reddit.com' || host.endsWith('.reddit.com'))
      && /\/comments\/[^/]+/i.test(url.pathname);
    const redditShortLink = (host === 'redd.it' || host.endsWith('.redd.it'))
      && /^\/[^/]+\/?$/.test(url.pathname);
    const quoraQuestion = (host === 'quora.com' || host.endsWith('.quora.com'))
      && /^\/(?!topic\/|profile\/|user\/|space\/|spaces\/|search\/|unanswered\/)[^/]+/i.test(url.pathname);
    return redditThread || redditShortLink || quoraQuestion;
  });
}
