import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

export interface PdfExportOptions {
  filename?: string;
  orientation?: 'auto' | 'portrait' | 'landscape';
  margin?: number | [number, number, number, number];
  unit?: 'mm' | 'pt' | 'in';
  format?: 'a4' | 'letter';
  scale?: number;
  timeoutMs?: number;
}

export interface GeneratedPdfArtifact {
  filename: string;
  url: string;
  createdAt: number;
}

// 96 DPI A4 pixel widths so mobile 375px screens render true desktop A4 proportions
const A4_PORTRAIT_PX = 794;
const A4_LANDSCAPE_PX = 1123;

let sharedColorCtx: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, string>();
const sanitizedCssCache = new Map<string, string>();
let lastGeneratedPdf: GeneratedPdfArtifact | null = null;

export function getLastGeneratedPdf(): GeneratedPdfArtifact | null {
  return lastGeneratedPdf;
}

function getColorContext(): CanvasRenderingContext2D | null {
  if (sharedColorCtx) return sharedColorCtx;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  sharedColorCtx = canvas.getContext('2d', { willReadFrequently: true });
  return sharedColorCtx;
}

function resolveCssColorToRgba(colorExpr: string): string | null {
  const trimmed = colorExpr.trim();
  if (!trimmed) return null;
  const cached = colorCache.get(trimmed);
  if (cached) return cached;

  const ctx = getColorContext();
  if (!ctx) return null;

  try {
    // Two-sentinel acceptance test so invalid expressions fail safely
    ctx.fillStyle = '#010203';
    ctx.fillStyle = trimmed;
    const afterFirst = ctx.fillStyle;
    ctx.fillStyle = '#040506';
    ctx.fillStyle = trimmed;
    const afterSecond = ctx.fillStyle;

    if (afterFirst === '#010203' && afterSecond === '#040506') {
      return null;
    }

    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = trimmed;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const r = data[0];
    const g = data[1];
    const b = data[2];
    const a = data[3];

    let resolved: string;
    if (a === 0) {
      resolved = 'rgba(0, 0, 0, 0)';
    } else if (a === 255) {
      resolved = `rgb(${r}, ${g}, ${b})`;
    } else {
      resolved = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
    }
    colorCache.set(trimmed, resolved);
    return resolved;
  } catch {
    return null;
  }
}

const UNSUPPORTED_COLOR_FN_RE = /(oklch|oklab|color-mix|light-dark|lch|lab|color)\(/i;

function extractResolvedCssVars(cssText: string): Map<string, string> {
  const vars = new Map<string, string>();
  const varDeclRe = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;}{]+?)(?:;|(?=\}))/g;
  let match: RegExpExecArray | null;
  while ((match = varDeclRe.exec(cssText)) !== null) {
    const name = match[1];
    const val = match[2].trim();
    if (!val || val.includes('var(') || UNSUPPORTED_COLOR_FN_RE.test(val)) continue;
    vars.set(name, val);
  }
  return vars;
}

function substituteKnownVars(expr: string, cssVars: Map<string, string>): string {
  if (!expr.includes('var(') || cssVars.size === 0) return expr;
  return expr.replace(/var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\)/g, (full, varName: string, fallback?: string) => {
    const resolved = cssVars.get(varName);
    if (resolved) return resolved;
    if (fallback && !fallback.includes('var(')) return fallback.trim();
    return full;
  });
}

