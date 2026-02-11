import { z } from 'zod/v4';
import _ from 'lodash';
import { queryParametersSchema } from './http.schema.js';
import { typeString2PositiveNumber, typeString2Date, typeString2DateTimeISO } from './helpers.js';

export const invoiceItemSchema = z.object({
  id: z.string().startsWith('it-'),
  orgId: typeString2PositiveNumber.pipe(z.int()),
  serviceProviderId: z.string().startsWith('sp-'),
  invoiceId: z.string().startsWith('i-'),
  careRecipientId: z.string().min(1).nullish(),
  sahItemId: z.string().min(1),
  sahInvoiceId: z.string().min(1),
  externalReferenceId: z.string().nullish(),
  sahCareRecipientId: z.string().min(1),
  careRecipientFirstName: z.string().nullish(),
  careRecipientLastName: z.string().nullish(),
  serviceGroupId: z.string().nullish(),
  serviceGroupText: z.string().nullish(),
  serviceTypeId: z.string().nullish(),
  serviceTypeText: z.string().nullish(),
  serviceId: z.string().min(1),
  serviceText: z.string().nullish(),
  deliveryDate: typeString2Date,
  quantity: z.number(),
  pricePerUnit: z.number(),
  unitType: z.string().nullish(),
  fundingSource: z.string().nullish(),
  deliveredByThirdParty: z.boolean().nullish(),
  itemOrWraparound: z.string().nullish(),
  functionCode: z.string().nullish(),
  functionText: z.string().nullish(),
  itemDescriptionCode: z.string().nullish(),
  itemDescriptionText: z.string().nullish(),
  itemDescription: z.string().max(500).nullish(),
  itemCategoryCode: z.string().nullish(),
  itemCategoryText: z.string().nullish(),
  itemCategory: z.string().max(500).nullish(),
  itemCategoryDescription: z.string().max(500).nullish(),
  wraparoundDescriptionCode: z.string().nullish(),
  wraparoundDescriptionText: z.string().nullish(),
  wraparoundDescription: z.string().max(500).nullish(),
  prescribedItem: z.string().nullish(),
  purchaseMethodType: z.string().nullish(),
  loanedByOrganisationName: z.string().nullish(),
  loanedByInvoiceNumber: z.string().nullish(),
  lateSubmissionReasonCode: z.string().nullish(),
  lateSubmissionJustification: z.string().max(500).nullish(),
  healthProfessionalType: z.string().nullish(),
  healthProfessionalTypeText: z.string().nullish(),
  healthProfessionalTypeOther: z.string().max(500).nullish(),
  itemFirstPayment: z.boolean().nullish(),
  attachments: z.unknown().nullish(),
  sahCreatedAt: typeString2DateTimeISO.nullish(),
  sahUpdatedAt: typeString2DateTimeISO.nullish(),
  itemStatus: z.string().nullish(),
  fundingSourceText: z.string().nullish(),
  attachmentProvided: z.boolean().nullish(),
  attachmentRequired: z.boolean().nullish(),
  furtherInformationRequired: z.boolean().nullish(),
  createdByTraceId: z.string().min(1),
  updatedByTraceId: z.string().nullish(),
  createdAt: typeString2DateTimeISO,
  updatedAt: typeString2DateTimeISO,
  metadata: z.unknown().nullish(),
});

export const invoiceSchema = z.object({
  id: z.string().startsWith('i-', { message: "Invoice ID must start with 'i-'" }).min(1),
  orgId: typeString2PositiveNumber.pipe(z.int()),
  serviceProviderId: z.string().min(1),
  careRecipientId: z.string().min(1).nullish(),
  sahInvoiceId: z.string().min(1),
  sahServiceProviderId: z.string().nullish(),
  serviceNapsId: z.string().nullish(),
  externalReferenceId: z.string().nullish(),
  status: z.enum(['OPEN', 'SUBMITTED', 'HELD', 'DELETED', 'CLAIMED', 'COMPLETED']).describe(`
    The status of the invoice:
        * OPEN - Invoice items can only be edited from OPEN status.Invoice must be submitted to be claimed
        * SUBMITTED  - Invoice has been submitted and is ready to be claimed
        * HELD - Invoice is held internally by Services Australia pending approval.No action is required by provider.
        * DELETED - Invoice is deleted
        * CLAIMED - Invoice has been claimed and claim is in progress
        * COMPLETED - Invoice is completed when claim has been paid`),
  messages: z.unknown().nullish(),
  claimId: z.string().startsWith('cl-').nullish(),
  sahClaimId: z.string().nullish(),
  sahCreatedAt: z.union([z.string().datetime(), z.date()]).nullish(),
  sahUpdatedAt: z.union([z.string().datetime(), z.date()]).nullish(),
  createdByTraceId: z.string().min(1),
  updatedByTraceId: z.string().nullish(),
  createdAt: z.union([z.string().datetime(), z.date()]),
  updatedAt: z.union([z.string().datetime(), z.date()]),
  metadata: z.unknown().nullish(),
  items: z.array(invoiceItemSchema).optional(),
});

