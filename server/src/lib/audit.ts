import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { prisma, type Tx } from './prisma';
import { logger } from './logger';

interface AuditInput {
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

/** Records a sensitive admin operation. Pass `tx` to make it part of a DB transaction. */
export async function audit(req: Request, input: AuditInput, tx?: Tx) {
  const client = tx ?? prisma;
  try {
    await client.auditLog.create({
      data: {
        userId: req.user?.id ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        details: (input.details ?? undefined) as Prisma.InputJsonValue | undefined,
        ipAddress: req.ip ?? null,
      },
    });
  } catch (err) {
    if (tx) throw err;
    logger.error({ err }, 'Failed to write audit log');
  }
}
