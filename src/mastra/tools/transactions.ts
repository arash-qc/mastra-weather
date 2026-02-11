import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
// @ts-ignore - JS schema module (no .d.ts yet)
import { baseOutputTransactionSchema, queryParametersTransactionSchema, queryParametersTransactionSummarySchema } from '../schemas/transaction.schema.js';

const envSchema = z.enum(['stage', 'prod']).default('stage');

const txSchema = z.custom(v => baseOutputTransactionSchema.safeParse(v).success);

const toQs = (v: unknown) => (v === undefined || v === null ? undefined : Array.isArray(v) ? v.map(String) : String(v));
const mask = (s: string) => (s.length <= 8 ? '***' : `${s.slice(0, 4)}…${s.slice(-4)}`);

const parseQuery = (schema: any, query: unknown, required: string[] = []) => {
  const r = schema.safeParse(query || {});
  if (!r.success) throw new Error(`Invalid query: ${r.error.message}`);
  const q = r.data || {};
  required.forEach(k => {
    if ((q as any)?.[k] == null) throw new Error(`Missing query.${k}`);
  });
  return {
    ...q,
    ...(q.filters ? { filters: JSON.stringify(q.filters) } : {}),
    ...(q.sort ? { sort: JSON.stringify(q.sort) } : {}),
    ...(q.select ? { select: JSON.stringify(q.select) } : {}),
    ...(q.groupBy ? { groupBy: JSON.stringify(q.groupBy) } : {}),
  };
};

