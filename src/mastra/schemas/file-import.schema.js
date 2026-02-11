
import _ from 'lodash';
import { z } from 'zod/v4';
import { queryParametersSchema } from './http.schema.js';
import { transformFileNameNormalization, typeString2PositiveNumber, typeString2DateTimeSydney,typeString2DateTimeISO } from './helpers.js';

// Base schemas for upload/download operations
export const importSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  fileName: z.string().min(1).max(200), // Allow room for S3 path prefix 
  originalFileName: z.string().min(1).max(200).nullish(),
});

export const importUploadSchema = importSchema.extend({
  fileName: z.string().min(1).max(200)
}).transform(transformFileNameNormalization);

export const importDownloadSchema = importSchema.extend({
  fileName: z.string().min(1).regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*-\d{8}-\d{6}-\d{3}(?:\.[a-z0-9]+)?$/,
    'Filename format is wrong, make sure you use the fileName from the upload response!'
  ),
});

// Base file import record schema
export const fileImportSchema = z.object({
  id: z.string({ message: "File Import ID is required" })
    .min(36, { message: "File Import ID must be at least 36 characters long" }),

  orgId: typeString2PositiveNumber.pipe(z.int()),

  fileName: z.string({ message: "File name is required" })
    .min(1, { message: "File name cannot be empty" })
    .max(255, { message: "File name cannot exceed 255 characters" }),

  originalFileName: z.string().min(1).max(200).nullish(),

  s3FilePath: z.string({ message: "S3 file path is required" })
    .min(1, { message: "S3 file path cannot be empty" })
    .max(500, { message: "S3 file path cannot exceed 500 characters" }),

  loadStatus: z.enum(['WAITING_UPLOAD', 'INVALID_FILE', 'FAILED', 'OK', 'INVALID_DATA', 'PROCESSING', 'PENDING_IMPORT', 'IMPORTED'], {
    message: "Load status must be one of: WAITING_UPLOAD, INVALID_FILE, FAILED, OK, INVALID_DATA, PROCESSING, PENDING_IMPORT, IMPORTED"
  }),

  status: z.enum(['Processing', 'Ready', 'Discarded', 'Failed', 'Imported'], {
    message: "Status must be one of: Processing, Ready, Discarded, Failed, Imported"
  }),

  totalRecords: z.number({ message: "Total records must be a valid number" })
    .int({ message: "Total records must be an integer" })
    .min(0, { message: "Total records cannot be negative" }).nullish(),

  totalErrors: z.number({ message: "Total errors must be a valid number" })
    .int({ message: "Total errors must be an integer" })
    .min(0, { message: "Total errors cannot be negative" }).nullish(),

  totalValid: z.number({ message: "Total valid must be a valid number" })
    .int({ message: "Total valid must be an integer" })
    .min(0, { message: "Total valid cannot be negative" }).nullish(),

  messages: z.string({ message: "Messages must be a string if provided" }).nullish(),

  processingStartedAt: typeString2DateTimeISO.nullish(),
  processingCompletedAt: typeString2DateTimeISO.nullish(),

  errorMessage: z.string({ message: "Error message must be a string if provided" }).nullish(),

  headerMappingApplied: z.boolean({ message: "Header mapping applied must be a boolean" }),

  createdAt: typeString2DateTimeISO,

  updatedAt: typeString2DateTimeISO,

  isDeleted: z.boolean({ message: "Is deleted must be a boolean" }),

  createdByTraceId: z.string({ message: "Created By Trace ID is required" })
    .min(1, { message: "Created By Trace ID cannot be empty" }),

  updatedByTraceId: z.string({ message: "Updated By Trace ID must be a string if provided" }).nullish(),

  metadata: z.record(z.any()).nullish(),
});

// Modifying schema - omits fields that shouldn't be manually set
const modifyingFileImportSchema = fileImportSchema.omit({
  id: true,
  originalFileName: true,
  isDeleted: true,
  createdAt: true,
  updatedAt: true,
  createdByTraceId: true,
  updatedByTraceId: true,
  loadStatus: true, // Load status is managed by processing operations
  processingStartedAt: true, // Processing timestamps are managed by processing operations
  processingCompletedAt: true,
  totalRecords: true, // These are calculated during processing
  totalErrors: true,
  totalValid: true,
  messages: true, // Messages are generated during processing
  errorMessage: true, // Error message is managed by processing operations
  headerMappingApplied: true, // Header mapping is managed by processing operations
}).strict();

// Create schema - omits ID and auto-managed fields
export const createFileImportSchema = modifyingFileImportSchema.omit({
  // ID is omitted as it's auto-generated
}).strict();

// Update schema - allows partial updates with required ID and orgId
export const updateFileImportSchema = modifyingFileImportSchema.partial().extend({
  id: z.string().min(36, { message: "ID must be at least 36 characters long" }),
  orgId: typeString2PositiveNumber.pipe(z.int()),
  // Only allow updating status field to "Discarded"
  status: z.enum(['Discarded'], {
    message: "Status can only be changed to: Discarded"
  }),
}).strict();

// Delete schema - only requires ID and orgId
export const deleteFileImportSchema = fileImportSchema.pick({
  id: true,
  orgId: true
}).strict();

// Base output schema that can be extended (without transform)
export const baseOutputFileImportSchema = fileImportSchema.extend({
  // Related models that might be included
  org: z.any().nullish(),
  // Override fields that can be null/undefined or have different types in database responses
  messages: z.union([z.string(), z.array(z.string())]).nullish(),
  headerMappingApplied: z.boolean().nullish(),
  processingStartedAt: typeString2DateTimeSydney.nullish(),
  processingCompletedAt: typeString2DateTimeSydney.nullish(),
}).strip();

// Output schema with transformations
export const outputFileImportSchema = baseOutputFileImportSchema
  .transform(obj => {
    const omittingKeys = _.flatMap([
      'org',
    ], parent => [
      'id',
      'orgId',
      'createdAt',
      'updatedAt',
      'createdByTraceId',
      'updatedByTraceId',
      'metadata',
    ].map(child => `${parent}.${child}`))
    return _.omit(obj, omittingKeys)
  });

// Query schemas for listing imports
export const fileImportQuerySchema = queryParametersSchema.extend({
  loadStatus: z.enum(['WAITING_UPLOAD', 'INVALID_FILE', 'FAILED', 'OK', 'INVALID_DATA', 'PROCESSING', 'PENDING_IMPORT', 'IMPORTED']).optional(),
  status: z.enum(['Processing', 'Ready', 'Discarded', 'Failed', 'Imported']).optional(),
  fileName: z.string().optional(),
  originalFileName: z.string().nullish(),
}).strict();