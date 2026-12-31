import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { getEffectiveAiConfig } from './runtimeConfig';
import { findStructuredTopic, formatStructuredTopic } from './structuredKnowledge';

export interface KnowledgeResult {
  title: string;
  extract: string;
  source: 'wikipedia' | 'curated' | 'structured';
  url: string;
  structured?: string;
}

const CURATED_FACTS: Array<{ test: RegExp; title: string; extract: string; url: string }> = [
  {
    test: /father of (the )?(modern )?computer|who invented the computer/i,
    title: 'Charles Babbage & Alan Turing',
    extract:
      'Charles Babbage (1791–1871) is widely called the "father of the computer" for designing the Analytical Engine, the first general-purpose programmable mechanical computer. Alan Turing (1912–1954) is called the "father of modern computing" for formalizing computation with the Turing machine and laying the foundations of computer science and AI; John von Neumann designed the stored-program architecture used by modern computers.',
    url: 'https://en.wikipedia.org/wiki/Charles_Babbage',
  },
  {
    test: /father of (the )?internet/i,
    title: 'Vint Cerf & Bob Kahn',
    extract:
      'Vint Cerf and Bob Kahn are called the "fathers of the Internet" for designing TCP/IP in 1974, the protocol suite that lets networks interconnect into a single global network.',
    url: 'https://en.wikipedia.org/wiki/Vint_Cerf',
  },
  {
    test: /father of (the )?world wide web/i,
    title: 'Tim Berners-Lee',
    extract: 'Tim Berners-Lee invented the World Wide Web in 1989 at CERN, creating HTTP, HTML, and the first web browser/server.',
    url: 'https://en.wikipedia.org/wiki/Tim_Berners-Lee',
  },
  {
    test: /\b(ceo of google|who is the ceo of google)\b/i,
    title: 'Sundar Pichai',
    extract: 'Sundar Pichai is the CEO of Google and Alphabet Inc., appointed CEO of Google in August 2015 and CEO of Alphabet in December 2019.',
    url: 'https://en.wikipedia.org/wiki/Sundar_Pichai',
  },
  {
    test: /\b(ceo of amazon|who is the ceo of amazon)\b/i,
    title: 'Andy Jassy',
    extract: 'Andrew R. Jassy became CEO of Amazon in July 2021, succeeding Jeff Bezos; he previously led Amazon Web Services (AWS).',
    url: 'https://en.wikipedia.org/wiki/Andy_Jassy',
  },
  {
    test: /\b(ceo of microsoft)\b/i,
    title: 'Satya Nadella',
    extract: 'Satya Nadella has been CEO of Microsoft since February 2014, leading its cloud (Azure) and AI transformation.',
    url: 'https://en.wikipedia.org/wiki/Satya_Nadella',
  },
  {
    test: /\b(ceo of apple)\b/i,
    title: 'Tim Cook',
    extract: 'Tim Cook has been CEO of Apple since August 2011, succeeding Steve Jobs.',
    url: 'https://en.wikipedia.org/wiki/Tim_Cook',
  },
  {
    test: /\b(founder of chatgpt|who (created|made|founded) chatgpt|creator of chatgpt)\b/i,
    title: 'OpenAI — Sam Altman & team',
    extract: 'ChatGPT was created by OpenAI and launched on 30 November 2022. OpenAI was co-founded in 2015 by Sam Altman, Elon Musk, Greg Brockman, Ilya Sutskever, Wojciech Zaremba, and John Schulman; Sam Altman is CEO.',
    url: 'https://en.wikipedia.org/wiki/ChatGPT',
  },
  {
    test: /\b(founder of google|who founded google)\b/i,
    title: 'Larry Page & Sergey Brin',
    extract: 'Google was founded in September 1998 by Larry Page and Sergey Brin while PhD students at Stanford University.',
    url: 'https://en.wikipedia.org/wiki/Google',
  },
  {
    test: /father of (the )?python/i,
    title: 'Guido van Rossum',
    extract: 'Guido van Rossum created Python in 1991 and served as its Benevolent Dictator For Life (BDFL) until 2018.',
    url: 'https://en.wikipedia.org/wiki/Guido_van_Rossum',
  },
  {
    test: /father of (the )?java/i,
    title: 'James Gosling',
    extract: 'James Gosling created the Java programming language at Sun Microsystems in the early 1990s.',
    url: 'https://en.wikipedia.org/wiki/James_Gosling',
  },
  {
    test: /father of (the )?c programming|father of c\b|discovery of c language|who created c language/i,
    title: 'Dennis Ritchie',
    extract: 'Dennis Ritchie created the C programming language at Bell Labs in 1972 while developing the UNIX operating system with Ken Thompson.',
    url: 'https://en.wikipedia.org/wiki/Dennis_Ritchie',
  },
  {
    test: /father of (modern )?ai|father of artificial intelligence|birth of ai/i,
    title: 'Alan Turing',
    extract:
      'Alan Turing is widely regarded as the father of artificial intelligence. His 1950 paper "Computing Machinery and Intelligence" introduced the Imitation Game (Turing Test); the term "artificial intelligence" was coined by John McCarthy at the 1956 Dartmouth Workshop.',
    url: 'https://en.wikipedia.org/wiki/Alan_Turing',
  },
  {
    test: /who (discovered|invented) (the )?(light )?bulb/i,
    title: 'Incandescent light bulb',
    extract:
      'Thomas Edison developed the first commercially practical incandescent light bulb in 1879, though earlier inventors including Humphry Davy, Joseph Swan, and Nikola Tesla contributed to electric lighting technology.',
    url: 'https://en.wikipedia.org/wiki/Incandescent_light_bulb',
  },
  {
    test: /first indian captain (for|of|in) t20|first captain of india in t20/i,
    title: 'MS Dhoni',
    extract:
      'Mahendra Singh Dhoni was the first captain of the Indian national cricket team in T20 Internationals, leading India in the inaugural 2007 ICC World Twenty20, which India won.',
    url: 'https://en.wikipedia.org/wiki/MS_Dhoni',
  },
  {
    test: /chief minister of telangana|telangana chief minister/i,
    title: 'Revanth Reddy — Chief Minister of Telangana',
    extract:
      'Anumula Revanth Reddy is the Chief Minister of Telangana, sworn in on 7 December 2023 as the state\'s second chief minister after the 2023 Telangana Legislative Assembly election. He leads the Indian National Congress government in the state.',
    url: 'https://en.wikipedia.org/wiki/Revanth_Reddy',
  },
  {
    test: /capital (?:city )?of telangana|telangana capital/i,
    title: 'Hyderabad — Capital of Telangana',
    extract:
      'Hyderabad is the capital and largest city of the Indian state of Telangana, located on the Musi River on the Deccan Plateau. It was the capital of the former Andhra Pradesh until Telangana was formed in 2014.',
    url: 'https://en.wikipedia.org/wiki/Hyderabad',
  },
  {
    test: /\b(who is ram ?charan|ram ?charan)\b/i,
    title: 'Ram Charan — Indian actor and producer',
    extract:
      'Ram Charan (born 27 March 1985) is an Indian actor and film producer who works in Telugu cinema. He is the son of actor Chiranjeevi, won the National Film Award for Best Actor for RRR (2022), and also starred in Rangasthalam and Magadheera.',
    url: 'https://en.wikipedia.org/wiki/Ram_Charan',
  },
  {
    test: /president of india|who is the president of india/i,
    title: 'Droupadi Murmu — President of India',
    extract:
      'Droupadi Murmu is the 15th and current President of India, assuming office on 25 July 2022. She is the first person from a Scheduled Tribe community and the second woman to hold the office.',
    url: 'https://en.wikipedia.org/wiki/Droupadi_Murmu',
  },
  {
    test: /prime minister of india/i,
    title: 'Prime Minister of India',
    extract:
      'The Prime Minister of India is the head of government of India and leader of the Council of Ministers. Narendra Modi has served as Prime Minister since May 2014 (including 2024–2026 following the 2024 general election).',
    url: 'https://en.wikipedia.org/wiki/Prime_Minister_of_India',
  },
];

