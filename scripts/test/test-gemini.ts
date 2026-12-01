import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });
async function run() {
  const stream = await ai.models.generateContentStream({
    model: "gemini-3.1-pro-preview",
    contents: "Count from 1 to 5",
  });
  for await (const chunk of stream) {
    if (chunk.usageMetadata) {
      console.log(JSON.stringify(chunk.usageMetadata));
    }
  }
}
run();
