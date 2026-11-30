import type { z } from 'zod';
import { BadRequestError } from '../errors.js';

/** Parses request input with a zod schema, turning failures into a 400 that names the bad field. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.join('.') || 'request';
  throw new BadRequestError('invalid_request', `${field}: ${issue?.message ?? 'invalid value'}`);
}
