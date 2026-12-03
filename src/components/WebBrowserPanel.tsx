import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Globe, RefreshCw, ArrowLeft, ArrowRight, Home, Copy, FileText, Download, Check, Search, ExternalLink, Plus, Trash, MessageSquare, Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { isSafeHttpUrl } from "@/lib/serverSecurity";
import { copyToClipboard, readBoundedResponseText } from "@/lib/utils";

interface WebBrowserPanelProps {
  pendingNavigation?: { url: string; nonce: number } | null;
  onImportContent?: (title: string, url: string, content: string) => void;
  onInsertToPrompt?: (text: string) => void;
}

const DEFAULT_BOOKMARKS = [
  { name: "Wikipedia", url: "https://wikipedia.org", icon: "🌐" },
  { name: "Hacker News", url: "https://news.ycombinator.com", icon: "🧡" },
  { name: "GitHub", url: "https://github.com", icon: "💻" },
  { name: "Dev.to", url: "https://dev.to", icon: "👩‍💻" },
  { name: "arXiv papers", url: "https://arxiv.org", icon: "📝" },
  { name: "DuckDuckGo", url: "https://duckduckgo.com", icon: "🦆" },
];

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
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
  const [scrapedTitle, setScrapedTitle] = useState("");
  const [copied, setCopied] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  // Interactive Bookmarks state loaded / persisted locally
  const [bookmarks, setBookmarks] = useState<{ name: string; url: string; icon: string }[]>(() => {
    try {
      const stored = localStorage.getItem("uaw-browser-bookmarks");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((b) => b && typeof b.url === "string" && isSafeHttpUrl(b.url));
        }
      }
    } catch {}
    return DEFAULT_BOOKMARKS;
  });

  const [bookmarkSearch, setBookmarkSearch] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newBmarkName, setNewBmarkName] = useState("");
  const [newBmarkUrl, setNewBmarkUrl] = useState("");
  const [newBmarkIcon, setNewBmarkIcon] = useState("🔗");

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrapeAbortRef = useRef<AbortController | null>(null);
  const scrapeSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      scrapeAbortRef.current?.abort();
    };
  }, []);

  const isUrl = (str: string) => {
    const clean = str.trim();
    if (/^https?:\/\//i.test(clean)) return true;
    if (clean.includes(".") && !clean.includes(" ") && clean.length > 3) return true;
    return false;
  };

  const scrapeUrl = useCallback(async (urlToScrape: string) => {
    if (!urlToScrape || !isSafeHttpUrl(urlToScrape)) return;
    const seq = ++scrapeSeqRef.current;
    scrapeAbortRef.current?.abort();
    const controller = new AbortController();
    scrapeAbortRef.current = controller;

    setIsLoading(true);
    setSearchResults([]);
    setScrapedContent("Scraping and parsing index contents via safe reader proxy...");
    try {
      let text = "";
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
        if (res.ok) {
          text = await readBoundedResponseText(res, 1024 * 1024);
        } else {
          await res.body?.cancel?.().catch(() => {});
          throw new Error(`Direct fetch status: ${res.status}`);
        }
      } else {
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(urlToScrape)}`;
        const proxyRes = await fetch(proxyUrl, { signal: controller.signal });
        if (proxyRes.ok) {
          const rawProxy = await readBoundedResponseText(proxyRes, 2 * 1024 * 1024);
          const json = JSON.parse(rawProxy);
          text = typeof json?.contents === "string" ? json.contents.slice(0, 1024 * 1024) : "";
        } else {
          await proxyRes.body?.cancel?.().catch(() => {});
          throw new Error("Unable to retrieve page via reader proxy.");
        }
      }
      if (controller.signal.aborted || seq !== scrapeSeqRef.current) return;

      let parsedTitle = urlToScrape;
      if (text.includes("<title")) {
        const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (titleMatch && titleMatch[1]) {
          parsedTitle = titleMatch[1].trim();
        }
      }
      
      const isSearchPage = urlToScrape.includes("duckduckgo.com/html");
      if (isSearchPage) {
        let decQuery = "";
        try {
          const match = urlToScrape.match(/\?q=([^&]+)/);
          if (match && match[1]) {
            decQuery = decodeURIComponent(match[1]);
          }
        } catch (e) {}
        parsedTitle = `Search Results: "${decQuery || "query"}"`;
        setScrapedTitle(parsedTitle);
        
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, "text/html");
        const resultsArray: SearchResult[] = [];
        const resultNodes = doc.querySelectorAll(".result");
        
        resultNodes.forEach((node) => {
          const titleLink = node.querySelector(".result__title a");
          const snippetEl = node.querySelector(".result__snippet");
          if (titleLink) {
            let href = titleLink.getAttribute("href") || "";
            if (href.includes("uddg=")) {
              try {
                const parts = href.split("uddg=");
                if (parts[1]) {
                  const cleaned = parts[1].split("&")[0];
                  href = decodeURIComponent(cleaned);
                }
              } catch (e) {}
            }
            if (!isSafeHttpUrl(href)) return;
            resultsArray.push({
              title: titleLink.textContent?.trim() || "Untitled Link",
              url: href,
              snippet: snippetEl?.textContent?.trim() || "No text summary available."
            });
          }
        });
        
        setSearchResults(resultsArray);
        setScrapedContent("");
        if (resultsArray.length > 0) {
          toast.success(`Found ${resultsArray.length} results!`);
        } else {
          toast.success("Done, but no results back. Try another search.");
        }
      } else {
        setSearchResults([]);
        setScrapedTitle(parsedTitle);

        // Clean HTML
        if (text.includes("<html") || text.includes("<body") || text.includes("<div")) {
          const parser = new DOMParser();
          const doc = parser.parseFromString(text, "text/html");
          
          // Remove style, script, header elements
          doc.querySelectorAll("script, style, svg, header, footer, nav, iframe, link, noscript").forEach(el => el.remove());
          
          // Form readable string
          text = doc.body?.innerText || doc.documentElement?.innerText || text;
        }

        // Compact white space
        text = text.replace(/\s+/g, " ").trim();
        
        if (text.length > 0) {
          setScrapedContent(text.substring(0, 15000));
          toast.success("Page loaded successfully!");
        } else {
          setScrapedContent("No readable direct text content. Try switching to 'Live Frame' view mode on the top toolbar.");
        }
      }
    } catch (e: any) {
      if (controller.signal.aborted || e?.name === "AbortError" || seq !== scrapeSeqRef.current) {
        return;
      }
      setScrapedContent(`Web scrape failed: ${e.message}\n\ntips:\n- Try searching keywords directly (e.g. "React documentation")\n- Double check the target server allows scraping\n- Switch to "Live Frame" view tab to load interactive CSS & scripts`);
      toast.error("Retrieval failed.");
    } finally {
      if (seq === scrapeSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const navigateTo = useCallback(
    async (targetUrl: string) => {
      let formattedUrl = targetUrl.trim();
      if (!formattedUrl) return;

      if (!isUrl(formattedUrl)) {
        formattedUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(formattedUrl)}`;
      } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(formattedUrl)) {
        formattedUrl = `https://${formattedUrl}`;
      }

      if (!isSafeHttpUrl(formattedUrl)) {
        toast.error("Only http:// and https:// URLs are permitted.");
        return;
      }

      setUrlInput(formattedUrl);
      setCurrentUrl(formattedUrl);
      setLiveFrameBlocked(false);

      setNavHistory((prev) => {
        const nextItems = prev.items.slice(0, prev.index + 1);
        nextItems.push(formattedUrl);
        return {
          items: nextItems,
          index: nextItems.length - 1,
        };
      });

      await scrapeUrl(formattedUrl);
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
      setViewMode("live");
      setLiveFrameBlocked(false);
      void navigateToRef.current(pendingNavigation.url);
    }
  }, [pendingNavigation]);

  useEffect(() => {
    const handleNavigateBrowser = (e: Event) => {
      const customEvent = e as CustomEvent<{ query: string }>;
      if (customEvent.detail?.query) {
        void navigateToRef.current(customEvent.detail.query);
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
    setUrlInput(url);
    setCurrentUrl(url);
    if (url) {
      void scrapeUrl(url);
    } else {
      scrapeAbortRef.current?.abort();
      scrapeSeqRef.current++;
      setIsLoading(false);
      setScrapedContent("");
      setScrapedTitle("");
      setSearchResults([]);
    }
  };

  const handleGoForward = () => {
    if (navHistory.index >= navHistory.items.length - 1) return;
    const nextIdx = navHistory.index + 1;
    const url = navHistory.items[nextIdx] ?? "";
    setNavHistory((prev) => ({ ...prev, index: nextIdx }));
    setLiveFrameBlocked(false);
    setUrlInput(url);
    setCurrentUrl(url);
    if (url) {
      void scrapeUrl(url);
    } else {
      scrapeAbortRef.current?.abort();
      scrapeSeqRef.current++;
      setIsLoading(false);
      setScrapedContent("");
      setScrapedTitle("");
      setSearchResults([]);
    }
  };

  const handleGoHome = () => {
    scrapeAbortRef.current?.abort();
    scrapeSeqRef.current++;
    setIsLoading(false);
    setLiveFrameBlocked(false);
    setUrlInput("");
    setCurrentUrl("");
    setScrapedContent("");
    setScrapedTitle("");
    setSearchResults([]);
    setNavHistory((prev) => {
      const nextItems = prev.items.slice(0, prev.index + 1);
      nextItems.push("");
      return {
        items: nextItems,
        index: nextItems.length - 1,
      };
    });
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(scrapedContent);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    toast.success("Scraped text copied to clipboard!");
  };

  const handleSendToWorkspace = () => {
    if (onImportContent && scrapedContent) {
      onImportContent(scrapedTitle || "Scraped URL Content", currentUrl, scrapedContent);
      toast.success("Scraped content sent to workspace Knowledge Hub!");
    } else {
      toast.error("Import target was not found.");
    }
  };

  const handleAddCustomBmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBmarkName.trim() || !newBmarkUrl.trim()) {
      toast.error("Please fill name and URL parameters.");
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
    const next = [...bookmarks, { name: newBmarkName.trim(), url: formattedUrl, icon: newBmarkIcon || "🔗" }];
    setBookmarks(next);
    try {
      localStorage.setItem("uaw-browser-bookmarks", JSON.stringify(next));
    } catch {}
    setNewBmarkName("");
    setNewBmarkUrl("");
    setNewBmarkIcon("🔗");
    setShowAddForm(false);
    toast.success("Bookmark added successfully!");
  };

  const handleDeleteBmark = (urlToDelete: string) => {
    const next = bookmarks.filter(b => b.url !== urlToDelete);
    setBookmarks(next);
    try {
      localStorage.setItem("uaw-browser-bookmarks", JSON.stringify(next));
    } catch {}
    toast.success("Bookmark deleted.");
  };

  const handleResetBookmarks = () => {
    setBookmarks(DEFAULT_BOOKMARKS);
    try {
      localStorage.setItem("uaw-browser-bookmarks", JSON.stringify(DEFAULT_BOOKMARKS));
    } catch {}
    toast.success("Bookmarks reset to default list.");
  };

  // Filter bookmarks dynamically
  const filteredBookmarks = useMemo(() => {
    const q = bookmarkSearch.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) => b.name.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
  }, [bookmarks, bookmarkSearch]);

  return (
    <div className="h-full flex flex-col bg-background/50 text-foreground text-xs rounded-xl overflow-hidden border border-border/40">
      {/* Mini Address Bar */}
      <div className="p-2 border-b border-border/30 bg-muted/30 flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 font-sans">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-lg shrink-0"
            onClick={handleGoBack}
            disabled={navHistory.index <= 0}
            title="Go Back"
            aria-label="Browser back"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-lg shrink-0"
            onClick={handleGoForward}
            disabled={navHistory.index >= navHistory.items.length - 1}
            title="Go Forward"
            aria-label="Browser forward"
          >
            <ArrowRight className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-lg shrink-0"
            onClick={() => currentUrl && navigateTo(currentUrl)}
            disabled={!currentUrl}
            title="Refresh"
            aria-label="Refresh page"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-lg shrink-0"
            onClick={handleGoHome}
            title="Home / Search Console"
            aria-label="Browser home"
          >
            <Home className="w-3.5 h-3.5" />
          </Button>
          
          <div className="flex-1 relative flex items-center">
            <Search className="w-3.5 h-3.5 text-muted-foreground/60 absolute left-2" />
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && navigateTo(urlInput)}
              className="pl-7 h-7 text-xs bg-background/80 border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 transition-colors rounded-lg w-full font-sans"
              placeholder="Enter HTTPS link or search query..."
            />
          </div>
        </div>

        {/* View Selection Row */}
        {currentUrl && (
          <div className="flex items-center justify-between mt-1 pt-0.5 border-t border-border/10">
            <div className="flex gap-1.5 font-sans">
              <button
                type="button"
                onClick={() => {
                  setViewMode("reader");
                  scrapeUrl(currentUrl);
                }}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  viewMode === "reader" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-muted text-muted-foreground"
                }`}
              >
                Reader Mode (Text/RAG)
              </button>
              <button
                type="button"
                onClick={() => setViewMode("live")}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  viewMode === "live" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-muted text-muted-foreground"
                }`}
              >
                Live Frame
              </button>
            </div>

            <span className="text-[11px] font-mono tabular-nums text-muted-foreground truncate max-w-[120px]" title={currentUrl}>
              {viewMode === "live" ? "interactive HTML" : `${scrapedContent.length} chars`}
            </span>
          </div>
        )}
      </div>

      {/* Main Content Pane */}
      <div className="flex-1 relative overflow-auto bg-background p-0 scrollbar-custom">
        {!currentUrl ? (
          /* Browser Hub Landing Page */
          <div className="p-3.5 flex flex-col justify-between h-full min-h-[350px] space-y-4">
            <div className="space-y-4">
              <div className="text-center py-2.5 space-y-1">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary mb-1">
                  <Globe className="w-5 h-5" />
                </div>
                <h3 className="text-xs font-semibold tracking-tight text-foreground">Web Browser & Scraper Console</h3>
                <p className="text-[11px] text-muted-foreground max-w-[220px] mx-auto leading-relaxed">
                  Type topics to run DuckDuckGo queries or paste URLs to parse and stream live elements directly into your conversation.
                </p>
              </div>

              {/* Enhanced interactive Bookmark Manager */}
              <div className="space-y-2 border border-border/15 dark:border-zinc-800/50 bg-muted/10 p-3 rounded-2xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1 font-sans">
                    <Bookmark className="w-3 h-3 text-primary" />
                    <span className="text-[11px] font-semibold text-foreground block">Workspace Bookmarks</span>
                  </div>
                  
                  <div className="flex items-center gap-1 font-sans">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(!showAddForm)}
                      className="px-2 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary hover:text-primary font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" /> {showAddForm ? "Close Form" : "Add New"}
                    </button>
                    
                    <button
                      type="button"
                      onClick={handleResetBookmarks}
                      className="px-2 py-0.5 rounded hover:bg-muted text-muted-foreground/80 hover:text-foreground font-semibold text-[11px] transition-all cursor-pointer"
                      title="Reset Bookmarks to Default presets"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                {/* Bookmark Add Form */}
                {showAddForm && (
                  <form onSubmit={handleAddCustomBmark} className="p-2.5 bg-background border border-border/30 rounded-xl space-y-2 text-[11px] animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="grid grid-cols-3 gap-1.5 font-sans">
                      <div className="col-span-1">
                        <label className="text-[11px] font-medium text-muted-foreground pl-0.5 block mb-0.5">Title Name</label>
                        <Input
                          placeholder="e.g. Google"
                          value={newBmarkName}
                          onChange={(e) => setNewBmarkName(e.target.value)}
                          className="h-7 text-[11px] rounded-lg px-2"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="text-[11px] font-medium text-muted-foreground pl-0.5 block mb-0.5">Link URL Address</label>
                        <Input
                          placeholder="google.com"
                          value={newBmarkUrl}
                          onChange={(e) => setNewBmarkUrl(e.target.value)}
                          className="h-7 text-[11px] rounded-lg px-2"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 font-sans">
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-muted-foreground">Pick Icon Emoji:</span>
                        <select
                          value={newBmarkIcon}
                          onChange={(e) => setNewBmarkIcon(e.target.value)}
                          className="bg-muted dark:bg-zinc-800 border-none rounded px-1.5 py-0.5 text-[11px] focus-visible:outline-none focus:outline-none font-sans cursor-pointer h-7"
                        >
                          <option value="🔗">🔗 Link</option>
                          <option value="🌐">🌐 Web</option>
                          <option value="💡">💡 Idea</option>
                          <option value="💻">💻 Code</option>
                          <option value="📝">📝 Note</option>
                          <option value="📰">📰 News</option>
                          <option value="⭐">⭐ Star</option>
                          <option value="📁">📁 Docs</option>
                        </select>
                      </div>

                      <Button
                        type="submit"
                        size="sm"
                        className="h-7 px-3 rounded-lg text-[11px] font-bold cursor-pointer"
                      >
                        Save Bookmark
                      </Button>
                    </div>
                  </form>
                )}

                {/* Bookmark Filter search input */}
                {bookmarks.length > 0 && (
                  <div className="relative flex items-center select-none pt-0.5">
                    <Search className="w-3 h-3 absolute left-2 text-muted-foreground/50" />
                    <Input
                      value={bookmarkSearch}
                      onChange={(e) => setBookmarkSearch(e.target.value)}
                      placeholder="Quick filter bookmarks..."
                      className="pl-7 h-7 text-[11px] bg-background border-border/40 focus-visible:ring-0 focus-visible:border-primary/40 rounded-lg w-full font-sans"
                    />
                  </div>
                )}

                {/* Bookmarks Grid list */}
                {filteredBookmarks.length === 0 ? (
                  <div className="text-center py-6 text-muted-foreground/60 text-[11px] italic">
                    No matching bookmarks found.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 max-h-[280px] overflow-y-auto pr-0.5 scrollbar-custom">
                    {filteredBookmarks.map((bookmark) => (
                      <div
                        key={bookmark.url}
                        className="group flex items-center gap-1 rounded-xl bg-background hover:bg-muted/30 border border-border/15 hover:border-border/35 transition-all duration-150 pr-1.5 min-w-0"
                      >
                        <button
                          type="button"
                          onClick={() => navigateTo(bookmark.url)}
                          className="flex items-center gap-2 min-w-0 flex-1 p-2 text-left rounded-l-xl cursor-pointer focus-visible:outline-none focus-visible:ring-0"
                        >
                          <span className="text-xs shrink-0 select-none">{bookmark.icon}</span>
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[11px] text-foreground truncate">{bookmark.name}</div>
                            <div className="text-[11px] text-muted-foreground truncate font-mono">{bookmark.url.replace(/^https?:\/\//i, "")}</div>
                          </div>
                        </button>

                        {/* Sibling delete bookmark button (no overlapping hitboxes) */}
                        <button
                          type="button"
                          onClick={() => handleDeleteBmark(bookmark.url)}
                          className="h-6 w-6 rounded-lg inline-flex items-center justify-center text-muted-foreground/75 hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer shrink-0"
                          title="Delete bookmark"
                          aria-label={`Delete bookmark ${bookmark.name}`}
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="text-[11px] text-center text-muted-foreground/60 leading-normal border-t border-border/10 pt-3">
              💡 Bypasses standard CORS limits using an integrated proxy to stream contents for instant RAG indexing.
            </div>
          </div>
        ) : viewMode === "live" ? (
          <div className="w-full h-full relative flex flex-col">
            <div className="bg-amber-500/10 text-amber-700 dark:text-amber-300 px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-1.5 border-b border-amber-500/20 shrink-0">
              <span className="min-w-0">
                COEP / X-Frame-Options may block external embeds.
              </span>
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
                  This site refused embedded framing under browser COEP or X-Frame-Options policies.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setViewMode("reader");
                    setLiveFrameBlocked(false);
                    void scrapeUrl(currentUrl);
                  }}
                  className="h-7 text-xs"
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
                title="Web Browser Live Frame"
              />
            )}
          </div>
        ) : searchResults.length > 0 ? (
          <div className="p-3 h-full overflow-y-auto flex flex-col justify-between scrollbar-custom">
            <div className="space-y-3">
              {scrapedTitle && (
                <div className="text-[11.5px] font-bold tracking-tight text-foreground border-b pb-1 dark:border-border/30 flex items-center justify-between">
                  <span className="truncate">{scrapedTitle}</span>
                  <span className="text-[11px] text-muted-foreground font-normal">{searchResults.length} results</span>
                </div>
              )}
              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-primary" />
                  <span className="text-[11px] font-medium">Running search query...</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {searchResults.map((res, index) => (
                    <div
                      key={index}
                      className="p-3 bg-muted/20 hover:bg-muted/45 transition-all rounded-xl border border-border/10 flex flex-col gap-1 text-left relative group duration-200"
                    >
                      <button
                        type="button"
                        onClick={() => navigateTo(res.url)}
                        className="text-primary font-bold hover:underline text-[11px] leading-tight text-left pr-24 focus-visible:outline-none"
                      >
                        {res.title}
                      </button>
                      <p className="text-[11px] text-muted-foreground/95 font-mono truncate max-w-[240px] select-all">
                        {res.url}
                      </p>
                      <p className="text-[11px] text-muted-foreground/80 leading-normal line-clamp-2 md:line-clamp-3 font-sans">
                        {res.snippet}
                      </p>
                      
                      <div className="absolute right-3 top-3 flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                        {onInsertToPrompt && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInsertToPrompt(`[Search Link: ${res.title}](${res.url}) - "${res.snippet}"`);
                              toast.success("Snippet appended to your chat input prompt!");
                            }}
                            className="h-6 px-2 rounded-lg text-[11px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 cursor-pointer transition-all flex items-center gap-1 shrink-0"
                            title="Quote snippet to active chat prompt"
                          >
                            <MessageSquare className="w-2.5 h-2.5" /> Quote Context
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigateTo(res.url);
                          }}
                          className="h-6 px-2 rounded-lg text-[11px] font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-all cursor-pointer shadow-xs shrink-0 flex items-center gap-1 focus-visible:opacity-100"
                        >
                          Read Site <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-3 h-full overflow-y-auto flex flex-col justify-between scrollbar-custom">
            <div className="space-y-2">
              {scrapedTitle && (
                <div className="text-[11px] font-bold tracking-tight text-foreground border-b pb-1 dark:border-border/30 flex items-center justify-between">
                  <span className="truncate">{scrapedTitle}</span>
                  {isSafeHttpUrl(currentUrl) && (
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline flex items-center gap-1 text-[11px] font-normal shrink-0"
                    >
                      Open <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              )}
              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-primary" />
                  <span className="text-[11px] font-medium">Analyzing target page...</span>
                </div>
              ) : (
                <p className="text-muted-foreground leading-relaxed whitespace-pre-line text-[11px] font-sans break-words bg-muted/10 p-2.5 rounded-lg border border-border/20">
                  {scrapedContent}
                </p>
              )}
            </div>

            {/* Utility Floating Actions inside reader card */}
            {!isLoading && scrapedContent && (
              <div className="flex flex-col gap-1.5 mt-4 pt-3 border-t border-border/20 shrink-0">
                <Button
                  type="button"
                  onClick={handleSendToWorkspace}
                  variant="default"
                  size="sm"
                  className="w-full h-7 text-[11px] rounded-lg gap-1.5 shadow-xs cursor-pointer font-sans"
                >
                  <Download className="w-3 h-3" /> Scrape to Chat Context / RAG
                </Button>
                
                <div className="flex gap-2">
                  {onInsertToPrompt && (
                    <Button
                      type="button"
                      onClick={() => {
                        onInsertToPrompt(`[Source Context: ${scrapedTitle || "Scraped URL"}](${currentUrl})\n\n${scrapedContent.substring(0, 2000)}...`);
                        toast.success("Quote chunk inserted in chat prompt!");
                      }}
                      variant="outline"
                      size="sm"
                      className="flex-1 h-7 text-[11px] rounded-lg gap-1.5 border-emerald-500/20 hover:bg-emerald-500/5 hover:text-emerald-500 text-foreground transition-all cursor-pointer font-sans"
                    >
                      <MessageSquare className="w-3 h-3 text-emerald-500" /> Insert to Prompt
                    </Button>
                  )}
                  
                  <Button
                    type="button"
                    onClick={handleCopy}
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px] rounded-lg gap-1.5 cursor-pointer flex-1 font-sans"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Copy Content
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
