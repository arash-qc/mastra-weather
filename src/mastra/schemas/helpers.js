import _ from 'lodash';
import { z } from 'zod/v4';
import moment from 'moment-timezone';
import { normalizeFileNameForS3 } from '../utils/s3.js';

// Define the exact formats you want to support
export const SUPPORTED_DATE_FORMATS = [
    'YYYY-MM-DDTHH:mm:ss.SSSZ',    // ISO with Z timezone: 2024-01-01T00:00:00.000Z
    'YYYY-MM-DDTHH:mm:ssZ',        // ISO with Z timezone: 2024-01-01T00:00:00Z
    'YYYY-MM-DDTHH:mm:ssZZ',       // ISO with offset: 2024-01-01T11:00:00+11:00
    'YYYY-MM-DDTHH:mm:ss.SSS',     // ISO without timezone: 2024-01-01T00:00:00.000
    'YYYY-MM-DDTHH:mm:ss',         // ISO without timezone: 2024-01-01T00:00:00
    'YYYY-MM-DD',                  // Simple date: 2024-01-01
    'DD/MM/YYYY',                  // Australian format: 31/12/2024
    'D/MM/YYYY',                   // Australian format: 3/12/2024 (single digit day)
    'DD/M/YYYY',                   // Australian format: 31/1/2024 (single digit month)
    'D/M/YYYY',                    // Australian format: 3/1/2024 (single digit day and month)
    'DD/MMMM/YYYY',                // Australian format with full month: 05/December/1942
    'D/MMMM/YYYY',                 // Australian format with full month: 5/December/1942 (single digit day)
    'DD/MMM/YYYY',                 // Australian format with abbreviated month: 05/Dec/1942
    'D/MMM/YYYY',                  // Australian format with abbreviated month: 5/Dec/1942 (single digit day)
    'YYYY-MMM-DD',                 // Dash format with abbreviated month: 2020-Dec-11
    'YYYY-MMM-D',                  // Dash format with abbreviated month: 2020-Dec-1 (single digit day)
    'YYYY-MM-D',                   // Dash format with abbreviated month: 2020-12-1 (single digit day)
    'YYYY-M-D',                    // Dash format with abbreviated month: 2020-1-1 (single digit month & day)
    'YYYY-MMMM-DD',                // Dash format with full month: 2020-December-11
    'YYYY-MMMM-D',                 // Dash format with full month: 2020-December-1 (single digit day)
    'YY-MMM-DD',                   // Short year with abbreviated month: 20-Dec-11
    'YY-MMM-D',                    // Short year with abbreviated month: 20-Dec-1 (single digit day)
    'YY-MMMM-DD',                  // Short year with full month: 20-December-11
    'YY-MMMM-D'                    // Short year with full month: 20-December-1 (single digit day)
];

/**
 * Function to validate date strings against specific formats
 * The supported formats are:
 * - ISO with Z timezone: `2024-01-01T00:00:00.000Z`
 * - ISO with Z timezone: `2024-01-01T00:00:00Z`
 * - ISO with offset: `2024-01-01T11:00:00+11:00`
 * - ISO without timezone: `2024-01-01T00:00:00.000`
 * - ISO without timezone: `2024-01-01T00:00:00`
 * - Simple date: `2024-01-01`
 * - Australian format: `31/12/2024`
 * - Australian format: `3/12/2024` (single digit day)
 * - Australian format: `31/1/2024` (single digit month)
 * - Australian format: `3/1/2024` (single digit day and month)
 * - Australian format with full month: `05/December/1942`
 * - Australian format with full month: `5/December/1942` (single digit day)
 * - Australian format with abbreviated month: `05/Dec/1942`
 * - Australian format with abbreviated month: `5/Dec/1942` (single digit day)
 * - Dash format with abbreviated month: `2020-Dec-11`
 * - Dash format with abbreviated month: `2020-Dec-1` (single digit day)
 * - Dash format with full month: `2020-December-11`
 * - Dash format with full month: `2020-December-1` (single digit day)
 * - Short year with abbreviated month: `20-Dec-11`
 * - Short year with abbreviated month: `20-Dec-1` (single digit day)
 * - Short year with full month: `20-December-11`
 * - Short year with full month: `20-December-1` (single digit day)
 */
