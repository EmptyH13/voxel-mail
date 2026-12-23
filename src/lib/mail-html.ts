import DOMPurify from "dompurify";

export function safeExternalUrl(value: string): URL | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" || url.protocol === "http:" ? url : null;
}

const escapeAttribute = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

// Browser only: DOMPurify needs a real DOM.
export function buildMailDocument(html: string, origin: string, loadImages: boolean) {
  const body = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ["style"],
    FORCE_BODY: true,
    FORBID_TAGS: ["form", "input", "button", "textarea", "select", "option", "audio", "video", "source", "dialog"],
    FORBID_ATTR: ["id", "name", "ping", "target", "srcset", "autofocus", "popovertarget"],
    RETURN_DOM: true,
  }) as HTMLElement;

  let remoteImages = /url\(\s*["']?\s*(?:https?:)?\/\//i.test(body.innerHTML.replaceAll("&quot;", '"'));

  for (const link of body.querySelectorAll("a, area")) {
    const url = safeExternalUrl(link.getAttribute("href") ?? "");
    if (!url) {
      link.removeAttribute("href");
      continue;
    }
    link.setAttribute("href", `${origin}/leave#${encodeURIComponent(url.href)}`);
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    link.setAttribute("title", url.href);
  }
  for (const image of body.querySelectorAll("img")) {
    const src = image.getAttribute("src") ?? "";
    if (/^(?:https?:)?\/\//i.test(src)) remoteImages = true;
    else if (!/^data:image\/(?:png|jpe?g|gif|webp);/i.test(src)) image.removeAttribute("src");
    image.setAttribute("referrerpolicy", "no-referrer");
  }

  const policy = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `img-src data:${loadImages ? " https: http:" : ""}`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");

  const document = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(policy)}">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width">
<style>html{color-scheme:light}body{margin:16px;background:#fff;color:#1b1b1b;font:15px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>
</head><body>${body.innerHTML}</body></html>`;

  return { document, remoteImages };
}
