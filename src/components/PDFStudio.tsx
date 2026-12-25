import React, { useState, useRef, useEffect, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument } from 'pdf-lib';
// @ts-ignore
import * as pdfWorkerModule from 'pdfjs-dist/build/pdf.worker.min.mjs';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Highlighter,
  Pen,
  Eraser,
  StickyNote,
  Square,
  Circle,
  Type,
  Undo2,
  Redo2,
  Download,
  Printer,
  BookOpen,
  Search,
  Maximize2,
  Minimize2,
  FileText,
  Copy,
  Trash2,
  Layers,
  Image as ImageIcon,
  Check,
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  FolderOpen,
  Move,
  Pin,
  PinOff,
  PanelTop,
  PanelBottom,
  PanelLeft,
  PanelRight
} from 'lucide-react';
import {
  base64ToUint8Array,
  extractFullPdfText,
  isLikelyUuidOrNoiseTitle,
  setCachedPdfText,
} from '../services/pdfTextCache';

// Configure offline in-memory worker & offline assets for pdfjs so it never fails on file:/// or CORS
if (typeof window !== 'undefined') {
  try {
    const handler =
      (pdfWorkerModule as any).WorkerMessageHandler ||
      pdfWorkerModule;
    (window as any).pdfjsWorker = { WorkerMessageHandler: handler };
    (globalThis as any).pdfjsWorker = { WorkerMessageHandler: handler };
    pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
  } catch (e) {
    console.warn('PDF Worker setup warning:', e);
  }
}

interface AnnotationStroke {
  id: string;
  page: number;
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

interface StickyNoteItem {
  id: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  bgColor: string;
  textColor: string;
}

interface ShapeItem {
  id: string;
  page: number;
  type: 'rectangle' | 'circle';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  fillColor?: string;
  lineWidth: number;
}

interface PDFStudioProps {
  tabId?: string;
  documentTitle?: string;
  fileUrl?: string;
  initialPagesCount?: number;
  onClose?: () => void;
  onOpenFile?: (url: string, title: string) => void;
  onOpenNewTab?: (url: string) => void;
  onTextExtracted?: (text: string, pageCount: number, metaTitle?: string) => void;
}

const STICKY_BG_COLORS = [
  { name: 'Yellow', bg: '#fef08a', text: '#713f12' },
  { name: 'Peach', bg: '#fed7aa', text: '#7c2d12' },
  { name: 'Mint', bg: '#bbf7d0', text: '#14532d' },
  { name: 'Sky', bg: '#bae6fd', text: '#1e3a8a' },
  { name: 'Lavender', bg: '#e9d5ff', text: '#581c87' }
];

const PEN_COLORS = ['#18181b', '#ef4444', '#3b82f6', '#10b981', '#8b5cf6'];
const HIGHLIGHTER_COLORS = ['#fde047', '#86efac', '#f472b6', '#7dd3fc', '#fdba74'];

export const PDFStudio: React.FC<PDFStudioProps> = ({
  tabId,
  documentTitle = 'Document Reader & Studio.pdf',
  fileUrl,
  initialPagesCount = 1,
  onClose,
  onOpenFile,
  onOpenNewTab,
  onTextExtracted
}) => {
  const [activeFileUrl, setActiveFileUrl] = useState<string | undefined>(fileUrl);
  const [localDocTitle, setLocalDocTitle] = useState<string>(documentTitle);

  // PDF Document state from pdfjsLib
  const [pdfDoc, setPdfDoc] = useState<any | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false);
  const [docLoadError, setDocLoadError] = useState<string | null>(null);

