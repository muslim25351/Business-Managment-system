import jsPDF from 'jspdf';
import { dateTime, money, PAYMENT_LABELS } from '@/lib/format';
import type { Sale, Settings } from '@/lib/types';
import { cn } from '@/lib/utils';

/** On-screen / printable 80mm receipt. Wrap in `.print-area` for printing. */
export function Receipt({ sale, settings, className }: { sale: Sale; settings: Settings | null; className?: string }) {
  return (
    <div className={cn('print-area mx-auto w-full max-w-[340px] bg-white p-5 font-mono text-[12px] leading-relaxed text-black', className)}>
      <div className="text-center">
        <p className="text-base font-bold">{settings?.shopName}</p>
        {settings?.address && <p>{settings.address}</p>}
        {(settings?.phone || settings?.email) && <p>{[settings?.phone, settings?.email].filter(Boolean).join(' · ')}</p>}
        {settings?.taxId && <p>Tax ID: {settings.taxId}</p>}
      </div>
      <div className="my-2 border-t border-dashed border-black" />
      <div className="flex justify-between">
        <span>Receipt</span>
        <span className="font-bold">{sale.receiptNo}</span>
      </div>
      <div className="flex justify-between">
        <span>Date</span>
        <span>{dateTime(sale.createdAt)}</span>
      </div>
      <div className="flex justify-between">
        <span>Salesperson</span>
        <span>{sale.salesperson.name}</span>
      </div>
      {sale.customerName && (
        <div className="flex justify-between">
          <span>Customer</span>
          <span>{sale.customerName}</span>
        </div>
      )}
      <div className="my-2 border-t border-dashed border-black" />
      {sale.items.map((i) => (
        <div key={i.id} className="mb-1">
          <div>{i.productName}</div>
          <div className="flex justify-between">
            <span>
              {i.quantity} x {money(i.unitPrice)}
            </span>
            <span>{money(i.lineTotal)}</span>
          </div>
        </div>
      ))}
      <div className="my-2 border-t border-dashed border-black" />
      <div className="flex justify-between">
        <span>Subtotal</span>
        <span>{money(sale.subtotal)}</span>
      </div>
      {Number(sale.discountAmount) > 0 && (
        <div className="flex justify-between">
          <span>Discount</span>
          <span>-{money(sale.discountAmount)}</span>
        </div>
      )}
      <div className="flex justify-between text-sm font-bold">
        <span>GRAND TOTAL</span>
        <span>{money(sale.totalAmount)}</span>
      </div>
      <div className="flex justify-between">
        <span>Payment</span>
        <span>{sale.paymentMethod ? PAYMENT_LABELS[sale.paymentMethod] : '—'}</span>
      </div>
      {sale.payments[0]?.reference && (
        <div className="flex justify-between">
          <span>Ref</span>
          <span>{sale.payments[0].reference}</span>
        </div>
      )}
      {sale.status === 'REFUNDED' && <p className="mt-2 text-center font-bold">*** REFUNDED ***</p>}
      <div className="my-2 border-t border-dashed border-black" />
      <p className="text-center">{settings?.receiptFooter ?? 'Thank you for shopping with us!'}</p>
    </div>
  );
}

/** Generates an 80mm-wide PDF receipt. */
export function downloadReceiptPdf(sale: Sale, settings: Settings | null) {
  const width = 80;
  const lineH = 4.2;
  const estLines = 22 + sale.items.length * 2 + (settings?.address ? 1 : 0);
  const doc = new jsPDF({ unit: 'mm', format: [width, Math.max(110, estLines * lineH + 20)] });
  const L = 5;
  const R = width - 5;
  let y = 8;
  const center = (t: string, bold = false, size = 9) => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    for (const line of doc.splitTextToSize(t, width - 10) as string[]) {
      doc.text(line, width / 2, y, { align: 'center' });
      y += lineH;
    }
  };
  const row = (a: string, b: string, bold = false) => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 8.5);
    doc.text(a, L, y);
    doc.text(b, R, y, { align: 'right' });
    y += lineH;
  };
  const rule = () => {
    doc.setLineDashPattern([1, 1], 0);
    doc.line(L, y - 2, R, y - 2);
    y += 2;
  };

  center(settings?.shopName ?? 'Receipt', true, 12);
  if (settings?.address) center(settings.address);
  if (settings?.phone || settings?.email) center([settings?.phone, settings?.email].filter(Boolean).join(' · '));
  if (settings?.taxId) center(`Tax ID: ${settings.taxId}`);
  rule();
  row('Receipt', sale.receiptNo);
  row('Date', dateTime(sale.createdAt));
  row('Salesperson', sale.salesperson.name);
  if (sale.customerName) row('Customer', sale.customerName);
  rule();
  for (const i of sale.items) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    for (const line of doc.splitTextToSize(i.productName, width - 10) as string[]) {
      doc.text(line, L, y);
      y += lineH;
    }
    row(`  ${i.quantity} x ${money(i.unitPrice)}`, money(i.lineTotal));
  }
  rule();
  row('Subtotal', money(sale.subtotal));
  if (Number(sale.discountAmount) > 0) row('Discount', `-${money(sale.discountAmount)}`);
  row('TOTAL', money(sale.totalAmount), true);
  row('Payment', sale.paymentMethod ? PAYMENT_LABELS[sale.paymentMethod] : '-');
  if (sale.status === 'REFUNDED') center('*** REFUNDED ***', true);
  rule();
  center(settings?.receiptFooter ?? 'Thank you for shopping with us!');
  doc.save(`${sale.receiptNo}.pdf`);
}