const txGet = async (
  path: string,
  orgId: number,
  env: z.infer<typeof envSchema>,
  opts: { userId?: 'SYSTEM' | 'none'; apiKey?: string | null; query?: Record<string, unknown>; debug?: boolean } = {},
) => {
  const isSystem = opts.userId === 'SYSTEM';
  const auth = isSystem ? process.env.SYSTEM_API_KEY : opts.apiKey;
  if (!auth) throw new Error(`Missing ${isSystem ? 'SYSTEM_API_KEY env var' : 'apiKey input'}`);
  const baseUrl = env === 'prod' ? 'https://api.quickclaim.io/sah/tx/' : 'https://stage-api.quickclaim.io/sah/tx/';
  const url = new URL(path.replace(/^\//, ''), baseUrl);
  Object.entries(opts.query || {}).forEach(([k, v]) => {
    const q = toQs(v);
    (Array.isArray(q) ? q : [q]).filter(Boolean).forEach(x => url.searchParams.append(k, x!));
  });
  let r: Response;
  let body: unknown = {};
  try {
    const headers: Record<string, string> = {
      'org-id': String(orgId),
      authorization: isSystem ? auth : `apikey ${auth}`,
      ...(isSystem ? { 'user-id': 'SYSTEM' } : {}),
    };
    if (opts.debug) {
      const safe = { ...headers, ...(headers.authorization ? { authorization: mask(headers.authorization) } : {}) };
      console.error('[tx] request', { method: 'GET', url: url.toString(), headers: safe });
    }
    r = await fetch(url, {
      headers,
    });
    const text = await r.text();
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = text;
    }
    if (opts.debug) console.error('[tx] response', { status: r.status, ok: r.ok, body: typeof body === 'string' ? body.slice(0, 300) : body });
  } catch (e) {
    throw new Error(`TX API network error for ${url.toString()}: ${(e as Error)?.message || String(e)}`);
  }
  if (!r.ok) {
    const msg = typeof body === 'string' ? body.slice(0, 300) : (body as any)?.message;
    throw new Error(`TX API ${r.status} for ${url.pathname}: ${msg || r.statusText}`);
  }
  return body;
};

export const listTransactionsTool = createTool({
  id: 'list-transactions',
  description: 'List transactions (GET /transaction)',
  inputSchema: z
    .object({
      userId: z.enum(['none', 'SYSTEM']).default('none').describe('Select SYSTEM for system auth, otherwise none'),
      orgId: z.number().int().positive().describe('Org ID (sent as org-id header)'),
    env: envSchema.describe('API environment'),
    query: z.any().optional().describe('Query params (supports AG Grid filters/sort/pagination)'),
    apiKey: z.string().min(1).optional().describe('Required when userId is none'),
      debug: z.boolean().default(false).describe('Log request/response (secrets masked)'),
    })
    .superRefine((v, ctx) => {
      if (v.userId === 'none' && !v.apiKey) ctx.addIssue({ code: 'custom', message: 'apiKey is required when userId is none', path: ['apiKey'] });
    }),
  outputSchema: z.object({ transactions: z.array(txSchema) }),
  execute: async ({ userId, orgId, env, query, apiKey, debug }) => {
    const body = await txGet('/transaction', orgId, env || 'stage', { userId, apiKey, query: parseQuery(queryParametersTransactionSchema, query), debug });
    const transactions = (body as any)?.data;
    if (!Array.isArray(transactions)) throw new Error('Unexpected TX API response: missing data[]');
    return { transactions };
  },
});

export const getTransactionTool = createTool({
  id: 'get-transaction',
  description: 'Get a transaction by id (GET /transaction/{id})',
  inputSchema: z
    .object({
      userId: z.enum(['none', 'SYSTEM']).default('none').describe('Select SYSTEM for system auth, otherwise none'),
      orgId: z.number().int().positive().describe('Org ID (sent as org-id header)'),
    env: envSchema.describe('API environment'),
    id: z.string().min(1).describe('Transaction id'),
    apiKey: z.string().min(1).optional().describe('Required when userId is none'),
      debug: z.boolean().default(false).describe('Log request/response (secrets masked)'),
    })
    .superRefine((v, ctx) => {
      if (v.userId === 'none' && !v.apiKey) ctx.addIssue({ code: 'custom', message: 'apiKey is required when userId is none', path: ['apiKey'] });
    }),
  outputSchema: z.object({ transaction: txSchema }),
  execute: async ({ userId, orgId, env, id, apiKey, debug }) => ({
    transaction: await txGet(`/transaction/${encodeURIComponent(id)}`, orgId, env || 'stage', { userId, apiKey, debug }),
  }),
});

export const transactionSummaryTool = createTool({
  id: 'transaction-summary',
  description: 'Get transaction summary (GET /transaction/summary)',
  inputSchema: z
    .object({
      userId: z.enum(['none', 'SYSTEM']).default('none').describe('Select SYSTEM for system auth, otherwise none'),
      orgId: z.number().int().positive().describe('Org ID (sent as org-id header)'),
    env: envSchema.describe('API environment'),
    groupBy: z
      .string()
      .min(2)
      .refine(s => {
        try {
          const v = JSON.parse(s);
          return Array.isArray(v) && v.length > 0;
        } catch {
          return false;
        }
      }, 'groupBy must be a JSON array string, e.g. ["status"]')
      .describe('Summary groupBy JSON array string, e.g. ["status"]'),
    groupByTimeBucket: z.enum(['hour', 'day', 'week', 'month', 'quarter', 'year']).optional(),
    query: z.any().optional().describe('Extra query params (filters, sort, page/pageSize, etc; AG Grid supported)'),
    apiKey: z.string().min(1).optional().describe('Required when userId is none'),
      debug: z.boolean().default(false).describe('Log request/response (secrets masked)'),
    })
    .superRefine((v, ctx) => {
      if (v.userId === 'none' && !v.apiKey) ctx.addIssue({ code: 'custom', message: 'apiKey is required when userId is none', path: ['apiKey'] });
    }),
  outputSchema: z.object({
    total: z.number(),
    raw: z.any().optional(),
  }),
  execute: async ({ userId, orgId, env, groupBy, groupByTimeBucket, query, apiKey, debug }) => {
    env ||= 'stage';
    const raw = await txGet('/transaction/summary', orgId, env, {
      userId,
      apiKey,
      query: parseQuery(queryParametersTransactionSummarySchema, { ...(query as any), groupBy, groupByTimeBucket }, ['groupBy']),
      debug,
    });
    return { total: (raw as any)?.total ?? (raw as any)?.data?.total ?? 0, raw };
  },
});
