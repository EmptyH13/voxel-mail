const KEYWORD =
  /\b(?:code|c[oó]digo|pin|otp|passcode|one[- ]time|verification|verificaci[oó]n|verify|verificar|security|seguridad|token|clave)\b/gi;
const CANDIDATE =
  /(?<![\w@./#$€£%:-])(?:\d(?: \d){3,7}|\d{3}[ -]\d{3,4}|\d{4,8}|(?=[A-Z0-9-]*\d)[A-Z0-9]{1,5}-[A-Z0-9]{3,8}|(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z0-9]{5,8})(?![\w@%€$/-]|[.,:]\d)/g;
const REACH_BEFORE = 120;
const REACH_AFTER = 60;

// Picks the candidate closest to a word such as "code"; without one, nothing is suggested.
export function findCode(content: string): string | null {
  const text = content.replace(/\s+/g, " ").slice(0, 20_000);
  const keywords = [...text.matchAll(KEYWORD)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
  let best: { value: string; distance: number } | null = null;
  for (const match of text.matchAll(CANDIDATE)) {
    const start = match.index;
    const end = start + match[0].length;
    const looksLikeYear = /^(?:19|20)\d\d$/.test(match[0]);
    for (const keyword of keywords) {
      const isBefore = keyword.end <= start;
      const distance = isBefore ? start - keyword.end : keyword.start - end;
      if (distance < 0 || distance > (isBefore ? REACH_BEFORE : REACH_AFTER)) continue;
      if (looksLikeYear && distance > 6) continue;
      if (!best || distance < best.distance) best = { value: match[0], distance };
    }
  }
  return best && best.value.replace(/ /g, "");
}

// Browser only: reads the visible text of an HTML email without running or loading anything.
export function visibleText(html: string): string {
  const page = new DOMParser().parseFromString(html, "text/html");
  page.querySelectorAll("style, script, title, head").forEach((element) => element.remove());
  const walker = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ");
}