export const isValidDateString = (dateString) => {
    if (!dateString) return false;
    // Parse with strict mode (true) to only accept these formats
    const parsed = moment(dateString, SUPPORTED_DATE_FORMATS, true);
    return parsed.isValid();
}

/**
 * @param {string} v - The string to transform
 * @returns {string} - The transformed string in the format YYYY-MM-DD e.g. 2024-01-01
 */ 
export const typeString2Date = 
    z.preprocess(
        v => isValidDateString(v) ?
            moment.parseZone(v, SUPPORTED_DATE_FORMATS, true).format("YYYY-MM-DD") :
            v,
        z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
            message: "Date must be in a valid format e.g. YYYY-MM-DD"
        })
    )

/**
 * @param {string} v - The string to transform
 * @returns {string} - The transformed string in the format YYYY-MM-DDTHH:mm:ss.SSZZ e.g. 2024-01-01T11:00:00+11:00
 */ 
export const typeString2DateTimeSydney =
    z.preprocess(
        v => isValidDateString(v) ?
            moment.tz(v, SUPPORTED_DATE_FORMATS, 'Australia/Sydney').format() :
            v,
        z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.?(\d{3})?\+?\d{2}:\d{2}$/, {
            message: "Date must be in a valid format e.g. YYYY-MM-DD,  YYYY-MM-DDTHH:mm:ss.SSZZ "
        })
    )

export const typeString2DateTimeISO =
    z.preprocess(
        v => isValidDateString(v) ?
            moment.utc(v, SUPPORTED_DATE_FORMATS, true).toISOString() :
            v,
        z.iso.datetime(), 
    )

/**
 * Convert to string to uppercase
 * @returns {string} - The transformed string in uppercase
 */ 
export const typeString2UpperCase = z.preprocess(val => val ? _.snakeCase(val).toUpperCase() : val, z.string());

/**
 * Can be directly used in a zod schema to transform a string to a boolean stringified
 * accepts: 'true', '1', 'y', 'false', '0', 'n' (case insensitive) or "any text"
 * returns: 'true', 'false' or "any text"
 * @returns {z.ZodString} - A Zod string transformer
 */
export const typeString2BooleanStringified = 
    z.preprocess(val => {
        if (typeof val === 'boolean') return String(val);
        const lower =_.toLower(val).trim();
        if (['true', '1', 'y','yes','active','enabled','on','enable'].includes(lower)) return 'true';
        if (['false', '0', 'n','no','inactive','disabled','off','disable'].includes(lower)) return 'false';
        return val;
    }, z.string({ message: "Is Active must be a string" }))

/**
 * Convert to string to number error if not a number
 * @returns {number} - The transformed string in the format YYYY-MM-DD e.g. 2024-01-01
 */ 
export const typeString2Number = z.preprocess(
    v => (typeof v === 'string' || typeof v === 'number') && !isNaN(Number(v)) ? Number(v) : v,
    z.number({ message: "Value must be a valid number" })
)

/**
 * Convert to number to string
 * @returns {string} - The transformed string in the format YYYY-MM-DD e.g. 2024-01-01
 */ 
export const typeNumber2String = z.union([z.string(), z.number()]).transform(val => String(val));

/**
 * Convert to string to number error if not a number or not positive
 * @param {string} v - The string to transform
 * @returns {number} - The transformed string in the format YYYY-MM-DD e.g. 2024-01-01
 */ 
export const typeString2PositiveNumber = typeString2Number.refine(val => val > 0, {
    message: "Value must be a positive number"
})

/**
 * Convert to string/number to boolean error if not a boolean
 * accepts: 'true', '1', 'y', 'false', '0', 'n' (case insensitive)
 * @returns {boolean} - The transformed string in the format YYYY-MM-DD e.g. 2024-01-01
 */ 