export const baseOutputInvoiceSchema = invoiceSchema.extend({
  careRecipient: z.any().nullish(),
  serviceProvider: z.any().nullish(),
  items: z.array(invoiceItemSchema.omit({
    id: true,
    orgId: true,
    serviceProviderId: true,
    invoiceId: true,
    careRecipientId: true,
  }).extend({
    deliveryDate: typeString2Date,
  }).strip().partial()).optional(),
  amount: z.number().optional(),
}).strip().partial();

export const outputInvoiceSchema = z.preprocess(obj => {
  const omittingKeys = _.flatMap([
    'careRecipient',
    'serviceProvider',
  ], parent => [
    'id',
    'orgId',
    'serviceProviderId',
    'createdAt',
    'updatedAt',
    'createdByTraceId',
    'updatedByTraceId',
    'metadata',
    'addresses',
    'isDeleted',
    'provider',
  ].map(child => `${parent}.${child}`))
  return {
    ..._.omit(obj, omittingKeys),
    amount: _.sumBy(Array.isArray(obj?.items) ? obj.items : [], item => Number(item?.pricePerUnit) * Number(item?.quantity)),
  };
}, baseOutputInvoiceSchema);

export const baseOutputInvoiceItemSchema = invoiceItemSchema.extend({
  careRecipient: z.any().nullish(),
  serviceProvider: z.any().nullish(),
  invoice: z.any().nullish(),
}).strip().partial();

export const outputInvoiceItemSchema = z.preprocess(obj => {
  const omittingKeys = _.flatMap([
    'careRecipient',
    'serviceProvider',
    'invoice'
  ], parent => [
    'id',
    'orgId',
    'serviceProviderId',
    'invoiceId',
    'careRecipientId',
    'createdAt',
    'updatedAt',
    'createdByTraceId',
    'updatedByTraceId',
    'metadata',
    'addresses',
    'isDeleted',
    'provider',
  ].map(child => `${parent}.${child}`))
  return {
    ..._.omit(obj, omittingKeys),
  };
}, baseOutputInvoiceItemSchema);


// filters is ag-grid filter stringified so need to be parsed and then converted to a zod object and then validated based on the transaction schema 
export const queryParametersInvoiceSchema = queryParametersSchema
  .extend(invoiceSchema.shape)
  .extend({
    // select: accepts JSON string or array; members must be invoice fields or dot-notation
    select: z.preprocess((v) => {
      if (v == null || v === '') return undefined;
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') {
        try { const parsed = JSON.parse(v); return parsed; } catch { return v; }
      }
      return v;
    }, z.array(z.union([z.enum(Object.keys(invoiceSchema.shape)), z.string().regex(/^[^.]+\.[^.]+$/)])).optional()).nullish(),
  })
  .partial()
  .strict();

export const queryParametersInvoiceItemSchema = queryParametersSchema
  .extend(invoiceItemSchema.shape)
  .extend({
    // select: accepts JSON string or array; members must be invoice item fields or dot-notation
    select: z.preprocess((v) => {
      if (v == null || v === '') return undefined;
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') {
        try { const parsed = JSON.parse(v); return parsed; } catch { return v; }
      }
      return v;
    }, z.array(z.union([z.enum(Object.keys(invoiceItemSchema.shape)), z.string().regex(/^[^.]+\.[^.]+$/)])).optional()).nullish(),
  })
  .partial()
  .strict();

export const queryParametersInvoiceItemSummarySchema = queryParametersSchema
  .extend(invoiceItemSchema.shape)
  .extend({
    // Accepts JSON string or array; validates members are valid invoice item field names
    groupBy: z.preprocess((v) => {
      if (v == null || v === '') return undefined;
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') {
        try { const parsed = JSON.parse(v); return parsed; } catch { return v; }
      }
      return v;
    }, z.array(z.union([z.enum(Object.keys(invoiceItemSchema.shape)), z.string().regex(/^[^.]+\.[^.]+$/)])).min(1, { message: 'groupBy must include at least one field' }).max(4, { message: 'groupBy must include at most 4 fields' })).nullish(),
    groupByTimeBucket: z.enum(['hour', 'day', 'week', 'month', 'quarter', 'year']).nullish(),
  })
  .partial()
  .strict();

// Trigger sync body schema for invoices
export const triggerInvoiceSyncBodySchema = z.object({
  orgId: typeString2PositiveNumber.pipe(z.int()),
  serviceProviderId: z.string().min(1).optional(),
  fromNumberOfDaysAgo: z.number().int().positive().max(3650).optional(),
  ids: z.array(z.string().min(1)).max(100, { message: "Maximum of 100 ids are allowed" }).optional(),
  syncAll: z.boolean().optional(),
}).strict().refine((data) => [data.ids, data.syncAll].filter(Boolean).length === 1, {
  message: "Provide exactly one of: ids or syncAll"
});