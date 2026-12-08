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

// 96 DPI A4 pixel widths so mobile 375px screens render true desktop A4 proportions
const A4_PORTRAIT_PX = 794;
const A4_LANDSCAPE_PX = 1123;

let sharedColorCtx: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, string>();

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

function sanitizeCssTextModernColors(cssText: string): string {
  if (!UNSUPPORTED_COLOR_FN_RE.test(cssText)) return cssText;

  // Iteratively resolve balanced modern color functions from innermost outward
  let output = cssText;
  const fnNames = ['oklch', 'oklab', 'lch', 'lab', 'color-mix', 'light-dark', 'color'];

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    let i = 0;
    let result = '';

    while (i < output.length) {
      let matchedFn: string | null = null;
      const lowerSlice = output.slice(i, i + 12).toLowerCase();

      for (const fn of fnNames) {
        if (lowerSlice.startsWith(`${fn}(`)) {
          // Ensure word boundary before function name (not part of another identifier)
          const prevChar = i > 0 ? output[i - 1] : '';
          if (!/[a-zA-Z0-9_-]/.test(prevChar)) {
            matchedFn = fn;
            break;
          }
        }
      }

      if (!matchedFn) {
        result += output[i];
        i++;
        continue;
      }

      // Find matching closing parenthesis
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
        result += output[i];
        i++;
        continue;
      }

      const fullExpr = output.slice(i, j + 1);
      // Skip unresolved CSS variables; computed element styles handle those
      if (fullExpr.includes('var(')) {
        result += matchedFn === 'color-mix' ? 'rgba(35, 107, 80, 0.12)' : '#192A24';
        changed = true;
      } else {
        const resolved = resolveCssColorToRgba(fullExpr);
        if (resolved) {
          result += resolved;
          changed = true;
        } else {
          result += matchedFn === 'color-mix' ? 'rgba(35, 107, 80, 0.12)' : '#192A24';
          changed = true;
        }
      }
      i = j + 1;
    }

    output = result;
    if (!changed || !UNSUPPORTED_COLOR_FN_RE.test(output)) break;
  }

  return output;
}

function sanitizeClonedDocumentForHtml2Canvas(
  clonedDoc: Document,
  clonedRoot: HTMLElement,
  targetWidthPx: number,
  isLandscape: boolean
): void {
  // 1. Force desktop A4 viewport sizing inside the clone regardless of mobile screen width
  clonedDoc.documentElement.style.width = `${targetWidthPx}px`;
  clonedDoc.documentElement.style.maxWidth = 'none';
  clonedDoc.body.style.width = `${targetWidthPx}px`;
  clonedDoc.body.style.maxWidth = 'none';
  clonedDoc.body.style.margin = '0';
  clonedDoc.body.style.padding = '0';
  clonedDoc.body.style.backgroundColor = '#ffffff';
  clonedDoc.body.style.overflow = 'visible';

  // 2. Sanitize inline <style> rules and Tailwind v4 compiled sheets containing oklch/oklab/color-mix
  const styleNodes = Array.from(clonedDoc.querySelectorAll('style'));
  for (const styleEl of styleNodes) {
    if (styleEl.textContent && UNSUPPORTED_COLOR_FN_RE.test(styleEl.textContent)) {
      styleEl.textContent = sanitizeCssTextModernColors(styleEl.textContent);
    }
  }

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

  // 3. Unclip scrollable modal ancestors so full height captures cleanly
  let ancestor: HTMLElement | null = clonedRoot.parentElement;
  while (ancestor && ancestor !== clonedDoc.body) {
    ancestor.style.overflow = 'visible';
    ancestor.style.overflowX = 'visible';
    ancestor.style.overflowY = 'visible';
    ancestor.style.maxHeight = 'none';
    ancestor.style.height = 'auto';
    ancestor.style.maxWidth = 'none';
    ancestor.style.transform = 'none';
    ancestor.style.position = 'static';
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

  // 5. Walk cloned nodes and normalize any computed modern color functions + drop heavy shadows
  const cloneWin = clonedDoc.defaultView || window;
  const allElements: HTMLElement[] = [
    clonedRoot,
    ...Array.from(clonedRoot.querySelectorAll<HTMLElement>('*')),
  ];

  for (const el of allElements) {
    let cs: CSSStyleDeclaration | null = null;
    try {
      cs = cloneWin.getComputedStyle(el);
    } catch {
      continue;
    }
    if (!cs || cs.display === 'none') continue;

    // Color properties html2canvas parses
    const colorProps: Array<[keyof CSSStyleDeclaration, string]> = [
      ['color', 'color'],
      ['backgroundColor', 'background-color'],
      ['borderTopColor', 'border-top-color'],
      ['borderRightColor', 'border-right-color'],
      ['borderBottomColor', 'border-bottom-color'],
      ['borderLeftColor', 'border-left-color'],
      ['outlineColor', 'outline-color'],
      ['textDecorationColor', 'text-decoration-color'],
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

    // Background-image gradients with oklch/oklab/color-mix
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

    // Box shadows can carry Tailwind v4 oklch/color-mix tokens
    const boxShadow = cs.boxShadow;
    if (boxShadow && boxShadow !== 'none' && UNSUPPORTED_COLOR_FN_RE.test(boxShadow)) {
      el.style.setProperty('box-shadow', 'none', 'important');
    }

    // SVG attributes/styles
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
  // Auto-detect wide presentations or wide 12-month tables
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

  // Filter out hidden elements (e.g. Tailwind 'hidden' / display:none tabs in BanquetPartyA4Sheet)
  // and keep top-level page nodes (avoid capturing nested children that also match)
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

async function captureElementCanvas(
  el: HTMLElement,
  targetWidthPx: number,
  isLandscape: boolean,
  scale: number
): Promise<HTMLCanvasElement> {
  // Ensure an id/marker attribute so we locate the exact element inside html2canvas's cloned doc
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
      imageTimeout: 4000,
      removeContainer: true,
      windowWidth,
      onclone: (clonedDoc: Document) => {
        const clonedTarget = clonedDoc.querySelector<HTMLElement>(`[${markerAttr}="${markerVal}"]`);
        if (clonedTarget) {
          clonedTarget.removeAttribute(markerAttr);
          sanitizeClonedDocumentForHtml2Canvas(clonedDoc, clonedTarget, targetWidthPx, isLandscape);
        }
      },
    });
  } finally {
    el.removeAttribute(markerAttr);
  }
}

function triggerBlobPdfDownload(doc: jsPDF, safeFilename: string): boolean {
  try {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      URL.revokeObjectURL(url);
    }, 1500);
    return true;
  } catch {
    try {
      doc.save(safeFilename);
      return true;
    } catch {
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
  const timeoutMs = options.timeoutMs ?? (isMultiSlideDeck ? 28000 : 16000);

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
        // Multi-slide / explicit multi-page mode: fit cleanly inside a single A4 page per slide/section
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
        // Single long container mode: fit neatly if <= 6% overflow, otherwise slice cleanly across A4 pages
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
          // Paginate long single-container report onto clean A4 slices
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

      // Yield to browser main thread between pages so UI spinner never freezes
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

    const result = await Promise.race([runPdfExport(), timeoutPromise]);
    return result;
  } catch (error) {
    console.warn('Direct A4 PDF generation failed or timed out:', error);
    return false;
  } finally {
    if (timeoutHandle !== undefined) {
      window.clearTimeout(timeoutHandle);
    }
  }
}