export const typeAny2Boolean = z.preprocess(
    v => {
        if (typeof v === 'boolean') return v;
        if (typeof v === 'string') {
            const lower = v.toLowerCase().trim();
            if (['true', '1', 'y', 'yes', 'active', 'enabled', 'on', 'enable'].includes(lower)) return true;
            if (['false', '0', 'n', 'no', 'inactive', 'disabled', 'off', 'disable'].includes(lower)) return false;
        }
        if (typeof v === 'number') {
            if (v === 1) return true;
            if (v === 0) return false;
        }
        return v;
    },
    z.boolean({ message: "Value must be true/false, 1/0, or y/n" })
);

/**
 * Convert ag-grid filter string/object to object, error if not a valid ag-grid filter object
 * @returns {object} - The transformed string in the format ag-grid filter object
 */ 
export const typeAgGridFiltersOptional = z.preprocess(
    data => {
        if (_.isEmpty(data)) return undefined;
        try {
            // Normalize filters: convert 'true'/'false' strings to booleans within
            // `values` arrays when the parent filter has filterType === 'set'.
            return _.cloneDeepWith(
                (typeof data === 'string') ? JSON.parse(data) : data,
                (value, key, parent) => {
                    if (parent?.filterType === 'set' && key === 'values' && Array.isArray(value)) {
                        return value.map(v => (v === 'true' ? true : v === 'false' ? false : v))
                    }
                }
            );
        } catch {
            return false;
        }
    },
    z.looseObject({}, {
        error: `filters key is reserved for ag-grid filter. It must be a valid JSON string in the format of ag-grid filter; e.g. '{"filterType":"string","type": "contains","filter":"John"}' https://www.ag-grid.com/javascript-data-grid/filter-api/ ;\n\n You don't need to use "filters" just pass the query params as is to search for something!`
    })
).optional();

/**
 * Transform function to convert fileName to s3FilePath for imports 
 * @param {Object} data - The data to transform
 * @returns {Object} - The transformed data
 */
export const transformFileNameToS3ImportsPath = (data) => {
    // Transform fileName to s3FilePath if provided and orgId exists
    if (data.fileName && data.orgId) {
        if (!process.env.BUCKET_NAME) throw new Error('BUCKET_NAME is not set in the environment variables; needed for s3 imports to work properly');
        const s3FilePath = `s3://${process.env.BUCKET_NAME}/org/${data.orgId}/imports/${data.fileName}`;
        return {
            ..._.omit(data, ['fileName']),
            s3FilePath
        };
    }
    return data;
};

/**
 * Transform function to convert fileName to s3FilePath
 * @param {Object} data - The data to transform
 * @returns {Object} - The transformed data
 */
export const transformFileNameNormalization = (data) => {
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
    }
    return data;
};


/**
 * Transform function to strip nested objects from the data
 * @param {Object} data - The data to transform
 * @returns {Object} - The transformed data
 */
export const transformStripNestedObjects = (data) => {
    if (!_.isObjectLike(data)) return data;
    let items = _.isArray(data) ? data : [data]
    _.forEach(items, (item) => {
        _.forEach(item, (value, key) => {
            if (!_.isDate(value) && _.isObjectLike(value)) {
                delete item[key];
            }
        });
    })
    return data
}

/**
 * Creates a preprocessor function for transforming input data by mapping alias fields to main fields
 * and applying optional value transformations.
 * 
 * @param {Object} fieldsTransformation - Mapping of main fields to their alias and optional transformation function.
 * @returns {Function} A function that takes input data and returns transformed data.
 * 
 * @example
 * // Define FIELDS_TRANSFORMATION
 * const FIELDS_TRANSFORMATION = {
 *     sahCareRecipientId: { 
 *         alias: "careRecipientNumber", 
 *         value: (data) => data?.sahCareRecipientId?.trim() 
 *     }
 * };
 * 
 * // Create preprocessor
 * const preprocessor = makePreprocessorTransformInput(FIELDS_TRANSFORMATION);
 * 
 * // Use in export
 * export const createCareRecipientSchema = z.preprocess(preprocessor, mainCreateCareRecipientSchema);
 * 
 * // Transform data
 * const transformedData = preprocessor({ careRecipientNumber: ' ABC123 ' });
 * // transformedData: { sahCareRecipientId: 'ABC123' }
 */
