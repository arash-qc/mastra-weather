import { z } from 'zod/v4';
import { typeAgGridFiltersOptional } from './helpers.js';

export const httpResponseBodySchema = z.object({
    version: z.string(),
    message: z.string().min(1).optional(),
    data: z.any().optional(), // Changed to z.any() for flexibility
    page: z.number().optional(),
    totalPages: z.number().optional(),
    pageSize: z.number().optional(),
    totalCount: z.number().optional(),
}).refine(
    (data) => data.message || data.data !== undefined,
    { message: 'At least one of message or data must be present' }
);

export const failedHttpResponseBodySchema = z.object({
    version: z.string(),
    message: z.string().min(1),
});

export const successFullHttpResponseBodySchema = httpResponseBodySchema.strict();

export const httpResponseHeaderSchema = z.object({
    'x-trace-id': z.string().min(36),
    'content-type': z.string().optional(),
});


export const queryParametersSchema = z.looseObject({
    page: z.preprocess(
        v => (typeof v === 'string' || typeof v === 'number') && !isNaN(Number(v)) ? Number(v) : v,
        z.number().positive().optional()
    ),
    pageSize: z.preprocess(
        v => (typeof v === 'string' || typeof v === 'number') && !isNaN(Number(v)) ? Number(v) : v,
        z.number().positive().max(1000).optional()
    ),
    // Accepts string inputs and transforms to: [[field, 'ASC'|'DESC'], ...]
    // Supported string forms:
    // - "createdAt:desc" or "createdAt:desc,id:asc"
    // - JSON array of AG Grid sort objects: [{ colId: 'createdAt', sort: 'desc' }]
    // - JSON array of tuples: [["createdAt","DESC"],["id","ASC"]]
    sort: z.string().optional()
        .refine(data => {
            if (!data || data.trim() === '') return true; // Allow empty
            const input = data.trim();
            
            // Try JSON first
            try {
                const parsed = JSON.parse(input);
                if (Array.isArray(parsed)) {
                    // Check for array of tuples format: [["field", "ASC"], ...]
                    if (parsed.every(item => Array.isArray(item) && item.length >= 1 && typeof item[0] === 'string')) {
                        return parsed.every(([, dir]) => !dir || ['asc', 'desc', 'ASC', 'DESC'].includes(dir));
                    }
                    // Check for AG Grid format: [{"colId": "field", "sort": "asc"}, ...]
                    if (parsed.every(item => item && typeof item === 'object' && 'colId' in item)) {
                        return parsed.every(({ colId, sort }) => 
                            typeof colId === 'string' && colId.trim() !== '' &&
                            (!sort || ['asc', 'desc'].includes(sort))
                        );
                    }
                }
                return false; // JSON but not a valid format
            } catch {
                // Not JSON, try comma-separated string format
                const parts = input.split(',').map(s => s.trim()).filter(Boolean);
                if (parts.length === 0) return false;
                return parts.every(part => {
                    const [field, dir] = part.split(':');
                    return field && field.trim() !== '' && 
                           (!dir || ['asc', 'desc'].includes(dir.toLowerCase()));
                });
            }
        }, {
            message: 'sort parameter must be one of:\n' +
                    '- AG Grid format: [{"colId":"field","sort":"asc"}]\n' +
                    '- Tuple format: [["field","ASC"]]\n' +
                    '- String format: "field:asc,field2:desc"'
        })
        .transform(raw => {
            if (!raw || raw.trim() === '') return undefined;
            const input = raw.trim();
            
            // Try JSON first
            try {
                const parsed = JSON.parse(input);
                if (Array.isArray(parsed)) {
                    // Handle array of tuples: [["field", "ASC"], ...]
                    if (parsed.every(item => Array.isArray(item) && item.length >= 1)) {
                        return parsed.map(([field, dir]) => [
                            String(field), 
                            (dir && ['asc', 'ASC'].includes(dir)) ? 'ASC' : 'DESC'
                        ]);
                    }
                    // Handle AG Grid format: [{"colId": "field", "sort": "asc"}, ...]
                    if (parsed.every(item => item && typeof item === 'object' && 'colId' in item)) {
                        return parsed.map(({ colId, sort }) => [
                            String(colId), 
                            (sort === 'asc') ? 'ASC' : 'DESC'
                        ]);
                    }
                }
            } catch {}
            
            // Fallback to comma-separated string: field[:asc|desc](,field...)*
            const parts = input.split(',').map(s => s.trim()).filter(Boolean);
            return parts.map(part => {
                const [field, dir] = part.split(':');
                return [
                    String(field), 
                    (dir && dir.toLowerCase() === 'asc') ? 'ASC' : 'DESC'
                ];
            });
        }),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    filters: typeAgGridFiltersOptional,
})