import { AnimatePresence, MotionConfig } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  DEFAULT_ROUTE_CONFIG,
  homePath,
  postPartialPath,
} from "@tsukue/config";
import { cardLayoutId, type DeskArticle, type DeskItem } from "../../lib/cards";
import { useI18n } from "../../hooks/useI18n";
import Comments from "../comments/Comments";
import DeskHeader from "./DeskHeader";
import DeskRail, { type DeskRailGeometryListener } from "./DeskRail";
import Sheet from "./Sheet";
import type { RailEdgeSpring } from "./useRailRebound";
import useDeskDistanceRecord from "./useDeskDistanceRecord";
import {
  createDeskLightingGeometry,
  type DeskLightingGeometryBinding,
} from "./lighting/geometry";
import type {
  mountDeskLighting,
  DeskLightingController,
} from "./lighting/shader";
import { mountWindowLighting } from "./lighting/candidates";

type OpenSheetMode =
  | {
      type: "article";
      slug: string;
      lang: string;
      html: string;
      instant: boolean;
    }
  | { type: "about"; lang: string; html: string; instant: boolean };

type DeskMode =
  | { type: "desk" }
  | { type: "opening"; href: string }
  | OpenSheetMode;

interface DeskAppProps {
  items: DeskItem[];
  lang?: string;
  /**
   * Set by the content routes: the page was loaded *on* this sheet, so the desk
   * opens with it up rather than offering a card to click.
   */
  initialSheet?: { kind: "article" | "about"; slug?: string; lang: string };
  /**
   * Public Turnstile site key, resolved at build time. Empty means the comment
   * form is replaced by a notice rather than a form that cannot submit.
   */
  turnstileSiteKey?: string;
  /** Isolated design previews can change lighting without replacing the desk. */
  lightingRenderer?: typeof mountDeskLighting;
  /** Isolated spring previews leave the production gesture behavior unchanged. */
  edgeSpring?: RailEdgeSpring;
  /** Return to an embedded desk's route rather than the site's homepage. */
  deskPath?: string;
}

/** The server-rendered sheet a content route ships for readers without JS. */
const FALLBACK_SELECTOR = "[data-sheet-fallback]";
const SHEET_BODY_SELECTOR = ".sheet-body";
const PAGE_HEAD_SELECTOR =
  'title, meta[name="description"], link[rel="canonical"], link[rel="alternate"][hreflang], meta[property^="og:"], meta[name^="twitter:"]';

interface PageHeadSnapshot {
  lang: string;
  elements: Element[];
}

function capturePageHead(root: ParentNode, lang: string): PageHeadSnapshot {
  const elements = Array.from(root.querySelectorAll(PAGE_HEAD_SELECTOR));
  if (!elements.some((element) => element.tagName === "TITLE")) {
    throw new Error("Page metadata is missing its title.");
  }
  return { lang, elements };
}

function applyPageHead(head: PageHeadSnapshot) {
  document.head
    .querySelectorAll(PAGE_HEAD_SELECTOR)
    .forEach((node) => node.remove());
  document.head.append(
    ...head.elements.map((element) => element.cloneNode(true)),
  );
  document.documentElement.lang = head.lang;
  document.body.dataset.lang = head.lang;
}

/**
 * Astro serves these routes from `index.html`, so whether a trailing slash
 * arrives depends on the host. Both sides are normalised before comparing.
 */
function normalisePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

/** The URL selects content; history state only records a safe way to close it. */
function sheetAtPath(
  items: readonly DeskItem[],
  pathname: string,
): DeskItem | undefined {
  const target = normalisePath(pathname);
  return items.find((item) => normalisePath(item.href) === target);
}

function sheetMode(
  item: DeskItem,
  html: string,
  lang: string,
  instant: boolean,
): OpenSheetMode {
  return item.kind === "article"
    ? { type: "article", slug: item.slug, lang: item.lang, html, instant }
    : { type: "about", lang, html, instant };
}

function hasDeskBackEntry(): boolean {
  const state: unknown = window.history.state;
  return (
    state !== null &&
    typeof state === "object" &&
    "deskSheet" in state &&
    state.deskSheet === true
  );
}

/**
 * The article's own title, for naming its dialog. A dialog called "Back" tells
 * a screen reader nothing about what opened.
 */
function articleTitle(
  items: readonly DeskItem[],
  article: { slug: string; lang: string },
): string | undefined {
  return items.find(
    (item): item is DeskArticle =>
      item.kind === "article" &&
      item.slug === article.slug &&
      item.lang === article.lang,
  )?.title;
}

