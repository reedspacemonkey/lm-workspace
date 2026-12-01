# Curated Directory of Open Source LLM Interface UIs & Frameworks

This document maintains a comprehensive, structured reference index of leading open-source LLM client interfaces, conversation canvases, local execution workbenches, and UI frameworks for architectural inspiration and parity.

---

## 1. Full-Featured Multi-Model Chat Workspaces

### 1. [LibreChat](https://github.com/danny-avila/LibreChat)
- **Repository**: `https://github.com/danny-avila/LibreChat`
- **Stack**: Node.js, Express, React, Tailwind CSS, MongoDB / MeiliSearch.
- **Key Architectures**:
  - Unified multi-provider gateway: OpenAI, Anthropic, Google Gemini, AWS Bedrock, Azure OpenAI, Ollama, OpenRouter.
  - LibreChat Code Interpreter & Artifacts sandbox execution.
  - Multi-user authentication, roles, conversation forks, prompt presets, and DALL-E/Imagen generation.
  - Plugin architecture (Google Search, Wolfram Alpha, DALL-E, Web Browser).
- **Parity in LM Workspace**: Presets library, token sampling controls, and multimodal attachments.

### 2. [Open WebUI](https://github.com/open-webui/open-webui)
- **Repository**: `https://github.com/open-webui/open-webui`
- **Stack**: Python (FastAPI), SvelteKit, Tailwind CSS.
- **Key Architectures**:
  - Deep Ollama integration and OpenAI-compatible API proxying.
  - Side-by-side Model Arena / Benchmarking interface.
  - Built-in RAG pipeline (ChromaDB / vector stores with web scraping).
  - Pipelines framework: dynamic filters, guardrails, and custom tool injection.
- **Parity in LM Workspace**: Benchmarking Lab, side-by-side latency/TTFT tracking, and Knowledge Hub.

### 3. [LobeChat](https://github.com/lobehub/lobe-chat)
- **Repository**: `https://github.com/lobehub/lobe-chat`
- **Stack**: Next.js, React, Ant Design, Tailwind CSS.
- **Key Architectures**:
  - High-craft visual design with customizable themes and PWA support.
  - Multi-agent marketplace with persona cards and system prompt templates.
  - Artifacts visualizer, Text-to-Speech (TTS), and Speech-to-Text (STT).
  - Client-side IndexedDB persistence mode (Local-first).
- **Parity in LM Workspace**: Local-first IndexedDB architecture (`uaw-db` v5), PWA support, and artifacts execution.

### 4. [Big-AGI](https://github.com/enricoros/big-AGI)
- **Repository**: `https://github.com/enricoros/big-AGI`
- **Stack**: Next.js, React, Joy UI / Tailwind CSS, Zustand.
- **Key Architectures**:
  - "Beam" multi-model branching: send one prompt to 4 models simultaneously and synthesize best answers.
  - Visual 2D chat tree branching and message timeline forks.
  - In-browser code runner, audio generation, and live camera vision ingestion.
- **Parity in LM Workspace**: Branching tree (`BranchingTreeView`), message forking (`forkOrigin`), and multi-model benchmarking.

### 5. [Chatbot UI](https://github.com/mckaywrigley/chatbot-ui)
- **Repository**: `https://github.com/mckaywrigley/chatbot-ui`
- **Stack**: Next.js (App Router), Supabase, Tailwind CSS, TypeScript.
- **Key Architectures**:
  - Clean minimalist ChatGPT replica with folders, workspaces, and assistant personas.
  - File retrieval augmented generation and prompt templates.
- **Parity in LM Workspace**: Nested folder management, session organization, and quick search.

### 6. [NextChat (ChatGPT-Next-Web)](https://github.com/ChatGPTNextWeb/ChatGPT-Next-Web)
- **Repository**: `https://github.com/ChatGPTNextWeb/ChatGPT-Next-Web`
- **Stack**: Next.js, React, Zustand, Web APIs.
- **Key Architectures**:
  - Zero-configuration deployment on Vercel/Docker.
  - Client-side encryption of API keys.
  - Mask templates and markdown rendering with KaTeX and code highlighting.