  // Navigation & View State
  const [currentPage, setCurrentPage] = useState(1);
  const [pagesCount, setPagesCount] = useState(initialPagesCount);
  const [pageOrder, setPageOrder] = useState<number[]>(() =>
    Array.from({ length: Math.max(1, initialPagesCount) }, (_, i) => i + 1)
  );
  const [draggedPageId, setDraggedPageId] = useState<number | null>(null);
  const [dropTargetPageId, setDropTargetPageId] = useState<number | null>(null);
  const [rotations, setRotations] = useState<{ [page: number]: number }>({});
  const [zoom, setZoom] = useState(1.0);
  const [viewMode, setViewMode] = useState<'single' | 'two-page'>('single');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isToolbarPinned, setIsToolbarPinned] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('mark_pdf_toolbar_pinned');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  const [toolbarDock, setToolbarDock] = useState<'top' | 'bottom' | 'left' | 'right'>(() => {
    try {
      const v = localStorage.getItem('mark_pdf_toolbar_dock');
      if (v === 'top' || v === 'bottom' || v === 'left' || v === 'right') return v;
    } catch {}
    return 'top';
  });
  const [isToolbarRevealed, setIsToolbarRevealed] = useState(false);
  const hideToolbarTimerRef = useRef<number | null>(null);
  const isHoveringToolbarRef = useRef(false);
  const pinchZoomRef = useRef<number>(1.0);
  const pinchRafRef = useRef<number | null>(null);

  // Active Tool
  const [activeTool, setActiveTool] = useState<
    'select' | 'pen' | 'highlighter' | 'eraser' | 'stickynote' | 'rect' | 'circle'
  >('select');
  const [activeColor, setActiveColor] = useState('#f59e0b');
  const [strokeWidth, setStrokeWidth] = useState(3);

  // Annotations, Notes & Shapes
  const [strokes, setStrokes] = useState<AnnotationStroke[]>([]);
  const [notes, setNotes] = useState<StickyNoteItem[]>([]);
  const [shapes, setShapes] = useState<ShapeItem[]>([]);

  // Undo / Redo History
  const [history, setHistory] = useState<
    { strokes: AnnotationStroke[]; notes: StickyNoteItem[]; shapes: ShapeItem[] }[]
  >([]);
  const [redoList, setRedoList] = useState<
    { strokes: AnnotationStroke[]; notes: StickyNoteItem[]; shapes: ShapeItem[] }[]
  >([]);

  // Search in Document
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [allMatches, setAllMatches] = useState<
    { id: number; page: number; indexOnPage: number; text: string }[]
  >([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);
  const [isSearching, setIsSearching] = useState(false);

  // Modals & Panels
  const [showPageManager, setShowPageManager] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<'idle' | 'saved' | 'error'>('idle');
  const [isPrinting, setIsPrinting] = useState(false);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);

  // Active Dragging Note / Shape
  const [resizingNoteId, setResizingNoteId] = useState<string | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number; origW: number; origH: number }>({
    x: 0,
    y: 0,
    origX: 0,
    origY: 0,
    origW: 0,
    origH: 0
  });

  // Canvas Refs, Annotation Layers & Page dimensions
  const pdfRootRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const prevSingleZoomRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isDrawingRef = useRef(false);
  const currentStrokeRef = useRef<{ x: number; y: number }[]>([]);
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const bgCanvasRefs = useRef<{ [page: number]: HTMLCanvasElement | null }>({});
  const overlayCanvasRefs = useRef<{ [page: number]: HTMLCanvasElement | null }>({});
  const textLayerRefs = useRef<{ [page: number]: HTMLDivElement | null }>({});
  const annotationLayerRefs = useRef<{ [page: number]: HTMLDivElement | null }>({});
  const pageContainerRefs = useRef<{ [page: number]: HTMLDivElement | null }>({});
  const renderTasksRef = useRef<{ [page: number]: any }>({});
  const renderedPagesRef = useRef<{ [page: number]: string }>({});
  const inViewPagesRef = useRef<Set<number>>(new Set([1, 2]));
  const suppressScrollSyncRef = useRef<number>(0);
  const scrollToPageRef = useRef<(pageNum: number) => void>(() => {});
  const searchSeqRef = useRef<number>(0);
  const pageTextItemsCacheRef = useRef<Map<number, Array<{ str: string; x: number; y: number; hasEOL: boolean }>>>(new Map());
  const searchQueryRef = useRef<string>('');
  const activeMatchIdxRef = useRef<number>(0);
  const allMatchesRef = useRef<Array<{ id: number; page: number; indexOnPage: number; text: string }>>([]);
  const handlePrintRef = useRef<() => void>(() => {});
  const handleDownloadRef = useRef<() => void>(() => {});
  const onTextExtractedRef = useRef(onTextExtracted);
  onTextExtractedRef.current = onTextExtracted;
  const documentTitleRef = useRef(documentTitle);
  documentTitleRef.current = documentTitle;
  const tabIdRef = useRef(tabId);
  tabIdRef.current = tabId;
  const [pageDimensions, setPageDimensions] = useState<{ [page: number]: { width: number; height: number } }>({});

  // 1. Load PDF Document via pdfjsLib
  const loadPdf = useCallback(async (targetUrl: string) => {
    setIsLoadingDoc(true);
    setDocLoadError(null);

    try {
      let loadingTask: any;

      const docParams = {
        cMapUrl: './cmaps/',
        cMapPacked: true,
        standardFontDataUrl: './standard_fonts/'
      };

      const cleanTargetUrl = targetUrl.split('#')[0];
      const isLocalPath = cleanTargetUrl.startsWith('file:') || /^[a-zA-Z]:[/\\]/.test(cleanTargetUrl);
      const isRemoteHttp = cleanTargetUrl.startsWith('http://') || cleanTargetUrl.startsWith('https://');
      const api = window.markAPI || window.electronAPI;
      if (isLocalPath && api?.readLocalFile) {
        // Read directly through native IPC to avoid file:/// CORS restrictions
        const result = await api.readLocalFile(cleanTargetUrl);
        if (result.success && result.data) {
          const uint8 = new Uint8Array(result.data);
          loadingTask = pdfjsLib.getDocument({ data: uint8, ...docParams });
        } else {
          loadingTask = pdfjsLib.getDocument({ url: cleanTargetUrl, ...docParams });
        }
      } else if (isRemoteHttp && api?.fetchRemotePdf) {
        // Fetch via native Rust HTTP client to bypass website CORS restrictions
        const res = await api.fetchRemotePdf(cleanTargetUrl);
        if (res.ok && res.base64Data) {
          const uint8 = base64ToUint8Array(res.base64Data);
          if (res.fileName && isLikelyUuidOrNoiseTitle(documentTitleRef.current)) {
            setLocalDocTitle(res.fileName);
          }
          loadingTask = pdfjsLib.getDocument({ data: uint8, ...docParams });
        } else {
          throw new Error(res.error || 'Failed to fetch remote PDF');
        }
      } else {
        loadingTask = pdfjsLib.getDocument({ url: cleanTargetUrl, ...docParams });
      }

      const doc = await loadingTask.promise;

      // Pre-read page 1 dimensions and compute optimal comfortable reading zoom before setting pdfDoc
      let optimalFit = 1.3;
      try {
        const page1 = await doc.getPage(1);
        const vp = page1.getViewport({ scale: 1.0 });
        setPageDimensions({ 1: { width: vp.width, height: vp.height } });

        const containerWidth = containerRef.current?.clientWidth || window.innerWidth - 300;
        if (containerWidth > 400 && vp.width > 0) {
          optimalFit = Math.min(1.8, Math.max(1.1, parseFloat(((containerWidth - 96) / vp.width).toFixed(2))));
        }
      } catch {}

      renderedPagesRef.current = {};
      pageTextItemsCacheRef.current.clear();
      inViewPagesRef.current = new Set([1, 2]);
      setZoom(optimalFit);
      setPagesCount(doc.numPages);
      setPageOrder(Array.from({ length: doc.numPages }, (_, i) => i + 1));
      setCurrentPage(1);
      setPdfDoc(doc);

      // Extract full text across all pages in background for Talk with Tabs
      extractFullPdfText(doc)
        .then((extracted) => {
          setCachedPdfText(tabIdRef.current, {
            url: cleanTargetUrl,
            text: extracted.text,
            pageCount: extracted.pageCount,
            title: extracted.title,
            updatedAt: Date.now(),
          });
          if (extracted.title && isLikelyUuidOrNoiseTitle(documentTitleRef.current)) {
            setLocalDocTitle(extracted.title);
          }
          onTextExtractedRef.current?.(extracted.text, extracted.pageCount, extracted.title);
        })
        .catch(() => {});
    } catch (err: any) {
      console.warn('Failed to load PDF via pdfjs:', err);
      setDocLoadError(err.message || 'Failed to render PDF document');
    } finally {
      setIsLoadingDoc(false);
    }
  }, []);

  useEffect(() => {
    if (fileUrl) {
      setActiveFileUrl(fileUrl);
      setLocalDocTitle(documentTitleRef.current);
      loadPdf(fileUrl);
    }
  }, [fileUrl, loadPdf]);

  // Sync latest search refs for lazy-rendered pages
  searchQueryRef.current = searchQuery;
  activeMatchIdxRef.current = activeMatchIdx;
  allMatchesRef.current = allMatches;

  const buildSearchRegex = (rawQuery: string): RegExp | null => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return null;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    try {
      return new RegExp(escaped, 'gi');
    } catch {
      return null;
    }
  };

  // Deduplicate overlapping identical text items emitted by PDFs for faux-bold / drop-shadow effects
  const getDeduplicatedPageItems = useCallback(
    async (pageNum: number): Promise<Array<{ str: string; x: number; y: number; hasEOL: boolean }>> => {
      const cached = pageTextItemsCacheRef.current.get(pageNum);
      if (cached) return cached;
      if (!pdfDoc) return [];
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const deduped: Array<{ str: string; x: number; y: number; hasEOL: boolean }> = [];
      for (const rawItem of textContent.items as any[]) {
        const str = typeof rawItem?.str === 'string' ? rawItem.str : '';
        if (!str) {
          if (rawItem?.hasEOL && deduped.length > 0) {
            deduped[deduped.length - 1].hasEOL = true;
          }
          continue;
        }
        const x = Array.isArray(rawItem.transform) ? Number(rawItem.transform[4]) || 0 : 0;
        const y = Array.isArray(rawItem.transform) ? Number(rawItem.transform[5]) || 0 : 0;
        const norm = str.trim().toLowerCase();
        if (norm) {
          const isDuplicate = deduped.some(
            (prev) =>
              prev.str.trim().toLowerCase() === norm &&
              Math.abs(prev.x - x) < 3.0 &&
              Math.abs(prev.y - y) < 3.0
          );
          if (isDuplicate) continue;
        }
        deduped.push({ str, x, y, hasEOL: Boolean(rawItem?.hasEOL) });
      }
      pageTextItemsCacheRef.current.set(pageNum, deduped);
      return deduped;
    },
    [pdfDoc]
  );

  // Apply Search Highlights to rendered TextLayer on a page (supports split spans, nested .markedContent, & deduplicates faux-bold overlays)
  const applyHighlightsToPage = useCallback(
    (
      pageNum: number,
      query: string,
      activeIdx: number,
      matches: { id: number; page: number; indexOnPage: number; text: string }[]
    ) => {
      const textContainer = textLayerRefs.current[pageNum];
      if (!textContainer) return;

      const allSpans = Array.from(
        textContainer.querySelectorAll('span:not(.pdf-search-match)')
      ) as HTMLSpanElement[];

      // Restore original text on every span first
      const uniqueSpans: HTMLSpanElement[] = [];
      const seenDomCoords: Array<{ text: string; left: string; top: string }> = [];
      for (const span of allSpans) {
        if (span.dataset.origText !== undefined) {
          span.textContent = span.dataset.origText;
        } else {
          span.dataset.origText = span.textContent || '';
        }
        const orig = span.dataset.origText || '';
        const norm = orig.trim().toLowerCase();
        if (!norm) continue;
        const left = span.style.left || '';
        const top = span.style.top || '';
        // Skip duplicate faux-bold DOM spans sitting at the exact same CSS position
        const isDup =
          (left || top) &&
          seenDomCoords.some(
            (p) =>
              p.text === norm &&
              Math.abs(parseFloat(p.left || '0') - parseFloat(left || '0')) < 0.8 &&
              Math.abs(parseFloat(p.top || '0') - parseFloat(top || '0')) < 0.8
          );
        if (isDup) continue;
        seenDomCoords.push({ text: norm, left, top });
        uniqueSpans.push(span);
      }

      const regex = buildSearchRegex(query);
      if (!regex) return;

      // Build continuous page string mapped back to each DOM span
      let fullText = '';
      const spanRanges: Array<{ span: HTMLSpanElement; start: number; end: number; text: string }> = [];
      for (const span of uniqueSpans) {
        const text = span.dataset.origText || '';
        const start = fullText.length;
        fullText += text;
        spanRanges.push({ span, start, end: fullText.length, text });
        fullText += ' '; // soft boundary so words in separate spans don't accidentally fuse
      }

      const hitRanges: Array<{ start: number; end: number }> = [];
      let m: RegExpExecArray | null;
      while ((m = regex.exec(fullText)) !== null) {
        if (m[0].length === 0) {
          regex.lastIndex++;
          continue;
        }
        hitRanges.push({ start: m.index, end: m.index + m[0].length });
      }
      if (hitRanges.length === 0) return;

      const activeMatch = matches[activeIdx];
      let scrollTarget: HTMLSpanElement | null = null;

      // Collect per-span highlight slices
      const slicesBySpan = new Map<HTMLSpanElement, Array<{ localStart: number; localEnd: number; isActive: boolean }>>();
      hitRanges.forEach((hit, hitIdx) => {
        const isActive = Boolean(
          activeMatch &&
            activeMatch.page === pageNum &&
            activeMatch.indexOnPage === hitIdx
        );
        for (const sr of spanRanges) {
          if (sr.end <= hit.start || sr.start >= hit.end) continue;
          const localStart = Math.max(0, hit.start - sr.start);
          const localEnd = Math.min(sr.text.length, hit.end - sr.start);
          if (localEnd <= localStart) continue;
          const list = slicesBySpan.get(sr.span) || [];
          list.push({ localStart, localEnd, isActive });
          slicesBySpan.set(sr.span, list);
        }
      });

      for (const sr of spanRanges) {
        const slices = slicesBySpan.get(sr.span);
        if (!slices || slices.length === 0) continue;
        slices.sort((a, b) => a.localStart - b.localStart);

        const frag = document.createDocumentFragment();
        let cursor = 0;
        for (const sl of slices) {
          const s = Math.max(cursor, sl.localStart);
          if (sl.localEnd <= s) continue;
          if (s > cursor) {
            frag.appendChild(document.createTextNode(sr.text.substring(cursor, s)));
          }
          const matchSpan = document.createElement('span');
          matchSpan.className = `pdf-search-match ${sl.isActive ? 'pdf-search-active' : ''}`;
          matchSpan.textContent = sr.text.substring(s, sl.localEnd);
          frag.appendChild(matchSpan);
          if (sl.isActive && !scrollTarget) {
            scrollTarget = matchSpan;
          }
          cursor = sl.localEnd;
        }
        if (cursor < sr.text.length) {
          frag.appendChild(document.createTextNode(sr.text.substring(cursor)));
        }
        sr.span.innerHTML = '';
        sr.span.appendChild(frag);
      }

      if (scrollTarget) {
        const target = scrollTarget;
        setTimeout(() => {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      }
    },
    []
  );

  // 2. Render PDF Pages on Background Canvas & TextLayer with Ultra-Crisp High-DPI Sharpness
  const renderPdfPage = useCallback(
    async (pageNum: number, canvas: HTMLCanvasElement) => {
      if (!pdfDoc) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        const rot = rotations[pageNum] || 0;

        // Base unscaled viewport for aspect ratio and dimensions
        const unscaledVp = page.getViewport({ scale: 1.0, rotation: rot });
        setPageDimensions((prev) => {
          if (prev[pageNum]?.width === unscaledVp.width && prev[pageNum]?.height === unscaledVp.height) {
            return prev;
          }
          return { ...prev, [pageNum]: { width: unscaledVp.width, height: unscaledVp.height } };
        });

        // 1. Calculate CSS viewport at current zoom level
        const cssViewport = page.getViewport({ scale: zoom, rotation: rot });

        // 2. High-DPI Super-Sampling factor (minimum 2.0x for retina-crisp vectors and text)
        const dpr = Math.max(window.devicePixelRatio || 1, 2.0);

        // 3. Render Viewport: Scaled by (zoom * dpr) so all vector glyphs, strokes, and images rasterize with ultra-sharp fidelity
        const renderViewport = page.getViewport({ scale: zoom * dpr, rotation: rot });

        // Safely cancel and await previous ongoing render task on this page so canvas is not locked
        if (renderTasksRef.current[pageNum]) {
          try {
            renderTasksRef.current[pageNum].cancel();
            await renderTasksRef.current[pageNum].promise.catch(() => {});
          } catch {}
          delete renderTasksRef.current[pageNum];
        }

        // Set canvas bitmap buffer to the high-DPI resolution
        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);

        // Set CSS display style to exact CSS display dimensions
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Fill background with clean opaque white
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const renderContext = {
          canvasContext: ctx,
          viewport: renderViewport
        };

        const renderTask = page.render(renderContext);
        renderTasksRef.current[pageNum] = renderTask;

        try {
          await renderTask.promise;
        } catch (err: any) {
          if (err?.name === 'RenderingCancelledException') {
            return;
          }
          throw err;
        } finally {
          delete renderTasksRef.current[pageNum];
        }

        // Render PDF.js TextLayer for native Chrome-like text selection and highlighting
        const textContainer = textLayerRefs.current[pageNum];
        if (textContainer) {
          textContainer.innerHTML = '';
          textContainer.style.width = `${Math.floor(cssViewport.width)}px`;
          textContainer.style.height = `${Math.floor(cssViewport.height)}px`;
          textContainer.style.setProperty('--scale-round-x', '1px');
          textContainer.style.setProperty('--scale-round-y', '1px');
          textContainer.style.setProperty('--total-scale-factor', `${zoom}`);
          textContainer.style.setProperty('--scale-factor', `${zoom}`);
          textContainer.style.setProperty('--min-font-size', '1');

          const textContent = await page.getTextContent();
          const textLayer = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textContainer,
            viewport: cssViewport
          });
          await textLayer.render();

          // Apply latest search highlights on newly rendered text layer
          applyHighlightsToPage(
            pageNum,
            searchQueryRef.current,
            activeMatchIdxRef.current,
            allMatchesRef.current
          );
        }

        // Render PDF Hyperlinks and Interactive Link Annotations
        const annotContainer = annotationLayerRefs.current[pageNum];
        if (annotContainer) {
          annotContainer.innerHTML = '';
          annotContainer.style.width = `${Math.floor(cssViewport.width)}px`;
          annotContainer.style.height = `${Math.floor(cssViewport.height)}px`;

          try {
            const annotations = await page.getAnnotations({ intent: 'display' });
            for (const annot of annotations) {
              if (annot.subtype === 'Link' && (annot.url || annot.dest)) {
                const p1 = cssViewport.convertToViewportPoint(annot.rect[0], annot.rect[1]);
                const p2 = cssViewport.convertToViewportPoint(annot.rect[2], annot.rect[3]);
                const left = Math.min(p1[0], p2[0]);
                const top = Math.min(p1[1], p2[1]);
                const width = Math.abs(p2[0] - p1[0]);
                const height = Math.abs(p2[1] - p1[1]);

                const linkEl = document.createElement('a');
                linkEl.className = 'pdf-hyperlink';
                linkEl.style.left = `${left}px`;
                linkEl.style.top = `${top}px`;
                linkEl.style.width = `${width}px`;
                linkEl.style.height = `${height}px`;

                const targetUrl = annot.url || '';
                if (targetUrl) {
                  linkEl.href = targetUrl;
                  linkEl.target = '_blank';
                  linkEl.rel = 'noopener noreferrer';
                  linkEl.title = targetUrl;
                  linkEl.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (targetUrl.startsWith('mailto:')) {
                      window.location.href = targetUrl;
                    } else if (onOpenNewTab) {
                      onOpenNewTab(targetUrl);
                    } else if (onOpenFile) {
                      onOpenFile(targetUrl, targetUrl);
                    } else {
                      window.open(targetUrl, '_blank');
                    }
                  };
                } else if (annot.dest) {
                  linkEl.title = 'Jump to section in document';
                  linkEl.onclick = async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      let explicitDest = annot.dest;
                      if (typeof explicitDest === 'string') {
                        explicitDest = await pdfDoc.getDestination(explicitDest);
                      }
                      if (explicitDest && explicitDest[0]) {
                        const targetIdx = await pdfDoc.getPageIndex(explicitDest[0]);
                        if (typeof targetIdx === 'number' && targetIdx >= 0) {
                          scrollToPageRef.current(targetIdx + 1);
                        }
                      }
                    } catch (err) {
                      console.warn('Failed to resolve internal destination:', err);
                    }
                  };
                }

                annotContainer.appendChild(linkEl);
              }
            }
          } catch (err) {
            console.warn(`Error loading annotations for page ${pageNum}:`, err);
          }
        }
      } catch (e: any) {
        if (e?.name !== 'RenderingCancelledException') {
          console.warn(`Error rendering page ${pageNum}:`, e);
        }
      }
    },
    [pdfDoc, zoom, rotations, searchQuery, activeMatchIdx, allMatches, applyHighlightsToPage, onOpenNewTab, onOpenFile]
  );

  const scrollToPage = useCallback((pageNum: number) => {
    const clamped = Math.max(1, Math.min(pagesCount, pageNum));
    suppressScrollSyncRef.current = Date.now() + 500;
    setCurrentPage(clamped);
    inViewPagesRef.current.add(clamped);
    const el = pageContainerRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [pagesCount]);
  scrollToPageRef.current = scrollToPage;

  // Reset render cache when zoom or rotation changes
  useEffect(() => {
    renderedPagesRef.current = {};
  }, [zoom, rotations]);

  // Helper: render a page if needed for the current zoom/rotation
  const ensurePageRendered = useCallback(
    (pNum: number) => {
      if (!pdfDoc) return;
      const canvas = bgCanvasRefs.current[pNum];
      if (!canvas) return;
      const rot = rotations[pNum] || 0;
      const key = `${zoom.toFixed(3)}|${rot}`;
      if (renderedPagesRef.current[pNum] === key) return;
      renderedPagesRef.current[pNum] = key;
      renderPdfPage(pNum, canvas);
    },
    [pdfDoc, zoom, rotations, renderPdfPage]
  );

  // Lazy-render all pages smoothly as they scroll near the viewport (keeps all pages scrollable & RAM light)
  useEffect(() => {
    if (!pdfDoc) return;
    const rootEl = containerRef.current;

    // Immediately render initial & currently visible pages
    inViewPagesRef.current.forEach((pNum) => {
      if (pNum >= 1 && pNum <= pagesCount) ensurePageRendered(pNum);
    });
    ensurePageRendered(currentPage);
    if (currentPage + 1 <= pagesCount) ensurePageRendered(currentPage + 1);

    if (!rootEl || typeof IntersectionObserver === 'undefined') {
      for (let p = 1; p <= pagesCount; p++) ensurePageRendered(p);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const pNum = Number((entry.target as HTMLElement).dataset.pageNum || 0);
          if (!pNum) continue;
          if (entry.isIntersecting) {
            inViewPagesRef.current.add(pNum);
            ensurePageRendered(pNum);
          } else {
            inViewPagesRef.current.delete(pNum);
          }
        }
      },
      {
        root: rootEl,
        rootMargin: '500px 0px 500px 0px',
        threshold: 0.01,
      }
    );

    for (let p = 1; p <= pagesCount; p++) {
      const el = pageContainerRefs.current[p];
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [pdfDoc, pagesCount, zoom, rotations, viewMode, ensurePageRendered]);

  // Keep currentPage indicator synced while scrolling through continuous pages
  const handleViewportScroll = useCallback(() => {
    if (Date.now() < suppressScrollSyncRef.current) return;
    const root = containerRef.current;
    if (!root || pagesCount <= 1) return;
    const rootRect = root.getBoundingClientRect();
    const probeY = rootRect.top + rootRect.height * 0.3;
    let bestPage = currentPage;
    let bestDist = Infinity;
    for (let p = 1; p <= pagesCount; p++) {
      const el = pageContainerRefs.current[p];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.top <= probeY && r.bottom >= probeY) {
        bestPage = p;
        break;
      }
      const dist = Math.min(Math.abs(r.top - probeY), Math.abs(r.bottom - probeY));
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = p;
      }
    }
    if (bestPage !== currentPage) {
      setCurrentPage(bestPage);
    }
  }, [pagesCount, currentPage]);

  // Update highlights whenever search query or active match index changes
  useEffect(() => {
    inViewPagesRef.current.forEach((pNum) => {
      if (pNum >= 1 && pNum <= pagesCount) {
        applyHighlightsToPage(pNum, searchQuery, activeMatchIdx, allMatches);
      }
    });
  }, [searchQuery, activeMatchIdx, allMatches, pagesCount, applyHighlightsToPage]);

  // Redraw annotation strokes on overlay canvas
  const redrawOverlay = useCallback(
    (pageNum: number) => {
      const canvas = overlayCanvasRefs.current[pageNum];
      if (!canvas) return;
      const dims = pageDimensions[pageNum] || { width: 595, height: 842 };
      const baseWidth = (dims.width || 595) * zoom;
      const baseHeight = (dims.height || 842) * zoom;

      const dpr = Math.max(window.devicePixelRatio || 1, 2.0);
      canvas.width = Math.floor(baseWidth * dpr);
      canvas.height = Math.floor(baseHeight * dpr);
      canvas.style.width = `${baseWidth}px`;
      canvas.style.height = `${baseHeight}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(zoom * dpr, zoom * dpr);

      // Render strokes
      const pageStrokes = strokes.filter((s) => s.page === pageNum);
      pageStrokes.forEach((st) => {
        ctx.strokeStyle = st.tool === 'highlighter' ? `${st.color}88` : st.color;
        ctx.lineWidth = st.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (st.points.length > 0) {
          ctx.beginPath();
          ctx.moveTo(st.points[0].x, st.points[0].y);
          st.points.forEach((pt) => ctx.lineTo(pt.x, pt.y));
          ctx.stroke();
        }
      });

      // Render shapes
      const pageShapes = shapes.filter((s) => s.page === pageNum);
      pageShapes.forEach((sh) => {
        ctx.strokeStyle = sh.color;
        ctx.lineWidth = sh.lineWidth;
        if (sh.fillColor) {
          ctx.fillStyle = sh.fillColor;
        }

        if (sh.type === 'rectangle') {
          if (sh.fillColor) ctx.fillRect(sh.x, sh.y, sh.width, sh.height);
          ctx.strokeRect(sh.x, sh.y, sh.width, sh.height);
        } else if (sh.type === 'circle') {
          ctx.beginPath();
          const rx = Math.abs(sh.width) / 2;
          const ry = Math.abs(sh.height) / 2;
          const cx = sh.x + rx;
          const cy = sh.y + ry;
          ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
          if (sh.fillColor) ctx.fill();
          ctx.stroke();
        }
      });

      ctx.restore();
    },
    [strokes, shapes, zoom, pageDimensions]
  );

  // Fit to container width (comfortable reading view)
  const handleFitWidth = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const dims = pageDimensions[currentPage] || pageDimensions[1] || { width: 595, height: 842 };
    const availWidth = container.clientWidth - (viewMode === 'two-page' ? 120 : 64);
    if (availWidth > 200 && dims.width > 0) {
      const calculated = parseFloat((availWidth / dims.width).toFixed(2));
      setZoom(Math.max(0.4, Math.min(3.5, calculated)));
    }
  }, [currentPage, pageDimensions, viewMode]);

  // Fit entire page in viewport
  const handleFitPage = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const dims = pageDimensions[currentPage] || pageDimensions[1] || { width: 595, height: 842 };
    const availHeight = container.clientHeight - 64;
    if (availHeight > 200 && dims.height > 0) {
      const calculated = parseFloat((availHeight / dims.height).toFixed(2));
      setZoom(Math.max(0.4, Math.min(3.0, calculated)));
    }
  }, [currentPage, pageDimensions]);

  useEffect(() => {
    for (let p = 1; p <= pagesCount; p++) {
      if (inViewPagesRef.current.has(p) || p === currentPage) {
        redrawOverlay(p);
      }
    }
  }, [strokes, shapes, zoom, currentPage, viewMode, pagesCount, redrawOverlay]);

  // History Push for Undo/Redo
  const pushHistory = () => {
    setHistory((prev) => [...prev.slice(-25), { strokes, notes, shapes }]);
    setRedoList([]);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setRedoList((prev) => [...prev, { strokes, notes, shapes }]);
    setStrokes(last.strokes);
    setNotes(last.notes);
    setShapes(last.shapes);
    setHistory((prev) => prev.slice(0, prev.length - 1));
  };

  const handleRedo = () => {
    if (redoList.length === 0) return;
    const next = redoList[redoList.length - 1];
    setHistory((prev) => [...prev, { strokes, notes, shapes }]);
    setStrokes(next.strokes);
    setNotes(next.notes);
    setShapes(next.shapes);
    setRedoList((prev) => prev.slice(0, prev.length - 1));
  };

  // 3. Smooth Two-Finger Trackpad Pinch, Touch Pinch & Ctrl+Wheel Zoom (works across entire PDF Studio)
  pinchZoomRef.current = zoom;
  useEffect(() => {
    const applyPinchZoom = (targetZoom: number) => {
      const clamped = Math.min(4.0, Math.max(0.3, parseFloat(targetZoom.toFixed(3))));
      pinchZoomRef.current = clamped;
      if (pinchRafRef.current === null) {
        pinchRafRef.current = requestAnimationFrame(() => {
          pinchRafRef.current = null;
          setZoom(pinchZoomRef.current);
        });
      }
    };

    const isInsidePdf = (target: EventTarget | null) => {
      const root = pdfRootRef.current;
      if (!root) return false;
      if (document.fullscreenElement === root) return true;
      return Boolean(target && target instanceof Node && root.contains(target));
    };

    const handleWheel = (e: WheelEvent) => {
      if (!isInsidePdf(e.target)) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.deltaY === 0) return;
        const mult = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        const normDelta = e.deltaY * mult;
        // Exponential scaling feels natural for both tiny trackpad pinch deltas and big wheel ticks
        const factor = Math.exp(-normDelta * 0.006);
        applyPinchZoom(pinchZoomRef.current * factor);
      }
    };

    // Multi-touch / Precision Touchpad PointerEvent pinch fallback
    const activePointers = new Map<number, { x: number; y: number }>();
    let initialPinchDist: number | null = null;
    let initialPinchZoom = pinchZoomRef.current;

    const getPinchDist = () => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return null;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      return Math.hypot(dx, dy);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (!isInsidePdf(e.target)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        initialPinchDist = getPinchDist();
        initialPinchZoom = pinchZoomRef.current;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2 && initialPinchDist && initialPinchDist > 10) {
        const dist = getPinchDist();
        if (dist) {
          e.preventDefault();
          applyPinchZoom(initialPinchZoom * (dist / initialPinchDist));
        }
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        initialPinchDist = null;
      }
    };

    let gestureBaseZoom = pinchZoomRef.current;
    const handleGestureStart = (e: any) => {
      if (!isInsidePdf(e.target)) return;
      e.preventDefault();
      gestureBaseZoom = pinchZoomRef.current;
    };
    const handleGestureChange = (e: any) => {
      if (!isInsidePdf(e.target)) return;
      e.preventDefault();
      if (typeof e.scale === 'number' && e.scale > 0) {
        applyPinchZoom(gestureBaseZoom * e.scale);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerEnd, { passive: true });
    window.addEventListener('pointercancel', handlePointerEnd, { passive: true });
    window.addEventListener('gesturestart', handleGestureStart, { passive: false } as any);
    window.addEventListener('gesturechange', handleGestureChange, { passive: false } as any);

    return () => {
      if (pinchRafRef.current !== null) {
        cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
      window.removeEventListener('wheel', handleWheel, { capture: true } as any);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      window.removeEventListener('gesturestart', handleGestureStart as any);
      window.removeEventListener('gesturechange', handleGestureChange as any);
    };
  }, []);

  // Persist fullscreen toolbar pin & dock alignment
  const toggleToolbarPinned = useCallback(() => {
    setIsToolbarPinned((prev) => {
      const next = !prev;
      try { localStorage.setItem('mark_pdf_toolbar_pinned', String(next)); } catch {}
      if (!next) {
        setIsToolbarRevealed(false);
      }
      return next;
    });
  }, []);

  const changeToolbarDock = useCallback((side: 'top' | 'bottom' | 'left' | 'right') => {
    setToolbarDock(side);
    try { localStorage.setItem('mark_pdf_toolbar_dock', side); } catch {}
    if (!isToolbarPinned) {
      setIsToolbarRevealed(true);
    }
  }, [isToolbarPinned]);

  // Windows Taskbar-style proximity reveal when toolbar is unpinned in fullscreen
  useEffect(() => {
    if (!isFullscreen || isToolbarPinned) {
      if (hideToolbarTimerRef.current !== null) {
        window.clearTimeout(hideToolbarTimerRef.current);
        hideToolbarTimerRef.current = null;
      }
      setIsToolbarRevealed(false);
      return;
    }

    const scheduleHide = () => {
      if (isHoveringToolbarRef.current || isSearchOpen) return;
      if (hideToolbarTimerRef.current !== null) {
        window.clearTimeout(hideToolbarTimerRef.current);
      }
      hideToolbarTimerRef.current = window.setTimeout(() => {
        hideToolbarTimerRef.current = null;
        if (!isHoveringToolbarRef.current && !isSearchOpen) {
          setIsToolbarRevealed(false);
        }
      }, 360);
    };

    const handleMouseMove = (e: MouseEvent) => {
      const root = pdfRootRef.current;
      if (!root) return;
      const r = root.getBoundingClientRect();
      const threshold = 32;
      const near =
        toolbarDock === 'top'
          ? e.clientY - r.top <= threshold
          : toolbarDock === 'bottom'
          ? r.bottom - e.clientY <= threshold
          : toolbarDock === 'left'
          ? e.clientX - r.left <= threshold
          : r.right - e.clientX <= threshold;

      if (near) {
        if (hideToolbarTimerRef.current !== null) {
          window.clearTimeout(hideToolbarTimerRef.current);
          hideToolbarTimerRef.current = null;
        }
        setIsToolbarRevealed(true);
      } else if (!isHoveringToolbarRef.current) {
        // Hide only once cursor moves meaningfully away from the revealed bar
        const away =
          toolbarDock === 'top'
            ? e.clientY - r.top > 72
            : toolbarDock === 'bottom'
            ? r.bottom - e.clientY > 72
            : toolbarDock === 'left'
            ? e.clientX - r.left > 88
            : r.right - e.clientX > 88;
        if (away) scheduleHide();
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (hideToolbarTimerRef.current !== null) {
        window.clearTimeout(hideToolbarTimerRef.current);
        hideToolbarTimerRef.current = null;
      }
    };
  }, [isFullscreen, isToolbarPinned, toolbarDock, isSearchOpen]);

  const toggleFullscreen = useCallback(async () => {
    const rootEl = pdfRootRef.current;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (rootEl?.requestFullscreen) {
        await rootEl.requestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen((f) => !f);
      }
    } catch {
      setIsFullscreen((f) => !f);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement && pdfRootRef.current?.contains(document.fullscreenElement) || document.fullscreenElement === pdfRootRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleTwoPageView = useCallback(() => {
    const container = containerRef.current;
    if (viewMode === 'single') {
      prevSingleZoomRef.current = zoom;
      const dims = pageDimensions[currentPage] || pageDimensions[1] || { width: 595, height: 842 };
      const availWidth = (container?.clientWidth || window.innerWidth - 280) - 80;
      const availHeight = (container?.clientHeight || window.innerHeight - 120) - 56;
      const fitW = availWidth / (dims.width * 2);
      const fitH = availHeight / dims.height;
      const nextZoom = Math.max(0.4, Math.min(2.0, parseFloat(Math.min(fitW, fitH).toFixed(2))));
      if (Number.isFinite(nextZoom) && nextZoom > 0) {
        setZoom(nextZoom);
      }
      setViewMode('two-page');
      // Make sure both pages of the active spread render right away
      inViewPagesRef.current.add(currentPage);
      if (currentPage + 1 <= pagesCount) inViewPagesRef.current.add(currentPage + 1);
      if (currentPage - 1 >= 1) inViewPagesRef.current.add(currentPage - 1);
    } else {
      if (prevSingleZoomRef.current !== null) {
        setZoom(prevSingleZoomRef.current);
        prevSingleZoomRef.current = null;
      }
      setViewMode('single');
    }
  }, [viewMode, zoom, pageDimensions, currentPage, pagesCount]);

  // Keyboard Navigation & Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setIsSearchOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        handlePrintRef.current();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleDownloadRef.current();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        scrollToPageRef.current(currentPage + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        scrollToPageRef.current(currentPage - 1);
      } else if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    const handleExternalPdfFind = () => {
      setIsSearchOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mark:pdf-find', handleExternalPdfFind);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mark:pdf-find', handleExternalPdfFind);
    };
  }, [pagesCount, currentPage, history, redoList, toggleFullscreen]);

  // Rotate Page (90 deg CW / CCW)
  const handleRotate = (clockwise: boolean = true, targetPage?: number) => {
    const p = targetPage ?? currentPage;
    setRotations((prev) => {
      const current = prev[p] || 0;
      const next = clockwise ? (current + 90) % 360 : (current - 90 + 360) % 360;
      return { ...prev, [p]: next };
    });
  };

  // Open Local File
  const handleOpenLocalFile = async () => {
    if (window.electronAPI?.openFileDialog) {
      const filePath = await window.electronAPI.openFileDialog('pdf');
      if (filePath) {
        const url = 'file:///' + filePath.replace(/\\/g, '/');
        const fileName = filePath.split(/[/\\]/).pop() || 'Document.pdf';
        setActiveFileUrl(url);
        setLocalDocTitle(fileName);
        loadPdf(url);
        onOpenFile?.(url, fileName);
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setActiveFileUrl(url);
      setLocalDocTitle(file.name);
      loadPdf(url);
      onOpenFile?.(url, file.name);
    }
  };

  // Canvas Drawing Handlers
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>, pageNum: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom;
    const y = (e.clientY - rect.top) / zoom;

    if (activeTool === 'eraser') {
      pushHistory();
      setStrokes((prev) =>
        prev.filter((st) => {
          if (st.page !== pageNum) return true;
          return !st.points.some((pt) => Math.hypot(pt.x - x, pt.y - y) < 25);
        })
      );
      setShapes((prev) =>
        prev.filter((sh) => {
          if (sh.page !== pageNum) return true;
          return !(x >= sh.x && x <= sh.x + sh.width && y >= sh.y && y <= sh.y + sh.height);
        })
      );
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      pushHistory();
      isDrawingRef.current = true;
      currentStrokeRef.current = [{ x, y }];
    } else if (activeTool === 'rect' || activeTool === 'circle') {
      pushHistory();
      isDrawingRef.current = true;
      shapeStartRef.current = { x, y };
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>, pageNum: number) => {
    if (!isDrawingRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom;
    const y = (e.clientY - rect.top) / zoom;

    const canvas = e.currentTarget;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.max(window.devicePixelRatio || 1, 2.0);

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      currentStrokeRef.current.push({ x, y });

      ctx.save();
      ctx.scale(zoom * dpr, zoom * dpr);
      ctx.strokeStyle = activeTool === 'highlighter' ? `${activeColor}88` : activeColor;
      ctx.lineWidth = activeTool === 'highlighter' ? strokeWidth * 4 : strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const pts = currentStrokeRef.current;
      if (pts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y);
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        ctx.stroke();
      }
      ctx.restore();
    } else if (shapeStartRef.current && (activeTool === 'rect' || activeTool === 'circle')) {
      redrawOverlay(pageNum);
      const start = shapeStartRef.current;
      ctx.save();
      ctx.scale(zoom * dpr, zoom * dpr);
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = strokeWidth;

      if (activeTool === 'rect') {
        ctx.strokeRect(start.x, start.y, x - start.x, y - start.y);
      } else if (activeTool === 'circle') {
        ctx.beginPath();
        const rx = Math.abs(x - start.x) / 2;
        const ry = Math.abs(y - start.y) / 2;
        const cx = Math.min(start.x, x) + rx;
        const cy = Math.min(start.y, y) + ry;
        ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const handleCanvasMouseUp = (_e: React.MouseEvent<HTMLCanvasElement>, pageNum: number) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      if (currentStrokeRef.current.length > 1) {
        const newStroke: AnnotationStroke = {
          id: `stroke-${Date.now()}`,
          page: pageNum,
          tool: activeTool as 'pen' | 'highlighter',
          color: activeColor,
          width: activeTool === 'highlighter' ? strokeWidth * 4 : strokeWidth,
          points: [...currentStrokeRef.current]
        };
        setStrokes((prev) => [...prev, newStroke]);
      }
      currentStrokeRef.current = [];
    } else if (shapeStartRef.current && (activeTool === 'rect' || activeTool === 'circle')) {
      const start = shapeStartRef.current;
      const rect = overlayCanvasRefs.current[pageNum]?.getBoundingClientRect();
      if (rect) {
        const x = (_e.clientX - rect.left) / zoom;
        const y = (_e.clientY - rect.top) / zoom;
        const width = x - start.x;
        const height = y - start.y;

        if (Math.abs(width) > 5 && Math.abs(height) > 5) {
          const newShape: ShapeItem = {
            id: `shape-${Date.now()}`,
            page: pageNum,
            type: activeTool === 'rect' ? 'rectangle' : 'circle',
            x: Math.min(start.x, x),
            y: Math.min(start.y, y),
            width: Math.abs(width),
            height: Math.abs(height),
            color: activeColor,
            lineWidth: strokeWidth
          };
          setShapes((prev) => [...prev, newShape]);
        }
      }
      shapeStartRef.current = null;
      redrawOverlay(pageNum);
    }
  };

  // Add Sticky Note
  const handleAddStickyNote = (e: React.MouseEvent<HTMLDivElement>, pageNum: number) => {
    if (activeTool !== 'stickynote') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom;
    const y = (e.clientY - rect.top) / zoom;

    pushHistory();
    const newNote: StickyNoteItem = {
      id: `note-${Date.now()}`,
      page: pageNum,
      x: Math.max(10, x - 60),
      y: Math.max(10, y - 40),
      width: 170,
      height: 110,
      text: 'Type comments or notes...',
      bgColor: STICKY_BG_COLORS[0].bg,
      textColor: STICKY_BG_COLORS[0].text
    };
    setNotes((prev) => [...prev, newNote]);
    setActiveTool('select');
  };

  // Sticky Note Resize & Move
  const handleNoteResizeStart = (e: React.MouseEvent, note: StickyNoteItem) => {
    e.stopPropagation();
    pushHistory();
    setResizingNoteId(note.id);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: note.x,
      origY: note.y,
      origW: note.width,
      origH: note.height
    };
  };

  const handleNoteMoveStart = (e: React.MouseEvent, note: StickyNoteItem) => {
    e.stopPropagation();
    pushHistory();
    setDraggingNoteId(note.id);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: note.x,
      origY: note.y,
      origW: note.width,
      origH: note.height
    };
  };

  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (resizingNoteId) {
        const deltaX = (e.clientX - dragStartRef.current.x) / zoom;
        const deltaY = (e.clientY - dragStartRef.current.y) / zoom;
        setNotes((prev) =>
          prev.map((n) =>
            n.id === resizingNoteId
              ? {
                  ...n,
                  width: Math.max(120, dragStartRef.current.origW + deltaX),
                  height: Math.max(80, dragStartRef.current.origH + deltaY)
                }
              : n
          )
        );
      } else if (draggingNoteId) {
        const deltaX = (e.clientX - dragStartRef.current.x) / zoom;
        const deltaY = (e.clientY - dragStartRef.current.y) / zoom;
        setNotes((prev) =>
          prev.map((n) =>
            n.id === draggingNoteId
              ? {
                  ...n,
                  x: Math.max(0, dragStartRef.current.origX + deltaX),
                  y: Math.max(0, dragStartRef.current.origY + deltaY)
                }
              : n
          )
        );
      }
    };

    const handleWindowMouseUp = () => {
      setResizingNoteId(null);
      setDraggingNoteId(null);
    };

    if (resizingNoteId || draggingNoteId) {
      window.addEventListener('mousemove', handleWindowMouseMove);
      window.addEventListener('mouseup', handleWindowMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleWindowMouseMove);
        window.removeEventListener('mouseup', handleWindowMouseUp);
      };
    }
  }, [resizingNoteId, draggingNoteId, zoom]);

  // Download Document as a true multi-page .pdf with baked annotations
  const handleDownload = async () => {
    if (!pdfDoc) return;
    setIsExportingPdf(true);

    try {
      const hasAnnotations = strokes.length > 0 || shapes.length > 0 || notes.length > 0;
      const activeOrder = pageOrder.length > 0 ? pageOrder : Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1);
      const isOrderChanged =
        activeOrder.length !== pdfDoc.numPages ||
        activeOrder.some((pNum, idx) => pNum !== idx + 1);

      let finalPdfBytes: Uint8Array;

      if (!hasAnnotations && !isOrderChanged) {
        finalPdfBytes = await pdfDoc.getData();
      } else {
        const rawBytes = await pdfDoc.getData();
        const srcDoc = await PDFDocument.load(rawBytes);
        const libDoc = isOrderChanged ? await PDFDocument.create() : srcDoc;

        if (isOrderChanged) {
          for (const pNum of activeOrder) {
            if (pNum >= 1 && pNum <= srcDoc.getPageCount()) {
              const [copied] = await libDoc.copyPages(srcDoc, [pNum - 1]);
              libDoc.addPage(copied);
            } else {
              libDoc.addPage([595, 842]);
            }
          }
        }

        for (let outIdx = 0; outIdx < activeOrder.length; outIdx++) {
          const pNum = activeOrder[outIdx];
          const pageStrokes = strokes.filter((s) => s.page === pNum);
          const pageShapes = shapes.filter((sh) => sh.page === pNum);
          const pageNotes = notes.filter((n) => n.page === pNum);

          if (pageStrokes.length === 0 && pageShapes.length === 0 && pageNotes.length === 0) {
            continue;
          }

          const libPage = libDoc.getPage(outIdx);
          const { width: pWidth, height: pHeight } = libPage.getSize();

          // Render annotations to offscreen high-DPI canvas
          const annotCanvas = document.createElement('canvas');
          const scale = 2.0;
          annotCanvas.width = Math.floor(pWidth * scale);
          annotCanvas.height = Math.floor(pHeight * scale);
          const ctx = annotCanvas.getContext('2d');
          if (!ctx) continue;

          ctx.scale(scale, scale);

          // Draw strokes
          pageStrokes.forEach((st) => {
            ctx.strokeStyle = st.tool === 'highlighter' ? `${st.color}88` : st.color;
            ctx.lineWidth = st.width;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            if (st.points.length > 0) {
              ctx.beginPath();
              ctx.moveTo(st.points[0].x, st.points[0].y);
              st.points.forEach((pt) => ctx.lineTo(pt.x, pt.y));
              ctx.stroke();
            }
          });

          // Draw shapes
          pageShapes.forEach((sh) => {
            ctx.strokeStyle = sh.color;
            ctx.lineWidth = sh.lineWidth;
            if (sh.fillColor) ctx.fillStyle = sh.fillColor;
            if (sh.type === 'rectangle') {
              if (sh.fillColor) ctx.fillRect(sh.x, sh.y, sh.width, sh.height);
              ctx.strokeRect(sh.x, sh.y, sh.width, sh.height);
            } else if (sh.type === 'circle') {
              ctx.beginPath();
              const rx = Math.abs(sh.width) / 2;
              const ry = Math.abs(sh.height) / 2;
              ctx.ellipse(sh.x + rx, sh.y + ry, rx, ry, 0, 0, 2 * Math.PI);
              if (sh.fillColor) ctx.fill();
              ctx.stroke();
            }
          });

          // Draw sticky notes
          pageNotes.forEach((n) => {
            ctx.fillStyle = n.bgColor;
            ctx.strokeStyle = 'rgba(0,0,0,0.2)';
            ctx.lineWidth = 1;
            ctx.fillRect(n.x, n.y, n.width, n.height);
            ctx.strokeRect(n.x, n.y, n.width, n.height);
            ctx.fillStyle = n.textColor;
            ctx.font = '12px sans-serif';
            const lines = n.text.split('\n');
            lines.forEach((l, idx) => {
              ctx.fillText(l, n.x + 8, n.y + 20 + idx * 16, n.width - 16);
            });
          });

          // Convert canvas to PNG and embed into PDF page
          const pngDataUrl = annotCanvas.toDataURL('image/png');
          const pngImage = await libDoc.embedPng(pngDataUrl);
          libPage.drawImage(pngImage, {
            x: 0,
            y: 0,
            width: pWidth,
            height: pHeight
          });
        }

        finalPdfBytes = await libDoc.save();
      }

      // Trigger file download as genuine .pdf via native Rust Downloads handler (fallback to <a> in web preview)
      const downloadName = localDocTitle.toLowerCase().endsWith('.pdf') ? localDocTitle : `${localDocTitle}.pdf`;
      const api = window.markAPI || window.electronAPI;
      if (api?.savePdfDownload) {
        const chunkSize = 0x8000;
        const parts: string[] = [];
        for (let i = 0; i < finalPdfBytes.length; i += chunkSize) {
          parts.push(String.fromCharCode(...finalPdfBytes.subarray(i, i + chunkSize)));
        }
        const base64Data = btoa(parts.join(''));
        const res = await api.savePdfDownload(downloadName, base64Data);
        if (res?.ok) {
          setDownloadFeedback('saved');
          setTimeout(() => setDownloadFeedback('idle'), 2400);
        } else if (!res?.cancelled) {
          console.error('Native PDF save error:', res?.error);
          setDownloadFeedback('error');
          setTimeout(() => setDownloadFeedback('idle'), 2400);
        }
      } else {
        const blob = new Blob([finalPdfBytes as BlobPart], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = downloadName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setDownloadFeedback('saved');
        setTimeout(() => setDownloadFeedback('idle'), 2400);
      }
    } catch (err: any) {
      console.error('Download PDF error:', err);
      setDownloadFeedback('error');
      setTimeout(() => setDownloadFeedback('idle'), 2400);
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Print Document cleanly: prints ONLY the PDF document pages at high resolution without browser UI
  const handlePrint = async () => {
    if (!pdfDoc) {
      window.print();
      return;
    }

    setIsPrinting(true);
    try {
      let printFrame = document.getElementById('__mark_pdf_print_frame__') as HTMLIFrameElement;
      if (!printFrame) {
        printFrame = document.createElement('iframe');
        printFrame.id = '__mark_pdf_print_frame__';
        printFrame.style.position = 'fixed';
        printFrame.style.right = '0';
        printFrame.style.bottom = '0';
        printFrame.style.width = '0';
        printFrame.style.height = '0';
        printFrame.style.border = '0';
        printFrame.style.opacity = '0';
        printFrame.style.pointerEvents = 'none';
        document.body.appendChild(printFrame);
      }

      const frameDoc = printFrame.contentDocument || printFrame.contentWindow?.document;
      if (!frameDoc) throw new Error('Cannot access print frame');

      frameDoc.open();
      frameDoc.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>${localDocTitle || 'Print Document'}</title>
          <style>
            @page {
              size: auto;
              margin: 0mm;
            }
            @media print {
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
              }
              .print-page {
                page-break-after: always;
                page-break-inside: avoid;
                margin: 0 !important;
                padding: 0 !important;
                width: 100vw;
                height: 100vh;
                display: flex;
                align-items: center;
                justify-content: center;
                box-sizing: border-box;
                background: #ffffff !important;
              }
              .print-page:last-child {
                page-break-after: auto;
              }
              .print-page img {
                max-width: 100%;
                max-height: 100%;
                width: auto;
                height: auto;
                object-fit: contain;
                display: block;
              }
            }
            body {
              margin: 0;
              padding: 0;
              background: #ffffff;
            }
            .print-page {
              page-break-after: always;
              display: flex;
              align-items: center;
              justify-content: center;
              width: 100%;
              height: 100%;
            }
            .print-page img {
              max-width: 100%;
              max-height: 100%;
              display: block;
            }
          </style>
        </head>
        <body></body>
        </html>
      `);
      frameDoc.close();

      const printDpr = 2.0;
      const body = frameDoc.body;

      for (let pNum = 1; pNum <= pagesCount; pNum++) {
        const page = await pdfDoc.getPage(pNum);
        const rot = rotations[pNum] || 0;
        const vp = page.getViewport({ scale: printDpr, rotation: rot });

        const offCanvas = document.createElement('canvas');
        offCanvas.width = Math.floor(vp.width);
        offCanvas.height = Math.floor(vp.height);
        const offCtx = offCanvas.getContext('2d', { alpha: false });
        if (!offCtx) continue;

        offCtx.fillStyle = '#ffffff';
        offCtx.fillRect(0, 0, offCanvas.width, offCanvas.height);
        offCtx.imageSmoothingEnabled = true;
        offCtx.imageSmoothingQuality = 'high';

        await page.render({ canvasContext: offCtx, viewport: vp }).promise;

        // Render user annotations if present on this page
        const pageStrokes = strokes.filter((s) => s.page === pNum);
        const pageShapes = shapes.filter((sh) => sh.page === pNum);
        const pageNotes = notes.filter((n) => n.page === pNum);

        if (pageStrokes.length > 0 || pageShapes.length > 0 || pageNotes.length > 0) {
          offCtx.save();
          offCtx.scale(printDpr, printDpr);

          pageStrokes.forEach((st) => {
            offCtx.strokeStyle = st.tool === 'highlighter' ? `${st.color}88` : st.color;
            offCtx.lineWidth = st.width;
            offCtx.lineCap = 'round';
            offCtx.lineJoin = 'round';
            if (st.points.length > 0) {
              offCtx.beginPath();
              offCtx.moveTo(st.points[0].x, st.points[0].y);
              st.points.forEach((pt) => offCtx.lineTo(pt.x, pt.y));
              offCtx.stroke();
            }
          });

          pageShapes.forEach((sh) => {
            offCtx.strokeStyle = sh.color;
            offCtx.lineWidth = sh.lineWidth;
            if (sh.fillColor) offCtx.fillStyle = sh.fillColor;
            if (sh.type === 'rectangle') {
              if (sh.fillColor) offCtx.fillRect(sh.x, sh.y, sh.width, sh.height);
              offCtx.strokeRect(sh.x, sh.y, sh.width, sh.height);
            } else if (sh.type === 'circle') {
              offCtx.beginPath();
              const rx = Math.abs(sh.width) / 2;
              const ry = Math.abs(sh.height) / 2;
              offCtx.ellipse(sh.x + rx, sh.y + ry, rx, ry, 0, 0, 2 * Math.PI);
              if (sh.fillColor) offCtx.fill();
              offCtx.stroke();
            }
          });

          pageNotes.forEach((n) => {
            offCtx.fillStyle = n.bgColor;
            offCtx.strokeStyle = 'rgba(0,0,0,0.2)';
            offCtx.lineWidth = 1;
            offCtx.fillRect(n.x, n.y, n.width, n.height);
            offCtx.strokeRect(n.x, n.y, n.width, n.height);
            offCtx.fillStyle = n.textColor;
            offCtx.font = '12px sans-serif';
            const lines = n.text.split('\n');
            lines.forEach((l, idx) => {
              offCtx.fillText(l, n.x + 8, n.y + 20 + idx * 16, n.width - 16);
            });
          });

          offCtx.restore();
        }

        const dataUrl = offCanvas.toDataURL('image/jpeg', 0.95);
        const pageDiv = frameDoc.createElement('div');
        pageDiv.className = 'print-page';
        const img = frameDoc.createElement('img');
        img.src = dataUrl;
        pageDiv.appendChild(img);
        body.appendChild(pageDiv);
      }

      setTimeout(() => {
        setIsPrinting(false);
        printFrame.contentWindow?.focus();
        printFrame.contentWindow?.print();
      }, 300);
    } catch (err) {
      console.error('Print preparation error:', err);
      setIsPrinting(false);
      window.print();
    }
  };

  handleDownloadRef.current = handleDownload;
  handlePrintRef.current = handlePrint;

  // Full-Document OCR / Text Extraction across ALL pages (never limited to what's on screen)
  const handleRunOCR = async () => {
    setIsOcrRunning(true);
    try {
      if (pdfDoc) {
        const activeOrder = pageOrder.length > 0 ? pageOrder : Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1);
        const sections: string[] = [];
        let totalPagesRead = 0;

        for (let i = 0; i < activeOrder.length; i++) {
          const pNum = activeOrder[i];
          if (pNum < 1 || pNum > pdfDoc.numPages) continue;
          try {
            const page = await pdfDoc.getPage(pNum);
            const tc = await page.getTextContent();
            const lines: string[] = [];
            let currentLine = '';
            let lastY: number | null = null;
            for (const item of tc.items as any[]) {
              const str = typeof item?.str === 'string' ? item.str : '';
              if (!str) {
                if (item?.hasEOL && currentLine.trim()) {
                  lines.push(currentLine.trim());
                  currentLine = '';
                }
                continue;
              }
              const y = Array.isArray(item.transform) ? item.transform[5] : null;
              if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
                if (currentLine.trim()) lines.push(currentLine.trim());
                currentLine = str;
              } else {
                currentLine += (currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
              }
              if (item.hasEOL) {
                if (currentLine.trim()) lines.push(currentLine.trim());
                currentLine = '';
                lastY = null;
              } else {
                lastY = y;
              }
            }
            if (currentLine.trim()) lines.push(currentLine.trim());
            const pageText = lines.join('\n').trim();
            if (pageText) {
              totalPagesRead++;
              sections.push(`=== Page ${i + 1} of ${activeOrder.length}${pNum !== i + 1 ? ` (Original P.${pNum})` : ''} ===\n${pageText}`);
            }
          } catch {}
        }

        if (sections.length > 0) {
          const fullText = sections.join('\n\n');
          const wordCount = fullText.split(/\s+/).filter(Boolean).length;
          setOcrText(
            `[FULL DOCUMENT TEXT — ${totalPagesRead}/${activeOrder.length} pages · ${wordCount.toLocaleString()} words — ${localDocTitle}]\n\n${fullText}`
          );
        } else {
          setOcrText(
            `No embedded text layer was found across any of the ${activeOrder.length} pages in "${localDocTitle}".\n\nThis appears to be a scanned/image-only PDF.`
          );
        }
      } else {
        setOcrText('Open a PDF document first to extract text across all pages.');
      }
    } catch (e: any) {
      setOcrText(`Error extracting text across document: ${e.message}`);
    } finally {
      setIsOcrRunning(false);
    }
  };

  // In-Document Search across all pages (deduplicated, race-safe, supports split spans & phrases)
  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    const seq = ++searchSeqRef.current;
    const regex = buildSearchRegex(query);
    if (!regex || !pdfDoc) {
      setAllMatches([]);
      setActiveMatchIdx(0);
      setIsSearching(false);
      Object.keys(textLayerRefs.current).forEach((pStr) => {
        applyHighlightsToPage(Number(pStr), '', 0, []);
      });
      return;
    }

    setIsSearching(true);
    const matches: { id: number; page: number; indexOnPage: number; text: string }[] = [];
    let matchId = 0;

    try {
      for (let p = 1; p <= pagesCount; p++) {
        if (seq !== searchSeqRef.current) return; // Cancel stale search
        const items = await getDeduplicatedPageItems(p);
        if (seq !== searchSeqRef.current) return;

        // Build continuous text with coordinate map so matches spanning items are found AND deduplicated
        let fullText = '';
        const itemRanges: Array<{ start: number; end: number; x: number; y: number }> = [];
        for (const it of items) {
          const start = fullText.length;
          fullText += it.str;
          itemRanges.push({ start, end: fullText.length, x: it.x, y: it.y });
          fullText += ' ';
        }

        const pageRegex = buildSearchRegex(query);
        if (!pageRegex) continue;
        const seenMatchCoords: Array<{ x: number; y: number; text: string }> = [];
        let indexOnPage = 0;
        let m: RegExpExecArray | null;
        while ((m = pageRegex.exec(fullText)) !== null) {
          if (m[0].length === 0) {
            pageRegex.lastIndex++;
            continue;
          }
          const matchedText = m[0];
          const owner = itemRanges.find((r) => m!.index >= r.start && m!.index < r.end);
          if (owner) {
            const norm = matchedText.trim().toLowerCase();
            const isDupLoc = seenMatchCoords.some(
              (c) => c.text === norm && Math.abs(c.x - owner.x) < 3.0 && Math.abs(c.y - owner.y) < 3.0
            );
            if (isDupLoc) continue;
            seenMatchCoords.push({ x: owner.x, y: owner.y, text: norm });
          }
          matches.push({
            id: matchId++,
            page: p,
            indexOnPage: indexOnPage++,
            text: matchedText,
          });
        }
      }

      if (seq !== searchSeqRef.current) return;
      setAllMatches(matches);
      setActiveMatchIdx(0);

      if (matches.length > 0 && matches[0].page !== currentPage) {
        scrollToPage(matches[0].page);
      }
    } catch (e) {
      console.warn('Search error:', e);
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSearching(false);
      }
    }
  };

  // Navigate between search matches
  const handleNextMatch = () => {
    if (allMatches.length === 0) return;
    const nextIdx = (activeMatchIdx + 1) % allMatches.length;
    setActiveMatchIdx(nextIdx);
    const nextMatch = allMatches[nextIdx];
    scrollToPage(nextMatch.page);
  };

  const handlePrevMatch = () => {
    if (allMatches.length === 0) return;
    const prevIdx = (activeMatchIdx - 1 + allMatches.length) % allMatches.length;
    setActiveMatchIdx(prevIdx);
    const prevMatch = allMatches[prevIdx];
    scrollToPage(prevMatch.page);
  };

  // Page Manipulation
  const handleDeletePage = (p: number) => {
    setPageOrder((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.indexOf(p);
      const next = prev.filter((item) => item !== p);
      setPagesCount(next.length);
      if (currentPage === p) {
        const fallback = next[Math.max(0, Math.min(idx, next.length - 1))];
        if (fallback) setCurrentPage(fallback);
      }
      return next;
    });
    setStrokes((prev) => prev.filter((s) => s.page !== p));
    setNotes((prev) => prev.filter((n) => n.page !== p));
    setShapes((prev) => prev.filter((sh) => sh.page !== p));
  };

  const handleAddBlankPage = () => {
    const nextId = Math.max(pagesCount, ...(pageOrder.length ? pageOrder : [0])) + 1;
    setPageOrder((prev) => [...prev, nextId]);
    setPagesCount((prev) => prev + 1);
    setCurrentPage(nextId);
  };

  const handleReorderPage = (sourceId: number, targetId: number) => {
    if (sourceId === targetId) return;
    setPageOrder((prev) => {
      const sIdx = prev.indexOf(sourceId);
      const tIdx = prev.indexOf(targetId);
      if (sIdx === -1 || tIdx === -1) return prev;
      const next = prev.slice();
      const [moved] = next.splice(sIdx, 1);
      next.splice(tIdx, 0, moved);
      return next;
    });
  };

  const handleMovePageStep = (pId: number, delta: -1 | 1) => {
    setPageOrder((prev) => {
      const idx = prev.indexOf(pId);
      const targetIdx = idx + delta;
      if (idx === -1 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = prev.slice();
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const visiblePages = pageOrder.length > 0 ? pageOrder : Array.from({ length: Math.max(1, pagesCount) }, (_, i) => i + 1);
  const currentOrderIndex = Math.max(0, visiblePages.indexOf(currentPage));
  const isPageOrderModified =
    Boolean(pdfDoc) &&
    (visiblePages.length !== pdfDoc.numPages || visiblePages.some((p, i) => p !== i + 1));

  const activeDock: 'top' | 'bottom' | 'left' | 'right' = isFullscreen ? toolbarDock : 'top';
  const isVerticalBar = isFullscreen && (activeDock === 'left' || activeDock === 'right');
  const isFloatingBar = isFullscreen && !isToolbarPinned;
  const showFloatingBar = isToolbarRevealed || isSearchOpen;

  const rootFlexClass = !isFullscreen
    ? 'flex-col'
    : isFloatingBar
    ? 'flex-col'
    : activeDock === 'bottom'
    ? 'flex-col-reverse'
    : activeDock === 'left'
    ? 'flex-row'
    : activeDock === 'right'
    ? 'flex-row-reverse'
    : 'flex-col';

  const toolbarPositionClass = isFloatingBar
    ? activeDock === 'top'
      ? `absolute top-0 left-0 right-0 z-40 transition-transform duration-200 mark-smooth-ease ${showFloatingBar ? 'translate-y-0' : '-translate-y-full pointer-events-none'}`
      : activeDock === 'bottom'
      ? `absolute bottom-0 left-0 right-0 z-40 transition-transform duration-200 mark-smooth-ease ${showFloatingBar ? 'translate-y-0' : 'translate-y-full pointer-events-none'}`
      : activeDock === 'left'
      ? `absolute top-0 bottom-0 left-0 z-40 transition-transform duration-200 mark-smooth-ease ${showFloatingBar ? 'translate-x-0' : '-translate-x-full pointer-events-none'}`
      : `absolute top-0 bottom-0 right-0 z-40 transition-transform duration-200 mark-smooth-ease ${showFloatingBar ? 'translate-x-0' : 'translate-x-full pointer-events-none'}`
    : 'relative z-30 flex-shrink-0';

  const toolbarBorderClass =
    activeDock === 'bottom'
      ? 'border-t border-white/[0.08]'
      : activeDock === 'left'
      ? 'border-r border-white/[0.08]'
      : activeDock === 'right'
      ? 'border-l border-white/[0.08]'
      : 'border-b border-white/[0.06]';

  return (
    <div
      ref={pdfRootRef}
      className={`w-full h-full flex ${rootFlexClass} bg-[#141212] text-stone-200 select-none overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-[9999] w-screen h-screen' : 'relative'
      }`}
    >
      {/* Subtle proximity edge indicator when fullscreen menu bar is unpinned & hidden */}
      {isFloatingBar && !showFloatingBar && (
        <div
          className={`absolute z-30 pointer-events-none rounded-full bg-white/25 backdrop-blur-sm transition-opacity duration-200 ${
            activeDock === 'top'
              ? 'top-1.5 left-1/2 -translate-x-1/2 h-1 w-20'
              : activeDock === 'bottom'
              ? 'bottom-1.5 left-1/2 -translate-x-1/2 h-1 w-20'
              : activeDock === 'left'
              ? 'left-1.5 top-1/2 -translate-y-1/2 w-1 h-20'
              : 'right-1.5 top-1/2 -translate-y-1/2 w-1 h-20'
          }`}
        />
      )}

      {/* 1. Sleek Mark PDF Studio Menu Bar (dockable to Top/Bottom/Left/Right & Pin/Unpin in Fullscreen) */}
      <div
        onMouseEnter={() => {
          isHoveringToolbarRef.current = true;
          if (hideToolbarTimerRef.current !== null) {
            window.clearTimeout(hideToolbarTimerRef.current);
            hideToolbarTimerRef.current = null;
          }
          if (isFloatingBar) setIsToolbarRevealed(true);
        }}
        onMouseLeave={() => {
          isHoveringToolbarRef.current = false;
          if (isFloatingBar && !isSearchOpen) {
            hideToolbarTimerRef.current = window.setTimeout(() => {
              hideToolbarTimerRef.current = null;
              if (!isHoveringToolbarRef.current && !isSearchOpen) {
                setIsToolbarRevealed(false);
              }
            }, 360);
          }
        }}
        className={`${toolbarPositionClass} ${toolbarBorderClass} bg-[#1c1919]/95 backdrop-blur-xl shadow-xl ${
          isVerticalBar
            ? 'w-14 h-full py-2.5 px-1 flex flex-col items-center justify-between gap-2 overflow-y-auto overflow-x-hidden custom-scrollbar'
            : 'h-11 w-full px-3 flex items-center justify-between'
        }`}
      >
        {/* Left: Document Info & Page Controls */}
        <div className={isVerticalBar ? 'flex flex-col items-center gap-1.5 w-full' : 'flex items-center space-x-2.5'}>
          {!isVerticalBar && (
            <>
              <div className="flex items-center space-x-1.5 font-medium text-xs text-stone-100 max-w-[200px]">
                <FileText className="h-4 w-4 text-rose-400 flex-shrink-0" />
                <span className="truncate" title={localDocTitle}>
                  {localDocTitle}
                </span>
              </div>
              <div className="h-4 w-[1px] bg-white/[0.08]" />
            </>
          )}

          {/* Open Local PDF Button */}
          <button
            onClick={handleOpenLocalFile}
            className="px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-stone-300 hover:text-white flex items-center space-x-1 transition-colors cursor-pointer"
            title="Open local PDF from computer"
          >
            <FolderOpen className="h-3 w-3 text-amber-400" />
            {!isVerticalBar && <span>Open</span>}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {!isVerticalBar && <div className="h-4 w-[1px] bg-white/[0.08]" />}

          {/* Page Navigator: Page X of Y */}
          <div className={isVerticalBar ? 'flex flex-col items-center gap-0.5 bg-white/[0.04] rounded-lg p-1 border border-white/[0.04]' : 'flex items-center space-x-1 bg-white/[0.04] rounded-lg px-1.5 py-0.5 border border-white/[0.04]'}>
            <button
              onClick={() => {
                const prevId = visiblePages[currentOrderIndex - 1];
                if (prevId !== undefined) scrollToPage(prevId);
              }}
              disabled={currentOrderIndex <= 0}
              className="p-1 rounded hover:bg-white/[0.08] text-stone-400 hover:text-white disabled:opacity-30 cursor-pointer"
              title="Previous Page (ArrowLeft / PageUp)"
            >
              {isVerticalBar ? <ChevronUp className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
            </button>
            <span className="text-[10px] font-mono text-stone-300 px-0.5 text-center leading-tight">
              {isVerticalBar ? `${currentOrderIndex + 1}/${visiblePages.length}` : `${currentOrderIndex + 1} / ${visiblePages.length}`}
            </span>
            <button
              onClick={() => {
                const nextId = visiblePages[currentOrderIndex + 1];
                if (nextId !== undefined) scrollToPage(nextId);
              }}
              disabled={currentOrderIndex >= visiblePages.length - 1}
              className="p-1 rounded hover:bg-white/[0.08] text-stone-400 hover:text-white disabled:opacity-30 cursor-pointer"
              title="Next Page (ArrowRight / PageDown)"
            >
              {isVerticalBar ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          </div>

          {/* Zoom & View Fit Controls */}
          <div className={isVerticalBar ? 'flex flex-col items-center gap-0.5 bg-white/[0.04] rounded-lg p-1 border border-white/[0.04]' : 'flex items-center space-x-1 bg-white/[0.04] rounded-lg px-1.5 py-0.5 border border-white/[0.04]'}>
            <button
              onClick={() => setZoom((z) => Math.max(0.3, parseFloat((z - 0.1).toFixed(1))))}
              className="p-1 rounded hover:bg-white/[0.08] text-stone-400 hover:text-white cursor-pointer"
              title="Zoom Out (Ctrl -)"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <button
              onClick={() => setZoom(1.0)}
              className="text-[10px] font-mono text-stone-300 hover:text-white px-0.5 min-w-[32px] text-center cursor-pointer rounded hover:bg-white/[0.06]"
              title="Click to reset to 100% (Pinch or Ctrl + Wheel to zoom)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => setZoom((z) => Math.min(4.0, parseFloat((z + 0.1).toFixed(1))))}
              className="p-1 rounded hover:bg-white/[0.08] text-stone-400 hover:text-white cursor-pointer"
              title="Zoom In (Ctrl +)"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
            {!isVerticalBar && (
              <>
                <div className="h-3 w-[1px] bg-white/[0.08] mx-0.5" />
                <button
                  onClick={handleFitWidth}
                  className="px-1.5 py-0.5 rounded hover:bg-white/[0.08] text-[10px] text-stone-300 hover:text-white cursor-pointer font-sans"
                  title="Fit to Container Width"
                >
                  Fit Width
                </button>
                <button
                  onClick={handleFitPage}
                  className="px-1.5 py-0.5 rounded hover:bg-white/[0.08] text-[10px] text-stone-400 hover:text-white cursor-pointer font-sans"
                  title="Fit Entire Page"
                >
                  Fit Page
                </button>
              </>
            )}
          </div>
        </div>

        {/* Center: Interactive Annotation & Drawing Tools */}
        <div className={isVerticalBar ? 'flex flex-col items-center gap-1 bg-white/[0.03] p-1 rounded-xl border border-white/[0.05]' : 'flex items-center space-x-1 bg-white/[0.03] p-1 rounded-xl border border-white/[0.05]'}>
          {/* Select / Cursor */}
          <button
            onClick={() => setActiveTool('select')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'select' ? 'bg-white/[0.12] text-white shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Selection Pointer"
          >
            <Move className="h-3.5 w-3.5" />
          </button>

          {/* Marker / Pen */}
          <button
            onClick={() => setActiveTool('pen')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'pen' ? 'bg-white/[0.12] text-white shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Marker & Pen Tool"
          >
            <Pen className="h-3.5 w-3.5" />
          </button>

          {/* Highlighter */}
          <button
            onClick={() => setActiveTool('highlighter')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'highlighter' ? 'bg-white/[0.12] text-amber-300 shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Highlighter"
          >
            <Highlighter className="h-3.5 w-3.5" />
          </button>

          {/* Eraser */}
          <button
            onClick={() => setActiveTool('eraser')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'eraser' ? 'bg-white/[0.12] text-rose-300 shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Eraser"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>

          {/* Sticky Notes */}
          <button
            onClick={() => setActiveTool('stickynote')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'stickynote' ? 'bg-amber-500/20 text-amber-300 shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Sticky Note & Comments"
          >
            <StickyNote className="h-3.5 w-3.5" />
          </button>

          {/* Rectangle Shape */}
          <button
            onClick={() => setActiveTool('rect')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'rect' ? 'bg-purple-500/20 text-purple-300 shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Rectangle Shape"
          >
            <Square className="h-3.5 w-3.5" />
          </button>

          {/* Circle Shape */}
          <button
            onClick={() => setActiveTool('circle')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTool === 'circle' ? 'bg-purple-500/20 text-purple-300 shadow-sm' : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
            }`}
            title="Circle Shape"
          >
            <Circle className="h-3.5 w-3.5" />
          </button>

          {/* Color Palette for Active Drawing */}
          {(activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'rect' || activeTool === 'circle') && (
            <div className={isVerticalBar ? 'flex flex-col items-center gap-1 pt-1.5 mt-1 border-t border-white/[0.08]' : 'flex items-center space-x-1 pl-1.5 ml-1 border-l border-white/[0.08]'}>
              {(activeTool === 'highlighter' ? HIGHLIGHTER_COLORS : PEN_COLORS).map((c) => (
                <button
                  key={c}
                  onClick={() => setActiveColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-3.5 w-3.5 rounded-full transition-transform cursor-pointer ${
                    activeColor === c ? 'scale-125 ring-2 ring-white ring-offset-1 ring-offset-[#1c1919]' : 'opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          )}

          <div className={isVerticalBar ? 'w-5 h-[1px] bg-white/[0.08] my-0.5' : 'h-4 w-[1px] bg-white/[0.08] mx-1'} />

          {/* Undo / Redo */}
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] disabled:opacity-20 cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoList.length === 0}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] disabled:opacity-20 cursor-pointer"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right: Studio Utilities (Rotate, Spread, Search, OCR, Pages, Download, Print, Fullscreen Dock/Pin) */}
        <div className={isVerticalBar ? 'flex flex-col items-center gap-1 w-full' : 'flex items-center space-x-1'}>
          {/* Rotate 90° CW */}
          <button
            onClick={() => handleRotate(true)}
            className="p-1.5 rounded hover:bg-white/[0.08] text-stone-400 hover:text-stone-200 cursor-pointer"
            title="Rotate Page 90° Clockwise"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          {/* Two Page Spread Toggle */}
          <button
            onClick={toggleTwoPageView}
            className={`p-1.5 rounded hover:bg-white/[0.08] transition-colors cursor-pointer ${
              viewMode === 'two-page' ? 'text-purple-300 bg-purple-500/20' : 'text-stone-400 hover:text-stone-200'
            }`}
            title={viewMode === 'two-page' ? 'Switch to Single-Page View' : 'Two-Page Spread View'}
          >
            <BookOpen className="h-3.5 w-3.5" />
          </button>

          {/* Search in Document */}
          <button
            onClick={() => setIsSearchOpen((s) => !s)}
            className={`p-1.5 rounded hover:bg-white/[0.08] transition-colors cursor-pointer ${
              isSearchOpen ? 'text-sky-300 bg-sky-500/20' : 'text-stone-400 hover:text-stone-200'
            }`}
            title="Search in Document (Ctrl+F)"
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          {/* OCR Extractor Button */}
          <button
            onClick={handleRunOCR}
            disabled={isOcrRunning}
            className={isVerticalBar ? 'p-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[9.5px] text-stone-300 hover:text-white border border-white/[0.06] cursor-pointer' : 'px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-stone-300 hover:text-white border border-white/[0.06] flex items-center space-x-1 cursor-pointer'}
            title="OCR: Convert image/scanned pages to editable text"
          >
            <span>{isOcrRunning ? '...' : 'OCR'}</span>
          </button>

          {/* Page Manipulation Studio (Merge, Split, Extract) */}
          <button
            onClick={() => setShowPageManager(true)}
            className={isVerticalBar ? 'p-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-stone-300 hover:text-white border border-white/[0.06] cursor-pointer' : 'px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-stone-300 hover:text-white border border-white/[0.06] flex items-center space-x-1 cursor-pointer'}
            title="Page Manipulation: Jump, Reorder, Rotate, Delete"
          >
            <Layers className="h-3 w-3" />
            {!isVerticalBar && <span>Pages</span>}
          </button>

          {/* Download PDF */}
          <button
            onClick={handleDownload}
            disabled={isExportingPdf || !pdfDoc}
            className={`p-1.5 rounded hover:bg-white/[0.08] cursor-pointer disabled:opacity-40 transition-colors ${
              downloadFeedback === 'saved'
                ? 'text-emerald-400 bg-emerald-500/15'
                : downloadFeedback === 'error'
                ? 'text-rose-400 bg-rose-500/15'
                : 'text-stone-300 hover:text-white'
            }`}
            title={
              isExportingPdf
                ? 'Saving PDF...'
                : downloadFeedback === 'saved'
                ? 'Saved to Downloads!'
                : downloadFeedback === 'error'
                ? 'Failed to save PDF'
                : 'Download PDF Document (Ctrl+S)'
            }
          >
            {downloadFeedback === 'saved' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Download className={`h-3.5 w-3.5 ${isExportingPdf ? 'animate-bounce text-purple-400' : ''}`} />
            )}
          </button>

          {/* Print PDF */}
          <button
            onClick={handlePrint}
            disabled={isPrinting}
            className="p-1.5 rounded hover:bg-white/[0.08] text-stone-400 hover:text-stone-200 cursor-pointer disabled:opacity-40"
            title={isPrinting ? 'Preparing Print...' : 'Print Document (Ctrl+P)'}
          >
            <Printer className={`h-3.5 w-3.5 ${isPrinting ? 'animate-pulse text-amber-400' : ''}`} />
          </button>

          {/* Fullscreen-only: Dock alignment (Top/Bottom/Left/Right) + Pin/Unpin */}
          {isFullscreen && (
            <>
              <div className={isVerticalBar ? 'w-5 h-[1px] bg-white/[0.1] my-0.5' : 'h-4 w-[1px] bg-white/[0.1] mx-1'} />
              <div
                className={isVerticalBar ? 'flex flex-col items-center gap-0.5 bg-white/[0.04] rounded-lg p-0.5 border border-white/[0.06]' : 'flex items-center space-x-0.5 bg-white/[0.04] rounded-lg p-0.5 border border-white/[0.06]'}
                title="Align fullscreen toolbar"
              >
                {([
                  { id: 'top', icon: PanelTop, label: 'Dock Top' },
                  { id: 'bottom', icon: PanelBottom, label: 'Dock Bottom' },
                  { id: 'left', icon: PanelLeft, label: 'Dock Left' },
                  { id: 'right', icon: PanelRight, label: 'Dock Right' },
                ] as const).map(({ id, icon: Icon, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => changeToolbarDock(id)}
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      toolbarDock === id
                        ? 'bg-purple-500/30 text-purple-200'
                        : 'text-stone-400 hover:text-white hover:bg-white/[0.08]'
                    }`}
                    title={label}
                  >
                    <Icon className="h-3 w-3" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={toggleToolbarPinned}
                className={`p-1.5 rounded hover:bg-white/[0.08] cursor-pointer transition-colors ${
                  isToolbarPinned ? 'text-amber-300 bg-amber-500/15' : 'text-stone-400 hover:text-stone-200'
                }`}
                title={
                  isToolbarPinned
                    ? 'Unpin menu bar (auto-hide on mouse away, show on edge hover)'
                    : 'Pin menu bar'
                }
              >
                {isToolbarPinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
            </>
          )}

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className={`p-1.5 rounded hover:bg-white/[0.08] cursor-pointer transition-colors ${
              isFullscreen ? 'text-purple-300 bg-purple-500/20' : 'text-stone-400 hover:text-stone-200'
            }`}
            title={isFullscreen ? 'Exit Fullscreen (Esc / F11)' : 'Toggle Fullscreen (F11)'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* In-Document Search Bar Drawer with Next / Prev Match Navigation */}
      {isSearchOpen && (
        <div className="absolute right-4 top-13 z-40 bg-[#1c1919] border border-white/[0.12] rounded-xl px-3 py-2 shadow-2xl flex items-center space-x-2 text-xs animate-in fade-in slide-in-from-top-2">
          <Search className="h-3.5 w-3.5 text-stone-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) {
                  handlePrevMatch();
                } else {
                  handleNextMatch();
                }
              } else if (e.key === 'Escape') {
                setIsSearchOpen(false);
                handleSearch('');
              }
            }}
            placeholder="Search text in document..."
            className="bg-transparent text-xs text-white placeholder-stone-500 focus:outline-none w-48"
            autoFocus
          />
          {searchQuery.trim() && (
            <span className="text-[11px] text-stone-300 font-mono px-1 select-none whitespace-nowrap">
              {isSearching
                ? 'Searching...'
                : allMatches.length > 0
                ? `${activeMatchIdx + 1} of ${allMatches.length}`
                : '0 matches'}
            </span>
          )}
          <div className="flex items-center space-x-0.5 border-l border-white/[0.1] pl-1.5">
            <button
              onClick={handlePrevMatch}
              disabled={allMatches.length === 0}
              className="p-1 rounded hover:bg-white/[0.1] text-stone-400 hover:text-stone-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              title="Previous Match (Shift+Enter)"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleNextMatch}
              disabled={allMatches.length === 0}
              className="p-1 rounded hover:bg-white/[0.1] text-stone-400 hover:text-stone-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              title="Next Match (Enter)"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            onClick={() => {
              setIsSearchOpen(false);
              handleSearch('');
            }}
            className="p-1 text-stone-500 hover:text-stone-300 cursor-pointer ml-1"
            title="Close Search (Esc)"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* 2. Main Document Viewport: Clean, Hardware Accelerated HTML5 Canvas */}
      <div
        ref={containerRef}
        onScroll={handleViewportScroll}
        className="flex-1 w-full overflow-auto bg-[#0f0d0d] p-6 flex justify-center items-start custom-scrollbar relative"
      >
        {isLoadingDoc ? (
          <div className="flex flex-col items-center justify-center h-full space-y-3 text-stone-400">
            <div className="w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs">Loading PDF Studio Document...</span>
          </div>
        ) : docLoadError ? (
          <div className="flex flex-col items-center justify-center h-full space-y-2 text-rose-400 text-xs">
            <span>Unable to load document: {docLoadError}</span>
            <button
              onClick={handleOpenLocalFile}
              className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-stone-200 mt-2"
            >
              Open Another PDF
            </button>
          </div>
        ) : (
          <div
            className={`transition-all duration-200 ${
              viewMode === 'two-page'
                ? 'grid grid-cols-2 gap-5 items-start justify-items-center'
                : 'flex flex-col items-center gap-6'
            }`}
          >
            {visiblePages.map((pNum) => {
              const rot = rotations[pNum] || 0;
              const pageNotes = notes.filter((n) => n.page === pNum);

              const dims = pageDimensions[pNum] || pageDimensions[1] || { width: 595, height: 842 };
              const baseWidth = (dims.width || 595) * zoom;
              const baseHeight = (dims.height || 842) * zoom;

              return (
                <div
                  key={pNum}
                  data-page-num={pNum}
                  ref={(el) => {
                    pageContainerRefs.current[pNum] = el;
                  }}
                  style={{
                    width: `${baseWidth}px`,
                    height: `${baseHeight}px`,
                    minHeight: `${baseHeight}px`
                  }}
                  className={`bg-white text-stone-900 shadow-2xl rounded-sm relative overflow-hidden ${
                    activeTool === 'select' ? 'select-text' : 'select-none'
                  }`}
                  onClick={(e) => handleAddStickyNote(e, pNum)}
                >
                  {/* Background PDF Render Canvas */}
                  <canvas
                    ref={(el) => {
                      bgCanvasRefs.current[pNum] = el;
                    }}
                    className="absolute top-0 left-0 z-0 bg-white pointer-events-none"
                    style={{
                      width: `${baseWidth}px`,
                      height: `${baseHeight}px`
                    }}
                  />

                  {/* Fallback empty canvas lines if no real PDF is loaded */}
                  {!pdfDoc && (
                    <div className="absolute inset-0 p-8 flex flex-col justify-between font-serif z-0 pointer-events-none select-none text-stone-700">
                      <div className="flex items-center justify-between border-b border-stone-200 pb-3 text-[11px] text-stone-400">
                        <span>{localDocTitle}</span>
                        <span>Page {pNum} of {pagesCount}</span>
                      </div>
                      <div className="space-y-4 py-8">
                        <h2 className="text-lg font-bold font-sans text-stone-900">
                          Mark PDF & Document Studio
                        </h2>
                        <p className="text-xs leading-relaxed text-stone-600">
                          This is an offline document workspace. You can annotate with highlighters and pens,
                          add customizable sticky notes, draw geometric shapes, extract OCR text, and convert
                          to Microsoft Word, Excel, and PowerPoint.
                        </p>
                      </div>
                      <div className="text-center text-[10px] text-stone-400 font-sans border-t border-stone-100 pt-2">
                        Mark Offline Document Engine • Zero Telemetry & High Privacy
                      </div>
                    </div>
                  )}

                  {/* TextLayer: Native Selectable & Highlightable Text Layer */}
                  <div
                    ref={(el) => {
                      textLayerRefs.current[pNum] = el;
                    }}
                    className={`textLayer absolute top-0 left-0 z-10 ${
                      activeTool === 'select' ? 'pointer-events-auto select-text' : 'pointer-events-none select-none'
                    }`}
                    style={{
                      width: `${baseWidth}px`,
                      height: `${baseHeight}px`
                    }}
                  />

                  {/* Annotations & Hyperlinks Layer (container pointer-events-none so text underneath is selectable!) */}
                  <div
                    ref={(el) => {
                      annotationLayerRefs.current[pNum] = el;
                    }}
                    className="annotationLayer absolute top-0 left-0 z-15 pointer-events-none"
                    style={{
                      width: `${baseWidth}px`,
                      height: `${baseHeight}px`
                    }}
                  />

                  {/* Annotations & Vector Drawing Overlay Canvas */}
                  <canvas
                    ref={(el) => {
                      overlayCanvasRefs.current[pNum] = el;
                    }}
                    style={{
                      width: `${baseWidth}px`,
                      height: `${baseHeight}px`
                    }}
                    onMouseDown={(e) => handleCanvasMouseDown(e, pNum)}
                    onMouseMove={(e) => handleCanvasMouseMove(e, pNum)}
                    onMouseUp={(e) => handleCanvasMouseUp(e, pNum)}
                    className={`absolute top-0 left-0 z-20 ${
                      activeTool === 'select'
                        ? 'pointer-events-none'
                        : activeTool === 'eraser'
                        ? 'cursor-cell pointer-events-auto'
                        : activeTool === 'stickynote'
                        ? 'cursor-pointer pointer-events-auto'
                        : 'cursor-crosshair pointer-events-auto'
                    }`}
                  />

                  {/* Interactive Resizable Sticky Notes Layer */}
                  {pageNotes.map((note) => (
                    <div
                      key={note.id}
                      style={{
                        left: `${note.x * zoom}px`,
                        top: `${note.y * zoom}px`,
                        width: `${note.width * zoom}px`,
                        minHeight: `${note.height * zoom}px`,
                        backgroundColor: note.bgColor,
                        color: note.textColor
                      }}
                      className="absolute z-30 p-2 rounded-xl shadow-xl border border-black/10 flex flex-col justify-between text-xs font-sans group select-none"
                    >
                      {/* Sticky Note Header: Drag bar + Color palette + Close */}
                      <div
                        onMouseDown={(e) => handleNoteMoveStart(e, note)}
                        className="flex items-center justify-between pb-1 border-b border-black/10 text-[10px] opacity-80 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-center space-x-1">
                          {STICKY_BG_COLORS.map((c) => (
                            <button
                              key={c.name}
                              onClick={(e) => {
                                e.stopPropagation();
                                pushHistory();
                                setNotes((prev) =>
                                  prev.map((n) =>
                                    n.id === note.id ? { ...n, bgColor: c.bg, textColor: c.text } : n
                                  )
                                );
                              }}
                              style={{ backgroundColor: c.bg }}
                              className={`h-2.5 w-2.5 rounded-full border border-black/20 ${
                                note.bgColor === c.bg ? 'scale-125 ring-1 ring-black/40' : ''
                              }`}
                              title={c.name}
                            />
                          ))}
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            pushHistory();
                            setNotes((prev) => prev.filter((n) => n.id !== note.id));
                          }}
                          className="hover:text-red-700 cursor-pointer p-0.5"
                          title="Delete note"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>

                      {/* Sticky Note Editable Textarea */}
                      <textarea
                        value={note.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNotes((prev) =>
                            prev.map((n) => (n.id === note.id ? { ...n, text: val } : n))
                          );
                        }}
                        className="w-full flex-1 bg-transparent border-none resize-none focus:outline-none text-[11px] pt-1"
                        placeholder="Write a comment..."
                      />

                      {/* Resize Handle at Bottom-Right */}
                      <div
                        onMouseDown={(e) => handleNoteResizeStart(e, note)}
                        className="self-end cursor-se-resize p-0.5 opacity-40 hover:opacity-100"
                        title="Drag to resize note"
                      >
                        <div className="w-2 h-2 border-r-2 border-b-2 border-black/50" />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. OCR Text Extractor Drawer / Modal */}
      {ocrText && (
        <div className="absolute inset-x-0 bottom-0 max-h-72 bg-[#191616] border-t border-white/[0.08] p-4 shadow-2xl z-40 animate-in slide-in-from-bottom-6">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-2 mb-2">
            <div className="flex items-center space-x-2">
              <FileText className="h-4 w-4 text-purple-400" />
              <span className="font-semibold text-xs text-white">Full Document OCR / Extracted Text</span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => {
                  const blob = new Blob([ocrText], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  const base = localDocTitle.replace(/\.pdf$/i, '') || 'document';
                  a.download = `${base}-extracted.txt`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.1] text-xs text-stone-200 flex items-center space-x-1 cursor-pointer"
                title="Save extracted text as .txt"
              >
                <Download className="h-3 w-3" />
                <span>Save .txt</span>
              </button>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(ocrText);
                  setCopiedNotification(true);
                  setTimeout(() => setCopiedNotification(false), 1500);
                }}
                className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.1] text-xs text-stone-200 flex items-center space-x-1 cursor-pointer"
              >
                {copiedNotification ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedNotification ? 'Copied' : 'Copy All'}</span>
              </button>
              <button onClick={() => setOcrText(null)} className="p-1 text-stone-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <textarea
            value={ocrText}
            readOnly
            className="w-full h-44 bg-black/30 p-2.5 rounded-lg border border-white/[0.04] text-xs font-mono text-stone-300 focus:outline-none resize-none select-text"
          />
        </div>
      )}

      {/* 4. Page Manipulation Modal (Merge, Split, Extract, Delete) */}
      {showPageManager && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#1a1717] border border-white/[0.08] rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center space-x-2">
                <Layers className="h-4 w-4 text-rose-400" />
                <h3 className="font-semibold text-sm text-white">Page Manipulation Studio</h3>
                <span className="text-[10.5px] text-stone-500">Click to jump · Drag or use arrows to reorder</span>
              </div>
              <button onClick={() => setShowPageManager(false)} className="text-stone-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2.5 max-h-72 overflow-y-auto p-1 custom-scrollbar">
              {visiblePages.map((p, idx) => (
                <div
                  key={p}
                  draggable
                  onDragStart={(e) => {
                    setDraggedPageId(p);
                    e.dataTransfer.effectAllowed = 'move';
                    try { e.dataTransfer.setData('text/plain', String(p)); } catch {}
                  }}
                  onDragOver={(e) => {
                    if (draggedPageId === null || draggedPageId === p) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTargetPageId !== p) setDropTargetPageId(p);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const src = draggedPageId ?? Number(e.dataTransfer.getData('text/plain'));
                    if (src && src !== p) handleReorderPage(src, p);
                    setDraggedPageId(null);
                    setDropTargetPageId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedPageId(null);
                    setDropTargetPageId(null);
                  }}
                  className={`p-2.5 rounded-xl border flex flex-col items-center justify-between text-xs space-y-2 transition-all cursor-grab active:cursor-grabbing ${
                    draggedPageId === p
                      ? 'opacity-40 scale-95'
                      : dropTargetPageId === p
                      ? 'border-purple-400 bg-purple-500/20 ring-2 ring-purple-400/50'
                      : currentPage === p
                      ? 'border-purple-500 bg-purple-500/10'
                      : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowPageManager(false);
                      requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                          scrollToPage(p);
                        });
                      });
                    }}
                    className="h-16 w-12 bg-white rounded shadow text-[9px] text-stone-700 flex flex-col items-center justify-center font-bold cursor-pointer hover:ring-2 hover:ring-purple-400 transition-all"
                    title={`Jump to Page ${idx + 1}${p !== idx + 1 ? ` (Original P.${p})` : ''}`}
                  >
                    <span>#{idx + 1}</span>
                    {p !== idx + 1 && (
                      <span className="text-[7.5px] text-stone-400 font-normal">was {p}</span>
                    )}
                  </button>
                  <span className="font-mono text-[10px] text-stone-400">
                    Page {idx + 1}
                  </span>
                  <div className="flex items-center space-x-0.5">
                    <button
                      type="button"
                      onClick={() => handleMovePageStep(p, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded hover:bg-white/[0.1] text-stone-400 hover:text-stone-200 disabled:opacity-20 cursor-pointer"
                      title="Move Left / Earlier"
                    >
                      <ChevronLeft className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMovePageStep(p, 1)}
                      disabled={idx === visiblePages.length - 1}
                      className="p-1 rounded hover:bg-white/[0.1] text-stone-400 hover:text-stone-200 disabled:opacity-20 cursor-pointer"
                      title="Move Right / Later"
                    >
                      <ChevronRight className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRotate(true, p)}
                      className="p-1 rounded hover:bg-white/[0.1] text-stone-400 hover:text-stone-200 cursor-pointer"
                      title="Rotate This Page"
                    >
                      <RotateCw className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePage(p)}
                      disabled={visiblePages.length <= 1}
                      className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-400 disabled:opacity-20 cursor-pointer"
                      title="Delete Page"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleAddBlankPage}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-stone-200 flex items-center space-x-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Blank Page</span>
                </button>
                {isPageOrderModified && pdfDoc && (
                  <button
                    type="button"
                    onClick={() => {
                      setPageOrder(Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1));
                      setPagesCount(pdfDoc.numPages);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs text-stone-400 hover:text-white cursor-pointer"
                  >
                    Reset Order
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={() => {
                    handleDownload();
                    setShowPageManager(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-stone-200 flex items-center space-x-1 cursor-pointer"
                >
                  <span>Extract Page {currentPage}</span>
                </button>
                <button
                  onClick={() => setShowPageManager(false)}
                  className="px-3 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-600 text-xs text-white font-medium cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