function sanitizeCssTextModernColors(cssText: string, cacheKey?: string): string {
  if (!UNSUPPORTED_COLOR_FN_RE.test(cssText)) return cssText;
  if (cacheKey) {
    const cached = sanitizedCssCache.get(cacheKey);
    if (cached) return cached;
  }

  let output = cssText;
  const fnNames = ['oklch', 'oklab', 'lch', 'lab', 'color-mix', 'light-dark', 'color'];
  let cssVars = new Map<string, string>();

  for (let pass = 0; pass < 3; pass++) {
    if (pass === 1) {
      // Refresh variable map after Pass 0 resolved standalone oklch()/oklab() variable definitions
      cssVars = extractResolvedCssVars(output);
    }

    let changed = false;
    let i = 0;
    const chunks: string[] = [];

    while (i < output.length) {
      let matchedFn: string | null = null;
      const lowerSlice = output.slice(i, i + 12).toLowerCase();

      for (const fn of fnNames) {
        if (lowerSlice.startsWith(`${fn}(`)) {
          const prevChar = i > 0 ? output[i - 1] : '';
          if (!/[a-zA-Z0-9_-]/.test(prevChar)) {
            matchedFn = fn;
            break;
          }
        }
      }

      if (!matchedFn) {
        // Fast-forward to next possible function token for speed on large stylesheets
        const nextIdx = output.slice(i + 1).search(UNSUPPORTED_COLOR_FN_RE);
        if (nextIdx === -1) {
          chunks.push(output.slice(i));
          break;
        }
        chunks.push(output.slice(i, i + 1 + nextIdx));
        i = i + 1 + nextIdx;
        continue;
      }

      const startParen = i + matchedFn.length;
      let depth = 0;
      let j = startParen;
      while (j < output.length) {
        if (output[j] === '(') depth++;
        else if (output[j] === ')') {
          depth--;
          if (depth === 0) break;
        }
        j++;
      }

      if (depth !== 0) {
        chunks.push(output[i]);
        i++;
        continue;
      }

      let fullExpr = output.slice(i, j + 1);
      if (pass >= 1 && fullExpr.includes('var(')) {
        fullExpr = substituteKnownVars(fullExpr, cssVars);
      }

      if (fullExpr.includes('var(')) {
        // Defer var-bearing expressions on Pass 0 so CSS custom properties resolve first
        if (pass === 0) {
          chunks.push(fullExpr);
        } else {
          chunks.push(matchedFn === 'color-mix' ? 'rgba(35, 107, 80, 0.12)' : '#192A24');
          changed = true;
        }
      } else {
        const resolved = resolveCssColorToRgba(fullExpr);
        if (resolved) {
          chunks.push(resolved);
          changed = true;
        } else {
          chunks.push(matchedFn === 'color-mix' ? 'rgba(35, 107, 80, 0.12)' : '#192A24');
          changed = true;
        }
      }
      i = j + 1;
    }

    output = chunks.join('');
    if ((!changed && pass >= 1) || !UNSUPPORTED_COLOR_FN_RE.test(output)) break;
  }

  if (cacheKey) {
    sanitizedCssCache.set(cacheKey, output);
  }
  return output;
}

function getLiveStylesheetMap(): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof document === 'undefined') return map;

  const sheets = Array.from(document.styleSheets || []);
  for (const sheet of sheets) {
    const href = sheet.href;
    if (!href) continue;
    try {
      // Accessing cssRules throws SecurityError on cross-origin stylesheets (like Google Fonts)
      const rules = sheet.cssRules;
      if (!rules || rules.length === 0) continue;
      let rawCss = '';
      for (let i = 0; i < rules.length; i++) {
        rawCss += rules[i].cssText + '\n';
      }
      map.set(href, rawCss);
    } catch {
      // Cross-origin sheet — skip safely
    }
  }
  return map;
}

