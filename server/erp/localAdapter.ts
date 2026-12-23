import { promises as fs } from 'fs';
import path from 'path';
import { randomInt } from 'crypto';
import type { InquiryRequest, PublicOrder } from '../../shared/types';
import { type ErpAdapter, type ReceiptFile, type ValidatedOrder, samePhone } from './adapter';
import { LOCAL_CATALOGUE } from './localCatalogue';

// Sample account for development: replace it with the real one in Elim-OS.
const MOCK_BANK = { bankName: 'Sample Bank (demo only)', accountName: 'Elim Table Water Ltd', accountNumber: '0123456789' };

interface StoredInquiry extends InquiryRequest {
  reference: string;
  createdAt: string;
}

/**
 * Stand-in for the real ERP. Keeps orders and enquiries in JSON files on the
 * server (DATA_DIR, default ./data). Good for development and testing.
 *
 * NOT for production: nobody is notified of new orders, and order statuses
 * never change because no one can update them here.
 */
export class LocalAdapter implements ErpAdapter {
  readonly name = 'local (JSON files)';
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly dataDir: string) {}

  async listProducts() {
    return LOCAL_CATALOGUE;
  }

  async createOrder(order: ValidatedOrder): Promise<PublicOrder> {
    return this.serialized(async () => {
      const orders = await this.read<PublicOrder[]>('orders.json', []);
      const year = new Date().getFullYear();
      const prefix = `ELM-WEB-${year}-`;
      const lastNumber = orders
        .filter((o) => o.orderReference.startsWith(prefix))
        .reduce((max, o) => Math.max(max, Number(o.orderReference.slice(prefix.length)) || 0), 0);
      const now = new Date().toISOString();

      const created: PublicOrder = {
        orderReference: `${prefix}${String(lastNumber + 1).padStart(6, '0')}`,
        createdAt: now,
        status: 'NEW',
        statusHistory: [{ status: 'NEW', changedAt: now, notes: 'Booking received from website.' }],
        paymentStatus: 'UNPAID',
        ...order,
      };
      orders.push(created);
      await this.write('orders.json', orders);
      return { ...created, bankAccount: MOCK_BANK };
    });
  }

  async findOrder(orderReference: string, phoneNumber: string) {
    const orders = await this.read<PublicOrder[]>('orders.json', []);
    const ref = orderReference.trim().toUpperCase();
    const found = orders.find((o) => o.orderReference === ref && samePhone(o.customer.phoneNumber, phoneNumber));
    return found ? { ...found, paymentStatus: found.paymentStatus ?? 'UNPAID', bankAccount: MOCK_BANK } : null;
  }

  async submitReceipt(orderReference: string, phoneNumber: string, file: ReceiptFile) {
    return this.serialized(async () => {
      const orders = await this.read<PublicOrder[]>('orders.json', []);
      const ref = orderReference.trim().toUpperCase();
      const order = orders.find((o) => o.orderReference === ref && samePhone(o.customer.phoneNumber, phoneNumber));
      if (!order) return null;
      const dir = path.join(this.dataDir, 'receipts');
      await fs.mkdir(dir, { recursive: true });
      const ext = file.mimeType === 'application/pdf' ? 'pdf' : file.mimeType === 'image/png' ? 'png' : 'jpg';
      await fs.writeFile(path.join(dir, `${order.orderReference}-${Date.now()}.${ext}`), Buffer.from(file.base64, 'base64'));
      order.paymentStatus = 'SUBMITTED';
      order.statusHistory.push({ status: order.status, changedAt: new Date().toISOString(), notes: 'Payment receipt uploaded.' });
      await this.write('orders.json', orders);
      return { ...order, bankAccount: MOCK_BANK };
    });
  }

  async createInquiry(inquiry: InquiryRequest) {
    return this.serialized(async () => {
      const list = await this.read<StoredInquiry[]>('inquiries.json', []);
      const reference = `ELM-ENQ-${Date.now().toString(36).toUpperCase()}${randomInt(100, 999)}`;
      list.push({ ...inquiry, reference, createdAt: new Date().toISOString() });
      await this.write('inquiries.json', list);
      return { reference };
    });
  }

  // --- file helpers -------------------------------------------------------

  /** Runs writes one at a time so two simultaneous orders can't clobber each other. */
  private serialized<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(fn, fn);
    this.writeQueue = run.catch(() => undefined);
    return run;
  }

  private async read<T>(file: string, fallback: T): Promise<T> {
    try {
      return JSON.parse(await fs.readFile(path.join(this.dataDir, file), 'utf8')) as T;
    } catch (err: any) {
      if (err?.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  private async write(file: string, data: unknown) {
    await fs.mkdir(this.dataDir, { recursive: true });
    const target = path.join(this.dataDir, file);
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2));
    await fs.rename(tmp, target);
  }
}