const ABBREVIATIONS: Record<string, string> = {
  ai: 'artificial intelligence',
  ml: 'machine learning',
  dl: 'deep learning',
  js: 'javascript',
  ts: 'typescript',
  db: 'database',
  ui: 'user interface',
  ux: 'user experience',
  api: 'application programming interface',
};

const STOP_WORDS = new Set([
  'who', 'what', 'which', 'when', 'where', 'why', 'how', 'is', 'are', 'was', 'were', 'the', 'a', 'an',
  'of', 'in', 'on', 'for', 'to', 'with', 'about', 'define', 'definition', 'tell', 'me', 'explain',
  'describe', 'first', 'discovered', 'invented', 'father', 'mother', 'created', 'give', 'list',
  'applications', 'advantages', 'disadvantages', 'uses', 'benefits', 'drawbacks', 'example', 'examples',
]);

function expandAbbreviations(text: string): string {
  return text.replace(/\b(ai|ml|dl|js|ts|db|ui|ux|api)\b/gi, (m) => ABBREVIATIONS[m.toLowerCase()] ?? m);
}

function cleanQuestion(prompt: string): string {
  return expandAbbreviations(
    prompt
      .replace(/^(?:please\s+)?(?:can you\s+)?(?:tell me\s+|explain\s+|what is\s+|what are\s+|who is\s+|who was\s+|define\s+|definition of\s+|meaning of\s+|describe\s+|about\s+)/i, '')
      .replace(/[?.!]+$/, '')
      .trim(),
  );
}

