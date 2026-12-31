import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../config/logger';
import { prisma } from '../../db/prisma';
import { UPLOAD_DIR } from '../files/upload';
import { signAttachmentToken } from '../../utils/tokens';
import { getEffectiveAiConfig } from './runtimeConfig';

export interface AiDocumentDto {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  previewChars: number;
  createdAt: string;
}

export interface AiImageDto {
  id: string;
  prompt: string;
  style: string;
  provider: string;
  previewUrl: string;
  storageKey: string;
  createdAt: string;
}

/** Extracts readable text from uploaded documents (PDF, plain text, CSV, JSON, Markdown). */
export async function extractDocumentText(
  filePath: string,
  mimeType: string,
  filename: string,
): Promise<string> {
  try {
    if (mimeType === 'application/pdf') {
      // pdf-parse v2 API (class-based); v1's callable export is gone.
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: fs.readFileSync(filePath) });
      try {
        const parsed = await parser.getText();
        return (parsed.text || '').trim().slice(0, 60_000) || `[PDF "${filename}" contained no extractable text. It may be a scanned image.]`;
      } finally {
        await parser.destroy();
      }
    }
    if (mimeType.startsWith('image/')) {
      return `[Uploaded image "${filename}" (${mimeType}). Ask about the task/visual context or enable an OCR/vision-enabled AI key for visual analysis.]`;
    }
    return fs.readFileSync(filePath, 'utf8').trim().slice(0, 60_000);
  } catch {
    return `[Could not extract text from "${filename}".]`;
  }
}

export async function saveAiDocument(params: {
  projectId: string;
  uploaderId: string;
  file: { originalname: string; mimetype: string; size: number; filename: string };
}): Promise<AiDocumentDto> {
  const filePath = path.resolve(UPLOAD_DIR, params.file.filename);
  const textContent = await extractDocumentText(filePath, params.file.mimetype, params.file.originalname);
  const created = await prisma.aiDocument.create({
    data: {
      projectId: params.projectId,
      uploaderId: params.uploaderId,
      filename: params.file.originalname.slice(0, 200),
      mimeType: params.file.mimetype,
      sizeBytes: params.file.size,
      storageKey: params.file.filename,
      textContent,
    },
  });
  return {
    id: created.id,
    filename: created.filename,
    mimeType: created.mimeType,
    sizeBytes: created.sizeBytes,
    previewChars: created.textContent.length,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function getAiDocumentSummary(documentId: string, projectId: string) {
  const doc = await prisma.aiDocument.findFirst({ where: { id: documentId, projectId } });
  if (!doc) return null;
  return {
    filename: doc.filename,
    mimeType: doc.mimeType,
    textContent: doc.textContent,
  };
}

// ---------------------------------------------------------------------------
// Image generation: real provider (OpenAI Images API) + offline procedural SVG
// ---------------------------------------------------------------------------
interface Palette {
  skyTop: string;
  skyBottom: string;
  accent: string;
  glow: string;
  ground: string;
}

function hashString(input: string): number {
  return parseInt(createHash('sha256').update(input).digest('hex').slice(0, 8), 16);
}

function pickPalette(prompt: string, style: string): Palette {
  const p = prompt.toLowerCase();
  if (style === 'dark' || /night|space|galaxy|dark|cyber|neon|star/.test(p)) {
    return { skyTop: '#0f172a', skyBottom: '#312e81', accent: '#a78bfa', glow: '#38bdf8', ground: '#1e1b4b' };
  }
  if (/sunset|dusk|orange|warm|desert/.test(p)) {
    return { skyTop: '#7c3aed', skyBottom: '#fb923c', accent: '#fde047', glow: '#f97316', ground: '#4c1d95' };
  }
  if (/ocean|sea|water|beach|blue/.test(p)) {
    return { skyTop: '#0ea5e9', skyBottom: '#bae6fd', accent: '#38bdf8', glow: '#e0f2fe', ground: '#0369a1' };
  }
  if (/forest|green|nature|tree|mountain/.test(p)) {
    return { skyTop: '#134e4a', skyBottom: '#a7f3d0', accent: '#34d399', glow: '#fef08a', ground: '#064e3b' };
  }
  return { skyTop: '#4f46e5', skyBottom: '#c4b5fd', accent: '#f472b6', glow: '#fde68a', ground: '#312e81' };
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch] ?? ch,
  );
}

