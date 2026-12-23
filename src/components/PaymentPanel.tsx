import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import type { PublicOrder } from '../../shared/types';
import { api, ApiError } from '../lib/api';

export const MAX_BYTES = 4 * 1024 * 1024;

export function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Bank details and receipt upload, on the Track Order screen. */
export const PaymentPanel: React.FC<{
  order: PublicOrder;
  phone: string;
  onUpdated: (order: PublicOrder) => void;
}> = ({ order, phone, onUpdated }) => {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!order.paymentStatus || order.status === 'REJECTED') return null;

  if (order.paymentStatus === 'APPROVED') {
    return (
      <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-semibold">
        Payment confirmed. Thank you.
      </div>
    );
  }

  const upload = async () => {
    if (!file) return setError('Choose your payment receipt first.');
    if (file.size > MAX_BYTES) return setError('The file must be 4 MB or smaller.');
    setBusy(true);
    setError('');
    try {
      onUpdated(await api.uploadReceipt(order.orderReference, phone, file.name, await toBase64(file)));
      setFile(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The upload failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const bank = order.bankAccount;
  return (
    <div className="p-4 rounded-xl border border-[#E1E8F0] bg-[#F5F7FA] space-y-3 text-xs text-[#102A56]">
      <div className="flex flex-wrap justify-between gap-2 font-bold text-sm">
        <span>Payment</span>
        <span>Amount to pay: ₦{order.totalAmount.toLocaleString()}</span>
      </div>

      {bank ? (
        <p>
          Transfer to <strong>{bank.accountName}</strong>, {bank.bankName},{' '}
          <strong className="font-mono">{bank.accountNumber}</strong>. Use {order.orderReference} as the description.
        </p>
      ) : (
        <p>Call our order desk on +234 816 639 9794 for the account to pay into.</p>
      )}
      <p className="text-[#536174]">Full payment is required before delivery.</p>

      {order.paymentStatus === 'SUBMITTED' && (
        <p className="font-semibold text-amber-700">
          We have your receipt and are checking it. You can upload another if you sent the wrong one.
        </p>
      )}
      {order.paymentStatus === 'REJECTED' && (
        <p className="font-semibold text-rose-700">Your receipt was not accepted: {order.paymentNote}</p>
      )}

      <label className="flex items-center justify-between gap-3 w-full px-3 py-2.5 bg-white border border-dashed border-[#2563D9] rounded-lg cursor-pointer hover:bg-[#EAF4FF]">
        <span className="font-semibold text-[#2563D9]">Step 1: Choose your receipt (JPG, PNG or PDF)</span>
        <span className="text-[#536174] truncate max-w-[45%]">{file ? file.name : 'No file chosen'}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          aria-label="Payment receipt"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError('');
          }}
          className="sr-only"
        />
      </label>
      <button
        type="button"
        onClick={upload}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 py-2.5 bg-[#2563D9] hover:bg-[#1D4ED8] disabled:opacity-50 text-white font-semibold rounded-lg cursor-pointer"
      >
        <Upload className="w-4 h-4" />
        {busy ? 'Uploading...' : 'Step 2: Upload payment receipt'}
      </button>
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
    </div>
  );
};
