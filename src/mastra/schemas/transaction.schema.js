import _ from 'lodash';
import { z } from 'zod/v4';
import { invoiceSchema } from './invoice.schema.js';
import { queryParametersSchema } from './http.schema.js';
import { attachmentSchema } from './attachment.schema.js';
import { typeString2PositiveNumber, typeString2Number, typeAny2Boolean , typeString2Date, typeString2DateTimeISO, typeAgGridFiltersOptional} from './helpers.js';

// Derived from service-list.new.json: "Other" item variants require free text
const isItemFreeTextRequired = (itemCategoryCode) => {
  if (!itemCategoryCode) return false;
  const code = String(itemCategoryCode).toUpperCase().trim();
  return /(?:^|[\s-])[O0]TH$/.test(code);
};

// Reusable business logic validation function
export const businessLogicValidation = (ctx) => {
  const data = ctx.value;
  //extract serviceId from SERV-#### format pricing format (used in csv import and default pricing)
  const serviceId = data?.serviceId || data?.pricingId?.substring(0, 9);

  // Wraparound Code validation
  if (data.wraparoundCode != null && !/^SERV-006[1-8]$/.test(serviceId || '')) {
    ctx.issues.push({
      code: "custom",
      message: 'Wraparound Code can only be set for services SERV-0061 to SERV-0068',
      path: ['wraparoundCode'],
      input: data
    });
  }

  // Wraparound Text validation  
  if (['WRAP-007', 'WRAP-013'].includes(data.wraparoundCode) && _.isEmpty(data.wraparoundText)) {
    ctx.issues.push({
      code: "custom", 
      message: "Wraparound Text is required when Wraparound Code is 'Other' (WRAP-007, WRAP-013)",
      path: ['wraparoundText'],
      input: data
    });
  }

  // Wraparound Text Not allowed for others  
  if (!['WRAP-007', 'WRAP-013'].includes(data.wraparoundCode) && !_.isEmpty(data.wraparoundText)) {
    ctx.issues.push({
      code: "custom", 
      message: "Wraparound Text is not allowed except for 'Other' (WRAP-007, WRAP-013)",
      path: ['wraparoundText'],
      input: data
    });
  }

  // Item Text validation based on service list freeTextRequired (only for item path, not wraparound)
  if (data.wraparoundCode == null && data.itemCategoryCode != null) {
    if (isItemFreeTextRequired(data.itemCategoryCode) && _.isEmpty(data.itemCategoryText)) {
      ctx.issues.push({
        code: "custom",
        message: "Item Text is required for the selected item",
        path: ['itemCategoryText'],
        input: data
      });
    }
  }

  // Function Code validation
  if (data.functionCode != null && !['SERV-0061', 'SERV-0062', 'SERV-0063', 'SERV-0064', 'SERV-0065', 'SERV-0067'].includes(serviceId)) {
    ctx.issues.push({
      code: "custom",
      message: "Function Code can only be set for Non-clinical 'Assistive Technology' and 'Home Modifications' services (SERV-0061, SERV-0062, SERV-0063, SERV-0064, SERV-0065, SERV-0067)",
      path: ['functionCode'], 
      input: data
    });
  }

  // Health Professional Type validation
  if ((data.healthProfessionalType === 'OTHER' || _.endsWith(data.healthProfessionalType, '-OTH')) && _.isEmpty(data.healthProfessionalTypeOtherText)) {
    ctx.issues.push({
      code: "custom",
      message: "Health Professional Type Other Text is required when Health Professional Type is 'OTHER' or ends with '-OTH'",
      path: ['healthProfessionalTypeOtherText'],
      input: data
    });
  }

  // Purchase Method Type validation  
  if (data.purchaseMethodType === 'LOANED' && _.isEmpty(data.loanedByOrganisationName)) {
    ctx.issues.push({
      code: "custom", 
      message: "Loaned By Organisation Name is required when Purchase Method Type is 'LOANED'",
      path: ['loanedByOrganisationName'],
      input: data
    });
  }

  // Wraparound Code exclusivity validation
  if (data.wraparoundCode != null && (data.itemCategoryCode != null || data.functionCode != null)) {
    ctx.issues.push({
      code: "custom",
      message: "When Wraparound Code is set, both Item Category Code and Function Code should not be set",
      path: ['wraparoundCode'],
      input: data
    });
  }

  // Item Category Code dependency validation
  if (data.itemCategoryCode != null && data.wraparoundCode != null) {
      ctx.issues.push({
        code: "custom",
        message: "When Item Category Code is set, Wraparound Code should not be set",
        path: ['itemCategoryCode'],
      input: data
    });
  }
};

