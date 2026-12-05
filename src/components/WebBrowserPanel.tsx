import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import {
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Check,
  Search,
  ExternalLink,
  Plus,
  X,
  MessageSquare,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Link2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { isSafeHttpUrl, sanitizeMarkdownHref } from "@/lib/serverSecurity";
import { copyToClipboard, readBoundedResponseText } from "@/lib/utils";

interface WebBrowserPanelProps {
  pendingNavigation?: { url: string; nonce: number } | null;
  onImportContent?: (title: string, url: string, content: string) => void;
  onInsertToPrompt?: (text: string) => void;
}

interface BookmarkItem {
  name: string;
  url: string;
}

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

interface ExtractedLink {
  label: string;
  url: string;
}

const BOOKMARKS_STORAGE_KEY = "uaw-browser-bookmarks";

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { name: "Wikipedia", url: "https://en.wikipedia.org" },
  { name: "Hacker News", url: "https://news.ycombinator.com" },
  { name: "GitHub", url: "https://github.com" },
  { name: "arXiv", url: "https://arxiv.org" },
  { name: "MDN Docs", url: "https://developer.mozilla.org" },
];

function isLikelyUrl(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  if (/^https?:\/\//i.test(clean)) return true;
  if (!clean.includes(" ") && /\.[a-z]{2,}(?:[/:?#]|$)/i.test(clean)) return true;
  return false;
}

function getSearchQueryFromDdgUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes("duckduckgo.com") && parsed.searchParams.has("q")) {
      return parsed.searchParams.get("q") || "";
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function WebBrowserPanel({
  pendingNavigation,
  onImportContent,
  onInsertToPrompt,
}: WebBrowserPanelProps) {
  const [urlInput, setUrlInput] = useState("");
  const [currentUrl, setCurrentUrl] = useState("");
  const [navHistory, setNavHistory] = useState<{ items: string[]; index: number }>({
    items: [],
    index: -1,
  });
  const [viewMode, setViewMode] = useState<"reader" | "live">("reader");
  const [liveFrameBlocked, setLiveFrameBlocked] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [scrapedContent, setScrapedContent] = useState<string>("");
  const [scrapedMarkdown, setScrapedMarkdown] = useState<string>("");
  const [scrapedTitle, setScrapedTitle] = useState("");
  const [extractedLinks, setExtractedLinks] = useState<ExtractedLink[]>([]);
  const [showLinks, setShowLinks] = useState(false);
  const [copied, setCopied] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => {
    try {
      const stored = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const valid = parsed
            .filter((b) => b && typeof b.url === "string" && isSafeHttpUrl(b.url))
            .map((b) => ({
              name: typeof b.name === "string" && b.name.trim() ? b.name.trim() : b.url,
              url: b.url,
            }));
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return DEFAULT_BOOKMARKS;
  });

  const [bookmarksOpen, setBookmarksOpen] = useState(true);
  const [bookmarkSearch, setBookmarkSearch] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newBmarkName, setNewBmarkName] = useState("");
  const [newBmarkUrl, setNewBmarkUrl] = useState("");

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrapeAbortRef = useRef<AbortController | null>(null);
  const scrapeSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      scrapeAbortRef.current?.abort();
    };
  }, []);

  const persistBookmarks = useCallback((next: BookmarkItem[]) => {
    setBookmarks(next);
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }, []);

  const runSearch = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const seq = ++scrapeSeqRef.current;
    scrapeAbortRef.current?.abort();
    const controller = new AbortController();
    scrapeAbortRef.current = controller;

    setIsLoading(true);
    setViewMode("reader");
    setScrapedTitle(`Search: "${trimmed}"`);
    setScrapedContent("");
    setScrapedMarkdown("");
    setExtractedLinks([]);
    setSearchResults([]);

    try {
      const res = await fetch("/api/web/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, maxResults: 12 }),
        signal: controller.signal,
      });
      const raw = await readBoundedResponseText(res, 2 * 1024 * 1024);
      if (controller.signal.aborted || seq !== scrapeSeqRef.current) return;

      let json: any = null;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(`Search proxy returned invalid response (HTTP ${res.status})`);
      }

      if (!res.ok || !json || json.ok === false) {
        throw new Error(json?.error || `Search failed (HTTP ${res.status})`);
      }

      const results = Array.isArray(json.results)
        ? json.results.filter(
            (r: any) => r && typeof r.url === "string" && isSafeHttpUrl(r.url)
          )
        : [];
      setSearchResults(results);
      if (results.length === 0) {
        setScrapedContent(`No web results found for "${trimmed}".`);
      }
    } catch (e: any) {
      if (controller.signal.aborted || e?.name === "AbortError" || seq !== scrapeSeqRef.current) {
        return;
      }
      setScrapedContent(`Search failed: ${e?.message || "Unable to complete search."}`);
      toast.error("Web search failed.");
    } finally {
      if (seq === scrapeSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const scrapeUrl = useCallback(
    async (urlToScrape: string) => {
      if (!urlToScrape || !isSafeHttpUrl(urlToScrape)) return;

      const ddgQuery = getSearchQueryFromDdgUrl(urlToScrape);
      if (ddgQuery !== null) {
        await runSearch(ddgQuery);
        return;
      }

      const seq = ++scrapeSeqRef.current;
      scrapeAbortRef.current?.abort();
      const controller = new AbortController();
      scrapeAbortRef.current = controller;

      setIsLoading(true);
      setSearchResults([]);
      setExtractedLinks([]);
      setShowLinks(false);
      setScrapedTitle(urlToScrape);
      setScrapedContent("");
      setScrapedMarkdown("");

      try {
        let isSameOrigin = false;
        try {
          if (typeof window !== "undefined") {
            isSameOrigin = new URL(urlToScrape).origin === window.location.origin;
          }
        } catch {
          isSameOrigin = false;
        }

        if (isSameOrigin) {
          const res = await fetch(urlToScrape, { signal: controller.signal });
          if (!res.ok) {
            await res.body?.cancel?.().catch(() => {});
            throw new Error(`HTTP ${res.status}`);
          }
          const raw = await readBoundedResponseText(res, 1024 * 1024);
          if (controller.signal.aborted || seq !== scrapeSeqRef.current) return;

          const titleMatch = raw.match(/<title[^>]*>([^<]+)<\/title>/i);
          setScrapedTitle(titleMatch?.[1]?.trim() || urlToScrape);
          const clean = raw
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 24000);
          setScrapedContent(clean || "Loaded local preview.");
          setScrapedMarkdown(clean || "Loaded local preview.");
        } else {
          const proxyRes = await fetch("/api/web/fetch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: urlToScrape }),
            signal: controller.signal,
          });
          const rawJson = await readBoundedResponseText(proxyRes, 2 * 1024 * 1024);
          if (controller.signal.aborted || seq !== scrapeSeqRef.current) return;

          let payload: any = null;
          try {
            payload = JSON.parse(rawJson);
          } catch {
            throw new Error(`Reader returned invalid response (HTTP ${proxyRes.status})`);
          }
          if (!proxyRes.ok || !payload || payload.ok === false) {
            throw new Error(payload?.error || `HTTP ${proxyRes.status}`);
          }

          const finalUrl =
            typeof payload.finalUrl === "string" && isSafeHttpUrl(payload.finalUrl)
              ? payload.finalUrl
              : urlToScrape;
          setCurrentUrl(finalUrl);
          setUrlInput(finalUrl);
          setScrapedTitle(
            typeof payload.title === "string" && payload.title.trim()
              ? payload.title.trim()
              : finalUrl
          );

          const text =
            typeof payload.text === "string" ? payload.text.trim().slice(0, 48000) : "";
          const markdown =
            typeof payload.markdown === "string" && payload.markdown.trim()
              ? payload.markdown.trim().slice(0, 48000)
              : text;
          const links: ExtractedLink[] = Array.isArray(payload.links)
            ? payload.links
                .filter(
                  (l: any) =>
                    l &&
                    typeof l.url === "string" &&
                    isSafeHttpUrl(l.url) &&
                    typeof l.label === "string"
                )
                .slice(0, 40)
            : [];

          setScrapedContent(text);
          setScrapedMarkdown(markdown);
          setExtractedLinks(links);

          if (!text && !markdown) {
            setScrapedContent(
              "No direct readable text was returned. Try switching to 'Live Frame' view."
            );
          }
        }
      } catch (e: any) {
        if (controller.signal.aborted || e?.name === "AbortError" || seq !== scrapeSeqRef.current) {
          return;
        }
        setScrapedContent(
          `Unable to load page: ${e?.message || "Request failed."}\n\nTry a search query or switch to Live Frame.`
        );
        setScrapedMarkdown("");
        toast.error("Failed to fetch page.");
      } finally {
        if (seq === scrapeSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [runSearch]
  );

  const navigateTo = useCallback(
    async (target: string, preferredMode: "reader" | "live" = "reader") => {
      const trimmed = target.trim();
      if (!trimmed) return;

      let targetUrl = trimmed;
      if (!isLikelyUrl(trimmed)) {
        targetUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`;
      } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
        targetUrl = `https://${trimmed}`;
      }

      if (!isSafeHttpUrl(targetUrl)) {
        toast.error("Only http:// and https:// URLs are permitted.");
        return;
      }

      const displayValue = getSearchQueryFromDdgUrl(targetUrl) ?? targetUrl;
      setUrlInput(displayValue);
      setCurrentUrl(targetUrl);
      setViewMode(preferredMode);
      setLiveFrameBlocked(false);

      setNavHistory((prev) => {
        const nextItems = prev.items.slice(0, prev.index + 1);
        nextItems.push(targetUrl);
        return {
          items: nextItems,
          index: nextItems.length - 1,
        };
      });

      if (preferredMode === "reader") {
        await scrapeUrl(targetUrl);
      }
    },
    [scrapeUrl]
  );

  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;
  const lastHandledNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (
      pendingNavigation?.url &&
      pendingNavigation.nonce !== lastHandledNonceRef.current
    ) {
      lastHandledNonceRef.current = pendingNavigation.nonce;
      void navigateToRef.current(pendingNavigation.url, "live");
    }
  }, [pendingNavigation]);

  useEffect(() => {
    const handleNavigateBrowser = (e: Event) => {
      const customEvent = e as CustomEvent<{ query: string }>;
      if (customEvent.detail?.query) {
        void navigateToRef.current(customEvent.detail.query, "reader");
      }
    };
    window.addEventListener("workspace-navigate-browser", handleNavigateBrowser);
    return () => {
      window.removeEventListener("workspace-navigate-browser", handleNavigateBrowser);
    };
  }, []);

  const handleGoBack = () => {
    if (navHistory.index <= 0) return;
    const prevIdx = navHistory.index - 1;
    const url = navHistory.items[prevIdx] ?? "";
    setNavHistory((prev) => ({ ...prev, index: prevIdx }));
    setLiveFrameBlocked(false);
    setUrlInput(getSearchQueryFromDdgUrl(url) ?? url);
    setCurrentUrl(url);
    if (url) {
      void scrapeUrl(url);
    } else {
      scrapeAbortRef.current?.abort();
      scrapeSeqRef.current++;
      setIsLoading(false);
      setScrapedContent("");
      setScrapedMarkdown("");
      setScrapedTitle("");
      setSearchResults([]);
      setExtractedLinks([]);
    }
  };

  const handleGoForward = () => {
    if (navHistory.index >= navHistory.items.length - 1) return;
    const nextIdx = navHistory.index + 1;
    const url = navHistory.items[nextIdx] ?? "";
    setNavHistory((prev) => ({ ...prev, index: nextIdx }));
    setLiveFrameBlocked(false);
    setUrlInput(getSearchQueryFromDdgUrl(url) ?? url);
    setCurrentUrl(url);
    if (url) {
      void scrapeUrl(url);
    } else {
      scrapeAbortRef.current?.abort();
      scrapeSeqRef.current++;
      setIsLoading(false);
      setScrapedContent("");
      setScrapedMarkdown("");
      setScrapedTitle("");
      setSearchResults([]);
      setExtractedLinks([]);
    }
  };

  const handleCopy = async () => {
    const textToCopy = scrapedMarkdown || scrapedContent;
    if (!textToCopy) return;
    const ok = await copyToClipboard(textToCopy);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    toast.success("Reader content copied to clipboard!");
  };

  const handleSendToWorkspace = () => {
    const body = scrapedMarkdown || scrapedContent;
    if (onImportContent && body) {
      onImportContent(scrapedTitle || "Web Reader Page", currentUrl, body);
      toast.success("Saved page to Knowledge Hub.");
    } else {
      toast.error("No content available to save.");
    }
  };

  const handleAddCustomBmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBmarkName.trim() || !newBmarkUrl.trim()) {
      toast.error("Enter both name and URL.");
      return;
    }
    let formattedUrl = newBmarkUrl.trim();
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(formattedUrl)) {
      formattedUrl = `https://${formattedUrl}`;
    }
    if (!isSafeHttpUrl(formattedUrl)) {
      toast.error("Bookmark URL must use http:// or https://");
      return;
    }
    const next = [...bookmarks, { name: newBmarkName.trim(), url: formattedUrl }];
    persistBookmarks(next);
    setNewBmarkName("");
    setNewBmarkUrl("");
    setShowAddForm(false);
    toast.success("Bookmark saved.");
  };

  const handleDeleteBmark = (urlToDelete: string) => {
    persistBookmarks(bookmarks.filter((b) => b.url !== urlToDelete));
    toast.success("Bookmark removed.");
  };

  const filteredBookmarks = useMemo(() => {
    const q = bookmarkSearch.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) => b.name.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
  }, [bookmarks, bookmarkSearch]);

  const markdownComponents = useMemo(
    () => ({
      a: ({ href, children }: { href?: string; children?: React.ReactNode }) => {
        const safeHref = sanitizeMarkdownHref(href);
        if (!safeHref || !isSafeHttpUrl(safeHref)) {
          return <span>{children}</span>;
        }
        return (
          <a
            href={safeHref}
            onClick={(ev) => {
              ev.preventDefault();
              void navigateTo(safeHref, "reader");
            }}
            className="text-primary underline decoration-primary/40 hover:decoration-primary cursor-pointer"
          >
            {children}
          </a>
        );
      },
      h1: ({ children }: { children?: React.ReactNode }) => (
        <h1 className="text-sm font-bold text-foreground mt-3 mb-1.5">{children}</h1>
      ),
      h2: ({ children }: { children?: React.ReactNode }) => (
        <h2 className="text-[13px] font-semibold text-foreground mt-2.5 mb-1">{children}</h2>
      ),
      h3: ({ children }: { children?: React.ReactNode }) => (
        <h3 className="text-xs font-semibold text-foreground mt-2 mb-1">{children}</h3>
      ),
      p: ({ children }: { children?: React.ReactNode }) => (
        <p className="text-[11px] leading-relaxed text-foreground/90 mb-2">{children}</p>
      ),
      ul: ({ children }: { children?: React.ReactNode }) => (
        <ul className="list-disc pl-4 space-y-1 text-[11px] text-foreground/90 mb-2">{children}</ul>
      ),
      ol: ({ children }: { children?: React.ReactNode }) => (
        <ol className="list-decimal pl-4 space-y-1 text-[11px] text-foreground/90 mb-2">{children}</ol>
      ),
      blockquote: ({ children }: { children?: React.ReactNode }) => (
        <blockquote className="border-l-2 border-primary/40 pl-2.5 text-[11px] text-muted-foreground italic my-2">
          {children}
        </blockquote>
      ),
      pre: ({ children }: { children?: React.ReactNode }) => (
        <pre className="p-2 rounded-lg bg-muted/60 border border-border/40 text-[11px] font-mono overflow-x-auto my-2">
          {children}
        </pre>
      ),
      code: ({ children }: { children?: React.ReactNode }) => (
        <code className="px-1 py-0.5 rounded bg-muted/60 font-mono text-[11px]">{children}</code>
      ),
    }),
    [navigateTo]
  );

  const isSearchView = currentUrl ? getSearchQueryFromDdgUrl(currentUrl) !== null : false;

  return (
    <div className="h-full flex flex-col bg-background/60 text-foreground text-xs rounded-xl overflow-hidden border border-border/40 min-w-0">
      {/* Compact Single-Line Navigation & Search Bar */}
      <div className="p-2 border-b border-border/30 bg-muted/25 flex flex-col gap-1.5 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void navigateTo(urlInput, "reader");
          }}
          className="flex items-center gap-1 min-w-0 font-sans"
        >
          <TooltipProvider delay={250}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg shrink-0"
                    onClick={handleGoBack}
                    disabled={navHistory.index <= 0}
                    aria-label="Reader back"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </Button>
                }
              />
              <TooltipContent side="bottom">Back</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg shrink-0"
                    onClick={handleGoForward}
                    disabled={navHistory.index >= navHistory.items.length - 1}
                    aria-label="Reader forward"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                }
              />
              <TooltipContent side="bottom">Forward</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg shrink-0"
                    onClick={() => currentUrl && void scrapeUrl(currentUrl)}
                    disabled={!currentUrl || isLoading}
                    aria-label="Refresh page"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-primary" : ""}`} />
                  </Button>
                }
              />
              <TooltipContent side="bottom">Refresh</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <div className="flex-1 relative flex items-center min-w-0">
            <Search className="w-3.5 h-3.5 text-muted-foreground/60 absolute left-2 pointer-events-none" />
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              aria-label="URL or search query"
              className="pl-7 h-7 text-xs bg-background/85 border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 transition-colors rounded-lg w-full font-sans"
              placeholder="URL or search query..."
            />
          </div>

          <Button
            type="submit"
            size="sm"
            disabled={!urlInput.trim() || isLoading}
            className="h-7 px-2.5 text-[11px] font-medium rounded-lg shrink-0 cursor-pointer"
          >
            Go
          </Button>
        </form>

        {/* Compact Collapsible Bookmark Pills Strip */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setBookmarksOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <Bookmark className="w-3 h-3 text-primary shrink-0" />
              <span>Bookmarks ({bookmarks.length})</span>
              {bookmarksOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {bookmarksOpen && bookmarks.length > 6 && (
                <Input
                  value={bookmarkSearch}
                  onChange={(e) => setBookmarkSearch(e.target.value)}
                  placeholder="Filter..."
                  aria-label="Filter bookmarks"
                  className="h-6 w-24 text-[11px] px-2 bg-background border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-md"
                />
              )}
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" /> {showAddForm ? "Cancel" : "Add"}
              </button>
            </div>
          </div>

          {bookmarksOpen && (
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {filteredBookmarks.map((bookmark) => (
                <div
                  key={bookmark.url}
                  className="inline-flex items-center rounded-md border border-border/50 bg-background/80 hover:border-border transition-colors max-w-full"
                >
                  <button
                    type="button"
                    onClick={() => void navigateTo(bookmark.url, "reader")}
                    className="px-2 py-0.5 text-[11px] font-medium text-foreground/90 hover:text-foreground truncate max-w-[130px] cursor-pointer"
                  >
                    {bookmark.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBmark(bookmark.url)}
                    aria-label={`Delete bookmark ${bookmark.name}`}
                    className="pr-1.5 pl-0.5 py-0.5 text-muted-foreground hover:text-destructive transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddCustomBmark}
              className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg border border-border/40 bg-background/90"
            >
              <Input
                placeholder="Label"
                value={newBmarkName}
                onChange={(e) => setNewBmarkName(e.target.value)}
                aria-label="Bookmark label"
                className="h-7 flex-1 min-w-[80px] text-[11px] rounded-md px-2 focus-visible:ring-0 focus-visible:border-primary/50"
              />
              <Input
                placeholder="https://example.com"
                value={newBmarkUrl}
                onChange={(e) => setNewBmarkUrl(e.target.value)}
                aria-label="Bookmark URL"
                className="h-7 flex-[2] min-w-[120px] text-[11px] rounded-md px-2 focus-visible:ring-0 focus-visible:border-primary/50"
              />
              <Button
                type="submit"
                size="sm"
                className="h-7 px-2.5 text-[11px] rounded-md shrink-0 cursor-pointer"
              >
                Save
              </Button>
            </form>
          )}
        </div>

        {/* Mode & Status Row when a page/search is active */}
        {currentUrl && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-border/20">
            <div className="flex items-center gap-1 font-sans">
              <button
                type="button"
                onClick={() => {
                  setViewMode("reader");
                  if (!scrapedContent && !searchResults.length) {
                    void scrapeUrl(currentUrl);
                  }
                }}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  viewMode === "reader"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "hover:bg-muted text-muted-foreground"
                }`}
              >
                Reader
              </button>
              {!isSearchView && (
                <button
                  type="button"
                  onClick={() => setViewMode("live")}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    viewMode === "live"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "hover:bg-muted text-muted-foreground"
                  }`}
                >
                  Live Frame
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                {viewMode === "live"
                  ? "embedded frame"
                  : searchResults.length > 0
                    ? `${searchResults.length} results`
                    : `${scrapedContent.length} chars`}
              </span>
              {isSafeHttpUrl(currentUrl) && !isSearchView && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline inline-flex items-center gap-1 text-[11px] shrink-0"
                >
                  Open <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Reader / Search / Live Frame Stage */}
      <div className="flex-1 relative overflow-y-auto bg-background scrollbar-custom min-h-0">
        {!currentUrl ? (
          <div className="px-4 py-6 text-center text-[11px] text-muted-foreground">
            Enter a topic to search the web, or open any public HTTPS URL in clean Reader Markdown.
          </div>
        ) : viewMode === "live" && !isSearchView ? (
          <div className="w-full h-full relative flex flex-col">
            <div className="bg-amber-500/10 text-amber-700 dark:text-amber-300 px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-1.5 border-b border-amber-500/20 shrink-0">
              <span className="min-w-0">External sites may block framing via X-Frame-Options.</span>
              <button
                type="button"
                onClick={() => {
                  setViewMode("reader");
                  setLiveFrameBlocked(false);
                  void scrapeUrl(currentUrl);
                }}
                className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 font-semibold transition-colors cursor-pointer shrink-0"
              >
                Switch to Reader Mode
              </button>
            </div>
            {liveFrameBlocked ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 bg-muted/10">
                <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
                  This site refused embedded framing under browser frame policies.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setViewMode("reader");
                    setLiveFrameBlocked(false);
                    void scrapeUrl(currentUrl);
                  }}
                  className="h-7 text-xs cursor-pointer"
                >
                  Open in Reader Mode
                </Button>
              </div>
            ) : (
              <iframe
                id="webBrowserIframe"
                ref={(el) => {
                  if (el) {
                    el.setAttribute("credentialless", "");
                  }
                }}
                {...({ credentialless: "" } as Record<string, string>)}
                src={isSafeHttpUrl(currentUrl) ? currentUrl : "about:blank"}
                onError={() => setLiveFrameBlocked(true)}
                className="flex-1 w-full bg-white h-full border-0"
                sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                referrerPolicy="no-referrer"
                title="Web Reader Live Frame"
              />
            )}
          </div>
        ) : isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-primary" />
            <span className="text-[11px] font-medium">
              {isSearchView ? "Searching web..." : "Fetching readable page..."}
            </span>
          </div>
        ) : searchResults.length > 0 ? (
          <div className="p-3 space-y-2.5">
            {scrapedTitle && (
              <div className="text-xs font-semibold text-foreground border-b border-border/30 pb-1.5 flex items-center justify-between gap-2">
                <span className="truncate">{scrapedTitle}</span>
                <span className="text-[11px] text-muted-foreground font-normal shrink-0">
                  {searchResults.length} results
                </span>
              </div>
            )}

            <div className="space-y-2">
              {searchResults.map((res, index) => (
                <div
                  key={`${res.url}-${index}`}
                  className="p-2.5 bg-muted/20 hover:bg-muted/40 transition-colors rounded-xl border border-border/30 flex flex-col gap-1 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void navigateTo(res.url, "reader")}
                      className="text-primary font-semibold hover:underline text-xs leading-snug text-left min-w-0 flex-1 cursor-pointer"
                    >
                      {res.title}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {onInsertToPrompt && (
                        <button
                          type="button"
                          onClick={() => {
                            onInsertToPrompt(
                              `[Search Result: ${res.title}](${res.url}) - "${res.snippet}"`
                            );
                            toast.success("Result snippet inserted into prompt.");
                          }}
                          className="h-6 px-2 rounded-md text-[11px] font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 cursor-pointer inline-flex items-center gap-1"
                        >
                          <MessageSquare className="w-2.5 h-2.5" /> Quote
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void navigateTo(res.url, "reader")}
                        className="h-6 px-2 rounded-md text-[11px] font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        Read
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground font-mono truncate">{res.url}</p>
                  <p className="text-[11px] text-foreground/80 leading-relaxed line-clamp-2">
                    {res.snippet}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-3 flex flex-col gap-3">
            {scrapedTitle && (
              <div className="text-xs font-semibold text-foreground border-b border-border/30 pb-1.5 truncate">
                {scrapedTitle}
              </div>
            )}

            <div className="min-w-0 break-words">
              {scrapedMarkdown ? (
                <ReactMarkdown components={markdownComponents}>{scrapedMarkdown}</ReactMarkdown>
              ) : (
                <p className="text-[11px] leading-relaxed text-muted-foreground whitespace-pre-line">
                  {scrapedContent}
                </p>
              )}
            </div>

            {extractedLinks.length > 0 && (
              <div className="border-t border-border/25 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLinks((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Link2 className="w-3 h-3 text-primary" />
                  <span>Extracted Links ({extractedLinks.length})</span>
                  {showLinks ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                {showLinks && (
                  <div className="mt-1.5 flex flex-col gap-1 max-h-40 overflow-y-auto scrollbar-custom">
                    {extractedLinks.map((lnk) => (
                      <button
                        key={lnk.url}
                        type="button"
                        onClick={() => void navigateTo(lnk.url, "reader")}
                        className="text-left text-[11px] text-primary hover:underline truncate cursor-pointer"
                      >
                        {lnk.label} — <span className="text-muted-foreground font-mono">{lnk.url}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(scrapedMarkdown || scrapedContent) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-border/25 shrink-0">
                <Button
                  type="button"
                  onClick={handleSendToWorkspace}
                  variant="default"
                  size="sm"
                  className="h-7 px-2.5 text-[11px] rounded-lg gap-1.5 cursor-pointer"
                >
                  <Download className="w-3 h-3" /> Save to Knowledge
                </Button>

                {onInsertToPrompt && (
                  <Button
                    type="button"
                    onClick={() => {
                      const excerpt = (scrapedMarkdown || scrapedContent).slice(0, 2000);
                      onInsertToPrompt(
                        `[Source Context: ${scrapedTitle || "Web Reader"}](${currentUrl})\n\n${excerpt}`
                      );
                      toast.success("Source excerpt inserted into chat prompt.");
                    }}
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-[11px] rounded-lg gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3 h-3 text-emerald-500" /> Add to Chat
                  </Button>
                )}

                <Button
                  type="button"
                  onClick={handleCopy}
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-[11px] rounded-lg gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  Copy
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
