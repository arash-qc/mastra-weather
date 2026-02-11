import _ from 'lodash';
import { handleServiceError, InternalServerError } from '../utils/errors.js';
import { successFullHttpResponseBodySchema } from './http.schema.js';
import { getLogger } from '../utils/logger.js';
import { z } from 'zod/v4';

export function inputValidator({ data, schema, ...rest }) {
  const logger = getLogger({ service: 'sanitizer' });
  try {
    if (!schema || typeof schema.parse !== 'function') {
      throw new Error('Validation schema is missing');
    }
    const parsed = schema.parse(data);
    return { ...parsed, ...rest };
  } catch (error) {
    throw handleServiceError(error, logger, 'Validation error');
  }
}

export function outputHttpBodyParser({ data, schema }) {
  const logger = getLogger({ service: 'sanitizer' });
  try {
    const permissiveSchema = schema || z.any()
    // Remove 'data' from the base schema, then add a type-aware validator
    // If data.data is an array, only accept an array of items; if it's an object, only accept a single item.
    const isArrayData = Array.isArray(data?.data);
    const dataSchema = isArrayData ? z.array(permissiveSchema) : permissiveSchema;
    const output = successFullHttpResponseBodySchema
      .omit({ data: true })
      .extend({ data: dataSchema.optional() });
    return output.parse(data);
  } catch (error) {
    const validationIssues = error?.issues || error?.errors || [];
    const summary = 'Response schema validation failed';
    logger.error({ data, error, validationIssues }, 'Error in outputHttpBodyParser');
    throw new InternalServerError(summary, { cause: error, props: { httpMessage: summary, validationIssues } });
  }
}