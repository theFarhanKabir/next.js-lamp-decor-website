"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowUpRight, BadgePercent, BarChart3,
  Bell, Boxes, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList,
  CircleHelp, CreditCard, Download, Ellipsis, Eye, FileImage, Filter, Gift, LoaderCircle,
  LayoutDashboard, ListFilter, LockKeyhole, LogOut, Menu, MessageSquareText, Package,
  Move, Plus, RotateCcw, Search, Settings2, ShieldCheck, ShoppingBag, Sparkles, Tag, Trash2, TrendingUp, Upload,
  Users, X,
  type LucideIcon,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useDelayedLoading } from "../../lib/use-delayed-loading";
import { createAdminClient as createSupabaseBrowserClient } from "../../lib/supabase/client";
import { DEFAULT_HOMEPAGE_CONTENT, type HomepageContent, type HeroSlide, type HomeCategory, type HotDeal, type ImagePosition, type ImageCrop } from "../../app/homepage-content";

const notifyStorefrontDataUpdated = () => window.dispatchEvent(new Event("storefront-data-updated"));

type PanelKey = "Overview" | "Orders" | "Custom requests" | "Products" | "Categories" | "Customers" | "Reviews" | "Coupons" | "Rewards" | "Media library" | "Homepage content" | "Analytics" | "Settings";
type OrderStatus = "Pending" | "Confirmed" | "Processing" | "Shipped" | "Delivered" | "Cancelled" | "Refunded";
type StatusEvent = { id: string; from_status: string | null; to_status: string; actor_email: string; note: string | null; created_at: string };
type StoredOrder = { id: string; order_number: number; customer_name: string; customer_email: string; placed_at: string; total_bdt: number; payment_method: string | null; payment_status?: string; payment_refund_reference?: string | null; status: string; archived_at?: string | null; courier_status?: string; courier_tracking_code?: string | null; courier_return_status?: string | null; courier_return_request_id?: number | null; courier_message?: string | null; order_status_events?: StatusEvent[]; order_items?: { quantity: number }[] };
type AdminOrderRow = { id: string; number: string; customer: string; email: string; date: string; items: number; total: number; status: OrderStatus; archivedAt: string | null; paymentStatus: string; paymentMethod: string; refundReference: string; method: string; courierStatus: string; trackingCode: string; returnStatus: string; events: StatusEvent[] };
type AdminReview = { id: string; product_slug: string | null; customer_name: string; rating: number; title: string | null; body: string; status: "pending" | "published" | "hidden"; created_at: string; admin_reply: string | null };
const orderStatuses: OrderStatus[] = ["Pending", "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled", "Refunded"];

const navigation: { label: PanelKey; icon: LucideIcon; group: "Store" | "Engage" | "Manage" }[] = [
  { label: "Overview", icon: LayoutDashboard, group: "Store" },
  { label: "Orders", icon: ShoppingBag, group: "Store" },
  { label: "Custom requests", icon: ClipboardList, group: "Store" },
  { label: "Products", icon: Package, group: "Store" },
  { label: "Categories", icon: Boxes, group: "Store" },
  { label: "Customers", icon: Users, group: "Engage" },
  { label: "Reviews", icon: MessageSquareText, group: "Engage" },
  { label: "Coupons", icon: BadgePercent, group: "Engage" },
  { label: "Rewards", icon: Gift, group: "Engage" },
  { label: "Media library", icon: FileImage, group: "Manage" },
  { label: "Homepage content", icon: Sparkles, group: "Manage" },
  { label: "Analytics", icon: BarChart3, group: "Manage" },
  { label: "Settings", icon: Settings2, group: "Manage" },
];

type CustomRequestRecord = {
  id: string;
  request_number: number | string;
  full_name: string;
  phone: string;
  email: string | null;
  city_area: string;
  delivery_address: string;
  description: string;
  status: string;
  admin_note?: string | null;
  quoted_price_bdt?: number | null;
  archived_at?: string | null;
  custom_request_status_events?: StatusEvent[];
  created_at: string;
  images: { id: string; file_name: string; signed_url?: string | null }[];
};



const money = (amount: number) => `৳${amount.toLocaleString("en-BD")}`;

type ImageVariant = { url: string; width: number; height: number; storagePath: string; bytes?: number };
type UploadedImage = { url: string; storagePath: string; variants: ImageVariant[] };
type ImageRole = "product" | "color" | "hero" | "category" | "deal";
const maxImageUploadBytes = 50 * 1024 * 1024;
const maxImagePixels = 80_000_000;
const rawImageExtensions = new Set(["3fr", "arw", "cr2", "cr3", "crw", "dcr", "dng", "erf", "iiq", "kdc", "mef", "mos", "mrw", "nef", "nrw", "orf", "pef", "raf", "raw", "rw2", "rwl", "sr2", "srf", "srw", "x3f"]);
const imageAccept = "image/*,.heic,.heif,.tif,.tiff,.bmp,.dng,.3fr,.arw,.cr2,.cr3,.crw,.dcr,.erf,.iiq,.kdc,.mef,.mos,.mrw,.nef,.nrw,.orf,.pef,.raf,.raw,.rw2,.rwl,.sr2,.srf,.srw,.x3f";
const imageTypeByExtension: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", jpe: "image/jpeg", jfif: "image/jpeg",
  png: "image/png", webp: "image/webp", avif: "image/avif", heic: "image/heic", heif: "image/heif",
  tif: "image/tiff", tiff: "image/tiff", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml",
  dng: "image/x-adobe-dng", cr2: "image/x-canon-cr2", cr3: "image/x-canon-cr3", crw: "image/x-canon-crw", nef: "image/x-nikon-nef", nrw: "image/x-nikon-nrw",
  arw: "image/x-sony-arw", sr2: "image/x-sony-sr2", srf: "image/x-sony-srf", raf: "image/x-fuji-raf", rw2: "image/x-panasonic-rw2", rwl: "image/x-panasonic-rwl", orf: "image/x-olympus-orf", pef: "image/x-pentax-pef", srw: "image/x-samsung-srw",
};

function getSupportedImageType(file: File) {
  const mimeType = file.type.toLowerCase().split(";", 1)[0];
  if (mimeType.startsWith("image/")) return mimeType;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (rawImageExtensions.has(extension)) return "application/x-camera-raw";
  return imageTypeByExtension[extension] ?? "application/octet-stream";
}

async function decodeCameraRaw(file: File): Promise<ImageBitmap> {
  const { default: LibRaw } = await import("libraw-wasm");
  const decoder = new LibRaw();
  try {
    await decoder.open(new Uint8Array(await file.arrayBuffer()), { halfSize: true, useCameraWb: true, outputColor: 1, outputBps: 8, noAutoBright: true, userFlip: -1 });
    const decoded = await decoder.imageData();
    if (!decoded || decoded.width < 1 || decoded.height < 1 || decoded.colors < 3) throw new Error("RAW decoder returned no usable pixels.");
    if (decoded.width * decoded.height > maxImagePixels) throw new Error("Image dimensions are too large to process safely.");
    const rgba = new Uint8ClampedArray(decoded.width * decoded.height * 4);
    const source = decoded.data;
    const channelMax = decoded.bits > 8 ? 65535 : 255;
    for (let pixel = 0, sourceIndex = 0, targetIndex = 0; pixel < decoded.width * decoded.height; pixel++, sourceIndex += decoded.colors, targetIndex += 4) {
      rgba[targetIndex] = Math.round((source[sourceIndex] / channelMax) * 255);
      rgba[targetIndex + 1] = Math.round((source[sourceIndex + 1] / channelMax) * 255);
      rgba[targetIndex + 2] = Math.round((source[sourceIndex + 2] / channelMax) * 255);
      rgba[targetIndex + 3] = 255;
    }
    const canvas = document.createElement("canvas");
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Browser canvas is unavailable.");
    context.putImageData(new ImageData(rgba, decoded.width, decoded.height), 0, 0);
    return await createImageBitmap(canvas);
  } finally {
    decoder.dispose();
  }
}

async function optimizeImageInBrowser(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimeType = file.type.toLowerCase().split(";", 1)[0];
  let bitmap: ImageBitmap;
  if (rawImageExtensions.has(extension)) {
    try { bitmap = await decodeCameraRaw(file); }
    catch { throw new Error(`${file.name}: this camera RAW photo could not be decoded. Try exporting it as JPG or DNG and uploading it again.`); }
  } else if (mimeType === "image/heic" || mimeType === "image/heif" || extension === "heic" || extension === "heif") {
    try {
      const { heicTo } = await import("heic-to");
      bitmap = await heicTo({ blob: file, type: "bitmap", options: { imageOrientation: "from-image" } });
    } catch {
      throw new Error(`${file.name}: this HEIC photo could not be decoded. Try exporting it as JPG and uploading it again.`);
    }
  } else {
    try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch { throw new Error(`${file.name}: this browser could not decode the image. Try JPG, PNG, WebP, AVIF, GIF, TIFF, or upload through the local backend.`); }
  }
  try {
    if (bitmap.width * bitmap.height > maxImagePixels) throw new Error("Image dimensions are too large to process safely.");
    const longestEdge = Math.max(bitmap.width, bitmap.height);
    const sizes = [...new Set([480, 960, 1600].filter((size) => size < longestEdge).concat(Math.min(longestEdge, 1600)))].sort((a, b) => a - b);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not process the image. Try JPG, PNG, WebP, AVIF, GIF, TIFF, or SVG.");
    const variants = [];
    for (const maxEdge of sizes) {
      const scale = Math.min(1, maxEdge / longestEdge);
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = width;
      canvas.height = height;
      context.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error("The image could not be converted to WebP.")),
        "image/webp",
        0.82,
      ));
      if (blob.type !== "image/webp") throw new Error("This browser cannot convert images to WebP. Try an up-to-date browser.");
      variants.push({ blob, width, height });
    }
    return variants;
  } finally {
    bitmap.close();
  }
}

async function uploadOptimizedImage(file: File, role: ImageRole, productSlug = "", alt = file.name): Promise<UploadedImage> {
  const contentType = getSupportedImageType(file);
  if (file.size > maxImageUploadBytes) throw new Error(`${file.name}: image must be 50 MB or smaller.`);
  if (file.size === 0) throw new Error(`${file.name}: the selected file is empty.`);

  if (process.env.NEXT_PUBLIC_BACKEND_URL) {
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    let uploadBody: Blob = file;
    let uploadType = contentType;
    if (contentType === "image/heic" || contentType === "image/heif" || extension === "heic" || extension === "heif") {
      try {
        const { heicTo } = await import("heic-to");
        uploadBody = await heicTo({ blob: file, type: "image/webp", quality: 0.92 });
        uploadType = "image/webp";
      } catch { throw new Error(`${file.name}: this HEIC photo could not be converted. Try exporting it as JPG and uploading it again.`); }
    } else if (contentType === "image/bmp" || extension === "bmp") {
      const variants = await optimizeImageInBrowser(file);
      uploadBody = variants.at(-1)!.blob;
      uploadType = "image/webp";
    } else if (rawImageExtensions.has(extension)) {
      const variants = await optimizeImageInBrowser(file);
      uploadBody = variants.at(-1)!.blob;
      uploadType = "image/webp";
    }
    const response = await apiFetch("/api/admin/media", {
      method: "POST",
      headers: {
        "Content-Type": uploadType,
        "X-Image-Role": role,
        "X-Product-Slug": productSlug,
        "X-Image-Alt": alt,
      },
      body: uploadBody,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.image?.url || !Array.isArray(result.image.variants)) {
      throw new Error(typeof result.error === "string" ? result.error : "The optimized image could not be uploaded.");
    }
    return result.image as UploadedImage;
  }

  const supabase = createSupabaseBrowserClient();
  if (!supabase) throw new Error("Configure Supabase before uploading images.");
  const variants = await optimizeImageInBrowser(file);
  const slug = productSlug.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "new-product";
  const folder = role === "hero" || role === "category" || role === "deal" ? `homepage/${role}` : `products/${slug}`;
  const uploadId = crypto.randomUUID();
  const stored: ImageVariant[] = [];
  try {
    for (const variant of variants) {
      const storagePath = `${folder}/${uploadId}/${variant.width}.webp`;
      const { error } = await supabase.storage.from("store-media").upload(storagePath, variant.blob, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: false,
      });
      if (error) throw error;
      const url = supabase.storage.from("store-media").getPublicUrl(storagePath).data.publicUrl;
      stored.push({ url, width: variant.width, height: variant.height, storagePath, bytes: variant.blob.size });
    }
  } catch (error) {
    if (stored.length) await supabase.storage.from("store-media").remove(stored.map((variant) => variant.storagePath));
    throw error;
  }
  const primary = stored.at(-1);
  if (!primary) throw new Error("The optimized image could not be uploaded.");
  return { url: primary.url, storagePath: primary.storagePath, variants: stored };
}

function Button({ children, variant = "primary", onClick, className = "", type = "button", disabled = false, loading = false, successLabel }: { children: React.ReactNode; variant?: "primary" | "secondary" | "quiet"; onClick?: () => void; className?: string; type?: "button" | "submit"; disabled?: boolean; loading?: boolean; successLabel?: string }) {
  const [showSuccess, setShowSuccess] = useState(false);
  const wasLoadingRef = useRef(false);
  useLayoutEffect(() => {
    if (loading) {
      wasLoadingRef.current = true;
      setShowSuccess(false);
      return;
    }
    if (!wasLoadingRef.current || !successLabel) return;
    wasLoadingRef.current = false;
    setShowSuccess(true);
    const timer = window.setTimeout(() => setShowSuccess(false), 1500);
    return () => window.clearTimeout(timer);
  }, [loading, successLabel]);
  const style = variant === "primary"
    ? "bg-[#171717] text-white hover:bg-[#333333] shadow-none"
    : variant === "secondary"
      ? "border border-[#e8e0d4] bg-white text-[#34312c] hover:bg-white"
      : "text-[#746d63] hover:bg-white hover:text-[#282722]";
  return <button type={type} onClick={onClick} disabled={disabled || loading} aria-busy={loading || undefined} aria-live={successLabel ? "polite" : undefined} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-[12px] font-semibold transition disabled:cursor-wait disabled:opacity-50 ${style} ${className}`}>
    {loading ? <LoaderCircle size={14} className="shrink-0 animate-spin" aria-hidden="true" /> : showSuccess ? <Check size={14} className="shrink-0" aria-hidden="true" /> : null}
    <span key={showSuccess ? "success" : loading ? "loading" : "idle"} className="inline-flex items-center gap-2 admin-button-label">{showSuccess && successLabel ? successLabel : children}</span>
  </button>;
}

function StatusPill({ children }: { children: string }) {
  const tone = children === "Delivered" || children === "Published" || children === "Active"
    ? "bg-[#edf4ed] text-[#547456]"
    : children === "Processing" || children === "Pending" || children === "Draft"
      ? "bg-[#fff3df] text-[#a8792f]"
      : children === "Cancelled" || children === "Archived"
        ? "bg-[#f8e9e6] text-[#a45e51]"
        : "bg-[#edf0f4] text-[#657386]";
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold ${tone}`}>{children}</span>;
}

function PanelCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-[#e5e5e5] bg-white shadow-none ${className}`}>{children}</section>;
}

function AdminSkeleton({ className }: { className: string }) {
  return <div aria-hidden="true" className={`loading-skeleton rounded-md ${className}`} />;
}

