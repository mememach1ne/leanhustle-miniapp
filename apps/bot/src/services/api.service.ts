import axios from 'axios';

import type {
  BusinessSettingsDto,
  CreateManualOrderRequest,
  DeliveryCategoryWeightDto,
  DewuResolvedProduct,
  ManualOrderClientLookupResponse,
  SetActualDeliveryRequest,
  SetActualDutyRequest,
  SetCategoryWeightRequest,
  SettingsAuditLogItemDto,
  StaffOrderDetailsDto,
  StaffOrderListItemDto,
  UpdateBusinessSettingsRequest,
  UpdateOrderStatusRequest,
  UpdateOrderTrackCodeRequest,
} from '@lean-poizon/shared';

import { botEnv } from '../utils/env';

export interface BotActorIdentity {
  telegramId: string;
  username?: string;
}

export interface StaffIdentityResponse {
  id: string;
  role: 'ADMIN' | 'MANAGER';
  telegramId?: string | null;
  username?: string | null;
  isActive: boolean;
}

export class ApiService {
  private readonly http = axios.create({
    baseURL: botEnv.apiUrl,
    timeout: 10_000,
  });

  async getHealth() {
    const response = await this.http.get('/health');
    return response.data;
  }

  async getCurrentStaff(actor: BotActorIdentity): Promise<StaffIdentityResponse> {
    const response = await this.http.get<StaffIdentityResponse>('/staff/me', {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async getStaffSettings(actor: BotActorIdentity): Promise<BusinessSettingsDto> {
    const response = await this.http.get<BusinessSettingsDto>('/staff/settings', {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async updateStaffSettings(
    payload: UpdateBusinessSettingsRequest,
    actor: BotActorIdentity,
  ): Promise<BusinessSettingsDto> {
    const response = await this.http.patch<BusinessSettingsDto>('/staff/settings', payload, {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async getStaffSettingsAudit(actor: BotActorIdentity): Promise<SettingsAuditLogItemDto[]> {
    const response = await this.http.get<SettingsAuditLogItemDto[]>('/staff/settings/audit', {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async getStaffOrder(
    orderId: string,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.get<StaffOrderDetailsDto>(`/staff/orders/${orderId}`, {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async getNewOrders(actor: BotActorIdentity): Promise<StaffOrderListItemDto[]> {
    const response = await this.http.get<StaffOrderListItemDto[]>('/staff/orders/new', {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async getActiveOrders(actor: BotActorIdentity): Promise<StaffOrderListItemDto[]> {
    const response = await this.http.get<StaffOrderListItemDto[]>('/staff/orders/active', {
      headers: this.buildHeaders(actor),
    });

    return response.data;
  }

  async createManualOrder(
    payload: CreateManualOrderRequest,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      '/staff/orders/manual',
      payload,
      {
        headers: this.buildHeaders(actor),
      },
    );

    return response.data;
  }

  async lookupManualOrderClient(
    username: string,
    actor: BotActorIdentity,
  ): Promise<ManualOrderClientLookupResponse> {
    const response = await this.http.get<ManualOrderClientLookupResponse>(
      '/staff/orders/manual/lookup-client',
      {
        headers: this.buildHeaders(actor),
        params: { username },
      },
    );

    return response.data;
  }

  async resolveManualOrderProduct(
    link: string,
    actor: BotActorIdentity,
  ): Promise<DewuResolvedProduct> {
    const response = await this.http.post<DewuResolvedProduct>(
      '/staff/orders/manual/resolve-product',
      { link },
      { headers: this.buildHeaders(actor) },
    );

    return response.data;
  }

  async findOrderByNumber(
    orderNumber: string,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.get<StaffOrderDetailsDto>('/staff/orders/search', {
      headers: this.buildHeaders(actor),
      params: {
        orderNumber,
      },
    });

    return response.data;
  }

  async updateOrderStatus(
    orderId: string,
    payload: UpdateOrderStatusRequest,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/status`,
      payload,
      {
        headers: this.buildHeaders(actor),
      },
    );

    return response.data;
  }

  async setChinaTrack(
    orderId: string,
    payload: { itemId: string; chinaTrackNumber: string },
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/china-track`,
      payload,
      // RAKETA + price engine calls can take a while.
      { headers: this.buildHeaders(actor), timeout: 60_000 },
    );
    return response.data;
  }

  async assignRaketaDelivery(orderId: string, actor: BotActorIdentity): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/raketa-delivery`,
      {},
      { headers: this.buildHeaders(actor), timeout: 60_000 },
    );
    return response.data;
  }

  async setFulfillmentMode(
    orderId: string,
    manual: boolean,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/fulfillment-mode`,
      { manual },
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async updateOrderTrackCode(
    orderId: string,
    payload: UpdateOrderTrackCodeRequest,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/track-code`,
      payload,
      {
        headers: this.buildHeaders(actor),
      },
    );

    return response.data;
  }

  async setActualDelivery(
    orderId: string,
    payload: SetActualDeliveryRequest,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/actual-delivery`,
      payload,
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async markDeliveryPaid(
    orderId: string,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/mark-delivery-paid`,
      {},
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async setActualDuty(
    orderId: string,
    payload: SetActualDutyRequest,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/actual-duty`,
      payload,
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async markDutyPaid(
    orderId: string,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/mark-duty-paid`,
      {},
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async markDelivered(
    orderId: string,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/mark-delivered`,
      {},
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async cancelOrder(
    orderId: string,
    reason: string | undefined,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/cancel`,
      { reason },
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async restoreOrder(
    orderId: string,
    actor: BotActorIdentity,
  ): Promise<StaffOrderDetailsDto> {
    const response = await this.http.post<StaffOrderDetailsDto>(
      `/staff/orders/${orderId}/restore`,
      {},
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async deleteOrder(
    orderId: string,
    actor: BotActorIdentity,
  ): Promise<{ ok: true; orderNumber: string }> {
    const response = await this.http.delete<{ ok: true; orderNumber: string }>(
      `/staff/orders/${orderId}`,
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async listPendingDeliveryCategories(
    actor: BotActorIdentity,
  ): Promise<DeliveryCategoryWeightDto[]> {
    const response = await this.http.get<DeliveryCategoryWeightDto[]>(
      '/staff/delivery-categories/pending',
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async listAllDeliveryCategories(
    actor: BotActorIdentity,
  ): Promise<DeliveryCategoryWeightDto[]> {
    const response = await this.http.get<DeliveryCategoryWeightDto[]>(
      '/staff/delivery-categories',
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async getDeliveryCategory(
    id: string,
    actor: BotActorIdentity,
  ): Promise<DeliveryCategoryWeightDto> {
    const response = await this.http.get<DeliveryCategoryWeightDto>(
      `/staff/delivery-categories/${id}`,
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async setDeliveryCategoryWeight(
    id: string,
    payload: SetCategoryWeightRequest,
    actor: BotActorIdentity,
  ): Promise<DeliveryCategoryWeightDto> {
    const response = await this.http.patch<DeliveryCategoryWeightDto>(
      `/staff/delivery-categories/${id}`,
      payload,
      { headers: this.buildHeaders(actor) },
    );
    return response.data;
  }

  async deleteDeliveryCategory(id: string, actor: BotActorIdentity): Promise<void> {
    await this.http.delete(`/staff/delivery-categories/${id}`, {
      headers: this.buildHeaders(actor),
    });
  }

  /** "Pay by link" order: attach it to this Telegram user. */
  async claimOrder(payload: {
    token: string;
    telegramId: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    languageCode?: string;
  }): Promise<{ orderId: string; orderNumber: string; status: string }> {
    const response = await this.http.post<{ orderId: string; orderNumber: string; status: string }>(
      '/orders-claim',
      payload,
      { headers: { 'x-internal-bot-token': botEnv.internalApiToken } },
    );
    return response.data;
  }

  /** /start menu widget; sent=false → send the old text menu. */
  async sendMenu(payload: {
    telegramId: string;
    chatId: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    languageCode?: string;
  }): Promise<{ sent: boolean; messageId?: number }> {
    const response = await this.http.post<{ sent: boolean; messageId?: number }>('/menu-internal/send', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
      timeout: 20000,
    });
    return response.data;
  }

  /** Poizon links from a client — the api starts / extends the «Расчёт» card. */
  async chatLinks(payload: {
    telegramId: string;
    chatId: string;
    text: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    languageCode?: string;
  }): Promise<{ handled: boolean }> {
    const response = await this.http.post<{ handled: boolean }>('/chat-calc-internal/links', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
      timeout: 30000,
    });
    return response.data;
  }

  /** Test (owner only): a Russian marketplace link — the api looks for the same product on Poizon. */
  async priceMatchLinks(payload: {
    telegramId: string;
    chatId: string;
    text: string;
    photoFileId?: string;
    username?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{ handled: boolean }> {
    const response = await this.http.post<{ handled: boolean }>('/price-match-internal/links', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
      timeout: 30000,
    });
    return response.data;
  }

  /** A query from a live order card — the api refreshes the card and answers it. */
  async calcButton(payload: { chatId: string; messageId: number; data: string }): Promise<{ handled: boolean }> {
    const response = await this.http.post<{ handled: boolean }>('/chat-calc-internal/button', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
      timeout: 30000,
    });
    return response.data;
  }

  async widgetQuery(payload: {
    id: string;
    fromId: string;
    data: string;
    chatId?: string;
    messageId?: number;
    type?: Record<string, unknown>;
  }): Promise<void> {
    await this.http.post('/widgets-internal/query', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
      timeout: 14000,
    });
  }

  /** Referral link t.me/<bot>?start=ref_<code>: ties a NEW user to the referrer. */
  async attachReferral(payload: {
    code: string;
    telegramId: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    languageCode?: string;
  }): Promise<{ attached: boolean }> {
    const response = await this.http.post<{ attached: boolean }>('/referrals-internal/attach', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
    });
    return response.data;
  }

  /** Website login through the bot: vouch for this Telegram user. */
  async confirmBotLogin(payload: {
    token: string;
    telegramId: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    languageCode?: string;
  }): Promise<{ returnUrl: string }> {
    const response = await this.http.post<{ returnUrl: string }>('/auth/bot-login/confirm', payload, {
      headers: { 'x-internal-bot-token': botEnv.internalApiToken },
    });
    return response.data;
  }

  private buildHeaders(actor: BotActorIdentity) {
    return {
      'x-internal-bot-token': botEnv.internalApiToken,
      'x-telegram-id': actor.telegramId,
      ...(actor.username ? { 'x-telegram-username': actor.username } : {}),
    };
  }
}