function sanitizeStylesheetsInClonedDoc(clonedDoc: Document, stripExternalLinks: boolean): void {
  // Remove scripts/noscripts in clone so nothing executes or slows down parsing
  clonedDoc.querySelectorAll('script, noscript').forEach((node) => node.remove());

  // 1. Convert readable same-origin <link rel="stylesheet"> (Vite prod bundles with oklch/oklab/color-mix)
  //    into sanitized inline <style> tags inside the cloned document
  const liveSheets = getLiveStylesheetMap();
  const linkNodes = Array.from(clonedDoc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));

  for (const linkEl of linkNodes) {
    const href = linkEl.href || linkEl.getAttribute('href') || '';
    const resolvedHref = (() => {
      try {
        return new URL(href, window.location.href).href;
      } catch {
        return href;
      }
    })();

    const rawCss = liveSheets.get(resolvedHref) || liveSheets.get(href);
    if (rawCss) {
      const sanitizedCss = sanitizeCssTextModernColors(rawCss, `link:${resolvedHref}`);
      const styleEl = clonedDoc.createElement('style');
      styleEl.setAttribute('data-pdf-inlined-sheet', 'true');
      styleEl.textContent = sanitizedCss;
      linkEl.parentNode?.insertBefore(styleEl, linkEl);
      linkEl.remove();
    } else if (stripExternalLinks) {
      linkEl.remove();
    }
  }

  // 2. Sanitize inline <style> rules (Vite dev mode & custom styles)
  const styleNodes = Array.from(clonedDoc.querySelectorAll('style'));
  for (let idx = 0; idx < styleNodes.length; idx++) {
    const styleEl = styleNodes[idx];
    if (styleEl.hasAttribute('data-pdf-inlined-sheet')) continue;
    const text = styleEl.textContent;
    if (text && UNSUPPORTED_COLOR_FN_RE.test(text)) {
      const key = text.length > 2048 ? `style:${text.length}:${text.slice(0, 64)}:${text.slice(-64)}` : undefined;
      styleEl.textContent = sanitizeCssTextModernColors(text, key);
    }
  }
}

function normalizeElementModernColors(el: HTMLElement, cloneWin: Window): void {
  let cs: CSSStyleDeclaration | null = null;
  try {
    cs = cloneWin.getComputedStyle(el);
  } catch {
    return;
  }
  if (!cs || cs.display === 'none') return;

  const colorProps: Array<[keyof CSSStyleDeclaration, string]> = [
    ['color', 'color'],
    ['backgroundColor', 'background-color'],
    ['borderTopColor', 'border-top-color'],
    ['borderRightColor', 'border-right-color'],
    ['borderBottomColor', 'border-bottom-color'],
    ['borderLeftColor', 'border-left-color'],
    ['outlineColor', 'outline-color'],
    ['textDecorationColor', 'text-decoration-color'],
    ['webkitTextStrokeColor', '-webkit-text-stroke-color'],
  ];

  for (const [jsProp, cssProp] of colorProps) {
    const val = String(cs[jsProp] || '');
    if (val && UNSUPPORTED_COLOR_FN_RE.test(val)) {
      const safe = resolveCssColorToRgba(val);
      if (safe) {
        el.style.setProperty(cssProp, safe, 'important');
      }
    }
  }

  const bgImg = cs.backgroundImage;
  if (bgImg && bgImg !== 'none' && UNSUPPORTED_COLOR_FN_RE.test(bgImg)) {
    const sanitizedBgImg = sanitizeCssTextModernColors(bgImg);
    if (UNSUPPORTED_COLOR_FN_RE.test(sanitizedBgImg)) {
      const bgCol = resolveCssColorToRgba(cs.backgroundColor) || '#ffffff';
      el.style.setProperty('background-image', 'none', 'important');
      el.style.setProperty('background-color', bgCol, 'important');
    } else {
      el.style.setProperty('background-image', sanitizedBgImg, 'important');
    }
  }

  const listImg = cs.listStyleImage;
  if (listImg && listImg !== 'none' && UNSUPPORTED_COLOR_FN_RE.test(listImg)) {
    el.style.setProperty('list-style-image', 'none', 'important');
  }

  const boxShadow = cs.boxShadow;
  if (boxShadow && boxShadow !== 'none' && UNSUPPORTED_COLOR_FN_RE.test(boxShadow)) {
    el.style.setProperty('box-shadow', 'none', 'important');
  }

  const textShadow = cs.textShadow;
  if (textShadow && textShadow !== 'none' && UNSUPPORTED_COLOR_FN_RE.test(textShadow)) {
    el.style.setProperty('text-shadow', 'none', 'important');
  }

  if (el instanceof SVGElement) {
    const fill = cs.fill;
    if (fill && UNSUPPORTED_COLOR_FN_RE.test(fill)) {
      const safeFill = resolveCssColorToRgba(fill);
      if (safeFill) el.style.setProperty('fill', safeFill, 'important');
    }
    const stroke = cs.stroke;
    if (stroke && UNSUPPORTED_COLOR_FN_RE.test(stroke)) {
      const safeStroke = resolveCssColorToRgba(stroke);
      if (safeStroke) el.style.setProperty('stroke', safeStroke, 'important');
    }
  }
}

