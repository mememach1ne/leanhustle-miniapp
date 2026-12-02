import { ORDER_NUMBER_PREFIX, ORDER_NUMBER_SEPARATOR, ORDER_NUMBER_START } from '@lean-poizon/shared';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** «LH-1078», «LH-1079»… Old L0XX / LP0XX orders keep their numbers. */
@Injectable()
export class OrderNumberService {
  async generate(prisma: Prisma.TransactionClient): Promise<string> {
    const prefix = ORDER_NUMBER_PREFIX.REGULAR;

    const sequence = await prisma.orderSequence.upsert({
      where: { prefix },
      update: {
        lastValue: {
          increment: 1,
        },
      },
      create: {
        prefix,
        lastValue: ORDER_NUMBER_START,
      },
    });

    return `${prefix}${ORDER_NUMBER_SEPARATOR}${sequence.lastValue}`;
  }
}
