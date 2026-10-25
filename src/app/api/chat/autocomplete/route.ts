import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { withLogging } from "@/lib/logger";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

// Bounded in-memory server cache to return duplicates instantly
interface CacheEntry {
  suggestions: string[];
  timestamp: number;
}
const serverCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes cache TTL
const MAX_CACHE_SIZE = 1000;

export const POST = withLogging(async function POST(req: NextRequest) {
  try {
    const { inputText } = await req.json().catch(() => ({}));

    if (!inputText || typeof inputText !== "string") {
      return NextResponse.json({ suggestions: [] });
    }

    const words = inputText.trim().split(/\s+/).filter(Boolean);
    if (words.length < 1) {
      return NextResponse.json({ suggestions: [] });
    }

    const cacheKey = inputText.trim().toLowerCase();
    const cached = serverCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
      return NextResponse.json({ suggestions: cached.suggestions });
    }

    const apiKey = config.gemini.apiKey;
    if (!apiKey) {
      // Mock suggestions if API Key is not set, for local test compatibility
      const lowerInput = inputText.toLowerCase().trim();
      const mockCompletions = [
        "some unique plants for my garden",
        "unique gifts for my friends",
        "new items from the Kapruka catalog",
      ];
      const matchingMock = mockCompletions.map((comp) => {
        if (comp.startsWith(lowerInput)) return comp;
        return `${inputText} ${comp}`;
      });
      return NextResponse.json({ suggestions: matchingMock.slice(0, 3) });
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = config.gemini.autoCompleteModel;



    const systemInstruction = `You are Kapruka's AI shopping assistant autocomplete engine.
Your task is to generate 3 realistic, context-appropriate completions of the user's partially typed input.
- Keep completions natural and short (between 3 and 10 words).
- Focus on Sri Lankan B2B wholesale, gifting, cakes, products, local services, or general e-commerce.
- The suggestions MUST start with or build upon the exact text of the user's input, completing their thought.
- Return ONLY a JSON array of strings containing the fully completed sentences.
- Do NOT repeat the user's input exactly as the final suggestions if there is no completion.
- Do NOT provide markdown styling or explanations. Return exactly a JSON array.`;

    const prompt = `
[User partially typed input]
"${inputText}"

Generate 3 completions for the user's input.
Output format MUST be: ["Completion 1", "Completion 2", "Completion 3"]`;

    const result = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        maxOutputTokens: 80,
        temperature: 0.2,
      },
    });

    let responseText = result.text || "[]";
    
