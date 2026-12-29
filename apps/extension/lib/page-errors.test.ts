import { beforeEach, describe, expect, test } from 'bun:test';
import { commentMetaSchema } from '@marklayer/types/ops';
import { MAX_PAGE_ERROR_TEXT, MAX_PAGE_ERRORS } from '@marklayer/types/relay';
import { errorsForPage, failedRequests, ingestPageErrors, pageErrors, recordFailedRequests } from './page-errors';

describe('ingestPageErrors', () => {
  // The relay is page-controlled; whatever it sends must still fit the schema the Durable Object enforces.
  test('clamps an oversize or overlong payload so the comment meta still validates', () => {
    ingestPageErrors(
      Array.from({ length: MAX_PAGE_ERRORS + 5 }, (_, i) => ({
        message: 'x'.repeat(MAX_PAGE_ERROR_TEXT * 2),
        source: 'y'.repeat(MAX_PAGE_ERROR_TEXT * 2),
        line: 3,
        at: i,
      })),
    );
    expect(pageErrors.value).toHaveLength(MAX_PAGE_ERRORS);
    expect(pageErrors.value[MAX_PAGE_ERRORS - 1]?.at).toBe(MAX_PAGE_ERRORS + 4);
    expect(commentMetaSchema.safeParse({ errors: pageErrors.value }).success).toBe(true);
  });

  test('drops malformed entries and non-arrays', () => {
    ingestPageErrors([{ message: 1, at: 1 }, null, 'nope', { message: 'ok', at: 2, line: 1.5 }]);
    expect(pageErrors.value).toEqual([{ message: 'ok', at: 2 }]);
    ingestPageErrors('garbage');
    expect(pageErrors.value).toEqual([{ message: 'ok', at: 2 }]);
  });

  test('an empty list clears the previous page', () => {
    ingestPageErrors([{ message: 'old', at: 1 }]);
    ingestPageErrors([]);
    expect(pageErrors.value).toEqual([]);
  });
});

describe('recordFailedRequests', () => {
  const request = ({ url, status, end = 1 }: { url: string; status: number; end?: number }) => ({
    name: url,
    responseStatus: status,
    responseEnd: end,
  });
  beforeEach(() => {
    failedRequests.value = [];
    pageErrors.value = [];
  });

  test('keeps 4xx and 5xx, without the query that may carry a token', () => {
    recordFailedRequests([
      request({ url: 'https://api.example/ok', status: 200 }),
      request({ url: 'https://api.example/opaque', status: 0 }),
      request({ url: 'https://api.example/me?token=secret#x', status: 401 }),
      request({ url: 'https://api.example/save', status: 500 }),
    ]);
    expect(errorsForPage().map((e) => e.message)).toEqual([
      'HTTP 401: https://api.example/me',
      'HTTP 500: https://api.example/save',
    ]);
  });

  test("MarkLayer's own failed calls are not the page's", () => {
    recordFailedRequests([request({ url: 'https://marklayer.app/api/abc', status: 500 })]);
    expect(errorsForPage()).toEqual([]);
  });

  test('a polled endpoint counts once, and failures never push out what the page threw', () => {
    ingestPageErrors(Array.from({ length: MAX_PAGE_ERRORS }, (_, i) => ({ message: `thrown ${i}`, at: i })));
    recordFailedRequests(
      Array.from({ length: 20 }, (_, i) => request({ url: 'https://a.example/poll', status: 503, end: i })),
    );
    recordFailedRequests(
      Array.from({ length: 20 }, (_, i) => request({ url: `https://a.example/${i}`, status: 404, end: i })),
    );
    const errors = errorsForPage();
    expect(errors).toHaveLength(MAX_PAGE_ERRORS);
    expect(errors.filter((e) => e.message.startsWith('thrown'))).toHaveLength(5);
    expect(commentMetaSchema.safeParse({ errors }).success).toBe(true);
  });
});
