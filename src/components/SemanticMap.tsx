import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { ChatSession, Folder, KnowledgeItem, Project } from "../lib/db";
import { 
  X, 
  Folder as FolderIcon, 
  MessageSquare, 
  BookOpen, 
  ArrowRight, 
  CornerDownRight, 
  HelpCircle, 
  Search, 
  Sliders, 
  Activity, 
  Compass, 
  Info,
  TrendingUp,
  Share2,
  Maximize2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Layers
} from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "@/components/ui/button";

interface SemanticMapProps {
  sessions: ChatSession[];
  folders: Folder[];
  knowledgeBase: KnowledgeItem[];
  projects?: Project[];
  activeProjectId?: string | null;
  onClose: () => void;
  onNodeClick: (type: string, id: string) => void;
}

export const SemanticMap = memo(function SemanticMap({ sessions, folders, knowledgeBase, projects = [], activeProjectId, onClose, onNodeClick }: SemanticMapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedNode, setSelectedNode] = useState<{ type: string; id: string } | null>(null);

  // Advanced Interactive Force/Layout Tuning States
  const [chargeStrength, setChargeStrength] = useState(-350);
  const [linkDistance, setLinkDistance] = useState(120);
  const [collisionRadius, setCollisionRadius] = useState(30);
  const [searchQuery, setSearchQuery] = useState("");
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [isPhysicsExpanded, setIsPhysicsExpanded] = useState<boolean>(() => {
    try {
      return localStorage.getItem("uaw-semantic-map-physics-expanded") === "true";
    } catch {
      return false;
    }
  });

  const togglePhysicsExpanded = () => {
    setIsPhysicsExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("uaw-semantic-map-physics-expanded", String(next));
      } catch {}
      return next;
    });
  };

  const isDefaultPhysics = chargeStrength === -350 && linkDistance === 120 && collisionRadius === 30;

  // Keep node coordinates persistent during updates so sliders don't cause sudden snapping jumps
  const nodePositionsRef = useRef<Record<string, { x: number, y: number, vx: number, vy: number }>>({});
  const graphSelectionsRef = useRef<{
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined> | null;
    link: d3.Selection<any, any, any, any> | null;
    node: d3.Selection<any, any, any, any> | null;
    labels: d3.Selection<any, any, any, any> | null;
    zoom: d3.ZoomBehavior<Element, unknown> | null;
    nodes: any[];
    width: number;
    height: number;
  }>({
    svg: null,
    link: null,
    node: null,
    labels: null,
    zoom: null,
    nodes: [],
    width: 800,
    height: 600,
  });

  useEffect(() => {
    if (!svgRef.current || !containerRef.current) return;

    let simulation: any;

    try {
      // Clear previous
      d3.select(svgRef.current).selectAll("*").remove();

      const width = containerRef.current.clientWidth || 800;
      const height = containerRef.current.clientHeight || 600;

      const nodes: any[] = [];
      const tempLinks: any[] = [];

      // Build central node
      nodes.push({ id: 'root', label: 'Workspace Hub', group: 'root' });

      // Build Projects safely
      (projects || []).forEach(p => {
        if (!p) return;
        nodes.push({ 
          id: `project-${p.id}`, 
          label: p.name || "Untitled Project", 
          group: 'project', 
          rawId: p.id,
          color: p.color || '#8b5cf6',
          description: p.description,
          systemPrompt: p.systemPrompt
        });
        tempLinks.push({ source: 'root', target: `project-${p.id}`, value: 1.8 });
      });

      const folderIdSet = new Set<string>();
      // Build Folders safely
      (folders || []).forEach(f => {
        if (!f) return;
        folderIdSet.add(f.id);
        nodes.push({ id: `folder-${f.id}`, label: f.name || "Untitled Folder", group: 'folder', rawId: f.id });
        tempLinks.push({ source: 'root', target: `folder-${f.id}`, value: 1.5 });
      });

      const projectIdSet = new Set<string>();
      for (const p of projects || []) {
        if (p?.id) projectIdSet.add(p.id);
      }

      // Build Knowledge Base Items safely
      (knowledgeBase || []).forEach(k => {
        if (!k) return;
        nodes.push({ id: `kb-${k.id}`, label: k.subject || "Untitled Item", group: 'knowledge', rawId: k.id });
        tempLinks.push({ source: 'root', target: `kb-${k.id}`, value: 1.0 }); 
      });

      // Build Sessions safely (O(S + F + P))
      (sessions || []).forEach(s => {
        if (!s) return;
        nodes.push({ id: `session-${s.id}`, label: s.title || 'Untitled', group: 'session', rawId: s.id, projectId: s.projectId });
        if (s.folderId && folderIdSet.has(s.folderId)) {
          tempLinks.push({ source: `folder-${s.folderId}`, target: `session-${s.id}`, value: 1.2 });
        } else if (s.projectId && projectIdSet.has(s.projectId)) {
          tempLinks.push({ source: `project-${s.projectId}`, target: `session-${s.id}`, value: 1.4 });
        } else {
          tempLinks.push({ source: 'root', target: `session-${s.id}`, value: 0.8 });
        }

        // Soft-linking via semantic references safely
        const messages = s.messages || [];
        const sessionText = messages.map(m => m?.content || "").join(" ").toLowerCase();
        (knowledgeBase || []).forEach(k => {
          if (k && k.subject && sessionText.includes(k.subject.toLowerCase())) {
            tempLinks.push({ source: `kb-${k.id}`, target: `session-${s.id}`, value: 0.4, dashed: true });
          }
        });
      });

      // Mathematical Centrality: Calculate connected degrees per node to determine visual sizes
      const degrees: Record<string, number> = {};
      tempLinks.forEach(link => {
        if (!link || !link.source || !link.target) return;
        const sId = typeof link.source === 'object' ? link.source.id : link.source;
        const tId = typeof link.target === 'object' ? link.target.id : link.target;
        if (sId && tId) {
          degrees[sId] = (degrees[sId] || 0) + 1;
          degrees[tId] = (degrees[tId] || 0) + 1;
        }
      });

      // Map radius and restore prior coordinates to make transitions silky-smooth
      nodes.forEach(n => {
        if (!n) return;
        const deg = degrees[n.id] || 0;
        if (n.group === 'root') n.radius = 24 + Math.min(deg * 1.5, 20);
        else if (n.group === 'project') n.radius = 20 + Math.min(deg * 1.3, 14);
        else if (n.group === 'folder') n.radius = 18 + Math.min(deg * 1.2, 12);
        else if (n.group === 'knowledge') n.radius = 14 + Math.min(deg * 1.8, 12);
        else if (n.group === 'session') n.radius = 12 + Math.min(deg * 1.0, 8);
        else n.radius = 12;

        // Restore positions if existing in our persistence cache
        const saved = nodePositionsRef.current[n.id];
        if (saved) {
          n.x = saved.x;
          n.y = saved.y;
          n.vx = saved.vx;
          n.vy = saved.vy;
        }
      });

      const links = tempLinks.map(l => ({ ...l }));

      // Setup SVG
      const svg = d3.select(svgRef.current)
        .attr("viewBox", [0, 0, width, height])
        .style("background", "transparent");

      // Live D3 Simulation Engine Config with fast convergence to save CPU cycles
      simulation = d3.forceSimulation(nodes)
        .alphaDecay(0.035)
        .alphaMin(0.003)
        .force("link", d3.forceLink(links).id((d: any) => d.id).distance((d: any) => {
          if (d.dashed) return linkDistance * 1.4;
          if (d.source && d.source.id === 'root') return linkDistance * 1.3;
          return linkDistance;
        }))
        .force("charge", d3.forceManyBody().strength(chargeStrength))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collide", d3.forceCollide().radius((d: any) => d.radius + collisionRadius).iterations(3));

      const g = svg.append("g");

      const zoom = d3.zoom().scaleExtent([0.1, 4]).on("zoom", (e) => {
        g.attr("transform", e.transform);
      });
      // @ts-ignore
      svg.call(zoom);

      // Render Links
      const link = g.append("g")
        .selectAll("line")
        .data(links)
        .join("line")
        .attr("stroke", (d: any) => d.dashed ? "#8b5cf6" : "#4b5563")
        .attr("stroke-opacity", (d: any) => d.dashed ? 0.25 : 0.35)
        .attr("stroke-width", (d: any) => Math.max(1, d.value * 2.2))
        .attr("stroke-dasharray", (d: any) => d.dashed ? "4,4" : "none");

      // Render Circles
      const node = g.append("g")
        .selectAll("circle")
        .data(nodes)
        .join("circle")
        .attr("r", (d: any) => d.radius)
        .attr("fill", (d: any) => {
          if (d.group === 'root') return 'var(--primary)'; 
          if (d.group === 'project') return d.color || '#8b5cf6';
          if (d.group === 'folder') return '#3b82f6';
          if (d.group === 'session') return '#10b981'; 
          if (d.group === 'knowledge') return '#f59e0b'; 
          return '#888';
        })
        .attr("opacity", 1.0)
        .attr("stroke", (d: any) => {
          if (d.group === 'project' && d.rawId === activeProjectId) return "var(--foreground)";
          return "var(--background)";
        })
        .attr("stroke-width", (d: any) => {
          if (d.group === 'project' && d.rawId === activeProjectId) return 4;
          return 2.5;
        })
        .attr("cursor", "pointer")
        // @ts-ignore
        .call(drag(simulation))
        .on("click", (e, d: any) => {
          e.stopPropagation();
          if (d.group !== 'root') {
            setSelectedNode({ type: d.group, id: d.rawId });
            setFocusedNodeId(d.id);
          } else {
            setSelectedNode(null);
            setFocusedNodeId(null);
          }
        });

      // Render Text Annotations
      const labels = g.append("g")
          .selectAll("text")
          .data(nodes)
          .join("text")
          .text((d: any) => d.label)
          .attr("font-size", (d: any) => d.group === 'root' ? 13 : Math.max(10, d.radius * 0.75))
          .attr("dx", (d: any) => d.radius + 6)
          .attr("dy", 4)
          .attr("opacity", 1.0)
          .style("fill", "var(--foreground)")
          .attr("class", "pointer-events-none drop-shadow-md font-sans tracking-tight font-medium");

      graphSelectionsRef.current = {
        svg,
        link,
        node,
        labels,
        zoom: zoom as any,
        nodes,
        width,
        height,
      };

      simulation.on("tick", () => {
        try {
          // Sync coordinates to cache
          nodes.forEach(n => {
            if (n && n.id) {
              nodePositionsRef.current[n.id] = { x: n.x || 0, y: n.y || 0, vx: n.vx || 0, vy: n.vy || 0 };
            }
          });

          link
            .attr("x1", (d: any) => d.source?.x ?? 0)
            .attr("y1", (d: any) => d.source?.y ?? 0)
            .attr("x2", (d: any) => d.target?.x ?? 0)
            .attr("y2", (d: any) => d.target?.y ?? 0);

          node
            .attr("cx", (d: any) => d.x ?? 0)
            .attr("cy", (d: any) => d.y ?? 0);
            
          labels
            .attr("x", (d: any) => d.x ?? 0)
            .attr("y", (d: any) => d.y ?? 0);
        } catch (tickErr) {
          // Silently capture tick sync errors
        }
      });

      // @ts-ignore
      function drag(simulation) {
        function dragstarted(event: any) {
          if (!event.active) simulation.alphaTarget(0.3).restart();
          event.subject.fx = event.subject.x;
          event.subject.fy = event.subject.y;
        }
        function dragged(event: any) {
          event.subject.fx = event.x;
          event.subject.fy = event.y;
        }
        function dragended(event: any) {
          if (!event.active) simulation.alphaTarget(0);
          event.subject.fx = null;
          event.subject.fy = null;
        }
        return d3.drag()
          .on("start", dragstarted)
          .on("drag", dragged)
          .on("end", dragended);
      }

      // Centered initially
      // @ts-ignore
      if (typeof zoom.translateTo === 'function') {
        svg.call(zoom.translateTo, width / 2, height / 2);
      }
    } catch (err) {
      console.error("D3 error in SemanticMap useEffect:", err);
    }

    return () => {
      if (simulation) {
        simulation.stop();
      }
      graphSelectionsRef.current = {
        svg: null,
        link: null,
        node: null,
        labels: null,
        zoom: null,
        nodes: [],
        width: 800,
        height: 600,
      };
    };
  }, [sessions, folders, knowledgeBase, projects, activeProjectId, chargeStrength, linkDistance, collisionRadius]);

  // Lightweight search highlighting without tearing down the SVG or force simulation
  useEffect(() => {
    const { link, node, labels } = graphSelectionsRef.current;
    if (!link || !node || !labels) return;
    const queryLower = searchQuery.trim().toLowerCase();
    const isMatch = (d: any) => {
      if (!d) return false;
      if (!queryLower) return true;
      return d.label?.toLowerCase().includes(queryLower) || d.group?.toLowerCase().includes(queryLower);
    };

    link.attr("stroke-opacity", (d: any) => {
      if (!queryLower) return d.dashed ? 0.25 : 0.35;
      return isMatch(d.source) && isMatch(d.target) ? 0.6 : 0.08;
    });

    node
      .attr("opacity", (d: any) => (!queryLower ? 1.0 : isMatch(d) ? 1.0 : 0.15))
      .attr("stroke", (d: any) => {
        if (d.group === "project" && d.rawId === activeProjectId) return "var(--foreground)";
        if (queryLower && isMatch(d)) return "var(--primary)";
        return "var(--background)";
      })
      .attr("stroke-width", (d: any) => {
        if (d.group === "project" && d.rawId === activeProjectId) return 4;
        if (queryLower && isMatch(d)) return 4;
        return 2.5;
      });

    labels
      .attr("opacity", (d: any) => (!queryLower ? 1.0 : isMatch(d) ? 1.0 : 0.15))
      .style("fill", (d: any) => (queryLower && isMatch(d) ? "var(--primary)" : "var(--foreground)"));
  }, [searchQuery, activeProjectId, sessions, folders, knowledgeBase, projects, chargeStrength, linkDistance, collisionRadius]);

  // Lightweight camera zoom focus without tearing down the SVG or force simulation
  useEffect(() => {
    if (!focusedNodeId) return;
    const { svg, zoom, nodes, width, height } = graphSelectionsRef.current;
    if (!svg || !zoom) return;
    const targetNode = nodes.find((n) => n.id === focusedNodeId);
    if (targetNode && targetNode.x !== undefined && targetNode.y !== undefined) {
      const k = 1.6;
      const x = width / 2 - k * targetNode.x;
      const y = height / 2 - k * targetNode.y;
      if (typeof svg.transition === "function") {
        svg
          .transition()
          .duration(750)
          .ease(d3.easeCubicOut)
          // @ts-ignore
          .call(zoom.transform, d3.zoomIdentity.translate(x, y).scale(k));
      } else {
        // @ts-ignore
        svg.call(zoom.transform, d3.zoomIdentity.translate(x, y).scale(k));
      }
    }
  }, [focusedNodeId]);

  // Read selected metadata for Detailed Right panel view
  const renderDetailPanel = () => {
    if (!selectedNode) return null;

    let title = "";
    let sub = "";
    let contentNode = null;
    const { type, id } = selectedNode;

    if (type === "project") {
      const proj = (projects || []).find(p => p.id === id);
      if (!proj) return null;
      title = proj.name;
      sub = "Project Workspace Container";
      const projSessions = sessions.filter(s => s.projectId === proj.id);
      const isActive = activeProjectId === proj.id;
      contentNode = (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <span 
              className="w-3 h-3 rounded-full shrink-0" 
              style={{ backgroundColor: proj.color || "#8b5cf6" }} 
            />
            <span className="text-xs font-semibold text-foreground truncate">{proj.name}</span>
            {isActive && (
              <span className="text-[11px] text-primary font-semibold shrink-0">
                · Active
              </span>
            )}
          </div>
          {proj.description && (
            <div className="text-xs text-muted-foreground leading-relaxed pt-2 border-t border-border/30">
              {proj.description}
            </div>
          )}
          {proj.systemPrompt && (
            <div className="space-y-1 text-left">
              <div className="text-[11px] font-medium text-muted-foreground">Context steering directive</div>
              <p className="text-xs bg-muted/30 p-2.5 rounded-xl border border-border/40 font-mono text-muted-foreground leading-relaxed line-clamp-3 italic">
                "{proj.systemPrompt}"
              </p>
            </div>
          )}
          <div className="space-y-2">
            <div className="text-[11px] font-medium text-muted-foreground tabular-nums">
              Project sessions ({projSessions.length})
            </div>
            {projSessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No sessions scoped to this project yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                {projSessions.map(s => (
                  <div key={s.id} className="p-2 rounded-xl border border-border/40 hover:border-primary/25 bg-muted/15 hover:bg-muted/30 transition-all flex items-center justify-between group">
                    <div className="flex items-center gap-2 truncate pr-2">
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className="text-xs font-semibold text-foreground truncate">{s.title || "Untitled Session"}</span>
                    </div>
                      <button 
                      type="button"
                      onClick={() => {
                        onNodeClick("session", s.id);
                        onClose();
                      }}
                      className="p-1 hover:bg-primary/10 text-primary rounded-lg transition-colors cursor-pointer"
                      title="Jump to conversation"
                      aria-label={`Jump to conversation ${s.title || "Untitled Session"}`}
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="pt-2">
            <Button
              variant="default"
              className="w-full text-xs font-semibold rounded-xl h-9 hover:opacity-90 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              onClick={() => {
                onNodeClick("project", proj.id);
                onClose();
              }}
            >
              Activate Project Workspace <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      );
    } else if (type === "folder") {
      const folder = folders.find(f => f.id === id);
      if (!folder) return null;
      title = folder.name;
      sub = "Folder Node";
      const subSessions = sessions.filter(s => s.folderId === folder.id);
      contentNode = (
        <div className="space-y-4">
          <div className="text-[11px] font-medium text-muted-foreground tabular-nums">Related chats ({subSessions.length})</div>
          {subSessions.length === 0 ? (
            <p className="text-xs text-muted-foreground">This folder has no sessions inside it yet.</p>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {subSessions.map(s => (
                <div key={s.id} className="p-2.5 rounded-xl border border-border/40 hover:border-primary/25 bg-muted/15 hover:bg-muted/30 transition-all flex items-center justify-between group">
                  <div className="flex items-center gap-2 truncate pr-2">
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="text-xs font-semibold text-foreground truncate">{s.title || "Untitled Session"}</span>
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      onNodeClick("session", s.id);
                      onClose();
                    }}
                    className="p-1 hover:bg-primary/10 text-primary rounded-lg transition-colors cursor-pointer"
                    title="Jump to conversation"
                    aria-label={`Jump to conversation ${s.title || "Untitled Session"}`}
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    } else if (type === "session") {
      const s = sessions.find(sess => sess.id === id);
      if (!s) return null;
      title = s.title || "Untitled Session";
      sub = "Chat Session Node";
      const modelShort = s.params?.model ? s.params.model.split("/").pop() : "unknown model";
      const lastMsg = s.messages.length > 0 ? s.messages[s.messages.length - 1].content : "No exchanges yet";
      contentNode = (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-muted/25 border border-border/40 rounded-xl p-2.5 text-left">
              <div className="text-[11px] font-medium text-muted-foreground">Total turns</div>
              <div className="text-sm font-bold text-foreground mt-0.5 tabular-nums">{s.messages.length} turns</div>
            </div>
            <div className="bg-muted/25 border border-border/40 rounded-xl p-2.5 text-left">
              <div className="text-[11px] font-medium text-muted-foreground">Model path</div>
              <div className="text-xs font-bold text-foreground mt-0.5 truncate" title={s.params?.model}>{modelShort}</div>
            </div>
          </div>
          <div className="space-y-1.5 text-left">
            <div className="text-[11px] font-medium text-muted-foreground">Last prompt context</div>
            <p className="text-xs bg-muted/30 p-3 rounded-xl border border-border/40 line-clamp-4 leading-relaxed text-muted-foreground font-sans">
              {lastMsg}
            </p>
          </div>
          <div className="pt-2">
            <Button
              variant="default"
              className="w-full text-xs font-semibold rounded-xl h-9 hover:opacity-90 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              onClick={() => {
                onNodeClick("session", s.id);
                onClose();
              }}
            >
              Open Full Conversation <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      );
    } else if (type === "knowledge") {
      const item = knowledgeBase.find(kb => kb.id === id);
      if (!item) return null;
      title = item.subject;
      sub = "Knowledge Hub node";
      contentNode = (
        <div className="space-y-4">
          <div className="space-y-1.5 text-left">
            <div className="text-[11px] font-medium text-muted-foreground">Document content excerpt</div>
            <p className="text-xs bg-muted/30 p-3 rounded-xl border border-border/40 max-h-[160px] overflow-y-auto leading-relaxed text-muted-foreground font-sans">
              {item.content || "Empty knowledge base item content."}
            </p>
          </div>
          {item.description && (
            <div className="bg-muted/25 border border-border/40 rounded-xl p-2.5 text-left">
              <div className="text-[11px] font-medium text-muted-foreground">Description</div>
              <div className="text-xs text-foreground mt-0.5 truncate font-sans">{item.description}</div>
            </div>
          )}
          <div className="pt-2">
            <Button
              variant="default"
              className="w-full text-xs font-semibold rounded-xl h-9 hover:opacity-90 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              onClick={() => {
                onNodeClick("knowledge", item.id);
                onClose();
              }}
            >
              Access in Knowledge Hub <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      );
    }

    const iconMap: Record<string, any> = {
      project: <FolderIcon className="w-5 h-5 text-violet-500" />,
      folder: <FolderIcon className="w-5 h-5 text-blue-500" />,
      session: <MessageSquare className="w-5 h-5 text-emerald-500" />,
      knowledge: <BookOpen className="w-5 h-5 text-amber-500" />
    };

    return (
      <div className="absolute right-6 top-24 bottom-6 w-full max-w-[340px] sm:max-w-[380px] bg-card/95 backdrop-blur-md border border-border/60 hover:border-border shadow-lg rounded-xl p-5 flex flex-col min-h-0 z-50 animate-in fade-in-50 slide-in-from-right-[32px] duration-150 ease-out">
        <div className="flex items-start justify-between border-b pb-3 mb-4">
          <div className="flex items-center gap-2.5 truncate pr-2">
            <div className="p-2 rounded-lg bg-muted/60">
              {iconMap[type] || <HelpCircle className="w-5 h-5" />}
            </div>
            <div className="flex flex-col truncate">
              <span className="text-[11px] text-muted-foreground font-mono leading-none font-medium">
                {sub}
              </span>
              <span className="text-sm font-bold text-foreground mt-1 truncate" title={title}>
                {title}
              </span>
            </div>
          </div>
          <button 
            type="button"
            onClick={() => setSelectedNode(null)}
            className="p-1.5 hover:bg-muted rounded-lg transition-colors focus:outline-none cursor-pointer text-muted-foreground hover:text-foreground"
            aria-label="Close details panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto pr-1">
          {contentNode}
        </div>
      </div>
    );
  };

  // Build searchable directory arrays
  const allDirectoryNodes = useMemo(
    () => [
      ...(projects || []).map(p => ({ id: `project-${p.id}`, label: p.name, group: 'project', rawId: p.id, color: p.color })),
      ...folders.map(f => ({ id: `folder-${f.id}`, label: f.name, group: 'folder', rawId: f.id })),
      ...knowledgeBase.map(k => ({ id: `kb-${k.id}`, label: k.subject, group: 'knowledge', rawId: k.id })),
      ...sessions.map(s => ({ id: `session-${s.id}`, label: s.title || 'Untitled Session', group: 'session', rawId: s.id }))
    ],
    [projects, folders, knowledgeBase, sessions]
  );

  const matchedDirectory = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    if (!queryLower) return allDirectoryNodes;
    return allDirectoryNodes.filter(n =>
      n.label.toLowerCase().includes(queryLower) ||
      n.group.toLowerCase().includes(queryLower)
    );
  }, [allDirectoryNodes, searchQuery]);

  return (
    <div 
      ref={containerRef} 
      className="absolute inset-y-0 right-0 left-[64px] bg-background/95 backdrop-blur-sm z-40 overflow-hidden flex flex-col animate-in fade-in duration-200"
      onClick={() => setSelectedNode(null)}
    >
      {/* Header Bar */}
      <div className="absolute top-6 left-6 z-10 pointer-events-none">
        <h2 className="text-2xl font-bold text-foreground tracking-tight">Semantic Workspace Navigation Map</h2>
        <p className="text-xs text-muted-foreground mt-0.5">Explore projects, files, models, folders, and semantic references space layout</p>
        <div className="flex gap-4 mt-4 text-[11px] font-medium text-muted-foreground">
          {projects.length > 0 && (
            <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 rounded-[2px] bg-violet-500"></div> Projects</div>
          )}
          <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 rounded-[2px] bg-blue-500"></div> Folders</div>
          <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500"></div> Sessions</div>
          <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 rounded-[2px] bg-amber-500"></div> Knowledge</div>
        </div>
      </div>

      <div className="absolute top-6 right-6 z-10 flex gap-2">
        <button type="button" aria-label="Close semantic map" onClick={onClose} className="p-2.5 bg-card/90 text-foreground rounded-xl hover:bg-destructive hover:text-destructive-foreground border border-border/60 shadow-sm transition-colors focus:outline-none cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Control Drawer: Left Side Search and Physics Tuning Panel */}
      <div className="absolute left-6 top-28 bottom-6 w-80 bg-card/95 backdrop-blur-md border border-border/60 hover:border-border shadow-lg rounded-xl p-5 flex flex-col min-h-0 z-40 animate-in fade-in slide-in-from-left-[32px] duration-150 ease-out">
        <div className="flex items-center gap-2 mb-3 pb-2 border-b border-border/40">
          <Compass className="w-4 h-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">Map Deck & Controls</span>
        </div>

        {/* Search Input Bar */}
        <div className="relative mb-4 shrink-0">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            aria-label="Search workspace nodes"
            className="w-full pl-9 pr-4 py-2 text-xs bg-muted/45 border border-border/40 rounded-xl text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
            placeholder="Search workspace nodes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button 
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")} 
              className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground text-xs"
            >
              Clear
            </button>
          )}
        </div>

        {/* Matching Directory list with instant camera zoom triggers */}
        <div className={cn(
          "flex-1 overflow-y-auto pr-1 space-y-1.5 mb-2 min-h-0 transition-all",
          isPhysicsExpanded ? "max-h-[220px]" : "max-h-none"
        )}>
          <div className="text-[11px] font-medium text-muted-foreground mb-2 tabular-nums">
            Directory nodes ({matchedDirectory.length})
          </div>
          {matchedDirectory.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">No matches found for search.</div>
          ) : (
            matchedDirectory.map(n => (
              <button
                type="button"
                key={n.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNode({ type: n.group, id: n.rawId });
                  setFocusedNodeId(n.id);
                }}
                className={cn(
                  "w-full p-2 text-left rounded-xl border flex items-center justify-between transition-all text-xs cursor-pointer group",
                  focusedNodeId === n.id 
                    ? "bg-primary/5 border-primary text-foreground font-bold"
                    : "bg-background/40 border-border/40 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                )}
              >
                <div className="flex items-center gap-2 truncate pr-2">
                  {n.group === "project" ? (
                    <FolderIcon className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                  ) : n.group === "folder" ? (
                    <FolderIcon className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  ) : n.group === "session" ? (
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  )}
                  <span className="truncate font-sans font-semibold">{n.label}</span>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground/75 group-hover:text-muted-foreground transition-colors shrink-0">
                  {n.group}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Collapsible Sliders Physics Customization Deck */}
        <div className="border-t border-border/40 shrink-0 pt-2.5">
          <button
            type="button"
            onClick={togglePhysicsExpanded}
            className="w-full flex items-center justify-between p-1.5 -mx-1.5 rounded-lg hover:bg-muted/30 transition-colors cursor-pointer group select-none"
            aria-expanded={isPhysicsExpanded}
          >
            <div className="flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-primary" />
              <span className="text-[11px] font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                Physics Configuration
              </span>
              {!isDefaultPhysics && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary" title="Custom physics parameters active" />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {!isPhysicsExpanded && !isDefaultPhysics && (
                <span className="text-[11px] font-mono text-primary/90 bg-primary/10 px-1.5 py-0.5 rounded">
                  Custom
                </span>
              )}
              {isPhysicsExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground transition-transform" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground transition-transform" />
              )}
            </div>
          </button>

          {/* Collapsible Content */}
          {isPhysicsExpanded && (
            <div className="space-y-3 pt-3 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">Force parameters</span>
                <button
                  type="button"
                  onClick={() => {
                    setChargeStrength(-350);
                    setLinkDistance(120);
                    setCollisionRadius(30);
                    setSearchQuery("");
                    setFocusedNodeId(null);
                    setSelectedNode(null);
                    nodePositionsRef.current = {};
                  }}
                  disabled={isDefaultPhysics}
                  className="text-[11px] hover:text-primary hover:underline font-semibold text-muted-foreground transition-all disabled:opacity-40 disabled:hover:no-underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Reset Physics
                </button>
              </div>

              {/* Charge Strength Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-muted-foreground">
                  <span>Node Repulsion</span>
                  <span className="font-mono text-xs">{Math.abs(chargeStrength)}px</span>
                </div>
                <input 
                  type="range"
                  aria-label="Node Repulsion"
                  min="-800"
                  max="-150"
                  step="25"
                  value={chargeStrength}
                  onChange={(e) => setChargeStrength(Number(e.target.value))}
                  className="w-full h-1 bg-muted-foreground/20 rounded-lg appearance-none cursor-pointer accent-primary"
                />
              </div>

              {/* Link Distance Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-muted-foreground">
                  <span>Semantic Link Range</span>
                  <span className="font-mono text-xs">{linkDistance}px</span>
                </div>
                <input 
                  type="range"
                  aria-label="Semantic Link Range"
                  min="60"
                  max="240"
                  step="10"
                  value={linkDistance}
                  onChange={(e) => setLinkDistance(Number(e.target.value))}
                  className="w-full h-1 bg-muted-foreground/20 rounded-lg appearance-none cursor-pointer accent-primary"
                />
              </div>

              {/* Collision Radius Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-muted-foreground">
                  <span>Node Padding Space</span>
                  <span className="font-mono text-xs">{collisionRadius}px</span>
                </div>
                <input 
                  type="range"
                  aria-label="Node Padding Space"
                  min="15"
                  max="70"
                  step="5"
                  value={collisionRadius}
                  onChange={(e) => setCollisionRadius(Number(e.target.value))}
                  className="w-full h-1 bg-muted-foreground/20 rounded-lg appearance-none cursor-pointer accent-primary"
                />
              </div>

              {/* Shake Trigger button */}
              <button
                type="button"
                onClick={() => {
                  nodePositionsRef.current = {};
                  setFocusedNodeId(null);
                  setSelectedNode(null);
                }}
                className="w-full h-8 text-[11px] font-medium text-primary border border-primary/20 hover:border-primary/40 hover:bg-primary/5 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Activity className="w-3.5 h-3.5 text-primary" />
                Recalculate Coordinates
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Central Interactive D3 Interactive Visual Canvas */}
      <svg ref={svgRef} className="w-full h-full cursor-grab active:cursor-grabbing outline-none" />

      {/* Symmetrical Right Details Drawer panel */}
      {renderDetailPanel()}
    </div>
  );
});
