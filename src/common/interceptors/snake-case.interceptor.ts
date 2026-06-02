import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Recursively converts all object keys from camelCase to snake_case so that
 * the frontend (which was previously talking directly to PostgreSQL via
 * Supabase) continues to receive snake_case field names.
 */
function toSnakeCase(str: string): string {
  return str.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

interface HasToNumber {
  toNumber(): number;
}

function isPrismaDecimal(val: object): val is HasToNumber {
  return (
    'toNumber' in val && typeof (val as HasToNumber).toNumber === 'function'
  );
}

function transformKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(transformKeys);
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    // Prisma Decimal objects expose a .toNumber() method
    if (isPrismaDecimal(value)) {
      return value.toNumber();
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[toSnakeCase(k)] = transformKeys(v);
    }
    return out;
  }
  return value;
}

@Injectable()
export class SnakeCaseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(transformKeys));
  }
}