function sanitizeClonedDocumentForHtml2Canvas(
  clonedDoc: Document,
  clonedRoot: HTMLElement,
  targetWidthPx: number,
  isLandscape: boolean,
  stripExternalLinks: boolean
): void {
  // 1. Force clean A4 viewport sizing inside the clone regardless of mobile screen width
  clonedDoc.documentElement.style.width = `${targetWidthPx}px`;
  clonedDoc.documentElement.style.maxWidth = 'none';
  clonedDoc.documentElement.style.backgroundColor = '#ffffff';
  clonedDoc.body.style.width = `${targetWidthPx}px`;
  clonedDoc.body.style.maxWidth = 'none';
  clonedDoc.body.style.margin = '0';
  clonedDoc.body.style.padding = '0';
  clonedDoc.body.style.backgroundColor = '#ffffff';
  clonedDoc.body.style.color = '#192A24';
  clonedDoc.body.style.overflow = 'visible';

  // 2. Sanitize both <link rel="stylesheet"> (production) and <style> (dev) sheets
  sanitizeStylesheetsInClonedDoc(clonedDoc, stripExternalLinks);

  // Inject hard resets for animations, backdrop-blur, and print-hidden chrome inside the clone
  const overrideStyle = clonedDoc.createElement('style');
  overrideStyle.textContent = `
    *, *::before, *::after {
      animation: none !important;
      transition: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
    .print\\:hidden, .no-print, .print-hidden {
      display: none !important;
    }
    .pdf-capture-landscape-force {
      width: ${targetWidthPx}px !important;
      max-width: ${targetWidthPx}px !important;
    }
  `;
  clonedDoc.head.appendChild(overrideStyle);

  // 3. Unclip scrollable & fixed modal ancestors cleanly so full page captures from (0, 0)
  let ancestor: HTMLElement | null = clonedRoot.parentElement;
  while (ancestor && ancestor !== clonedDoc.body) {
    ancestor.style.overflow = 'visible';
    ancestor.style.overflowX = 'visible';
    ancestor.style.overflowY = 'visible';
    ancestor.style.maxHeight = 'none';
    ancestor.style.height = 'auto';
    ancestor.style.maxWidth = 'none';
    ancestor.style.width = 'auto';
    ancestor.style.padding = '0';
    ancestor.style.margin = '0';
    ancestor.style.border = 'none';
    ancestor.style.background = 'transparent';
    ancestor.style.boxShadow = 'none';
    ancestor.style.transform = 'none';
    ancestor.style.position = 'static';
    ancestor.style.display = 'block';
    ancestor.scrollTop = 0;
    ancestor.scrollLeft = 0;
    ancestor = ancestor.parentElement;
  }

  // 4. Size target root explicitly to exact A4 desktop width
  clonedRoot.style.width = `${targetWidthPx}px`;
  clonedRoot.style.maxWidth = `${targetWidthPx}px`;
  clonedRoot.style.minWidth = `${targetWidthPx}px`;
  clonedRoot.style.margin = '0';
  clonedRoot.style.boxShadow = 'none';
  clonedRoot.style.overflow = 'visible';
  if (isLandscape) {
    clonedRoot.classList.add('pdf-capture-landscape-force');
  }

  // Ensure horizontally scrollable wrappers expand cleanly at A4 desktop width
  const overflowContainers = Array.from(
    clonedRoot.querySelectorAll<HTMLElement>('.overflow-x-auto, .overflow-y-auto, .overflow-hidden')
  );
  for (const box of overflowContainers) {
    box.style.overflow = 'visible';
    box.style.maxHeight = 'none';
  }

  // 5. Walk root document & target subtree and normalize any computed modern color functions
  const cloneWin = clonedDoc.defaultView || window;
  normalizeElementModernColors(clonedDoc.documentElement, cloneWin);
  normalizeElementModernColors(clonedDoc.body, cloneWin);
  normalizeElementModernColors(clonedRoot, cloneWin);

  const descendants = Array.from(clonedRoot.querySelectorAll<HTMLElement>('*'));
  for (const el of descendants) {
    normalizeElementModernColors(el, cloneWin);
  }
}