export const makePreprocessorTransformInput = (fieldsTransformation) => (data = {}) => {
    const transformed = { ...data };
    _.forEach(fieldsTransformation, ({ alias, value: transformValue }, mainField) => {
        if (transformed[mainField] === undefined && transformed[alias] !== undefined) {
            transformed[mainField] = transformed[alias];
            if (transformValue) {
                transformed[mainField] = transformValue(transformed);
            }
            delete transformed[alias];
        }
    });
    return transformed;
};

// For output schema: create new schema by omitting main fields, extending with alias fields using same shape
/**
 * Creates a transformed Zod schema by omitting main fields and extending with alias fields,
 * preserving the shape from the base schema.
 * 
 * @param {Object} fieldsTransformation - Mapping of main fields to their alias and optional transformation.
 * @param {z.ZodObject} baseSchema - The base Zod schema to transform.
 * @returns {z.ZodObject} The transformed Zod schema.
 * 
 * @example
 * // Define FIELDS_TRANSFORMATION
 * const FIELDS_TRANSFORMATION = {
 *     sahCareRecipientId: { 
 *         alias: "careRecipientNumber", 
 *         value: (data) => data?.sahCareRecipientId?.trim() 
 *     }
 * };
 * 
 * // Create transformed schema
 * const transformedSchema = makeTypeTransformedOutputSchema(FIELDS_TRANSFORMATION, mainBaseOutputCareRecipientSchema);
 * 
 * // Use in export with preprocessor
 * export const outputCareRecipientSchema = z.preprocess(
 *     makePreprocessorTransformOutput(FIELDS_TRANSFORMATION),
 *     transformedSchema
 * ).pipe(mainOutputCareRecipientSchema)
 * // transformedSchema now has 'careRecipientNumber' instead of 'sahCareRecipientId' with the same type.
 */
export const makeTypeTransformedOutputSchema = (fieldsTransformation, baseSchema) => {
    const outputOmitFields = _.mapValues(fieldsTransformation, () => true);
    const outputExtendShape = _.transform(
        fieldsTransformation,
        (result, { alias }, mainField) => {
            result[alias] = baseSchema.shape[mainField];
        },
        {}
    );
    return baseSchema.omit(outputOmitFields).extend(outputExtendShape);
};


/**
 * Creates a preprocessor function for transforming output data by mapping main fields to alias fields
 * and applying optional value transformations.
 * 
 * @param {Object} fieldsTransformation - Mapping of main fields to their alias and optional transformation function.
 * @returns {Function} A function that takes output data and returns transformed data.
 * 
 * @example
 * // Define FIELDS_TRANSFORMATION
 * const FIELDS_TRANSFORMATION = {
 *     sahCareRecipientId: { 
 *         alias: "careRecipientNumber", 
 *         value: (data) => data?.sahCareRecipientId?.trim() 
 *     }
 * };
 * 
 * // Create preprocessor
 * const preprocessor = makePreprocessorTransformOutput(FIELDS_TRANSFORMATION);
 * 
 * // Use in export
 * export const outputCareRecipientSchema = z.preprocess(
 *     preprocessor,
 *     makeTypeTransformedOutputSchema(FIELDS_TRANSFORMATION, mainBaseOutputCareRecipientSchema)
 * );
 * 
 * // Transform data
 * const transformedData = preprocessor({ sahCareRecipientId: ' ABC123 ' });
 * // transformedData: { careRecipientNumber: 'ABC123' }
 */
export const makePreprocessorTransformOutput = (fieldsTransformation) => (data = {}) => {
    const transformed = { ...data };
    _.forEach(fieldsTransformation, ({ alias, value: transformValue }, mainField) => {
        if (transformed[mainField] !== undefined) {
            let value = transformed[mainField];
            if (transformValue) {
                value = transformValue(transformed);
            }
            transformed[alias] = value;
            if (alias !== mainField) {
                delete transformed[mainField];
            }
        }
    });
    return transformed;
};