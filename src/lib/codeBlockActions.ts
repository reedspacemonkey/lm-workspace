import {
  SELF_CONTAINED_SANDBOX_UTILITY_CSS,
  stripUnCorpCdnScripts,
} from "./docWorkstation";

export interface CodeLanguageClassification {
  langLower: string;
  isPython: boolean;
  isWebArtifact: boolean;
  isNodeOrShell: boolean;
}

const WEB_ARTIFACT_LANGUAGES = new Set([
  "html",
  "jsx",
  "tsx",
  "react",
  "svg",
  "mermaid",
]);

const NODE_OR_SHELL_LANGUAGES = new Set([
  "javascript",
  "js",
  "typescript",
  "ts",
  "bash",
  "sh",
  "zsh",
  "shell",
  "node",
]);

export function classifyCodeLanguage(language: string): CodeLanguageClassification {
  const langLower = (language || "").trim().toLowerCase();
  return {
    langLower,
    isPython: langLower === "python" || langLower === "py",
    isWebArtifact: WEB_ARTIFACT_LANGUAGES.has(langLower),
    isNodeOrShell: NODE_OR_SHELL_LANGUAGES.has(langLower),
  };
}

function escapeMermaidHtml(text: string): string {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
}

function serializeScriptJson(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function serializeJsxScriptJson(value: string): string {
  return JSON.stringify(value)
    .replace(/<\/(script)/gi, "<\\/$1")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function sanitizeRawHtmlForCoep(code: string): string {
  if (!/cdn\.tailwindcss\.com|unpkg\.com|cdn\.jsdelivr\.net/i.test(code)) {
    return code;
  }
  const stripped = stripUnCorpCdnScripts(code);
  const shimBlock = `<script>window.tailwind = window.tailwind || { config: {} };</script><style>${SELF_CONTAINED_SANDBOX_UTILITY_CSS}</style>`;
  if (/<\/head>/i.test(stripped)) {
    return stripped.replace(/<\/head>/i, `${shimBlock}</head>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${shimBlock}</head><body>${stripped}</body></html>`;
}

export function buildWebArtifactSrcdoc(code: string, langLower: string): string {
  const lang = (langLower || "").trim().toLowerCase();

  if (lang === "html") {
    return sanitizeRawHtmlForCoep(code);
  }

  if (lang === "svg") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;background:transparent;overflow:hidden}svg{max-width:100%;max-height:100%}</style></head><body>${code}</body></html>`;
  }

  if (lang === "mermaid") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body{margin:0;padding:16px;font-family:ui-sans-serif,system-ui,sans-serif;background:transparent;color:#0f172a}
      @media (prefers-color-scheme:dark){body{color:#e2e8f0}}
      .mermaid-wrap{display:flex;flex-direction:column;gap:12px}
      .mermaid-svg{width:100%;height:auto;max-width:720px;border:1px solid rgba(148,163,184,0.28);border-radius:12px;background:rgba(248,250,252,0.75);padding:8px}
      @media (prefers-color-scheme:dark){.mermaid-svg{background:rgba(15,23,42,0.65)}}
      .mermaid-src{margin:0;padding:10px 12px;border-radius:8px;background:rgba(15,23,42,0.06);font-family:ui-monospace,monospace;font-size:11px;white-space:pre-wrap;overflow:auto}
    </style></head><body><div class="mermaid">${escapeMermaidHtml(code)}</div><script>
      const mermaid = {
        initialize(opts) {
          if (!opts || !opts.startOnLoad) return;
          document.querySelectorAll(".mermaid").forEach((el) => {
            const raw = (el.textContent || "").trim();
            const lines = raw.split(/\\r?\\n|;/).map((l) => l.trim()).filter(Boolean);
            const nodes = new Map();
            const edges = [];
            const cleanNode = (tok) => {
              const m = tok.match(/^([A-Za-z0-9_]+)(?:\\[(.*?)\\]|\\((.*?)\\)|\\{(.*?)\\})?$/);
              if (!m) return null;
              const id = m[1];
              const label = (m[2] || m[3] || m[4] || id).replace(/^["']|["']$/g, "");
              if (!nodes.has(id)) nodes.set(id, label);
              return id;
            };
            for (const line of lines) {
              const edgeMatch = line.match(/^([A-Za-z0-9_\\[\\]\\(\\)\\{\\}"'\\s]+?)\\s*(?:--+>|==+>|-.+->)\\s*(?:\\|([^|]+)\\|\\s*)?([A-Za-z0-9_\\[\\]\\(\\)\\{\\}"'\\s]+)$/);
              if (edgeMatch) {
                const from = cleanNode(edgeMatch[1].trim());
                const to = cleanNode(edgeMatch[3].trim());
                if (from && to) edges.push({ from, to, label: (edgeMatch[2] || "").trim() });
              }
            }
            if (nodes.size === 0) {
              const pre = document.createElement("pre");
              pre.className = "mermaid-src";
              pre.textContent = raw;
              el.innerHTML = "";
              el.appendChild(pre);
              return;
            }
            const nodeIds = Array.from(nodes.keys());
            const cols = Math.min(3, Math.max(1, nodeIds.length));
            const boxW = 148, boxH = 44, gapX = 56, gapY = 54, pad = 24;
            const pos = new Map();
            nodeIds.forEach((id, idx) => {
              const col = idx % cols;
              const row = Math.floor(idx / cols);
              pos.set(id, { x: pad + col * (boxW + gapX), y: pad + row * (boxH + gapY) });
            });
            const rows = Math.ceil(nodeIds.length / cols);
            const width = pad * 2 + cols * boxW + Math.max(0, cols - 1) * gapX;
            const height = pad * 2 + rows * boxH + Math.max(0, rows - 1) * gapY;
            const ns = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(ns, "svg");
            svg.setAttribute("viewBox", "0 0 " + width + " " + height);
            svg.setAttribute("class", "mermaid-svg");
            const defs = document.createElementNS(ns, "defs");
            const marker = document.createElementNS(ns, "marker");
            marker.setAttribute("id", "arrow");
            marker.setAttribute("markerWidth", "8");
            marker.setAttribute("markerHeight", "8");
            marker.setAttribute("refX", "7");
            marker.setAttribute("refY", "4");
            marker.setAttribute("orient", "auto");
            const path = document.createElementNS(ns, "path");
            path.setAttribute("d", "M0,1 L7,4 L0,7 Z");
            path.setAttribute("fill", "#64748b");
            marker.appendChild(path);
            defs.appendChild(marker);
            svg.appendChild(defs);
            edges.forEach((e) => {
              const p1 = pos.get(e.from);
              const p2 = pos.get(e.to);
              if (!p1 || !p2) return;
              const lineEl = document.createElementNS(ns, "line");
              lineEl.setAttribute("x1", String(p1.x + boxW / 2));
              lineEl.setAttribute("y1", String(p1.y + boxH / 2));
              lineEl.setAttribute("x2", String(p2.x + boxW / 2));
              lineEl.setAttribute("y2", String(p2.y + boxH / 2));
              lineEl.setAttribute("stroke", "#64748b");
              lineEl.setAttribute("stroke-width", "1.6");
              lineEl.setAttribute("marker-end", "url(#arrow)");
              svg.appendChild(lineEl);
            });
            nodeIds.forEach((id) => {
              const p = pos.get(id);
              const rect = document.createElementNS(ns, "rect");
              rect.setAttribute("x", String(p.x));
              rect.setAttribute("y", String(p.y));
              rect.setAttribute("width", String(boxW));
              rect.setAttribute("height", String(boxH));
              rect.setAttribute("rx", "8");
              rect.setAttribute("fill", "#ffffff");
              rect.setAttribute("stroke", "#6366f1");
              rect.setAttribute("stroke-width", "1.5");
              svg.appendChild(rect);
              const textEl = document.createElementNS(ns, "text");
              textEl.setAttribute("x", String(p.x + boxW / 2));
              textEl.setAttribute("y", String(p.y + boxH / 2 + 4));
              textEl.setAttribute("text-anchor", "middle");
              textEl.setAttribute("font-size", "12");
              textEl.setAttribute("font-weight", "600");
              textEl.setAttribute("fill", "#0f172a");
              textEl.textContent = String(nodes.get(id) || id).slice(0, 22);
              svg.appendChild(textEl);
            });
            el.innerHTML = "";
            el.appendChild(svg);
          });
        }
      };
      mermaid.initialize({startOnLoad:true,theme:'default'});
    </script></body></html>`;
  }

  if (lang === "python" || lang === "py") {
    const safeSerializedCode = serializeScriptJson(code);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;background:#09090b;color:#e4e4e7;font-size:13px;line-height:1.5}pre{margin:0;white-space:pre-wrap;word-wrap:break-word}.error{color:#f87171}.hint{color:#a1a1aa;font-size:11px;margin-top:10px;border-top:1px solid #27272a;padding-top:8px}.loading{color:#a78bfa;font-style:italic}</style></head><body><pre id="output"><span class="loading">Initializing local sandbox Python runner...</span>\n</pre><script>
    async function loadPyodide(opts) {
      const stdout = (opts && opts.stdout) || (() => {});
      const stderr = (opts && opts.stderr) || (() => {});
      return {
        async loadPackagesFromImports() {},
        async runPythonAsync(source) {
          const lines = String(source || "").split(/\\r?\\n/);
          const env = Object.create(null);
          const evalExpr = (expr) => {
            const trimmed = expr.trim();
            if (/^f(["'])(.*)\\1$/.test(trimmed)) {
              const inner = trimmed.slice(2, -1);
              return inner.replace(/\\{([^}]+)\\}/g, (_, k) => String(evalExpr(k)));
            }
            if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
              return trimmed.slice(1, -1).replace(/\\\\n/g, "\\n").replace(/\\\\t/g, "\\t");
            }
            if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed) && trimmed in env) {
              return env[trimmed];
            }
            if (/^[0-9.+\\-*/()%\\s]+$/.test(trimmed)) {
              return Function('"use strict";return (' + trimmed + ')')();
            }
            const jsIdentExpr = trimmed.replace(/\\b([A-Za-z_][A-Za-z0-9_]*)\\b/g, (id) => (id in env ? JSON.stringify(env[id]) : id));
            if (/^[0-9.+\\-*/()%\\s"'\\[\\],]+$/.test(jsIdentExpr)) {
              return Function('"use strict";return (' + jsIdentExpr + ')')();
            }
            return trimmed;
          };
          let ranAny = false;
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#")) continue;
            if (/^(?:import|from)\\s+/.test(line)) {
              stderr("Notice: External package '" + line + "' requires full Pyodide runtime. Switch to the Lab Terminal tab for full CPython/Pyodide execution.");
              return undefined;
            }
            const assign = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(.+)$/);
            if (assign) {
              env[assign[1]] = evalExpr(assign[2]);
              ranAny = true;
              continue;
            }
            const printMatch = line.match(/^print\\((.*)\\)$/);
            if (printMatch) {
              stdout(String(evalExpr(printMatch[1])));
              ranAny = true;
              continue;
            }
            stdout(String(evalExpr(line)));
            ranAny = true;
          }
          if (!ranAny) stdout("(No executable statements)");
          return undefined;
        }
      };
    }
    async function main(){const outputDiv=document.getElementById("output");const appendText=(txt)=>{outputDiv.appendChild(document.createTextNode(String(txt)+"\\n"));};const appendError=(txt)=>{const sp=document.createElement("span");sp.className="error";sp.textContent=String(txt)+"\\n";outputDiv.appendChild(sp);};try{const pyodide=await loadPyodide({stdout:appendText,stderr:appendError});outputDiv.textContent="";const pyCode=${safeSerializedCode};await pyodide.loadPackagesFromImports(pyCode);const result=await pyodide.runPythonAsync(pyCode);if(result!==undefined){appendText(result);}}catch(err){appendError(err);}}main();</script></body></html>`;
  }

  const cleanedCode = code.includes("import")
    ? "// Mocking imports not fully supported in simple CDN preview\n" +
      code
        .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, "")
        .replace(/^\s*import\s+['"][^'"]+['"];?/gm, "")
    : code;

  const serializedJsx = serializeJsxScriptJson(cleanedCode);

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${SELF_CONTAINED_SANDBOX_UTILITY_CSS}</style></head><body><div id="root"></div><script>
    window.tailwind = window.tailwind || { config: {} };
    (function() {
      let currentRenderFn = null;
      let hookStates = [];
      let hookIndex = 0;

      function createElement(type, props) {
        const children = [];
        for (let i = 2; i < arguments.length; i++) {
          const c = arguments[i];
          if (Array.isArray(c)) children.push(...c);
          else if (c !== null && c !== undefined && typeof c !== "boolean") children.push(c);
        }
        return { type, props: props || {}, children };
      }
      const Fragment = Symbol("Fragment");
      function useState(initial) {
        const idx = hookIndex++;
        if (!(idx in hookStates)) {
          hookStates[idx] = typeof initial === "function" ? initial() : initial;
        }
        const setState = (next) => {
          hookStates[idx] = typeof next === "function" ? next(hookStates[idx]) : next;
          if (currentRenderFn) currentRenderFn();
        };
        return [hookStates[idx], setState];
      }
      function useMemo(fn) { return fn(); }
      function useCallback(fn) { return fn; }
      function useRef(val) {
        const idx = hookIndex++;
        if (!(idx in hookStates)) hookStates[idx] = { current: val };
        return hookStates[idx];
      }
      function useEffect(fn) { try { fn(); } catch {} }

      window.React = { createElement, Fragment, useState, useMemo, useCallback, useRef, useEffect };
      const { createElement: h } = window.React;

      function renderVNode(vnode) {
        if (vnode === null || vnode === undefined || typeof vnode === "boolean") return document.createTextNode("");
        if (typeof vnode === "string" || typeof vnode === "number") return document.createTextNode(String(vnode));
        if (Array.isArray(vnode)) {
          const frag = document.createDocumentFragment();
          vnode.forEach((child) => frag.appendChild(renderVNode(child)));
          return frag;
        }
        if (vnode.type === Fragment) {
          const frag = document.createDocumentFragment();
          (vnode.children || []).forEach((child) => frag.appendChild(renderVNode(child)));
          return frag;
        }
        if (typeof vnode.type === "function") {
          return renderVNode(vnode.type({ ...(vnode.props || {}), children: vnode.children }));
        }
        const el = document.createElement(vnode.type || "div");
        const props = vnode.props || {};
        Object.keys(props).forEach((key) => {
          const val = props[key];
          if (key === "className") el.setAttribute("class", String(val));
          else if (key === "style" && val && typeof val === "object") Object.assign(el.style, val);
          else if (key.startsWith("on") && typeof val === "function") el.addEventListener(key.slice(2).toLowerCase(), val);
          else if (key !== "children" && val !== false && val !== null && val !== undefined) el.setAttribute(key, val === true ? "" : String(val));
        });
        (vnode.children || []).forEach((child) => el.appendChild(renderVNode(child)));
        return el;
      }

      window.ReactDOM = {
        createRoot(container) {
          return {
            render(rootEl) {
              const rerender = () => {
                hookIndex = 0;
                container.innerHTML = "";
                container.appendChild(renderVNode(rootEl.type ? h(rootEl.type, rootEl.props, ...(rootEl.children || [])) : rootEl));
              };
              currentRenderFn = rerender;
              rerender();
            }
          };
        }
      };

      function transformSimpleJsx(rawSrc) {
        const src = String(rawSrc || "")
          .replace(/^\\s*export\\s+default\\s+(?=(?:async\\s+)?function\\b|class\\b|const\\b|let\\b|var\\b)/gm, "")
          .replace(/^\\s*export\\s+default\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s*;?/gm, "const Default = $1;")
          .replace(/^\\s*export\\s+(?=(?:async\\s+)?function\\b|class\\b|const\\b|let\\b|var\\b)/gm, "");
        let out = "";
        let i = 0;
        const len = src.length;
        const readBalanced = (openCh, closeCh) => {
          let depth = 0, buf = "", inStr = null, esc = false;
          while (i < len) {
            const c = src[i++];
            buf += c;
            if (esc) { esc = false; continue; }
            if (c === "\\\\" && inStr) { esc = true; continue; }
            if (inStr) { if (c === inStr) inStr = null; continue; }
            if (c === '"' || c === "'" || c === "\`") { inStr = c; continue; }
            if (c === openCh) depth++;
            else if (c === closeCh) { depth--; if (depth === 0) break; }
          }
          return buf.slice(1, -1);
        };
        const parseJsxElement = () => {
          i++; // skip <
          if (src[i] === ">") {
            i++;
            const children = parseJsxChildren("");
            return "React.createElement(React.Fragment, null" + (children.length ? ", " + children.join(", ") : "") + ")";
          }
          let tag = "";
          while (i < len && /[A-Za-z0-9_$.]/.test(src[i])) tag += src[i++];
          const tagExpr = /^[a-z]/.test(tag) ? JSON.stringify(tag) : tag;
          const props = [];
          while (i < len) {
            while (i < len && /\\s/.test(src[i])) i++;
            if (src.slice(i, i + 2) === "/>") {
              i += 2;
              const propsObj = props.length ? "{" + props.join(", ") + "}" : "null";
              return "React.createElement(" + tagExpr + ", " + propsObj + ")";
            }
            if (src[i] === ">") { i++; break; }
            let attr = "";
            while (i < len && /[A-Za-z0-9_$-]/.test(src[i])) attr += src[i++];
            if (!attr) { i++; continue; }
            while (i < len && /\\s/.test(src[i])) i++;
            if (src[i] === "=") {
              i++;
              while (i < len && /\\s/.test(src[i])) i++;
              if (src[i] === '"' || src[i] === "'") {
                const q = src[i++];
                let str = "";
                while (i < len && src[i] !== q) str += src[i++];
                i++;
                props.push(JSON.stringify(attr) + ": " + JSON.stringify(str));
              } else if (src[i] === "{") {
                const expr = transformSimpleJsx(readBalanced("{", "}"));
                props.push(JSON.stringify(attr) + ": (" + expr + ")");
              }
            } else {
              props.push(JSON.stringify(attr) + ": true");
            }
          }
          const children = parseJsxChildren(tag);
          const propsObj = props.length ? "{" + props.join(", ") + "}" : "null";
          return "React.createElement(" + tagExpr + ", " + propsObj + (children.length ? ", " + children.join(", ") : "") + ")";
        };
        const parseJsxChildren = (closingTag) => {
          const children = [];
          const closeMarker = closingTag ? "</" + closingTag + ">" : "</>";
          let textBuf = "";
          const flushText = () => {
            const clean = textBuf.replace(/\\s+/g, " ");
            if (clean.trim()) children.push(JSON.stringify(clean.trim()));
            textBuf = "";
          };
          while (i < len) {
            if (src.startsWith(closeMarker, i)) {
              flushText();
              i += closeMarker.length;
              break;
            }
            if (src[i] === "<") {
              if (src[i + 1] === "/") break;
              flushText();
              children.push(parseJsxElement());
            } else if (src[i] === "{") {
              flushText();
              const expr = transformSimpleJsx(readBalanced("{", "}")).trim();
              if (expr && !expr.startsWith("/*")) children.push("(" + expr + ")");
            } else {
              textBuf += src[i++];
            }
          }
          return children;
        };
        while (i < len) {
          const ch = src[i];
          if (ch === '"' || ch === "'" || ch === "\`") {
            const q = ch;
            out += src[i++];
            let esc = false;
            while (i < len) {
              const c = src[i++];
              out += c;
              if (esc) { esc = false; continue; }
              if (c === "\\\\") { esc = true; continue; }
              if (c === q) break;
            }
            continue;
          }
          if (ch === "<") {
            const prevNonSpace = out.trimEnd().slice(-1);
            const looksLikeJsx = src[i + 1] === ">" || (/^[A-Za-z]/.test(src[i + 1] || "") && (!prevNonSpace || "=(?:,[&|!>\\n".includes(prevNonSpace) || /\\breturn\\s*$/.test(out)));
            if (looksLikeJsx) {
              out += parseJsxElement();
              continue;
            }
          }
          out += src[i++];
        }
        return out;
      }

      try {
        const rawSource = ${serializedJsx};
        const jsCode = transformSimpleJsx(rawSource);
        const { useState, useEffect, useMemo, useRef, useCallback, Fragment } = window.React;
        const runner = new Function(
          "React",
          "ReactDOM",
          "useState",
          "useEffect",
          "useMemo",
          "useRef",
          "useCallback",
          "Fragment",
          jsCode + "\\nif(typeof App!=='undefined'){ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));}else if(typeof Default!=='undefined'){ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Default));}"
        );
        runner(window.React, window.ReactDOM, useState, useEffect, useMemo, useRef, useCallback, Fragment);
      } catch (err) {
        const pre = document.createElement("pre");
        pre.style.color = "#ef4444";
        pre.style.fontFamily = "monospace";
        pre.style.fontSize = "12px";
        pre.textContent = "Preview render error: " + (err && err.message ? err.message : String(err));
        document.getElementById("root").appendChild(pre);
      }
    })();
  </script></body></html>`;
}

export function buildPythonSelfHealPrompt(
  code: string,
  stderr: string,
  maxErrorChars = 1500
): string {
  const errorSnippet = (stderr || "").slice(0, maxErrorChars);
  return `I ran the Python code below and encountered the following runtime error in the sandbox:\n\n\`\`\`python\n${code}\n\`\`\`\n\n**Traceback / Error Output:**\n\`\`\`text\n${errorSnippet}\n\`\`\`\n\nPlease diagnose the root cause of this failure and provide the corrected, working code.`;
}