function normalizeMargins(margin?: number | [number, number, number, number]): [number, number, number, number] {
  if (typeof margin === 'number') {
    return [margin, margin, margin, margin];
  }
  if (Array.isArray(margin) && margin.length === 4) {
    return margin;
  }
  return [6, 6, 6, 6];
}

function resolveOrientation(
  element: HTMLElement,
  requested?: 'auto' | 'portrait' | 'landscape'
): 'portrait' | 'landscape' {
  if (requested === 'portrait' || requested === 'landscape') {
    return requested;
  }
  if (
    element.querySelector('.presentation-slide-page, [data-pdf-orientation="landscape"]') ||
    element.dataset.pdfOrientation === 'landscape'
  ) {
    return 'landscape';
  }
  if (element.scrollWidth > 960 && element.scrollWidth > element.clientHeight * 1.15) {
    return 'landscape';
  }
  return 'portrait';
}

function collectVisibleExplicitPages(root: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>('[data-pdf-page], .presentation-slide-page, .a4-document-page')
  );

  const visible = candidates.filter((el) => {
    if (el.classList.contains('hidden')) return false;
    let cur: HTMLElement | null = el;
    while (cur && cur !== root.parentElement) {
      const style = window.getComputedStyle(cur);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
      cur = cur.parentElement;
    }
    return true;
  });

  return visible.filter(
    (el) => !visible.some((other) => other !== el && other.contains(el))
  );
}

async function runSingleHtml2CanvasCapture(
  el: HTMLElement,
  targetWidthPx: number,
  isLandscape: boolean,
  scale: number,
  stripExternalLinks: boolean
): Promise<HTMLCanvasElement> {
  const markerAttr = 'data-pdf-capture-target';
  const markerVal = `cap_${Math.random().toString(36).slice(2, 10)}`;
  el.setAttribute(markerAttr, markerVal);

  const windowWidth = isLandscape ? 1240 : 920;

  try {
    return await html2canvas(el, {
      scale,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      imageTimeout: stripExternalLinks ? 1500 : 4000,
      removeContainer: true,
      windowWidth,
      scrollX: 0,
      scrollY: 0,
      ignoreElements: (node: Element) => {
        if (node.tagName === 'SCRIPT' || node.tagName === 'NOSCRIPT') {
          return true;
        }
        if (
          node instanceof HTMLElement &&
          (node.classList.contains('print:hidden') ||
            node.classList.contains('no-print') ||
            node.classList.contains('print-hidden'))
        ) {
          return true;
        }
        // Skip everything inside <body> outside el's ancestor/descendant chain
        // (avoids cloning/rendering background app views and other slides on every page capture)
        if (
          node !== el &&
          document.body &&
          document.body.contains(node) &&
          !el.contains(node) &&
          !node.contains(el)
        ) {
          return true;
        }
        return false;
      },
      onclone: (clonedDoc: Document) => {
        const clonedTarget = clonedDoc.querySelector<HTMLElement>(`[${markerAttr}="${markerVal}"]`);
        if (clonedTarget) {
          clonedTarget.removeAttribute(markerAttr);
          sanitizeClonedDocumentForHtml2Canvas(
            clonedDoc,
            clonedTarget,
            targetWidthPx,
            isLandscape,
            stripExternalLinks
          );
        }
      },
    });
  } finally {
    el.removeAttribute(markerAttr);
  }
}