export const transactionSchema = z.object({
  id: z.string().startsWith('tx-', { message: "Transaction ID must start with 'tx-'" })
    .min(36, { message: "Transaction ID must be at least 36 characters long" }),

  externalRefId: z.string().length(10, { message: "externalRefId must be 10 characters long" }).nullish(),

  customerRefId: z.string().max(44, { message: "Customer Reference ID must be less than 44 characters long" }).nullish(),

  orgId: typeString2PositiveNumber.pipe(z.int()),
  
  serviceProviderId: z.string({ message: "Service Provider ID is required" })
    .startsWith('sp-', { message: "Service Provider ID must start with 'sp-'" }),
  
  careRecipientId: z.string({ message: "Care Recipient ID is required" })
    .min(1, { message: "Care Recipient ID cannot be empty" }),
  
  invoiceId: z.string({ message: "Invoice ID must be a string if provided" })
    .startsWith('i-', { message: "Invoice ID must start with 'i-'" }).nullish(),
  
  invoiceItemId: z.string({ message: "Invoice Item ID must be a string if provided" })
    .startsWith('it-', { message: "Invoice Item ID must start with 'it-'" }).nullish(),
  
  claimId: z.string({ message: "Claim ID must be a string if provided" })
    .startsWith('cl-', { message: "Claim ID must start with 'cl-'" }).nullish(),
  cancellationClaimId: z.string({ message: "Cancellation Claim ID must be a string if provided" })
    .startsWith('cl-', { message: "Claim ID must start with 'cl-'" }).nullish(),
  paymentItemId: z.string({ message: "Payment Item ID must be a string if provided" })
    .startsWith('pi-', { message: "Payment Item ID must start with 'pi-'" }).nullish(),
  
  deliveryDate: typeString2Date,
  
  unitType: z.preprocess(val => _.chain(val).trim().toUpper().trimEnd('S').value() , z.enum(['HOUR', 'MEAL', 'TRIP', 'ITEM','BILL','VOUCHER'], {
    message: "Unit Type must be one of: HOUR, MEAL, TRIP, ITEM, BILL, VOUCHER"
  })).nullish(),

  unit: typeString2PositiveNumber.pipe(z.refine((val) => (val * 100) % 25 === 0, {
    message: "Unit must be a positive number and in increments of 0.25"
  })),
  
  rate: typeString2Number,
  amount: typeString2Number,
  
  fundingSourceId: z.string({ message: "Funding Source ID must be a string if provided" }).nullish(),
  
  serviceId: z.string({ message: "Service ID must be a string if provided" })
    .regex(/^SERV-\d{4}$/, {
      message: "Service ID must match the format SERV-#### (where #### is any 4 digits)"
    }).nullish(),
  pricingId: z.string({ message: "Pricing ID must be a string if provided" })
    .regex(/^SERV-\d{4}(-[A-Za-z0-9_-]*)?$/, {
      message: "Pricing ID must match the format SERV-#### or SERV-####-xxxxxxx (a default pricing id); where #### is any 4 digits and x is alphanumeric, dash, or underscore"
    }),

  deliveredByThirdParty: typeAny2Boolean.nullish(),
  
  wraparoundCode: z.string({ message: "Wraparound Code must be a string if provided" })
    .startsWith('WRAP-', { message: "Wraparound Code must start with 'WRAP-'" }).nullish(),
  
  wraparoundText: z.string({ message: "Wraparound Text must be a string if provided" }).nullish(),
  
  itemCategoryText: z.string({ message: "Item Text must be a string if provided" })
    .max(500, { message: "Item Text cannot exceed 500 characters" }).nullish(),
  
  itemCategoryCode: z.string({ message: "Item Category Code must be a string if provided" }).nullish(),
  
  functionCode: z.string({ message: "Function Code must be a string if provided" }).nullish(),
  
  isPrescribedItem: typeAny2Boolean.nullish(),
  
  purchaseMethodType: z.enum(['PURCHASED', 'LOANED'], {
    message: "Purchase Method Type must be either 'PURCHASED' or 'LOANED'"
  }).nullish(),
  
  loanedByOrganisationName: z.string({ message: "Loaned By Organisation Name must be a string if provided" }).nullish(),
  
  loanedByInvoiceNumber: z.string({ message: "Loaned By Invoice Number must be a string if provided" }).nullish(),
  
  healthProfessionalType: z.string({ message: "Health Professional Type must be a string if provided - values can be found for each service in the service list" }).nullish(),
  healthProfessionalTypeOtherText: z.string({ message: "Health Professional Type Other Text must be a string if provided" })
    .max(500, { message: "Health Professional Type Other Text cannot exceed 500 characters" }).nullish(),
  
  isItemFirstPayment: typeAny2Boolean.nullish(),
  
  lateSubmissionId: z.string({ message: "Late Submission ID must be a string if provided" }).nullish(),
  
  lateSubmissionJustification: z.string({ message: "Late Submission Justification must be a string" })
    .max(500, { message: "Late Submission Justification cannot exceed 500 characters" }).nullish(),
  
  isCareManagementFee: typeAny2Boolean.nullish(),
  isAttachmentRequired: typeAny2Boolean.nullish(),

  attachmentId: z.string({ message: "Attachment ID must be a string if provided" }).nullish(),
  
  categoryXId: typeString2PositiveNumber.nullish(),
  
  categoryYId: typeString2PositiveNumber.nullish(),
  
  contactId: typeString2PositiveNumber.nullish(),
  
  userField1: z.string({ message: "User Field 1 must be a string if provided" }).nullish(),
  userField2: z.string({ message: "User Field 2 must be a string if provided" }).nullish(),
  userField3: z.string({ message: "User Field 3 must be a string if provided" }).nullish(),
  userField4: z.string({ message: "User Field 4 must be a string if provided" }).nullish(),
  userField5: z.string({ message: "User Field 5 must be a string if provided" }).nullish(),
  userField6: z.string({ message: "User Field 6 must be a string if provided" }).nullish(),
  userField7: z.string({ message: "User Field 7 must be a string if provided" }).nullish(),
  userField8: z.string({ message: "User Field 8 must be a string if provided" }).nullish(),
  userField9: z.string({ message: "User Field 9 must be a string if provided" }).nullish(),
  userField10: z.string({ message: "User Field 10 must be a string if provided" }).nullish(),
  
  errorMessage: z.string({ message: "Error Message must be a string if provided" }).nullish(),
  
  isReimbursement: typeAny2Boolean.nullish(),
  
  note: z.string({ message: "Note must be a string" })
    .max(500, { message: "Note cannot exceed 500 characters" }).nullish(),
  
  status: z.enum([
    'OPEN', 'INVALID', 'APPROVED', 'PENDING_SUBMISSION',
    'REJECTED', 'SUBMITTED', 'PENDING_CANCELLATION', 'DELETED', 'CLAIMING', 'COMPLETED', 'TERMINATED', 'CANCELLED'
  ], {
    message: "Status must be one of: OPEN, INVALID, APPROVED, PENDING_SUBMISSION, SUBMITTED, PENDING_CANCELLATION, REJECTED, DELETED, CLAIMING, COMPLETED, TERMINATED, CANCELLED"
  }),

  isExternalDirectInvoice: typeAny2Boolean.nullish(),
  isSystem: typeAny2Boolean.nullish(),
  
  preCancellationStatus: z.enum(['SUBMITTED', 'COMPLETED'], {
    message: "Pre-cancellation status must be one of: SUBMITTED, COMPLETED"
  }).nullish(),
  cancellationReason: z.string({ message: "Cancellation Reason must be a string if provided" }).max(500, { message: "Cancellation Reason cannot exceed 500 characters" }).nullish(),

  isDeleted: z.boolean({ message: "isDeleted must be a boolean value" }),
  
  createdAt: typeString2DateTimeISO,
  updatedAt: typeString2DateTimeISO,
  cancellationRequestedAt: typeString2DateTimeISO.nullish(),
  cancelledAt: typeString2DateTimeISO.nullish(),
  submittedAt: typeString2DateTimeISO.nullish(),
  claimedAt: typeString2DateTimeISO.nullish(),
  terminatedAt: typeString2DateTimeISO.nullish(),
  completedAt: typeString2DateTimeISO.nullish(),

  createdByTraceId: z.string({ message: "Created By Trace ID is required" })
    .min(1, { message: "Created By Trace ID cannot be empty" }),
  
  updatedByTraceId: z.string({ message: "Updated By Trace ID must be a string if provided" }).nullish(),
  
  metadata: z.unknown().nullish(),
}).check(businessLogicValidation);

