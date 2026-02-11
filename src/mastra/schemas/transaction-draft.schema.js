import _ from 'lodash';
import { z } from 'zod/v4';
import moment from 'moment-timezone';
import { queryParametersSchema } from './http.schema.js';
import { transactionSchema, businessLogicValidation } from './transaction.schema.js';
import { typeString2PositiveNumber, typeString2BooleanStringified, transformStripNestedObjects, transformFileNameToS3ImportsPath, typeNumber2String, typeString2UpperCase, isValidDateString, typeAgGridFiltersOptional } from './helpers.js';

export const transactionDraftSchema = transactionSchema.omit({
  invoiceId: true,
  invoiceItemId: true,
  claimId: true,
  attachmentId: true,
  amount: true,
  errorMessage: true,
  isSystem: true,
  externalRefId: true,
}).extend({
  id: z.string().startsWith('txd-', { message: "Transaction Draft ID must start with 'txd-'" })
    .min(36, { message: "Transaction Draft ID must be at least 36 characters long" }),
  sahServiceProviderId: z.string({ message: "SAH Service Provider ID is required and cannot be empty" }),
  sahCareRecipientId: z.string({ message: "SAH Care Recipient ID is required" })
    .min(1, { message: "SAH Care Recipient ID cannot be empty" }),
  unit: typeNumber2String.pipe(z.refine(val => Number(val) > 0 && (Number(val) * 100) % 25 === 0, {
    message: "Unit must be a positive number and in increments of 0.25"
  })),
  rate: typeNumber2String.pipe(z.refine(val => Number(val) >= 0, {
    message: "Rate must be a non-negative number"
  })),
  fundingSourceCode: typeString2UpperCase.pipe(z.enum(['AT', 'AS', 'CM','EL', 'HM','ON','RC'], {
      message: "Funding Source Code must be one of: AT, AS, CM, EL, HM, ON, RC"
    })
  ).nullish(),
  lateSubmissionCode: typeString2UpperCase.pipe(z.enum([
      'ADMINISTRATIVE_ERROR',
      'COMPLEX_HOME_MODIFICATION',
      'CULTURAL_LEAVE',
      'CYBER_SECURITY',
      'DATA_ISSUE',
      'DECEASED_CARE_RECIPIENT',
      'FIRST_NATIONS_PEOPLE',
      'HEALTH_CONDITION',
      'IT_ISSUE',
      'LATE_THIRD_PARTY',
      'LEAVE',
      'NATURAL_DISASTER',
      'OTHER',
      'SHORT_STAFFED',
      'STAFF_TRAINING'
    ], {
      message: "Late Submission Code must be one of: ADMINISTRATIVE_ERROR, COMPLEX_HOME_MODIFICATION, CULTURAL_LEAVE, CYBER_SECURITY, DATA_ISSUE, DECEASED_CARE_RECIPIENT, FIRST_NATIONS_PEOPLE, HEALTH_CONDITION, IT_ISSUE, LATE_THIRD_PARTY, LEAVE, NATURAL_DISASTER, OTHER, SHORT_STAFFED, STAFF_TRAINING"
    })
  ).nullish(),
  deliveredByThirdParty: typeString2BooleanStringified.nullish(),
  isPrescribedItem: typeString2BooleanStringified.nullish(),
  isItemFirstPayment: typeString2BooleanStringified.nullish(),
  isReimbursement: typeString2BooleanStringified.nullish(),
  isCareManagementFee: typeString2BooleanStringified.nullish(),
  isExternalDirectInvoice: typeString2BooleanStringified.nullish(),
  categoryXCode: z.string({ message: "Category X Code must be a string if provided" }).nullish(),
  categoryYCode: z.string({ message: "Category Y Code must be a string if provided" }).nullish(),
  contactCompany: z.string({ message: "Contact Company must be a string if provided" }).nullish(),
  validationError: z.string().nullish(),
  s3FilePath: z.string().nullish(),
  status: z.enum(['OPEN', 'INVALID', 'PENDING', 'READY', 'CLOSED'], {
    message: "Status must be one of: OPEN, INVALID, PENDING, READY, CLOSED"
  }),
});

const editableTransactionDraftSchema = transactionDraftSchema.omit({
  createdByTraceId: true,
  updatedByTraceId: true,
  isCareManagementFee: true,
  createdAt: true,
  updatedAt: true,
  status: true,
  isDeleted: true,
  metadata: true,
  s3FilePath: true,
  validationError: true,
})