async function captureElementCanvas(
  el: HTMLElement,
  targetWidthPx: number,
  isLandscape: boolean,
  scale: number
): Promise<HTMLCanvasElement> {
  try {
    const canvas = await runSingleHtml2CanvasCapture(el, targetWidthPx, isLandscape, scale, false);
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      return canvas;
    }
  } catch (err) {
    console.warn('Primary PDF capture pass failed, retrying with hardened fallback:', err);
  }

  // Fallback capture pass: strip external font/sheet links and capture at safe 1.25x scale
  return runSingleHtml2CanvasCapture(el, targetWidthPx, isLandscape, Math.min(scale, 1.25), true);
}

function triggerBlobPdfDownload(doc: jsPDF, safeFilename: string): boolean {
  try {
    const pdfArrayBuffer = doc.output('arraybuffer');
    const blob = new Blob([pdfArrayBuffer], { type: 'application/pdf' });

    // Legacy Edge/IE support if present
    const nav = navigator as Navigator & { msSaveOrOpenBlob?: (b: Blob, name: string) => boolean };
    if (typeof nav.msSaveOrOpenBlob === 'function') {
      nav.msSaveOrOpenBlob(blob, safeFilename);
      return true;
    }

    const url = URL.createObjectURL(blob);
    const previousUrl = lastGeneratedPdf?.url;
    lastGeneratedPdf = {
      filename: safeFilename,
      url,
      createdAt: Date.now(),
    };

    if (previousUrl && previousUrl !== url) {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(previousUrl);
        } catch {
          // ignore
        }
      }, 15000);
    }

    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    link.type = 'application/pdf';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();

    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
    }, 1000);

    // Keep blob URL valid for 3 minutes so slow mobile download managers or manual retry links succeed
    window.setTimeout(() => {
      if (lastGeneratedPdf?.url === url) {
        lastGeneratedPdf = null;
      }
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }, 180000);

    return true;
  } catch (err) {
    console.warn('Blob PDF link download fallback to doc.save:', err);
    try {
      doc.save(safeFilename);
      return true;
    } catch (saveErr) {
      console.error('jsPDF save also failed:', saveErr);
      return false;
    }
  }
}