- **Parity in LM Workspace**: Single-binary local execution and client-side encryption.

---

## 2. Local-First & Privacy-Focused Desktop / Offline UIs

### 7. [Jan](https://github.com/janhq/jan)
- **Repository**: `https://github.com/janhq/jan`
- **Stack**: Electron, TypeScript, Cortex C++ engine (llama.cpp wrapper).
- **Key Architectures**:
  - 100% offline local model inference running GGUF models directly on device.
  - Drop-in local server compatible with OpenAI API specs (`localhost:1337`).
  - Conversational memory extensions and local vector storage.
- **Parity in LM Workspace**: Full client-side IndexedDB persistence with zero external backend database requirement.

### 8. [Text Generation WebUI (oobabooga)](https://github.com/oobabooga/text-generation-webui)
- **Repository**: `https://github.com/oobabooga/text-generation-webui`
- **Stack**: Python, Gradio, Transformers, ExLlama, llama.cpp.
- **Key Architectures**:
  - Comprehensive parameter control: temperature, top-p, top-k, min-p, typical-p, mirostat, repeat penalty.
  - Model loader switching (GGUF, GPTQ, AWQ, EXL2, Transformers).
  - Character cards, notebook mode, and instruction templates.
- **Parity in LM Workspace**: Granular parameter configuration (temperature, topP, topK, maxOutputTokens, stop sequences, frequency/presence penalties).

### 9. [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm)
- **Repository**: `https://github.com/Mintplex-Labs/anything-llm`
- **Stack**: Node.js, React, Express, LanceDB / Chroma / Pinecone.
- **Key Architectures**:
  - Workspace-level document isolation for enterprise RAG.
  - Multi-user access controls and document citation tracking.
- **Parity in LM Workspace**: Knowledge Hub workspace and `@subject` contextual bindings.

### 10. [SillyTavern](https://github.com/SillyTavern/SillyTavern)
- **Repository**: `https://github.com/SillyTavern/SillyTavern`
- **Stack**: Node.js, HTML5/CSS3, JavaScript.
- **Key Architectures**:
  - Extensive prompt formatting, regex scripts, token visualizers, and world info books.
  - Advanced branching, message swiping, and multi-checkpoint rollback.
- **Parity in LM Workspace**: Parameter presets, Model Hub & Llama.cpp sampling controls (`RightPanelPresets.tsx` / `RightPanelLlamaSection.tsx`), and message rerun/branching.

---

## 3. Serving Backends & Inference Frameworks

- **[Ollama](https://github.com/ollama/ollama)**: CLI & daemon for running Gemma, Llama, Mistral, Qwen, and Phi locally.
- **[vLLM](https://github.com/vllm-project/vllm)**: High-throughput, PagedAttention-powered inference engine with OpenAI-compatible endpoint.
- **[LocalAI](https://github.com/mudler/LocalAI)**: Self-hosted, community-driven OpenAI alternative running on consumer hardware.
- **[FastChat / LMSYS](https://github.com/lm-sys/FastChat)**: Chatbot Arena evaluation platform and distributed serving framework.

---

## 4. Cookbooks & Implementation Guides

- **[Google Gemini Cookbook](https://github.com/google-gemini/cookbook)**: Official repository of Gemini API recipes, function calling, grounding, and code samples.
- **[Google Gemma Cookbook](https://github.com/google-gemma/cookbook)**: Fine-tuning and inference recipes for Gemma, CodeGemma, and RecurrentGemma.
- **[OpenAI Cookbook](https://github.com/openai/openai-cookbook)**: Examples and guides for LLMs, embeddings, fine-tuning, and RAG.
- **[Anthropic Claude Cookbooks](https://github.com/anthropics/claude-cookbooks)**: Prompt engineering, XML formatting, and tool use with Claude.
- **[Meta Llama Cookbook](https://github.com/meta-llama/llama-cookbook)**: Llama model deployment, fine-tuning, and inference guides.
- **[Mistral Cookbook](https://github.com/mistralai/cookbook)**: Mistral AI API integration, function calling, and structured outputs.
- **[GitHub Awesome Copilot](https://github.com/github/awesome-copilot)**: Collection of resources and prompt engineering guides for Copilot.
