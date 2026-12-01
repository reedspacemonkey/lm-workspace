import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

async function run() {
  const stream = await ai.models.generateContentStream({
    model: "gemini-3.1-pro-preview",
    contents: "Write a haiku about nested scopes",
    config: {
      thinkingConfig: { thinkingLevel: "none" as any }
    }
  });

  for await (const chunk of stream) {
    console.log(JSON.stringify(chunk.candidates?.[0]?.content?.parts, null, 2));
  }
}

run();
