import type { ConciergeConfig } from "../config.js";

const PINATA_PIN_URL = "https://api.pinata.cloud/pinning/pinJSONToIPFS";

export interface PinataResponse {
  IpfsHash: string;
  PinSize: number;
  Timestamp: string;
}

export async function uploadToIPFS(
  data: Record<string, unknown>,
  config: ConciergeConfig,
): Promise<string> {
  if (!config.pinataJwt) {
    throw new Error("PINATA_JWT is required for IPFS uploads");
  }

  const response = await fetch(PINATA_PIN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.pinataJwt}`,
    },
    body: JSON.stringify({
      pinataContent: data,
      pinataMetadata: {
        name: `agent-card-${Date.now()}`,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Pinata upload failed (${response.status}): ${errorText}`,
    );
  }

  const result = (await response.json()) as PinataResponse;
  return `ipfs://${result.IpfsHash}`;
}
