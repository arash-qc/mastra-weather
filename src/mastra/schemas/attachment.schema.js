import _ from 'lodash';
import { z } from 'zod/v4';
import moment from 'moment-timezone';
import { normalizeFileNameForS3 } from '../utils/s3.js';
import { queryParametersSchema } from './http.schema.js';
import { typeString2PositiveNumber ,typeString2DateTimeISO } from './helpers.js';

// Transform function to convert fileName to s3FilePath for attachments
export const transformFilenameToS3AttachmentPath = (data) => {
  // Transform fileName to s3FilePath if provided and orgId and type exist
  data.originalFileName = data.originalFileName || _.clone(data.fileName);
  if (data.fileName) {
    const normalized = normalizeFileNameForS3(data.fileName);
    const timestamp = moment().tz('Australia/Sydney').format('YYYYMMDD-HHmmss-SSS');
    const lastDot = normalized.lastIndexOf('.');
    let fileName = lastDot > 0
      ? `${normalized.substring(0, lastDot)}-${timestamp}${normalized.substring(lastDot)}`
      : `${normalized}-${timestamp}`;
    data.fileName = fileName;
    if (data.orgId && data.type) {
      if (!process.env.BUCKET_NAME) throw new Error('BUCKET_NAME is not set as environment variable; needed for the file name to s3 path transformation');
      const s3FilePath = `s3://${process.env.BUCKET_NAME}/org/${data.orgId}/attachments/${data.type.toLowerCase()}/${fileName}`;
      return {
        ...data,
        s3FilePath,
      };
    }
  }
  return data;
};

// Base schema for attachment (following TransactionDraft pattern)
export const attachmentSchema = z.object({
  id: z.string().min(1).max(44).optional(),
  orgId: typeString2PositiveNumber.pipe(z.int()),
  serviceProviderId: z.string().min(1).max(44).nullish(),
  type: z.enum(['INVOICE', 'PRESC', 'QUOTE', 'RECEIPT', 'OTHER']),
  fileName: z.string().min(1).max(200),
  originalFileName: z.string().min(1).max(200).nullish(),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/tiff']).nullish(),
  description: z.string().max(500).nullish(),
  uploadedBy: z.string().max(100).nullish(),
  s3FilePath: z.string().nullish(),
  createdByTraceId: z.string().min(1).max(44),
  updatedByTraceId: z.string().min(1).max(44).nullish(),
  errorMessage: z.string().max(1500).nullish(),
  sahAttachmentId: z.string().nullish(),
  status: z.enum(['WAITING_UPLOAD', 'OPEN', 'INVALID', 'READY', 'PENDING_SUBMISSION', 'FAILED', 'SUBMITTED']),
  isDeleted: z.boolean().default(false),
  metadata: z.object().nullish(),
  createdAt: typeString2DateTimeISO.nullish(),
  updatedAt: typeString2DateTimeISO.nullish(),
});

const modifyingAttachmentSchema = attachmentSchema.omit({
  createdByTraceId: true,
  updatedByTraceId: true,
  createdAt: true,
  updatedAt: true,
  isDeleted: true,
  sahAttachmentId: true,
  errorMessage: true,
  status: true,
  s3FilePath: true,
  originalFileName: true,
}).strict();

export const createAttachmentSchema = modifyingAttachmentSchema.omit({
  id: true,
}).strict().transform(transformFilenameToS3AttachmentPath);

export const attachmentDownloadSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  fileName: z.string().min(1).regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*-\d{8}-\d{6}-\d{3}(?:\.[a-z0-9]+)?$/,
    'fileName format is wrong, make sure you use the fileName from the list API or the upload response!'
  ),
});

// Schema for deleting attachment
export const deleteAttachmentSchema = attachmentSchema.pick({
  id: true, orgId: true
}).strict();

// Base output schema that can be extended (without transform)
export const baseOutputAttachmentSchema = attachmentSchema.extend({
  transactions: z.array(
    z.object({ id: z.string().min(36) }).strip()
  ).nullish(),
}).strip();

export const outputAttachmentSchema = baseOutputAttachmentSchema

// Schema for query parameters (following TransactionDraft pattern)
export const queryParametersAttachmentSchema = queryParametersSchema.extend(attachmentSchema.shape).extend({
  fileName: z.string().optional(),
  originalFileName: z.string().nullish(),
}).partial().transform(transformFilenameToS3AttachmentPath);

// Schema for linking attachments to transactions (supports upsert and removal with empty array)
export const linkAttachmentToTransactionsSchema = z.object({
  id: z.string().min(1).max(44), // attachment ID
  orgId: typeString2PositiveNumber.pipe(z.int()),
  transactionIds: z.array(z.string().min(1).max(44)).max(50), // Allow empty array for removal
});

// Schema for linking attachments to transactions (supports upsert and removal with empty array)
export const linkBulkAttachmentsToTransactionsSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  attachmentIds: z.array(z.string().min(1).max(44)).min(1).max(5),
  transactionIds: z.array(z.string().min(1).max(44)).max(50), // Allow empty array for removal
});

// SAH API attachment schema (for submission to external API)
export const sahAttachmentSchema = z.object({
  type: z.enum(['INVOICE', 'PRESC', 'QUOTE', 'RECEIPT', 'OTHER']),
  filename: z.string().min(1),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/tiff']),
  fileContent: z.string().min(1), // base64 encoded content
});

// Array schema for multiple SAH attachments
export const sahAttachmentsArraySchema = z.array(sahAttachmentSchema).max(10);