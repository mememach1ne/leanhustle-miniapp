import type { MiddlewareFn } from 'telegraf';

import { ApiService } from '../services/api.service';
import type { BotContext } from '../types/bot-context';
import { logger } from '../utils/logger';

const apiService = new ApiService();

interface WidgetQueryUpdate {
  widget_query?: {
    id: string;
    from: { id: number };
    data: string;
    chat?: { id: number };
    message_id?: number;
    /** WidgetQueryType: plain data, wallet card, sent transaction. */
    type?: Record<string, unknown>;
  };
}

/**
 * Queries from the live order card (Telegram chat widget, Bot API 10.4).
 * Telegraf doesn't know this update type yet, so it's read from the raw
 * update and handed to the api, which refreshes the card and answers.
 */
export const widgetQueryMiddleware: MiddlewareFn<BotContext> = async (ctx, next) => {
  // Buttons of the text «Расчёт» (sent instead of the widget when Telegram refuses widgets).
  const callback = ctx.callbackQuery;
  if (callback && 'data' in callback && callback.data.startsWith('cc:') && callback.message) {
    await ctx.answerCbQuery().catch(() => undefined);
    try {
      await apiService.calcButton({
        chatId: String(callback.message.chat.id),
        messageId: callback.message.message_id,
        data: callback.data.slice(3),
      });
    } catch (error) {
      logger.warn('Calc button forwarding failed', { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  const query = (ctx.update as WidgetQueryUpdate).widget_query;
  if (!query) {
    await next();
    return;
  }
  logger.info('Widget query', { from: query.from.id, data: query.data, messageId: query.message_id });
  try {
    await apiService.widgetQuery({
      id: query.id,
      fromId: String(query.from.id),
      data: query.data,
      chatId: query.chat ? String(query.chat.id) : undefined,
      messageId: query.message_id,
      type: query.type,
    });
  } catch (error) {
    logger.warn('Widget query forwarding failed', { error: error instanceof Error ? error.message : String(error) });
  }
};