/** Subject-specific vector artwork for offline fallback (so a "car" prompt draws a car). */
function subjectShapes(p: string, pal: Palette): string[] {
  if (/\b(car|vehicle|auto|sedan|sports car)\b/.test(p)) {
    return [
      `<ellipse cx="400" cy="470" rx="250" ry="26" fill="#000" opacity="0.25"/>`,
      `<path d="M190 430 L230 350 Q250 320 300 315 L500 315 Q550 320 575 355 L615 405 L620 440 Q620 455 600 455 L205 455 Q185 455 190 430 Z" fill="${pal.accent}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>`,
      `<path d="M275 345 Q290 330 320 330 L475 330 Q505 330 520 350 L545 395 L255 395 Z" fill="#0f172a" opacity="0.85"/>`,
      `<circle cx="275" cy="452" r="38" fill="#1e293b" stroke="#e2e8f0" stroke-width="6"/><circle cx="275" cy="452" r="16" fill="#94a3b8"/>`,
      `<circle cx="540" cy="452" r="38" fill="#1e293b" stroke="#e2e8f0" stroke-width="6"/><circle cx="540" cy="452" r="16" fill="#94a3b8"/>`,
      `<rect x="592" y="390" width="32" height="14" rx="5" fill="${pal.glow}"/>`,
    ];
  }
  if (/\b(computer|laptop|pc|desktop|monitor|coding|code|program)\b/.test(p)) {
    return [
      `<rect x="220" y="190" width="360" height="240" rx="14" fill="#0f172a" stroke="${pal.accent}" stroke-width="6"/>`,
      `<rect x="240" y="210" width="320" height="195" rx="6" fill="#1e293b"/>`,
      `<rect x="260" y="232" width="120" height="10" rx="4" fill="${pal.glow}" opacity="0.9"/>`,
      `<rect x="260" y="258" width="220" height="8" rx="4" fill="${pal.accent}" opacity="0.7"/>`,
      `<rect x="260" y="280" width="180" height="8" rx="4" fill="#38bdf8" opacity="0.7"/>`,
      `<rect x="260" y="302" width="240" height="8" rx="4" fill="#a78bfa" opacity="0.6"/>`,
      `<path d="M180 445 L620 445 L580 470 L220 470 Z" fill="#334155" stroke="#94a3b8" stroke-width="2"/>`,
    ];
  }
  if (/\b(phone|mobile|smartphone|app)\b/.test(p)) {
    return [
      `<rect x="320" y="150" width="160" height="310" rx="24" fill="#0f172a" stroke="${pal.accent}" stroke-width="5"/>`,
      `<rect x="335" y="178" width="130" height="245" rx="8" fill="#1e293b"/>`,
      `<rect x="380" y="160" width="40" height="6" rx="3" fill="#64748b"/>`,
      `<circle cx="400" cy="300" r="34" fill="${pal.glow}" opacity="0.9"/>`,
    ];
  }
  if (/\b(ai|robot|artificial intelligence|brain|neural)\b/.test(p)) {
    const nodes = Array.from({ length: 8 }, (_, i) => {
      const x = 260 + i * 40; const y = 250 + ((i * 53) % 150);
      return `<circle cx="${x}" cy="${y}" r="10" fill="${pal.glow}"/>`;
    }).join('');
    const edges = Array.from({ length: 7 }, (_, i) => {
      const x1 = 260 + i * 40; const y1 = 250 + ((i * 53) % 150);
      const x2 = 300 + i * 40; const y2 = 250 + (((i + 1) * 53) % 150);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${pal.accent}" stroke-width="2" opacity="0.7"/>`;
    }).join('');
    return [`<circle cx="400" cy="300" r="145" fill="#0f172a" opacity="0.55"/>`, edges, nodes];
  }
  if (/\b(cat|dog|pet|animal)\b/.test(p)) {
    const isCat = /cat/.test(p);
    return [
      `<circle cx="400" cy="340" r="115" fill="${pal.glow}" opacity="0.9"/>`,
      isCat
        ? `<path d="M315 270 L330 200 L375 250 Z M485 270 L470 200 L425 250 Z" fill="${pal.glow}"/>`
        : `<ellipse cx="320" cy="285" rx="35" ry="55" fill="${pal.accent}"/><ellipse cx="480" cy="285" rx="35" ry="55" fill="${pal.accent}"/>`,
      `<circle cx="360" cy="325" r="10" fill="#0f172a"/><circle cx="440" cy="325" r="10" fill="#0f172a"/>`,
      `<path d="M385 370 Q400 385 415 370" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>`,
    ];
  }
  if (/\b(flower|garden|nature|tree)\b/.test(p)) {
    const petals = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      return `<ellipse cx="${400 + Math.cos(a) * 60}" cy="${310 + Math.sin(a) * 60}" rx="34" ry="52" fill="${pal.accent}" opacity="0.85" transform="rotate(${(i * 45)} ${400 + Math.cos(a) * 60} ${310 + Math.sin(a) * 60})"/>`;
    }).join('');
    return [`<line x1="400" y1="370" x2="400" y2="520" stroke="#34d399" stroke-width="12"/>`, petals, `<circle cx="400" cy="310" r="38" fill="${pal.glow}"/>`];
  }
  if (/\b(house|home|building|city)\b/.test(p)) {
    return [
      `<path d="M250 340 L400 220 L550 340 Z" fill="${pal.accent}"/>`,
      `<rect x="275" y="340" width="250" height="180" fill="${pal.ground}" stroke="#ffffff" stroke-opacity="0.25" stroke-width="3"/>`,
      `<rect x="375" y="410" width="50" height="110" fill="${pal.glow}"/>`,
      `<rect x="305" y="380" width="45" height="45" fill="${pal.glow}" opacity="0.8"/><rect x="450" y="380" width="45" height="45" fill="${pal.glow}" opacity="0.8"/>`,
    ];
  }
  return [];
}