const modifyingTransactionSchema = transactionSchema.omit({
    createdByTraceId: true,
    updatedByTraceId: true,
    invoiceId: true,
    invoiceItemId: true,
    externalRefId: true,
    isSystem: true,
    isCareManagementFee: true,
    claimId: true,
    paymentItemId: true,
    amount: true,
    createdAt: true,
    updatedAt: true,
    preCancellationStatus: true,
    cancellationRequestedAt: true,
    cancelledAt: true,
    submittedAt: true,
    claimedAt: true,
    terminatedAt: true,
    completedAt: true,
    status: true,
    isDeleted: true,
    errorMessage: true,
    metadata: true,
    serviceId: true,
    isAttachmentRequired: true,
}).strict();

export const createTransactionSchema = modifyingTransactionSchema.omit({
  id: true,
}).check(businessLogicValidation).strict()

export const updateTransactionSchema = modifyingTransactionSchema.partial().extend({
  id: z.string().min(36),
  orgId: typeString2PositiveNumber.pipe(z.int()),
  status: z.literal('APPROVED').optional(),
}).strict()

export const deleteTransactionSchema = transactionSchema.pick({
  id: true, orgId: true
}).strict();

// Base output schema that can be extended (without transform)
export const baseOutputTransactionSchema = transactionSchema.extend({
  invoice: invoiceSchema.omit({
    orgId: true,
    serviceProviderId: true,
    careRecipientId: true,
    createdByTraceId: true,
    updatedByTraceId: true,
    items: true,
  }).partial().nullish(),
  // pricing: z.any().nullish(),
  deliveryDate: typeString2Date,
  careRecipient: z.any().nullish(),
  fundingSource: z.any().nullish(),
  categoryX: z.any().nullish(),
  categoryY: z.any().nullish(),
  contact: z.any().nullish(),
  serviceProvider: z.any().nullish(),
  serviceCatalog: z.any().nullish(),
  attachments: z.array(
    attachmentSchema.pick({
      id: true,
      fileName: true,
      originalFileName: true
    }).strip()
  ).nullish(),
  claim: z.any().nullish(),
}).strip().partial();

