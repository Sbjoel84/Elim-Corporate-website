import type { InquiryRequest, PublicOrder } from '../../shared/types';
import { type ErpAdapter, ErpUserError, type ReceiptFile, type ValidatedOrder } from './adapter';
import { LOCAL_CATALOGUE } from './localCatalogue';

/**
 * Saves online orders in the company's Elim-OS database (Supabase), where the
 * Sales Manager and Accounting work on them. Uses only the public key plus a
 * website secret, which together can do nothing but the four web_site_*
 * functions (see Elim-OS supabase/migrations/*_web_orders.sql).
 *
 * Products and prices still come from localCatalogue.ts.
 */
export class SupabaseAdapter implements ErpAdapter {
  readonly name = 'supabase (Elim-OS)';

  constructor(
    private readonly url: string,
    private readonly publishableKey: string,
    private readonly websiteKey: string
  ) {}

  async listProducts() {
    return LOCAL_CATALOGUE;
  }

  createOrder(order: ValidatedOrder) {
    return this.rpc<PublicOrder>('web_site_create_order', { p_order: order });
  }

  findOrder(orderReference: string, phoneNumber: string) {
    return this.rpc<PublicOrder | null>('web_site_find_order', { p_ref: orderReference, p_phone: phoneNumber });
  }

  submitReceipt(orderReference: string, phoneNumber: string, file: ReceiptFile) {
    return this.rpc<PublicOrder | null>('web_site_submit_receipt', {
      p_ref: orderReference,
      p_phone: phoneNumber,
      p_file_name: file.fileName,
      p_mime: file.mimeType,
      p_base64: file.base64,
    });
  }

  createInquiry(inquiry: InquiryRequest) {
    return this.rpc<{ reference: string }>('web_site_create_inquiry', { p_details: inquiry });
  }

  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${this.url.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: this.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: this.websiteKey, ...args }),
      signal: AbortSignal.timeout(20_000),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok) {
      // P0001 = a message the database raised for the customer to read.
      if (body?.code === 'P0001') throw new ErpUserError(body.message);
      throw new Error(`${fn} failed: ${res.status} ${body?.message ?? ''}`);
    }
    return body as T;
  }
}