export function contentTokens(text: string): string[] {
  return expandAbbreviations(text.toLowerCase())
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

/** Reject mismatched Wikipedia hits like "Monty Python" for "Python programming". */
function isRelevantTitle(title: string, prompt: string): boolean {
  const t = title.toLowerCase();
  const p = expandAbbreviations(prompt.toLowerCase());
  const tokens = contentTokens(p);
  if (tokens.length === 0) return false;

  // Programming/tech intent must not resolve to entertainment/history entities.
  if (/\b(programming|python|code|library|framework|software|computer|tensor|keras|algorithm)\b/.test(p)) {
    if (/\b(monty|comedy|troupe|film|series|band|album)\b/.test(t)) return false;
  }
  // Multi-word person names: require strong overlap (avoids "Karne Siddhartha" -> film).
  const overlap = tokens.filter((tok) => t.includes(tok)).length;
  if (tokens.length >= 2 && overlap < Math.min(2, tokens.length)) return false;
  if (tokens.length === 1 && !t.includes(tokens[0])) return false;
  return true;
}

function formatWikipediaStructured(title: string, plainText: string, url: string): KnowledgeResult {
  const sections = plainText.split(/^==+\s*([^=]+?)\s*==+\s*$/m);
  const heading = sections[0].trim();
  const getSection = (name: RegExp): string[] => {
    for (let i = 1; i < sections.length - 1; i += 2) {
      if (name.test(sections[i])) {
        return sections[i + 1]
          .split(/\n+/)
          .map((s) => s.trim().replace(/^[\*;:]\s*/, ''))
          .filter((s) => s.length > 25)
          .slice(0, 5);
      }
    }
    return [];
  };
  const sentences = heading
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
  const applications = getSection(/applic|uses?|industr|fields?|example/i);
  const advantages = getSection(/advantag|benefit|strength|pros/i);
  const disadvantages = getSection(/disadvantag|limitation|drawback|criticism|risk|cons/i);

  const parts: string[] = [`**${title}**`, '', ...sentences.slice(0, 3)];
  if (applications.length) parts.push('', '**Applications / Uses**', ...applications.map((a) => `• ${a.slice(0, 260)}`));
  if (advantages.length) parts.push('', '**Advantages**', ...advantages.map((a) => `• ${a.slice(0, 260)}`));
  if (disadvantages.length) parts.push('', '**Disadvantages / Limitations**', ...disadvantages.map((a) => `• ${a.slice(0, 260)}`));
  if (!applications.length && sentences.length > 3) {
    parts.push('', '**Key points**', ...sentences.slice(3, 7).map((s) => `• ${s.slice(0, 260)}`));
  }
  parts.push('', `Source: [Wikipedia](${url})`);
  return {
    title,
    extract: heading.slice(0, 1600),
    source: 'wikipedia',
    url,
    structured: parts.join('\n'),
  };
}

export interface WebSearchHit {
  title: string;
  snippet: string;
  link: string;
}

/** Optional live web search (Serper-compatible) for current prices, news, and real-time RAG. */
export async function liveWebSearch(query: string): Promise<WebSearchHit[] | null> {
  const cfg = getEffectiveAiConfig();
  if (!cfg.searchApiUrl || !cfg.searchApiKey) return null;
  try {
    const res = await fetch(cfg.searchApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': cfg.searchApiKey },
      body: JSON.stringify({ q: query, num: 5 }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { organic?: Array<{ title?: string; snippet?: string; link?: string }> };
    return (data.organic ?? [])
      .filter((r) => r.title && r.snippet)
      .slice(0, 5)
      .map((r) => ({ title: r.title!, snippet: r.snippet!, link: r.link ?? '' }));
  } catch {
    return null;
  }
}

/** Free, no-key encyclopedic + structured lookup used for factual questions. */
export async function lookupKnowledge(prompt: string): Promise<KnowledgeResult | null> {
  if (env.AI_KNOWLEDGE_OFFLINE) return null;

  // 1. Curated precise facts first ("who/first/father/CEO/founder" must beat generic topic definitions)
  const curated = CURATED_FACTS.find((f) => f.test.test(prompt));
  if (curated) {
    return { title: curated.title, extract: curated.extract, source: 'curated', url: curated.url, structured: `**${curated.title}**\n${curated.extract}\n\nSource: [Reference](${curated.url})` };
  }

  // 2. Curated structured topic (beginner-friendly Applications / Advantages / Disadvantages / Uses)
  const topic = findStructuredTopic(prompt);
  if (topic) {
    return {
      title: topic.title,
      extract: topic.definition,
      source: 'structured',
      url: 'https://en.wikipedia.org/wiki/Special:Search?search=' + encodeURIComponent(topic.title),
      structured: formatStructuredTopic(topic),
    };
  }

  // Wikipedia is historical/encyclopedic — never use it for live prices, news, or "today" queries.
  if (/\b(current|today|right now|latest|live|price of|cost of|rate of|stock price|weather|news|2026)\b/i.test(prompt)) {
    return null;
  }

  const query = cleanQuestion(prompt);
  if (query.length < 2 || query.length > 140) return null;
  try {
    const headers = { 'User-Agent': 'TeamFlowAI/1.0 (project copilot)' };
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=4&format=json`;
    const res = await fetch(searchUrl, { headers, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { query?: { search?: Array<{ title: string }> } };
    const candidates = (data.query?.search ?? []).filter((s) => isRelevantTitle(s.title, prompt)).slice(0, 4);
    for (const candidate of candidates) {
      const title = candidate.title;
      const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
      const extractRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=12000&titles=${encodeURIComponent(title)}&format=json`,
        { headers, signal: AbortSignal.timeout(7000) },
      );
      if (!extractRes.ok) continue;
      const extractData = (await extractRes.json()) as {
        query?: { pages?: Record<string, { extract?: string }> };
      };
      const pages = extractData.query?.pages;
      const plainText = pages ? Object.values(pages)[0]?.extract : undefined;
      // Skip disambiguation / name pages ("given name and surname", "may refer to", "People with this name include").
      if (
        !plainText ||
        plainText.length < 120 ||
        /(?:may refer to|can (?:also )?refer to|given name and surname|people with this name include|for other uses)/i.test(
          plainText.slice(0, 600),
        )
      ) {
        continue;
      }
      return formatWikipediaStructured(title, plainText, pageUrl);
    }
    return null;
  } catch (error) {
    logger.debug({ error: (error as Error).message }, 'Wikipedia knowledge lookup unavailable');
    return null;
  }
}
