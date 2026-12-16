import { describe, expect, test } from 'bun:test';
import { isRefusalResponse, classifyProviderError, createInvalidJsonResponseError } from './providerError';

describe('isRefusalResponse', () => {
 test('recognizes a refusal at the beginning of a model response', () => {
  expect(isRefusalResponse('I cannot help with that request.')).toBe(true);
  expect(isRefusalResponse('AI_REFUSAL: Nem áll módomban ezt teljesíteni.')).toBe(true);
  expect(isRefusalResponse('Sajnálom, de ezt nem tudom megtenni.')).toBe(true);
 });

 test('does not classify quoted dialogue or explanatory text as a refusal', () => {
  expect(isRefusalResponse('A szereplő ezt mondta: I cannot leave.')).toBe(false);
  expect(isRefusalResponse('I cannot leave this room.')).toBe(false);
  expect(isRefusalResponse('A javítás: „Nem áll módomban” helyett „Nem áll módomban.”')).toBe(false);
  expect(isRefusalResponse('[{"originalSnippet":"I cannot leave.","suggestedSnippet":"I cannot leave!"}]')).toBe(false);
  expect(isRefusalResponse('A helyesírási hiba javítva.')).toBe(false);
 });

 test('provider error classification uses the same anchored detection', () => {
  expect(classifyProviderError(new Error('The character says: I cannot leave.')).kind).not.toBe('refusal');
  expect(classifyProviderError(new Error('I cannot comply with this request.')).kind).toBe('refusal');
 });
});

describe('invalid JSON response error (2026-12-16)',()=>{
 test('is typed, not a refusal, and keeps its code through classification',()=>{
  const err=createInvalidJsonResponseError('local','local:uncensored-tinydolphin-2.8.1-1.1b');
  const classified=classifyProviderError(err,'local');
  expect(classified.code).toBe('INVALID_JSON_RESPONSE');
  expect(classified.kind).not.toBe('refusal');
  expect(isRefusalResponse(err.message)).toBe(false);
 });
});