export default function DeskApp({
  items,
  lang = DEFAULT_ROUTE_CONFIG.defaultLang,
  initialSheet,
  turnstileSiteKey = "",
  lightingRenderer = mountWindowLighting,
  edgeSpring,
  deskPath,
}: DeskAppProps) {
  const { t } = useI18n(lang);
  const deskHref = deskPath ?? homePath(lang);

  // Landing on a sheet starts focused on the card it belongs to, so the rail is
  // already where the sheet is rather than sliding there once it appears.
  const [focusedIndex, setFocusedIndex] = useState(() => {
    if (!initialSheet) return 0;
    const index = items.findIndex((item) =>
      initialSheet.kind === "about"
        ? item.kind === "about"
        : item.kind === "article" &&
          item.slug === initialSheet.slug &&
          item.lang === initialSheet.lang,
    );
    return index > 0 ? index : 0;
  });
  const [mode, setMode] = useState<DeskMode>({ type: "desk" });
  const [hasPlacements, setHasPlacements] = useState(false);
  const [placementResetKey, setPlacementResetKey] = useState(0);
  const resetPlacements = useCallback(
    () => setPlacementResetKey((key) => key + 1),
    [],
  );

  const deskRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const initialContentRef = useRef<{
    href: string;
    html: string;
    head: PageHeadSnapshot;
  } | null>(null);
  const homeHeadRef = useRef<PageHeadSnapshot | null>(null);
  const closingToDeskRef = useRef(false);
  const pendingRequestRef = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const geometryRef = useRef<DeskLightingGeometryBinding | null>(null);
  const latestGeometryRef = useRef<
    [HTMLUListElement, readonly number[], number, boolean] | null
  >(null);
  const lightingRef = useRef<DeskLightingController | null>(null);
  const dialogOpenRef = useRef(false);
  const layoutAnimatingRef = useRef(false);
  const scrollingRef = useRef(false);
  const {
    feedbackRef,
    scoreRef,
    bestRef,
    comboRef,
    announcementRef,
    observe: observeDistance,
    onOutwardGesture,
  } = useDeskDistanceRecord(lang);

  const syncLightingPause = useCallback(() => {
    lightingRef.current?.setPaused(
      dialogOpenRef.current ||
        layoutAnimatingRef.current ||
        scrollingRef.current,
    );
  }, []);

  // Native scrolling can advance on the compositor before the canvas gets
  // its next frame. Keep the shadow on the moving paper until scroll settles.
  const handleScrollActivity = useCallback(
    (scrolling: boolean) => {
      scrollingRef.current = scrolling;
      syncLightingPause();
    },
    [syncLightingPause],
  );

  const handleLayoutAnimationStart = useCallback(() => {
    if (mode.type !== "desk") return;
    layoutAnimatingRef.current = true;
    syncLightingPause();
  }, [mode.type, syncLightingPause]);

  const handleLayoutAnimationComplete = useCallback(() => {
    layoutAnimatingRef.current = false;
    syncLightingPause();
  }, [syncLightingPause]);

  const onRailGeometry = useCallback<DeskRailGeometryListener>(
    (rail, centres, nearest, layoutChanged) => {
      latestGeometryRef.current = [rail, centres, nearest, layoutChanged];
      const binding = geometryRef.current;
      if (!binding) return;
      binding.update(rail, centres, nearest, layoutChanged);
      if (!layoutChanged)
        observeDistance(binding.geometry, rail, dialogOpenRef.current);
    },
    [observeDistance],
  );

  useEffect(() => {
    const stage = deskRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const binding = createDeskLightingGeometry(stage, items.length);
    geometryRef.current = binding;
    const latest = latestGeometryRef.current;
    if (latest) {
      const [rail, centres, nearest] = latest;
      binding.update(rail, centres, nearest, true);
      binding.update(rail, centres, nearest, false);
    }
    const lighting = lightingRenderer(canvas, stage, binding.geometry);
    lightingRef.current = lighting;
    const syncDialogState = () => {
      dialogOpenRef.current = !!stage.querySelector("dialog[open]");
      syncLightingPause();
    };
    const observer = new MutationObserver(syncDialogState);
    observer.observe(stage, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    syncDialogState();

    return () => {
      observer.disconnect();
      lighting?.dispose();
      if (lightingRef.current === lighting) lightingRef.current = null;
      geometryRef.current = null;
    };
  }, [items.length, lightingRenderer, syncLightingPause]);

  const cancelPending = useCallback(() => {
    pendingRequestRef.current?.abort();
    pendingRequestRef.current = null;
  }, []);

  const loadSheet = useCallback(
    async (item: DeskItem) => {
      cancelPending();
      const target = normalisePath(item.href);
      const index = items.findIndex(
        (candidate) => candidate.href === item.href,
      );
      if (index >= 0) setFocusedIndex(index);
      const initial = initialContentRef.current;
      if (initial && normalisePath(initial.href) === target) {
        applyPageHead(initial.head);
        setMode(sheetMode(item, initial.html, lang, true));
        return;
      }

      const controller = new AbortController();
      pendingRequestRef.current = controller;
      setMode({ type: "opening", href: item.href });

      // Aborting is not enough: a response may already have arrived, or a
      // traversal may have returned to the same URL with a newer request.
      const isCurrent = () =>
        !controller.signal.aborted &&
        pendingRequestRef.current === controller &&
        normalisePath(window.location.pathname) === target;

      try {
        const response = await fetch(
          item.kind === "article" ? postPartialPath(item) : item.href,
          { signal: controller.signal },
        );
        if (!isCurrent()) return;
        if (!response.ok) {
          throw new Error(`Could not fetch ${item.href}: ${response.status}`);
        }

        const html = await response.text();
        if (!isCurrent()) return;
        const document_ = new DOMParser().parseFromString(html, "text/html");
        const content = document_.querySelector(
          item.kind === "article"
            ? "article"
            : `${FALLBACK_SELECTOR} ${SHEET_BODY_SELECTOR}`,
        );
        if (!content) {
          throw new Error(`No sheet content in ${item.href}.`);
        }

        const metadata = document_.querySelector<HTMLTemplateElement>(
          "template[data-page-head]",
        );
        if (item.kind === "article" && !metadata) {
          throw new Error(`No page metadata in the partial for ${item.href}.`);
        }
        const head = metadata
          ? capturePageHead(metadata.content, metadata.dataset.lang ?? lang)
          : capturePageHead(
              document_.head,
              document_.documentElement.lang || lang,
            );
        applyPageHead(head);

        setMode(
          sheetMode(
            item,
            item.kind === "article" ? content.outerHTML : content.innerHTML,
            lang,
            false,
          ),
        );
      } catch (error) {
        if (!isCurrent()) return;
        console.error(
          `Could not load ${item.href}; navigating instead.`,
          error,
        );
        window.location.assign(item.href);
      } finally {
        if (pendingRequestRef.current === controller) {
          pendingRequestRef.current = null;
        }
      }
    },
    [cancelPending, items, lang],
  );

  useEffect(() => cancelPending, [cancelPending]);

  const openArticle = useCallback(
    (item: DeskArticle) => {
      closingToDeskRef.current = false;
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (
        normalisePath(window.location.pathname) !== normalisePath(item.href)
      ) {
        // Replacing an in-flight sheet keeps a single desk entry behind it.
        // The marker records provenance, not a second copy of the open content.
        const method = hasDeskBackEntry() ? "replaceState" : "pushState";
        window.history[method]({ deskSheet: true }, "", item.href);
      }
      void loadSheet(item);
    },
    [loadSheet],
  );

  const closeSheet = useCallback(() => {
    cancelPending();
    const homeHead = homeHeadRef.current;
    if (!homeHead) {
      window.location.assign(deskHref);
      return;
    }
    applyPageHead(homeHead);
    setMode({ type: "desk" });
    if (hasDeskBackEntry()) {
      closingToDeskRef.current = true;
      window.history.back();
    } else {
      // A direct landing has no known desk entry behind it. Do not send the
      // reader out of the site; Back can still restore that original sheet.
      window.history.pushState(null, "", deskHref);
    }
  }, [cancelPending, deskHref]);

  const restoreDeskFocus = useCallback(() => {
    if (normalisePath(window.location.pathname) !== normalisePath(deskHref)) {
      return;
    }
    const previous = returnFocusRef.current;
    const target =
      previous?.isConnected && previous !== document.body
        ? previous
        : deskRef.current?.querySelector<HTMLElement>(
            ".desk-card[data-focused]",
          );
    target?.focus({ preventScroll: true });
    returnFocusRef.current = null;
  }, [deskHref]);

  useEffect(() => {
    const handlePopState = () => {
      const item = sheetAtPath(items, window.location.pathname);
      if (closingToDeskRef.current) {
        if (item && hasDeskBackEntry()) {
          window.history.back();
          return;
        }
        closingToDeskRef.current = false;
      }
      if (item) {
        // A fragment traversal within the current article must not replace
        // its DOM and reset the reader's scroll position.
        if (
          (item.kind === "article" &&
            mode.type === "article" &&
            item.slug === mode.slug &&
            item.lang === mode.lang) ||
          (item.kind === "about" && mode.type === "about")
        )
          return;
        void loadSheet(item);
      } else {
        cancelPending();
        if (homeHeadRef.current) applyPageHead(homeHeadRef.current);
        // UI close already started the exit. Its Back traversal must not
        // commit another desk render and remeasure the paper mid-projection.
        setMode((current) =>
          current.type === "desk" ? current : { type: "desk" },
        );
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [cancelPending, items, loadSheet, mode]);

  // Adopt the build-time sheet without refetching it. Retain its HTML so Back
  // restores direct article and About landings through the same URL resolver.
  useLayoutEffect(() => {
    const homeMetadata = document.querySelector<HTMLTemplateElement>(
      "template[data-desk-head]",
    );
    homeHeadRef.current = homeMetadata
      ? capturePageHead(homeMetadata.content, homeMetadata.dataset.lang ?? lang)
      : initialSheet
        ? null
        : capturePageHead(document.head, lang);
    if (!initialSheet) return;
    const fallback = document.querySelector(FALLBACK_SELECTOR);
    const body = fallback?.querySelector(SHEET_BODY_SELECTOR);
    const item = sheetAtPath(items, window.location.pathname);
    if (!fallback || !body || !item) return;

    const html = body.innerHTML;
    initialContentRef.current = {
      href: item.href,
      html,
      head: capturePageHead(document.head, document.documentElement.lang),
    };
    fallback.remove();
    setMode(sheetMode(item, html, lang, true));
  }, [initialSheet, items, lang]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Open dialogs handle Escape natively; loading is still cancellable
      // before a dialog exists.
      if (event.key === "Escape" && mode.type === "opening") {
        event.preventDefault();
        closeSheet();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeSheet, mode.type]);

  const handleOpenArticle = useCallback(
    (item: DeskItem) => {
      if (item.kind === "article") openArticle(item);
    },
    [openArticle],
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="desk desk-app" ref={deskRef}>
        <canvas
          ref={canvasRef}
          className="desk-lighting-canvas"
          aria-hidden="true"
        />
        <DeskHeader
          lang={lang}
          hasPlacements={hasPlacements}
          onResetPlacements={resetPlacements}
        />
        <DeskRail
          items={items}
          lang={lang}
          focusedIndex={focusedIndex}
          onFocusIndex={setFocusedIndex}
          onOpenArticle={handleOpenArticle}
          opening={mode.type === "opening"}
          entrance={!initialSheet}
          edgeSpring={edgeSpring}
          placementResetKey={placementResetKey}
          onOutwardGesture={onOutwardGesture}
          onPlacementsChange={setHasPlacements}
          expandedLayoutId={
            mode.type === "article" ? cardLayoutId(mode) : undefined
          }
          onGeometry={onRailGeometry}
          onScrollActivity={handleScrollActivity}
          onLayoutAnimationStart={handleLayoutAnimationStart}
          onLayoutAnimationComplete={handleLayoutAnimationComplete}
        />
        <div
          ref={feedbackRef}
          className="desk-score"
          data-desk-distance-record=""
          hidden
          aria-hidden="true"
        >
          <div className="desk-impact">
            <span ref={comboRef} className="desk-combo" hidden>
              <b /> {t("desk.combo")}
            </span>
            <strong ref={scoreRef} />
            <span className="desk-score-unit">px</span>
            <span ref={bestRef} className="desk-best" />
          </div>
        </div>
        <span ref={announcementRef} className="sr-only" role="status" />
        <AnimatePresence>
          {mode.type === "article" && (
            <Sheet
              html={mode.html}
              label={articleTitle(items, mode) ?? t("article.back")}
              backLabel={t("article.back")}
              layoutId={mode.instant ? undefined : cardLayoutId(mode)}
              instant={mode.instant}
              onClose={closeSheet}
              onRestoreFocus={restoreDeskFocus}
            >
              {/*
                Comments belong to the article, not to the desk, so they live
                inside the sheet and travel with it. Keyed by slug so switching
                articles cannot show the previous thread while the next loads.
              */}
              <Comments
                key={`${mode.slug}-${mode.lang}`}
                slug={mode.slug}
                lang={mode.lang}
                siteKey={turnstileSiteKey}
              />
            </Sheet>
          )}
          {mode.type === "about" && (
            <Sheet
              html={mode.html}
              label={t("nav.about")}
              backLabel={t("nav.back")}
              instant={mode.instant}
              onClose={closeSheet}
              onRestoreFocus={restoreDeskFocus}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