export async function downloadElementAsPdf(
  element: HTMLElement | null,
  filename = 'banquet-document.pdf',
  options: PdfExportOptions = {}
): Promise<boolean> {
  if (!element) {
    return false;
  }

  const safeFilename = (filename || options.filename || 'banquet-document.pdf').endsWith('.pdf')
    ? (filename || options.filename || 'banquet-document.pdf')
    : `${filename || options.filename}.pdf`;

  const orientation = resolveOrientation(element, options.orientation);
  const isLandscape = orientation === 'landscape';
  const targetWidthPx = isLandscape ? A4_LANDSCAPE_PX : A4_PORTRAIT_PX;
  const [mTop, mRight, mBottom, mLeft] = normalizeMargins(options.margin);
  const format = options.format || 'a4';

  const explicitPages = collectVisibleExplicitPages(element);
  const pagesToCapture = explicitPages.length > 0 ? explicitPages : [element];
  const isMultiSlideDeck = pagesToCapture.length >= 3;

  // Keep canvas memory safe on mobile browsers while staying crisp on A4
  const isNarrowDevice = typeof window !== 'undefined' && window.innerWidth < 768;
  const scale = options.scale ?? (isMultiSlideDeck || isNarrowDevice ? 1.5 : 2);
  const timeoutMs =
    options.timeoutMs ?? (isMultiSlideDeck ? Math.max(45000, pagesToCapture.length * 8000) : 25000);

  const runPdfExport = async (): Promise<boolean> => {
    const doc = new jsPDF({
      orientation,
      unit: 'mm',
      format,
      compress: true,
    });

    const pageWidthMm = doc.internal.pageSize.getWidth();
    const pageHeightMm = doc.internal.pageSize.getHeight();
    const usableWidthMm = Math.max(20, pageWidthMm - mLeft - mRight);
    const usableHeightMm = Math.max(20, pageHeightMm - mTop - mBottom);

    let hasAddedFirstPage = false;

    for (let idx = 0; idx < pagesToCapture.length; idx++) {
      const pageEl = pagesToCapture[idx];
      const canvas = await captureElementCanvas(pageEl, targetWidthPx, isLandscape, scale);

      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        continue;
      }

      const imgData = canvas.toDataURL('image/jpeg', 0.94);

      if (pagesToCapture.length > 1) {
        if (hasAddedFirstPage) {
          doc.addPage(format, orientation);
        }
        hasAddedFirstPage = true;

        let renderW = usableWidthMm;
        let renderH = (canvas.height * renderW) / canvas.width;

        if (renderH > usableHeightMm) {
          const ratio = usableHeightMm / renderH;
          renderH = usableHeightMm;
          renderW = renderW * ratio;
        }

        const offsetX = mLeft + (usableWidthMm - renderW) / 2;
        const offsetY = mTop + Math.max(0, (usableHeightMm - renderH) / 2);
        doc.addImage(imgData, 'JPEG', offsetX, offsetY, renderW, renderH, undefined, 'FAST');
      } else {
        const naturalRenderH = (canvas.height * usableWidthMm) / canvas.width;

        if (naturalRenderH <= usableHeightMm * 1.06) {
          hasAddedFirstPage = true;
          let renderW = usableWidthMm;
          let renderH = naturalRenderH;
          if (renderH > usableHeightMm) {
            const fitRatio = usableHeightMm / renderH;
            renderH = usableHeightMm;
            renderW = renderW * fitRatio;
          }
          const offsetX = mLeft + (usableWidthMm - renderW) / 2;
          doc.addImage(imgData, 'JPEG', offsetX, mTop, renderW, renderH, undefined, 'FAST');
        } else {
          const pxPerMm = canvas.width / usableWidthMm;
          const sliceHeightPx = Math.max(100, Math.floor(usableHeightMm * pxPerMm));
          let yOffsetPx = 0;

          while (yOffsetPx < canvas.height) {
            const remainingPx = canvas.height - yOffsetPx;
            const currentSlicePx = Math.min(sliceHeightPx, remainingPx);

            const sliceCanvas = document.createElement('canvas');
            sliceCanvas.width = canvas.width;
            sliceCanvas.height = currentSlicePx;
            const sliceCtx = sliceCanvas.getContext('2d');
            if (sliceCtx) {
              sliceCtx.fillStyle = '#ffffff';
              sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
              sliceCtx.drawImage(
                canvas,
                0,
                yOffsetPx,
                canvas.width,
                currentSlicePx,
                0,
                0,
                canvas.width,
                currentSlicePx
              );

              if (hasAddedFirstPage) {
                doc.addPage(format, orientation);
              }
              hasAddedFirstPage = true;

              const sliceMmH = currentSlicePx / pxPerMm;
              const sliceImg = sliceCanvas.toDataURL('image/jpeg', 0.94);
              doc.addImage(sliceImg, 'JPEG', mLeft, mTop, usableWidthMm, sliceMmH, undefined, 'FAST');
            }

            yOffsetPx += currentSlicePx;
          }
        }
      }

      // Yield to browser main thread between pages so UI spinner stays responsive
      if (idx < pagesToCapture.length - 1) {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      }
    }

    if (!hasAddedFirstPage) {
      return false;
    }

    return triggerBlobPdfDownload(doc, safeFilename);
  };

  let timeoutHandle: number | undefined;
  try {
    const timeoutPromise = new Promise<boolean>((_, reject) => {
      timeoutHandle = window.setTimeout(() => {
        reject(new Error(`PDF generation timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    return await Promise.race([runPdfExport(), timeoutPromise]);
  } catch (error) {
    console.error('Direct A4 PDF generation failed or timed out:', error);
    return false;
  } finally {
    if (timeoutHandle !== undefined) {
      window.clearTimeout(timeoutHandle);
    }
  }
}