/** Generates a deterministic, layered vector illustration from prompt keywords. */
function renderPromptArt(prompt: string, style: string): string {
  const p = prompt.toLowerCase();
  const seed = hashString(prompt + style);
  const pal = pickPalette(prompt, style);
  const caption = escapeXml(prompt.slice(0, 58));
  const shapes: string[] = [];

  // Sun / moon glow
  const cx = 220 + (seed % 340);
  shapes.push(`<circle cx="${cx}" cy="250" r="120" fill="${pal.glow}" opacity="0.16"/>`);
  shapes.push(`<circle cx="${cx}" cy="250" r="64" fill="${pal.glow}" opacity="0.9"/>`);

  if (/space|galaxy|star|planet|night/.test(p)) {
    for (let i = 0; i < 55; i++) {
      const x = (seed * (i + 3)) % 800;
      const y = (seed * (i + 7)) % 380;
      const r = 1 + ((seed + i) % 3);
      shapes.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.35 + ((i % 5) / 10)}"/>`);
    }
    shapes.push(`<ellipse cx="${cx + 130}" cy="210" rx="115" ry="28" fill="none" stroke="${pal.accent}" stroke-width="8" opacity="0.55" transform="rotate(-18 ${cx + 130} 210)"/>`);
  }

  if (/city|skyline|building|urban|tech|code|office|app/.test(p)) {
    for (let i = 0; i < 12; i++) {
      const x = i * 70 + (seed % 25);
      const h = 120 + ((seed >> i) % 220);
      shapes.push(`<rect x="${x}" y="${600 - h}" width="54" height="${h}" rx="6" fill="${pal.ground}" opacity="0.85"/>`);
      for (let w = 0; w < 4; w++) {
        shapes.push(`<rect x="${x + 10 + w * 10}" y="${620 - h + w * 25}" width="6" height="10" rx="2" fill="${pal.glow}" opacity="0.75"/>`);
      }
    }
  } else if (/ocean|sea|water|wave|beach/.test(p)) {
    shapes.push(`<path d="M0 470 Q 200 420 400 470 T 800 470 L800 600 L0 600 Z" fill="${pal.ground}" opacity="0.8"/>`);
    shapes.push(`<path d="M0 510 Q 200 460 400 510 T 800 510 L800 600 L0 600 Z" fill="${pal.accent}" opacity="0.45"/>`);
  } else {
    // Layered mountains / hills
    shapes.push(`<path d="M0 600 L0 430 L180 260 L360 440 L520 290 L800 500 L800 600 Z" fill="${pal.ground}" opacity="0.55"/>`);
    shapes.push(`<path d="M0 600 L0 500 L220 350 L430 510 L620 400 L800 530 L800 600 Z" fill="${pal.ground}" opacity="0.9"/>`);
  }

  if (/flower|spring|garden/.test(p)) {
    for (let i = 0; i < 8; i++) {
      const x = 70 + i * 95;
      const y = 520 + ((seed >> (i % 8)) % 50);
      shapes.push(`<circle cx="${x}" cy="${y}" r="14" fill="${pal.accent}" opacity="0.8"/>`);
      shapes.push(`<circle cx="${x}" cy="${y}" r="5" fill="${pal.glow}"/>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${pal.skyTop}"/>
      <stop offset="100%" stop-color="${pal.skyBottom}"/>
    </linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  ${shapes.join('\n  ')}
  ${subjectShapes(p, pal).join('\n  ')}
  <rect width="800" height="600" fill="url(#fade)"/>
  <text x="40" y="562" font-family="Inter, sans-serif" font-size="17" font-weight="600" fill="#ffffff" opacity="0.92">${caption}</text>
  <text x="40" y="585" font-family="Inter, sans-serif" font-size="11" fill="#ffffff" opacity="0.65">Generated by TeamFlow AI · ${escapeXml(style)}</text>
</svg>`;
}

export async function generateAiImage(params: {
  projectId: string;
  userId: string;
  prompt: string;
  style?: string;
}): Promise<AiImageDto> {
  const style = params.style ?? 'auto';
  const storageKey = `${randomUUID()}`;
  let mimeType = 'image/svg+xml';
  let provider = 'offline-svg';
  let generated = false;
  const cfg = getEffectiveAiConfig();

  // Free AI image generation (no API key) — real diffusion image with prompt engineering.
  if (!cfg.aiApiKey) {
    const isThumbnail = /\b(thumbnail|cover|banner|poster|video)\b/i.test(params.prompt);
    const subject = params.prompt
      .replace(/^(?:please\s+)?(?:generate|create|make|draw|design|give me)\s+(?:an?\s+)?(?:high[- ]quality\s+)?(?:image|thumbnail|picture|photo|artwork|cover|poster|banner)\s+(?:for|of|about)?\s*/i, '')
      .trim() || params.prompt;
    const enhanced = `${subject}, high quality, crisp professional ${isThumbnail ? '16:9 YouTube thumbnail composition, bold focal subject, clean modern style' : 'digital illustration'}, vibrant lighting, no text, no watermark`;
    const sizes = isThumbnail
      ? [[1024, 576], [768, 432], [640, 360]]
      : [[768, 768], [640, 640], [512, 512]];
    for (let attempt = 0; attempt < 3 && !generated; attempt++) {
      try {
        const seed = (hashString(params.prompt) + attempt * 7919) % 1_000_000;
        const [w, h] = sizes[attempt];
        const url = `${cfg.freeImageUrl}/${encodeURIComponent(enhanced.slice(0, 600))}?width=${w}&height=${h}&nologo=true&seed=${seed}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`Free image API HTTP ${res.status}`);
        const bytes = await res.arrayBuffer();
        if (bytes.byteLength < 1000) throw new Error('Empty image');
        fs.writeFileSync(path.resolve(UPLOAD_DIR, `${storageKey}.jpg`), Buffer.from(bytes));
        mimeType = 'image/jpeg';
        provider = 'ai-image-free';
        generated = true;
      } catch (err) {
        logger.warn({ err: (err as Error).message, attempt }, 'Free image generation attempt failed');
      }
    }
  }

  if (!generated && cfg.aiApiKey) {
    try {
      const model = cfg.aiImageModel || 'dall-e-3';
      const res = await fetch(`${cfg.aiBaseUrl.replace(/\/$/, '')}/images/generations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.aiApiKey}` },
        body: JSON.stringify({ model, prompt: params.prompt, n: 1, size: '1024x1024', response_format: 'b64_json' }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) throw new Error(`Images API HTTP ${res.status}`);
      const body = (await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
      const item = body.data?.[0];
      if (item?.b64_json) {
        fs.writeFileSync(path.resolve(UPLOAD_DIR, `${storageKey}.png`), Buffer.from(item.b64_json, 'base64'));
        mimeType = 'image/png';
        provider = model;
      } else if (item?.url) {
        const imgRes = await fetch(item.url, { signal: AbortSignal.timeout(20_000) });
        if (!imgRes.ok) throw new Error('Failed to fetch generated image');
        fs.writeFileSync(path.resolve(UPLOAD_DIR, `${storageKey}.png`), Buffer.from(await imgRes.arrayBuffer()));
        mimeType = 'image/png';
        provider = model;
      } else {
        throw new Error('No image data returned');
      }
      generated = true;
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Configured image API unavailable; using procedural SVG');
    }
  }

  if (!generated) {
    fs.writeFileSync(path.resolve(UPLOAD_DIR, `${storageKey}.svg`), renderPromptArt(params.prompt, style));
  }

  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'svg';
  const created = await prisma.aiGeneratedImage.create({
    data: {
      projectId: params.projectId,
      userId: params.userId,
      prompt: params.prompt.slice(0, 500),
      style,
      storageKey: `${storageKey}.${ext}`,
      mimeType,
      provider,
    },
  });
  return {
    id: created.id,
    prompt: created.prompt,
    style: created.style,
    provider: created.provider,
    previewUrl: `/api/v1/ai/images/${created.id}?token=${signAttachmentToken(created.id)}`,
    storageKey: created.storageKey,
    createdAt: created.createdAt.toISOString(),
  };
}

export function resolveGeneratedImagePath(storageKey: string): string {
  return path.resolve(UPLOAD_DIR, storageKey);
}

export interface GeneratedDocumentDto {
  id: string;
  title: string;
  format: string;
  filename: string;
  sizeBytes: number;
  previewUrl: string;
  provider: string;
  createdAt: string;
}

function cleanDocTitle(raw: string): string {
  const cleaned = raw
    .replace(/^#+\s*/, '')
    .replace(/^(?:please\s+)?(?:send me|give me|generate|generating|create|creating|write|writing|draft|drafting|make|making|prepare|preparing|produce|producing)\s+/i, '')
    .replace(/^(?:(?:a|an|the|word|pdf|ppt|powerpoint|markdown)\s+)?(?:(?:word|pdf|ppt|powerpoint|markdown)\s+)?(?:document|documents|doc|report|file|presentation|notes?)\s+(?:for|of|about|on)\s+/i, '')
    .replace(/^(?:the\s+)?(?:report|document|pdf|notes)\s+(?:for|of|about|on)\s+/i, '')
    .replace(/^(?:(?:a|an|the|perfect|perfectly|proper|clear|detailed)\s+)?(?:(?:document|report|pdf|notes)\s+)?(?:(?:perfectly|clearly|for|of|about|on)\s+)?/i, '')
    .replace(/\s+\d\)\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^(?:document|report|teamflow ai document)$/i.test(cleaned)) return 'TeamFlow AI Document';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function markdownToSections(
  markdown: string,
  fallbackTitle = 'TeamFlow AI Document',
): { title: string; sections: Array<{ heading: string; lines: string[] }> } {
  const lines = markdown
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^(?:prompt|user request|request)\s*:/i.test(l));
  let title = cleanDocTitle(lines.find((l) => l.startsWith('# ')) ?? fallbackTitle);
  const sections: Array<{ heading: string; lines: string[] }> = [];
  let current: { heading: string; lines: string[] } = { heading: '', lines: [] };
  for (const line of lines) {
    if (line.startsWith('# ')) continue;
    if (line.startsWith('## ') || line.startsWith('### ')) {
      if (current.heading || current.lines.length) sections.push(current);
      current = { heading: line.replace(/^#+\s*/, ''), lines: [] };
    } else {
      current.lines.push(line.replace(/^[*\-]\s+/, '• ').replace(/\*\*/g, ''));
    }
  }
  if (current.heading || current.lines.length) sections.push(current);
  if (sections.length === 0) {
    const sentences = markdown.replace(/[#*]/g, '').split(/(?<=[.!?])\s+/).filter((s) => s.length > 20);
    title = cleanDocTitle(title || fallbackTitle).slice(0, 80);
    sections.push({ heading: 'Overview', lines: sentences.slice(0, 12) });
  }
  return { title, sections };
}

function pdfEscape(text: string): string {
  // PDF literal strings are wrapped per line, so parentheses must never span
  // wrapped lines (an unmatched "(" or ")" corrupts the PDF for strict viewers).
  return text
    .replace(/[^\x20-\x7E]/g, (ch) => ({ '•': '-', '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"' })[ch] ?? ' ')
    .replace(/[()]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\s{2,}/g, ' ');
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars) {
      if (line) out.push(line);
      line = word;
    } else line = (line + ' ' + word).trim();
  }
  if (line) out.push(line);
  return out;
}

/** Minimal, zero-dependency PDF 1.4 writer (A4, Helvetica, wrapped text, multiple pages). */
export function renderPdf(
  filePath: string,
  title: string,
  sections: Array<{ heading: string; lines: string[] }>,
  maxPages = 4,
) {
  const PAGE_H = 842;
  const MARGIN = 54;
  const pages: string[] = [];
  let stream = '';
  let y = PAGE_H - 120;

  const newPage = () => {
    if (stream) pages.push(stream);
    stream = '';
    y = PAGE_H - 70;
  };
  const writeText = (text: string, size: number, font: 'F1' | 'F2', rgb: string, indent = 0) => {
    for (const line of wrapLine(text, size > 12 ? 62 : 88)) {
      if (y < 70) newPage();
      stream += `BT ${rgb} /${font} ${size} Tf ${MARGIN + indent} ${y} Td (${pdfEscape(line)}) Tj ET\n`;
      y -= size + 6;
    }
  };

  // Header band on first page
  stream += '0.31 0.27 0.90 rg 0 742 595 100 re f\n';
  stream += `BT 1 1 1 rg /F2 19 Tf ${MARGIN} 798 Td (${pdfEscape(title.slice(0, 64))}) Tj ET\n`;
  stream += `BT 0.88 0.90 1 rg /F1 9 Tf ${MARGIN} 772 Td (Generated by TeamFlow AI  |  ${new Date().toLocaleDateString()}) Tj ET\n`;
  y = PAGE_H - 130;

  const lineBudget = maxPages * 26;
  let usedLines = 0;
  for (const section of sections) {
    if (usedLines >= lineBudget) break;
    if (section.heading) {
      y -= 6;
      if (y < 90) newPage();
      writeText(section.heading, 13, 'F2', '0.19 0.18 0.50 rg');
      stream += `0.78 0.82 0.98 RG 0.8 w ${MARGIN} ${y + 2} m 540 ${y + 2} l S\n`;
      y -= 8;
      usedLines += 1;
    }
    for (const line of section.lines.slice(0, 18)) {
      if (usedLines >= lineBudget) break;
      writeText(line, 10, 'F1', '0.12 0.16 0.23 rg', line.startsWith('•') ? 8 : 0);
      y -= 3;
      usedLines += 1;
    }
  }
  pages.push(stream);

  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const font1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const font2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageObjNums: number[] = [];
  for (const content of pages) {
    const contentNum = addObj(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}endstream`);
    // Pages is object #1 in finalObjects; all other objects shift by +1.
    const pageNum = addObj(
      `<< /Type /Page /Parent 1 0 R /MediaBox [0 0 595 842] ` +
        `/Resources << /Font << /F1 ${font1 + 1} 0 R /F2 ${font2 + 1} 0 R >> >> /Contents ${contentNum + 1} 0 R >>`,
    );
    pageObjNums.push(pageNum + 1);
  }
  addObj('<< /Type /Catalog /Pages 1 0 R >>');
  const catalogNum = objects.length; // 1-based index of catalog in finalObjects

  const finalObjects: string[] = [
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`,
    ...objects,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  finalObjects.forEach((body, idx) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${finalObjects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= finalObjects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${finalObjects.length + 1} /Root ${catalogNum + 1} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  fs.writeFileSync(filePath, pdf, 'latin1');
}

/** Minimal zero-dependency OOXML Word (.docx) writer — opens in Word, Google Docs, and LibreOffice. */
export function renderDocx(
  filePath: string,
  title: string,
  sections: Array<{ heading: string; lines: string[] }>,
) {
  const paragraph = (text: string, style?: string) =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}` +
    `<w:r><w:t xml:space="preserve">${xmlEscape(text.replace(/[•*]/g, ''))}</w:t></w:r></w:p>`;

  const body: string[] = [paragraph(title, 'Title'), paragraph(`Generated by TeamFlow AI  |  ${new Date().toLocaleDateString()}`)];
  for (const section of sections) {
    if (section.heading) body.push(paragraph(section.heading, 'Heading1'));
    for (const line of section.lines.slice(0, 30)) body.push(paragraph(line));
  }
  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${body.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>` +
    `<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>` +
    `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:color w:val="4F46E5"/><w:sz w:val="44"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="312E81"/><w:sz w:val="28"/></w:rPr></w:style>` +
    `</w:styles>`;

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `</Types>`;

  const rootRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const docRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  fs.writeFileSync(
    filePath,
    buildZip([
      { name: '[Content_Types].xml', content: Buffer.from(contentTypes, 'utf8') },
      { name: '_rels/.rels', content: Buffer.from(rootRels, 'utf8') },
      { name: 'word/document.xml', content: Buffer.from(documentXml, 'utf8') },
      { name: 'word/styles.xml', content: Buffer.from(stylesXml, 'utf8') },
      { name: 'word/_rels/document.xml.rels', content: Buffer.from(docRels, 'utf8') },
    ]),
  );
}

/** Generates a real downloadable PDF/DOCX/Markdown document from a natural-language prompt. */
export async function generateAiDocument(params: {
  projectId: string;
  userId: string;
  prompt: string;
  format?: 'pdf' | 'docx' | 'md' | 'txt';
  pages?: number;
}): Promise<GeneratedDocumentDto> {
  const format = params.format ?? 'pdf';
  const { lookupKnowledge, liveWebSearch } = await import('./knowledge.service');
  const knowledge = await lookupKnowledge(params.prompt);
  // Strip generation instructions ("generate the word document for ML") so the LLM
  // writes about the actual subject (Machine Learning), not about generating documents.
  const subject = knowledge?.title || cleanDocTitle(params.prompt);
  let markdown = '';
  let provider = 'offline-generator';

  const cfg = getEffectiveAiConfig();
  const baseUrl = cfg.aiApiKey ? cfg.aiBaseUrl : cfg.freeBaseUrl;
  const model = cfg.aiApiKey ? cfg.aiModel : cfg.freeModel;
  // Reuse the same proven SSE streaming path as chat (works reliably with Gemini/OpenAI-compatible).
  const { streamRealLLM } = await import('./copilot.service');
  for (let attempt = 0; attempt < 2 && !markdown; attempt++) {
    try {
      const messages = [
        {
          role: 'system' as const,
          content:
            'You are a professional technical writer. Return ONLY a clean Markdown document: ' +
            'a short # Title (no prompt echo, no "Prompt:" line), followed by ## sections and concise bullet points. ' +
            'If the user lists numbered issues, give every issue its own numbered line under "## Identified Issues", ' +
            'then add "## Recommended Actions" and "## Future Scope". Do not output image links.',
        },
        {
          role: 'user' as const,
          content: attempt === 0
            ? `Write a complete, accurate educational document about: ${subject}. Include an Overview, Key Concepts, Applications, Advantages, Disadvantages, and Future Scope. Do not mention document generation itself.`
            : `Write a concise structured Markdown report covering: ${subject}. Do not mention document generation itself.`,
        },
      ];
      const content = await streamRealLLM(
        messages,
        () => {},
        AbortSignal.timeout(35_000),
        { baseUrl, model, apiKey: cfg.aiApiKey, timeoutMs: 35_000 },
      );
      if (content.length > 120 && !content.includes('FREE_LIMIT')) {
        markdown = content;
        provider = cfg.aiApiKey ? model : 'free-llm';
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message, attempt }, 'Document LLM stream unavailable');
    }
  }

  if (!markdown) {
    const web = cfg.searchApiKey ? await liveWebSearch(subject) : null;
    const cleaned = params.prompt
      .replace(/^(?:please\s+)?(?:send me|give me|generate|create|write|draft|make|prepare|produce)\s+/i, '')
      .replace(/^(?:a|an|the|perfect|perfectly|proper)?\s*(?:document|pdf|report|guide|notes)?\s*(?:perfectly|for|of|about|on)?\s*/i, '')
      .replace(/^report of\s*/i, '')
      .trim();
    const title = knowledge?.title ?? (cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'TeamFlow Document');

    // Structured issue/bug reports: parse numbered items into real sections.
    const issues = params.prompt
      .split(/(?=\b\d+\))\s*/)
      .map((s) => s.trim())
      .filter((s) => /^\d+\)/.test(s))
      .map((s) =>
        s
          .replace(/^\d+\)\s*/, '')
          .replace(/\s*(?:so\s+)?(?:generate|make|create|send|write|prepare)\s+(?:the\s+)?(?:document|report|pdf|notes).*$/i, '')
          .replace(/[.!]+$/, '')
          .trim(),
      )
      .filter(Boolean);

    if (issues.length >= 2) {
      markdown =
        `# Identified Issues Report\n\n` +
        `## Executive Summary\nThis report documents ${issues.length} identified usability and functionality issues and provides a structured remediation plan for the team.\n\n` +
        `## Identified Issues\n${issues.map((issue, i) => `${i + 1}. **${issue.charAt(0).toUpperCase() + issue.slice(1)}** — Review impact, reproduce consistently, and prioritize by severity.`).join('\n')}\n\n` +
        `## Recommended Actions\n` +
        `- Prioritize issues by user impact and severity (P0/P1/P2)\n` +
        `- Assign an owner and target sprint for each issue\n` +
        `- Add regression tests covering visual, functional, and navigation defects\n` +
        `- Verify fixes across mobile and desktop viewports\n\n` +
        `## Future Scope\n` +
        `- Automated UI regression checks in CI\n` +
        `- Accessibility audits (WCAG AA)\n` +
        `- In-app feedback collection and analytics`;
    } else if (knowledge?.structured) {
      markdown = knowledge.structured
        .replace(/^## /gm, '## ')
        .replace(/^# .*$/m, `# ${title}`);
    } else {
      const summary = web?.length
        ? web.slice(0, 4).map((r) => `- ${r.snippet.slice(0, 280)}${r.link ? ` ([source](${r.link}))` : ''}`).join('\n')
        : knowledge?.extract ?? `A structured overview of ${title} with key concepts, practical uses, and next steps.`;
      markdown =
        `# ${title}\n\n` +
        `## Overview\n${summary}\n\n` +
        `## Key Points\n` +
        `- Prepared by TeamFlow AI for the current workspace.\n` +
        `- Topically grounded in ${knowledge ? knowledge.source : web ? 'live web search' : 'built-in structured knowledge'}.\n` +
        `- Ready to refine with project-specific details and acceptance criteria.\n\n` +
        `## Next Steps\n` +
        `- Define scope, owners, and deadlines\n` +
        `- Share the document with your team via project chat or task attachments`;
    }
  }

  const preferredTitle = knowledge?.title && knowledge.title.length <= 60 ? knowledge.title : undefined;
  const parsed = markdownToSections(
    markdown,
    preferredTitle ?? cleanDocTitle(params.prompt),
  );
  // Never title a document after the request phrasing ("Generating Word Documents for AI").
  const title =
    preferredTitle && /^(?:generating|creating|writing|word document|document|report)\b/i.test(parsed.title)
      ? preferredTitle
      : cleanDocTitle(parsed.title);
  const id = `${randomUUID()}`;
  const filename = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'teamflow-document'}.${format}`;
  const storageKey = `${id}.${format}`;
  const filePath = path.resolve(UPLOAD_DIR, storageKey);

  if (format === 'pdf') {
    await renderPdf(filePath, title, parsed.sections, params.pages ?? 4);
  } else if (format === 'docx') {
    renderDocx(filePath, title, parsed.sections);
  } else {
    fs.writeFileSync(filePath, markdown, 'utf8');
  }
  const sizeBytes = fs.statSync(filePath).size;

  await prisma.aiGeneratedDocument.create({
    data: {
      id,
      projectId: params.projectId,
      userId: params.userId,
      prompt: params.prompt.slice(0, 500),
      title: title.slice(0, 200),
      format,
      storageKey,
      sizeBytes,
    },
  });

  const url = `/api/v1/ai/documents/${id}?token=${signAttachmentToken(id)}`;
  return {
    id,
    title,
    format,
    filename,
    sizeBytes,
    previewUrl: url,
    provider,
    createdAt: new Date().toISOString(),
  };
}

export function resolveGeneratedDocumentPath(storageKey: string): string {
  return path.resolve(UPLOAD_DIR, storageKey);
}

// ---------------------------------------------------------------------------
// Minimal PPTX (OOXML) writer — valid .pptx using Node's built-in zlib-free ZIP store
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: Array<{ name: string; content: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8); // stored (no compression)
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.content.length, 18);
    local.writeUInt32LE(file.content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, file.content);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.content.length, 20);
    central.writeUInt32LE(file.content.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + file.content.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

function xmlEscape(text: string): string {
  return text.replace(/[<>&"']/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch] ?? ch,
  );
}

function slideXml(title: string, bullets: string[], imageRelId?: string): string {
  // When an image is embedded, reserve the right 38% of the slide for the picture.
  const bulletX = imageRelId ? 760000 : 914400;
  const bulletW = imageRelId ? 6400000 : 10287000;
  const bulletStep = imageRelId ? 800000 : 620000;
  const bulletStart = imageRelId ? 1900000 : 2100000;
  const bulletShapes = bullets
    .slice(0, imageRelId ? 5 : 7)
    .map(
      (b, i) => `<p:sp><p:nvSpPr><p:cNvPr id="${i + 4}" name="Bullet ${i + 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="${bulletX}" y="${bulletStart + i * bulletStep}"/><a:ext cx="${bulletW}" cy="${bulletStep - 60000}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${imageRelId ? '1500' : '1800'}"/><a:t>${xmlEscape('• ' + b.slice(0, imageRelId ? 110 : 180))}</a:t></a:r></a:p></p:txBody></p:sp>`,
    )
    .join('');
  const pictureShape = imageRelId
    ? `<p:pic><p:nvPicPr><p:cNvPr id="3" name="Illustration"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
       <p:blipFill><a:blip r:embed="${imageRelId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
       <p:spPr><a:xfrm><a:off x="7400000" y="1850000"/><a:ext cx="4200000" cy="4200000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
<p:spPr><a:xfrm><a:off x="914400" y="650000"/><a:ext cx="10287000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3000" b="1"><a:solidFill><a:srgbClr val="4F46E5"/></a:solidFill></a:rPr><a:t>${xmlEscape(title.slice(0, 100))}</a:t></a:r></a:p></p:txBody></p:sp>
${pictureShape}${bulletShapes}</p:spTree></p:cSld></p:sld>`;
}

/** Generates a real multi-slide .pptx from a topic prompt (LLM-planned or knowledge-grounded). */
export async function generateAiPresentation(params: {
  projectId: string;
  userId: string;
  prompt: string;
  slides?: number;
}): Promise<GeneratedDocumentDto> {
  const count = Math.min(12, Math.max(2, params.slides ?? 5));
  const { lookupKnowledge } = await import('./knowledge.service');
  const knowledge = await lookupKnowledge(params.prompt);
  const topic = knowledge?.title ?? params.prompt.slice(0, 80);
  const base = knowledge?.structured ?? knowledge?.extract ?? '';
  const wantImages = /\b(image|images|picture|pictures|visual|visuals|illustration|illustrations)\b/i.test(params.prompt);
  let provider = 'pptx-generator';

  // 1. Try LLM slide planner for a tailored, well-structured deck.
  let slideData: Array<{ title: string; bullets: string[] }> | null = null;
  const cfg = getEffectiveAiConfig();
  const baseUrl = cfg.aiApiKey ? cfg.aiBaseUrl : cfg.freeBaseUrl;
  const model = cfg.aiApiKey ? cfg.aiModel : cfg.freeModel;
  try {
    const { streamRealLLM } = await import('./copilot.service');
    const raw = await streamRealLLM(
      [
        { role: 'system', content: 'You are an expert presentation designer. Return ONLY valid JSON: {"title":"...","slides":[{"title":"...","bullets":["...","..."]}]}. No markdown fences.' },
        {
          role: 'user',
          content: `Create exactly ${count} slides for: "${params.prompt}". Cover introduction/agenda, key concepts, present state, examples/applications, advantages, disadvantages/limitations, and future scope where relevant. Each slide needs 3-5 concise bullets.${knowledge ? ` Ground facts in: ${knowledge.extract.slice(0, 1500)}` : ''}`,
        },
      ],
      () => {},
      AbortSignal.timeout(30_000),
      { baseUrl, model, apiKey: cfg.aiApiKey, timeoutMs: 30_000 },
    );
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as {
      title?: string;
      slides?: Array<{ title?: string; bullets?: unknown }>;
    };
    if (Array.isArray(parsed.slides) && parsed.slides.length >= 2) {
      slideData = parsed.slides.slice(0, count).map((s) => ({
        title: String(s.title ?? 'Slide').slice(0, 100),
        bullets: Array.isArray(s.bullets)
          ? s.bullets.map((b) => String(b).replace(/^[#*•\s]+/, '').slice(0, 200)).filter(Boolean).slice(0, 6)
          : [],
      }));
      provider = cfg.aiApiKey ? model : 'free-llm';
    }
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'PPT LLM planner unavailable; using knowledge-grounded slides');
  }

  // 2. Knowledge-grounded structured fallback (Past / Present / Applications / Advantages / Disadvantages / Future).
  if (!slideData) {
    const cleanLines = (re: RegExp) =>
      base.split('\n')
        .filter((l) => re.test(l))
        .map((l) => l.replace(/^[#*•\s]+/, '').replace(/\*\*/g, '').trim())
        .filter((l) => l.length > 15)
        .slice(0, 5);
    const blueprints: Array<{ title: string; bullets: string[] }> = [
      { title: `Introduction to ${topic.split('(')[0].trim()}`, bullets: cleanLines(/definition|is a|is the|capability|process|field|language|machine|computer/i).length ? cleanLines(/definition|is a|is the|capability|process|field|language|machine|computer/i) : [base.split('\n').find((l) => l.length > 40) ?? `Overview of ${topic}`, 'Beginner-friendly explanation', 'Key concepts and terminology'] },
      { title: 'Background & Evolution (Past)', bullets: cleanLines(/history|past|origin|invent|created| evol|195|196|197|199|200/i).length ? cleanLines(/history|past|origin|invent|created| evol|195|196|197|199|200/i) : [`Early foundations of ${topic}`, 'Key milestones and pioneers', 'How the field evolved to today'] },
      { title: 'Present State & How It Works', bullets: cleanLines(/how it works|modern|today|current|algorithm|neural|data|model/i).length ? cleanLines(/how it works|modern|today|current|algorithm|neural|data|model/i) : [`How ${topic} works in practice`, 'Current industry adoption', 'Modern tools and frameworks'] },
      { title: 'Applications & Uses', bullets: cleanLines(/applic|uses?|industry|example/i).length ? cleanLines(/applic|uses?|industry|example/i) : [`Real-world applications of ${topic}`, 'Industry use cases', 'Practical beginner examples'] },
      { title: 'Advantages & Disadvantages', bullets: [...cleanLines(/advantag|benefit/i).map((b) => `+ ${b}`), ...cleanLines(/disadvantag|limitation|drawback|risk/i).map((b) => `- ${b}`)].slice(0, 6).length ? [...cleanLines(/advantag|benefit/i).map((b) => `+ ${b}`), ...cleanLines(/disadvantag|limitation|drawback|risk/i).map((b) => `- ${b}`)].slice(0, 6) : ['+ Strengths and benefits', '- Limitations and risks', 'Tradeoffs to consider'] },
      { title: 'Future Scope', bullets: cleanLines(/future|outlook|trend|next/i).length ? cleanLines(/future|outlook|trend|next/i) : [`Emerging trends in ${topic}`, 'Research directions and opportunities', 'How to get started and build projects'] },
    ];
    slideData = blueprints.slice(0, count);
    while (slideData.length < count) {
      slideData.push({ title: `Deep Dive ${slideData.length}`, bullets: [`${topic}: detailed discussion`, 'Case study and example', 'Key takeaways'] });
    }
  }

  // 3. Generate AI illustrations for slides when requested.
  const images: Array<Buffer | null> = wantImages
    ? await Promise.all(
        slideData.map(async (slide) => {
          try {
            const img = await generateAiImage({
              projectId: params.projectId,
              userId: params.userId,
              prompt: `${slide.title} about ${topic}, clean educational slide illustration, flat modern style`,
            });
            const filePath = resolveGeneratedImagePath(img.storageKey);
            return fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
          } catch {
            return null;
          }
        }),
      )
    : [];

  const files: Array<{ name: string; content: Buffer }> = [];
  files.push({
    name: '[Content_Types].xml',
    content: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        (wantImages ? `<Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/>` : '') +
        `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
        slideData.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('') +
        `</Types>`,
    ),
  });
  files.push({
    name: '_rels/.rels',
    content: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    ),
  });
  files.push({
    name: 'ppt/_rels/presentation.xml.rels',
    content: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        slideData.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('') +
        `</Relationships>`,
    ),
  });
  files.push({
    name: 'ppt/presentation.xml',
    content: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst/><p:sldIdLst>` +
        slideData.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('') +
        `</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    ),
  });
  slideData.forEach((slide, i) => {
    const img = images[i];
    if (img) {
      const ext = img.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : img.subarray(0, 3).toString() === '<sv' ? 'svg' : 'jpg';
      const mediaName = `image${i + 1}.${ext}`;
      files.push({ name: `ppt/media/${mediaName}`, content: img });
      files.push({
        name: `ppt/slides/_rels/slide${i + 1}.xml.rels`,
        content: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/></Relationships>`,
        ),
      });
      files.push({ name: `ppt/slides/slide${i + 1}.xml`, content: Buffer.from(slideXml(slide.title, slide.bullets.length ? slide.bullets : [`${topic}`], 'rIdImg')) });
    } else {
      files.push({ name: `ppt/slides/slide${i + 1}.xml`, content: Buffer.from(slideXml(slide.title, slide.bullets.length ? slide.bullets : [`${topic}`])) });
    }
  });

  const id = `${randomUUID()}`;
  const storageKey = `${id}.pptx`;
  const filePath = path.resolve(UPLOAD_DIR, storageKey);
  fs.writeFileSync(filePath, buildZip(files));
  const sizeBytes = fs.statSync(filePath).size;
  const title = `${topic} — ${count} slides`;

  await prisma.aiGeneratedDocument.create({
    data: { id, projectId: params.projectId, userId: params.userId, prompt: params.prompt.slice(0, 500), title: title.slice(0, 200), format: 'pptx', storageKey, sizeBytes },
  });
  return {
    id,
    title,
    format: 'pptx',
    filename: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 45)}.pptx`,
    sizeBytes,
    previewUrl: `/api/v1/ai/documents/${id}?token=${signAttachmentToken(id)}`,
    provider,
    createdAt: new Date().toISOString(),
  };
}