function AdminTableSkeleton({ columns = 6, count = 5 }: { columns?: number; count?: number }) {
  return <div role="status" aria-label="Loading records" className="loading-content-enter space-y-3">
    <span className="sr-only">Loading records…</span>
    {Array.from({ length: count }, (_, row) => <div key={row} className="grid items-center gap-3 border-b border-[#f3f0ea] py-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{Array.from({ length: columns }, (_, column) => <AdminSkeleton key={column} className={`h-3 ${column === 0 ? "w-4/5" : column === columns - 1 ? "w-2/3" : "w-full"}`} />)}</div>)}
  </div>;
}

function AdminMediaSkeleton() {
  return <div role="status" aria-label="Loading media library" className="loading-content-enter grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
    <span className="sr-only">Loading media library…</span>
    {Array.from({ length: 10 }, (_, index) => <PanelCard key={index} className="overflow-hidden p-2"><AdminSkeleton className="aspect-square w-full" /><AdminSkeleton className="mx-1 mt-3 h-3 w-3/4" /><AdminSkeleton className="mx-1 mb-2 mt-2 h-2.5 w-1/2" /></PanelCard>)}
  </div>;
}

function AdminProgress({ label }: { label: string }) {
  return <div role="status" aria-live="polite" className="mt-3 rounded-lg border border-[#eee8df] bg-white px-3 py-2.5 text-[10px] text-[#766d61]"><span>{label}</span><div aria-hidden="true" className="loading-progress-track mt-2"><span className="loading-progress-indicator" /></div></div>;
}

function SectionHeading({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-[25px] font-semibold tracking-[-0.035em] text-black">{title}</h1><p className="mt-1.5 text-[12px] text-[#737373]">{description}</p></div>{action}</div>;
}

function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="flex h-10 min-w-0 items-center gap-2.5 rounded-lg border border-[#e9e4dc] bg-white px-3 text-[#9b9388] focus-within:border-[#c9a06a]"><Search size={15} /><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent text-[12px] text-[#34312c] outline-none placeholder:text-[#aaa399]" /></label>;
}

type OverviewData = {
  summary: { productCount: number; orderCount: number; customerCount: number; pendingOrderCount: number; monthOrderCount: number; monthRevenueBdt: number };
  recentOrders: StoredOrder[];
};

type OverviewProfitReport = {
  year: number;
  months: { month: number; revenue: number; profit: number; orderCount: number; missingCostItems: number }[];
  totals: { revenue: number; grossProfit: number | null; orderCount: number; missingCostItems: number };
};

function Overview({ onNavigate }: { onNavigate: (page: PanelKey) => void }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const showOverviewLoading = useDelayedLoading(loading);
  const [error, setError] = useState("");
  const [profitReport, setProfitReport] = useState<OverviewProfitReport | null>(null);
  const [profitLoading, setProfitLoading] = useState(true);
  const showProfitLoading = useDelayedLoading(profitLoading);
  const [profitError, setProfitError] = useState("");
  const year = new Date().getFullYear();
  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/overview", { cache: "no-store" }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Store overview could not be loaded.");
      return result as OverviewData;
    }).then((result) => { if (active) setData(result); }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Store overview could not be loaded."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/profit?year=" + year, { cache: "no-store" }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Sales insights could not be loaded.");
      return result as OverviewProfitReport;
    }).then((result) => { if (active) { setProfitReport(result); setProfitError(""); } })
      .catch((reason) => { if (active) setProfitError(reason instanceof Error ? reason.message : "Sales insights could not be loaded."); })
      .finally(() => { if (active) setProfitLoading(false); });
    return () => { active = false; };
  }, [year]);

  const summary = data?.summary;
  const months = profitReport?.months ?? Array.from({ length: 12 }, (_, index) => ({ month: index + 1, revenue: 0, profit: 0, orderCount: 0, missingCostItems: 0 }));
  const maxRevenue = Math.max(1, ...months.map((item) => item.revenue));
  const currentMonth = profitReport?.months[new Date().getMonth()];
  const monthLabel = new Intl.DateTimeFormat("en", { month: "short" });
  const metrics = [
    { label: "Sales this month", value: profitReport ? money(currentMonth?.revenue ?? 0) : "—", detail: (currentMonth?.orderCount ?? 0) + " confirmed or completed orders", icon: TrendingUp, action: "Analytics" as PanelKey },
    { label: "Gross profit this month", value: currentMonth?.missingCostItems ? "Incomplete" : profitReport ? money(currentMonth?.profit ?? 0) : "—", detail: currentMonth?.missingCostItems ? currentMonth.missingCostItems + " sold items need cost data" : "Sales less product cost", icon: BarChart3, action: "Analytics" as PanelKey },
    { label: "All orders", value: loading ? "—" : (summary?.orderCount ?? 0).toLocaleString(), detail: "Orders saved in your store", icon: ShoppingBag, action: "Orders" as PanelKey },
    { label: "Pending orders", value: loading ? "—" : (summary?.pendingOrderCount ?? 0).toLocaleString(), detail: "Awaiting an update", icon: Activity, action: "Orders" as PanelKey },
  ];
  const metricIsLoading = (label: string) => (profitLoading && (label === "Sales this month" || label === "Gross profit this month") && showProfitLoading) || (loading && (label === "All orders" || label === "Pending orders") && showOverviewLoading);
  return <>
    <SectionHeading title="Overview" description="Store performance and recent activity at a glance." action={<Button variant="secondary" onClick={() => onNavigate("Analytics")}><BarChart3 size={14} /> Full analytics</Button>} />
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    {profitError && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{profitError}</p>}
    <div className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)]">
      <PanelCard className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#ededed] px-5 py-4 sm:px-6">
          <div><h2 className="text-[14px] font-semibold text-[#252525]">Monthly sales and gross profit</h2><p className="mt-1 text-[11px] text-[#777]">Revenue excludes delivery fees · {year}</p></div>
          <div className="flex items-center gap-4 pt-1 text-[10px] text-[#777]"><span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-[#39434d]" />Sales</span><span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-[#c8bba8]" />Gross profit</span></div>
        </div>
        <div className="px-4 pb-3 pt-5 sm:px-6">
          <div className="relative h-56">
            <div className="pointer-events-none absolute inset-x-0 bottom-7 top-0 flex flex-col justify-between">{[0, 1, 2, 3].map((line) => <div key={line} className="border-t border-[#f0f0f0]" />)}</div>
            <div className="relative grid h-full grid-cols-12 gap-1 sm:gap-2">
              {months.map((item) => <div key={item.month} className="flex min-w-0 flex-col items-center justify-end">
                <div className="flex h-[calc(100%-28px)] w-full items-end justify-center gap-[2px]">
                  {item.revenue > 0 && <div aria-label={monthLabel.format(new Date(year, item.month - 1, 1)) + " sales " + money(item.revenue)} title={"Sales " + money(item.revenue)} className="w-1/2 max-w-5 rounded-t-[3px] bg-[#39434d] transition-[height] duration-500" style={{ height: Math.max(3, item.revenue / maxRevenue * 100) + "%" }} />}
                  {item.profit > 0 && <div aria-label={monthLabel.format(new Date(year, item.month - 1, 1)) + " gross profit " + money(item.profit)} title={"Gross profit " + money(item.profit)} className="w-1/2 max-w-5 rounded-t-[3px] bg-[#c8bba8] transition-[height] duration-500" style={{ height: Math.max(3, item.profit / maxRevenue * 100) + "%" }} />}
                </div>
                <span className="mb-1 mt-2 text-[8px] text-[#8a8a8a] sm:text-[9px]">{monthLabel.format(new Date(year, item.month - 1, 1))}</span>
              </div>)}
            </div>
            {!profitLoading && profitReport?.totals.orderCount === 0 && <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[11px] text-[#888]">No qualifying orders recorded this year.</p>}
            {profitLoading && showProfitLoading && <div role="status" aria-label="Loading sales data" className="loading-content-enter absolute inset-x-0 top-1/2 -translate-y-1/2"><AdminSkeleton className="mx-auto h-3 w-28" /></div>}
          </div>
          <p className="mt-2 text-[10px] text-[#909090]">Gross profit subtracts saved product costs{profitReport?.totals.missingCostItems ? "; some sales are excluded until costs are added" : ""}. <button type="button" onClick={() => onNavigate("Analytics")} className="font-semibold text-[#795c37] hover:text-[#4c3922]">View full report <ArrowUpRight className="ml-0.5 inline" size={11} /></button></p>
        </div>
      </PanelCard>
      <div className="grid gap-3 sm:grid-cols-2">
        {metrics.map(({ label, value, detail, icon: Icon, action }) => <button type="button" key={label} onClick={() => onNavigate(action)} className="rounded-xl border border-[#e5e5e5] bg-white p-4 text-left transition-colors hover:border-[#b9b9b9] sm:p-5">
          <div className="flex items-center justify-between gap-3"><p className="text-[11px] font-medium text-[#585858]">{label}</p><Icon size={15} className="shrink-0 text-[#737373]" /></div>
          <strong className="mt-3 block h-7 truncate text-[23px] font-semibold tracking-[-0.03em] text-[#171717] sm:text-[25px]">{metricIsLoading(label) ? <AdminSkeleton className="h-6 w-28" /> : value}</strong>
          <p className="mt-1 truncate text-[10px] text-[#858585]">{detail}</p>
        </button>)}
      </div>
    </div>
    <div className="grid gap-4 xl:grid-cols-[minmax(260px,.78fr)_minmax(0,1.6fr)]">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
        <PanelCard className="p-5">
          <div><h2 className="text-[14px] font-semibold text-[#252525]">Store at a glance</h2><p className="mt-1 text-[11px] text-[#858585]">Your catalog and customer base</p></div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {([{ label: "Products", value: summary?.productCount ?? 0, icon: Package, action: "Products" as PanelKey }, { label: "Customers", value: summary?.customerCount ?? 0, icon: Users, action: "Customers" as PanelKey }]).map(({ label, value, icon: Icon, action }) => <button type="button" key={label} onClick={() => onNavigate(action)} className="rounded-lg border border-[#ededed] p-3 text-left transition-colors hover:border-[#b9b9b9]">
              <Icon size={15} className="text-[#777]" /><strong className="mt-3 block h-7 text-[21px] font-semibold text-[#222]">{loading && showOverviewLoading ? <AdminSkeleton className="h-6 w-20" /> : value.toLocaleString()}</strong><span className="mt-1 block text-[10px] text-[#777]">{label}</span>
            </button>)}
          </div>
        </PanelCard>
        <PanelCard className="p-5">
          <h2 className="text-[14px] font-semibold text-[#252525]">Quick actions</h2>
          <div className="mt-4 grid grid-cols-2 gap-2">{([["Products", Package], ["Categories", Boxes], ["Homepage content", Sparkles], ["Orders", ShoppingBag]] as const).map(([label, Icon]) => <button type="button" key={label} onClick={() => onNavigate(label)} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#ededed] px-3 py-2 text-left text-[10px] font-medium text-[#555] transition-colors hover:border-[#b9b9b9] hover:bg-[#fafafa]"><Icon size={14} className="shrink-0 text-[#737373]" />{label}</button>)}</div>
        </PanelCard>
      </div>
      <PanelCard className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#ededed] px-5 py-4 sm:px-6"><div><h2 className="text-[14px] font-semibold text-[#252525]">Recent orders</h2><p className="mt-1 text-[11px] text-[#858585]">Latest orders saved in your store</p></div><button type="button" onClick={() => onNavigate("Orders")} className="text-[11px] font-semibold text-[#555] hover:text-black">View all <ArrowUpRight className="ml-1 inline" size={13} /></button></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[580px] text-left"><thead><tr className="bg-[#fafafa] text-[9px] uppercase tracking-[.1em] text-[#858585]"><th className="px-5 py-3 font-semibold">Order</th><th className="px-3 py-3 font-semibold">Customer</th><th className="px-3 py-3 font-semibold">Total</th><th className="px-5 py-3 font-semibold">Status</th></tr></thead><tbody>{data?.recentOrders.map((order) => <tr key={order.id} className="border-t border-[#f0f0f0] text-[11px]"><td className="px-5 py-3 font-semibold text-[#333]">CL-{order.order_number}<p className="mt-1 text-[9px] font-normal text-[#888]">{new Date(order.placed_at).toLocaleDateString("en-BD")}</p></td><td className="px-3 py-3 text-[#555]">{order.customer_name}</td><td className="px-3 py-3 font-medium text-[#333]">{money(Math.round(Number(order.total_bdt) * 100))}</td><td className="px-5 py-3"><StatusPill>{order.status.charAt(0).toUpperCase() + order.status.slice(1)}</StatusPill></td></tr>)}</tbody></table></div>
        {loading && showOverviewLoading && <div className="p-4"><AdminTableSkeleton columns={4} count={3} /></div>}{!loading && !data?.recentOrders.length && <p className="p-8 text-center text-xs text-[#888]">No orders have been saved yet.</p>}
      </PanelCard>
    </div>
  </>;
}

function OrdersPage() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All orders");
  const [view, setView] = useState<"active" | "archive">("active");
  const [rows, setRows] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const showLoading = useDelayedLoading(loading && rows.length === 0);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState("");
  const [courierBusyId, setCourierBusyId] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [refundOrder, setRefundOrder] = useState<AdminOrderRow | null>(null);
  const [refundReference, setRefundReference] = useState("");
  const [refundConfirmed, setRefundConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch("/api/admin/orders?view=" + view, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Orders could not be loaded.");
        return result.orders as StoredOrder[];
      })
      .then((orders) => {
        if (!active) return;
        setRows((orders ?? []).map((order) => ({
          id: order.id,
          number: "CL-" + order.order_number,
          customer: order.customer_name,
          email: order.customer_email,
          date: new Date(order.placed_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "2-digit" }),
          items: (order.order_items ?? []).reduce((sum, item) => sum + Number(item.quantity || 0), 0),
          total: Math.round(Number(order.total_bdt || 0) * 100),
          status: (order.status.charAt(0).toUpperCase() + order.status.slice(1)) as OrderStatus,
          archivedAt: order.archived_at ?? null,
          paymentStatus: order.payment_status ?? "pending",
          paymentMethod: order.payment_method ?? "",
          refundReference: order.payment_refund_reference ?? "",
          method: "Cash on delivery",
          courierStatus: order.courier_status ?? "not_submitted",
          trackingCode: order.courier_tracking_code ?? "",
          returnStatus: order.courier_return_status ?? "",
          events: [...(order.order_status_events ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)),
        })));
        setError("");
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Orders could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view]);

  const updateStatus = async (id: string, status: OrderStatus) => {
    setSavingId(id);
    setError("");
    setStatusNotice("");
    try {
      const response = await apiFetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: status.toLowerCase() }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The order status could not be updated.");
      setRows((current) => current.map((row) => row.id === id ? { ...row, status, events: [{ id: crypto.randomUUID(), from_status: row.status.toLowerCase(), to_status: status.toLowerCase(), actor_email: "You", note: null, created_at: new Date().toISOString() }, ...row.events] } : row));
      setStatusNotice(`${status} saved for ${rows.find((row) => row.id === id)?.number ?? "order"}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The order status could not be updated.");
    } finally {
      setSavingId("");
    }
  };

  const openRefund = (order: AdminOrderRow) => {
    setRefundOrder(order);
    setRefundReference("");
    setRefundConfirmed(false);
  };

  const recordRefund = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const order = refundOrder;
    const reference = refundReference.trim();
    if (!order || !reference || !refundConfirmed) return;
    setSavingId(order.id); setError(""); setStatusNotice("");
    try {
      const response = await apiFetch("/api/admin/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: order.id, action: "record_refund", reference }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The refund could not be recorded.");
      setRows((current) => current.map((row) => row.id === order.id ? { ...row, status: "Refunded", paymentStatus: "refunded", refundReference: reference, events: [{ id: crypto.randomUUID(), from_status: row.status.toLowerCase(), to_status: "refunded", actor_email: "You", note: "Refund recorded", created_at: new Date().toISOString() }, ...row.events] } : row));
      setStatusNotice(`Refund recorded for ${order.number}.`);
      setRefundOrder(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The refund could not be recorded."); }
    finally { setSavingId(""); }
  };

  const setOrderArchiveState = async (order: AdminOrderRow, action: "archive" | "restore") => {
    if (action === "archive" && !window.confirm("Archive " + order.number + "? You can restore it later.")) return;
    setSavingId(order.id); setError(""); setStatusNotice("");
    try {
      const response = await apiFetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The order archive could not be updated.");
      setRows((current) => current.filter((item) => item.id !== order.id));
      setStatusNotice(action === "archive" ? order.number + " moved to Archive. You can restore it there." : order.number + " restored to active orders.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The order archive could not be updated.");
    } finally {
      setSavingId("");
    }
  };

  const permanentlyDeleteOrder = async (order: AdminOrderRow) => {
    if (!window.confirm("Permanently delete " + order.number + "? Its order items, payment record, and status history will also be removed. This cannot be undone.")) return;
    setSavingId(order.id); setError(""); setStatusNotice("");
    try {
      const response = await apiFetch("/api/admin/orders", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The order could not be permanently deleted.");
      setRows((current) => current.filter((item) => item.id !== order.id));
      setStatusNotice(order.number + " was permanently deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The order could not be permanently deleted.");
    } finally {
      setSavingId("");
    }
  };

  const allowedStatuses = (order: AdminOrderRow): OrderStatus[] => {
    if (view === "archive") return [];
    if (order.status === "Pending") {
      const next: OrderStatus[] = [];
      if (order.paymentMethod === "cod" || order.paymentStatus === "paid") next.push("Confirmed");
      if (!order.trackingCode) next.push("Cancelled");
      return next;
    }
    if (order.status === "Confirmed") {
      const next: OrderStatus[] = [];
      if (order.paymentMethod === "cod" || order.paymentStatus === "paid") next.push("Processing");
      if (!order.trackingCode) next.push("Cancelled");
      return next;
    }
    if (order.status === "Processing") return order.trackingCode ? ["Shipped"] : ["Cancelled"];
    if (order.status === "Shipped") return ["delivered", "partial_delivered"].includes(order.courierStatus) ? ["Delivered"] : [];
    return [];
  };

  const updateCourier = async (order: AdminOrderRow, requestedAction?: "return") => {
    setCourierBusyId(order.id);
    setError("");
    const action = requestedAction ?? (["not_submitted", "failed"].includes(order.courierStatus) ? "create" : "sync");
    try {
      const response = await apiFetch("/api/admin/orders/steadfast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Courier status could not be updated.");
      setRows((current) => current.map((row) => row.id === order.id ? {
        ...row,
        status: result.orderStatus ? (result.orderStatus.charAt(0).toUpperCase() + result.orderStatus.slice(1)) as OrderStatus : row.status,
        paymentStatus: result.paymentStatus ?? row.paymentStatus,
        events: result.events ? [...result.events].sort((a: StatusEvent, b: StatusEvent) => b.created_at.localeCompare(a.created_at)) : row.events,
        courierStatus: result.courier_status ?? result.courierStatus ?? row.courierStatus,
        trackingCode: result.trackingCode ?? row.trackingCode,
        returnStatus: result.courier_return_status ?? result.returnStatus ?? row.returnStatus,
      } : row));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Courier status could not be updated.");
    } finally {
      setCourierBusyId("");
    }
  };

  const filtered = rows.filter((order) =>
    [order.number, order.customer, order.email].join(" ").toLowerCase().includes(query.toLowerCase())
    && (filter === "All orders" || order.status === filter));

  return <>
    <SectionHeading title="Orders" description="Review, fulfill, and keep track of saved customer orders." action={<Button variant="secondary" onClick={() => window.print()}><Download size={14} /> Print</Button>} />
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    {statusNotice && <p role="status" className="mb-4 rounded-lg border border-[#dce8d8] bg-[#f2f7ef] p-3 text-[11px] text-[#587052]">{statusNotice}</p>}
    <div className="mb-4 flex gap-2" role="group" aria-label="Order views">
      <Button variant={view === "active" ? "primary" : "secondary"} onClick={() => setView("active")}>Active orders</Button>
      <Button variant={view === "archive" ? "primary" : "secondary"} onClick={() => setView("archive")}>Archive</Button>
    </div>
    <PanelCard>
      <div className="flex flex-wrap items-center gap-2 border-b border-[#f0ece6] p-4">
        <div className="w-full sm:max-w-[300px]"><SearchField value={query} onChange={setQuery} placeholder="Search by order or customer?" /></div>
        <div className="flex flex-1 justify-end gap-2">
          <select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-10 rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#5a554d] outline-none">
            <option>All orders</option>{orderStatuses.map((status) => <option key={status}>{status}</option>)}
          </select>
        </div>
      </div>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[1040px] text-left">
          <thead className="bg-white text-[9px] uppercase tracking-[.1em] text-[#948c80]"><tr>{["Order", "Customer", "Date", "Items", "Total", "Payment", "Status", "Courier", "Actions"].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody>
            {showLoading && <tr><td colSpan={9} className="p-4"><AdminTableSkeleton columns={9} /></td></tr>}
            {filtered.map((order) => <tr key={order.id} className="border-t border-[#f3f0ea] text-[11px] hover:bg-white">
              <td className="px-4 py-4 font-semibold text-[#48443d]">{order.number}</td>
              <td className="px-4 py-4"><p className="font-medium text-[#48443d]">{order.customer}</p><p className="mt-1 text-[9px] text-[#9c958a]">{order.email}</p></td>
              <td className="px-4 py-4 text-[#756f65]">{order.date}</td>
              <td className="px-4 py-4 text-[#756f65]">{order.items} items</td>
              <td className="px-4 py-4 font-semibold text-[#48443d]">{money(order.total)}</td>
              <td className="px-4 py-4 text-[#756f65]"><span>{order.method}</span><span className="mt-1 block text-[9px] capitalize">Payment: {order.paymentStatus.replaceAll("_", " ")}</span>{view === "active" && order.paymentStatus === "paid" && ["Delivered", "Cancelled"].includes(order.status) && <button type="button" disabled={savingId === order.id} onClick={() => openRefund(order)} className="mt-1 rounded border border-[#e9e4dc] px-2 py-1 text-[9px] text-[#8d6437] disabled:opacity-50">Record refund</button>}</td>
              <td className="px-4 py-4"><select aria-label={"Status for " + order.number} disabled={view === "archive" || savingId === order.id || allowedStatuses(order).length === 0} value={order.status} onChange={(event) => updateStatus(order.id, event.target.value as OrderStatus)} className="rounded-md border border-[#e9e4dc] bg-white px-2 py-1.5 text-[10px] text-[#48443d] disabled:opacity-60"><option value={order.status}>{order.status}</option>{allowedStatuses(order).map((status) => <option key={status}>{status}</option>)}</select>{order.events[0] && <p className="mt-1 max-w-[150px] text-[9px] text-[#928a7e]">Updated {new Date(order.events[0].created_at).toLocaleString("en-BD")} by {order.events[0].actor_email}</p>}{order.paymentStatus === "refunded" && order.refundReference && <p className="mt-1 text-[9px] text-[#587052]">Refund ref: {order.refundReference}</p>}</td>
              <td className="px-4 py-3"><div className="text-[9px] text-[#625d55]">{order.courierStatus.replaceAll("_", " ")}</div>{order.trackingCode && <div className="mt-1 font-mono text-[9px] text-[#8d6437]">{order.trackingCode}</div>}{order.returnStatus && <div className="mt-1 text-[9px] text-[#716a60]">Return: {order.returnStatus.replaceAll("_", " ")}</div>}{view === "active" && <><button type="button" disabled={courierBusyId === order.id || savingId === order.id} onClick={() => void updateCourier(order)} className="mt-1.5 rounded border border-[#e9e4dc] px-2 py-1 text-[9px] text-[#6e5737] disabled:opacity-50">{courierBusyId === order.id ? "Working…" : ["not_submitted", "failed"].includes(order.courierStatus) ? "Create shipment" : "Sync status"}</button>{["delivered", "partial_delivered"].includes(order.courierStatus) && !order.returnStatus && <button type="button" disabled={courierBusyId === order.id || savingId === order.id} onClick={() => void updateCourier(order, "return")} className="ml-1.5 mt-1.5 rounded border border-[#e9e4dc] px-2 py-1 text-[9px] text-[#6e5737] disabled:opacity-50">Request return</button>}</>}</td>
              <td className="px-4 py-3"><div className="flex flex-col items-start gap-1"><button type="button" disabled={savingId === order.id} onClick={() => void setOrderArchiveState(order, view === "active" ? "archive" : "restore")} className="rounded px-2 py-1 text-[10px] font-semibold text-[#705a3c] hover:bg-[#f7f5f0] disabled:opacity-50">{savingId === order.id ? "Saving…" : view === "active" ? "Archive" : "Restore"}</button>{view === "archive" && <button type="button" disabled={savingId === order.id} onClick={() => void permanentlyDeleteOrder(order)} className="rounded px-2 py-1 text-[10px] font-semibold text-[#9d5548] hover:bg-[#fbefec] disabled:opacity-50">Delete permanently</button>}</div></td>
            </tr>)}
          </tbody>
        </table>
        {showLoading && <div className="p-3"><AdminTableSkeleton columns={2} count={4} /></div>}
        {!loading && filtered.length === 0 && <div className="p-10 text-center text-xs text-[#928a7f]">{error ? "Orders are unavailable." : "No matching orders."}</div>}
      </div>
      <div className="space-y-3 p-3 sm:hidden">
        {filtered.map((order) => <article key={order.id} className="min-w-0 rounded-lg border border-[#eee8df] p-3">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] font-semibold text-[#48443d]">{order.number}</p><p className="mt-1 break-words text-[12px] font-medium text-[#34312c]">{order.customer}</p><p className="mt-1 break-all text-[10px] text-[#8c857b]">{order.email}</p></div><p className="shrink-0 text-[11px] font-semibold text-[#48443d]">{money(order.total)}</p></div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#8c857b]"><span>{order.date}</span><span>{order.items} items</span><span>{order.method}</span></div>
          <p className="mt-3 text-[10px] text-[#716a60]">Payment: <span className="capitalize">{order.paymentStatus}</span></p><label className="mt-3 block text-[10px] font-medium text-[#716a60]">Order status<select aria-label={"Status for " + order.number} disabled={view === "archive" || savingId === order.id || allowedStatuses(order).length === 0} value={order.status} onChange={(event) => updateStatus(order.id, event.target.value as OrderStatus)} className="mt-1.5 h-11 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[12px] text-[#48443d] disabled:opacity-60"><option value={order.status}>{order.status}</option>{allowedStatuses(order).map((status) => <option key={status}>{status}</option>)}</select></label>{order.events[0] && <p className="mt-2 text-[9px] text-[#928a7e]">Updated {new Date(order.events[0].created_at).toLocaleString("en-BD")} by {order.events[0].actor_email}</p>}{view === "active" && order.paymentStatus === "paid" && ["Delivered", "Cancelled"].includes(order.status) && <button type="button" disabled={savingId === order.id} onClick={() => openRefund(order)} className="mt-2 min-h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] font-medium text-[#8d6437] disabled:opacity-50">Record refund</button>}
          <div className="mt-3 rounded-lg bg-[#f8f6f2] p-3"><p className="text-[10px] font-medium capitalize text-[#625d55]">Courier: {order.courierStatus.replaceAll("_", " ")}</p>{order.trackingCode && <p className="mt-1 break-all font-mono text-[10px] text-[#8d6437]">{order.trackingCode}</p>}{order.returnStatus && <p className="mt-1 text-[10px] text-[#716a60]">Return: {order.returnStatus.replaceAll("_", " ")}</p>}{view === "active" && <><button type="button" disabled={courierBusyId === order.id || savingId === order.id} onClick={() => void updateCourier(order)} className="mt-2 min-h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] font-medium text-[#6e5737] disabled:opacity-50">{courierBusyId === order.id ? "Working…" : ["not_submitted", "failed"].includes(order.courierStatus) ? "Create shipment" : "Sync status"}</button>{["delivered", "partial_delivered"].includes(order.courierStatus) && !order.returnStatus && <button type="button" disabled={courierBusyId === order.id || savingId === order.id} onClick={() => void updateCourier(order, "return")} className="mt-2 min-h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] font-medium text-[#6e5737] disabled:opacity-50">Request return</button>}</>}</div>
          <div className="mt-3 flex gap-2"><Button variant="secondary" className="flex-1" disabled={savingId === order.id} onClick={() => void setOrderArchiveState(order, view === "active" ? "archive" : "restore")}>{savingId === order.id ? "Saving…" : view === "active" ? "Archive" : "Restore"}</Button>{view === "archive" && <Button variant="quiet" className="flex-1 text-[#9d5548]" disabled={savingId === order.id} onClick={() => void permanentlyDeleteOrder(order)}>Delete</Button>}</div>
        </article>)}
        {showLoading && <div className="p-3"><AdminTableSkeleton columns={2} count={4} /></div>}
        {!loading && filtered.length === 0 && <div className="p-8 text-center text-xs text-[#928a7f]">{error ? "Orders are unavailable." : "No matching orders."}</div>}
      </div>
      <div className="flex items-center justify-between border-t border-[#f0ece6] px-4 py-3 text-[10px] text-[#958e83]">Showing {filtered.length} {view === "archive" ? "archived " : ""}orders</div>
    </PanelCard>
    {refundOrder && <div role="presentation" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && savingId !== refundOrder.id) setRefundOrder(null); }}><form role="dialog" aria-modal="true" aria-labelledby="refund-title" onSubmit={recordRefund} className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl sm:p-6"><h2 id="refund-title" className="text-base font-semibold text-[#282722]">Record refund · {refundOrder.number}</h2><p className="mt-2 text-[11px] leading-5 text-[#716a60]">First complete the refund through your payment provider or manual payment channel. This action records its result in your store; it does not move money.</p>{error && <p role="alert" className="mt-3 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}<label className="mt-4 block text-[10px] font-medium text-[#716a60]">Refund transaction reference<input required maxLength={120} value={refundReference} onChange={(event) => setRefundReference(event.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] px-3 text-[11px] outline-none focus:border-[#c9a06a]" /></label><label className="mt-4 flex items-start gap-2 text-[10px] leading-4 text-[#625d55]"><input required type="checkbox" checked={refundConfirmed} onChange={(event) => setRefundConfirmed(event.target.checked)} className="mt-0.5" />I confirm the refund has completed and this reference is from the payment provider or bank.</label><div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setRefundOrder(null)} disabled={savingId === refundOrder.id}>Cancel</Button><Button type="submit" disabled={savingId === refundOrder.id || !refundReference.trim() || !refundConfirmed}>{savingId === refundOrder.id ? "Saving…" : "Record completed refund"}</Button></div></form></div>}
  </>;
}

type AdminProduct = { id: string; name: string; category: string; subcategory: string; category_slug?: string; subcategory_slug?: string; status: string; price_bdt: number; inventory_quantity: number; sku?: string; slug: string; product_images?: { public_url: string; storage_path?: string | null; image_variants?: ImageVariant[] }[] };
type ProductSwatch = { label: string; color: string; imageUrl: string; imageVariants?: ImageVariant[] };

function ProductsPage() {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const showSaving = useDelayedLoading(saving);
  const [deletingSlug, setDeletingSlug] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [imageDetails, setImageDetails] = useState<Record<string, { storagePath?: string; variants: ImageVariant[] }>>({});
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [form, setForm] = useState({ name: "", slug: "", sku: "", category_slug: "lamps", subcategory_name: "Table Lamps", short_description: "", description: "", price_bdt: "", cost_price_bdt: "", compare_at_price_bdt: "", inventory_quantity: "0", status: "draft", promotion: "", made_to_order: false, lead_time: "", width: "", depth: "", height: "", top: "", weight: "", materials: "", finish: "", assembly: "", care: "", warranty: "", sizes: "Small:0, Medium:6400, Large:12000", images: "", special_edition: false });
  const [sizeDimensions, setSizeDimensions] = useState<Record<string, Record<string, string>>>({});
  const [swatches, setSwatches] = useState<ProductSwatch[]>([{ label: "Natural Oak", color: "#c8a96e", imageUrl: "" }]);
  const load = async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/api/admin/products", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load products.");
      setProducts(result.products.map((p: any) => ({ ...p, id: p.slug, category_slug: p.category?.slug, subcategory_slug: p.subcategory?.slug, category: p.category?.name ?? "", subcategory: p.subcategory?.name ?? "" })));
      setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load products."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const rows = products.filter((p) => `${p.name} ${p.category} ${p.subcategory} ${p.slug} ${p.sku ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const editProduct = (product: any) => {
    const attrs = product.attributes ?? {};
    const options = (list: any[]) => (list ?? []).map((option) => `${option.label}:${option.delta ?? 0}`).join(", ");
    const dimensions = typeof attrs.dimensions === "object" && attrs.dimensions ? attrs.dimensions : {};
    const details = attrs.materialDetails ?? {};
    setSizeDimensions(attrs.sizeDimensions && typeof attrs.sizeDimensions === "object" ? attrs.sizeDimensions : {});
    setForm({ name: product.name, slug: product.slug, sku: product.sku ?? "", category_slug: product.category_slug ?? "lamps", subcategory_name: product.subcategory ?? "", short_description: product.short_description ?? "", description: product.description ?? "", price_bdt: String(product.price_bdt ?? ""), cost_price_bdt: product.cost_price_bdt == null ? "" : String(product.cost_price_bdt), compare_at_price_bdt: String(product.compare_at_price_bdt ?? ""), inventory_quantity: String(product.inventory_quantity ?? 0), status: product.status ?? "draft", promotion: attrs.badge === "new" || attrs.badge === "sale" ? attrs.badge : "", made_to_order: Boolean(product.made_to_order), lead_time: product.lead_time ?? "", width: dimensions.width ?? "", depth: dimensions.depth ?? "", height: dimensions.height ?? "", top: dimensions.top ?? "", weight: dimensions.weight ?? "", materials: (attrs.materials ?? []).join(", "), finish: details.finish ?? "", assembly: details.assembly ?? "", care: details.care ?? "", warranty: details.warranty ?? "", sizes: options(attrs.sizes), images: (product.product_images ?? []).sort((a: any, b: any) => a.sort_order - b.sort_order).map((image: any) => image.public_url).join("\n"), special_edition: Boolean(attrs.special_edition) });
    setImageDetails(Object.fromEntries((product.product_images ?? []).map((image: any) => [image.public_url, { storagePath: image.storage_path ?? undefined, variants: image.image_variants ?? [] }])));
    setSwatches((product.swatches ?? []).map((swatch: any) => ({ label: swatch.label ?? "", color: swatch.color ?? "#c8a96e", imageUrl: swatch.imageUrl ?? "", imageVariants: swatch.imageVariants ?? [] })));
    setNotice(""); setEditing(true);
  };
  const field = (key: keyof typeof form, label: string, placeholder = "", type = "text") => <label className="block text-[10px] font-medium text-[#716a60]">{label}<input type={type} value={form[key] as string} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={placeholder} className="mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]" /></label>;
  const parseOptions = (value: string) => value.split(",").map((item) => { const [label, delta] = item.split(":"); return { label: label.trim(), delta: Number(delta) || 0 }; }).filter((item) => item.label);
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setNotice(""); setNoticeIsError(false);
    const configuredSizes = parseOptions(form.sizes);
    const sizeDimensionsToSave = Object.fromEntries(configuredSizes.map(({ label }) => [label, Object.fromEntries((["width", "depth", "height", "top", "weight"] as const).filter((key) => sizeDimensions[label]?.[key]?.trim()).map((key) => [key, sizeDimensions[label][key].trim()]))]).filter(([, dimensions]) => Object.keys(dimensions as object).length > 0));
    const attributes = { dimensions: Object.fromEntries((["width", "depth", "height", "top", "weight"] as const).filter((key) => form[key].trim()).map((key) => [key, form[key].trim()])), sizeDimensions: sizeDimensionsToSave, materials: form.materials.split(",").map((x) => x.trim()).filter(Boolean), materialDetails: Object.fromEntries((["finish", "assembly", "care", "warranty"] as const).filter((key) => form[key].trim()).map((key) => [key, form[key].trim()])), sizes: configuredSizes, badge: form.promotion || null, special_edition: form.special_edition };
    const imageUrls = form.images.split(/\n|,/).map((url) => url.trim()).filter(Boolean);
    try {
      const response = await apiFetch("/api/admin/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, attributes, swatches: swatches.filter((swatch) => swatch.label.trim()).map(({ label, color, imageUrl, imageVariants }) => ({ label: label.trim(), color, ...(imageUrl.trim() ? { imageUrl: imageUrl.trim(), ...(imageVariants?.length ? { imageVariants } : {}) } : {}) })), images: imageUrls.map((url, index) => ({ url, role: index ? "lifestyle" : "product", alt: form.name, storagePath: imageDetails[url]?.storagePath, variants: imageDetails[url]?.variants ?? [] })) }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Product could not be saved.");
      setNotice(form.status === "active"
        ? "Product saved and published in Supabase. It should now be available on the storefront."
        : form.status === "archived"
          ? "Product saved as archived in Supabase. It is hidden from the storefront until you publish it again."
          : "Product saved to Supabase as a draft. It will not appear on the storefront until you enable Publish immediately or change its status to Active.");
      setNoticeIsError(false); setEditing(false); notifyStorefrontDataUpdated(); await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Product could not be saved.";
      const lowerMessage = message.toLowerCase();
      const actionableMessage = /supabase.*not connected|server key is not connected/.test(lowerMessage)
        ? "Product was not saved: the backend's server-only Supabase key is missing or invalid. Check SUPABASE_SECRET_KEY in the backend environment."
        : message;
      setNotice(actionableMessage); setNoticeIsError(true);
    }
    finally { setSaving(false); }
  };
  const changeStatus = async (slug: string, status: string) => {
    const response = await apiFetch("/api/admin/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, status }) });
    const result = await response.json(); if (!response.ok) setError(result.error || "Status update failed."); else { notifyStorefrontDataUpdated(); await load(); }
  };
  const deleteProduct = async (product: AdminProduct) => {
    if (!window.confirm(`Permanently delete ${product.name}? Products with orders or reviews must be archived instead.`)) return;
    setDeletingSlug(product.slug); setError(""); setNotice("");
    try {
      const response = await apiFetch("/api/admin/products", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: product.slug }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Product could not be deleted.");
      notifyStorefrontDataUpdated();
      await load();
      setNotice(result.warning || "Product deleted from the catalogue.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Product could not be deleted."); }
    finally { setDeletingSlug(""); }
  };
  const uploadImages = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    setUploading(true);
    setNotice("");
    try {
      const uploaded: UploadedImage[] = [];
      const failed: string[] = [];
      for (const [index, file] of files.entries()) {
        setUploadProgress(`Optimizing and uploading ${index + 1} of ${files.length}: ${file.name}`);
        try {
          uploaded.push(await uploadOptimizedImage(file, "product", form.slug || form.name, form.name || file.name));
        } catch (cause) {
          failed.push(cause instanceof Error ? cause.message : `${file.name}: upload failed.`);
        }
      }
      if (uploaded.length) {
        setForm((current) => ({ ...current, images: [current.images, ...uploaded.map((image) => image.url)].filter(Boolean).join("\n") }));
        setImageDetails((current) => ({ ...current, ...Object.fromEntries(uploaded.map((image) => [image.url, { storagePath: image.storagePath, variants: image.variants }])) }));
      }
      if (failed.length) {
        setNotice(`${uploaded.length} of ${files.length} images uploaded. ${failed.join(" · ")}`);
        setNoticeIsError(true);
      } else {
        setNotice(`${uploaded.length} image${uploaded.length === 1 ? "" : "s"} optimized and uploaded.`);
        setNoticeIsError(false);
      }
    } finally { setUploading(false); setUploadProgress(""); }
  };
  const uploadSwatchImage = async (index: number, file?: File) => {
    if (!file) return;
    setUploading(true);
    setUploadProgress(`Optimizing and uploading finish image: ${file.name}`);
    setNotice("");
    try {
      const image = await uploadOptimizedImage(file, "color", form.slug || form.name, file.name);
      setSwatches((current) => current.map((swatch, row) => row === index ? { ...swatch, imageUrl: image.url, imageVariants: image.variants } : swatch));
      setNotice("Colour image optimized and uploaded.");
      setNoticeIsError(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Image upload failed.");
      setNoticeIsError(true);
    } finally { setUploading(false); setUploadProgress(""); }
  };
  const beginNewProduct = () => {
    setForm({ name: "", slug: "", sku: "", category_slug: "lamps", subcategory_name: "Table Lamps", short_description: "", description: "", price_bdt: "", cost_price_bdt: "", compare_at_price_bdt: "", inventory_quantity: "0", status: "draft", promotion: "", made_to_order: false, lead_time: "", width: "", depth: "", height: "", top: "", weight: "", materials: "", finish: "", assembly: "", care: "", warranty: "", sizes: "Small:0, Medium:6400, Large:12000", images: "", special_edition: false });
    setSizeDimensions({});
    setImageDetails({});
    setSwatches([{ label: "Natural Oak", color: "#c8a96e", imageUrl: "" }]); setNotice(""); setNoticeIsError(false); setEditing(true);
  };
  return <><SectionHeading title="Products" description="Manage product details, options, inventory, and storefront visibility." action={<Button onClick={beginNewProduct}><Plus size={15} /> Add product</Button>} />
    {error && <div role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-4 text-[12px] text-[#8f493b]">{error}{/not configured/i.test(error) && <p className="mt-1 text-[10px]">Check the frontend Supabase URL and publishable key, backend server key, and database migrations.</p>}</div>}
    {notice && !editing && <div role={noticeIsError ? "alert" : "status"} className={`mb-4 rounded-lg border p-3 text-[11px] ${noticeIsError ? "border-[#ead4ca] bg-[#fff5f0] text-[#8f493b]" : "border-[#dce8d8] bg-[#f2f7ef] text-[#587052]"}`}>{notice}</div>}
    <PanelCard><div className="flex flex-wrap items-center gap-2 border-b border-[#f0ece6] p-4"><div className="w-full sm:max-w-[320px]"><SearchField value={query} onChange={setQuery} placeholder="Search products or SKU…" /></div><span className="ml-auto text-[10px] text-[#9a9388]">{loading ? "Loading…" : `${rows.length} products in Supabase`}</span></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-white text-[9px] uppercase tracking-[.1em] text-[#948c80]"><tr>{["Product", "Category", "Price", "Inventory", "Status", "Storefront", ""].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{rows.map((p) => <tr key={p.id} className="border-t border-[#f3f0ea] text-[11px]"><td className="px-4 py-3"><div className="flex items-center gap-3">{p.product_images?.[0]?.public_url ? <img src={p.product_images[0].public_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <img src="/images/collection-empty.svg" alt="No product photo" className="h-10 w-10 rounded-lg object-cover" />}<div><p className="font-semibold">{p.name}</p><p className="mt-1 text-[9px] text-[#9c958a]">{p.sku || p.slug}</p></div></div></td><td className="px-4 py-3">{p.category} · {p.subcategory}</td><td className="px-4 py-3">{money(Number(p.price_bdt))}</td><td className="px-4 py-3">{p.inventory_quantity}</td><td className="px-4 py-3"><StatusPill>{p.status === "active" ? "Active" : p.status === "archived" ? "Archived" : "Draft"}</StatusPill></td><td className="px-4 py-3"><select value={p.status} onChange={(e) => void changeStatus(p.slug, e.target.value)} className="rounded border border-[#e9e4dc] bg-white p-2 text-[10px]"><option value="draft">Draft</option><option value="active">Publish</option><option value="archived">Archive</option></select></td><td className="px-4 py-3"><div className="flex items-center gap-1"><button onClick={() => editProduct(p)} className="rounded-md px-2 py-1.5 text-[10px] font-semibold text-[#8d6437] hover:bg-white">Edit</button><button disabled={deletingSlug === p.slug} onClick={() => void deleteProduct(p)} className="rounded-md px-2 py-1.5 text-[10px] font-semibold text-[#9d5548] hover:bg-[#fbefec] disabled:opacity-50">{deletingSlug === p.slug ? "Deleting..." : "Delete"}</button></div></td></tr>)}</tbody></table>{!loading && rows.length === 0 && <div className="flex flex-col items-center px-6 py-10 text-center"><img src="/images/collection-empty.svg" alt="" className="mb-3 h-24 w-36 object-contain" /><p className="text-[12px] font-semibold text-[#34312c]">Your product catalogue is empty</p><p className="mt-1 max-w-sm text-[10px] leading-5 text-[#827b70]">Add a product and its photos to make it available in your storefront and homepage selections.</p><Button className="mt-4" onClick={beginNewProduct}><Plus size={13} /> Add your first product</Button></div>}</div></PanelCard>
    {editing && <div role="presentation" className="fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => { if (e.target === e.currentTarget && !uploading) setEditing(false); }}><form onSubmit={save} className="h-full w-full max-w-3xl overflow-y-auto bg-white p-5 shadow-2xl sm:p-8"><div className="flex items-start justify-between"><div><h2 className="text-xl font-semibold">Add storefront product</h2><p className="mt-1 text-[11px] text-[#928a7e]">Product details, size pricing, finishes, dimensions, materials, and product media.</p></div><button type="button" disabled={uploading} aria-label="Close product editor" onClick={() => setEditing(false)} className="rounded-md p-2 text-[#716a60] hover:bg-[#f5f3ef] disabled:cursor-wait disabled:opacity-40"><X size={18} /></button></div>
      {notice && <div role={noticeIsError ? "alert" : "status"} aria-live="polite" className={`mt-4 rounded-lg border p-3 text-[11px] ${noticeIsError ? "border-[#ead4ca] bg-[#fff5f0] text-[#8f493b]" : "border-[#dce8d8] bg-[#f2f7ef] text-[#587052]"}`}>{notice}</div>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">{field("name", "Product name", "Cortez Outdoor Table")}{field("slug", "URL slug (optional)", "cortez-outdoor-table")}{field("sku", "SKU", "CL-0001")}<label className="block text-[10px] font-medium text-[#716a60]">Department<select value={form.category_slug} onChange={(e) => setForm({ ...form, category_slug: e.target.value })} className="mt-1.5 h-10 w-full rounded-lg border px-3 text-[11px]">{[["lamps","Lamps"],["mirrors","Mirrors"],["tables","Tables"],["shades","Shades"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label><label className="block text-[10px] font-medium text-[#716a60]">Subcategory<input value={form.subcategory_name} onChange={(e) => setForm({ ...form, subcategory_name: e.target.value })} placeholder="e.g. Table Lamps" className="mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]" /></label>{field("price_bdt", "Selling price (BDT)", "35300", "number")}{field("cost_price_bdt", "Unit cost (BDT)", "21000", "number")}{field("compare_at_price_bdt", "Original price (optional)", "47300", "number")}{field("inventory_quantity", "Stock quantity", "0", "number")}{field("lead_time", "Made to order lead time", "4–6 weeks")}<label className="block text-[10px] font-medium text-[#716a60]">Collection filter<select value={form.promotion} onChange={(event) => setForm({ ...form, promotion: event.target.value })} className="mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px]"><option value="">None</option><option value="new">New Arrivals</option><option value="sale">Hot Deals</option></select><span className="mt-1 block text-[9px] font-normal text-[#928a7e]">Controls the New Arrivals / Hot Deals filters on collection pages.</span></label></div>
      <label className="mt-4 block text-[10px] font-medium text-[#716a60]">Short description<input value={form.short_description} onChange={(e) => setForm({ ...form, short_description: e.target.value })} className="mt-1.5 h-10 w-full rounded-lg border px-3 text-[11px]" /></label><label className="mt-4 block text-[10px] font-medium text-[#716a60]">Full description<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1.5 w-full rounded-lg border p-3 text-[11px]" /></label>
      <h3 className="mt-5 text-[12px] font-semibold text-[#222]">Default dimensions</h3><p className="mt-1 text-[10px] text-[#777]">Used as a fallback for sizes that do not have their own dimensions.</p><div className="mt-3 grid gap-4 sm:grid-cols-2">{field("width", "Width", "55 cm")}{field("depth", "Depth", "45 cm")}{field("height", "Height", "52 cm")}{field("top", "Top / surface", "Solid surface")}{field("weight", "Weight", "8 kg")}</div>
      {parseOptions(form.sizes).map(({ label }) => <section key={label} className="mt-4 rounded-xl border border-[#eee8df] bg-[#fcfbf9] p-4"><h4 className="text-[11px] font-semibold text-[#48443d]">{label} dimensions</h4><p className="mt-1 text-[9px] text-[#928a7e]">These values appear when customers select {label}.</p><div className="mt-3 grid gap-3 sm:grid-cols-2">{([ ["width", "Width", "55 cm"], ["depth", "Depth", "45 cm"], ["height", "Height", "52 cm"], ["top", "Top / surface", "Solid surface"], ["weight", "Weight", "8 kg"] ] as const).map(([key, title, placeholder]) => <label key={key} className="block text-[10px] font-medium text-[#716a60]">{title}<input value={sizeDimensions[label]?.[key] ?? ""} onChange={(event) => setSizeDimensions((current) => ({ ...current, [label]: { ...current[label], [key]: event.target.value } }))} placeholder={placeholder} className="mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]" /></label>)}</div></section>)}
      <h3 className="mt-5 text-[12px] font-semibold text-[#222]">Materials and care details</h3><p className="mt-1 text-[10px] text-[#777]">Materials also powers the storefront material filter. Add colour options in the palette below.</p><div className="mt-3 grid gap-4 sm:grid-cols-2">{field("materials", "Materials (comma separated)", "Solid wood, marble, or metal")}{field("finish", "Finish", "Hand-finished surface")}{field("assembly", "Assembly", "Simple home assembly")}{field("care", "Care", "Wipe with a soft dry cloth")}{field("warranty", "Warranty", "1-year quality cover")}{field("sizes", "Sizes and price adjustment (Label:BDT delta, comma separated)", "Small:0, Medium:6400, Large:12000")}</div>
            <section className="mt-5 rounded-xl border border-[#eee8df] bg-white p-4"><div className="mb-3 flex items-start justify-between gap-3"><div><h3 className="text-[12px] font-semibold text-[#48443d]">Colour finishes</h3><p className="mt-1 text-[10px] text-[#928a7e]">Choose a finish name, swatch colour, and the product photo customers should see for that finish.</p></div><button type="button" disabled={uploading} onClick={() => setSwatches((current) => [...current, { label: "", color: "#c8a96e", imageUrl: "" }])} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#e8dfd2] bg-white px-3 py-2 text-[10px] font-medium text-[#805d35] disabled:cursor-wait disabled:opacity-60"><Plus size={13} /> Add finish</button></div><div className="space-y-3">{swatches.map((swatch, index) => <div key={index} className="grid gap-2 rounded-lg border border-[#eee8df] bg-white p-3 sm:grid-cols-[minmax(0,1fr)_88px_minmax(190px,auto)_auto] sm:items-center"><label className="block text-[9px] font-medium text-[#716a60]">Finish name<input value={swatch.label} onChange={(event) => setSwatches((current) => current.map((item, row) => row === index ? { ...item, label: event.target.value } : item))} placeholder="Natural Oak" className="mt-1 h-9 w-full rounded-md border border-[#e9e4dc] px-2 text-[11px] outline-none focus:border-[#c9a06a]" /></label><label className="block text-[9px] font-medium text-[#716a60]">Swatch<input type="color" value={swatch.color} onChange={(event) => setSwatches((current) => current.map((item, row) => row === index ? { ...item, color: event.target.value } : item))} className="mt-1 h-9 w-full rounded-md border border-[#e9e4dc] bg-white p-1" /></label><div><label className={"inline-flex min-h-10 min-w-[190px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#dcd3c6] bg-white px-3 text-[10px] font-medium text-[#514a40] shadow-sm transition " + (uploading ? "pointer-events-none opacity-60" : "hover:border-[#b99a70] hover:bg-[#faf8f4]")}><FileImage size={14} />{uploading ? "Uploading..." : swatch.imageUrl ? "Replace finish image" : "Choose finish image"}<input type="file" accept={imageAccept} disabled={uploading} aria-label={`Upload image for ${swatch.label || "finish"}`} onChange={(event) => { void uploadSwatchImage(index, event.target.files?.[0]); event.target.value = ""; }} className="sr-only" /></label></div><div className="flex items-center gap-2">{swatch.imageUrl && <><img src={swatch.imageUrl} alt={`${swatch.label || "Finish"} preview`} className="h-9 w-9 rounded-md object-cover" /><button type="button" disabled={uploading} onClick={() => setSwatches((current) => current.map((item, row) => row === index ? { ...item, imageUrl: "" } : item))} className="text-[9px] text-[#8d6437] disabled:opacity-50">Remove image</button></>}<button type="button" aria-label="Remove colour finish" disabled={swatches.length === 1 || uploading} onClick={() => setSwatches((current) => current.filter((_, row) => row !== index))} className="rounded-md px-2 py-2 text-[#948c80] hover:bg-white disabled:opacity-30"><X size={14} /></button></div></div>)}</div></section>
      <section className="mt-5 rounded-xl border border-[#eee8df] bg-[#fcfbf9] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[12px] font-semibold text-[#34312c]">Product images</h3>
            <p className="mt-1 text-[10px] text-[#827b70]">Phone, web, and camera images including HEIC and common DSLR RAW files. Up to 50 MB each; optimized automatically. The first image is the main product photo.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] text-[#827b70]">{form.images.split(/\n|,/).filter(Boolean).length} selected</span>
            <label className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#dcd3c6] bg-white px-3 text-[11px] font-medium text-[#514a40] shadow-sm transition hover:border-[#b99a70] hover:bg-[#faf8f4] focus-within:ring-2 focus-within:ring-[#c9a06a] ${uploading ? "pointer-events-none opacity-60" : ""}`}>
              <FileImage size={14} />{uploading ? "Uploading..." : "Choose files"}
              <input type="file" accept={imageAccept} multiple disabled={uploading} aria-label="Choose product images" onChange={(event) => void uploadImages(event)} className="sr-only" />
            </label>
          </div>
        </div>
        {uploading && <AdminProgress label={uploadProgress || "Optimizing and uploading product images…"} />}
        {!form.images && <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-[#ddd3c5] bg-[#fbfaf8] px-5 py-7 text-center"><img src="/images/collection-empty.svg" alt="" className="mb-2 h-20 w-28 object-contain" /><p className="text-[11px] font-medium text-[#625a4f]">Product photos will appear here</p><p className="mt-1 text-[9px] text-[#928a7f]">Upload one or more images to preview and order them.</p></div>}
        {form.images && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {form.images.split(/\n|,/).filter(Boolean).map((url, index) => <div key={`${url}-${index}`} className="group relative overflow-hidden rounded-lg border border-[#e9e4dc] bg-white">
            <img src={url.trim()} alt={`${form.name || "Product"} photo ${index + 1}`} loading="lazy" decoding="async" className="h-28 w-full object-cover" />
            <div className="flex items-center justify-between gap-2 px-2.5 py-2"><span className="truncate text-[9px] text-[#827b70]">{index === 0 ? "Main product photo" : `Product photo ${index + 1}`}</span><button type="button" aria-label={`Remove product image ${index + 1}`} onClick={() => setForm((current) => ({ ...current, images: current.images.split(/\n|,/).map((item) => item.trim()).filter(Boolean).filter((_, itemIndex) => itemIndex !== index).join("\n") }))} className="shrink-0 rounded-md px-2 py-1 text-[9px] font-medium text-[#8c554b] hover:bg-[#fbefec]">Remove</button></div>
          </div>)}
        </div>}
      </section><div className="mt-4 flex flex-wrap gap-5 text-[11px]"><label><input type="checkbox" checked={form.made_to_order} onChange={(e) => setForm({ ...form, made_to_order: e.target.checked })} /> Made to order</label><label><input type="checkbox" checked={form.special_edition} onChange={(e) => setForm({ ...form, special_edition: e.target.checked })} /> Special edition</label><label><input type="checkbox" checked={form.status === "active"} onChange={(e) => setForm({ ...form, status: e.target.checked ? "active" : "draft" })} /> Publish immediately</label></div><div className="sticky bottom-0 mt-6 flex justify-end gap-2 border-t bg-white py-4"><Button variant="secondary" disabled={uploading} onClick={() => setEditing(false)}>Cancel</Button><Button className="min-w-[140px]" type="submit" disabled={saving || uploading} loading={showSaving} successLabel="Saved">{saving ? "Saving…" : "Save product"}</Button></div></form></div>}
  </>;
}

type AdminCategory = { id: string; name: string; slug: string; parent_id: string | null; is_fixed: boolean; is_active: boolean; sort_order: number };

function CategoriesPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [activeId, setActiveId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingName, setEditingName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newName, setNewName] = useState("");
  useEffect(() => {
    apiFetch("/api/admin/categories", { cache: "no-store" })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Could not load categories."); return result.categories as AdminCategory[]; })
      .then((rows) => { setCategories(rows); setActiveId((current) => current || rows.find((category) => !category.parent_id)?.id || ""); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load categories."))
      .finally(() => setLoading(false));
  }, []);
  const parents = categories.filter((category) => !category.parent_id);
  const selected = parents.find((category) => category.id === activeId) ?? parents[0];
  const children = categories.filter((category) => category.parent_id === selected?.id);
  const createCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!selected || !name) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await apiFetch("/api/admin/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parentId: selected.id, name }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create this subcategory.");
      setCategories((rows) => [...rows, result.category]);
      setNewName("");
      notifyStorefrontDataUpdated();
      setNotice(`${result.category.name} was added to ${selected.name}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create this subcategory."); }
    finally { setSaving(false); }
  };
  const saveRename = async () => {
    if (!editingId || !editingName.trim()) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await apiFetch("/api/admin/categories", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingId, name: editingName.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not rename this subcategory.");
      setCategories((rows) => rows.map((category) => category.id === editingId ? result.category : category));
      notifyStorefrontDataUpdated();
      setNotice("Subcategory renamed. The storefront will use the new name.");
      setEditingId(""); setEditingName("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not rename this subcategory."); }
    finally { setSaving(false); }
  };
  const removeCategory = async (category: AdminCategory) => {
    if (!window.confirm(`Remove “${category.name}”? Products assigned to it must be reassigned first.`)) return;
    setDeletingId(category.id); setError(""); setNotice("");
    try {
      const response = await apiFetch("/api/admin/categories", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: category.id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not remove this subcategory.");
      setCategories((rows) => rows.filter((item) => item.id !== category.id));
      notifyStorefrontDataUpdated();
      setNotice("Subcategory removed from navigation and the storefront.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not remove this subcategory."); }
    finally { setDeletingId(""); }
  };
  return <>
    <SectionHeading title="Categories" description="Rename or remove subcategories shown across product listings and navigation. Main departments are protected." />
    {error && <div role="alert" className="mb-3 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#9d5548]">{error}</div>}
    {notice && <p role="status" className="mb-3 rounded-lg border border-[#dce8d8] bg-[#f2f7ef] p-3 text-[11px] text-[#587052]">{notice}</p>}
    <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{parents.map((category) => <button key={category.id} onClick={() => setActiveId(category.id)} className={`rounded-xl border p-4 text-left transition ${activeId === category.id ? "border-[#171717] bg-white" : "border-[#e5e5e5] bg-white hover:border-[#bdbdbd]"}`}><span className="flex items-center justify-between"><span className="text-[12px] font-semibold text-[#222]">{category.name}</span><LockKeyhole size={13} className="text-[#737373]" /></span><span className="mt-2 block text-[10px] text-[#737373]">{categories.filter((item) => item.parent_id === category.id).length} subcategories · Fixed</span></button>)}</div>
    <PanelCard><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e5e5] px-5 py-4"><div><h2 className="text-[13px] font-semibold text-[#222]">Subcategories in {selected?.name ?? "department"}</h2><p className="mt-1 text-[10px] text-[#737373]">Renaming keeps the saved category link stable.</p></div><span className="rounded-md bg-[#f3f3f3] px-2.5 py-1.5 text-[10px] text-[#555]">Department name fixed</span></div>
      <form onSubmit={(event) => void createCategory(event)} className="flex flex-wrap gap-2 border-b border-[#f0ece6] bg-[#fbfaf8] p-4"><label className="sr-only" htmlFor="new-subcategory-name">New subcategory name</label><input id="new-subcategory-name" maxLength={80} value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={`Add a subcategory to ${selected?.name ?? "this department"}`} className="h-10 min-w-[220px] flex-1 rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] outline-none focus:border-[#a77b43] focus:ring-2 focus:ring-[#a77b43]/15" /><Button type="submit" disabled={saving || !newName.trim() || !selected}><Plus size={13} />{saving ? "Adding…" : "Add subcategory"}</Button></form>
      {loading ? <p className="p-6 text-center text-[11px] text-[#737373]">Loading categories…</p> : children.length ? <div className="divide-y divide-[#ededed]">{children.map((category) => <div key={category.id} className="flex flex-wrap items-center gap-3 px-5 py-4"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f3f3f3] text-[#555]"><Tag size={15} /></div>{editingId === category.id ? <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2"><input autoFocus maxLength={80} value={editingName} onChange={(event) => setEditingName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveRename(); } if (event.key === "Escape") setEditingId(""); }} className="h-10 min-w-[180px] flex-1 rounded-lg border border-[#d5d5d5] px-3 text-[12px] text-[#222] outline-none focus:border-black" /><Button disabled={saving || !editingName.trim()} onClick={() => void saveRename()}>{saving ? "Saving…" : "Save name"}</Button><Button variant="secondary" disabled={saving} onClick={() => setEditingId("")}>Cancel</Button></div> : <div className="min-w-0 flex-1"><p className="text-[11px] font-semibold text-[#222]">{category.name}</p><p className="mt-1 text-[9px] text-[#737373]">/{selected?.slug}/{category.slug}</p></div>}{editingId !== category.id && <><StatusPill>{category.is_active ? "Active" : "Archived"}</StatusPill><Button variant="secondary" className="min-h-8 px-3 text-[10px]" onClick={() => { setEditingId(category.id); setEditingName(category.name); setError(""); }}>Rename</Button><Button variant="quiet" className="min-h-8 px-3 text-[10px] text-[#9d5548]" disabled={saving || deletingId === category.id} onClick={() => void removeCategory(category)}><Trash2 size={12} />{deletingId === category.id ? "Removing..." : "Remove"}</Button></>}</div>)}</div> : <div className="flex flex-col items-center px-6 py-9 text-center"><img src="/images/collection-empty.svg" alt="" className="mb-3 h-24 w-36 object-contain" /><p className="text-[12px] font-semibold text-[#34312c]">No subcategories yet</p><p className="mt-1 max-w-sm text-[10px] leading-5 text-[#827b70]">Add a subcategory above, then assign products to it from the product editor.</p></div>}
    </PanelCard>
    <p className="mt-3 flex items-center gap-2 text-[10px] text-[#737373]"><LockKeyhole size={12} /> Main departments cannot be renamed or removed. Reassign products before removing a subcategory.</p>
  </>;
}
type AdminCustomer = { id: string; name: string; email: string; phone: string; orders: number; spent: number; joined: string; status: string };

function CustomersPage() {
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/customers", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Customers could not be loaded.");
        return result.customers as AdminCustomer[];
      })
      .then((data) => { if (active) setCustomers(data ?? []); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Customers could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const list = customers.filter((customer) => [customer.name, customer.email, customer.phone].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <>
    <SectionHeading title="Customers" description="Registered customers and their confirmed store history." />
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    <PanelCard>
      <div className="border-b border-[#f0ece6] p-4"><div className="max-w-[320px]"><SearchField value={query} onChange={setQuery} placeholder="Search customers..." /></div></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[650px] text-left">
          <thead className="bg-white text-[9px] uppercase tracking-[.1em] text-[#948c80]"><tr>{["Customer", "Orders", "Total spent", "Joined", "Segment"].map((label) => <th key={label} className="px-5 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody>{list.map((customer) => <tr key={customer.id} className="border-t border-[#f3f0ea] text-[11px]">
            <td className="px-5 py-4"><p className="font-semibold text-[#48443d]">{customer.name}</p><p className="mt-1 text-[9px] text-[#9c958a]">{customer.email}{customer.phone ? " | " + customer.phone : ""}</p></td>
            <td className="px-5 py-4 text-[#625d55]">{customer.orders}</td>
            <td className="px-5 py-4 font-semibold text-[#48443d]">{money(customer.spent)}</td>
            <td className="px-5 py-4 text-[#756f65]">{customer.joined ? new Date(customer.joined).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "2-digit" }) : "N/A"}</td>
            <td className="px-5 py-4"><StatusPill>{customer.status}</StatusPill></td>
          </tr>)}</tbody>
        </table>
        {loading && <p role="status" className="p-10 text-center text-xs text-[#928a7f]">Loading customers...</p>}
        {!loading && !list.length && <p className="p-10 text-center text-xs text-[#928a7f]">{error ? "Customer records are unavailable." : "No matching customer accounts."}</p>}
      </div>
    </PanelCard>
  </>;
}

function ReviewsPage() {
  const [items, setItems] = useState<AdminReview[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch("/api/reviews?admin=1", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load reviews.");
        return result as { reviews: AdminReview[] };
      })
      .then((result) => { if (active) { setItems(result.reviews); setError(""); } })
      .catch((fetchError: unknown) => { if (active) setError(fetchError instanceof Error ? fetchError.message : "Could not load reviews."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const moderate = async (review: AdminReview, status: AdminReview["status"]) => {
    setBusyId(review.id);
    setNotice("");
    try {
      const response = await apiFetch("/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: review.id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update this review.");
      setItems((current) => current.map((item) => item.id === review.id ? { ...item, status } : item));
      setNotice(status === "published" ? "Review approved and visible on the product page." : status === "hidden" ? "Review hidden from the storefront." : "Review returned to pending.");
    } catch (moderationError) {
      setError(moderationError instanceof Error ? moderationError.message : "Could not update this review.");
    } finally {
      setBusyId("");
    }
  };

  const filtered = filter === "all" ? items : items.filter((item) => item.status === filter);
  const published = items.filter((item) => item.status === "published");
  const average = published.length ? published.reduce((sum, item) => sum + item.rating, 0) / published.length : 0;
  const stats = [
    { label: "Average published rating", value: published.length ? `${average.toFixed(1)} / 5` : "—" },
    { label: "Published reviews", value: String(published.length) },
    { label: "Awaiting approval", value: String(items.filter((item) => item.status === "pending").length) },
  ];

  return <>
    <SectionHeading title="Reviews" description="Approve customer reviews before they appear on product pages." />
    <div className="mb-4 grid gap-3 sm:grid-cols-3">{stats.map((item) => <PanelCard key={item.label} className="p-4"><p className="text-[10px] text-[#8f887e]">{item.label}</p><p className="mt-2 text-[20px] font-semibold text-[#34312c]">{item.value}</p></PanelCard>)}</div>
    <PanelCard>
      <div className="flex flex-wrap items-center gap-3 border-b border-[#f0ece6] p-4"><label className="text-[10px] font-medium text-[#716a60]">Show <select value={filter} onChange={(event) => setFilter(event.target.value)} className="ml-2 h-9 rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139]"><option value="all">All reviews</option><option value="pending">Awaiting approval</option><option value="published">Published</option><option value="hidden">Hidden</option></select></label><span className="ml-auto text-[10px] text-[#9a9388]">{items.length} total reviews</span></div>
      {(error || notice) && <p role={error ? "alert" : "status"} className={`mx-4 mt-4 rounded-lg px-3 py-2.5 text-[11px] ${error ? "bg-[#fbefec] text-[#9d5548]" : "bg-[#f1f6ee] text-[#587052]"}`}>{error || notice}</p>}
      {loading ? <div className="p-10 text-center text-xs text-[#928a7f]">Loading customer reviews…</div> : filtered.length === 0 ? <div className="p-10 text-center"><p className="text-[13px] font-medium text-[#48443d]">{error ? "Reviews are not connected" : "No reviews here yet"}</p><p className="mt-1 text-[11px] text-[#928a7f]">{error || "Customer submissions will appear here for approval."}</p></div> : <div className="divide-y divide-[#f3f0ea]">{filtered.map((review) => {
        const productName = review.product_slug?.split("-").filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(" ") || "Product";
        return <article key={review.id} className="p-4 sm:p-5"><div className="flex flex-wrap items-start gap-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-[#91683b]">{review.customer_name.slice(0, 1).toUpperCase()}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><p className="text-[12px] font-semibold text-[#454139]">{review.customer_name}</p><span className="text-[10px] text-[#aaa297]">· {new Date(review.created_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" })} · {productName}</span></div><p className="mt-2 text-[11px] font-medium tracking-[.06em] text-[#b88a45]">{"★".repeat(review.rating)}<span className="text-[#e8e2d8]">{"★".repeat(5 - review.rating)}</span><span className="ml-2 tracking-normal text-[#827b70]">{review.rating}/5</span></p>{review.title && <h3 className="mt-2 text-[12px] font-semibold text-[#454139]">{review.title}</h3>}<p className="mt-1.5 whitespace-pre-wrap text-[12px] leading-5 text-[#6f695f]">{review.body}</p></div><StatusPill>{review.status === "published" ? "Published" : review.status === "pending" ? "Pending" : "Hidden"}</StatusPill></div><div className="mt-4 flex flex-wrap justify-end gap-2">{review.status !== "published" && <Button disabled={busyId === review.id} onClick={() => void moderate(review, "published")}><Check size={14} /> Approve &amp; publish</Button>}{review.status !== "hidden" && <Button variant="secondary" disabled={busyId === review.id} onClick={() => void moderate(review, "hidden")}><X size={14} /> Hide</Button>}{review.status !== "pending" && <Button variant="quiet" disabled={busyId === review.id} onClick={() => void moderate(review, "pending")}>Return to pending</Button>}</div></article>;
      })}</div>}
    </PanelCard>
  </>;
}

function CustomRequestsPage() {
  const [requests, setRequests] = useState<CustomRequestRecord[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All requests");
  const [view, setView] = useState<"active" | "archive">("active");
  const [selected, setSelected] = useState<CustomRequestRecord | null>(null);
  const [source, setSource] = useState<"loading" | "unavailable" | "live">("loading");
  const [notice, setNotice] = useState("Loading submitted requests…");
  const [refreshKey, setRefreshKey] = useState(0);
  const [statusError, setStatusError] = useState("");
  const [statusSuccess, setStatusSuccess] = useState("");
  const [savingStatusId, setSavingStatusId] = useState("");

  useEffect(() => {
    let active = true;
    setSource("loading");
    setNotice("Loading submitted requests…");
    apiFetch("/api/custom-requests?view=" + view, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load requests.");
        return result as { requests: CustomRequestRecord[] };
      })
      .then((result) => {
        if (!active) return;
        setRequests(result.requests);
        setSource("live");
        setNotice("");
      })
      .catch((reason) => {
        if (active) {
          setRequests([]);
          setSource("unavailable");
          setNotice(reason instanceof Error ? reason.message : "Customer requests could not be loaded. Check the database connection and try again.");
        }
      });
    return () => { active = false; };
  }, [refreshKey, view]);

  const viewRequests = requests.filter((request) => Boolean(request.archived_at) === (view === "archive"));
  const filtered = viewRequests.filter((request) => {
    const matchesText = [request.request_number, request.full_name, request.email ?? "", request.phone].join(" ").toLowerCase().includes(query.toLowerCase());
    return matchesText && (filter === "All requests" || request.status.toLowerCase() === filter.toLowerCase());
  });
  const displayStatus = (status: string) => status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  const displayDate = (date: string) => new Date(date).toLocaleString("en-BD", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const requestStatusOptions = (request: CustomRequestRecord) => {
    const next: Record<string, string[]> = {
      new: ["reviewing", "declined", "cancelled"],
      pending: ["reviewing", "confirmed", "declined", "cancelled"],
      reviewing: ["quoted", "declined", "cancelled"],
      quoted: ["confirmed", "declined", "cancelled"],
      confirmed: ["processing", "cancelled"],
      processing: ["shipped", "completed", "cancelled"],
      shipped: ["delivered"],
      delivered: ["completed"],
    };
    return [...new Set([request.status, ...(next[request.status] ?? [])])];
  };

  const changeRequestStatus = async (request: CustomRequestRecord, status: string) => {
    if (source !== "live" || view === "archive" || status === request.status) return;
    const quoteValue = status === "quoted" ? window.prompt("Enter the customer quote amount in BDT:", request.quoted_price_bdt == null ? "" : String(request.quoted_price_bdt)) : null;
    if (status === "quoted" && (quoteValue == null || !quoteValue.trim() || !Number.isFinite(Number(quoteValue)) || Number(quoteValue) < 0)) return;
    setSavingStatusId(request.id);
    setStatusError("");
    setStatusSuccess("");
    try {
      const response = await apiFetch("/api/custom-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: request.id, status, ...(status === "quoted" ? { quoted_price_bdt: Number(quoteValue) } : {}) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Request status could not be updated.");
      const event: StatusEvent = { id: crypto.randomUUID(), from_status: request.status, to_status: status, actor_email: "You", note: null, created_at: new Date().toISOString() };
      setRequests((current) => current.map((item) => item.id === request.id ? { ...item, status, quoted_price_bdt: status === "quoted" ? Number(quoteValue) : item.quoted_price_bdt, custom_request_status_events: [event, ...(item.custom_request_status_events ?? [])] } : item));
      setSelected((current) => current?.id === request.id ? { ...current, status, quoted_price_bdt: status === "quoted" ? Number(quoteValue) : current.quoted_price_bdt, custom_request_status_events: [event, ...(current.custom_request_status_events ?? [])] } : current);
      setStatusSuccess(status === "quoted" ? "Quote saved for request CR-" + request.request_number + "." : "Request status updated to " + displayStatus(status) + ".");
    } catch (reason) {
      setStatusError(reason instanceof Error ? reason.message : "Request status could not be updated.");
    } finally {
      setSavingStatusId("");
    }
  };

  const setRequestArchiveState = async (request: CustomRequestRecord, action: "archive" | "restore") => {
    if (source !== "live") return;
    if (action === "archive" && !window.confirm("Archive request CR-" + request.request_number + "? You can restore it later.")) return;
    setSavingStatusId(request.id);
    setStatusError("");
    setStatusSuccess("");
    try {
      const response = await apiFetch("/api/custom-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: request.id, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The request archive could not be updated.");
      setRequests((current) => current.map((item) => item.id === request.id ? { ...item, archived_at: action === "archive" ? new Date().toISOString() : null } : item));
      setSelected((current) => current?.id === request.id ? null : current);
      setStatusSuccess(action === "archive" ? "Request moved to Archive. You can restore it there." : "Request restored to the active inbox.");
    } catch (reason) {
      setStatusError(reason instanceof Error ? reason.message : "The request archive could not be updated.");
    } finally {
      setSavingStatusId("");
    }
  };

  const permanentlyDeleteRequest = async (request: CustomRequestRecord) => {
    if (source !== "live" || !window.confirm("Permanently delete request CR-" + request.request_number + " and its reference photos? This cannot be undone.")) return;
    setSavingStatusId(request.id);
    setStatusError("");
    setStatusSuccess("");
    try {
      const response = await apiFetch("/api/custom-requests", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: request.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The request could not be permanently deleted.");
      setRequests((current) => current.filter((item) => item.id !== request.id));
      setSelected((current) => current?.id === request.id ? null : current);
      setStatusSuccess(result.warning || "Request and its reference photos were permanently deleted.");
    } catch (reason) {
      setStatusError(reason instanceof Error ? reason.message : "The request could not be permanently deleted.");
    } finally {
      setSavingStatusId("");
    }
  };

  const requestActions = (request: CustomRequestRecord) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => setSelected(request)} className="rounded-md px-2 py-1.5 text-[10px] font-semibold text-[#8d6437] hover:bg-white"><Eye size={13} className="mr-1 inline" />View</button>
      {view === "active"
        ? <button type="button" disabled={source !== "live" || savingStatusId === request.id} onClick={() => void setRequestArchiveState(request, "archive")} className="rounded-md px-2 py-1.5 text-[10px] font-semibold text-[#705a3c] hover:bg-white disabled:opacity-50">{savingStatusId === request.id ? "Saving?" : "Archive"}</button>
        : <>
          <button type="button" disabled={source !== "live" || savingStatusId === request.id} onClick={() => void setRequestArchiveState(request, "restore")} className="rounded-md px-2 py-1.5 text-[10px] font-semibold text-[#587052] hover:bg-white disabled:opacity-50">{savingStatusId === request.id ? "Saving?" : "Restore"}</button>
          <button type="button" disabled={source !== "live" || savingStatusId === request.id} onClick={() => void permanentlyDeleteRequest(request)} className="rounded-md px-2 py-1.5 text-[10px] font-semibold text-[#9d5548] hover:bg-[#fbefec] disabled:opacity-50">Delete permanently</button>
        </>}
    </div>
  );

  return <>
    <SectionHeading title="Custom requests" description="Customer ideas, reference photos, and contact details in one inbox." action={<Button variant="secondary" onClick={() => setRefreshKey((key) => key + 1)}><Activity size={14} /> Refresh inbox</Button>} />
    {notice && <div className="mb-4 rounded-lg border border-[#ece6dd] bg-white px-4 py-3 text-[11px] text-[#8b8479]">{notice}</div>}
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Custom request views">
      <Button variant={view === "active" ? "primary" : "secondary"} onClick={() => { setSelected(null); setView("active"); }}>Active requests</Button>
      <Button variant={view === "archive" ? "primary" : "secondary"} onClick={() => { setSelected(null); setView("archive"); }}>Archive</Button>
    </div>
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      {[
        { label: view === "archive" ? "Archived requests" : "Total requests", value: String(viewRequests.length) },
        { label: view === "archive" ? "Statuses preserved" : "New to review", value: view === "archive" ? "Yes" : String(viewRequests.filter((request) => request.status === "new").length) },
        { label: "With reference photos", value: String(viewRequests.filter((request) => request.images.length > 0).length) },
      ].map((item) => <PanelCard key={item.label} className="p-4"><p className="text-[10px] text-[#8f887e]">{item.label}</p><p className="mt-2 text-[20px] font-semibold text-[#34312c]">{item.value}</p></PanelCard>)}
    </div>
    {statusError && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{statusError}</p>}
    {statusSuccess && <p role="status" className="mb-4 rounded-lg border border-[#dce8d8] bg-[#f2f7ef] p-3 text-[11px] text-[#587052]">{statusSuccess}</p>}
    <PanelCard className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#f0ece6] p-4">
        <div className="w-full sm:max-w-[320px]"><SearchField value={query} onChange={setQuery} placeholder="Search name, email, or request?" /></div>
        <select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#5a554d] outline-none sm:w-auto">
          <option>All requests</option><option value="new">New</option><option value="reviewing">Reviewing</option><option value="quoted">Quoted</option><option value="completed">Completed</option><option value="declined">Declined</option><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="processing">Processing</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option>
        </select>
        <span className="ml-auto text-[10px] text-[#9a9388]">{filtered.length} requests</span>
      </div>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[930px] text-left">
          <thead className="bg-white text-[9px] uppercase tracking-[.1em] text-[#948c80]"><tr>{["Request", "Customer", "Submitted", "References", "Status", "Actions"].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody>{filtered.map((request) => <tr key={request.id} className="border-t border-[#f3f0ea] text-[11px] hover:bg-white">
            <td className="px-4 py-4 font-semibold text-[#48443d]">CR-{String(request.request_number).replace(/^CR-/, "")}<p className="mt-1 max-w-[210px] truncate text-[9px] font-normal text-[#9c958a]">{request.description}</p></td>
            <td className="px-4 py-4"><p className="font-medium text-[#48443d]">{request.full_name}</p><p className="mt-1 text-[9px] text-[#9c958a]">{request.phone}</p></td>
            <td className="px-4 py-4 text-[#756f65]">{displayDate(request.created_at)}</td>
            <td className="px-4 py-4 text-[#756f65]">{request.images.length ? request.images.length + (request.images.length === 1 ? " photo" : " photos") : "None"}</td>
            <td className="px-4 py-4"><select aria-label={"Status for request " + request.request_number} value={request.status} disabled={source !== "live" || view === "archive" || savingStatusId === request.id} onChange={(event) => void changeRequestStatus(request, event.target.value)} className="h-9 max-w-full rounded-md border border-[#e9e4dc] bg-white px-2 text-[10px] text-[#48443d] disabled:opacity-60">{requestStatusOptions(request).map((status) => <option key={status} value={status}>{displayStatus(status)}</option>)}</select></td>
            <td className="px-4 py-4">{requestActions(request)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="space-y-3 p-3 sm:hidden">
        {filtered.map((request) => <article key={request.id} className="min-w-0 rounded-lg border border-[#eee8df] p-3">
          <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] font-semibold text-[#48443d]">CR-{String(request.request_number).replace(/^CR-/, "")}</p><p className="mt-1 break-words text-[12px] font-medium text-[#34312c]">{request.full_name}</p><p className="mt-1 break-all text-[10px] text-[#8c857b]">{request.phone}{request.email ? " ? " + request.email : ""}</p></div><span className="shrink-0 text-[9px] text-[#8c857b]">{request.images.length} photos</span></div>
          <p className="mt-2 text-[10px] text-[#8c857b]">{displayDate(request.created_at)}</p>
          <label className="mt-3 block text-[10px] font-medium text-[#716a60]">Request status<select aria-label={"Status for request " + request.request_number} value={request.status} disabled={source !== "live" || view === "archive" || savingStatusId === request.id} onChange={(event) => void changeRequestStatus(request, event.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[12px] text-[#48443d] disabled:opacity-60">{requestStatusOptions(request).map((status) => <option key={status} value={status}>{displayStatus(status)}</option>)}</select></label>
          <div className="mt-2">{requestActions(request)}</div>
        </article>)}
      </div>
      {!filtered.length && <div className="p-10 text-center text-xs text-[#928a7f]">{source === "loading" ? "Loading customer requests…" : source === "unavailable" ? "Requests could not be loaded." : "No requests match your search."}</div>}
    </PanelCard>
    {selected && <div role="presentation" className="fixed inset-0 z-50 flex justify-end bg-[#28241f]/35 backdrop-blur-[1px]" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
      <aside role="dialog" aria-modal="true" aria-label={"Request from " + selected.full_name} className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#ece6dd] bg-white/95 px-4 py-3 backdrop-blur sm:px-7 sm:py-4">
          <div><p className="text-[9px] font-medium uppercase tracking-[.15em] text-[#a77b47]">Custom request</p><h2 className="mt-1 text-[18px] font-semibold text-[#302d27]">CR-{String(selected.request_number).replace(/^CR-/, "")}</h2></div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Custom request status" value={selected.status} disabled={source !== "live" || view === "archive" || savingStatusId === selected.id} onChange={(event) => void changeRequestStatus(selected, event.target.value)} className="h-10 max-w-[185px] rounded-lg border border-[#e9e4dc] bg-white px-2 text-[11px] text-[#48443d] disabled:opacity-60">{requestStatusOptions(selected).map((status) => <option key={status} value={status}>{displayStatus(status)}</option>)}</select>
            {view === "active"
              ? <Button variant="secondary" disabled={source !== "live" || savingStatusId === selected.id} onClick={() => void setRequestArchiveState(selected, "archive")}>Archive</Button>
              : <><Button variant="secondary" disabled={source !== "live" || savingStatusId === selected.id} onClick={() => void setRequestArchiveState(selected, "restore")}>Restore</Button><Button variant="quiet" className="text-[#9d5548]" disabled={source !== "live" || savingStatusId === selected.id} onClick={() => void permanentlyDeleteRequest(selected)}>Delete permanently</Button></>}
            <button aria-label="Close request" onClick={() => setSelected(null)} className="rounded-md p-2 text-[#827b70] hover:bg-white"><X size={16} /></button>
          </div>
        </div>
        <div className="space-y-4 p-3 sm:space-y-5 sm:p-7">
          <PanelCard className="p-4 sm:p-5"><h3 className="text-[12px] font-semibold text-[#34312c]">Customer information</h3><div className="mt-4 grid gap-x-5 gap-y-4 sm:grid-cols-2">{[{ label: "Full name", value: selected.full_name }, { label: "Phone number", value: selected.phone }, { label: "Email address", value: selected.email || "Not provided" }, { label: "City / area", value: selected.city_area }].map((field) => <div key={field.label}><p className="text-[9px] uppercase tracking-[.1em] text-[#a09a90]">{field.label}</p><p className="mt-1 break-words text-[11px] font-medium text-[#48443d]">{field.value}</p></div>)}<div className="sm:col-span-2"><p className="text-[9px] uppercase tracking-[.1em] text-[#a09a90]">Delivery address</p><p className="mt-1 text-[11px] font-medium text-[#48443d]">{selected.delivery_address}</p></div></div></PanelCard>
          {selected.quoted_price_bdt != null && <PanelCard className="p-4"><p className="text-[10px] uppercase tracking-[.1em] text-[#a09a90]">Current quote</p><p className="mt-1 text-[16px] font-semibold text-[#34312c]">{money(Number(selected.quoted_price_bdt))}</p></PanelCard>}
          {selected.custom_request_status_events?.length ? <PanelCard className="p-4"><h3 className="text-[12px] font-semibold text-[#34312c]">Status history</h3><ol className="mt-3 space-y-2">{[...selected.custom_request_status_events].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((event) => <li key={event.id} className="border-l border-[#DBD5C7] pl-3 text-[10px]"><p className="font-medium capitalize text-[#48443d]">{event.to_status} <span className="font-normal text-[#928a7e]">? {new Date(event.created_at).toLocaleString("en-BD")} by {event.actor_email}</span></p>{event.note && <p className="mt-1 text-[#777168]">{event.note}</p>}</li>)}</ol></PanelCard> : null}
          <PanelCard className="p-5"><div className="flex items-center justify-between"><h3 className="text-[12px] font-semibold text-[#34312c]">Request description</h3><span className="text-[9px] text-[#a09a90]">Submitted {displayDate(selected.created_at)}</span></div><p className="mt-3 whitespace-pre-wrap text-[12px] leading-6 text-[#625d55]">{selected.description}</p></PanelCard>
          <PanelCard className="p-5"><div className="flex items-center justify-between"><h3 className="text-[12px] font-semibold text-[#34312c]">Reference photos</h3><span className="text-[9px] text-[#a09a90]">{selected.images.length} attached</span></div>{selected.images.length ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{selected.images.map((image) => <a key={image.id} href={image.signed_url || "#"} target="_blank" rel="noreferrer" className="group overflow-hidden rounded-lg border border-[#ece6dd] bg-white"><div className="aspect-square overflow-hidden"><img src={image.signed_url || ""} alt={image.file_name} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /></div><p className="truncate px-2.5 py-2 text-[9px] text-[#777168]">{image.file_name}</p></a>)}</div> : <p className="mt-3 text-[11px] text-[#928a7f]">No reference photos were attached.</p>}</PanelCard>
        </div>
      </aside>
    </div>}
  </>;
}

type AdminCoupon = { id: string; code: string; description: string | null; discount_type: "percentage" | "fixed"; discount_value: number; minimum_order_bdt: number; usage_limit: number | null; usage_count: number; is_active: boolean; starts_at: string | null; ends_at: string | null };

function CouponsPage() {
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ code: "", discount_type: "percentage" as "percentage" | "fixed", discount_value: "", minimum_order_bdt: "0", usage_limit: "" });
  const loadCoupons = () => apiFetch("/api/admin/coupons", { cache: "no-store" }).then(async (response) => {
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Coupons could not be loaded.");
    setCoupons(result.coupons ?? []);
  });
  useEffect(() => {
    let active = true;
    loadCoupons().catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Coupons could not be loaded."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const createCoupon = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await apiFetch("/api/admin/coupons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, discount_value: Number(form.discount_value), minimum_order_bdt: Number(form.minimum_order_bdt), usage_limit: form.usage_limit ? Number(form.usage_limit) : null }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Coupon could not be saved.");
      setCoupons((current) => [result.coupon, ...current]);
      setForm({ code: "", discount_type: "percentage", discount_value: "", minimum_order_bdt: "0", usage_limit: "" });
      setShowForm(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Coupon could not be saved."); }
    finally { setSaving(false); }
  };
  const changeCoupon = async (coupon: AdminCoupon) => {
    setError("");
    try {
      const response = await apiFetch("/api/admin/coupons", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: coupon.id, is_active: !coupon.is_active }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Coupon status could not be updated.");
      setCoupons((current) => current.map((item) => item.id === coupon.id ? { ...item, is_active: !coupon.is_active } : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Coupon status could not be updated."); }
  };
  const deleteCoupon = async (coupon: AdminCoupon) => {
    const message = coupon.usage_count > 0
      ? `Delete coupon ${coupon.code}? Its past orders and recorded discount amounts will stay, but those orders will no longer link to this coupon.`
      : `Delete coupon ${coupon.code}?`;
    if (!window.confirm(message)) return;
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/admin/coupons", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: coupon.id }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Coupon could not be deleted.");
      setCoupons((current) => current.filter((item) => item.id !== coupon.id));
      setNotice(result.detachedOrderCount > 0
        ? `${coupon.code} was removed. ${result.detachedOrderCount} past order${result.detachedOrderCount === 1 ? "" : "s"} and their recorded discounts were kept.`
        : `${coupon.code} was removed.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Coupon could not be deleted."); }
  };
  const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]";
  return <>
    <SectionHeading title="Coupons" description="Coupon codes are saved in Supabase. Checkout redemption is not enabled yet." action={<Button onClick={() => setShowForm((value) => !value)}><Plus size={15} /> {showForm ? "Close form" : "Create coupon"}</Button>} />
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-lg border border-[#dce8d8] bg-[#f2f7ef] p-3 text-[11px] text-[#587052]">{notice}</p>}
    {showForm && <PanelCard className="mb-4 p-5"><form onSubmit={createCoupon} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-[10px] font-medium text-[#716a60]">Code<input required minLength={2} maxLength={32} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} className={fieldClass} /></label>
      <label className="text-[10px] font-medium text-[#716a60]">Discount type<select value={form.discount_type} onChange={(event) => setForm({ ...form, discount_type: event.target.value as "percentage" | "fixed" })} className={fieldClass}><option value="percentage">Percentage</option><option value="fixed">Fixed BDT</option></select></label>
      <label className="text-[10px] font-medium text-[#716a60]">Discount value<input required type="number" min="0.01" max={form.discount_type === "percentage" ? 100 : undefined} step="0.01" value={form.discount_value} onChange={(event) => setForm({ ...form, discount_value: event.target.value })} className={fieldClass} /></label>
      <label className="text-[10px] font-medium text-[#716a60]">Minimum order (BDT)<input type="number" min="0" step="0.01" value={form.minimum_order_bdt} onChange={(event) => setForm({ ...form, minimum_order_bdt: event.target.value })} className={fieldClass} /></label>
      <label className="text-[10px] font-medium text-[#716a60]">Use limit (optional)<input type="number" min="1" step="1" value={form.usage_limit} onChange={(event) => setForm({ ...form, usage_limit: event.target.value })} className={fieldClass} /></label>
      <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-5"><Button variant="secondary" type="button" onClick={() => setShowForm(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving?" : "Save coupon"}</Button></div>
    </form></PanelCard>}
    <PanelCard className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left">
      <thead className="bg-white text-[9px] uppercase tracking-[.1em] text-[#948c80]"><tr>{["Code", "Offer", "Uses", "Minimum order", "Status", ""].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
      <tbody>{coupons.map((coupon) => <tr key={coupon.id} className="border-t border-[#f3f0ea] text-[11px]">
        <td className="px-4 py-4 font-mono font-semibold tracking-wide text-[#8d6437]">{coupon.code}</td>
        <td className="px-4 py-4 text-[#48443d]">{coupon.discount_type === "percentage" ? coupon.discount_value + "% off" : money(Math.round(Number(coupon.discount_value) * 100)) + " off"}{coupon.description ? <span className="mt-1 block text-[9px] text-[#9c958a]">{coupon.description}</span> : null}</td>
        <td className="px-4 py-4 text-[#756f65]">{coupon.usage_count}{coupon.usage_limit == null ? " / ?" : " / " + coupon.usage_limit}</td>
        <td className="px-4 py-4 text-[#756f65]">{money(Math.round(Number(coupon.minimum_order_bdt) * 100))}</td>
        <td className="px-4 py-4"><button type="button" onClick={() => changeCoupon(coupon)}><StatusPill>{coupon.is_active ? "Active" : "Inactive"}</StatusPill></button></td>
        <td className="px-4 py-4"><button type="button" aria-label={"Delete coupon " + coupon.code} onClick={() => deleteCoupon(coupon)} className="rounded p-2 text-[#827b70] hover:bg-white"><Trash2 size={14} /></button></td>
      </tr>)}</tbody>
    </table>{loading && <p role="status" className="p-10 text-center text-xs text-[#928a7f]">Loading coupons...</p>}{!loading && !coupons.length && <p className="p-10 text-center text-xs text-[#928a7f]">No coupons have been created yet.</p>}</div></PanelCard>
  </>;
}

type RewardSettings = { enabled: boolean; points_per_100_bdt: number; redemption_points: number; redemption_value_bdt: number };
type RewardTotals = { memberCount: number; pointsBalance: number; pointsDebt: number; spendablePoints: number; pointsIssued: number; pointsRedeemed: number };

function RewardsPage() {
  const [settings, setSettings] = useState<RewardSettings>({ enabled: false, points_per_100_bdt: 1, redemption_points: 100, redemption_value_bdt: 100 });
  const [totals, setTotals] = useState<RewardTotals>({ memberCount: 0, pointsBalance: 0, pointsDebt: 0, spendablePoints: 0, pointsIssued: 0, pointsRedeemed: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loadRewards = () => apiFetch("/api/admin/rewards", { cache: "no-store" }).then(async (response) => {
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Rewards data could not be loaded.");
    setSettings(result.settings);
    setTotals(result.totals);
  });
  useEffect(() => {
    let active = true;
    loadRewards().catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Rewards data could not be loaded."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/admin/rewards", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Reward settings could not be saved.");
      setEditing(false);
      setNotice("Reward programme settings were saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Reward settings could not be saved."); }
    finally { setSaving(false); }
  };
  const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]";
  return <>
    <SectionHeading title="Rewards" description="Live balances and ledger totals from Supabase." action={<Button variant="secondary" onClick={() => setEditing((value) => !value)}><Settings2 size={14} /> {editing ? "Close settings" : "Programme settings"}</Button>} />
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-lg border border-[#d7e4d2] bg-[#f2f6ef] p-3 text-[11px] text-[#587052]">{notice}</p>}
    <p className="mb-4 rounded-lg border border-[#e8dfd2] bg-white p-3 text-[11px] text-[#716a60]">Eligible orders earn points after delivery. Signed-in customers can redeem available points at checkout; cancellations and refunds reverse coupon use and reward entries.</p>
    <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{ label: "Members", value: totals.memberCount.toLocaleString() }, { label: "Spendable points", value: totals.spendablePoints.toLocaleString() }, { label: "Points issued", value: totals.pointsIssued.toLocaleString() }, { label: "Points redeemed", value: totals.pointsRedeemed.toLocaleString() }].map((item) => <PanelCard key={item.label} className="p-4"><p className="text-[10px] text-[#8f887e]">{item.label}</p><p className="mt-2 text-[20px] font-semibold text-[#34312c]">{loading ? "?" : item.value}</p></PanelCard>)}</div>
    <PanelCard className="p-6"><div className="flex items-start gap-4"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#a77b43]"><Sparkles size={19} /></div><div><h2 className="text-[13px] font-semibold text-[#34312c]">Cloud Rewards</h2><p className="mt-1 max-w-xl text-[11px] leading-5 text-[#80796f]">{totals.spendablePoints.toLocaleString()} points are available to customers after any reversal debt is accounted for. {totals.pointsDebt.toLocaleString()} points are currently owed back from reversed earnings.</p><div className="mt-4 flex flex-wrap gap-5 text-[10px] text-[#8f887e]"><span>Programme <b className="ml-1 text-[#5d7c5e]">{settings.enabled ? "Active" : "Paused"}</b></span><span>Earn rate <b className="ml-1 text-[#524e47]">{settings.points_per_100_bdt} point(s) per BDT 100</b></span><span>Redemption <b className="ml-1 text-[#524e47]">{settings.redemption_points} points = {money(Math.round(settings.redemption_value_bdt * 100))}</b></span></div></div></div>
      {editing && <form onSubmit={save} className="mt-6 grid gap-3 border-t border-[#f0ece6] pt-5 sm:grid-cols-2"><label className="flex items-center gap-2 text-[11px] text-[#716a60]"><input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} className="accent-[#a77b43]" /> Programme enabled</label><label className="text-[10px] font-medium text-[#716a60]">Points per ?100<input required type="number" min="0" max="1000" step="1" value={settings.points_per_100_bdt} onChange={(event) => setSettings({ ...settings, points_per_100_bdt: Number(event.target.value) })} className={fieldClass} /></label><label className="text-[10px] font-medium text-[#716a60]">Points needed to redeem<input required type="number" min="1" max="1000000" step="1" value={settings.redemption_points} onChange={(event) => setSettings({ ...settings, redemption_points: Number(event.target.value) })} className={fieldClass} /></label><label className="text-[10px] font-medium text-[#716a60]">Redemption value (BDT)<input required type="number" min="0" max="1000000" step="0.01" value={settings.redemption_value_bdt} onChange={(event) => setSettings({ ...settings, redemption_value_bdt: Number(event.target.value) })} className={fieldClass} /></label><div className="flex justify-end sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving?" : "Save programme settings"}</Button></div></form>}
    </PanelCard>
  </>;
}

type MediaAsset = { path: string; name: string; public_url: string; created_at: string | null; archived_at?: string | null; metadata: { mimetype?: string; size?: number } | null };

function MediaPage() {
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const showLoading = useDelayedLoading(loading && media.length === 0);
  const [uploading, setUploading] = useState(false);
  const [busyPath, setBusyPath] = useState("");
  const [view, setView] = useState<"active" | "archive">("active");
  const [role, setRole] = useState<"hero" | "category" | "deal">("hero");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMedia = async () => {
    const response = await apiFetch("/api/admin/media?view=" + view, { cache: "no-store" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Media could not be loaded.");
    setMedia(result.media ?? []);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    apiFetch("/api/admin/media?view=" + view, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Media could not be loaded.");
        return result.media as MediaAsset[];
      })
      .then((result) => { if (active) setMedia(result ?? []); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Media could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view]);

  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      await uploadOptimizedImage(file, role, "", file.name);
      await loadMedia();
      setNotice("Image optimized and uploaded to Supabase Storage.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The image could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const changeMediaArchiveState = async (asset: MediaAsset, action: "archive" | "restore") => {
    setBusyPath(asset.path);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/admin/media", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: asset.path, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The media archive could not be updated.");
      await loadMedia();
      setNotice(action === "archive" ? "Media archived. Existing image URLs continue to work, and you can restore this file later." : "Media restored to the active library.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The media archive could not be updated.");
    } finally {
      setBusyPath("");
    }
  };

  const permanentlyDeleteMedia = async (asset: MediaAsset) => {
    if (!window.confirm("Permanently delete " + asset.name + "? If it is used on the storefront, that image will stop loading. This cannot be undone.")) return;
    setBusyPath(asset.path);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/admin/media", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: asset.path }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The media file could not be permanently deleted.");
      await loadMedia();
      setNotice(asset.name + " was permanently deleted from Storage.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The media file could not be permanently deleted.");
    } finally {
      setBusyPath("");
    }
  };

  return <>
    <SectionHeading title="Media library" description="Archive hides files from this library while keeping existing image URLs intact." action={<label className={"inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#252723] px-4 py-2.5 text-[11px] font-medium text-white hover:bg-black " + (view === "archive" ? "pointer-events-none opacity-50" : "")}><Plus size={15} /> {uploading ? "Uploading..." : "Add media"}<input type="file" accept={imageAccept} onChange={upload} disabled={uploading || view === "archive"} className="sr-only" /></label>} />
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="flex gap-2" role="group" aria-label="Media library views">
        <Button variant={view === "active" ? "primary" : "secondary"} onClick={() => setView("active")}>Active media</Button>
        <Button variant={view === "archive" ? "primary" : "secondary"} onClick={() => setView("archive")}>Archive</Button>
      </div>
      <label className="text-[10px] text-[#716a60]">Upload for <select value={role} onChange={(event) => setRole(event.target.value as "hero" | "category" | "deal")} disabled={view === "archive"} className="ml-2 h-9 rounded-lg border border-[#e9e4dc] bg-white px-2 text-[10px] disabled:opacity-50"><option value="hero">Homepage hero</option><option value="category">Homepage category</option><option value="deal">Hot deal</option></select></label>
      <p className="text-[10px] text-[#8f887e]">{view === "archive" ? "Restore files to use them in the library again. Delete permanently only when you are sure." : "Uploads are optimized and stored. Archive keeps current image links working."}</p>
    </div>
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-lg border border-[#d7e4d2] bg-[#f2f6ef] p-3 text-[11px] text-[#587052]">{notice}</p>}
    {uploading && <AdminProgress label="Optimizing and uploading image to the media library…" />}
    {loading && media.length === 0 ? (showLoading ? <AdminMediaSkeleton /> : <div aria-hidden="true" className="min-h-[220px]" />) : <div className="loading-content-enter grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {media.map((asset) => <PanelCard key={asset.path} className="group overflow-hidden">
        <div className="relative aspect-square overflow-hidden bg-white"><img src={asset.public_url} alt={asset.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /></div>
        <div className="p-3"><p className="truncate text-[10px] font-semibold text-[#4a463f]">{asset.name}</p><p className="mt-1 truncate text-[9px] text-[#9c958a]">{asset.path}</p>{asset.archived_at && <p className="mt-1 text-[9px] text-[#8f887e]">Archived {new Date(asset.archived_at).toLocaleDateString("en-BD")}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {view === "active"
              ? <Button variant="secondary" className="min-h-8 px-3 text-[10px]" disabled={busyPath === asset.path} onClick={() => void changeMediaArchiveState(asset, "archive")}>{busyPath === asset.path ? "Saving..." : "Archive"}</Button>
              : <><Button variant="secondary" className="min-h-8 px-3 text-[10px]" disabled={busyPath === asset.path} onClick={() => void changeMediaArchiveState(asset, "restore")}>{busyPath === asset.path ? "Saving..." : "Restore"}</Button><Button variant="quiet" className="min-h-8 px-2 text-[10px] text-[#9d5548]" disabled={busyPath === asset.path} onClick={() => void permanentlyDeleteMedia(asset)}>Delete</Button></>}
          </div>
        </div>
      </PanelCard>)}
    </div>}
    {!loading && !media.length && !error && <PanelCard className="flex flex-col items-center p-10 text-center"><img src="/images/collection-empty.svg" alt="" className="mb-3 h-24 w-36 object-contain" /><p className="text-[12px] font-semibold text-[#34312c]">{view === "archive" ? "Your archive is empty" : "Your media library is empty"}</p><p className="mt-1 max-w-md text-[10px] leading-5 text-[#827b70]">{view === "archive" ? "Archived images will be listed here and can be restored at any time." : "Upload an image from here or add photos while editing a product or homepage section. They will appear in this library automatically."}</p>{view === "active" && <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#252723] px-4 py-2.5 text-[11px] font-medium text-white hover:bg-black"><Plus size={14} /> Upload first image<input type="file" accept={imageAccept} onChange={upload} disabled={uploading} className="sr-only" /></label>}</PanelCard>}
  </>;
}

function HomepageImageField({ label, role, value, imageVariants, imagePosition = "center", imageCrop, onChange, onCropChange }: { label: string; role: "hero" | "category" | "deal"; value: string; imageVariants?: ImageVariant[]; imagePosition?: ImagePosition; imageCrop?: ImageCrop; onChange: (value: string, variants?: ImageVariant[]) => void; onCropChange: (crop: ImageCrop) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFileName, setSelectedFileName] = useState("");
  const [showFullImage, setShowFullImage] = useState(false);
  const [zoomInput, setZoomInput] = useState("0.0");
  const dragStart = useRef<{ pointerId: number; x: number; y: number; cropX: number; cropY: number; width: number; height: number } | null>(null);
  const legacyPositions: Record<ImagePosition, [number, number]> = { center: [50, 50], top: [50, 0], "top right": [100, 0], right: [100, 50], "bottom right": [100, 100], bottom: [50, 100], "bottom left": [0, 100], left: [0, 50], "top left": [0, 0] };
  const crop = imageCrop ?? { x: legacyPositions[imagePosition][0], y: legacyPositions[imagePosition][1], zoom: 1 };
  const clamp = (number: number, min: number, max: number) => Math.max(min, Math.min(max, number));
  useEffect(() => { setZoomInput(((crop.zoom - 1) * 100).toFixed(1)); }, [crop.zoom]);
  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setSelectedFileName(file.name);
    setUploading(true); setError("");
    try {
      const image = await uploadOptimizedImage(file, role, "", file.name);
      onChange(image.url, image.variants);
      onCropChange({ x: 50, y: 50, zoom: 1 });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Image upload failed."); }
    finally { setUploading(false); }
  };
  const srcSet = imageVariants?.map((variant) => `${variant.url} ${variant.width}w`).join(", ") || undefined;
  const updateCrop = (next: ImageCrop) => onCropChange({ x: clamp(next.x, 0, 100), y: clamp(next.y, 0, 100), zoom: clamp(next.zoom, 1, 3) });
  const handleCropKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 8 : 2;
    const moves: Record<string, Partial<ImageCrop>> = { ArrowLeft: { x: crop.x + step }, ArrowRight: { x: crop.x - step }, ArrowUp: { y: crop.y + step }, ArrowDown: { y: crop.y - step } };
    if (!moves[event.key]) return;
    event.preventDefault();
    updateCrop({ ...crop, ...moves[event.key] });
  };
  return <div className="min-w-0">
    <label className="block text-[11px] font-semibold text-[#514a40]">{label}<input value={value} onChange={(event) => { setSelectedFileName(""); onChange(event.target.value, []); onCropChange({ x: 50, y: 50, zoom: 1 }); }} placeholder="Paste an image URL or upload a file" className="mt-2 h-11 w-full rounded-xl border border-[#e9e4dc] bg-white px-3.5 text-[11px] text-[#454139] outline-none transition focus:border-[#b99768] focus:ring-2 focus:ring-[#b99768]/15" /></label>
    <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(145px,0.55fr)]">
      <label className={`flex min-h-[92px] cursor-pointer items-center gap-4 rounded-xl border border-dashed border-[#cfc4b5] bg-[#fbfaf8] px-4 py-4 transition hover:border-[#a98a5f] hover:bg-[#f8f5ef] focus-within:ring-2 focus-within:ring-[#c9a06a] ${uploading ? "pointer-events-none opacity-60" : ""}`}>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eee7db] text-[#805d35]"><Upload size={21} strokeWidth={1.7} /></span>
        <span className="min-w-0"><span className="block text-[12px] font-semibold text-[#403a32]">{uploading ? "Uploading image..." : selectedFileName ? "Image selected" : "Choose an image"}</span><span className="mt-1 block truncate text-[10px] text-[#827b70]">{selectedFileName || "Camera, phone and web images · up to 50 MB"}</span></span>
        <input type="file" accept={imageAccept} disabled={uploading} aria-label={`Upload ${label.toLowerCase()}`} onChange={(event) => void upload(event)} className="sr-only" />
      </label>
      <div className="flex min-h-[92px] items-center gap-3 rounded-xl border border-[#eee8df] bg-white px-4 py-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f3eee5] text-[#805d35]"><Move size={17} /></span><div><p className="text-[11px] font-semibold text-[#454139]">Drag to reposition</p><p className="mt-1 text-[9px] leading-relaxed text-[#928a7e]">Zoom in for precise framing. Arrow keys make small adjustments.</p></div></div>
    </div>
    {uploading && <AdminProgress label="Optimizing and uploading this image…" />}
    {error && <p role="alert" className="mt-2 text-[10px] text-[#9d5548]">{error}</p>}
    {value && <div className="relative isolate mt-3 overflow-hidden rounded-xl border border-[#e7e0d5] bg-[#f1eee8]">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e0d5] bg-white px-3 py-2.5"><span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-[#81796d]">Image preview</span><div className="flex flex-wrap items-center gap-2"><div className={`flex min-w-[270px] flex-1 items-center gap-3 rounded-lg border border-[#e9e1d5] bg-white px-3 py-2 shadow-sm ${showFullImage ? "opacity-50" : ""}`}><span className="shrink-0 text-[10px] font-semibold text-[#514a40]">Zoom</span><input type="range" min="0" max="200" step="0.1" value={Math.min(200, Math.max(0, (crop.zoom - 1) * 100))} disabled={showFullImage} aria-label={`${label} crop zoom slider`} onChange={(event) => updateCrop({ ...crop, zoom: 1 + Number(event.target.value) / 100 })} className="h-1.5 min-w-[70px] flex-1 cursor-pointer accent-[#927044] disabled:cursor-not-allowed" /><label className="flex h-10 items-center rounded-md border border-[#ded4c5] bg-[#fbfaf8] px-2.5 text-[#514a40] transition focus-within:border-[#a67c3d] focus-within:ring-2 focus-within:ring-[#a67c3d]/15"><input type="number" min="0" max="200" step="0.1" inputMode="decimal" value={zoomInput} disabled={showFullImage} aria-label={`${label} zoom percentage`} onChange={(event) => setZoomInput(event.target.value)} onBlur={() => { const percentage = Number(zoomInput); if (!Number.isFinite(percentage)) { setZoomInput(((crop.zoom - 1) * 100).toFixed(1)); return; } const bounded = clamp(percentage, 0, 200); setZoomInput(bounded.toFixed(1)); updateCrop({ ...crop, zoom: 1 + bounded / 100 }); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} className="w-[62px] bg-transparent text-right text-[14px] font-semibold tabular-nums outline-none disabled:cursor-not-allowed" /><span className="ml-1 text-[11px] font-medium text-[#827b70]">%</span></label></div><button type="button" onClick={() => updateCrop({ x: 50, y: 50, zoom: 1 })} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#e9e4dc] bg-white px-3 text-[10px] font-medium text-[#655d52] transition hover:border-[#bca27f] hover:bg-[#faf8f4]"><RotateCcw size={12} /> Reset</button><div role="group" aria-label="Image preview mode" className="flex rounded-md border border-[#e9e4dc] bg-[#f8f6f2] p-0.5"><button type="button" aria-pressed={!showFullImage} onClick={() => setShowFullImage(false)} className={`rounded px-2.5 py-1.5 text-[9px] font-medium ${!showFullImage ? "bg-white text-[#514a40] shadow-sm" : "text-[#8c857a]"}`}>Storefront crop</button><button type="button" aria-pressed={showFullImage} onClick={() => setShowFullImage(true)} className={`rounded px-2.5 py-1.5 text-[9px] font-medium ${showFullImage ? "bg-white text-[#514a40] shadow-sm" : "text-[#8c857a]"}`}>Full image</button></div></div></div>
      <div role="group" aria-label={`${label} crop preview`} tabIndex={showFullImage ? -1 : 0} onKeyDown={handleCropKeyDown} onPointerDown={(event) => { if (!showFullImage) { const bounds = event.currentTarget.getBoundingClientRect(); event.currentTarget.setPointerCapture(event.pointerId); dragStart.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, cropX: crop.x, cropY: crop.y, width: bounds.width, height: bounds.height }; } }} onPointerMove={(event) => { const start = dragStart.current; if (start?.pointerId === event.pointerId) updateCrop({ ...crop, x: start.cropX - (event.clientX - start.x) / start.width * 100, y: start.cropY - (event.clientY - start.y) / start.height * 100 }); }} onPointerUp={() => { dragStart.current = null; }} onPointerCancel={() => { dragStart.current = null; }} className={`relative z-0 overflow-hidden ${role === "hero" ? "aspect-[7/4] sm:aspect-[12/5]" : role === "category" ? "aspect-square" : "aspect-[4/5]"} ${showFullImage ? "cursor-default" : "touch-none cursor-grab active:cursor-grabbing"}`}><img src={value} srcSet={srcSet} sizes="(max-width: 1024px) 100vw, 50vw" alt="" draggable={false} style={{ objectFit: showFullImage || crop.zoom === 1 ? "contain" : "cover", objectPosition: `${crop.x}% ${crop.y}%`, transform: showFullImage || crop.zoom === 1 ? undefined : `scale(${crop.zoom})`, transformOrigin: `${crop.x}% ${crop.y}%` }} className="h-full w-full select-none" /></div>
    </div>}
    {value && <p className="mt-1.5 text-[9px] text-[#8c857a]">At 0% the complete image is visible inside the frame. Increase zoom to fill the storefront crop; drag to reposition or use Shift + arrow keys.</p>}
  </div>;
}

const defaultCollectionOptions = [
  { slug: "all", label: "All products" },
  { slug: "lighting", label: "Lamps" },
  { slug: "mirrors", label: "Mirrors" },
  { slug: "tables", label: "Tables" },
  { slug: "shades", label: "Shades" },
  { slug: "new", label: "New Arrivals" },
  { slug: "sale", label: "Hot Deals" },
];

function HomepageContentPage() {
  const [content, setContent] = useState<HomepageContent>(DEFAULT_HOMEPAGE_CONTENT);
  const [productOptions, setProductOptions] = useState<{ id: string; name: string; category: string; image: string; currentPrice: number; originalPrice: number }[]>([]);
  const [collectionOptions, setCollectionOptions] = useState(defaultCollectionOptions);
  const [loading, setLoading] = useState(true);
  const showLoading = useDelayedLoading(loading);
  const [saving, setSaving] = useState(false);
  const showSaving = useDelayedLoading(saving);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([apiFetch("/api/homepage-content", { cache: "no-store" }).then((response) => response.json()), apiFetch("/api/catalog", { cache: "no-store" }).then((response) => response.json())])
      .then(([homepage, catalog]) => {
        if (!active) return;
        if (homepage.content?.heroSlides && homepage.content?.categories && homepage.content?.hotDeals) {
          const loadedContent: HomepageContent = {
            ...DEFAULT_HOMEPAGE_CONTENT,
            ...homepage.content,
            newArrivals: {
              ...DEFAULT_HOMEPAGE_CONTENT.newArrivals,
              ...(Array.isArray(homepage.content.newArrivals) ? { productIds: homepage.content.newArrivals } : homepage.content.newArrivals ?? {}),
            },
          };
          if (catalog.source === "supabase" && Array.isArray(catalog.products)) {
            const activeProductIds = new Set(catalog.products.map((product: { id: string }) => product.id));
            loadedContent.newArrivals.productIds = loadedContent.newArrivals.productIds.filter((id) => activeProductIds.has(id));
            loadedContent.hotDeals = loadedContent.hotDeals.filter((deal) => activeProductIds.has(deal.productId));
            if (!loadedContent.hotDeals.length) loadedContent.hotDealsActive = false;
          }
          setContent(loadedContent);
        }
        if (Array.isArray(catalog.products)) setProductOptions(catalog.products.map((product: any) => ({
          id: product.id,
          name: product.name,
          category: product.subcategory || product.category || "",
          image: product.images?.silo || product.images?.lifestyle || "",
          currentPrice: Number(product.salePrice ?? product.basePrice ?? 0),
          originalPrice: Number(product.salePrice ? product.basePrice : 0),
        })).filter((product: { id: string }) => Boolean(product.id)));
        if (Array.isArray(catalog.categories)) {
          const options = [...defaultCollectionOptions, ...catalog.categories.map((category: any) => ({ slug: category.slug, label: `${category.parentName} · ${category.name}` }))];
          setCollectionOptions(Array.from(new Map(options.map((option) => [option.slug, option])).values()));
        }
      })
      .catch(() => { if (active) setError("Could not load homepage settings."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateHero = <K extends keyof HeroSlide,>(index: number, key: K, value: HeroSlide[K]) => setContent((current) => ({ ...current, heroSlides: current.heroSlides.map((slide, i) => i === index ? { ...slide, [key]: value } : slide) }));
  const updateCategory = <K extends keyof HomeCategory,>(index: number, key: K, value: HomeCategory[K]) => setContent((current) => ({ ...current, categories: current.categories.map((category, i) => i === index ? { ...category, [key]: value } : category) }));
  const updateDeal = <K extends keyof HotDeal,>(index: number, key: K, value: HotDeal[K]) => setContent((current) => ({ ...current, hotDeals: current.hotDeals.map((deal, i) => i === index ? { ...deal, [key]: value } : deal) }));
  const availableProductIds = new Set(productOptions.map((product) => product.id));
  const unavailableArrivalCount = content.newArrivals.productIds.filter((id) => !availableProductIds.has(id)).length;
  const unavailableDealCount = content.hotDeals.filter((deal) => !availableProductIds.has(deal.productId)).length;
  const removeUnavailableProductLinks = () => setContent((current) => ({
    ...current,
    newArrivals: { ...current.newArrivals, productIds: current.newArrivals.productIds.filter((id) => availableProductIds.has(id)) },
    hotDeals: current.hotDeals.filter((deal) => availableProductIds.has(deal.productId)),
  }));
  const addDeal = () => {
    const product = productOptions[0];
    if (!product || content.hotDeals.length >= 30) return;
    setContent((current) => ({ ...current, hotDealsActive: true, hotDeals: [...current.hotDeals, {
      productId: product.id, name: product.name, category: product.category,
      price: product.currentPrice, was: product.originalPrice || product.currentPrice,
      image: product.image,
      alt: product.name, active: false,
    }] }));
  };
  const save = async () => {
    setSaving(true); setError(""); setNotice("");
    try {
      const normalizedContent = {
        ...content,
        hotDeals: content.hotDeals.map((deal) => {
          const product = productOptions.find((option) => option.id === deal.productId);
          return product ? { ...deal, price: product.currentPrice, was: product.originalPrice || Math.max(deal.was, product.currentPrice) } : deal;
        }),
      };
      const response = await apiFetch("/api/admin/homepage-content", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: normalizedContent }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save homepage content.");
      setContent(normalizedContent);
      notifyStorefrontDataUpdated();
      setNotice("Homepage content saved and published to the storefront.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save homepage content."); }
    finally { setSaving(false); }
  };
  const inputClass = "mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]";
  const textAreaClass = "mt-1.5 w-full rounded-lg border border-[#e9e4dc] bg-white p-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a]";
  return <>
    <SectionHeading title="Homepage content" description="Manage hero slides, category cards, New Arrivals, and Hot Deals on the storefront." action={<Button className="min-w-[142px]" disabled={saving || loading} loading={showSaving} successLabel="Saved" onClick={() => void save()}>{saving ? "Saving…" : <><Check size={14} /> Save homepage</>}</Button>} />
    <div className="mb-4 rounded-lg border border-[#e8dfd2] bg-white p-3 text-[11px] leading-5 text-[#716a60]">The hero slides are ready to edit. Category cards, New Arrivals, and Hot Deals start empty until you add real store content. Uploaded images are stored in Supabase Storage.</div>
    {error && <p role="alert" className="mb-3 rounded-lg bg-[#fbefec] p-3 text-[11px] text-[#9d5548]">{error}{error.includes("not configured") && <span className="block">Configure Supabase and apply the required database migrations.</span>}</p>}
    {notice && <p role="status" className="mb-3 rounded-lg bg-[#f1f6ee] p-3 text-[11px] text-[#587052]">{notice}</p>}
    {!loading && unavailableArrivalCount + unavailableDealCount > 0 && <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e8dfd2] bg-white p-3 text-[11px] text-[#716a60]"><span>{unavailableArrivalCount + unavailableDealCount} homepage link{unavailableArrivalCount + unavailableDealCount === 1 ? "" : "s"} point to unavailable or archived products. Reactivate them in Products or remove the links here.</span><Button variant="secondary" onClick={removeUnavailableProductLinks}>Remove unavailable links</Button></div>}
    {loading ? <PanelCard className="min-h-[360px] p-5">{showLoading ? <div role="status" aria-label="Loading homepage settings" className="loading-content-enter space-y-5"><span className="sr-only">Loading homepage settings…</span><div className="grid gap-4 lg:grid-cols-2"><AdminSkeleton className="aspect-[12/5] rounded-lg" /><div className="space-y-3"><AdminSkeleton className="h-4 w-1/3" /><AdminSkeleton className="h-10 w-full" /><AdminSkeleton className="h-10 w-full" /><AdminSkeleton className="h-24 w-full" /></div></div><div className="grid gap-3 sm:grid-cols-3"><AdminSkeleton className="aspect-square rounded-lg" /><AdminSkeleton className="aspect-square rounded-lg" /><AdminSkeleton className="aspect-square rounded-lg" /></div></div> : <div aria-hidden="true" className="min-h-[320px]" />}</PanelCard> : <>
      <div className="space-y-4">
        <div><SectionHeading title="Hero slides" description="Manage hero images, crop focus, and the collection opened by each button." action={<Button variant="secondary" disabled={content.heroSlides.length >= 10} onClick={() => setContent((current) => ({ ...current, heroSlides: [...current.heroSlides, { ...DEFAULT_HOMEPAGE_CONTENT.heroSlides[0], active: false }] }))}><Plus size={14} /> Add slide</Button>} />{content.heroSlides.map((slide, index) => <PanelCard key={`hero-${index}`} className="mb-3 p-4 sm:p-5"><div className="mb-4 flex items-center justify-between"><h3 className="text-[12px] font-semibold text-[#38352f]">Slide {index + 1}</h3><label className="flex items-center gap-2 text-[10px] text-[#716a60]"><input type="checkbox" checked={slide.active} disabled={slide.active && content.heroSlides.filter((item) => item.active).length <= 1} onChange={(event) => updateHero(index, "active", event.target.checked)} /> Show on site</label><Button variant="quiet" className="min-h-8 px-3 text-[10px] text-[#9d5548]" disabled={content.heroSlides.length <= 1} onClick={() => setContent((current) => ({ ...current, heroSlides: current.heroSlides.filter((_, row) => row !== index) }))}><Trash2 size={12} /> Remove slide</Button></div><div className="grid gap-4 lg:grid-cols-[1fr_1fr]"><HomepageImageField label="Hero image URL or upload" role="hero" value={slide.image} imageVariants={slide.imageVariants} imagePosition={slide.imagePosition} imageCrop={slide.imageCrop} onCropChange={(imageCrop) => updateHero(index, "imageCrop", imageCrop)} onChange={(value, variants) => { updateHero(index, "image", value); updateHero(index, "imageVariants", variants?.length ? variants : undefined); }} /><div className="space-y-3"><label className="block text-[10px] font-medium text-[#716a60]">Eyebrow<input value={slide.eyebrow} onChange={(event) => updateHero(index, "eyebrow", event.target.value)} className={inputClass} /></label><label className="block text-[10px] font-medium text-[#716a60]">Headline<textarea rows={2} value={slide.headline} onChange={(event) => updateHero(index, "headline", event.target.value)} className={textAreaClass} /></label><label className="block text-[10px] font-medium text-[#716a60]">Supporting text<textarea rows={2} value={slide.subtext} onChange={(event) => updateHero(index, "subtext", event.target.value)} className={textAreaClass} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="block text-[10px] font-medium text-[#716a60]">Button label<input value={slide.ctaLabel} onChange={(event) => updateHero(index, "ctaLabel", event.target.value)} className={inputClass} /></label><label className="block text-[10px] font-medium text-[#716a60]">Collection to open<select value={slide.categorySlug} onChange={(event) => updateHero(index, "categorySlug", event.target.value)} className={inputClass}>{!collectionOptions.some((option) => option.slug === slide.categorySlug) && <option value={slide.categorySlug}>Unavailable: {slide.categorySlug}</option>}{collectionOptions.map((option) => <option key={option.slug} value={option.slug}>{option.label}</option>)}</select></label></div><label className="block text-[10px] font-medium text-[#716a60]">Image alt text<input value={slide.alt} onChange={(event) => updateHero(index, "alt", event.target.value)} className={inputClass} /></label></div></div></PanelCard>)}</div>
        <div><SectionHeading title="Top category cards" description="Choose card images, adjust their crop focus, and link each card to a collection." action={<Button variant="secondary" disabled={content.categories.length >= 12} onClick={() => setContent((current) => ({ ...current, categories: [...current.categories, { name: "New collection", image: "", alt: "", slug: "all", active: false }] }))}><Plus size={14} /> Add card</Button>} />{content.categories.length === 0 && <PanelCard className="mb-3 flex flex-col items-center p-8 text-center"><img src="/images/collection-empty.svg" alt="" className="mb-2 h-20 w-28 object-contain" /><p className="text-[11px] font-semibold text-[#34312c]">No homepage category cards yet</p><p className="mt-1 max-w-md text-[10px] leading-5 text-[#827b70]">Add a card after the company has created categories and uploaded their real photos.</p></PanelCard>}{content.categories.map((category, index) => <PanelCard key={`category-${index}`} className="mb-3 p-4 sm:p-5"><div className="mb-4 flex justify-end"><Button variant="quiet" className="min-h-8 px-3 text-[10px] text-[#9d5548]" onClick={() => setContent((current) => ({ ...current, categories: current.categories.filter((_, row) => row !== index) }))}><Trash2 size={12} /> Remove card</Button></div><div className="grid gap-4 lg:grid-cols-[1fr_1fr]"><HomepageImageField label={`${category.name} image URL or upload`} role="category" value={category.image} imageVariants={category.imageVariants} imagePosition={category.imagePosition} imageCrop={category.imageCrop} onCropChange={(imageCrop) => updateCategory(index, "imageCrop", imageCrop)} onChange={(value, variants) => { updateCategory(index, "image", value); updateCategory(index, "imageVariants", variants?.length ? variants : undefined); }} /><div className="grid content-start gap-3 sm:grid-cols-2"><label className="block text-[10px] font-medium text-[#716a60]">Card name<input value={category.name} onChange={(event) => updateCategory(index, "name", event.target.value)} className={inputClass} /></label><label className="block text-[10px] font-medium text-[#716a60]">Collection to open<select value={category.slug} onChange={(event) => updateCategory(index, "slug", event.target.value)} className={inputClass}>{!collectionOptions.some((option) => option.slug === category.slug) && <option value={category.slug}>Unavailable: {category.slug}</option>}{collectionOptions.map((option) => <option key={option.slug} value={option.slug}>{option.label}</option>)}</select></label><label className="block text-[10px] font-medium text-[#716a60]">Image alt text<input value={category.alt} onChange={(event) => updateCategory(index, "alt", event.target.value)} className={inputClass} /></label><label className="flex items-center gap-2 pt-5 text-[10px] text-[#716a60]"><input type="checkbox" checked={category.active} disabled={!category.image} onChange={(event) => updateCategory(index, "active", event.target.checked)} /> Show category</label></div></div></PanelCard>)}</div>
        <div><SectionHeading title="New arrivals" description="Feature active products on the homepage. Add products and upload their images in Products, then select them here." action={<div className="flex gap-2"><Button variant="quiet" disabled={!content.newArrivals.productIds.length} onClick={() => setContent((current) => ({ ...current, newArrivals: { ...current.newArrivals, productIds: [] } }))}>Clear selection</Button></div>} /><PanelCard className="mb-3 p-4"><div className="grid gap-3 sm:grid-cols-2"><label className="block text-[10px] font-medium text-[#716a60]">Section title<input maxLength={80} value={content.newArrivals.title} onChange={(event) => setContent((current) => ({ ...current, newArrivals: { ...current.newArrivals, title: event.target.value } }))} className={inputClass} /></label><label className="block text-[10px] font-medium text-[#716a60]">Eyebrow text<input maxLength={80} value={content.newArrivals.eyebrow} onChange={(event) => setContent((current) => ({ ...current, newArrivals: { ...current.newArrivals, eyebrow: event.target.value } }))} className={inputClass} /></label><label className="flex items-center gap-2 text-[10px] text-[#716a60] sm:col-span-2"><input type="checkbox" checked={content.newArrivals.active} onChange={(event) => setContent((current) => ({ ...current, newArrivals: { ...current.newArrivals, active: event.target.checked } }))} /> Show New Arrivals on the homepage and in collection filters</label></div></PanelCard><PanelCard className="divide-y divide-[#f0ece6]">{productOptions.map((product) => <label key={product.id} className="flex cursor-pointer items-center gap-3 px-4 py-3 text-[11px] text-[#34312c]"><input type="checkbox" checked={content.newArrivals.productIds.includes(product.id)} disabled={!content.newArrivals.productIds.includes(product.id) && content.newArrivals.productIds.length >= 30} onChange={(event) => setContent((current) => ({ ...current, newArrivals: { ...current.newArrivals, productIds: event.target.checked ? [...current.newArrivals.productIds, product.id] : current.newArrivals.productIds.filter((id) => id !== product.id) } }))} /><span>{product.name}</span>{content.newArrivals.productIds.includes(product.id) && <span className="ml-auto text-[9px] text-[#737373]">Selected for collection</span>}</label>)}{productOptions.length === 0 && <p className="p-4 text-[11px] text-[#737373]">No products are available to feature.</p>}</PanelCard></div>
        <div><SectionHeading title="Hot deal cards" description="Choose active products, upload deal imagery, and manage what appears on the homepage." action={<div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={!productOptions.length || content.hotDeals.length >= 30} onClick={addDeal}><Plus size={14} /> Add deal</Button></div>} /><PanelCard className="mb-3 p-4"><label className="flex items-center gap-2 text-[10px] text-[#716a60]"><input type="checkbox" checked={content.hotDealsActive} onChange={(event) => setContent((current) => ({ ...current, hotDealsActive: event.target.checked }))} /> Show Hot Deals section on site</label></PanelCard>{content.hotDeals.map((deal, index) => <PanelCard key={`deal-${index}`} className="mb-3 p-4 sm:p-5"><div className="mb-4 flex items-center justify-between"><h3 className="text-[12px] font-semibold text-[#38352f]">Deal {index + 1}</h3><label className="flex items-center gap-2 text-[10px] text-[#716a60]"><input type="checkbox" checked={deal.active} onChange={(event) => updateDeal(index, "active", event.target.checked)} /> Show on site</label><Button variant="quiet" className="min-h-8 px-3 text-[10px] text-[#9d5548]" onClick={() => setContent((current) => ({ ...current, hotDeals: current.hotDeals.filter((_, row) => row !== index) }))}><Trash2 size={12} /> Remove deal</Button></div><div className="grid gap-4 lg:grid-cols-[1fr_1fr]"><HomepageImageField label={`${deal.name} image URL or upload`} role="deal" value={deal.image} imageVariants={deal.imageVariants} imagePosition={deal.imagePosition} imageCrop={deal.imageCrop} onCropChange={(imageCrop) => updateDeal(index, "imageCrop", imageCrop)} onChange={(value, variants) => { updateDeal(index, "image", value); updateDeal(index, "imageVariants", variants?.length ? variants : undefined); }} /><div className="grid content-start gap-3 sm:grid-cols-2"><label className="block text-[10px] font-medium text-[#716a60] sm:col-span-2">Linked product<select value={deal.productId} onChange={(event) => updateDeal(index, "productId", event.target.value)} className={inputClass}>{productOptions.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label><label className="block text-[10px] font-medium text-[#716a60]">Card title<input value={deal.name} onChange={(event) => updateDeal(index, "name", event.target.value)} className={inputClass} /></label><label className="block text-[10px] font-medium text-[#716a60]">Category label<input value={deal.category} onChange={(event) => updateDeal(index, "category", event.target.value)} className={inputClass} /></label><div className="text-[10px] font-medium text-[#716a60]">Current price from product<p className="mt-1.5 flex h-10 items-center rounded-lg border border-[#e9e4dc] bg-[#f7f7f7] px-3 text-[11px] text-[#454139]">BDT {(productOptions.find((product) => product.id === deal.productId)?.currentPrice ?? deal.price) / 100}</p></div><label className="block text-[10px] font-medium text-[#716a60]">Reference price (BDT)<input type="number" value={deal.was / 100} onChange={(event) => updateDeal(index, "was", Number(event.target.value) * 100)} className={inputClass} /><span className="mt-1 block text-[9px] font-normal text-[#928a7e]">Checkout price follows the linked product. Set its selling and original prices in Products.</span></label><label className="block text-[10px] font-medium text-[#716a60] sm:col-span-2">Image alt text<input value={deal.alt} onChange={(event) => updateDeal(index, "alt", event.target.value)} className={inputClass} /></label></div></div></PanelCard>)}</div>
      </div>
      <div className="mt-5 flex justify-end"><Button className="min-w-[190px]" disabled={saving} loading={showSaving} successLabel="Saved" onClick={() => void save()}>{saving ? "Saving…" : <><Check size={14} /> Save homepage content</>}</Button></div>
    </>}
  </>;
}

function AnalyticsPage() {
  type Report = { year: number; months: { month: number; revenue: number; knownCost: number; profit: number; orderCount: number; missingCostItems: number }[]; totals: { revenue: number; knownCost: number; grossProfit: number | null; partialProfit: number; orderCount: number; missingCostItems: number } };
  const [year, setYear] = useState(new Date().getFullYear());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch(`/api/admin/profit?year=${year}`, { cache: "no-store" })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Could not load profit report."); return result as Report; })
      .then((result) => { if (active) { setReport(result); setError(""); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load profit report."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year]);
  const currentMonth = new Date().getFullYear() === year ? new Date().getMonth() : 0;
  const month = report?.months[currentMonth];
  const maxRevenue = Math.max(1, ...(report?.months.map((item) => item.revenue) ?? [1]));
  const monthName = new Intl.DateTimeFormat("en", { month: "short" });
  const stats = [
    { label: "Sales this month", value: month ? money(month.revenue) : "—", detail: `${month?.orderCount ?? 0} orders` },
    { label: "Gross profit this month", value: month?.missingCostItems ? "Incomplete" : month ? money(month.profit) : "—", detail: month?.missingCostItems ? `${month.missingCostItems} items need cost data` : "Sales less product cost" },
    { label: `Sales in ${year}`, value: report ? money(report.totals.revenue) : "—", detail: `${report?.totals.orderCount ?? 0} active or completed orders` },
    { label: `Gross profit in ${year}`, value: report?.totals.grossProfit == null ? report ? "Incomplete" : "—" : money(report.totals.grossProfit), detail: report?.totals.missingCostItems ? `${report.totals.missingCostItems} items need cost data` : "Sales less product cost" },
  ];
  return <><SectionHeading title="Sales &amp; profit" description="Track confirmed product sales, saved unit costs, and gross profit by month and year." action={<label className="flex items-center gap-2 rounded-lg border border-[#e9e4dc] bg-white px-3 py-2 text-[10px] text-[#716a60]"><CalendarDays size={14} /> Year <select aria-label="Report year" value={year} onChange={(event) => setYear(Number(event.target.value))} className="bg-transparent font-medium text-[#48443d] outline-none">{Array.from({ length: 6 }, (_, index) => new Date().getFullYear() - index).map((value) => <option key={value}>{value}</option>)}</select></label>} />
    {error && <div className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-4 text-[11px] text-[#8f493b]">{error}{error.includes("not configured") && <p className="mt-1 text-[10px]">Configure Supabase, apply all migrations, and add product unit costs to start reporting.</p>}</div>}
    {report?.totals.missingCostItems ? <div className="mb-4 rounded-lg border border-[#eadfc8] bg-[#fbf6ea] p-3 text-[10px] text-[#806744]">Profit is incomplete because {report.totals.missingCostItems} sold line items do not have a saved unit cost. Add costs to products; historic order lines need their original costs entered to complete those periods.</div> : null}
    <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.map((stat) => <PanelCard key={stat.label} className="p-4"><p className="text-[10px] text-[#8f887e]">{stat.label}</p><strong className="mt-2 block text-[20px] text-[#34312c]">{loading ? "Loading…" : stat.value}</strong><p className="mt-1 text-[9px] text-[#9a9388]">{stat.detail}</p></PanelCard>)}</div>
    <PanelCard className="mb-4 p-5"><div className="flex items-start justify-between"><div><h2 className="text-[13px] font-semibold text-[#34312c]">Monthly sales and gross profit</h2><p className="mt-1 text-[10px] text-[#a09a90]">Revenue excludes delivery fees; gross profit subtracts product costs.</p></div><div className="flex gap-3 text-[9px] text-[#827b70]"><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#bd8547]" />Sales</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#d9c8ad]" />Profit</span></div></div><div className="mt-5 grid h-56 grid-cols-6 items-end gap-2 border-b border-[#f0ece6] px-1 sm:grid-cols-12 sm:gap-3">{(report?.months ?? Array.from({ length: 12 }, (_, index) => ({ month: index + 1, revenue: 0, profit: 0, missingCostItems: 0 }))).map((item) => <div key={item.month} className="flex h-full flex-col items-center justify-end gap-2"><div className="flex h-[85%] w-full items-end justify-center gap-0.5">{item.revenue > 0 && <div title={`Sales ${money(item.revenue)}`} className="w-1/2 max-w-5 rounded-t bg-[#bd8547]" style={{ height: `${Math.max(4, item.revenue / maxRevenue * 100)}%` }} />}{item.profit > 0 && <div title={`Gross profit ${money(item.profit)}`} className="w-1/2 max-w-5 rounded-t bg-[#d9c8ad]" style={{ height: `${Math.max(4, item.profit / maxRevenue * 100)}%` }} />}</div><span className="mb-2 text-[9px] text-[#aaa399]">{monthName.format(new Date(year, item.month - 1, 1))}</span></div>)}</div>{!loading && report?.totals.orderCount === 0 && <p className="pt-4 text-center text-[10px] text-[#928a7e]">No fulfilled orders are recorded for {year} yet.</p>}</PanelCard>
    <PanelCard className="overflow-hidden"><div className="border-b border-[#f0ece6] px-5 py-4"><h2 className="text-[13px] font-semibold text-[#34312c]">Monthly breakdown</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-[10px]"><thead className="bg-white uppercase tracking-[.08em] text-[#948c80]"><tr>{["Month", "Orders", "Product sales", "Known cost", "Gross profit"].map((label) => <th key={label} className="px-5 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{report?.months.map((item) => <tr key={item.month} className="border-t border-[#f3f0ea] text-[#625d55]"><td className="px-5 py-3 font-medium text-[#48443d]">{new Intl.DateTimeFormat("en", { month: "long" }).format(new Date(year, item.month - 1, 1))}</td><td className="px-5 py-3">{item.orderCount}</td><td className="px-5 py-3">{money(item.revenue)}</td><td className="px-5 py-3">{money(item.knownCost)}</td><td className="px-5 py-3 font-semibold">{item.missingCostItems ? "Incomplete" : money(item.profit)}</td></tr>)}</tbody></table></div></PanelCard>
  </>;
}

type StoreProfileSettings = { name: string; contact_email: string; phone: string; currency: string; country: string };

function SettingsPage() {
  const [settings, setSettings] = useState<StoreProfileSettings>({ name: "", contact_email: "", phone: "", currency: "BDT", country: "Bangladesh" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const showSaving = useDelayedLoading(saving);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/settings", { cache: "no-store" }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Store settings could not be loaded.");
      return result.settings as StoreProfileSettings;
    }).then((data) => { if (active) setSettings(data); }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Store settings could not be loaded."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Store settings could not be saved.");
      setNotice("Store profile saved in Supabase.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Store settings could not be saved."); }
    finally { setSaving(false); }
  };
  const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-[#e9e4dc] bg-white px-3 text-[11px] text-[#454139] outline-none focus:border-[#c9a06a] disabled:bg-[#f6f4f0]";
  return <>
    <SectionHeading title="Settings" description="Store profile settings saved in Supabase." />
    {error && <p role="alert" className="mb-4 rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-[11px] text-[#8f493b]">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-lg border border-[#d7e4d2] bg-[#f2f6ef] p-3 text-[11px] text-[#587052]">{notice}</p>}
    <PanelCard className="p-5 sm:p-6"><h2 className="text-[14px] font-semibold text-[#38352f]">Store profile</h2><p className="mt-1 text-[10px] text-[#9a9388]">Contact details and the supported storefront currency.</p>
      <form onSubmit={save} className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="text-[10px] font-medium text-[#716a60]">Store name<input required maxLength={120} disabled={loading} value={settings.name} onChange={(event) => setSettings({ ...settings, name: event.target.value })} className={fieldClass} /></label>
        <label className="text-[10px] font-medium text-[#716a60]">Contact email<input type="email" maxLength={254} disabled={loading} value={settings.contact_email} onChange={(event) => setSettings({ ...settings, contact_email: event.target.value })} className={fieldClass} /></label>
        <label className="text-[10px] font-medium text-[#716a60]">Phone<input type="tel" maxLength={40} disabled={loading} value={settings.phone} onChange={(event) => setSettings({ ...settings, phone: event.target.value })} className={fieldClass} /></label>
        <label className="text-[10px] font-medium text-[#716a60]">Currency<input disabled value="BDT ? Bangladeshi Taka" className={fieldClass} /></label>
        <div className="flex justify-end sm:col-span-2"><Button className="min-w-[136px]" type="submit" disabled={loading || saving} loading={showSaving} successLabel="Saved">{saving ? "Saving…" : "Save changes"}</Button></div>
      </form>
    </PanelCard>
  </>;
}

export default function AdminPanel({ adminEmail, onSignOut, signingOut }: { adminEmail: string; onSignOut: () => void; signingOut: boolean }) {
  const [page, setPage] = useState<PanelKey>("Overview");
  const [globalSearch, setGlobalSearch] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  const pageDescriptions: Record<PanelKey, string> = { Overview: "Store performance at a glance", Orders: "Manage orders and fulfillment", "Custom requests": "Review customer ideas and reference material", Products: "Manage your product catalogue", Categories: "Organize your catalogue", Customers: "Customer directory and activity", Reviews: "Customer product feedback", Coupons: "Discounts and promotions", Rewards: "Customer loyalty programme", "Media library": "Images used in your store", "Homepage content": "Manage hero, category, and hot deal imagery", Analytics: "Store performance and trends", Settings: "Store preferences and team access" };
  const Content = useMemo(() => {
    switch (page) {
      case "Orders": return <OrdersPage />;
      case "Custom requests": return <CustomRequestsPage />;
      case "Products": return <ProductsPage />;
      case "Categories": return <CategoriesPage />;
      case "Customers": return <CustomersPage />;
      case "Reviews": return <ReviewsPage />;
      case "Coupons": return <CouponsPage />;
      case "Rewards": return <RewardsPage />;
      case "Media library": return <MediaPage />;
      case "Homepage content": return <HomepageContentPage />;
      case "Analytics": return <AnalyticsPage />;
      case "Settings": return <SettingsPage />;
      default: return <Overview onNavigate={setPage} />;
    }
  }, [page]);
  const renderNav = (group: "Store" | "Engage" | "Manage") => <div className="mb-5"><p className="mb-2 px-3 text-[9px] font-semibold uppercase tracking-[.16em] text-[#858585]">{group}</p><div className="space-y-0.5">{navigation.filter((item) => item.group === group).map(({ label, icon: Icon }) => <button key={label} onClick={() => { setPage(label); setMobileMenu(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[11px] transition ${page === label ? "bg-[#171717] font-semibold text-white" : "text-[#555555] hover:bg-[#f3f3f3] hover:text-black"}`}><Icon size={15} strokeWidth={1.8} />{label}</button>)}</div></div>;

  return <div className="admin-panel min-h-screen bg-[#f7f7f7] text-[#171717] [font-family:Inter,ui-sans-serif,system-ui,sans-serif]">
    {mobileMenu && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMobileMenu(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[238px] flex-col border-r border-[#ece6dd] bg-white px-3 transition-transform lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}><div className="flex h-[68px] items-center gap-3 border-b border-[#eee8df] px-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#252723] text-[#d6b17a]"><span className="font-serif text-[16px]">C</span></div><div><p className="text-[12px] font-semibold tracking-[.04em] text-[#312e28]">CLOUD LAMPS</p><p className="mt-0.5 text-[8px] font-medium uppercase tracking-[.2em] text-[#9b7547]">Store studio</p></div><span className="ml-auto rounded-md border border-[#e9e2d7] px-1.5 py-1 text-[8px] uppercase tracking-wider text-[#827b70]">Admin</span></div><nav className="min-h-0 flex-1 overflow-y-auto px-1 pt-5">{renderNav("Store")}{renderNav("Engage")}{renderNav("Manage")}</nav><div className="border-t border-[#eee8df] px-2 py-3"><div className="flex items-center gap-2.5 rounded-lg p-2"><div className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[10px] font-semibold text-[#775832]">{adminEmail.slice(0, 2).toUpperCase() || "AD"}</div><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-semibold text-[#49443c]">Store administrator</p><p className="truncate text-[9px] text-[#a09a90]">{adminEmail}</p></div></div></div></aside>
    <div className="min-h-screen lg:pl-[238px]"><header className="sticky top-0 z-20 flex h-[62px] items-center gap-4 border-b border-[#ece6dd] bg-white/95 px-4 backdrop-blur sm:px-7"><button aria-label="Open navigation" onClick={() => setMobileMenu(true)} className="rounded-md p-2 text-[#716a60] hover:bg-white lg:hidden"><Menu size={18} /></button><div className="hidden items-center gap-2 text-[10px] text-[#a19a90] sm:flex"><span>Store</span><ChevronRight size={12} /><span className="font-medium text-[#4b463e]">{page}</span></div><div className="ml-auto flex items-center gap-2 sm:gap-3"><label className="hidden h-9 w-[230px] items-center gap-2 rounded-lg border border-[#e9e4dc] bg-white px-2.5 text-[#9a9388] md:flex"><Search size={14} /><input value={globalSearch} onChange={(e) => setGlobalSearch(e.target.value)} placeholder="Search anything…" className="min-w-0 flex-1 bg-transparent text-[10px] outline-none placeholder:text-[#aaa399]" /><kbd className="rounded border border-[#e9e4dc] px-1 py-0.5 text-[8px]">⌘ K</kbd></label><button aria-label="Notifications" className="relative rounded-lg p-2 text-[#777168] hover:bg-white"><Bell size={16} /><span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#bd8547]" /></button><div className="hidden h-6 border-l border-[#e9e4dc] sm:block" /><span title={adminEmail} className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[9px] font-semibold text-[#775832]">{adminEmail.slice(0, 1).toUpperCase()}</span><button type="button" onClick={onSignOut} disabled={signingOut} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#e9e4dc] bg-white px-2.5 text-[10px] font-medium text-[#625d55] transition hover:border-[#c9b99f] hover:bg-[#faf8f4] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a67c3d] focus-visible:ring-offset-2"><LogOut size={14} />{signingOut ? "Signing out…" : "Sign out"}</button></div></header>
      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7 sm:py-8"><div className="mb-6 flex items-center justify-between"><div><p className="text-[9px] font-medium uppercase tracking-[.16em] text-[#a77b47]">Cloud Lamps &amp; Mirrors <span className="px-1.5 text-[#c7b9a4]">/</span> Admin</p><p className="mt-1 text-[10px] text-[#aaa297]">{pageDescriptions[page]}</p></div><div className="hidden items-center gap-2 text-[9px] text-[#9a9388] sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#9aaf8c]" />Admin workspace</div></div>{globalSearch && <div className="mb-4 rounded-lg border border-[#e8dfd2] bg-white px-4 py-2.5 text-[10px] text-[#716a60]">Search preview: “{globalSearch}” · Use the search field inside a section to filter its records.</div>}{Content}<footer className="mt-8 flex flex-wrap justify-between gap-2 border-t border-[#ece6dd] pt-4 text-[9px] text-[#aaa297]"><span>Cloud Lamps &amp; Mirrors · Store management</span><span className="flex items-center gap-1"><CircleHelp size={11} /> Signed in as {adminEmail}</span></footer></main></div>
  </div>;
}