export const outputTransactionSchema = z.preprocess(obj => {
  const omittingKeys = _.flatMap([
    // 'pricing',
    'serviceCatalog',
    'fundingSource',
    'contact',
    'categoryX',
    'categoryY',
    'serviceProvider',
    'careRecipient',
    'attachments',
    'claim',
  ], parent => [
      'id',
      'orgId',
      'serviceProviderId',
      'createdAt',
      'updatedAt',
      'createdByTraceId',
      'updatedByTraceId',
      'metadata',
      'provider',
      'addresses',
      'isDeleted',
    ].map(child => `${parent}.${child}`))
  return  _.omit(obj, omittingKeys);
}, baseOutputTransactionSchema)


// filters is ag-grid filter stringified so need to be parsed and then converted to a zod object and then validated based on the transaction schema 
export const queryParametersTransactionSchema = queryParametersSchema
  .extend(transactionSchema.shape)
  .extend({
    // select: accepts JSON string or array; members must be transaction fields or dot-notation
    select: z.preprocess((v) => {
      if (v == null || v === '') return undefined;
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') {
        try { const parsed = JSON.parse(v); return parsed; } catch { return v; }
      }
      return v;
    }, z.array(z.union([z.enum(Object.keys(transactionSchema.shape)), z.string().regex(/^[^.]+\.[^.]+$/)])).optional()).nullish(),
  })
  .partial()
  .strict();

export const queryParametersTransactionSummarySchema = queryParametersSchema
  .extend(transactionSchema.shape)
  .extend({
    // Accepts JSON string or array; validates members are valid transaction field names
    groupBy: z.preprocess((v) => {
      if (v == null || v === '') return undefined;
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') {
        try { const parsed = JSON.parse(v); return parsed; } catch { return v; }
      }
      return v;
    }, z.array(z.union([z.enum(Object.keys(transactionSchema.shape)), z.string().regex(/^[^.]+\.[^.]+$/)])).min(1, { message: 'groupBy must include at least one field' }).max(4, { message: 'groupBy must include at most 4 fields' })).nullish(),
    groupByTimeBucket: z.enum(['hour', 'day', 'week', 'month', 'quarter', 'year']).nullish(),
  })
  .partial()
  .strict();

export const triggerTransactionBodySchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  filters: typeAgGridFiltersOptional,
  ids: z.array(z.string()).optional(),
}).strict()

export const triggerCancellationBodySchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  filters: typeAgGridFiltersOptional,
  ids: z.array(z.string()).optional(),
  cancellationReason: z.string({ message: "cancellationReason is required when cancelling" })
    .min(2, { message: "cancellationReason must be at least 2 characters long" })
}).strict();

export const bulkUpdateTransactionSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  filters: typeAgGridFiltersOptional,
  ids: z.array(z.string().min(36, { message: "Transaction ID must be at least 36 characters long" }))
    .min(1, { message: "At least one transaction ID is required" })
    .max(1000, { message: "Cannot update more than 1000 transactions at once" }).optional(),
  data: updateTransactionSchema.omit({ id: true, orgId: true }).partial()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update"
    })
}).strict();

export const bulkDeleteTransactionSchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  ids: z.array(z.string().min(36, { message: "Transaction ID must be at least 36 characters long" }))
    .min(1, { message: "At least one transaction ID is required" })
    .max(500, { message: "Cannot delete more than 500 transactions at once" }),
}).strict();


