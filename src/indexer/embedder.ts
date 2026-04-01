import OpenAI from "openai";
import type { ConciergeConfig } from "../config.js";

let clientInstance: OpenAI | null = null;

function getClient(config: ConciergeConfig): OpenAI {
  if (!clientInstance) {
    clientInstance = new OpenAI({
      apiKey: config.veniceApiKey,
      baseURL: "https://api.venice.ai/api/v1",
    });
  }
  return clientInstance;
}

export async function generateEmbedding(
  text: string,
  config: ConciergeConfig,
): Promise<number[]> {
  const client = getClient(config);

  const response = await client.embeddings.create({
    model: config.veniceEmbeddingModel,
    input: text,
  });

  return response.data[0].embedding;
}

export function resetEmbedderClient(): void {
  clientInstance = null;
}
