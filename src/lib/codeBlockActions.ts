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

export function buildWebArtifactSrcdoc(code: string, langLower: string): string {
  const lang = (langLower || "").trim().toLowerCase();

  if (lang === "html") {
    return code;
  }

  if (lang === "svg") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;background:transparent;overflow:hidden}svg{max-width:100%;max-height:100%}</style></head><body>${code}</body></html>`;
  }

  if (lang === "mermaid") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:20px;font-family:sans-serif;background:transparent}</style></head><body><div class="mermaid">${escapeMermaidHtml(code)}</div><script type="module">import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';mermaid.initialize({startOnLoad:true,theme:'default'});</script></body></html>`;
  }

  if (lang === "python" || lang === "py") {
    const safeSerializedCode = serializeScriptJson(code);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;background:#09090b;color:#e4e4e7;font-size:13px;line-height:1.5}pre{margin:0;white-space:pre-wrap;word-wrap:break-word}.error{color:#f87171}.loading{color:#a78bfa;font-style:italic}</style><script src="https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js"></script></head><body><pre id="output"><span class="loading">Loading Pyodide runtime core...</span>\n</pre><script>async function main(){const outputDiv=document.getElementById("output");const appendText=(txt)=>{outputDiv.appendChild(document.createTextNode(String(txt)+"\\n"));};const appendError=(txt)=>{const sp=document.createElement("span");sp.className="error";sp.textContent=String(txt)+"\\n";outputDiv.appendChild(sp);};try{const pyodide=await loadPyodide({stdout:appendText,stderr:appendError});outputDiv.textContent="";const pyCode=${safeSerializedCode};await pyodide.loadPackagesFromImports(pyCode);const result=await pyodide.runPythonAsync(pyCode);if(result!==undefined){appendText(result);}}catch(err){appendError(err);}}main();</script></body></html>`;
  }

  const cleanedCode = code.includes("import")
    ? "// Mocking imports not fully supported in simple CDN preview\n" +
      code
        .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, "")
        .replace(/^\s*import\s+['"][^'"]+['"];?/gm, "")
    : code;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><script src="https://unpkg.com/react@18/umd/react.development.js"></script><script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script><script src="https://unpkg.com/@babel/standalone/babel.min.js"></script><script src="https://cdn.tailwindcss.com"></script></head><body><div id="root"></div><script type="text/babel" data-type="module">${cleanedCode.replace(/<\/script>/gi, "<\\/script>")}\nif(typeof App!=='undefined'){ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));}else if(typeof Default!=='undefined'){ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Default));}</script></body></html>`;
}

export function buildPythonSelfHealPrompt(
  code: string,
  stderr: string,
  maxErrorChars = 1500
): string {
  const errorSnippet = (stderr || "").slice(0, maxErrorChars);
  return `I ran the Python code below and encountered the following runtime error in the sandbox:\n\n\`\`\`python\n${code}\n\`\`\`\n\n**Traceback / Error Output:**\n\`\`\`text\n${errorSnippet}\n\`\`\`\n\nPlease diagnose the root cause of this failure and provide the corrected, working code.`;
}
