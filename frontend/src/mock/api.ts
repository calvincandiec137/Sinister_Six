import type { AnalyseResponse, ApiError, ClarifyResponse } from '../types/api';
import {
  BAKERY_ANALYSE,
  BAKERY_RAW,
  GYM_ANALYSE,
  GYM_MASKED,
  GYM_RAW,
  SALON_ANALYSE,
  SALON_CLARIFY,
  SALON_RAW,
  SALON_REPLY_RAW,
} from './fixtures';

const DELAY_MS = 800;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeError(
  code: ApiError['error']['code'],
  message: string
): ApiError {
  return { error: { code, message } };
}

export async function analyse({ text }: { text: string }): Promise<AnalyseResponse> {
  await sleep(DELAY_MS);
  const trimmed = text.trim();

  if (!trimmed) {
    throw makeError('EMPTY_INPUT', 'Message is empty. Paste or pick a client message first.');
  }
  if (trimmed.length > 6000) {
    throw makeError('INPUT_TOO_LONG', 'Message is over 6000 characters. Shorten it and try again.');
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 3) {
    throw makeError('NOT_A_REQUEST', 'Message has fewer than 3 words. Add more detail to analyse.');
  }

  if (trimmed === SALON_RAW) {
    return structuredClone(SALON_ANALYSE);
  }
  if (trimmed === GYM_RAW || trimmed === GYM_MASKED) {
    return structuredClone(GYM_ANALYSE);
  }
  if (trimmed === BAKERY_RAW) {
    return structuredClone(BAKERY_ANALYSE);
  }

  throw makeError('UNSUPPORTED_SAMPLE', 'This demo can analyse only the sample messages.');
}

export async function clarify(req: { replyText: string }): Promise<ClarifyResponse> {
  await sleep(DELAY_MS);
  const trimmed = req.replyText.trim();

  if (!trimmed) {
    throw makeError('EMPTY_INPUT', 'Reply is empty. Enter a client reply first.');
  }
  if (trimmed === SALON_REPLY_RAW) {
    return structuredClone(SALON_CLARIFY);
  }

  throw makeError('UNSUPPORTED_SAMPLE', 'This demo can analyse only the sample reply.');
}

export async function health(): Promise<{ ok: boolean; mode: 'demo'; time: string }> {
  await sleep(100);
  return { ok: true, mode: 'demo', time: '2026-12-10T14:00:00+05:30' };
}