// csv validation uses this one 
export const loadTransactionDraftSchema = editableTransactionDraftSchema.omit({
  id: true,
  orgId: true,
  careRecipientId: true,
  serviceProviderId: true,
  contactId: true,
  categoryXId: true,
  categoryYId: true,
  fundingSourceId: true,
  lateSubmissionId: true,
}).extend({
  rate: transactionDraftSchema.shape.rate.nullish(),
  unit: transactionDraftSchema.shape.unit.nullish(),
  unitType: z.preprocess(
    (val) => {
      if (!val) return val;
      const upperCase = _.snakeCase(val).toUpperCase();
      const singularVal = upperCase.endsWith('S') ? upperCase.slice(0, -1) : upperCase;
      return singularVal;
    },
    transactionDraftSchema.shape.unitType
  ).nullish(),
  purchaseMethodType: typeString2UpperCase.pipe(transactionDraftSchema.shape.purchaseMethodType).nullish(),
  healthProfessionalType: typeString2UpperCase.pipe(transactionDraftSchema.shape.healthProfessionalType).nullish(),
  // pricingId below is used for matching any default pricing for csv load 
  pricingId: z.string({ message: "Pricing ID is required" })
    .regex(/^SERV-\d{4}(-[A-Za-z0-9_-]*)?$/, {
      message: "Pricing ID must match the format SERV-#### or SERV-####-xxxxxxx (a default pricing id); where #### is any 4 digits and x is alphanumeric, dash, or underscore"
    })
    .max(44, { message: "Pricing ID cannot exceed 44 characters" }),
}).check(businessLogicValidation);

// api validations use modifying schema 
export const modifyingTransactionDraftSchema = editableTransactionDraftSchema.omit({
  sahCareRecipientId: true,
  sahServiceProviderId: true,
  fundingSourceCode: true,
  lateSubmissionCode: true,
  categoryXCode: true,
  categoryYCode: true,
  contactCompany: true,
}).strict();

export const createTransactionDraftSchema = modifyingTransactionDraftSchema.omit({
  id: true,
}).strict();

export const updateTransactionDraftSchema = modifyingTransactionDraftSchema.partial().extend({
  id: z.string().min(36),
  orgId: typeString2PositiveNumber.pipe(z.int()),
}).strict();

export const deleteTransactionDraftSchema = transactionDraftSchema.pick({
  id: true, orgId: true
}).strict();

// Helper function to transform a single transaction draft object
const transformSingleTransactionDraft = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  
  if (!_.isEmpty(obj.deliveryDate) && isValidDateString(obj.deliveryDate)) {
    obj.deliveryDate = moment.tz(obj.deliveryDate, 'Australia/Sydney').format("YYYY-MM-DD")
  }
  // More explicit condition for serviceId generation
  if ((obj.serviceId === null || obj.serviceId === undefined || obj.serviceId === '') && obj.pricingId) {
    obj.serviceId = obj.pricingId.substring(0, 9);
  }
  return obj;
};

export const outputTransactionDraftSchema = z.any()
.transform(data => {
  // Handle arrays (list responses)
  if (Array.isArray(data)) {
    return data.map(transformSingleTransactionDraft);
  }
  // Handle single objects (create/update responses)
  return transformSingleTransactionDraft(data);
}).transform(transformStripNestedObjects);

// filters is ag-grid filter stringified so need to be parsed and then converted to a zod object and then validated based on the transaction schema 
export const queryParametersTransactionDraftSchema = queryParametersSchema
  .extend(transactionDraftSchema.shape)
  .extend({
    fileName: z.string().optional(),
    // select: accepts JSON string or array; members must be transaction-draft fields or dot-notation
    select: z.preprocess((v) => {
      if (v == null || v === '') return undefined;
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') {
        try { const parsed = JSON.parse(v); return parsed; } catch { return v; }
      }
      return v;
    }, z.array(z.union([z.enum(Object.keys(transactionDraftSchema.shape)), z.string().regex(/^[^.]+\.[^.]+$/)])).optional()).nullish(),
  })
  .partial()
  .strict()
  .transform(transformFileNameToS3ImportsPath);

export const submitTransactionDraftBodySchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  fileName: z.string().optional(),
  id: z.string().optional(),
  submitAll: z.boolean().optional(),
}).strict().refine((data) => [data.fileName, data.id, data.submitAll].filter(Boolean).length === 1, {
  message: "Provide exactly one of: fileName, id, or submitAll"
}).transform(transformFileNameToS3ImportsPath);

export const bulkUpdateTransactionDraftSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  filters: typeAgGridFiltersOptional,
  ids: z.array(z.string().min(36, { message: "Transaction Draft ID must be at least 36 characters long" }))
    .min(1, { message: "At least one transaction draft ID is required" })
    .max(1000, { message: "Cannot update more than 1000 transaction drafts at once" }).optional(),
  data: modifyingTransactionDraftSchema.omit({ id: true, orgId: true }).partial()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update"
    })
}).strict();

export const bulkDeleteTransactionDraftSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  ids: z.array(z.string().min(36, { message: "Transaction Draft ID must be at least 36 characters long" }))
    .min(1, { message: "At least one transaction draft ID is required" })
    .max(500, { message: "Cannot delete more than 500 transaction drafts at once" }),
}).strict();

