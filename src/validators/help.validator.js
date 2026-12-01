import { z } from 'zod';

export const helpRequestSchema = z.object({
  name: z.string({ required_error: 'Name is required.' })
    .trim()
    .min(2, { message: 'Name must be at least 2 characters.' })
    .max(100, { message: 'Name cannot exceed 100 characters.' }),
  email: z.string({ required_error: 'Email is required.' })
    .trim()
    .email({ message: 'Please enter a valid email address.' })
    .toLowerCase(),
  phoneNumber: z.string({ required_error: 'Phone Number is required.' })
    .trim()
    .min(7, { message: 'Phone number must be at least 7 characters.' })
    .max(20, { message: 'Phone number cannot exceed 20 characters.' }),
  concern: z.string({ required_error: 'Concern is required.' })
    .trim()
    .min(10, { message: 'Concern must be at least 10 characters long.' })
    .max(2000, { message: 'Concern cannot exceed 2000 characters.' })
}).strict();

export const helpLookupSchema = z.object({
  referenceId: z.string({ required_error: 'Reference ID is required.' }).trim().min(1, { message: 'Reference ID cannot be empty.' }),
  email: z.string({ required_error: 'Email is required.' })
    .trim()
    .email({ message: 'Please enter a valid email address.' })
    .toLowerCase()
}).strict();

export const adminResponseSchema = z.object({
  response: z.string({ required_error: 'Response is required.' })
    .trim()
    .min(1, { message: 'Response cannot be empty.' })
    .max(2000, { message: 'Response cannot exceed 2000 characters.' }),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'], {
    errorMap: () => ({ message: 'Please select a valid help request status.' })
  })
}).strict();

export const myRequestsQuerySchema = z.object({
  status: z.string()
    .trim()
    .transform((val) => val.toUpperCase())
    .pipe(z.enum(['ALL', 'RECEIVED', 'IN_PROGRESS', 'RESOLVED'], {
      errorMap: () => ({ message: 'Status must be one of ALL, RECEIVED, IN_PROGRESS, or RESOLVED.' })
    }))
    .optional()
    .default('ALL'),
  search: z.string()
    .trim()
    .max(30, { message: 'Search query cannot exceed 30 characters.' })
    .optional()
    .transform((val) => (val ? val.toUpperCase() : undefined)),
  page: z.coerce.number()
    .int({ message: 'Page must be an integer.' })
    .min(1, { message: 'Page must be at least 1.' })
    .default(1),
  limit: z.coerce.number()
    .int({ message: 'Limit must be an integer.' })
    .min(1, { message: 'Limit must be at least 1.' })
    .default(10)
    .transform((val) => Math.min(val, 50))
});

export const myRequestReferenceParamSchema = z.object({
  referenceId: z.string({ required_error: 'Reference ID is required.' })
    .trim()
    .transform((val) => val.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9-]{4,30}$/, {
      message: 'Reference ID must be 4-30 characters using only letters, numbers, and hyphens.'
    }))
});
