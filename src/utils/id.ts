import { v4 as uuidv4 } from 'uuid';
import type { ISODateString } from '../types/schema';

export function createId(): string {
  return uuidv4();
}

export function nowIso(): ISODateString {
  return new Date().toISOString();
}
