// Text <-> GPT-2 tokens for the worker. Pure, so it is unit-tested.
import { decode, encode, EndOfText } from "gpt-tokenizer/encoding/r50k_base";

/** "<|endoftext|>" typed in a prompt is GPT-2's own document-break token; the tokenizer's default is to throw on it. */
const OPTIONS = { allowedSpecial: new Set([EndOfText]) };

export const toIds = (text: string): number[] => encode(text, OPTIONS);

/**
 * Tokens decoded together. Decoding one token at a time splits characters that span several tokens
 * (most Chinese and Japanese characters, many emoji) into "\uFFFD"; that is fine for labels, not for text
 * that goes back into the prompt box or a shared link.
 */
export const toText = (ids: readonly number[]): string => decode([...ids]);

/** Each token on its own, for labels (a split character shows as "\uFFFD"). */
export const tokenLabels = (ids: readonly number[]): string[] => ids.map((i) => decode([i]));
