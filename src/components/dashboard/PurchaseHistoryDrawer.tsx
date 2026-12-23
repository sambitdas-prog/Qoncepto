"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Printer,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import {
  getStudentBillingHistoryAction,
  type PaymentReceiptRecord,
  type PurchasedBatchRecord,
} from "@/app/app/billing-actions";
import { useOptionalStudentProfile } from "@/components/profile/StudentProfileContext";
import { escapeHtml } from "@/lib/security/crypto-edge";

type BillingTab = "batches" | "payments";
type PaymentFilter = "paid" | "all";

export interface PurchaseHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "Lifetime";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d
    .toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function formatSemesters(sems: number[]): string {
  if (sems.length === 0) return "Course";
  return sems.map((s) => `SEM-${String(s).padStart(2, "0")}`).join(" + ");
}

function formatValidity(months: number): string {
  return `${months} ${months === 1 ? "Month" : "Months"}`;
}

function getDaysRemaining(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

function openPrintableReceipt(
  payment: PaymentReceiptRecord,
  student: { name: string; email: string }
) {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const safeTitle = escapeHtml(payment.courseTitle);
  const safeOrderId = escapeHtml(payment.merchantOrderId);
  const safePaymentId = escapeHtml(payment.providerPaymentId || "—");
  const safeStudentName = escapeHtml(student.name || "Qoncepto Student");
  const safeStudentEmail = escapeHtml(student.email || "—");
  const safeScope = escapeHtml(
    `${formatSemesters(payment.semesterNumbers)} · ${payment.departmentCode || "Common"}`
  );
  const safeValidity = escapeHtml(formatValidity(payment.validityMonths));
  const safePaidOn = escapeHtml(
    formatDateTime(payment.paidAt || payment.createdAt)
  );
  const safeAmount = escapeHtml(formatInr(payment.amountInr));
  const safeMethod = escapeHtml(payment.paymentMethod || "Online Payment");
  const safeGateway = escapeHtml(payment.provider || "Cashfree");
  const safeLogoUrl = escapeHtml(`${window.location.origin}/logo-96.webp`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Qoncepto Receipt · ${safeOrderId}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body { margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      padding: 28px 16px;
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #0F172A;
      background: #F8FAFC;
      display: flex;
      align-items: center;
      justify-content: center;
      -webkit-font-smoothing: antialiased;
    }
    .receipt {
      width: 100%;
      max-width: 480px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 14px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.08);
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .top-accent {
      height: 3.5px;
      background: linear-gradient(90deg, #5B4DFF 0%, #7C6FFF 62%, #10B981 100%);
    }
    /* A. Header */
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 18px 24px;
      border-bottom: 1px solid #E2E8F0;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 9px;
    }
    .brand-logo {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      object-fit: contain;
      display: block;
      flex-shrink: 0;
    }
    .brand-name {
      font-size: 15px;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: #0F172A;
      line-height: 1;
    }
    .receipt-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      border-radius: 6px;
      background: #EEF2FF;
      border: 1px solid #C7D2FE;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: #4636E3;
      line-height: 1.3;
    }
    /* B. Payment Confirmation */
    .confirmation {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 18px 24px;
      background: #F0FDF7;
      border-bottom: 1px solid #DCFCE7;
    }
    .check-badge {
      width: 34px;
      height: 34px;
      border-radius: 999px;
      background: #10B981;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .confirm-title {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #064E3B;
      line-height: 1.25;
    }
    .confirm-sub {
      margin: 2px 0 0;
      font-size: 12.5px;
      font-weight: 500;
      color: #475569;
      line-height: 1.4;
    }
    /* C & D. Key-Value Sections */
    .section {
      padding: 18px 24px;
    }
    .section + .section {
      border-top: 1px solid #E2E8F0;
    }
    .section-label {
      margin: 0 0 12px;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #94A3B8;
    }
    .rows {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      font-size: 12.5px;
      line-height: 1.45;
    }
    .label {
      color: #64748B;
      font-weight: 500;
      flex-shrink: 0;
    }
    .value {
      color: #0F172A;
      font-weight: 600;
      text-align: right;
      word-break: break-word;
    }
    .mono {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
    .sub-email {
      display: block;
      margin-top: 1px;
      font-size: 11.5px;
      font-weight: 400;
      color: #64748B;
      word-break: break-all;
    }
    .curriculum-val {
      color: #4636E3;
      font-weight: 600;
    }
    .amount-row {
      margin-top: 6px;
      padding: 11px 14px;
      border-radius: 10px;
      background: #FAF8FF;
      border: 1px solid #E0E7FF;
      align-items: center;
    }
    .amount-label {
      font-size: 12.5px;
      font-weight: 600;
      color: #334155;
    }
    .amount-value {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #0F172A;
      font-variant-numeric: tabular-nums;
    }
    /* E. Payment Method Block */
    .payment-box {
      padding: 14px 16px;
      border-radius: 10px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
    }
    .payment-box .rows {
      gap: 8px;
    }
    .status-verified {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: #047857;
      font-weight: 600;
      font-size: 12px;
    }
    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #10B981;
      flex-shrink: 0;
    }
    /* F. Footer */
    .footer {
      padding: 14px 24px;
      border-top: 1px solid #E2E8F0;
      background: #F8FAFC;
      text-align: center;
      font-size: 11px;
      font-weight: 500;
      color: #64748B;
      line-height: 1.5;
    }
    @media (max-width: 480px) {
      body { padding: 14px 10px; }
      .header, .confirmation, .section, .footer { padding-left: 18px; padding-right: 18px; }
      .row { font-size: 12px; }
      .mono { font-size: 11px; }
    }
    @media print {
      body {
        min-height: auto;
        padding: 0;
        background: #FFFFFF !important;
      }
      .receipt {
        box-shadow: none;
        margin: 0 auto;
      }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="top-accent" aria-hidden="true"></div>
    <!-- A. Header -->
    <div class="header">
      <div class="brand">
        <img src="${safeLogoUrl}" alt="Qoncepto" class="brand-logo" />
        <span class="brand-name">Qoncepto</span>
      </div>
      <span class="receipt-badge">Receipt</span>
    </div>

    <!-- B. Payment Confirmation -->
    <div class="confirmation">
      <div class="check-badge" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M3.5 8.2L6.6 11.2L12.5 5.2" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
      <div>
        <h1 class="confirm-title">Payment Confirmed</h1>
        <p class="confirm-sub">Thank you! Your course access is now active.</p>
      </div>
    </div>

    <!-- C. Transaction Information -->
    <div class="section">
      <p class="section-label">Transaction Information</p>
      <div class="rows">
        <div class="row">
          <span class="label">Order ID</span>
          <span class="value mono">${safeOrderId}</span>
        </div>
        <div class="row">
          <span class="label">Payment ID</span>
          <span class="value mono">${safePaymentId}</span>
        </div>
        <div class="row">
          <span class="label">Date &amp; Time</span>
          <span class="value mono">${safePaidOn}</span>
        </div>
        <div class="row">
          <span class="label">Billed To</span>
          <span class="value">${safeStudentName}<span class="sub-email">${safeStudentEmail}</span></span>
        </div>
      </div>
    </div>

    <!-- D. Purchase Details -->
    <div class="section">
      <p class="section-label">Purchase Details</p>
      <div class="rows">
        <div class="row">
          <span class="label">Course</span>
          <span class="value">${safeTitle}</span>
        </div>
        <div class="row">
          <span class="label">Curriculum</span>
          <span class="value mono curriculum-val">${safeScope}</span>
        </div>
        <div class="row">
          <span class="label">Validity</span>
          <span class="value">${safeValidity}</span>
        </div>
        <div class="row amount-row">
          <span class="amount-label">Payment Amount</span>
          <span class="amount-value">${safeAmount}</span>
        </div>
      </div>
    </div>

    <!-- E. Payment Method -->
    <div class="section">
      <div class="payment-box">
        <div class="rows">
          <div class="row">
            <span class="label">Payment Method</span>
            <span class="value">${safeMethod}</span>
          </div>
          <div class="row">
            <span class="label">Payment Gateway</span>
            <span class="value">${safeGateway}</span>
          </div>
          <div class="row">
            <span class="label">Payment Status</span>
            <span class="status-verified">
              <span class="status-dot" aria-hidden="true"></span>
              <span>Verified</span>
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- F. Footer -->
    <div class="footer">
      Computer-generated official receipt from Qoncepto · qoncepto.com
    </div>
  </div>
</body>
</html>`;

  // Direct hidden-iframe print: lands immediately on the browser's Print / Save as PDF dialog
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  iframe.setAttribute("aria-hidden", "true");

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    iframe.remove();
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win || !doc) {
      cleanup();
      return;
    }

    const waitForFonts = doc.fonts?.ready
      ? Promise.race([
          doc.fonts.ready,
          new Promise<void>((r) => window.setTimeout(r, 700)),
        ])
      : Promise.resolve();

    const imgs = Array.from(doc.images);
    const waitForImages = Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : Promise.race([
              new Promise<void>((r) => {
                img.addEventListener("load", () => r(), { once: true });
                img.addEventListener("error", () => r(), { once: true });
              }),
              new Promise<void>((r) => window.setTimeout(r, 600)),
            ])
      )
    );

    void Promise.all([waitForFonts, waitForImages]).then(() => {
      win.addEventListener("afterprint", cleanup, { once: true });
      window.setTimeout(cleanup, 60_000);
      window.requestAnimationFrame(() => {
        win.focus();
        win.print();
      });
    });
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}

const PAYMENT_STATUS_META: Record<
  PaymentReceiptRecord["status"],
  { label: string; cls: string }
> = {
  paid: {
    label: "Paid",
    cls: "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300",
  },
  created: {
    label: "Incomplete",
    cls: "bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300",
  },
  failed: {
    label: "Failed",
    cls: "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300",
  },
  expired: {
    label: "Expired",
    cls: "bg-slate-100 dark:bg-white/[0.06] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400",
  },
  cancelled: {
    label: "Cancelled",
    cls: "bg-slate-100 dark:bg-white/[0.06] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400",
  },
};

function CopyableIdRow({
  label,
  value,
  copiedKey,
  onCopy,
}: {
  label: string;
  value: string;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const key = `${label}:${value}`;
  const isCopied = copiedKey === key;

  return (
    <div className="flex items-center justify-between gap-2.5 text-[11px]">
      <span className="text-[#64748B] dark:text-slate-400 shrink-0">
        {label}
      </span>
      <button
        type="button"
        onClick={() => onCopy(key, value)}
        title={`Copy ${label}`}
        className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 -mr-1.5 font-mono text-[10.5px] font-semibold text-[#171B2A] dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-white/[0.06] hover:text-[#5B4DFF] dark:hover:text-[#A5B4FC] active:scale-[0.98] transition-all cursor-pointer min-w-0 focus:outline-none focus-visible:underline"
      >
        <span className="truncate max-w-[175px] sm:max-w-[220px]">{value}</span>
        {isCopied ? (
          <Check className="h-3 w-3 text-emerald-500 shrink-0" />
        ) : (
          <Copy className="h-3 w-3 text-slate-400 shrink-0" />
        )}
      </button>
    </div>
  );
}

export function PurchaseHistoryDrawer({
  open,
  onClose,
}: PurchaseHistoryDrawerProps) {
  const profile = useOptionalStudentProfile();
  const [activeTab, setActiveTab] = useState<BillingTab>("batches");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("paid");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batches, setBatches] = useState<PurchasedBatchRecord[]>([]);
  const [payments, setPayments] = useState<PaymentReceiptRecord[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const loadHistory = async () => {
      setLoading(true);
      setError(null);
      const res = await getStudentBillingHistoryAction();
      if (cancelled) return;
      if (!res.ok) {
        setError(res.error);
      } else {
        setBatches(res.batches);
        setPayments(res.payments);
        // Default to Paid receipts when any exist; show All if only failed/incomplete attempts exist
        const hasPaid = res.payments.some((p) => p.status === "paid");
        setPaymentFilter(hasPaid ? "paid" : "all");
      }
      setLoading(false);
    };

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [open, reloadTick]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const paidPaymentsCount = useMemo(
    () => payments.filter((p) => p.status === "paid").length,
    [payments]
  );

  const visiblePayments = useMemo(
    () =>
      paymentFilter === "paid"
        ? payments.filter((p) => p.status === "paid")
        : payments,
    [payments, paymentFilter]
  );

  const handleCopy = (key: string, value: string) => {
    try {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard permission restrictions
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="billing-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
        >
          <motion.aside
            key="billing-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Billing and Purchases"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 340, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[100dvh] sm:h-full w-full sm:max-w-md flex-col bg-[#F8FAFC] dark:bg-[#0C1014] sm:bg-white sm:dark:bg-[#11151C] sm:border-l border-[#E2E8F0] dark:border-white/10 shadow-2xl"
          >
            {/* Header — Native Mobile Top Bar (< sm) + Desktop Drawer Header (sm+) */}
            <div className="flex items-center justify-between gap-2.5 px-3.5 pt-3 pb-2 sm:px-5 sm:pt-3.5 sm:pb-2 bg-white dark:bg-[#0C1014] sm:dark:bg-[#11151C] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Back to settings"
                  className="sm:hidden inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#F8FAFC] dark:bg-[#11151C] border border-[#E2E8F0] dark:border-white/[0.08] text-[#171B2A] dark:text-slate-200 active:scale-95 transition-transform shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <div className="hidden sm:flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#EEF2FF] dark:bg-[#5B4DFF]/20 text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0">
                  <ReceiptText className="h-4 w-4" />
                </div>

                <div className="min-w-0">
                  <h2 className="text-[15.5px] sm:text-[15px] font-extrabold tracking-[-0.02em] text-[#171B2A] dark:text-slate-100 leading-tight truncate">
                    Billing &amp; Purchases
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setReloadTick((t) => t + 1)}
                  aria-label="Refresh billing history"
                  title="Refresh"
                  className="h-8 w-8 rounded-[10px] sm:rounded-full bg-[#F8FAFC] sm:bg-slate-100 dark:bg-[#11151C] sm:dark:bg-white/[0.07] border border-[#E2E8F0] sm:border-transparent dark:border-white/[0.08] sm:dark:border-transparent hover:bg-slate-100 sm:hover:bg-slate-200 dark:hover:bg-white/15 flex items-center justify-center text-[#64748B] dark:text-slate-300 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close billing drawer"
                  className="hidden sm:flex h-8 w-8 rounded-full bg-slate-100 dark:bg-white/[0.07] hover:bg-slate-200 dark:hover:bg-white/15 items-center justify-center text-[#64748B] dark:text-slate-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Sub-Tabs: My Batches | Transactions */}
            <div className="px-3.5 pt-0.5 pb-2.5 sm:px-5 sm:pt-1 sm:pb-2.5 bg-white dark:bg-[#0C1014] sm:dark:bg-[#11151C] border-b border-[#E2E8F0]/80 dark:border-white/[0.07] shrink-0">
              <div className="grid grid-cols-2 gap-0.5 rounded-[10px] bg-[#F1F5F9]/90 sm:bg-[#F8FAFC] dark:bg-[#11151C] sm:dark:bg-[#161C26] border border-[#E2E8F0]/70 dark:border-white/[0.07] p-0.5">
                {(
                  [
                    {
                      id: "batches" as const,
                      label: `My Batches (${batches.length})`,
                    },
                    {
                      id: "payments" as const,
                      label: `Transactions (${
                        paidPaymentsCount > 0 ? paidPaymentsCount : payments.length
                      })`,
                    },
                  ] as const
                ).map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative rounded-[8px] px-2.5 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer focus:outline-none ${
                        isActive
                          ? "text-[#171B2A] dark:text-white"
                          : "text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="billing-drawer-active-tab"
                          transition={{
                            type: "spring",
                            stiffness: 380,
                            damping: 30,
                          }}
                          className="absolute inset-0 rounded-[8px] bg-white dark:bg-[#1D2533] border border-[#E2E8F0]/80 dark:border-white/[0.1] shadow-[0_1px_3px_rgba(15,23,42,0.07)]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3.5 sm:px-5 sm:py-4 space-y-3">
              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-[#64748B] dark:text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin text-[#5B4DFF]" />
                  <p className="text-xs font-medium">
                    Loading your billing records...
                  </p>
                </div>
              ) : error ? (
                <div className="rounded-[14px] border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-center">
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {error}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReloadTick((t) => t + 1)}
                    className="mt-2.5 text-xs font-bold text-[#5B4DFF] dark:text-[#A5B4FC] hover:underline cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              ) : activeTab === "batches" ? (
                batches.length === 0 ? (
                  <div className="py-14 px-4 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#EEF2FF] dark:bg-[#5B4DFF]/15 text-[#5B4DFF] dark:text-[#A5B4FC]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-sm font-bold text-[#171B2A] dark:text-slate-100">
                      No purchased batches yet
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
                      When you purchase a semester or full-year course, your
                      active access pass and expiry date will appear here.
                    </p>
                    <Link
                      href="/app/dashboard?tab=explore"
                      onClick={onClose}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#5B4DFF] hover:bg-[#4636E3] px-4 py-2 text-xs font-bold text-white transition-colors"
                    >
                      <span>Explore Courses</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  batches.map((batch) => {
                    const daysLeft = batch.isCurrentlyActive
                      ? getDaysRemaining(batch.expiresAt)
                      : null;
                    return (
                      <div
                        key={batch.id}
                        className="rounded-[18px] sm:rounded-[16px] border border-[#E2E8F0]/90 dark:border-white/[0.08] bg-white sm:bg-[#F8FAFC] dark:bg-[#11151C] sm:dark:bg-[#161C26] p-4 sm:p-3.5 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] sm:shadow-none space-y-3 sm:space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <h3 className="text-[14.5px] sm:text-[14px] font-extrabold sm:font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-snug">
                              {batch.courseTitle}
                            </h3>
                            <p className="mt-1 font-mono text-[10.5px] font-semibold text-[#5B4DFF] dark:text-[#A5B4FC]">
                              {formatSemesters(batch.semesterNumbers)}
                              <span className="mx-1.5 text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                              <span className="text-[#64748B] dark:text-slate-400">
                                {batch.departmentCode || "Common"}
                              </span>
                            </p>
                          </div>

                          {batch.status === "active" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/90 dark:border-emerald-500/30 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Active</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-white/[0.07] border border-slate-200 dark:border-white/10 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-600 dark:text-slate-400 shrink-0 capitalize">
                              <XCircle className="h-3 w-3" />
                              <span>{batch.status}</span>
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-[12px] sm:rounded-none bg-[#F8FAFC] sm:bg-transparent dark:bg-[#0C1014] sm:dark:bg-transparent p-2.5 sm:p-0 sm:pt-2 sm:border-t border-[#E2E8F0]/80 dark:border-white/[0.06] text-[11px]">
                          <div>
                            <span className="flex items-center gap-1 text-[10.5px] text-[#64748B] dark:text-slate-400">
                              <Calendar className="h-3 w-3" />
                              <span>Activated</span>
                            </span>
                            <p className="mt-0.5 font-mono text-[11.5px] sm:text-[11px] font-semibold text-[#171B2A] dark:text-slate-200 tabular-nums">
                              {formatDateShort(batch.startsAt)}
                            </p>
                          </div>
                          <div>
                            <span className="flex items-center gap-1 text-[10.5px] text-[#64748B] dark:text-slate-400">
                              <Clock className="h-3 w-3" />
                              <span>Valid Until</span>
                            </span>
                            <p className="mt-0.5 font-mono text-[11.5px] sm:text-[11px] font-semibold text-[#171B2A] dark:text-slate-200 tabular-nums flex flex-wrap items-baseline gap-x-1">
                              <span>{formatDateShort(batch.expiresAt)}</span>
                              {daysLeft !== null && (
                                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  ({daysLeft}d left)
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        {batch.isCurrentlyActive && (
                          <div className="pt-2.5 sm:pt-2 border-t border-dashed sm:border-solid border-[#E2E8F0] dark:border-white/[0.07] flex items-center justify-end">
                            <Link
                              href="/app/dashboard?tab=courses"
                              onClick={onClose}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-[11px] sm:rounded-none bg-[#EEF2FF]/70 sm:bg-transparent dark:bg-[#5B4DFF]/15 sm:dark:bg-transparent py-2 sm:py-0 text-[12px] sm:text-[11.5px] font-bold text-[#5B4DFF] dark:text-[#A5B4FC] hover:underline"
                            >
                              <span>Open in My Courses</span>
                              <ArrowRight className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    );
                  })
                )
              ) : payments.length === 0 ? (
                <div className="py-14 px-4 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[14px] bg-slate-100 dark:bg-white/[0.07] text-[#64748B] dark:text-slate-400">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-[#171B2A] dark:text-slate-100">
                    No payment transactions yet
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
                    Completed Cashfree receipts and checkout attempts will be
                    listed here with Order and Payment IDs.
                  </p>
                </div>
              ) : (
                <>
                  {/* Paid vs All Attempts Filter Bar */}
                  {payments.length > paidPaymentsCount && (
                    <div className="flex items-center gap-1.5 pb-0.5">
                      <button
                        type="button"
                        onClick={() => setPaymentFilter("paid")}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40 ${
                          paymentFilter === "paid"
                            ? "bg-emerald-50 border border-emerald-300/90 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-400/40 dark:text-emerald-200"
                            : "bg-white sm:bg-[#F8FAFC] dark:bg-[#11151C] sm:dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] text-[#64748B] dark:text-slate-300"
                        }`}
                      >
                        Paid Receipts ({paidPaymentsCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentFilter("all")}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40 ${
                          paymentFilter === "all"
                            ? "bg-[#FFFBEB] border border-amber-300/90 text-amber-900 dark:bg-amber-500/15 dark:border-amber-400/40 dark:text-amber-200"
                            : "bg-white sm:bg-[#F8FAFC] dark:bg-[#11151C] sm:dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] text-[#64748B] dark:text-slate-300"
                        }`}
                      >
                        All Attempts ({payments.length})
                      </button>
                    </div>
                  )}

                  {visiblePayments.length === 0 ? (
                    <div className="py-10 px-4 text-center">
                      <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                        No completed payments yet. Switch to{" "}
                        <button
                          type="button"
                          onClick={() => setPaymentFilter("all")}
                          className="font-bold text-[#5B4DFF] dark:text-[#A5B4FC] hover:underline cursor-pointer"
                        >
                          All Attempts ({payments.length})
                        </button>{" "}
                        to inspect incomplete or failed checkouts.
                      </p>
                    </div>
                  ) : (
                    visiblePayments.map((payment) => {
                      const statusMeta = PAYMENT_STATUS_META[payment.status];
                      const isPaid = payment.status === "paid";
                      return (
                        <div
                          key={payment.id}
                          className="rounded-[18px] sm:rounded-[16px] border border-[#E2E8F0]/90 dark:border-white/[0.08] bg-white sm:bg-[#F8FAFC] dark:bg-[#11151C] sm:dark:bg-[#161C26] p-4 sm:p-3.5 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] sm:shadow-none space-y-3 sm:space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="text-[14px] sm:text-[13.5px] font-extrabold sm:font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-snug">
                                  {payment.courseTitle}
                                </h3>
                                {payment.isSandbox && (
                                  <span className="rounded-md bg-amber-100/90 dark:bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-800 dark:text-amber-300">
                                    Test
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 font-mono text-[10.5px] text-[#64748B] dark:text-slate-400 tabular-nums">
                                {formatSemesters(payment.semesterNumbers)} ·{" "}
                                {payment.departmentCode || "Common"} ·{" "}
                                {formatValidity(payment.validityMonths)}
                              </p>
                            </div>

                            <div className="text-right shrink-0">
                              <p className="font-mono text-[15px] sm:text-[14px] font-extrabold text-[#171B2A] dark:text-slate-100 tabular-nums leading-none">
                                {formatInr(payment.amountInr)}
                              </p>
                              <span
                                className={`mt-1.5 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.cls}`}
                              >
                                {statusMeta.label}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-2.5 sm:pt-2 border-t border-dashed sm:border-solid border-[#E2E8F0] dark:border-white/[0.08]">
                            <CopyableIdRow
                              label="Order ID"
                              value={payment.merchantOrderId}
                              copiedKey={copiedKey}
                              onCopy={handleCopy}
                            />
                            {payment.providerPaymentId ? (
                              <CopyableIdRow
                                label="Payment ID"
                                value={payment.providerPaymentId}
                                copiedKey={copiedKey}
                                onCopy={handleCopy}
                              />
                            ) : payment.providerOrderId ? (
                              <CopyableIdRow
                                label="Gateway Ref"
                                value={payment.providerOrderId}
                                copiedKey={copiedKey}
                                onCopy={handleCopy}
                              />
                            ) : null}
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-[#64748B] dark:text-slate-400">
                                {payment.paidAt ? "Paid On" : "Attempted On"}
                              </span>
                              <span className="font-mono text-[10.5px] font-medium text-[#171B2A] dark:text-slate-300 tabular-nums">
                                {formatDateTime(
                                  payment.paidAt || payment.createdAt
                                )}
                              </span>
                            </div>
                            {payment.paymentMethod && (
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-[#64748B] dark:text-slate-400">
                                  Payment Method
                                </span>
                                <span className="font-semibold text-[#171B2A] dark:text-slate-300">
                                  {payment.paymentMethod}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-[#64748B] dark:text-slate-400">
                                Gateway
                              </span>
                              <span className="font-semibold text-[#171B2A] dark:text-slate-300">
                                {payment.provider} ({payment.currency})
                              </span>
                            </div>
                          </div>

                          {isPaid && (
                            <div className="pt-2.5 sm:pt-2 border-t border-dashed sm:border-solid border-[#E2E8F0] dark:border-white/[0.07] flex items-center justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  openPrintableReceipt(payment, {
                                    name:
                                      profile?.studentName ||
                                      "Qoncepto Student",
                                    email: profile?.student.email || "—",
                                  })
                                }
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-[11px] sm:rounded-full bg-[#F8FAFC] sm:bg-white dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/12 border border-[#E2E8F0] dark:border-white/10 px-3 py-2 sm:py-1 text-[11.5px] sm:text-[11px] font-bold text-[#171B2A] dark:text-slate-100 active:scale-[0.99] transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40"
                              >
                                <Printer className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#5B4DFF] dark:text-[#A5B4FC]" />
                                <span>Print / Save Receipt</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3 border-t border-[#E2E8F0]/80 dark:border-white/[0.08] bg-white sm:bg-[#F8FAFC] dark:bg-[#0C1014] shrink-0">
              <p className="text-[10.5px] sm:text-[11px] leading-snug sm:leading-relaxed text-center sm:text-left text-[#64748B] dark:text-slate-400">
                Billing records are read-only and permanently retained for
                receipts and support verification.
              </p>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
