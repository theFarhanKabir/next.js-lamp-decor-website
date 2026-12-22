"use client";
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, createContext, useContext } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createPortal, flushSync } from "react-dom";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { createClient as createSupabaseBrowserClient } from "../lib/supabase/client";
import { apiFetch } from "../lib/api";
import { useDelayedLoading } from "../lib/use-delayed-loading";
import {
  ShoppingBag, ShoppingCart, Heart, Home, Search, User, X, Menu,
  ChevronRight, ChevronLeft, ChevronDown, Star, Minus, Plus,
  ArrowRight, ArrowLeft, Check, Package, Truck, Shield, Award, Share2,
  SlidersHorizontal, RotateCcw, Filter, Sliders, CheckSquare, Square
} from "lucide-react";
import type { Product } from "./catalog";
import { DEFAULT_HOMEPAGE_CONTENT, type HomepageContent } from "./homepage-content";

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────


interface CartItem {
  id: string;
  product: Product;
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
  selectedFabric?: string;
  selectedLegFinish?: string;
  price: number;
}

type StoredCartItem = { productId: string; quantity: number; options: { size?: string; color?: string; fabric?: string; legFinish?: string } };
type StoredCustomerState = { cartItems: StoredCartItem[]; wishlistProductIds: string[] };

interface ToastItem {
  id: string;
  product: Product;
  variant: string;
}

type Page = { name: string; params?: Record<string, string> };
type StoreSubcategory = { name: string; slug: string; parentSlug: string; parentName: string };
type CatalogSource = "loading" | "unconfigured" | "unavailable" | "supabase";

interface AppCtx {
  products: Product[];
  categories: StoreSubcategory[];
  catalogSource: CatalogSource;
  homepageContent: HomepageContent;
  cart: CartItem[];
  wishlist: string[];
  miniCartOpen: boolean;
  searchOpen: boolean;
  toasts: ToastItem[];
  user: SupabaseUser | null;
  authReady: boolean;
  storeStateReady: boolean;
  currentPage: Page;
  navigate: (name: string, params?: Record<string, string>, options?: { sharedImage?: HTMLElement | null }) => void;
  goBack: () => void;
  navigationTransition: "fade" | "sibling-forward" | "sibling-backward" | "shared" | "shared-backward";
  sharedTransitionProductId: string | null;
  addToCart: (product: Product, opts?: { size?: string; color?: string; fabric?: string; legFinish?: string; quantity?: number; price?: number }) => void;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  updateQty: (id: string, qty: number) => void;
  toggleWishlist: (id: string) => void;
  signOut: () => Promise<void>;
  openMiniCart: () => void;
  closeMiniCart: () => void;
  openSearch: () => void;
  closeSearch: () => void;
  dismissToast: (id: string) => void;
  cartCount: number;
  cartSubtotal: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// PRELOADER & REVEAL ANIMATION COMPONENTS
// ─────────────────────────────────────────────────────────────────────────────

const FALLBACK_IMG = "https://images.unsplash.com/photo-1775667693473-91e07000bb1a?auto=format&fit=crop&w=800&q=80";
// Temporary demo switch. Set to true to restore customer authentication after SMS verification is configured.
const CUSTOMER_AUTH_ENABLED = false;
const CUSTOMER_AUTH_ROUTES = new Set(["account", "login", "register", "forgot-password", "reset-password"]);

function handleImgError(e: React.SyntheticEvent<HTMLImageElement, Event>) {
  e.currentTarget.onerror = null;
  e.currentTarget.src = FALLBACK_IMG;
}

function LoadingSkeleton({ className }: { className: string }) {
  return <div aria-hidden="true" className={`loading-skeleton rounded-md ${className}`} />;
}

function CollectionLoadingSkeleton() {
  return <div role="status" aria-label="Loading collection" className="loading-content-enter grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-3">
    <span className="sr-only">Loading collection…</span>
    {Array.from({ length: 8 }, (_, index) => <div key={index} className="min-w-0">
      <LoadingSkeleton className="mb-4 aspect-[4/5] w-full rounded-lg" />
      <LoadingSkeleton className="h-3.5 w-3/4" />
      <LoadingSkeleton className="mt-2 h-3 w-1/3" />
    </div>)}
  </div>;
}

function ProductPageLoadingSkeleton() {
  return <section role="status" aria-label="Loading product" className="loading-content-enter mx-auto max-w-[1800px] px-5 py-8 sm:px-8">
    <span className="sr-only">Loading product details…</span>
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-20">
      <div><LoadingSkeleton className="aspect-[4/5] w-full rounded-lg" /><div className="mt-4 grid grid-cols-4 gap-3">{Array.from({ length: 4 }, (_, index) => <LoadingSkeleton key={index} className="aspect-[4/5] rounded-md" />)}</div></div>
      <div className="pt-2"><LoadingSkeleton className="h-3 w-32" /><LoadingSkeleton className="mt-6 h-9 w-4/5" /><LoadingSkeleton className="mt-3 h-4 w-1/3" /><LoadingSkeleton className="mt-8 h-24 w-full rounded-lg" /><LoadingSkeleton className="mt-7 h-11 w-full rounded-md" /></div>
    </div>
  </section>;
}

function Reveal({
  children,
  delay = 0,
  className = "",
  direction = "up",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  direction?: "up" | "down" | "left" | "right" | "none";
}) {
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: "0px 0px -20px 0px" }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const getTransform = () => {
    if (!visible) {
      if (direction === "up") return "translateY(32px)";
      if (direction === "down") return "translateY(-32px)";
      if (direction === "left") return "translateX(32px)";
      if (direction === "right") return "translateX(-32px)";
      return "scale(0.97)";
    }
    return "translateY(0) translateX(0) scale(1)";
  };

  return (
    <div
      ref={ref}
      className={`transition-all duration-700 cubic-bezier(0.16, 1, 0.3, 1) ${className}`}
      style={{
        opacity: visible ? 1 : 0,
        transform: getTransform(),
        transitionDelay: `${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────────────────────

const U = (id: string, w = 800) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

const HERO_SLIDES = [
  {
    image: U("photo-1721824296808-92c325601dd8", 1800),
    eyebrow: "THE SHADE EDIT",
    headline: "Quiet forms.\nBeautifully reflected.",
    subtext: "Thoughtful lighting and mirror details for a more balanced home.",
  },
  {
    image: U("photo-1540759772348-12e90305e8f4", 1800),
    eyebrow: "MIRRORS THAT OPEN A ROOM",
    headline: "Let the light\nfind its way in.",
    subtext: "Reflective forms and finely finished frames for everyday spaces.",
  },
  {
    image: U("photo-1716593145277-36e92b658bfe", 1800),
    eyebrow: "LIGHT, LAYERED",
    headline: "A softer light\nfor quieter rooms.",
    subtext: "Sculptural lamps and considered mirrors in calm, cool tones.",
  },
];

const CATEGORIES = [
  { name: "Lamps", image: U("photo-1778880707611-d1f09e32b4e2", 600), slug: "lighting" },
  { name: "Mirrors", image: U("photo-1542485028-6e019f9c8a8e", 600), slug: "mirrors" },
  { name: "Tables", image: U("photo-1784651859128-b04c1d4732f3", 600), slug: "tables" },
  { name: "Shades", image: U("photo-1774444052266-2e4b58d85c3b", 600), slug: "shades" },
  { name: "New Arrivals", image: U("photo-1775667693473-91e07000bb1a", 600), slug: "new" },
  { name: "Sale", image: U("photo-1542485028-6e019f9c8a8e", 600), slug: "sale" },
];

const NAV_ITEMS: { label: string; slug: string; hasMega: boolean; page?: string }[] = [
  { label: "COLLECTIONS", slug: "all", hasMega: false },
  { label: "LAMPS", slug: "lighting", hasMega: true },
  { label: "MIRRORS", slug: "mirrors", hasMega: true },
  { label: "TABLES", slug: "tables", hasMega: true },
  { label: "SHADES", slug: "shades", hasMega: true },
  { label: "CUSTOMIZE", slug: "all", page: "custom-request", hasMega: false },
];

//

// ─────────────────────────────────────────────────────────────────────────────
// UTILS
// ─────────────────────────────────────────────────────────────────────────────

function formatPrice(p: number): string {
  return "৳" + (p / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function productImageSrcSet(product: Product, imageUrl: string) {
  const variants = product.imageVariants?.[imageUrl]
    ?? product.swatches.find((swatch) => swatch.imageUrl === imageUrl)?.imageVariants;
  return responsiveImageSrcSet(variants);
}

function responsiveImageSrcSet(variants?: { url: string; width: number }[]) {
  return variants?.length ? variants.map((variant) => `${variant.url} ${variant.width}w`).join(", ") : undefined;
}

function resolvePrice(product: Product, size?: string): number {
  let price = product.salePrice ?? product.basePrice;
  if (size && product.sizes) {
    const s = product.sizes.find((x) => x.label === size);
    if (s) price += s.delta;
  }
  return price;
}

function cartItemPrice(product: Product, options: StoredCartItem["options"]): number {
  let price = resolvePrice(product, options.size);
  for (const [collection, label] of [[product.fabrics, options.fabric], [product.legs, options.legFinish]] as const) {
    if (!label || !collection) continue;
    const option = collection.find((item) => item.label === label);
    if (option) price += option.delta;
  }
  return price;
}

function parseStoredState(value: unknown): StoredCustomerState {
  if (!value || typeof value !== "object") return { cartItems: [], wishlistProductIds: [] };
  const record = value as Record<string, unknown>;
  const cartItems = Array.isArray(record.cartItems) ? record.cartItems.flatMap((raw): StoredCartItem[] => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const productId = typeof item.productId === "string" ? item.productId : "";
    const quantity = Number(item.quantity);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) return [];
    const rawOptions = item.options && typeof item.options === "object" ? item.options as Record<string, unknown> : {};
    const options: StoredCartItem["options"] = {};
    for (const key of ["size", "color", "fabric", "legFinish"] as const) {
      if (typeof rawOptions[key] === "string" && rawOptions[key].length <= 80) options[key] = rawOptions[key] as string;
    }
    return [{ productId, quantity, options }];
  }).slice(0, 100) : [];
  const wishlistProductIds = Array.isArray(record.wishlistProductIds)
    ? [...new Set(record.wishlistProductIds.filter((id): id is string => typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)))].slice(0, 300)
    : [];
  return { cartItems, wishlistProductIds };
}

function mergeStoredStates(...states: StoredCustomerState[]): StoredCustomerState {
  const cartByKey = new Map<string, StoredCartItem>();
  const wishlist = new Set<string>();
  const [remoteState, accountCache, ...guestStates] = states;
  // The account cache and Supabase row are two copies of the same cart. Keep
  // the larger quantity for matching variants; only a guest cart is additive.
  for (const state of [remoteState, accountCache].filter(Boolean)) {
    for (const item of state.cartItems) {
      const key = `${item.productId}:${JSON.stringify(item.options)}`;
      const existing = cartByKey.get(key);
      cartByKey.set(key, { ...item, quantity: Math.max(existing?.quantity ?? 0, item.quantity) });
    }
    for (const productId of state.wishlistProductIds) wishlist.add(productId);
  }
  for (const state of guestStates) {
    for (const item of state.cartItems) {
      const key = `${item.productId}:${JSON.stringify(item.options)}`;
      const existing = cartByKey.get(key);
      cartByKey.set(key, { ...item, quantity: Math.min(50, (existing?.quantity ?? 0) + item.quantity) });
    }
    for (const productId of state.wishlistProductIds) wishlist.add(productId);
  }
  return { cartItems: [...cartByKey.values()].slice(0, 100), wishlistProductIds: [...wishlist].slice(0, 300) };
}

function materializeCart(state: StoredCustomerState, products: Product[]): CartItem[] {
  const productById = new Map(products.map((product) => [product.id, product]));
  return state.cartItems.flatMap((stored): CartItem[] => {
    const product = productById.get(stored.productId);
    if (!product) return [];
    return [{
      id: uid(), product, quantity: stored.quantity,
      selectedSize: stored.options.size, selectedColor: stored.options.color,
      selectedFabric: stored.options.fabric, selectedLegFinish: stored.options.legFinish,
      price: cartItemPrice(product, stored.options),
    }];
  });
}

function storedStateFromCart(cart: CartItem[], wishlist: string[]): StoredCustomerState {
  return {
    cartItems: cart.map((item) => ({
      productId: item.product.id,
      quantity: item.quantity,
      options: {
        size: item.selectedSize, color: item.selectedColor,
        fabric: item.selectedFabric, legFinish: item.selectedLegFinish,
      },
    })),
    wishlistProductIds: wishlist,
  };
}

function uid() {
  return Math.random().toString(36).slice(2);
}

// ─────────────────────────────────────────────────────────────────────────────
// CONTEXT
// ─────────────────────────────────────────────────────────────────────────────

const AppContext = createContext<AppCtx>(null!);
function useApp() {
  return useContext(AppContext);
}

function pageFromPathname(pathname: string): Page {
  const segments = pathname.split("/").filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });

  if (segments.length === 0) return { name: "home" };
  if (segments[0] === "collections") {
    return { name: "listing", params: { category: segments[1] || "all" } };
  }
  if (segments[0] === "products") {
    return segments[1]
      ? { name: "product", params: { id: segments[1] } }
      : { name: "listing", params: { category: "all" } };
  }
  if (["cart", "wishlist", "checkout"].includes(segments[0])) {
    return { name: segments[0] };
  }
  if (["account", "login", "register", "forgot-password", "reset-password"].includes(segments[0])) {
    return { name: segments[0] };
  }
  if (segments[0] === "custom-request") return { name: "custom-request" };

  return { name: "not-found" };
}

function routeForPage(name: string, params?: Record<string, string>) {
  switch (name) {
    case "home":
      return "/";
    case "listing": {
      const category = params?.category?.trim();
      return !category || category.toLowerCase() === "all"
        ? "/collections"
        : `/collections/${encodeURIComponent(category.toLowerCase().replace(/\s+/g, "-"))}`;
    }
    case "product":
      return params?.id ? `/products/${encodeURIComponent(params.id)}` : "/collections";
    case "cart":
    case "wishlist":
    case "checkout":
    case "account":
    case "login":
    case "register":
    case "forgot-password":
    case "reset-password":
      return `/${name}`;
    case "custom-request":
      return "/custom-request";
    default:
      return "/";
  }
}

const siblingNavigationPages = new Set(["home", "listing", "cart", "wishlist"]);
const areSiblingPages = (from: string, to: string) => from !== to && siblingNavigationPages.has(from) && siblingNavigationPages.has(to);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [storeStateReady, setStoreStateReady] = useState(false);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<StoreSubcategory[]>([]);
  const [catalogSource, setCatalogSource] = useState<CatalogSource>("loading");
  const [homepageContent, setHomepageContent] = useState<HomepageContent>(DEFAULT_HOMEPAGE_CONTENT);
  const [navigationTransition, setNavigationTransition] = useState<AppCtx["navigationTransition"]>("fade");
  const [sharedTransitionProductId, setSharedTransitionProductId] = useState<string | null>(null);
  const scrollPositionsRef = useRef(new Map<string, number>());
  const pendingPopstateRef = useRef(false);
  const previousPathnameRef = useRef(pathname || "/");
  const hydratedStateKeyRef = useRef("");
  const storeStateKey = authReady ? `cloud-lamps-store-state-v1:${user?.id ?? "guest"}` : "";
  const currentPage = pageFromPathname(pathname || "/");

  useEffect(() => {
    const onPopState = () => {
      pendingPopstateRef.current = true;
      const previousPage = pageFromPathname(previousPathnameRef.current);
      const nextPage = pageFromPathname(window.location.pathname);
      const sharedBack = previousPage.name === "product" && nextPage.name === "listing" && sharedTransitionProductId === previousPage.params?.id;
      const sharedForward = previousPage.name === "listing" && nextPage.name === "product" && sharedTransitionProductId === nextPage.params?.id;
      const siblingBack = areSiblingPages(previousPage.name, nextPage.name);
      const transition: AppCtx["navigationTransition"] = sharedBack ? "shared-backward" : sharedForward ? "shared" : siblingBack ? "sibling-backward" : "fade";
      const transitionDocument = document as Document & { startViewTransition?: (callback: () => void) => { finished: Promise<void> } };
      if (transitionDocument.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        document.documentElement.dataset.pageTransition = transition;
        document.documentElement.dataset.nativeViewTransition = "true";
        try {
          const viewTransition = transitionDocument.startViewTransition.call(document, () => setNavigationTransition(transition));
          void viewTransition.finished.finally(() => {
            delete document.documentElement.dataset.nativeViewTransition;
            delete document.documentElement.dataset.pageTransition;
          });
        } catch {
          delete document.documentElement.dataset.nativeViewTransition;
          delete document.documentElement.dataset.pageTransition;
          setNavigationTransition(transition);
        }
      } else setNavigationTransition(transition);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [sharedTransitionProductId]);

  useLayoutEffect(() => {
    const nextPathname = pathname || "/";
    if (previousPathnameRef.current === nextPathname) return;
    const nextPage = pageFromPathname(nextPathname);
    const previousPage = pageFromPathname(previousPathnameRef.current);
    const isSiblingNavigation = areSiblingPages(previousPage.name, nextPage.name);
    const isBack = pendingPopstateRef.current;
    if (isBack) {
      const isSharedBack = previousPage.name === "product" && nextPage.name === "listing" && sharedTransitionProductId === previousPage.params?.id;
      setNavigationTransition(isSharedBack ? "shared-backward" : isSiblingNavigation ? "sibling-backward" : "fade");
      const restoreY = scrollPositionsRef.current.get(nextPathname);
      if (restoreY !== undefined) window.scrollTo({ top: restoreY, behavior: "auto" });
    } else window.scrollTo({ top: 0, behavior: "auto" });
    previousPathnameRef.current = nextPathname;
    pendingPopstateRef.current = false;
  }, [pathname, sharedTransitionProductId]);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    const loadCatalog = () => {
      const currentRequest = ++requestId;
      apiFetch("/api/catalog", { cache: "no-store" }).then((response) => response.json()).then((result) => {
        if (!active || currentRequest !== requestId) return;
        setProducts(Array.isArray(result.products) ? result.products : []);
        setCategories(Array.isArray(result.categories) ? result.categories : []);
        setCatalogSource(result.source === "supabase" ? "supabase" : result.source === "unconfigured" ? "unconfigured" : "unavailable");
      }).catch(() => {
        if (active && currentRequest === requestId) {
          setProducts([]);
          setCategories([]);
          setCatalogSource("unavailable");
        }
      });
    };
    loadCatalog();
    window.addEventListener("storefront-data-updated", loadCatalog);
    return () => { active = false; window.removeEventListener("storefront-data-updated", loadCatalog); };
  }, []);

  useEffect(() => {
    if (!storeStateKey || catalogSource === "loading") return;
    let active = true;
    hydratedStateKeyRef.current = "";
    setStoreStateReady(false);
    if (catalogSource !== "supabase") {
      setCart([]);
      setWishlist([]);
      setStoreStateReady(true);
      return () => { active = false; };
    }
    const readLocal = (key: string) => {
      try { return parseStoredState(JSON.parse(window.localStorage.getItem(key) ?? "null")); }
      catch { return { cartItems: [], wishlistProductIds: [] }; }
    };
    const loadState = async () => {
      const localState = readLocal(storeStateKey);
      const guestState = user ? readLocal("cloud-lamps-store-state-v1:guest") : { cartItems: [], wishlistProductIds: [] };
      let remoteState: StoredCustomerState = { cartItems: [], wishlistProductIds: [] };
      if (user) {
        try {
          const response = await apiFetch("/api/customer/state", { cache: "no-store" });
          if (response.ok) remoteState = parseStoredState(await response.json());
        } catch { /* Use the local account cache until the service is reachable. */ }
      }
      if (!active) return;
      const availableIds = new Set(products.map((product) => product.id));
      const merged = mergeStoredStates(remoteState, localState, guestState);
      merged.cartItems = merged.cartItems.filter((item) => availableIds.has(item.productId));
      merged.wishlistProductIds = merged.wishlistProductIds.filter((id) => availableIds.has(id));
      setCart(materializeCart(merged, products));
      setWishlist(merged.wishlistProductIds);
      hydratedStateKeyRef.current = storeStateKey;
      setStoreStateReady(true);
      try { window.localStorage.setItem(storeStateKey, JSON.stringify(merged)); } catch { /* Browser storage may be unavailable. */ }
      if (user) {
        try {
          const response = await apiFetch("/api/customer/state", {
            method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(merged),
          });
          if (response.ok && (guestState.cartItems.length || guestState.wishlistProductIds.length)) {
            window.localStorage.removeItem("cloud-lamps-store-state-v1:guest");
          }
        } catch { /* The local account cache remains available for the next attempt. */ }
      }
    };
    void loadState();
    return () => { active = false; };
  }, [storeStateKey, catalogSource, products, user]);

  useEffect(() => {
    if (!storeStateReady || !storeStateKey || hydratedStateKeyRef.current !== storeStateKey) return;
    const state = storedStateFromCart(cart, wishlist);
    try { window.localStorage.setItem(storeStateKey, JSON.stringify(state)); } catch { /* Browser storage may be unavailable. */ }
    if (!user) return;
    const timer = window.setTimeout(() => {
      void apiFetch("/api/customer/state", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      }).catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [cart, wishlist, storeStateReady, storeStateKey, user]);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    const loadHomepageContent = () => {
      const currentRequest = ++requestId;
      apiFetch("/api/homepage-content", { cache: "no-store" }).then((response) => response.json()).then((result) => {
        if (active && currentRequest === requestId && result.content?.heroSlides && result.content?.categories && result.content?.hotDeals) setHomepageContent(result.content);
      }).catch(() => {});
    };
    loadHomepageContent();
    window.addEventListener("storefront-data-updated", loadHomepageContent);
    return () => { active = false; window.removeEventListener("storefront-data-updated", loadHomepageContent); };
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      if (data.user?.app_metadata?.role === "admin") {
        // Clear a legacy shared admin cookie once so it cannot appear as a customer login.
        await supabase.auth.signOut({ scope: "local" });
        if (active) { setUser(null); setAuthReady(true); }
        return;
      }
      setUser(data.user);
      setAuthReady(true);
    }).catch(() => {
      if (active) setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.app_metadata?.role === "admin") {
        void supabase.auth.signOut({ scope: "local" });
        setUser(null);
      } else setUser(session?.user ?? null);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const navigate = useCallback((name: string, params?: Record<string, string>, options?: { sharedImage?: HTMLElement | null }) => {
    const destination = routeForPage(name, params);
    const transition: AppCtx["navigationTransition"] = name === "product" && currentPage.name !== "product" && options?.sharedImage
      ? "shared"
      : areSiblingPages(currentPage.name, name) ? "sibling-forward" : "fade";
    scrollPositionsRef.current.set(pathname || "/", window.scrollY);
    const update = () => {
      setNavigationTransition(transition);
      setSharedTransitionProductId(transition === "shared" ? params?.id ?? null : null);
      if (transition === "shared" && options?.sharedImage) options.sharedImage.style.setProperty("view-transition-name", "storefront-product-image");
      router.push(destination, { scroll: false });
    };
    const transitionDocument = document as Document & { startViewTransition?: (callback: () => void) => { finished: Promise<void> } };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (transitionDocument.startViewTransition && !reducedMotion) {
      document.documentElement.dataset.pageTransition = transition;
      document.documentElement.dataset.nativeViewTransition = "true";
      try {
        const viewTransition = transitionDocument.startViewTransition.call(document, update);
        void viewTransition.finished.finally(() => {
          delete document.documentElement.dataset.nativeViewTransition;
          delete document.documentElement.dataset.pageTransition;
          options?.sharedImage?.style.removeProperty("view-transition-name");
        });
      } catch {
        delete document.documentElement.dataset.nativeViewTransition;
        delete document.documentElement.dataset.pageTransition;
        update();
        if (options?.sharedImage) window.setTimeout(() => options.sharedImage?.style.removeProperty("view-transition-name"), 360);
      }
    } else {
      update();
      if (options?.sharedImage) window.setTimeout(() => options.sharedImage?.style.removeProperty("view-transition-name"), 360);
    }
  }, [currentPage.name, pathname, router]);

  const goBack = useCallback(() => {
    router.back();
  }, [router]);
  const addToCart = useCallback((product: Product, opts?: { size?: string; color?: string; fabric?: string; legFinish?: string; quantity?: number; price?: number }) => {
    const quantity = Math.max(1, Math.floor(opts?.quantity ?? 1));
    const options = { size: opts?.size, color: opts?.color, fabric: opts?.fabric, legFinish: opts?.legFinish };
    const price = opts?.price ?? cartItemPrice(product, options);
    setCart((prev) => {
      const existing = prev.find(
        (i) => i.product.id === product.id && i.selectedColor === opts?.color && i.selectedSize === opts?.size
          && i.selectedFabric === opts?.fabric && i.selectedLegFinish === opts?.legFinish
      );
      if (existing) {
        return prev.map((i) =>
          i.id === existing.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [...prev, { id: uid(), product, quantity, selectedSize: opts?.size, selectedColor: opts?.color, selectedFabric: opts?.fabric, selectedLegFinish: opts?.legFinish, price }];
    });
    const variant = [opts?.size, opts?.color].filter(Boolean).join(" · ");
    setToasts((prev) => [...prev, { id: uid(), product, variant }]);
    setMiniCartOpen(true);
  }, []);

  const removeFromCart = useCallback((id: string) => {
    setCart((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const updateQty = useCallback((id: string, qty: number) => {
    if (qty <= 0) setCart((prev) => prev.filter((i) => i.id !== id));
    else setCart((prev) => prev.map((i) => (i.id === id ? { ...i, quantity: qty } : i)));
  }, []);

  const toggleWishlist = useCallback((id: string) => {
    setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) throw new Error("Account sign-in is not configured yet.");
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartSubtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const hotDealProductIds = useMemo(() => new Set(homepageContent.hotDealsActive ? homepageContent.hotDeals.filter((deal) => deal.active).map((deal) => deal.productId) : []), [homepageContent.hotDealsActive, homepageContent.hotDeals]);
  const newArrivalProductIds = useMemo(() => new Set(homepageContent.newArrivals.active ? homepageContent.newArrivals.productIds : []), [homepageContent.newArrivals.active, homepageContent.newArrivals.productIds]);
  const collectionProducts = useMemo(() => products.map((product) => ({
    ...product,
    promotions: [...new Set([...(product.promotions ?? []), ...(hotDealProductIds.has(product.id) ? ["sale" as const] : []), ...(newArrivalProductIds.has(product.id) ? ["new" as const] : [])])],
    badge: hotDealProductIds.has(product.id) ? "sale" as const : newArrivalProductIds.has(product.id) ? "new" as const : product.badge,
  })), [products, hotDealProductIds, newArrivalProductIds]);

  return (
    <AppContext.Provider value={{
        products: collectionProducts, categories, catalogSource, homepageContent, cart, wishlist, miniCartOpen, searchOpen, toasts, currentPage,
        navigate, goBack, navigationTransition, sharedTransitionProductId, addToCart, removeFromCart, clearCart, updateQty, toggleWishlist,
        openMiniCart: () => setMiniCartOpen(true),
        closeMiniCart: () => setMiniCartOpen(false),
        openSearch: () => setSearchOpen(true),
        closeSearch: () => setSearchOpen(false),
        dismissToast, cartCount, cartSubtotal, user, authReady, storeStateReady, signOut,
      }}>
      {children}
    </AppContext.Provider>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PRIMITIVES
// ─────────────────────────────────────────────────────────────────────────────

function BadgeTag({ type }: { type: Product["badge"] }) {
  if (!type) return null;
  const cfg = {
    new: { label: "NEW IN", bg: "#1A1815", color: "#FFFFFF" },
    sale: { label: "SALE", bg: "#F4E2DB", color: "#B4593F" },
    "pre-order": { label: "PRE-ORDER", bg: "#F1E6CF", color: "#B07C2E" },
    "sold-out": { label: "SOLD OUT", bg: "#FFFFFF", color: "#8A8377" },
  }[type];
  return (
    <span
      className="text-[10px] font-medium tracking-widest uppercase px-2 py-1 rounded-[4px]"
      style={{ backgroundColor: cfg.bg, color: cfg.color }}
    >
      {cfg.label}
    </span>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i} size={11}
          className={i <= Math.round(value) ? "fill-[#A67C3D] text-[#A67C3D]" : "text-[#DBD5C7]"}
        />
      ))}
    </span>
  );
}

type CustomerReview = {
  id: string;
  product_slug: string;
  customer_name: string;
  rating: number;
  title: string | null;
  body: string;
  created_at: string;
  status?: "pending" | "published" | "hidden";
};

function CustomerReviews({
  product, reviews, loading, error, user, authReady, navigate,
}: {
  product: Product;
  reviews: CustomerReview[];
  loading: boolean;
  error: string;
  user: SupabaseUser | null;
  authReady: boolean;
  navigate: (name: string, params?: Record<string, string>) => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
  const distribution = [5, 4, 3, 2, 1].map((score) => ({
    score,
    count: reviews.filter((review) => review.rating === score).length,
  }));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setNotice("");
    try {
      const response = await apiFetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productSlug: product.id, rating, title, body }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your review could not be submitted.");
      setNotice(result.message || "Thanks — your review is awaiting approval.");
      setTitle("");
      setBody("");
      setRating(5);
      setFormOpen(false);
    } catch (submitError) {
      setNotice(submitError instanceof Error ? submitError.message : "Your review could not be submitted.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section id="customer-reviews" className="mt-16 border-t border-[#DBD5C7] pt-10 sm:mt-20 sm:pt-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.18em] text-[#A67C3D]">From our customers</p>
          <h2 className="font-serif text-[26px] leading-tight text-[#1A1815] sm:text-[30px]">Customer Reviews</h2>
          <p className="mt-2 text-[13px] text-[#8A8377]">Thoughts on {product.name}</p>
        </div>
        {CUSTOMER_AUTH_ENABLED && user ? (
          <button type="button" onClick={() => { setFormOpen((open) => !open); setNotice(""); }} className="rounded border border-[#1A1815] px-5 py-3 text-[10px] font-medium uppercase tracking-[0.14em] text-[#1A1815] transition hover:bg-[#1A1815] hover:text-white">{formOpen ? "Close review form" : "Write a review"}</button>
        ) : CUSTOMER_AUTH_ENABLED ? (
          <button type="button" disabled={!authReady} onClick={() => navigate("login")} className="rounded border border-[#1A1815] px-5 py-3 text-[10px] font-medium uppercase tracking-[0.14em] text-[#1A1815] transition hover:bg-[#1A1815] hover:text-white disabled:opacity-50">{authReady ? "Sign in to review" : "Checking account…"}</button>
        ) : null}
      </div>

      {(notice || error) && <p role={notice.includes("awaiting approval") ? "status" : "alert"} className={`mb-5 rounded border px-4 py-3 text-[12px] ${notice.includes("awaiting approval") ? "border-[#dce5d7] bg-[#f4f7f1] text-[#53694b]" : "border-[#ead8cf] bg-[#fbf4f0] text-[#9b5544]"}`}>{notice || error}</p>}

      {formOpen && user && <form onSubmit={submit} className="mb-8 rounded-lg border border-[#DBD5C7] bg-white p-5 sm:p-7">
        <h3 className="font-serif text-[20px] text-[#1A1815]">Share your experience</h3>
        <p className="mt-1 text-[12px] leading-5 text-[#8A8377]">Your review will appear here after our team approves it.</p>
        <fieldset className="mt-5"><legend className="mb-2 text-[11px] font-medium text-[#4A463F]">Your rating</legend><div className="flex gap-1" role="radiogroup" aria-label="Choose a star rating">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} star${value === 1 ? "" : "s"}`} onClick={() => setRating(value)} className={`text-2xl transition-colors ${value <= rating ? "text-[#B88A45]" : "text-[#D8D2C8]"}`}>★</button>)}</div></fieldset>
        <label className="mt-4 block text-[11px] font-medium text-[#4A463F]">Review title <span className="font-normal text-[#8A8377]">(optional)</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} placeholder="Sum up your experience" className="mt-2 h-11 w-full rounded border border-[#DBD5C7] px-3 text-[13px] outline-none focus:border-[#A67C3D]" /></label>
        <label className="mt-4 block text-[11px] font-medium text-[#4A463F]">Your review<textarea required minLength={10} maxLength={3000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="What did you think of this piece?" rows={5} className="mt-2 w-full resize-y rounded border border-[#DBD5C7] px-3 py-3 text-[13px] leading-5 outline-none focus:border-[#A67C3D]" /><span className="mt-1 block text-right text-[10px] text-[#8A8377]">{body.length} / 3000</span></label>
        <button disabled={pending} type="submit" className="mt-4 rounded bg-[#1A1815] px-6 py-3 text-[10px] font-medium uppercase tracking-[0.14em] text-white transition hover:bg-[#39342D] disabled:cursor-wait disabled:opacity-60">{pending ? "Submitting…" : "Submit for approval"}</button>
      </form>}

      <div className="grid gap-9 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-14">
        <div className="border-b border-[#DBD5C7] pb-7 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-9">
          <div className="flex items-end gap-3"><span className="font-serif text-[54px] leading-none text-[#1A1815]">{reviews.length ? average.toFixed(1) : "—"}</span><div className="pb-1"><Stars value={average} /><p className="mt-1 text-[11px] text-[#8A8377]">{reviews.length} approved {reviews.length === 1 ? "review" : "reviews"}</p></div></div>
          <div className="mt-6 space-y-2.5">{distribution.map(({ score, count }) => <div key={score} className="flex items-center gap-2 text-[10px] text-[#8A8377]"><span className="w-5 shrink-0">{score}★</span><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EAE5DC]"><div className="h-full rounded-full bg-[#B88A45]" style={{ width: `${reviews.length ? count / reviews.length * 100 : 0}%` }} /></div><span className="w-5 text-right">{count}</span></div>)}</div>
        </div>
        <div className="divide-y divide-[#DBD5C7]">
          {loading ? <p className="py-5 text-[13px] text-[#8A8377]">Loading approved reviews…</p> : reviews.length ? reviews.map((review) => <article key={review.id} className="py-5 first:pt-0"><div className="flex flex-wrap items-start justify-between gap-3"><div><Stars value={review.rating} /><h3 className="mt-2 text-[14px] font-semibold text-[#1A1815]">{review.title || "Customer review"}</h3></div><time className="text-[11px] text-[#8A8377]">{new Date(review.created_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" })}</time></div><p className="mt-2 text-[13px] leading-6 text-[#4A463F]">{review.body}</p><p className="mt-3 text-[11px] font-medium text-[#6F7D5E]">{review.customer_name}</p></article>) : <div className="py-5"><p className="text-[14px] font-medium text-[#4A463F]">No approved reviews yet</p><p className="mt-1 text-[12px] leading-5 text-[#8A8377]">Be the first to share your experience with {product.name}.</p></div>}
        </div>
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT CARD
// ─────────────────────────────────────────────────────────────────────────────

function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { addToCart, closeMiniCart, toggleWishlist, wishlist, navigate, navigationTransition, sharedTransitionProductId } = useApp();
  const sharedCardImageRef = useRef<HTMLImageElement>(null);
  const [hovered, setHovered] = useState(false);
  const [swatchIdx, setSwatchIdx] = useState(0);
  const [swatchInteracted, setSwatchInteracted] = useState(false);
  const selectedSwatch = product.swatches[swatchIdx];
  const selectedSwatchImage = selectedSwatch?.imageUrl;
  const cardImage = selectedSwatchImage || product.images.silo;
  const cardImageSrcSet = selectedSwatchImage ? responsiveImageSrcSet(selectedSwatch.imageVariants) : product.images.siloSrcSet;
  const hoverImage = swatchInteracted && selectedSwatchImage ? selectedSwatchImage : product.images.lifestyle;
  const hoverImageSrcSet = swatchInteracted && selectedSwatchImage ? responsiveImageSrcSet(selectedSwatch.imageVariants) : product.images.lifestyleSrcSet;
  const isWished = wishlist.includes(product.id);
  const displayPrice = product.salePrice ?? product.basePrice;

  useLayoutEffect(() => {
    const image = sharedCardImageRef.current;
    if (!image || navigationTransition !== "shared-backward" || sharedTransitionProductId !== product.id) return;
    image.style.setProperty("view-transition-name", "storefront-product-image");
    return () => image.style.removeProperty("view-transition-name");
  }, [navigationTransition, product.id, sharedTransitionProductId]);

  return (
    <Reveal delay={(index % 4) * 70}>
      <div
        className="group cursor-pointer"
        onClick={(event) => {
          flushSync(() => setHovered(false));
          const sharedImage = event.currentTarget.querySelector<HTMLElement>("[data-shared-product-image]");
          navigate("product", { id: product.id }, { sharedImage });
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovered(false);
        }}
      >
        {/* Image block — 4:5 */}
        <div
          className="relative overflow-hidden mb-4 transition-all duration-300"
          style={{
            aspectRatio: "4/5",
            borderRadius: 8,
            backgroundColor: "#FFFFFF",
            boxShadow: hovered ? "0 12px 32px -12px rgba(26,24,21,0.18)" : "none",
            transform: hovered ? "translateY(-4px)" : "none",
          }}
        >
          <img
            ref={sharedCardImageRef}
            src={cardImage}
            srcSet={cardImageSrcSet}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            alt={product.name}
            onError={handleImgError}
            data-shared-product-image
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500"
            style={{ opacity: hovered ? 0 : 1, transform: "scale(1.12)" }}
          />
          <img
            src={hoverImage}
            srcSet={hoverImageSrcSet}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            alt=""
            onError={handleImgError}
            className="absolute inset-0 w-full h-full object-cover transition-all duration-500"
            style={{ opacity: hovered ? 1 : 0, transform: hovered ? "scale(1.12)" : "scale(1.08)" }}
          />

          {product.badge && (
            <div className="absolute top-3 left-3 z-10">
              <BadgeTag type={product.badge} />
            </div>
          )}

          <button
            onClick={(e) => { e.stopPropagation(); toggleWishlist(product.id); }}
            aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"}
            className="absolute top-3 right-3 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-white/85 backdrop-blur-sm transition-transform duration-200 hover:scale-110"
          >
            <Heart size={15} className={isWished ? "fill-[#B4593F] text-[#B4593F]" : "text-[#4A463F]"} />
          </button>

          {/* Action row */}
          <div
            className="product-card-desktop-actions absolute inset-x-0 bottom-0 z-10 transition-transform duration-300 ease-out"
            style={{ transform: hovered ? "translateY(0)" : "translateY(100%)" }}
          >
            <div className="bg-gradient-to-t from-black/45 to-transparent pt-8 pb-3 px-3">
              <div className="flex flex-col gap-2">
                <div className="flex gap-1.5">
                  {product.swatches.slice(0, 4).map((sw, i) => (
                    <button
                      key={sw.label}
                      onClick={(e) => { e.stopPropagation(); setSwatchIdx(i); setSwatchInteracted(true); }}
                      aria-label={`Colour: ${sw.label}`}
                      className="rounded-full border-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      style={{
                        width: 17, height: 17, backgroundColor: sw.color,
                        borderColor: swatchIdx === i ? "#fff" : "rgba(255,255,255,0.35)",
                      }}
                    />
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={(e) => { e.stopPropagation(); addToCart(product, { color: product.swatches[swatchIdx]?.label }); }}
                    className="flex-1 rounded-full bg-white/90 px-2 py-2 text-[9px] font-medium text-[#1A1815] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    Add to Cart
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      addToCart(product, { color: product.swatches[swatchIdx]?.label });
                      closeMiniCart();
                      navigate("checkout");
                    }}
                    className="flex-1 rounded-full bg-[#1A1815] px-2 py-2 text-[9px] font-medium text-white transition-colors hover:bg-[#3A3530] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    Buy Now
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="product-card-mobile-actions absolute bottom-2 left-2 right-3 z-20 items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                addToCart(product, { color: product.swatches[swatchIdx]?.label });
                closeMiniCart();
                navigate("checkout");
              }}
              className="flex min-h-8 flex-1 items-center justify-center rounded-full bg-[#1A1815] px-2.5 text-[10px] font-medium text-white shadow-sm active:bg-[#3A3530] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Buy Now
            </button>
            <button
              type="button"
              aria-label={`Add ${product.name} to cart`}
              title="Add to cart"
              onClick={(e) => { e.stopPropagation(); addToCart(product, { color: product.swatches[swatchIdx]?.label }); }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E7E7EB] text-[#1A1815] shadow-sm transition-colors active:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Plus size={16} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Info */}
        <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-1">{product.subcategory}</p>
        <h4
          className="text-[14px] font-semibold text-[#1A1815] mb-1 leading-snug"
          style={{ fontFamily: "Inter, sans-serif" }}
        >
          {product.name}
        </h4>
        {product.rating && (
          <div className="flex items-center gap-1.5 mb-2">
            <Stars value={product.rating} />
            <span className="text-[11px] text-[#8A8377]">{product.rating} ({product.reviewCount})</span>
          </div>
        )}
        <div className="flex items-baseline gap-2">
          <span className="text-[14px] font-medium text-[#1A1815]" style={{ fontVariantNumeric: "tabular-nums" }}>
            {formatPrice(displayPrice)}
          </span>
        </div>
      </div>
    </Reveal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MEGA MENU
// ─────────────────────────────────────────────────────────────────────────────

const MEGA_DATA: Record<string, { links: string[] }> = {
  LAMPS: { links: ["Table Lamps", "Floor Lamps", "Pendant Lights", "Wall Lights", "Desk Lamps"] },
  MIRRORS: { links: ["Round Mirrors", "Arched Mirrors", "Full-Length Mirrors", "Vanity Mirrors", "Decorative Mirrors"] },
  TABLES: { links: ["Console Tables", "Side Tables", "Coffee Tables", "Bedside Tables", "Nesting Tables"] },
  SHADES: { links: ["Linen Shades", "Pleated Shades", "Drum Shades", "Tapered Shades", "Velvet Shades"] },
};
function getSubcategoryLinks(category: string, categories: StoreSubcategory[], catalogSource: CatalogSource) {
  const parentSlug = category === "LAMPS" ? "lamps" : category.toLowerCase();
  const saved = categories.filter((item) => item.parentSlug === parentSlug);
  if (catalogSource === "loading") return [];
  if (catalogSource === "supabase") return saved;
  return saved.length ? saved : (MEGA_DATA[category]?.links ?? []).map((name) => ({ name, slug: categoryRouteSlug(name), parentSlug, parentName: category }));
}
const categoryRouteSlug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
function MegaMenu({ category, onClose }: { category: string; onClose: () => void }) {
  const { navigate, categories, catalogSource } = useApp();
  const links = getSubcategoryLinks(category, categories, catalogSource);
  if (!links.length) return null;
  return (
    <div className="absolute top-full left-0 right-0 border-t border-[#DBD5C7] z-50 bg-white shadow-[0_16px_48px_-8px_rgba(26,24,21,0.18)]">
      <div className="max-w-[1440px] mx-auto px-8 py-7">
        <p className="text-[10px] font-medium tracking-widest uppercase text-[#A67C3D] mb-5">Shop {category.toLowerCase()}</p>
        <ul className="grid grid-cols-5 gap-5">
          {links.map((link) => (
            <li key={link.slug}>
              <button
                onClick={() => { navigate("listing", { category: link.slug }); onClose(); }}
                className="text-[13px] text-[#4A463F] hover:text-[#A67C3D] transition-colors text-left"
              >
                {link.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
function Header() {
  const { cartCount, wishlist, user, navigate, openMiniCart, openSearch, categories, catalogSource } = useApp();
  const [activeMega, setActiveMega] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileActiveMenu, setMobileActiveMenu] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", fn, { passive: true });
    return () => window.removeEventListener("scroll", fn);
  }, []);

  const onEnter = (label: string, hasMega: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    setActiveMega(hasMega ? label : null);
  };
  const onLeave = () => {
    timer.current = setTimeout(() => setActiveMega(null), 160);
  };

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-50" onMouseLeave={onLeave}>
        {/* Utility bar */}
        <div
          className="home-header-utility bg-[#1A1815] text-[#FFFFFF] text-center overflow-hidden transition-all duration-300"
          style={{ height: scrolled ? 0 : 28, opacity: scrolled ? 0 : 1 }}
        >
          <div className="h-7 flex items-center justify-center text-[11px] tracking-wide gap-1">
            Complimentary delivery on orders over ৳15,000 ·{" "}
            <button className="underline hover:text-[#C9A362] transition-colors">Track your order</button>
          </div>
        </div>

        {/* Main bar */}
        <div
          className={`home-header-bar bg-white border-b border-[#DBD5C7] transition-all duration-300 ${scrolled ? "home-header-bar-scrolled" : ""}`}
          style={{
            backdropFilter: scrolled || activeMega ? "blur(12px)" : undefined,
            WebkitBackdropFilter: scrolled || activeMega ? "blur(12px)" : undefined,
            boxShadow: scrolled ? "0 4px 24px -8px rgba(26,24,21,0.12)" : "none",
          }}
        >
          <div className="max-w-[1440px] mx-auto px-3 md:px-6 h-full flex items-center gap-2 md:gap-6">
                        <button
              className="lg:hidden text-[#1A1815]"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={23} />
            </button>

            {/* Wordmark */}
            <button
              onClick={() => navigate("home")}
              className="home-header-wordmark tracking-[0.15em] text-[#1A1815] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D] rounded-sm"
              style={{ fontFamily: "'Cinzel Decorative', serif", fontSize: "clamp(13px, 4.2vw, 19px)" }}
            >
              Cloud Lamps & Mirrors
            </button>

            {/* Nav */}
            <nav className="home-header-nav hidden lg:flex items-center gap-7 flex-1 ml-8">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.label}
                  onMouseEnter={() => onEnter(item.label, item.hasMega)}
                  onClick={() => { item.page ? navigate(item.page) : navigate("listing", { category: item.slug }); setActiveMega(null); }}
                  className={`relative text-[12px] font-medium tracking-widest uppercase transition-colors group/nav py-1 focus-visible:outline-none ${item.page ? "text-[#A67C3D] hover:text-[#805B32]" : "text-[#4A463F] hover:text-[#1A1815]"}`}
                >
                  {item.label}
                  <span className="absolute bottom-0 left-0 h-px bg-[#A67C3D] transition-all duration-300 origin-left group-hover/nav:w-full w-0" />
                </button>
              ))}
            </nav>

            {/* Actions */}
            <div className="home-header-actions flex items-center gap-1 ml-auto">
              {[
                { icon: Search, label: "Search", action: openSearch },
                ...(CUSTOMER_AUTH_ENABLED ? [{ icon: User, label: user ? "My account" : "Sign in", action: () => navigate(user ? "account" : "login") }] : []),
              ].map(({ icon: Icon, label, action }) => (
                <button
                  key={label}
                  aria-label={label}
                  onClick={action}
                  className="hidden sm:flex w-10 h-10 items-center justify-center text-[#4A463F] hover:text-[#1A1815] rounded-[4px] hover:bg-[#FFFFFF] transition-colors"
                >
                  <Icon size={19} strokeWidth={1.5} />
                </button>
              ))}

              <button
                aria-label={`Wishlist (${wishlist.length})`}
                onClick={() => navigate("wishlist")}
                className="relative hidden sm:flex w-10 h-10 items-center justify-center text-[#4A463F] hover:text-[#1A1815] rounded-[4px] hover:bg-[#FFFFFF] transition-colors"
              >
                <Heart size={19} strokeWidth={1.5} />
                {wishlist.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-[14px] h-[14px] bg-[#1A1815] text-[#FFFFFF] text-[9px] flex items-center justify-center rounded-full">
                    {wishlist.length}
                  </span>
                )}
              </button>

              <button
                onClick={openMiniCart}
                aria-label={`Cart (${cartCount})`}
                className="relative flex w-10 h-10 items-center justify-center text-[#4A463F] hover:text-[#1A1815] rounded-[4px] hover:bg-[#FFFFFF] transition-colors"
              >
                <ShoppingBag size={19} strokeWidth={1.5} />
                {cartCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-[14px] h-[14px] bg-[#A67C3D] text-[#FFFFFF] text-[9px] flex items-center justify-center rounded-full">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mega */}
        {activeMega && (
          <div onMouseEnter={() => { if (timer.current) clearTimeout(timer.current); }}>
            <MegaMenu category={activeMega} onClose={() => setActiveMega(null)} />
          </div>
        )}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[200] lg:hidden">
          <div className="absolute inset-0 bg-black/25" style={{ backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)" }} onClick={() => setMobileOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-80 max-w-[88vw] bg-[#FFFFFF] overflow-y-auto flex flex-col shadow-[16px_0_48px_rgba(0,0,0,0.35)]">
            <div className="flex items-center justify-between p-5 border-b border-[#DBD5C7]">
              <span style={{ fontFamily: "'Cinzel Decorative', serif", fontSize: 15, letterSpacing: "0.12em" }} className="text-[#1A1815]">
                Cloud Lamps & Mirrors
              </span>
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu" className="text-[#4A463F] hover:text-[#1A1815]">
                <X size={20} />
              </button>
            </div>
            <nav className="px-5 py-2 flex-1">
              {NAV_ITEMS.map((item) => {
                const expanded = mobileActiveMenu === item.label;
                const subcategories = getSubcategoryLinks(item.label, categories, catalogSource);
                if (!item.hasMega) {
                  return (
                    <button
                      key={item.label}
                      onClick={() => { item.page ? navigate(item.page) : navigate("listing", { category: item.slug }); setMobileOpen(false); setMobileActiveMenu(null); }}
                      className="w-full text-left text-[13px] font-medium text-[#1A1815] py-4 border-b border-[#DBD5C7] flex items-center justify-between"
                    >
                      {item.label}
                      
                    </button>
                  );
                }
                return (
                  <div key={item.label} className="border-b border-[#DBD5C7]">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setMobileActiveMenu(expanded ? null : item.label)}
                      className="w-full text-left text-[13px] font-medium text-[#1A1815] py-4 flex items-center justify-between"
                    >
                      {item.label}
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1A1815] text-white"><ChevronRight size={14} className={`transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} /></span>
                    </button>
                    {expanded && (
                      <div className="pb-3 pl-3 flex flex-col">
                        {subcategories.map((subcategory) => (
                          <button
                            key={subcategory.slug}
                            onClick={() => { navigate("listing", { category: subcategory.slug }); setMobileOpen(false); setMobileActiveMenu(null); }}
                            className="w-full text-left text-[13px] text-[#4A463F] py-2.5 hover:text-[#1A1815] transition-colors"
                          >
                            {subcategory.name}
                          </button>
                        ))}
                        <button
                          onClick={() => { navigate("listing", { category: item.slug }); setMobileOpen(false); setMobileActiveMenu(null); }}
                          className="w-full text-left text-[11px] font-semibold tracking-wide uppercase text-[#C9A362] pt-3 pb-2"
                        >
                          Shop all {item.label.toLowerCase()} <ArrowRight size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MINI-CART DRAWER
// ─────────────────────────────────────────────────────────────────────────────

function MiniCartDrawer() {
  const { cart, miniCartOpen, closeMiniCart, updateQty, removeFromCart, navigate, cartSubtotal } = useApp();

  return (
    <>
      <div
        className="fixed inset-0 z-[200] bg-black/30 transition-opacity duration-300"
        style={{ opacity: miniCartOpen ? 1 : 0, pointerEvents: miniCartOpen ? "auto" : "none" }}
        onClick={closeMiniCart}
      />
      <div
        className="fixed right-0 top-0 bottom-0 w-[400px] max-w-full bg-[#FFFFFF] z-[201] flex flex-col transition-transform duration-300"
        style={{
          transform: miniCartOpen ? "translateX(0)" : "translateX(100%)",
          boxShadow: "-16px 0 48px -8px rgba(26,24,21,0.18)",
        }}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#DBD5C7]">
          <h2 className="text-[14px] font-semibold text-[#1A1815]">
            Your cart {cart.length > 0 && <span className="text-[#8A8377] font-normal">({cart.length})</span>}
          </h2>
          <button onClick={closeMiniCart} className="text-[#4A463F] hover:text-[#1A1815] transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-16">
              <ShoppingBag size={32} strokeWidth={1} className="text-[#DBD5C7] mb-4" />
              <p className="text-[14px] text-[#8A8377] mb-5">Your cart is empty</p>
              <button
                onClick={() => { navigate("listing"); closeMiniCart(); }}
                className="text-[10px] font-medium tracking-widest uppercase text-[#1A1815] underline underline-offset-2 hover:text-[#A67C3D] transition-colors"
              >
                Explore new arrivals
              </button>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.id} className="flex gap-4">
                <div className="w-20 h-24 rounded-[8px] overflow-hidden bg-[#FFFFFF] shrink-0">
                  <img src={item.product.images.silo} srcSet={item.product.images.siloSrcSet} sizes="60px" alt={item.product.name} loading="lazy" className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h4 className="text-[12px] font-semibold text-[#1A1815] leading-snug">{item.product.name}</h4>
                    <button onClick={() => removeFromCart(item.id)} className="text-[#8A8377] hover:text-[#1A1815] transition-colors shrink-0">
                      <X size={13} />
                    </button>
                  </div>
                  {(item.selectedColor || item.selectedSize || item.selectedFabric || item.selectedLegFinish) && (
                    <p className="text-[11px] text-[#8A8377] mb-2">{[item.selectedSize, item.selectedColor, item.selectedFabric, item.selectedLegFinish].filter(Boolean).join(" · ")}</p>
                  )}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center border border-[#DBD5C7] rounded-[4px] h-8">
                      <button onClick={() => updateQty(item.id, item.quantity - 1)} className="w-8 flex items-center justify-center text-[#4A463F] hover:text-[#1A1815] transition-colors">
                        <Minus size={11} />
                      </button>
                      <span className="w-6 text-center text-[12px] font-medium text-[#1A1815]">{item.quantity}</span>
                      <button onClick={() => updateQty(item.id, item.quantity + 1)} className="w-8 flex items-center justify-center text-[#4A463F] hover:text-[#1A1815] transition-colors">
                        <Plus size={11} />
                      </button>
                    </div>
                    <span className="text-[13px] font-medium text-[#1A1815]" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formatPrice(item.price * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div className="px-6 py-5 border-t border-[#DBD5C7] space-y-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[14px] text-[#4A463F]">Subtotal</span>
              <span className="text-[15px] font-medium text-[#1A1815]" style={{ fontVariantNumeric: "tabular-nums" }}>
                {formatPrice(cartSubtotal)}
              </span>
            </div>
            <button
              onClick={() => { navigate("checkout"); closeMiniCart(); }}
              className="w-full bg-[#1A1815] text-[#FFFFFF] text-[11px] font-medium tracking-widest uppercase py-3.5 rounded-[4px] hover:bg-[#2E2A24] transition-colors flex items-center justify-center gap-2"
            >
              Checkout <ArrowRight size={13} />
            </button>
            <button
              type="button"
              onClick={closeMiniCart}
              className="w-full rounded-[4px] border border-[#DBD5C7] py-3 text-[10px] font-medium tracking-widest uppercase text-[#4A463F] transition-colors hover:border-[#A67C3D] hover:text-[#A67C3D]"
            >
              Continue shopping
            </button>
            <button
              onClick={() => { navigate("cart"); closeMiniCart(); }}
              className="w-full text-center text-[10px] font-medium tracking-widest uppercase text-[#4A463F] hover:text-[#1A1815] transition-colors py-1"
            >
              View cart
            </button>
            <p className="text-center text-[11px] text-[#8A8377] flex items-center justify-center gap-1.5">
              <Check size={11} className="text-[#6F7D5E]" />
              Complimentary delivery included
            </p>
          </div>
        )}
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TOASTER
// ─────────────────────────────────────────────────────────────────────────────

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const { openMiniCart } = useApp();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    const start = Date.now();
    const dur = 4000;
    const iv = setInterval(() => {
      const pct = 1 - Math.min(1, (Date.now() - start) / dur);
      setProgress(pct);
      if (pct <= 0) {
        clearInterval(iv);
        setVisible(false);
        setTimeout(onDismiss, 300);
      }
    }, 50);
    return () => { clearInterval(iv); cancelAnimationFrame(raf); };
  }, [onDismiss]);

  return (
    <div
      className="flex overflow-hidden rounded-[4px] border border-[#DBD5C7] bg-[#FFFFFF] transition-all duration-300"
      style={{
        width: 320,
        boxShadow: "0 8px 24px -4px rgba(26,24,21,0.15)",
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(12px)",
      }}
    >
      <div className="w-1 shrink-0 bg-[#6F7D5E]" />
      <div className="flex-1 p-4">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-12 h-14 rounded-[4px] overflow-hidden bg-[#FFFFFF] shrink-0">
            <img src={toast.product.images.silo} alt="" className="w-full h-full object-cover" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-semibold text-[#1A1815] mb-0.5">Added to cart</p>
            <p className="text-[11px] text-[#4A463F] truncate">{toast.product.name}</p>
            {toast.variant && <p className="text-[10px] text-[#8A8377]">{toast.variant}</p>}
            <button
              onClick={() => { onDismiss(); openMiniCart(); }}
              className="text-[10px] font-medium tracking-widest uppercase text-[#A67C3D] mt-1.5 hover:text-[#6B4B32] transition-colors"
            >
              View cart
            </button>
          </div>
          <button onClick={onDismiss} className="text-[#8A8377] hover:text-[#1A1815] transition-colors shrink-0">
            <X size={13} />
          </button>
        </div>
        <div className="h-px bg-[#FFFFFF] overflow-hidden rounded-full">
          <div
            className="h-full bg-[#A67C3D] origin-left transition-all duration-75 ease-linear"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>
    </div>
  );
}

function Toaster() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="fixed bottom-6 right-6 z-[300] flex flex-col gap-3 items-end" aria-live="polite">
      {toasts.slice(-3).map((t) => (
        <ToastCard key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} />
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// FOOTER
// ─────────────────────────────────────────────────────────────────────────────

function SocialMarks({ placement }: { placement: "hero" | "footer" }) {
  const networks = ["Facebook", "Instagram", "WhatsApp"] as const;
  const networkHover: Record<(typeof networks)[number], string> = {
    Facebook: "hover:border-[#1877F2] hover:bg-[#EDF4FF] hover:text-[#1877F2]",
    Instagram: "hover:border-[#C13584] hover:bg-[#FCEEF5] hover:text-[#C13584]",
    WhatsApp: "hover:border-[#25D366] hover:bg-[#EAF8EF] hover:text-[#16813A]",
  };
  return (
    <div role="group" aria-label="Social media" className={`flex items-center ${placement === "hero" ? "gap-1.5 sm:gap-2.5" : "gap-3"}`}>
      {networks.map((network) => (
        <span key={network} role="img" title={network} aria-label={network} className={`flex items-center justify-center text-[#11110F] ${placement === "hero" ? "h-8 w-8 rounded-full bg-[#FFFFFF]/90 shadow-sm backdrop-blur-sm sm:h-11 sm:w-11" : `h-11 w-11 rounded-full border border-[#D7D2C9] bg-white transition-colors duration-200 ${networkHover[network]}`}`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className={placement === "hero" ? "h-3.5 w-3.5 sm:h-5 sm:w-5" : "h-[22px] w-[22px]"} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {network === "Facebook" && <path fill="currentColor" stroke="none" d="M13.2 21v-8.2H16l.42-3.2H13.2V7.56c0-.93.26-1.56 1.6-1.56h1.7V3.13A22.5 22.5 0 0 0 14.02 3C11.55 3 9.86 4.5 9.86 7.27V9.6H7.07v3.2h2.79V21h3.34Z" />}
            {network === "Instagram" && <><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5.1" /><circle cx="12" cy="12" r="4.1" /><circle cx="17.75" cy="6.5" r=".8" fill="currentColor" stroke="none" /></>}
            {network === "WhatsApp" && <><path d="M20.2 11.7a8.2 8.2 0 0 1-12.1 7.2L3.5 20l1.1-4.4a8.2 8.2 0 1 1 15.6-3.9Z" /><path d="M8.2 8.1c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.8 1.8c.1.2.1.4 0 .6l-.6.8c-.2.2-.2.4 0 .6.4.7 1.1 1.4 1.8 1.8.2.1.4.1.6-.1l.8-1c.2-.2.4-.3.6-.2l1.8.9c.3.1.4.3.4.5 0 .3-.2 1.1-.7 1.5-.5.5-1.2.7-1.8.6-1-.1-2.3-.7-3.5-1.8-1.3-1.1-2.1-2.5-2.4-3.4-.3-.9-.1-1.8.3-2.5Z" /></>}
          </svg>
        </span>
      ))}
    </div>
  );
}

function Footer() {
  const { navigate } = useApp();
  const shopLinks = [
    { label: "All collections", category: "all" },
    { label: "Lighting", category: "lighting" },
    { label: "Mirrors", category: "mirrors" },
    { label: "Tables", category: "tables" },
    { label: "Shades", category: "shades" },
  ];
  const serviceLinks = [
    { label: "Custom requests", action: () => navigate("custom-request") },
    { label: "Browse all products", action: () => navigate("listing") },
  ];
  const faqs = [
    { question: "How long does delivery take?", answer: "Standard delivery usually takes 5–10 business days. We’ll confirm the expected timing with your order." },
    { question: "Is delivery complimentary?", answer: "Delivery is complimentary on orders over ৳15,000." },
    { question: "Can I request a custom piece?", answer: "Yes. Send us your idea and any reference photos through the Custom Product Request form, and our team will follow up." },
  ];
  const linkClass = "text-[14px] leading-6 text-[#514D47] transition-colors hover:text-[#A67C3D] focus-visible:outline-none focus-visible:underline";

  return (
    <footer className="border-t border-[#E8E4DC] bg-[#FFFFFF] text-[#171614]">
      <div className="mx-auto max-w-[1520px] px-5 py-10 sm:px-8 sm:py-14 lg:px-12 lg:py-16 xl:-translate-x-5">
        <div className="grid gap-8 border-b border-[#DEDAD2] pb-9 md:grid-cols-2 md:gap-10 md:pb-12 xl:grid-cols-[1.45fr_0.82fr_0.9fr_0.95fr_1.2fr]">
          <div className="pb-1 md:pr-8">
            <p className="mb-3 text-[12px] font-medium uppercase tracking-[0.18em] text-[#827B70]">Lighting for considered living</p>
            <p className="mb-5 max-w-sm font-serif text-[22px] leading-snug sm:text-[26px]">Make room for a little more light.</p>
            <p className="max-w-sm text-[14px] leading-6 text-[#68635B]">Thoughtful lamps, mirrors, shades, and tables chosen to bring warmth and character home.</p>
            <div className="mt-6">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#68635B]">Follow us</p>
              <SocialMarks placement="footer" />
            </div>
          </div>

          <div className="hidden md:block">
            <p className="mb-5 text-[12px] font-semibold uppercase tracking-[0.16em]">Explore</p>
            <ul className="space-y-2.5">
              {shopLinks.map((link) => <li key={link.label}><button className={linkClass} onClick={() => navigate("listing", { category: link.category })}>{link.label}</button></li>)}
            </ul>
          </div>

          <div className="hidden md:block">
            <p className="mb-5 text-[12px] font-semibold uppercase tracking-[0.16em]">Customer care</p>
            <ul className="space-y-2.5">
              {serviceLinks.map((link) => <li key={link.label}><button className={linkClass} onClick={link.action}>{link.label}</button></li>)}
            </ul>
          </div>

          <div className="hidden md:block">
            <p className="mb-5 text-[12px] font-semibold uppercase tracking-[0.16em]">Our promise</p>
            <p className="max-w-xs text-[14px] leading-6 text-[#68635B]">Pieces selected with care, made to bring enduring warmth and thoughtful detail to your home.</p>
          </div>

          <div className="hidden md:block">
            <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.16em]">FAQs</p>
            <div className="divide-y divide-[#DEDAD2] border-y border-[#DEDAD2]">
              {faqs.map((faq) => <details key={faq.question} className="group py-3"><summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-[12px] font-medium text-[#3F3B35] marker:hidden">{faq.question}<span aria-hidden="true" className="text-sm leading-none text-[#8A8377] transition-transform group-open:rotate-45">+</span></summary><p className="pt-2 pr-3 text-[11px] leading-5 text-[#777168]">{faq.answer}</p></details>)}
            </div>
          </div>

          <div className="divide-y divide-[#DEDAD2] border-y border-[#DEDAD2] md:hidden">
            <details className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[12px] font-semibold uppercase tracking-[0.16em]">Explore <span className="text-lg font-normal transition-transform group-open:rotate-45">+</span></summary>
              <ul className="space-y-2.5 pt-4">
                {shopLinks.map((link) => <li key={link.label}><button className={linkClass} onClick={() => navigate("listing", { category: link.category })}>{link.label}</button></li>)}
              </ul>
            </details>
            <details className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[12px] font-semibold uppercase tracking-[0.16em]">Customer care <span className="text-lg font-normal transition-transform group-open:rotate-45">+</span></summary>
              <ul className="space-y-2.5 pt-4">
                {serviceLinks.map((link) => <li key={link.label}><button className={linkClass} onClick={link.action}>{link.label}</button></li>)}
              </ul>
            </details>
            <details className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[12px] font-semibold uppercase tracking-[0.16em]">FAQs <span className="text-lg font-normal transition-transform group-open:rotate-45">+</span></summary>
              <div className="divide-y divide-[#DEDAD2] pt-2">
                {faqs.map((faq) => <details key={faq.question} className="group/faq py-3"><summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-[12px] font-medium text-[#3F3B35]">{faq.question}<span aria-hidden="true" className="text-sm leading-none text-[#8A8377] transition-transform group-open/faq:rotate-45">+</span></summary><p className="pt-2 pr-3 text-[11px] leading-5 text-[#777168]">{faq.answer}</p></details>)}
              </div>
            </details>
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 pt-6 text-center sm:flex-row sm:justify-between sm:text-left">
          <p className="text-[12px] text-[#777168]">© 2026 Cloud Lamps &amp; Mirrors. All rights reserved.</p>
          <button type="button" onClick={() => navigate("custom-request")} className="text-[12px] font-medium uppercase tracking-[0.12em] text-[#514D47] transition-colors hover:text-[#A67C3D]">Need something made to order? <span className="underline underline-offset-4">Get in touch</span></button>
        </div>
      </div>
    </footer>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME — HERO
// ─────────────────────────────────────────────────────────────────────────────

function HeroSection() {
  const { navigate, homepageContent } = useApp();
  const [idx, setIdx] = useState(0);
  const [fading, setFading] = useState(false);
  const slides = homepageContent.heroSlides.filter((item) => item.active);
  const activeSlides = slides;
  if (!activeSlides.length) return null;
  const activeIndex = idx % activeSlides.length;
  const slide = activeSlides[activeIndex];
  const changeSlide = (direction: number) => {
    setIdx((current) => (current + direction + activeSlides.length) % activeSlides.length);
    setFading(false);
  };

  return (
    <section className="home-hero-banner relative h-[clamp(380px,48vw,620px)] flex items-end pb-14 overflow-hidden">
      {activeSlides.map((s, i) => (
        <div
          key={i}
          className="absolute inset-0 transition-opacity duration-700"
          style={{ opacity: i === activeIndex ? 1 : 0 }}
        >
          <img src={s.image} srcSet={responsiveImageSrcSet(s.imageVariants)} sizes="100vw" alt={s.alt} onError={handleImgError} style={{ objectFit: s.imageCrop?.zoom === 1 ? "contain" : "cover", objectPosition: s.imageCrop ? `${s.imageCrop.x}% ${s.imageCrop.y}%` : s.imagePosition ?? "center", transform: s.imageCrop?.zoom !== undefined && s.imageCrop.zoom !== 1 ? `scale(${s.imageCrop.zoom})` : undefined, transformOrigin: s.imageCrop ? `${s.imageCrop.x}% ${s.imageCrop.y}%` : undefined }} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#18242E]/55 via-[#263847]/20 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#12191F]/35 via-transparent to-transparent" />
        </div>
      ))}

      <div className="home-hero-copy relative max-w-[1440px] mx-auto px-8 w-full">
        <div className="max-w-xl">
          <p
            className="text-[10px] font-medium tracking-widest uppercase text-[#C9A362] mb-5 transition-all duration-500"
            style={{ opacity: fading ? 0 : 1, transform: fading ? "translateY(6px)" : "translateY(0)" }}
          >
            {slide.eyebrow}
          </p>
          <h1
            className="text-[#FFFFFF] font-light leading-none mb-6 transition-all duration-500 whitespace-pre-line"
            style={{
              fontFamily: "'Fraunces', serif",
              fontSize: "clamp(38px, 5.5vw, 76px)",
              letterSpacing: "-0.02em",
              opacity: fading ? 0 : 1,
              transform: fading ? "translateY(10px)" : "translateY(0)",
              transitionDelay: "40ms",
            }}
          >
            {slide.headline}
          </h1>
          <p
            className="text-[#FFFFFF]/75 text-[16px] font-light mb-9 transition-all duration-500"
            style={{
              opacity: fading ? 0 : 1,
              transform: fading ? "translateY(6px)" : "translateY(0)",
              transitionDelay: "80ms",
            }}
          >
            {slide.subtext}
          </p>
          <div className="flex items-center gap-5">
            <button
              onClick={() => navigate("listing", { category: slide.categorySlug })}
              className="inline-flex items-center gap-2 bg-[#FFFFFF] text-[#1A1815] text-[11px] font-medium tracking-widest uppercase px-7 py-3.5 rounded-[4px] hover:bg-white transition-colors"
            >
              {slide.ctaLabel} <ArrowRight size={13} />
            </button>
            <button className="text-[11px] font-medium tracking-widest uppercase text-[#FFFFFF] hover:text-[#C9A362] transition-colors underline underline-offset-2">
              Our story
            </button>
          </div>
        </div>
      </div>

      {/* Manual slide controls */}
      <button type="button" aria-label="Previous banner" onClick={() => changeSlide(-1)} className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 z-10 flex h-10 w-10 md:h-12 md:w-12 items-center justify-center rounded-full border border-white/45 bg-white/75 text-[#27323A] shadow-sm backdrop-blur-sm transition hover:bg-white">
        <ChevronLeft size={20} />
      </button>
      <button type="button" aria-label="Next banner" onClick={() => changeSlide(1)} className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 z-10 flex h-10 w-10 md:h-12 md:w-12 items-center justify-center rounded-full border border-white/45 bg-white/75 text-[#27323A] shadow-sm backdrop-blur-sm transition hover:bg-white">
        <ChevronRight size={20} />
      </button>

      {/* Social marks replace the decorative slide pagination. */}
      <div className="absolute bottom-4 right-8 z-10 sm:bottom-6 sm:right-24 md:bottom-7 md:right-28">
        <SocialMarks placement="hero" />
      </div>

      {/* Scroll cue */}
      <div className="home-hero-scroll-cue absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 opacity-50">
        <div className="w-px h-10 bg-white animate-pulse" />
        <ChevronDown size={13} className="text-white" />
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME — CATEGORIES
// ─────────────────────────────────────────────────────────────────────────────

function CategorySection() {
  const { navigate, homepageContent } = useApp();
  const categories = homepageContent.categories.filter((category) => category.active);
  return (
    <section className="mx-auto max-w-[1800px] bg-white px-5 py-10 sm:px-8 md:py-14 xl:px-10">
      <Reveal>
        <div className="mb-6 flex items-center justify-between gap-4 md:mb-7">
          <h2 className="text-xl font-semibold uppercase tracking-[0.04em] text-[#1A1815] sm:text-2xl" style={{ fontFamily: "Inter, sans-serif" }}>
            Top Categories
          </h2>
          <button type="button" onClick={() => navigate("listing")} className="shrink-0 rounded-full border border-[#A67C3D] px-5 py-2 text-xs font-medium text-[#1A1815] transition-colors hover:bg-[#A67C3D] hover:text-white sm:px-6 sm:py-2.5">
            View All
          </button>
        </div>
      </Reveal>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-6">
        {!categories.length ? <div className="col-span-full flex flex-col items-center rounded-2xl border border-[#e7dfd3] bg-[#fbfaf8] px-6 py-10 text-center sm:py-12"><img src="/images/collection-empty.svg" alt="" className="mb-4 h-28 w-40 object-contain" /><p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#927044]">A considered collection is on its way</p><p className="mt-2 max-w-md text-[13px] leading-relaxed text-[#81796e]">Our team is preparing the first category stories. New collections will appear here as soon as they are ready.</p></div> : categories.map((category, index) => (
          <Reveal key={category.slug} delay={index * 70}>
            <button type="button" onClick={() => navigate("listing", { category: category.slug })} aria-label={`Browse ${category.name}`} className="group block w-full text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D] focus-visible:ring-offset-4">
              <span className="relative mb-3 block aspect-square overflow-hidden rounded-[4px] bg-[#FFFFFF]">
                <img src={category.image} srcSet={responsiveImageSrcSet(category.imageVariants)} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 16vw" alt={category.alt} onError={handleImgError} loading="lazy" style={{ objectFit: category.imageCrop?.zoom === 1 ? "contain" : "cover", objectPosition: category.imageCrop ? `${category.imageCrop.x}% ${category.imageCrop.y}%` : category.imagePosition ?? "center", transform: category.imageCrop?.zoom !== undefined && category.imageCrop.zoom !== 1 ? `scale(${category.imageCrop.zoom})` : undefined, transformOrigin: category.imageCrop ? `${category.imageCrop.x}% ${category.imageCrop.y}%` : undefined }} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-300 group-hover:bg-black/25 group-focus-visible:bg-black/25">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-2xl font-light text-[#1A1815] opacity-0 shadow-sm transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">+</span>
                </span>
              </span>
              <span className="block px-1 text-[13px] font-semibold leading-snug text-[#1A1815] transition-colors group-hover:text-[#8A642E] sm:text-sm">{category.name}</span>
            </button>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function NewArrivals() {
  const { homepageContent, navigate, products } = useApp();
  const arrivals = homepageContent.newArrivals.productIds
    .map((id) => products.find((product) => product.id === id))
    .filter((product): product is Product => Boolean(product));
  if (arrivals.length && !homepageContent.newArrivals.active) return null;
  return (
    <section className="bg-white px-5 py-12 sm:px-8 md:py-16 xl:px-10">
      <div className="mx-auto max-w-[1440px]">
        <Reveal>
          <div className="mb-7 flex items-end justify-between gap-4">
            <div><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-[#8A642E]">{homepageContent.newArrivals.eyebrow}</p><h2 className="text-2xl font-light text-[#1A1815] sm:text-3xl" style={{ fontFamily: "'Fraunces', serif" }}>{homepageContent.newArrivals.title}</h2></div>
            <button onClick={() => navigate("listing", { category: "new" })} className="text-[10px] font-medium uppercase tracking-widest text-[#4A463F] hover:text-black">Shop all <ArrowRight className="ml-1 inline" size={12} /></button>
          </div>
        </Reveal>
        {!arrivals.length ? <div className="flex flex-col items-center rounded-2xl border border-[#e7dfd3] bg-[#fbfaf8] px-6 py-9 text-center sm:py-11"><img src="/images/collection-empty.svg" alt="" className="mb-3 h-24 w-36 object-contain" /><p className="text-[11px] font-medium uppercase tracking-[0.15em] text-[#927044]">New pieces are in the works</p><p className="mt-2 max-w-md text-[12px] leading-relaxed text-[#81796e]">New arrivals will show here when the first products are ready.</p></div> : <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {arrivals.map((product, index) => <Reveal key={product.id} delay={index * 50}><button onClick={() => navigate("product", { id: product.id })} className="group w-full text-left"><span className="relative mb-3 block aspect-[4/5] overflow-hidden rounded-md bg-white"><img src={product.images.silo || product.images.lifestyle} srcSet={product.images.siloSrcSet} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" alt={product.name} onError={handleImgError} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" /><span className="absolute left-3 top-3 rounded-full bg-[#1A1815] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-white">New</span></span><span className="block text-[13px] font-semibold text-[#1A1815]">{product.name}</span><span className="mt-1 block text-[12px] text-[#6F695F]">{formatPrice(product.salePrice ?? product.basePrice)}</span></button></Reveal>)}
        </div>}
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME — BRAND BENTO
// ─────────────────────────────────────────────────────────────────────────────

function CountUp({ value, duration = 2600 }: { value: number; duration?: number }) {
  const [count, setCount] = useState(0);
  const numberRef = useRef<HTMLSpanElement>(null);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    const node = numberRef.current;
    if (!node) return;

    let frame = 0;
    let isAnimating = false;
    const animate = () => {
      if (isAnimating || hasAnimatedRef.current) return;
      hasAnimatedRef.current = true;
      isAnimating = true;
      setCount(0);
      const startTime = performance.now();
      const tick = (now: number) => {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setCount(Math.round(value * eased));
        if (progress < 1) frame = requestAnimationFrame(tick);
        else isAnimating = false;
      };
      frame = requestAnimationFrame(tick);
    };

    if (!("IntersectionObserver" in window)) {
      animate();
      return () => cancelAnimationFrame(frame);
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !hasAnimatedRef.current) {
        animate();
        observer.disconnect();
      }
    }, { threshold: 0, rootMargin: "0px 0px -5% 0px" });

    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, duration]);

  return <span ref={numberRef} aria-label={`${value.toLocaleString()}+`}>{count.toLocaleString()}<span className="text-[0.72em] align-top ml-0.5">+</span></span>;
}

function BrandBento() {
  const lampImage = U("photo-1775667693473-91e07000bb1a", 1000);
  const mirrorImage = U("photo-1542485028-6e019f9c8a8e", 700);
  const artisanImage = U("photo-1774428571582-9bd41e95a6ca", 800);
  const tableImage = U("photo-1784651859128-b04c1d4732f3", 800);
  const shadeImage = U("photo-1774444052266-2e4b58d85c3b", 800);
  const accentImage = "https://images.unsplash.com/photo-1768203628304-adebd5b8107a?auto=format&fit=crop&crop=entropy&w=900&h=1100&q=85";
  // Unsplash: Chris LaBarge, "Dark floral painting above a wooden desk with lamp".
  const backdropImage = "https://images.unsplash.com/photo-1769320064954-5c8a7eefc2ab?auto=format&fit=crop&w=2400&q=85";

  const photoTile = (image: string, className: string, imageClassName = "") => (
    <div
      aria-hidden="true"
      className={`group relative isolate min-h-[180px] cursor-pointer overflow-hidden rounded-[18px] border border-white/80 bg-[#e9e2d8] shadow-[0_10px_28px_rgba(46,38,27,0.12)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.24)] xl:min-h-0 ${className}`}
    >
      <img src={image} alt="" loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full scale-100 object-cover will-change-transform transition-transform duration-[1800ms] ease-in-out group-hover:scale-[1.05] ${imageClassName}`} />
      <span className="absolute inset-0 bg-gradient-to-t from-[#171512]/25 via-transparent to-[#171512]/5" />
    </div>
  );

  return (
    <Reveal>
      <section className="relative isolate overflow-hidden bg-[#292725] py-20 md:py-28 xl:py-32">
        <img aria-hidden="true" src={backdropImage} alt="" loading="lazy" decoding="async" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center brightness-[0.52] saturate-[0.56] contrast-[0.92]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#292725]/68 via-[#39332f]/64 to-[#242526]/70" />
        <div className="relative z-10 mx-auto max-w-[1760px] px-4 sm:px-6 xl:px-8 2xl:px-12">
          <div className="mb-8 flex items-end justify-between gap-5 sm:mb-10 xl:mb-12">
            <div>
              <p className="mb-3 text-[10px] font-medium tracking-[0.18em] uppercase text-[#D2A86B] sm:text-[11px]">Why Cloud Lamps & Mirrors</p>
              <h2 className="text-[34px] font-light leading-tight text-[#F3EEE7] sm:text-[40px] xl:text-[48px] 2xl:text-[54px]" style={{ fontFamily: "'Fraunces', serif", letterSpacing: "-0.02em" }}>
                Details that shape a room
              </h2>
            </div>
            <span className="hidden sm:inline-flex items-center gap-2 pb-1 text-[10px] tracking-[0.14em] uppercase text-[#D1C6B8]">
              <span className="w-7 h-px bg-[#C9A362]" /> Thoughtfully made
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:auto-rows-[300px] xl:grid-cols-12 xl:gap-4 2xl:auto-rows-[320px]">
            {photoTile(lampImage, "col-span-2 min-h-[250px] sm:min-h-[310px] xl:col-span-3 xl:row-span-2", "object-[center_58%]")}

            <article className="col-span-2 flex min-h-[180px] cursor-pointer flex-col justify-between rounded-[18px] border border-white/85 bg-[#f4eee4] p-5 text-[#29251f] shadow-[0_10px_28px_rgba(46,38,27,0.1)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.2)] sm:col-span-1 xl:col-span-2 xl:p-6">
              <p className="text-[12px] font-medium uppercase tracking-[0.15em] text-[#927044] sm:text-[13px]">Crafted with intention</p>
              <div>
                <h3 className="mb-3 text-[30px] font-light leading-[1.06] sm:text-[34px] xl:text-[40px]" style={{ fontFamily: "'Fraunces', serif" }}>Museum-grade craft, honest price.</h3>
                <p className="text-[15px] leading-relaxed text-[#70685d] xl:text-[16px]">Beautiful details, made for everyday rooms.</p>
              </div>
            </article>

            <article className="group relative col-span-1 flex min-h-[180px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] border border-white/85 bg-[#f4eee4] p-4 text-[#29251f] shadow-[0_10px_28px_rgba(46,38,27,0.1)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.2)] sm:p-5 xl:col-span-2 xl:p-6">
              <img src={mirrorImage} alt="" loading="lazy" decoding="async" className="absolute bottom-0 right-0 h-[76%] w-[48%] scale-100 object-cover object-center opacity-90 will-change-transform transition-transform duration-[1800ms] ease-in-out group-hover:scale-[1.05] [mask-image:linear-gradient(to_right,transparent,black_35%)]" />
              <p className="relative text-[11px] uppercase tracking-[0.12em] text-[#827768] sm:text-[12px]">Made for real homes</p>
              <div className="relative"><p className="text-[40px] font-light leading-none sm:text-[46px] xl:text-[54px]" style={{ fontFamily: "'Fraunces', serif" }}><CountUp value={2400} /></p><p className="mt-2 text-[11px] uppercase tracking-[0.12em] text-[#766f65] sm:text-[12px]">Homes illuminated</p></div>
            </article>

            <article className="group relative col-span-1 flex min-h-[180px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] border border-white/85 bg-[#e6e8df] p-4 text-[#4d5947] shadow-[0_10px_28px_rgba(46,38,27,0.1)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.2)] sm:p-5 xl:col-span-3 xl:p-6">
              <img src={artisanImage} alt="" loading="lazy" decoding="async" className="absolute inset-y-0 right-0 h-full w-[48%] scale-100 object-cover object-center opacity-80 will-change-transform transition-transform duration-[1800ms] ease-in-out group-hover:scale-[1.05] [mask-image:linear-gradient(to_right,transparent,black_38%)]" />
              <p className="relative text-[11px] uppercase tracking-[0.12em] text-[#6d7565] sm:text-[12px]">Made with skilled hands</p>
              <div className="relative"><p className="text-[40px] font-light leading-none sm:text-[46px] xl:text-[54px]" style={{ fontFamily: "'Fraunces', serif" }}><CountUp value={40} /></p><p className="mt-2 text-[11px] uppercase tracking-[0.12em] text-[#68715f] sm:text-[12px]">Artisan partners</p></div>
            </article>

            {photoTile(tableImage, "col-span-1 min-h-[180px] sm:col-span-1 xl:col-span-2", "object-[center_58%]")}
            {photoTile(shadeImage, "col-span-1 min-h-[180px] sm:col-span-1 xl:col-span-2", "object-[center_52%]")}

            <article className="col-span-1 flex min-h-[180px] cursor-pointer flex-col justify-between rounded-[18px] border border-white/85 bg-[#fbf8f1] p-4 text-[#29251f] shadow-[0_10px_28px_rgba(46,38,27,0.1)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.2)] sm:p-5 xl:col-span-3 xl:p-6">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eee7db]"><Package size={17} className="text-[#8b642e]" strokeWidth={1.5} /></div>
              <div><p className="mb-1 text-[17px] font-semibold xl:text-[19px]">Ready to ship</p><p className="text-[14px] leading-relaxed text-[#766f65] xl:text-[15px]">Small-batch pieces, checked before dispatch.</p></div>
            </article>

            <article className="col-span-1 flex min-h-[180px] cursor-pointer flex-col justify-between rounded-[18px] border border-white/85 bg-[#e6e8df] p-4 text-[#29251f] shadow-[0_10px_28px_rgba(46,38,27,0.1)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.2)] sm:p-5 xl:col-span-2 xl:p-6">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#d8ded2]"><Shield size={17} className="text-[#56634d]" strokeWidth={1.5} /></div>
              <div><p className="mb-1 text-[17px] font-semibold xl:text-[19px]">Quality materials</p><p className="text-[14px] leading-relaxed text-[#62685b] xl:text-[15px]">Glass, brass, linen, and solid wood.</p></div>
            </article>

            <article className="group relative col-span-2 flex min-h-[180px] cursor-pointer items-center overflow-hidden rounded-[18px] border border-white/85 bg-[#302b24] p-4 text-[#f8f2e9] shadow-[0_10px_28px_rgba(46,38,27,0.1)] transition-[border-color,box-shadow] duration-500 hover:border-white hover:shadow-[0_18px_48px_rgba(26,22,18,0.2)] sm:p-5 xl:col-span-2 xl:min-h-0 xl:p-6">
              <img src={accentImage} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover object-center" />
              <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#211d19]/85 via-[#211d19]/55 to-[#211d19]/10" />
              <div className="relative z-10 w-[62%]"><p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-[#e2bb83] sm:text-[12px]">Pairing suggestion</p><p className="text-[20px] leading-tight sm:text-[22px] xl:text-[25px]" style={{ fontFamily: "'Fraunces', serif" }}>A lamp, a shade, a softer room.</p></div>
            </article>
          </div>
        </div>
      </section>
    </Reveal>
  );
}
function HotDeals() {
  const { addToCart, closeMiniCart, navigate, products, homepageContent } = useApp();
  const demoDeals = homepageContent.hotDeals.filter((deal) => deal.active && products.some((product) => product.id === deal.productId));
  if (homepageContent.hotDeals.length && !homepageContent.hotDealsActive) return null;

  return (
    <section className="py-16 md:py-20 bg-[#FFFFFF]">
      <div className="max-w-[1800px] mx-auto px-6 md:px-8">
        <Reveal>
          <div className="flex items-end justify-between mb-8">
            <div>
              <p className="text-[10px] font-medium tracking-widest uppercase text-[#A67C3D] mb-3">Limited-time offers</p>
              <h2 className="text-[30px] font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif", letterSpacing: "-0.01em" }}>
                Hot Deals
              </h2>
              <p className="text-[13px] text-[#8A8377] mt-2">A few favorites at special prices.</p>
            </div>
            <button
              onClick={() => navigate("listing", { category: "sale" })}
              className="hidden sm:flex items-center gap-1.5 text-[10px] font-medium tracking-widest uppercase text-[#4A463F] hover:text-[#A67C3D] transition-colors"
            >
              View all deals <ArrowRight size={11} />
            </button>
          </div>
        </Reveal>

        {!demoDeals.length ? <div className="flex flex-col items-center rounded-2xl border border-[#e7dfd3] bg-[#fbfaf8] px-6 py-9 text-center sm:py-11"><img src="/images/collection-empty.svg" alt="" className="mb-3 h-24 w-36 object-contain" /><p className="text-[11px] font-medium uppercase tracking-[0.15em] text-[#927044]">Good finds, when they’re ready</p><p className="mt-2 max-w-md text-[12px] leading-relaxed text-[#81796e]">Special offers will appear here when the store has its first deals.</p></div> : <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 md:gap-x-5 gap-y-8 md:gap-y-10">
          {demoDeals.map((deal, index) => (
            <Reveal key={`${deal.name}-${index}`} delay={(index % 4) * 50}>
              {(() => {
                const product = products.find((item) => item.id === deal.productId);
                if (!product) return null;
                const currentPrice = product.salePrice ?? product.basePrice;
                return (
                  <div className="group w-full text-left">
                    <div className="relative mb-3 aspect-[4/5] overflow-hidden rounded-lg bg-[#FFFFFF]">
                      <button type="button" onClick={() => navigate("product", { id: product.id })} aria-label={`View ${deal.name}`} className="absolute inset-0 h-full w-full">
                      <img src={deal.image} srcSet={responsiveImageSrcSet(deal.imageVariants)} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" alt={deal.alt || deal.name} onError={handleImgError} style={{ objectFit: deal.imageCrop?.zoom === 1 ? "contain" : "cover", objectPosition: deal.imageCrop ? `${deal.imageCrop.x}% ${deal.imageCrop.y}%` : deal.imagePosition ?? "center", transform: deal.imageCrop?.zoom !== undefined && deal.imageCrop.zoom !== 1 ? `scale(${deal.imageCrop.zoom})` : undefined, transformOrigin: deal.imageCrop ? `${deal.imageCrop.x}% ${deal.imageCrop.y}%` : undefined }} className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                        <span className="absolute top-3 left-3 rounded-full bg-[#A64C3C] px-3 py-1.5 text-[9px] font-semibold tracking-wider uppercase text-white">Hot deal</span>
                      </button>
                      <div className="product-card-desktop-actions absolute inset-x-0 bottom-0 z-10 translate-y-full bg-gradient-to-t from-black/45 to-transparent px-3 pb-3 pt-12 transition-transform duration-300 group-hover:translate-y-0 group-focus-within:translate-y-0">
                        <div className="flex gap-2">
                          <button type="button" onClick={() => addToCart(product)} className="flex-1 rounded-full bg-white/90 px-2 py-2 text-[10px] font-medium text-[#1A1815] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">Add to Cart</button>
                          <button type="button" onClick={() => { addToCart(product); closeMiniCart(); navigate("checkout"); }} className="flex-1 rounded-full bg-[#1A1815] px-2 py-2 text-[10px] font-medium text-white transition-colors hover:bg-[#3A3530] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">Buy Now</button>
                        </div>
                      </div>
                      <div className="product-card-mobile-actions absolute bottom-2 left-2 right-3 z-20 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => { addToCart(product); closeMiniCart(); navigate("checkout"); }}
                          className="flex min-h-8 flex-1 items-center justify-center rounded-full bg-[#1A1815] px-2.5 text-[10px] font-medium text-white shadow-sm active:bg-[#3A3530] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          Buy Now
                        </button>
                        <button
                          type="button"
                          aria-label={`Add ${product.name} to cart`}
                          title="Add to cart"
                          onClick={() => addToCart(product)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E7E7EB] text-[#1A1815] shadow-sm transition-colors active:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <Plus size={16} strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                    <button type="button" onClick={() => navigate("product", { id: product.id })} className="w-full text-left">
                      <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-1">{deal.category}</p>
                      <p className="text-[13px] md:text-sm font-semibold text-[#1A1815] group-hover:text-[#A67C3D] transition-colors">{deal.name}</p>
                      <div className="flex items-baseline gap-2 mt-1.5">
                        <span className="text-[13px] font-medium text-[#1A1815]">{formatPrice(currentPrice)}</span>
                      </div>
                    </button>
                  </div>
                );
              })()}
            </Reveal>
          ))}
        </div>}
      </div>
    </section>
  );
}
function EditorialBreak() {
  return (
    <section className="editorial-break relative overflow-hidden">
      <picture className="absolute inset-0 h-full w-full">
        <source
          media="(max-width: 639px)"
          srcSet="https://images.unsplash.com/photo-1737467034151-16e643c905c7?auto=format&fit=crop&crop=entropy&w=1000&h=1400&q=82"
        />
        <source
          media="(min-width: 1024px)"
          srcSet="https://images.unsplash.com/photo-1737467034151-16e643c905c7?auto=format&fit=crop&crop=entropy&w=2400&h=900&q=82"
        />
        <source
          media="(min-width: 640px)"
          srcSet="https://images.unsplash.com/photo-1737467034151-16e643c905c7?auto=format&fit=crop&crop=entropy&w=1600&h=1000&q=82"
        />
        <img
          src={U("photo-1737467034151-16e643c905c7", 1600)}
          alt="A calm purple-toned bedroom with a lamp and bookshelf"
          className="editorial-break-photo h-full w-full object-cover"
        />
      </picture>
      <div className="editorial-break-shade absolute inset-0 bg-gradient-to-r from-[#282531]/65 via-[#383343]/25 to-[#302C3A]/15" />
      <div className="relative h-full flex items-center max-w-[1440px] mx-auto px-8">
        <div className="max-w-[500px]">
          <p className="text-[10px] font-medium tracking-widest uppercase text-[#C9A362] mb-5">Our craft</p>
          <h2
            className="text-[#FFFFFF] font-light leading-tight mb-6"
            style={{
              fontFamily: "'Fraunces', serif",
              fontSize: "clamp(28px, 3.5vw, 42px)",
              letterSpacing: "-0.01em",
            }}
          >
            We <em>shape</em> light and <em>reflection</em> for the way you live.
          </h2>
          <p className="text-[15px] text-[#FFFFFF]/70 mb-8 leading-relaxed">
            From a softly glowing shade to a well-placed mirror, each detail helps a room feel more considered.
          </p>
          <button className="text-[10px] font-medium tracking-widest uppercase text-[#FFFFFF] flex items-center gap-2 hover:text-[#C9A362] transition-colors underline underline-offset-2">
            Read our story <ArrowRight size={11} />
          </button>
        </div>
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME — SERVICE STRIP
// ─────────────────────────────────────────────────────────────────────────────

function ServiceStrip() {
  const items = [
    { Icon: Truck, label: "Careful delivery", desc: "On orders over ৳15,000" },
    { Icon: Package, label: "Thoughtfully selected", desc: "Selected for everyday use" },
    { Icon: Shield, label: "1-year warranty", desc: "Lighting and mirror finish" },
    { Icon: Award, label: "Easy styling advice", desc: "Ask us for a pairing" },
  ];
  return (
    <section className="py-14 border-y border-[#DBD5C7]">
      <div className="max-w-[1440px] mx-auto px-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
          {items.map(({ Icon, label, desc }) => (
            <div key={label} className="flex items-start gap-4">
              <Icon size={19} className="text-[#A67C3D] mt-0.5 shrink-0" strokeWidth={1.5} />
              <div>
                <p className="text-[12px] font-semibold text-[#1A1815] mb-0.5">{label}</p>
                <p className="text-[11px] text-[#8A8377]">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME — PRE-FOOTER CTA
// ─────────────────────────────────────────────────────────────────────────────

function PreFooterCTA() {
  const { navigate } = useApp();
  return (
    <section className="py-24 bg-[#1A1815]">
      <div className="max-w-[1440px] mx-auto px-8 text-center">
        <h2
          className="font-light text-[#FFFFFF] mb-9 max-w-2xl mx-auto leading-tight"
          style={{
            fontFamily: "'Fraunces', serif",
            fontSize: "clamp(32px, 4vw, 52px)",
            letterSpacing: "-0.02em",
          }}
        >
          Customize your own creation at home.
        </h2>
        <div className="flex items-center justify-center gap-4 flex-wrap">
          <button
            onClick={() => navigate("custom-request")}
            className="inline-flex items-center gap-2 bg-[#FFFFFF] text-[#1A1815] text-[11px] font-medium tracking-widest uppercase px-7 py-3.5 rounded-[4px] hover:bg-white transition-colors"
          >
            Give us a reference <ArrowRight size={13} />
          </button>
          <button className="inline-flex items-center gap-2 border border-[#FFFFFF]/30 text-[#FFFFFF] text-[11px] font-medium tracking-widest uppercase px-7 py-3.5 rounded-[4px] hover:border-[#FFFFFF]/70 transition-colors">
            Chat in Messenger
          </button>
        </div>
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HOME PAGE
// ─────────────────────────────────────────────────────────────────────────────

function HomePage() {
  return (
    <>
      <HeroSection />
      <CategorySection />
      <HotDeals />
      <NewArrivals />
      <PreFooterCTA />
      <EditorialBreak />
      <ServiceStrip />
      <BrandBento />
      <Footer />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// FILTER DATA & HELPER FUNCTIONS
// ─────────────────────────────────────────────────────────────────────────────

const MATERIAL_OPTIONS = [
  { id: "Oak", label: "Oak Wood" },
  { id: "Walnut", label: "Walnut Wood" },
  { id: "Linen", label: "Natural Linen" },
  { id: "Cotton", label: "Cotton" },
  { id: "Velvet", label: "Velvet" },
  { id: "Marble", label: "Natural Marble" },
  { id: "Brass", label: "Brass" },
  { id: "Glass", label: "Glass" },
  { id: "Ceramic", label: "Ceramic" },
];

const COLOR_OPTIONS = [
  { id: "Beige", label: "Beige / Dune", hex: "#D8C7AD" },
  { id: "Charcoal", label: "Charcoal / Black", hex: "#3A3530" },
  { id: "Sage", label: "Sage Green", hex: "#8FA07E" },
  { id: "Ivory", label: "Ivory / Off-White", hex: "#F0EBE0" },
  { id: "Walnut", label: "Walnut Brown", hex: "#6B4B32" },
  { id: "Oak", label: "Natural Oak", hex: "#C8A96E" },
  { id: "Brass", label: "Brass / Gold", hex: "#C9A362" },
  { id: "Sand", label: "Sand / Stoneware", hex: "#C8B49A" },
  { id: "Slate", label: "Slate Grey", hex: "#6B7A8D" },
];

const BADGE_OPTIONS = [
  { id: "new", label: "New Arrivals" },
  { id: "sale", label: "Hot Deals" },
];

function matchesMaterial(p: Product, selected: string[]) {
  if (selected.length === 0) return true;
  const haystack = (
    p.name + " " +
    p.description + " " +
    (p.materials?.join(" ") || "")
  ).toLowerCase();
  return selected.some((m) => haystack.includes(m.toLowerCase()));
}

function matchesColor(p: Product, selected: string[]) {
  if (selected.length === 0) return true;
  return selected.some((c) =>
    p.swatches.some((s) => s.label.toLowerCase().includes(c.toLowerCase()))
  );
}

function matchesBadge(p: Product, selected: string[]) {
  if (selected.length === 0) return true;
  if (selected.some((id) => p.promotions?.includes(id as "new" | "sale"))) return true;
  if (selected.includes("sale") && (p.badge === "sale" || p.salePrice)) return true;
  if (selected.includes("new") && p.badge === "new") return true;
  return false;
}

function matchesPrice(p: Product, min: number, max: number) {
  const price = (p.salePrice ?? p.basePrice) / 100;
  return price >= min && price <= max;
}

// ─────────────────────────────────────────────────────────────────────────────
// LISTING PAGE
// ─────────────────────────────────────────────────────────────────────────────

function ListingPage({ params }: { params?: Record<string, string> }) {
  const { navigate, products, catalogSource } = useApp();
  const showCatalogLoading = useDelayedLoading(catalogSource === "loading");
  const cat = params?.category || "all";
  const [sort, setSort] = useState("relevance");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileFilterClosing, setMobileFilterClosing] = useState(false);
  const mobileFilterCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Filter States
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [selectedBadges, setSelectedBadges] = useState<string[]>([]);

  const openMobileFilters = () => {
    if (mobileFilterCloseTimer.current) clearTimeout(mobileFilterCloseTimer.current);
    setMobileFilterClosing(false);
    setMobileFilterOpen(true);
  };
  const closeMobileFilters = () => {
    if (!mobileFilterOpen || mobileFilterClosing) return;
    setMobileFilterClosing(true);
    mobileFilterCloseTimer.current = setTimeout(() => {
      setMobileFilterOpen(false);
      setMobileFilterClosing(false);
    }, 220);
  };

  useEffect(() => () => {
    if (mobileFilterCloseTimer.current) clearTimeout(mobileFilterCloseTimer.current);
  }, []);

  useEffect(() => {
    if (!mobileFilterOpen) return;
    const scrollY = window.scrollY;
    const bodyStyle = document.body.style;
    const previousStyles = {
      overflow: bodyStyle.overflow,
      position: bodyStyle.position,
      top: bodyStyle.top,
      width: bodyStyle.width,
    };
    document.body.style.overflow = "hidden";
    bodyStyle.position = "fixed";
    bodyStyle.top = `-${scrollY}px`;
    bodyStyle.width = "100%";
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closeMobileFilters(); };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      bodyStyle.overflow = previousStyles.overflow;
      bodyStyle.position = previousStyles.position;
      bodyStyle.top = previousStyles.top;
      bodyStyle.width = previousStyles.width;
      window.scrollTo(0, scrollY);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileFilterOpen]);

  // Calculate catalog min & max prices
  const catalogPrices = products.map((p) => (p.salePrice ?? p.basePrice) / 100);
  const ABS_MIN = catalogPrices.length ? Math.floor(Math.min(...catalogPrices) / 10) * 10 : 0;
  const ABS_MAX = catalogPrices.length ? Math.ceil(Math.max(...catalogPrices) / 100) * 100 : 100000;

  const [minPrice, setMinPrice] = useState<number>(ABS_MIN);
  const [maxPrice, setMaxPrice] = useState<number>(ABS_MAX);

  const matchingSubcategory = products.find((product) => product.subcategorySlug === cat || categoryRouteSlug(product.subcategory) === cat)?.subcategory;
  const catLabel = cat === "all" ? "All Products" : CATEGORIES.find((c) => c.slug === cat)?.name || matchingSubcategory || "Collection";

  // 1. Base category products
  const categoryProducts = products.filter((p) => {
    if (cat === "all") return true;
    if (cat === "sale") return !!p.salePrice;
    if (cat === "new") return p.badge === "new";
    if (matchingSubcategory) return p.subcategorySlug === cat || categoryRouteSlug(p.subcategory) === cat;
    const requestedDepartment = cat === "lamps" ? "lighting" : cat;
    if (["lighting", "mirrors", "tables", "shades"].includes(requestedDepartment)) {
      const storedDepartment = p.categorySlug ?? categoryRouteSlug(p.category);
      const productDepartment = storedDepartment === "lamps" ? "lighting" : storedDepartment;
      return productDepartment === requestedDepartment;
    }
    return categoryRouteSlug(p.category).includes(cat.split("-")[0]);
  });
  const materialOptions = [...MATERIAL_OPTIONS, ...products.flatMap((p) => p.materials ?? []).filter((material, index, all) => !MATERIAL_OPTIONS.some((item) => item.id.toLowerCase() === material.toLowerCase()) && all.findIndex((x) => x.toLowerCase() === material.toLowerCase()) === index).map((material) => ({ id: material, label: material }))];
  const colorOptions = [...COLOR_OPTIONS, ...products.flatMap((p) => p.swatches).filter((swatch, index, all) => !COLOR_OPTIONS.some((item) => item.id.toLowerCase() === swatch.label.toLowerCase()) && all.findIndex((x) => x.label.toLowerCase() === swatch.label.toLowerCase()) === index).map((swatch) => ({ id: swatch.label, label: swatch.label, hex: swatch.color }))];

  const priceSpan = Math.max(1, ABS_MAX - ABS_MIN);
  const priceBuckets = Array.from({ length: 12 }, (_, index) => {
    const lower = ABS_MIN + (priceSpan * index) / 12;
    const upper = ABS_MIN + (priceSpan * (index + 1)) / 12;
    return categoryProducts.filter((p) => {
      const price = (p.salePrice ?? p.basePrice) / 100;
      return price >= lower && (index === 11 ? price <= upper : price < upper);
    }).length;
  });
  const maxPriceBucket = Math.max(1, ...priceBuckets);
  // Reset filters when category changes
  useEffect(() => {
    setSelectedMaterials([]);
    setSelectedColors([]);
    setSelectedBadges([]);
    setMinPrice(ABS_MIN);
    setMaxPrice(ABS_MAX);
  }, [cat, ABS_MIN, ABS_MAX]);

  // Dynamic count calculators (computed relative to base categoryProducts)
  const getMaterialCount = (id: string) =>
    categoryProducts.filter((p) => matchesMaterial(p, [id])).length;
  const getColorCount = (id: string) =>
    categoryProducts.filter((p) => matchesColor(p, [id])).length;
  const getBadgeCount = (id: string) =>
    categoryProducts.filter((p) => matchesBadge(p, [id])).length;

  // 2. Fully filtered products
  const filtered = categoryProducts.filter((p) => {
    if (!matchesMaterial(p, selectedMaterials)) return false;
    if (!matchesColor(p, selectedColors)) return false;
    if (!matchesBadge(p, selectedBadges)) return false;
    if (!matchesPrice(p, minPrice, maxPrice)) return false;
    return true;
  });

  // 3. Sorted products
  const sorted = [...filtered].sort((a, b) => {
    if (sort === "price-asc") return (a.salePrice ?? a.basePrice) - (b.salePrice ?? b.basePrice);
    if (sort === "price-desc") return (b.salePrice ?? b.basePrice) - (a.salePrice ?? a.basePrice);
    if (sort === "rating") return (b.rating ?? 0) - (a.rating ?? 0);
    if (sort === "newest") return (a.badge === "new" ? -1 : 1);
    return 0;
  });

  // Toggle helpers
  const toggleMaterial = (id: string) =>
    setSelectedMaterials((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  const toggleColor = (id: string) =>
    setSelectedColors((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  const toggleBadge = (id: string) =>
    setSelectedBadges((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const resetAllFilters = () => {
    setSelectedMaterials([]);
    setSelectedColors([]);
    setSelectedBadges([]);
    setMinPrice(ABS_MIN);
    setMaxPrice(ABS_MAX);
  };

  const activeFilterCount =
    selectedMaterials.length +
    selectedColors.length +
    selectedBadges.length +
    (minPrice > ABS_MIN || maxPrice < ABS_MAX ? 1 : 0);

  // Render Filter Controls Content
  const renderFilterSidebar = () => (
    <div className="space-y-7">
      {/* Special Collection / Badge Filter */}
      <div className="pb-6 border-b border-[#DBD5C7]">
        <p className="text-[11px] font-semibold tracking-wider uppercase text-[#1A1815] mb-3.5">
          Special Edition
        </p>
        <div className="space-y-2">
          {BADGE_OPTIONS.map((opt) => {
            const cnt = getBadgeCount(opt.id);
            const isChecked = selectedBadges.includes(opt.id);
            return (
              <label
                key={opt.id}
                onClick={() => toggleBadge(opt.id)}
                className={`flex items-center justify-between cursor-pointer py-1 px-2 rounded-md transition-colors ${
                  isChecked ? "bg-[#EDE3D0]/60 font-medium" : "hover:bg-[#FFFFFF]/50"
                } ${cnt === 0 ? "opacity-45 pointer-events-none" : ""}`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      isChecked
                        ? "bg-[#1A1815] border-[#1A1815] text-[#FFFFFF]"
                        : "border-[#B9B1A0] bg-white"
                    }`}
                  >
                    {isChecked && <Check size={11} strokeWidth={3} />}
                  </div>
                  <span className="text-[13px] text-[#1A1815]">{opt.label}</span>
                </div>
                <span className="text-[11px] font-mono text-[#8A8377]">({cnt})</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Price Range Filter */}
      <div className="pb-6 border-b border-[#DBD5C7]">
        <div className="flex items-center justify-between mb-3.5">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-[#1A1815]">
            Price Range
          </p>
          {(minPrice > ABS_MIN || maxPrice < ABS_MAX) && (
            <button
              onClick={() => {
                setMinPrice(ABS_MIN);
                setMaxPrice(ABS_MAX);
              }}
              className="text-[10px] text-[#B4593F] hover:underline flex items-center gap-0.5"
            >
              <RotateCcw size={10} /> Reset
            </button>
          )}
        </div>

        {/* Price distribution */}
        <div className="h-10 flex items-end gap-[3px] px-0.5 mb-2" aria-hidden="true">
          {priceBuckets.map((count, index) => {
            const lower = ABS_MIN + (priceSpan * index) / priceBuckets.length;
            const upper = ABS_MIN + (priceSpan * (index + 1)) / priceBuckets.length;
            const inRange = upper >= minPrice && lower <= maxPrice;
            const barHeight = count === 0 ? 3 : Math.max(6, (count / maxPriceBucket) * 38);
            return (
              <div
                key={index}
                className="flex-1 rounded-t-[3px] transition-all duration-200"
                style={{ height: `${barHeight}px`, backgroundColor: inRange ? "#1A1815" : "#DBD5C7", opacity: count === 0 ? 0.55 : 1 }}
              />
            );
          })}
        </div>
        {/* Inputs */}
        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#8A8377] font-medium">
              ৳
            </span>
            <input
              type="number"
              value={minPrice === 0 ? "" : minPrice}
              min={0}
              max={maxPrice}
              onChange={(e) => {
                const val = e.target.value === "" ? 0 : Number(e.target.value);
                setMinPrice(Math.max(0, val));
              }}
              className="w-full text-[12px] font-medium text-[#1A1815] bg-[#FFFFFF] border border-[#DBD5C7] rounded-[4px] pl-6 pr-2 py-1.5 focus:outline-none focus:border-[#A67C3D]"
              placeholder={String(ABS_MIN)}
            />
          </div>
          <span className="text-[#8A8377] text-[12px] font-medium">–</span>
          <div className="relative flex-1">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#8A8377] font-medium">
              ৳
            </span>
            <input
              type="number"
              value={maxPrice === ABS_MAX ? "" : maxPrice}
              min={minPrice}
              max={ABS_MAX}
              onChange={(e) => {
                const val = e.target.value === "" ? ABS_MAX : Number(e.target.value);
                setMaxPrice(Math.min(ABS_MAX, val));
              }}
              className="w-full text-[12px] font-medium text-[#1A1815] bg-[#FFFFFF] border border-[#DBD5C7] rounded-[4px] pl-6 pr-2 py-1.5 focus:outline-none focus:border-[#A67C3D]"
              placeholder={String(ABS_MAX)}
            />
          </div>
        </div>

        {/* Dual-handle price range */}
        <div
          className="price-range-track relative h-5 mb-1.5 mx-1"
          style={{
            background: `linear-gradient(to right, #DBD5C7 ${((minPrice - ABS_MIN) / priceSpan) * 100}%, #1A1815 ${((minPrice - ABS_MIN) / priceSpan) * 100}%, #1A1815 ${((maxPrice - ABS_MIN) / priceSpan) * 100}%, #DBD5C7 ${((maxPrice - ABS_MIN) / priceSpan) * 100}%)`,
          }}
        >
          <input
            aria-label="Minimum price"
            type="range"
            min={ABS_MIN}
            max={Math.max(ABS_MIN + 50, maxPrice - 50)}
            step={50}
            value={minPrice}
            onChange={(e) => setMinPrice(Math.min(maxPrice - 50, Number(e.target.value)))}
            className="price-range-input price-range-min"
          />
          <input
            aria-label="Maximum price"
            type="range"
            min={Math.min(ABS_MAX - 50, minPrice + 50)}
            max={ABS_MAX}
            step={50}
            value={maxPrice}
            onChange={(e) => setMaxPrice(Math.max(minPrice + 50, Number(e.target.value)))}
            className="price-range-input price-range-max"
          />
        </div>
        <div className="flex justify-between text-[10px] font-mono text-[#8A8377] mb-3.5">
          <span>&#2547;{minPrice.toLocaleString()}</span>
          <span>&#2547;{maxPrice.toLocaleString()}</span>
        </div>
        {/* Quick Presets */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: "All", min: ABS_MIN, max: ABS_MAX },
            { label: "< ৳500", min: ABS_MIN, max: 500 },
            { label: "৳500–৳1.5k", min: 500, max: 1500 },
            { label: "৳1.5k+", min: 1500, max: ABS_MAX },
          ].map((p) => {
            const isActive = minPrice === p.min && maxPrice === p.max;
            return (
              <button
                key={p.label}
                onClick={() => {
                  setMinPrice(p.min);
                  setMaxPrice(p.max);
                }}
                className={`text-[10px] px-2 py-1 rounded border transition-all ${
                  isActive
                    ? "bg-[#1A1815] text-[#FFFFFF] border-[#1A1815] font-medium"
                    : "bg-transparent text-[#4A463F] border-[#DBD5C7] hover:border-[#1A1815]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Material Filter */}
      <div className="pb-6 border-b border-[#DBD5C7]">
        <p className="text-[11px] font-semibold tracking-wider uppercase text-[#1A1815] mb-3.5">
          Material
        </p>
        <div className="space-y-2">
          {materialOptions.map((opt) => {
            const cnt = getMaterialCount(opt.id);
            const isChecked = selectedMaterials.includes(opt.id);
            return (
              <label
                key={opt.id}
                onClick={() => toggleMaterial(opt.id)}
                className={`flex items-center justify-between cursor-pointer py-1 px-2 rounded-md transition-colors ${
                  isChecked ? "bg-[#EDE3D0]/60 font-medium" : "hover:bg-[#FFFFFF]/50"
                } ${cnt === 0 ? "opacity-45 pointer-events-none" : ""}`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      isChecked
                        ? "bg-[#1A1815] border-[#1A1815] text-[#FFFFFF]"
                        : "border-[#B9B1A0] bg-white"
                    }`}
                  >
                    {isChecked && <Check size={11} strokeWidth={3} />}
                  </div>
                  <span className="text-[13px] text-[#1A1815]">{opt.label}</span>
                </div>
                <span className="text-[11px] font-mono text-[#8A8377]">({cnt})</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Color Filter */}
      <div className="pb-4">
        <p className="text-[11px] font-semibold tracking-wider uppercase text-[#1A1815] mb-3.5">
          Colour Palette
        </p>
        <div className="space-y-2">
          {colorOptions.map((opt) => {
            const cnt = getColorCount(opt.id);
            const isChecked = selectedColors.includes(opt.id);
            return (
              <label
                key={opt.id}
                onClick={() => toggleColor(opt.id)}
                className={`flex items-center justify-between cursor-pointer py-1 px-2 rounded-md transition-colors ${
                  isChecked ? "bg-[#EDE3D0]/60 font-medium" : "hover:bg-[#FFFFFF]/50"
                } ${cnt === 0 ? "opacity-45 pointer-events-none" : ""}`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-4 h-4 rounded-full border border-black/20 shrink-0 shadow-sm"
                    style={{ backgroundColor: opt.hex }}
                  />
                  <span className="text-[13px] text-[#1A1815]">{opt.label}</span>
                </div>
                <span className="text-[11px] font-mono text-[#8A8377]">({cnt})</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div>
      {/* Header Banner */}
      <div className="max-w-[1800px] mx-auto px-8 py-10 border-b border-[#DBD5C7]">
        <div className="flex items-center gap-2 text-[11px] text-[#8A8377] mb-4">
          <button onClick={() => navigate("home")} className="hover:text-[#1A1815] transition-colors">
            Home
          </button>
          <span>/</span>
          <span className="text-[#4A463F]">{catLabel}</span>
        </div>
        <div className="flex items-end justify-between">
          <div>
            <h1
              className="text-[38px] md:text-[44px] font-light text-[#1A1815]"
              style={{ fontFamily: "'Fraunces', serif", letterSpacing: "-0.01em" }}
            >
              {catLabel}
            </h1>
            <p className="text-[13px] text-[#8A8377] mt-1">
              Thoughtful lighting and objects for everyday living
            </p>
          </div>
          <p className="text-[13px] font-medium text-[#1A1815] mb-1.5 hidden sm:block">
            Showing {sorted.length} {sorted.length === 1 ? "piece" : "pieces"}
          </p>
        </div>
      </div>

      <div className="max-w-[1800px] mx-auto px-8 py-8">
        {/* Category Pill Bar & Controls */}
        <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
            {[{ label: "All", slug: "all" }, ...CATEGORIES.slice(0, 5)].map((c) => {
              const isSelected = cat === ("slug" in c ? c.slug : "all");
              return (
                <button
                  key={"slug" in c ? c.slug : "all"}
                  onClick={() => navigate("listing", { category: "slug" in c ? c.slug : "all" })}
                  className="shrink-0 text-[10px] font-medium tracking-widest uppercase px-4 py-2 rounded-full border transition-all duration-200 whitespace-nowrap"
                  style={{
                    borderColor: isSelected ? "#1A1815" : "#DBD5C7",
                    backgroundColor: isSelected ? "#1A1815" : "transparent",
                    color: isSelected ? "#FFFFFF" : "#4A463F",
                  }}
                >
                  {"name" in c ? c.name : "All"}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {/* Mobile Filter Trigger */}
            <button
              onClick={openMobileFilters}
              className="lg:hidden inline-flex items-center gap-2 text-[12px] font-medium text-[#1A1815] bg-[#FFFFFF] border border-[#DBD5C7] rounded-[4px] px-3.5 py-2 hover:bg-[#FFFFFF] transition-colors"
            >
              <SlidersHorizontal size={14} />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-[#1A1815] text-[#FFFFFF] text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* Sort Dropdown */}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="text-[12px] font-medium text-[#4A463F] bg-[#FFFFFF] border border-[#DBD5C7] rounded-[4px] px-3 py-2 focus:outline-none focus:border-[#A67C3D] cursor-pointer"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="newest">Newest First</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Highest Rated</option>
            </select>
          </div>
        </div>

        {/* Active Filter Chips Bar */}
        {activeFilterCount > 0 && (
          <div className="flex items-center flex-wrap gap-2 mb-8 p-3.5 bg-[#FFFFFF] border border-[#DBD5C7] rounded-md transition-all">
            <span className="font-semibold text-[#1A1815] uppercase text-[10px] tracking-wider mr-1">
              Active Filters:
            </span>

            {selectedBadges.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1.5 bg-[#EDE3D0] text-[#1A1815] text-[11px] font-medium px-3 py-1 rounded-full border border-[#B9B1A0]"
              >
                {BADGE_OPTIONS.find((o) => o.id === id)?.label}
                <button
                  onClick={() => toggleBadge(id)}
                  className="hover:text-[#B4593F] transition-colors"
                >
                  <X size={12} />
                </button>
              </span>
            ))}

            {selectedMaterials.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1.5 bg-[#EDE3D0] text-[#1A1815] text-[11px] font-medium px-3 py-1 rounded-full border border-[#B9B1A0]"
              >
                Material: {id}
                <button
                  onClick={() => toggleMaterial(id)}
                  className="hover:text-[#B4593F] transition-colors"
                >
                  <X size={12} />
                </button>
              </span>
            ))}

            {selectedColors.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1.5 bg-[#EDE3D0] text-[#1A1815] text-[11px] font-medium px-3 py-1 rounded-full border border-[#B9B1A0]"
              >
                Colour: {id}
                <button
                  onClick={() => toggleColor(id)}
                  className="hover:text-[#B4593F] transition-colors"
                >
                  <X size={12} />
                </button>
              </span>
            ))}

            {(minPrice > ABS_MIN || maxPrice < ABS_MAX) && (
              <span className="inline-flex items-center gap-1.5 bg-[#EDE3D0] text-[#1A1815] text-[11px] font-medium px-3 py-1 rounded-full border border-[#B9B1A0]">
                Price: ৳{minPrice.toLocaleString()} – ৳{maxPrice.toLocaleString()}
                <button
                  onClick={() => {
                    setMinPrice(ABS_MIN);
                    setMaxPrice(ABS_MAX);
                  }}
                  className="hover:text-[#B4593F] transition-colors"
                >
                  <X size={12} />
                </button>
              </span>
            )}

            <button
              onClick={resetAllFilters}
              className="text-[11px] font-semibold text-[#B4593F] hover:underline ml-auto flex items-center gap-1 py-1"
            >
              <RotateCcw size={12} /> Clear All
            </button>
          </div>
        )}

        <div className="flex gap-10 items-start">
          {/* Desktop Filter Sidebar Rail */}
          <aside className="hidden lg:block w-60 shrink-0 sticky top-[88px] max-h-[calc(100vh-100px)] overflow-y-auto pr-2" style={{ scrollbarWidth: "thin" }}>
            <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#DBD5C7]">
              <p className="text-[11px] font-bold tracking-widest uppercase text-[#1A1815]">
                Filter Collection
              </p>
              {activeFilterCount > 0 && (
                <button
                  onClick={resetAllFilters}
                  className="text-[11px] font-medium text-[#B4593F] hover:underline"
                >
                  Reset ({activeFilterCount})
                </button>
              )}
            </div>

            {renderFilterSidebar()}
          </aside>

          {/* Product Grid Area */}
          <div className="flex-1 min-w-0">
            {sorted.length > 0 ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-10">
                {sorted.flatMap((p, i) => {
                  const cards = [<ProductCard key={p.id} product={p} />];
                  if ((i + 1) % 9 === 0) {
                    cards.push(
                      <div
                        key={`custom-${i}`}
                        className="bg-[#1A1815] rounded-lg p-7 flex flex-col justify-between"
                        style={{ minHeight: 320 }}
                      >
                        <div>
                          <p className="text-[10px] font-medium tracking-widest uppercase text-[#A67C3D] mb-4">
                            Bespoke
                          </p>
                          <h3
                            className="text-[20px] font-light text-[#FFFFFF] mb-3 leading-snug"
                            style={{ fontFamily: "'Fraunces', serif" }}
                          >
                            Looking for something custom?
                          </h3>
                          <p className="text-[12px] text-[#FFFFFF]/55 leading-relaxed">
                            Any dimension, any material. Ask us for a pairing.
                          </p>
                        </div>
                        <button className="mt-5 inline-flex items-center gap-2 text-[10px] font-medium tracking-widest uppercase text-[#FFFFFF] border border-[#FFFFFF]/25 px-4 py-2.5 rounded-[4px] hover:border-[#FFFFFF]/55 transition-colors self-start">
                          Start a request <ArrowRight size={11} />
                        </button>
                      </div>
                    );
                  }
                  return cards;
                })}
              </div>
            ) : catalogSource === "loading" ? (
              showCatalogLoading ? <CollectionLoadingSkeleton /> : <div aria-hidden="true" className="min-h-[360px]" />
            ) : catalogSource !== "supabase" ? (
              <div role="alert" className="rounded-lg border border-[#DBD5C7] bg-white px-6 py-20 text-center">
                <h3 className="mb-2 text-[22px] font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Products are temporarily unavailable</h3>
                <p className="mx-auto max-w-md text-[13px] text-[#8A8377]">The store could not load its catalog. Please try again shortly.</p>
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-lg border border-[#DBD5C7] bg-white px-6 py-20 text-center">
                <h3 className="mb-2 text-[22px] font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>The collection is being prepared</h3>
                <p className="mx-auto max-w-md text-[13px] text-[#8A8377]">New pieces will appear here as they become available.</p>
              </div>
            ) : (
              <div className="py-24 px-6 text-center bg-[#FFFFFF] border border-[#DBD5C7] rounded-lg">
                <Filter size={32} className="mx-auto text-[#8A8377] mb-3 opacity-60" />
                <h3
                  className="text-[22px] font-light text-[#1A1815] mb-2"
                  style={{ fontFamily: "'Fraunces', serif" }}
                >
                  No pieces match your exact criteria
                </h3>
                <p className="text-[13px] text-[#8A8377] mb-6 max-w-md mx-auto">
                  Try broadening your price range, clearing selected materials or color swatches to view more options.
                </p>
                <button
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-2 text-[11px] font-medium tracking-widest uppercase bg-[#1A1815] text-[#FFFFFF] px-6 py-3 rounded-[4px] hover:bg-[#2E2A24] transition-colors"
                >
                  <RotateCcw size={12} /> Reset All Filters
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && createPortal((
        <div className={`fixed inset-0 z-[200] flex items-end lg:hidden ${mobileFilterClosing ? "mobile-filter-overlay-closing" : "mobile-filter-overlay-opening"}`}>
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/25"
            style={{ backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)" }}
            onClick={closeMobileFilters}
          />
          {/* Drawer content */}
          <section role="dialog" aria-modal="true" aria-labelledby="mobile-filter-title" className={`mobile-filter-drawer relative flex h-[min(92vh,780px)] max-h-[92dvh] min-h-0 w-full flex-col overflow-hidden rounded-t-2xl bg-[#FFFFFF] shadow-[0_-16px_48px_rgba(0,0,0,0.2)] ${mobileFilterClosing ? "mobile-filter-drawer-closing" : "mobile-filter-drawer-opening"}`}>
            <div className="flex shrink-0 items-center justify-between border-b border-[#DBD5C7] p-5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={17} className="text-[#1A1815]" />
                <h3 id="mobile-filter-title" className="text-[15px] font-medium text-[#1A1815]" style={{ fontFamily: "'Cinzel Decorative', serif", letterSpacing: "0.08em" }}>
                  Filters
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close filters"
                onClick={closeMobileFilters}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#4A463F] transition hover:bg-[#FFFFFF]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-5 py-3" style={{ scrollbarWidth: "thin", WebkitOverflowScrolling: "touch", overscrollBehaviorY: "contain" }}>{renderFilterSidebar()}</div>

            <div className="grid shrink-0 grid-cols-2 gap-3 border-t border-[#DBD5C7] bg-[#FFFFFF] px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={resetAllFilters}
                className="flex min-h-11 items-center justify-center rounded-[4px] border border-[#DBD5C7] bg-transparent px-3 text-[10px] font-medium tracking-[0.16em] text-[#1A1815] transition-colors hover:bg-[#FFFFFF]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={closeMobileFilters}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-[4px] bg-[#1A1815] px-3 text-[10px] font-medium tracking-[0.12em] text-[#FFFFFF] transition-colors hover:bg-[#2E2A24]"
              >
                Apply ({sorted.length})
              </button>
            </div>
          </section>
        </div>
      ), document.body)}

      <Footer />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT PAGE (PDP)
// ─────────────────────────────────────────────────────────────────────────────

function ProductPage({ params }: { params?: Record<string, string> }) {
  const { navigate, addToCart, closeMiniCart, toggleWishlist, wishlist, user, authReady, products, catalogSource, sharedTransitionProductId } = useApp();
  const showCatalogLoading = useDelayedLoading(catalogSource === "loading");
  const sharedTransitionImageRef = useRef<HTMLImageElement>(null);
  const matchingProduct = products.find((p) => p.id === params?.id);
  const productId = matchingProduct?.id;
  const initialSize = matchingProduct?.sizes?.[1]?.label ?? matchingProduct?.sizes?.[0]?.label;
  const [selectedSize, setSelectedSize] = useState<string | undefined>(undefined);
  const [colorIdx, setColorIdx] = useState(0);
  const [imgIdx, setImgIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState("description");
  const [shareMessage, setShareMessage] = useState("");
  const [productReviews, setProductReviews] = useState<CustomerReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState("");
  useLayoutEffect(() => {
    const image = sharedTransitionImageRef.current;
    if (!image || sharedTransitionProductId !== productId) return;
    image.style.setProperty("view-transition-name", "storefront-product-image");
    return () => image.style.removeProperty("view-transition-name");
  }, [productId, sharedTransitionProductId]);
  useEffect(() => {
    setSelectedSize(initialSize);
  }, [productId, initialSize]);
  useEffect(() => {
    if (!productId) {
      setProductReviews([]);
      setReviewsLoading(false);
      setReviewsError("");
      return;
    }
    let active = true;
    setReviewsLoading(true);
    setReviewsError("");
    apiFetch(`/api/reviews?product=${encodeURIComponent(productId)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Reviews are unavailable.");
        return result as { reviews: CustomerReview[] };
      })
      .then((result) => { if (active) { setProductReviews(result.reviews); setReviewsError(""); } })
      .catch((error: unknown) => { if (active) setReviewsError(error instanceof Error ? error.message : "Reviews are unavailable."); })
      .finally(() => { if (active) setReviewsLoading(false); });
    return () => { active = false; };
  }, [productId]);
  if (catalogSource === "loading") {
    return showCatalogLoading ? <ProductPageLoadingSkeleton /> : <div aria-hidden="true" className="min-h-[60vh]" />;
  }
  if (!matchingProduct) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center px-6 text-center">
        <h1 className="mb-3 text-3xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Product not found</h1>
        <p className="mb-7 text-sm text-[#8A8377]">We couldn’t find that piece in the collection.</p>
        <button onClick={() => navigate("listing")} className="bg-[#1A1815] px-6 py-3 text-[11px] font-medium uppercase tracking-widest text-white hover:bg-[#2E2A24]">
          Browse the collection
        </button>
      </section>
    );
  }
  const product = matchingProduct;
  const selectedDimensions = (selectedSize && product.sizeDimensions?.[selectedSize]) || product.dimensions;
  const dimensionRows = typeof selectedDimensions === "string" && selectedDimensions
    ? [["Dimensions", selectedDimensions]]
    : selectedDimensions && Object.keys(selectedDimensions).length
    ? Object.entries(selectedDimensions).filter(([, value]) => value).map(([key, value]) => [key === "top" ? "Top" : key.charAt(0).toUpperCase() + key.slice(1), value as string])
    : product.category === "Mirrors"
    ? [["Width", "60 cm"], ["Depth", "4 cm"], ["Height", "90 cm"], ["Frame", "Brushed finish"], ["Weight", "6.5 kg"]]
    : product.category === "Tables"
      ? [["Width", "55 cm"], ["Depth", "45 cm"], ["Height", "52 cm"], ["Top", "Solid surface"], ["Weight", "8 kg"]]
      : product.category === "Shades"
        ? [["Diameter", "30 cm"], ["Height", "22 cm"], ["Fitter", "Standard ring"], ["Fabric", "Linen or cotton"], ["Weight", "0.5 kg"]]
        : [["Width", "28 cm"], ["Depth", "28 cm"], ["Height", "46 cm"], ["Shade", "26 cm diameter"], ["Weight", "2.8 kg"]];
  const materialRows = product.materials?.length || (product.materialDetails && Object.values(product.materialDetails).some(Boolean))
    ? [["Materials", product.materials?.join(", ")], ["Finish", product.materialDetails?.finish || "Hand-finished surface"], ["Assembly", product.materialDetails?.assembly || (product.category === "Tables" ? "Simple home assembly" : "")], ["Care", product.materialDetails?.care || "Wipe with a soft dry cloth"], ["Warranty", product.materialDetails?.warranty || "1-year quality cover"]].filter((row): row is [string, string] => Boolean(row[1]))
    : product.category === "Mirrors"
    ? [["Mirror", "Clear polished glass"], ["Frame", "Brass or solid wood"], ["Mounting", "Wall-ready fittings"], ["Care", "Clean with a soft cloth"], ["Warranty", "1-year quality cover"]]
    : product.category === "Tables"
      ? [["Materials", "Solid wood, marble, or metal"], ["Finish", "Hand-finished surface"], ["Assembly", "Simple home assembly"], ["Care", "Wipe with a soft dry cloth"], ["Warranty", "1-year quality cover"]]
      : product.category === "Shades"
        ? [["Fabric", "Linen, cotton, or velvet"], ["Lining", "Softly diffusing"], ["Fitter", "Standard lamp fitting"], ["Care", "Dust with a soft brush"], ["Warranty", "1-year quality cover"]]
        : [["Materials", "Glass, brass, ceramic, and linen"], ["Finish", "Hand-finished surface"], ["Light", "Warm ambient glow"], ["Care", "Dust with a soft dry cloth"], ["Warranty", "1-year quality cover"]];

  const galleryImages = product.gallery?.length ? product.gallery : [product.images.silo, product.images.lifestyle, product.images.silo, product.images.lifestyle];
  const selectedColorImage = product.swatches[colorIdx]?.imageUrl;
  const mockImages = selectedColorImage
    ? [selectedColorImage, ...galleryImages.filter((image) => image !== selectedColorImage)]
    : galleryImages;
  const basePrice = product.salePrice ?? product.basePrice;
  const currentPrice = resolvePrice(product, selectedSize);
  const totalPrice = currentPrice;
  const isWished = wishlist.includes(product.id);

  const selectedOptions = {
    size: selectedSize,
    color: product.swatches[colorIdx]?.label,
    quantity,
    price: totalPrice,
  };
  const addSelectedToCart = () => addToCart(product, selectedOptions);
  const buySelectedNow = () => {
    addToCart(product, selectedOptions);
    closeMiniCart();
    navigate("checkout");
  };
  const shareProduct = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text: product.description, url });
        setShareMessage("Product shared");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMessage("Product link copied");
    } catch {
      setShareMessage("Sharing is unavailable in this browser");
    }
  };

  const breakdown: { label: string; value: number; prefix?: string }[] = [
    { label: `${product.name} (base)`, value: basePrice },
  ];
  if (selectedSize && product.sizes) {
    const s = product.sizes.find((x) => x.label === selectedSize);
    if (s && s.delta !== 0) breakdown.push({ label: `${selectedSize} size`, value: s.delta, prefix: "+" });
  }

  return (
    <div>
      <div className="max-w-[1800px] mx-auto px-8 py-4">
        <div className="flex items-center gap-2 text-[11px] text-[#8A8377]">
          {[
            { label: "Home", action: () => navigate("home") },
            { label: product.category, action: () => navigate("listing", { category: product.category.toLowerCase().replace(/ /g, "-") }) },
            { label: product.subcategory, action: () => navigate("listing", { category: product.category.toLowerCase().replace(/ /g, "-") }) },
          ].flatMap(({ label, action }, i) => [
            ...(i > 0 ? [<span key={`sep-${i}`}>/</span>] : []),
            <button key={label} onClick={action} className="hover:text-[#1A1815] transition-colors">{label}</button>,
          ])}
          <span>/</span>
          <span className="text-[#4A463F]">{product.name}</span>
        </div>
      </div>

      <div className="max-w-[1800px] mx-auto px-8 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-14 lg:gap-20">

          {/* Gallery */}
          <div className="lg:sticky lg:top-[88px] self-start">
            <div
              className="relative rounded-lg overflow-hidden bg-[#FFFFFF] mb-4"
              style={{ aspectRatio: "4/5" }}
            >
              <img ref={sharedTransitionImageRef} src={mockImages[imgIdx]} srcSet={productImageSrcSet(product, mockImages[imgIdx])} sizes="(max-width: 1024px) 100vw, 50vw" alt={product.name} className="h-full w-full scale-[1.08] object-cover transition-opacity duration-300" />
              {imgIdx > 0 && (
                <button
                  onClick={() => setImgIdx((i) => i - 1)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-white/85 backdrop-blur-sm rounded-full flex items-center justify-center hover:bg-white transition-colors"
                >
                  <ChevronLeft size={16} className="text-[#1A1815]" />
                </button>
              )}
              {imgIdx < mockImages.length - 1 && (
                <button
                  onClick={() => setImgIdx((i) => i + 1)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-white/85 backdrop-blur-sm rounded-full flex items-center justify-center hover:bg-white transition-colors"
                >
                  <ChevronRight size={16} className="text-[#1A1815]" />
                </button>
              )}
              <div className="absolute bottom-3 right-3 bg-black/30 text-white text-[10px] px-2.5 py-1 rounded-full backdrop-blur-sm">
                {imgIdx + 1}/{mockImages.length}
              </div>
            </div>
            <div className="flex gap-3">
              {mockImages.map((img, i) => (
                <button
                  key={i}
                  onClick={() => setImgIdx(i)}
                  className="overflow-hidden rounded-lg transition-all duration-200"
                  style={{
                    width: 68, height: 80,
                    opacity: imgIdx === i ? 1 : 0.45,
                    outline: imgIdx === i ? "2px solid #1A1815" : "2px solid transparent",
                    outlineOffset: 2,
                  }}
                >
                  <img src={img} srcSet={productImageSrcSet(product, img)} sizes="68px" alt="" loading="lazy" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Config */}
          <div>
            {/* Badges */}
            <div className="flex flex-wrap gap-2 mb-5">
              {product.badge && <BadgeTag type={product.badge} />}
              {product.orderType === "made-to-order" && (
                <span className="text-[10px] font-medium tracking-widest uppercase bg-[#F1E6CF] text-[#B07C2E] px-2 py-1 rounded-[4px]">
                  IN PRODUCTION · {(product.leadTime ?? "6-wk").toUpperCase()} LEAD
                </span>
              )}
            </div>

            <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-2">{product.subcategory}</p>
            <h1
              className="text-[32px] md:text-[38px] font-light text-[#1A1815] mb-3 leading-tight"
              style={{ fontFamily: "'Fraunces', serif", letterSpacing: "-0.01em" }}
            >
              {product.name}
            </h1>

            {productReviews.length > 0 && (
              <div className="flex items-center gap-2 mb-5">
                <Stars value={productReviews.reduce((sum, review) => sum + review.rating, 0) / productReviews.length} />
                <span className="text-[12px] text-[#8A8377]">{(productReviews.reduce((sum, review) => sum + review.rating, 0) / productReviews.length).toFixed(1)} ({productReviews.length} reviews)</span>
              </div>
            )}

            <p className="mb-5 flex items-center gap-2 text-xs text-[#4A463F]">
              <span className="h-2 w-2 rounded-full bg-[#6F7D5E]" />
              {product.orderType === "in-stock" ? "Available to order" : `Made to order${product.leadTime ? ` · ${product.leadTime} lead time` : ""}`}
            </p>
            {dimensionRows.length > 0 && <p className="-mt-3 mb-5 text-xs text-[#8A8377]">Dimensions{selectedSize ? ` (${selectedSize})` : ""}: {dimensionRows.map(([key, value]) => `${key} ${value}`).join(" · ")}</p>}

            <div className="h-px bg-[#DBD5C7] mb-6" />

            {/* Size */}
            {product.sizes && (
              <div className="mb-6">
                <p className="text-[10px] font-medium tracking-widest uppercase text-[#4A463F] mb-3">Size</p>
                <div className="grid grid-cols-2 gap-2">
                  {product.sizes.map((sz) => (
                    <button
                      key={sz.label}
                      onClick={() => setSelectedSize(sz.label)}
                      className="px-4 py-3 rounded-[4px] border text-left transition-all duration-150"
                      style={{
                        borderColor: selectedSize === sz.label ? "#1A1815" : "#DBD5C7",
                        backgroundColor: selectedSize === sz.label ? "#FFFFFF" : "transparent",
                      }}
                    >
                      <p className="text-[12px] font-semibold text-[#1A1815]">{sz.label}</p>
                      <p className="text-[11px] text-[#8A8377]">
                        {sz.delta === 0
                          ? `From ${formatPrice(basePrice)}`
                          : sz.delta > 0
                          ? `+${formatPrice(sz.delta)}`
                          : formatPrice(basePrice + sz.delta)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Colour */}
            {product.swatches.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[10px] font-medium tracking-widest uppercase text-[#4A463F]">Colour</p>
                  <p className="text-[12px] text-[#4A463F]">{product.swatches[colorIdx].label}</p>
                </div>
                <div className="flex gap-2.5">
                  {product.swatches.map((sw, i) => (
                    <button
                      key={sw.label}
                      onClick={() => { setColorIdx(i); setImgIdx(0); }}
                      aria-label={`Colour: ${sw.label}`}
                      className="rounded-full border-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D]"
                      style={{
                        width: 26, height: 26, backgroundColor: sw.color,
                        borderColor: colorIdx === i ? "#1A1815" : "#DBD5C7",
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="h-px bg-[#DBD5C7] mb-6" />

            {/* Price + breakdown */}
            <div className="mb-6">
              <div className="flex items-baseline gap-3 mb-4">
                <span
                  className="text-[34px] font-light text-[#1A1815]"
                  style={{ fontFamily: "'Fraunces', serif", fontVariantNumeric: "tabular-nums" }}
                >
                  {formatPrice(totalPrice)}
                </span>
                {product.orderType === "made-to-order" && (
                  <span className="text-[12px] text-[#8A8377]">{product.leadTime} lead · free delivery</span>
                )}
              </div>

              {breakdown.length > 1 && (
                <div className="bg-[#FFFFFF] border border-[#DBD5C7] rounded-[4px] p-4 space-y-2.5">
                  {breakdown.map((line, i) => (
                    <div key={i} className="flex items-center justify-between text-[11px]" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
                      <span className="text-[#4A463F]">{line.label}</span>
                      <span className="text-[#1A1815]">{line.prefix}{formatPrice(line.value)}</span>
                    </div>
                  ))}
                  <div className="h-px bg-[#DBD5C7]" />
                  <div className="flex items-center justify-between text-[11px] font-semibold" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
                    <span className="text-[#1A1815]">Total</span>
                    <span className="text-[#1A1815]">{formatPrice(totalPrice)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Quantity and purchase actions */}
            <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_48px] sm:gap-3">
              <div className="col-start-1 row-start-1 flex h-12 w-fit items-center rounded border border-[#DBD5C7] bg-white" role="group" aria-label="Quantity">
                <button type="button" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))} className="flex h-full w-9 items-center justify-center text-[#4A463F] transition-colors hover:text-[#A67C3D] disabled:cursor-not-allowed disabled:opacity-40"><Minus size={14} /></button>
                <span aria-live="polite" className="min-w-7 text-center text-sm tabular-nums text-[#1A1815]">{quantity}</span>
                <button type="button" aria-label="Increase quantity" disabled={quantity >= 99} onClick={() => setQuantity((value) => Math.min(99, value + 1))} className="flex h-full w-9 items-center justify-center text-[#4A463F] transition-colors hover:text-[#A67C3D] disabled:cursor-not-allowed disabled:opacity-40"><Plus size={14} /></button>
              </div>
              <button type="button" onClick={addSelectedToCart} className="col-span-2 row-start-2 min-h-12 rounded bg-[#1A1815] px-3 text-[10px] font-medium uppercase tracking-wider text-[#FFFFFF] transition-colors hover:bg-[#2E2A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D] sm:col-span-1 sm:row-auto sm:text-[11px]">
                Add to cart
              </button>
              <button type="button" onClick={buySelectedNow} className="col-span-2 row-start-3 min-h-12 rounded border border-[#1A1815] bg-white px-3 text-[10px] font-medium uppercase tracking-wider text-[#1A1815] transition-colors hover:bg-[#F1E6CF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D] sm:col-span-1 sm:row-auto sm:text-[11px]">
                Buy now
              </button>
              <button type="button" onClick={() => toggleWishlist(product.id)} aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"} aria-pressed={isWished} className="col-start-2 row-start-1 flex h-12 w-12 justify-self-end items-center justify-center rounded-full border border-[#DBD5C7] text-[#4A463F] transition-colors hover:border-[#B9B1A0] hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D] sm:col-auto sm:row-auto">
                <Heart size={18} strokeWidth={1.5} className={isWished ? "fill-[#B4593F] text-[#B4593F]" : ""} />
              </button>
            </div>

            <div className="mb-5 flex flex-wrap items-center gap-3 border-b border-[#DBD5C7] pb-5">
              <button type="button" onClick={shareProduct} className="inline-flex items-center gap-2 text-xs font-medium text-[#6B6257] transition-colors hover:text-[#A67C3D] focus-visible:outline-none focus-visible:underline"><Share2 size={14} /> Share product</button>
              <span aria-live="polite" className="text-xs text-[#6F7D5E]">{shareMessage}</span>
            </div>

            <details className="group mb-5 border-b border-[#DBD5C7] pb-4">
              <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-sm font-medium text-[#4A463F]">Details <span className="text-lg font-light transition-transform group-open:rotate-45">+</span></summary>
              <div className="space-y-3 pt-4 text-[13px] leading-relaxed text-[#6B6257]">
                <p>{product.description}</p>
                <p><span className="font-medium text-[#4A463F]">Category:</span> {product.category} · {product.subcategory}</p>
                <p><span className="font-medium text-[#4A463F]">Availability:</span> {product.orderType === "in-stock" ? "Available to order" : `Made to order${product.leadTime ? ` · ${product.leadTime} lead time` : ""}`}</p>
              </div>
            </details>

            {/* Assurances */}
            <div className="grid grid-cols-2 gap-2 mb-5">
              {["30-day returns", "1-year warranty", "Free delivery", "Easy setup"].map((a) => (
                <div key={a} className="flex items-center gap-2 text-[11px] text-[#4A463F]">
                  <Check size={11} className="text-[#6F7D5E] shrink-0" />
                  {a}
                </div>
              ))}
            </div>

            <p className="text-[12px] text-[#8A8377]">
              Looking for another finish or shade?{" "}
              <button className="text-[#A67C3D] hover:text-[#6B4B32] transition-colors underline underline-offset-2">
                Ask about available options →
              </button>
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-20 border-t border-[#DBD5C7] pt-12">
          <div className="flex gap-8 border-b border-[#DBD5C7] mb-8 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
            {["description", "dimensions", "materials", "shipping"].map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className="text-[10px] font-medium tracking-widest uppercase pb-4 border-b-2 transition-all duration-200 capitalize shrink-0"
                style={{
                  borderColor: tab === t ? "#A67C3D" : "transparent",
                  color: tab === t ? "#1A1815" : "#8A8377",
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="max-w-2xl">
            {tab === "description" && (
              <div className="space-y-4">
                <p className="text-[15px] text-[#4A463F] leading-relaxed">{product.description}</p>
                <p className="text-[15px] text-[#4A463F] leading-relaxed">
                  Thoughtful proportions, durable finishes, and carefully selected glass, metal, linen, and wood give each piece its distinctive character.
                </p>
              </div>
            )}
            {tab === "dimensions" && (
              <div>
                {dimensionRows.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-3.5 border-b border-[#DBD5C7]">
                    <span className="text-[12px] text-[#8A8377] font-medium">{k}</span>
                    <span className="text-[13px] text-[#1A1815]" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>{v}</span>
                  </div>
                ))}
              </div>
            )}
            {tab === "materials" && (
              <div>
                {materialRows.map(([k, v]) => (
                  <div key={k} className="py-3.5 border-b border-[#DBD5C7]">
                    <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-1">{k}</p>
                    <p className="text-[13px] text-[#4A463F]">{v}</p>
                  </div>
                ))}
              </div>
            )}
            {tab === "shipping" && (
              <div className="space-y-5">
                <p className="text-[14px] text-[#4A463F] leading-relaxed">
                  Complimentary standard delivery on orders over ৳15,000. Lamps and mirrors are packed carefully for a safe arrival.
                </p>
                <p className="text-[14px] text-[#4A463F] leading-relaxed">
                  In-stock pieces usually dispatch within 2–4 business days. Returns are accepted within 30 days of delivery.
                </p>
                {product.orderType === "made-to-order" && (
                  <div className="bg-[#F1E6CF] rounded-[4px] p-4">
                    <p className="text-[12px] font-semibold text-[#B07C2E] mb-1">Ready to ship · {product.leadTime} lead time</p>
                    <p className="text-[12px] text-[#8A6020]">Pay 30% now, balance on delivery confirmation.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <CustomerReviews
          product={product}
          reviews={productReviews}
          loading={reviewsLoading}
          error={reviewsError}
          user={user}
          authReady={authReady}
          navigate={navigate}
        />

        {/* Related */}
        <div className="mt-20">
          <h2
            className="text-[26px] font-light text-[#1A1815] mb-10"
            style={{ fontFamily: "'Fraunces', serif", letterSpacing: "-0.01em" }}
          >
            You may also like
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-10">
            {[...products.filter((p) => p.id !== product.id && p.category === product.category), ...products.filter((p) => p.id !== product.id && p.category !== product.category)]
              .slice(0, 4)
              .map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
          </div>
        </div>
      </div>

      <PreFooterCTA />
      <Footer />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CHECKOUT PAGE
// ─────────────────────────────────────────────────────────────────────────────

function CheckoutPage() {
  const { cart, cartSubtotal, navigate, clearCart, user, authReady } = useApp();
  const [done, setDone] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountBdt: number } | null>(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [rewardInfo, setRewardInfo] = useState<{ pointsBalance: number; settings: { enabled: boolean; redemptionPoints: number; redemptionValueBdt: number } } | null>(null);
  const [redeemRewards, setRedeemRewards] = useState(false);
  const [confirmedTotal, setConfirmedTotal] = useState<number | null>(null);
  const [deliveryMethod, setDeliveryMethod] = useState<"standard" | "express">("standard");
  const [details, setDetails] = useState({ name: "", email: "", address: "", city: "", postalCode: "", phone: "" });
  const [orderId, setOrderId] = useState("");
  useEffect(() => {
    if (!authReady || !user) return;
    setDetails((current) => ({
      ...current,
      name: current.name || (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : ""),
      email: current.email || user.email || "",
      phone: current.phone || user.phone || "",
    }));
  }, [authReady, user?.id]);
  useEffect(() => {
    if (!authReady || !user) { setRewardInfo(null); setRedeemRewards(false); return; }
    let active = true;
    apiFetch("/api/customer/rewards", { cache: "no-store" }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("Reward balance could not be loaded.");
      if (active) setRewardInfo(result);
    }).catch(() => { if (active) setRewardInfo(null); });
    return () => { active = false; };
  }, [authReady, user?.id]);
  useEffect(() => {
    setAppliedCoupon(null);
    setCouponMessage("");
  }, [cartSubtotal]);
  // Prices in this storefront are stored in paisa and formatted as taka.
  const deliveryFee = deliveryMethod === "express" ? 150000 : 0;
  const couponDiscountPaisa = appliedCoupon ? Math.min(cartSubtotal, Math.round(appliedCoupon.discountBdt * 100)) : 0;
  const rewardUnitPoints = rewardInfo?.settings.redemptionPoints ?? 0;
  const rewardUnitValuePaisa = Math.round((rewardInfo?.settings.redemptionValueBdt ?? 0) * 100);
  const rewardUnitsAvailable = rewardUnitPoints > 0 ? Math.floor((rewardInfo?.pointsBalance ?? 0) / rewardUnitPoints) : 0;
  const rewardUnitsBySubtotal = rewardUnitValuePaisa > 0 ? Math.floor(Math.max(0, cartSubtotal - couponDiscountPaisa) / rewardUnitValuePaisa) : 0;
  const rewardPointsPreview = redeemRewards && rewardInfo?.settings.enabled ? Math.min(rewardUnitsAvailable, rewardUnitsBySubtotal) * rewardUnitPoints : 0;
  const rewardDiscountPaisa = rewardPointsPreview && rewardUnitPoints ? (rewardPointsPreview / rewardUnitPoints) * rewardUnitValuePaisa : 0;
  const orderTotal = Math.max(0, cartSubtotal + deliveryFee - couponDiscountPaisa - rewardDiscountPaisa);
  const updateDetail = (field: keyof typeof details, value: string) => setDetails((current) => ({ ...current, [field]: value }));
  const inputClass = "w-full rounded border border-[#DBD5C7] bg-white px-4 py-3 text-sm text-[#1A1815] placeholder:text-[#9A9388] transition-colors focus:border-[#A67C3D] focus:outline-none focus:ring-2 focus:ring-[#A67C3D]/15";
  const sectionTitle = "mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#4A463F]";
  const choiceClass = (selected: boolean) => `flex w-full cursor-pointer items-start gap-3 rounded border p-4 transition-colors ${selected ? "border-[#A67C3D] bg-[#FFFFFF]" : "border-[#DBD5C7] bg-white hover:border-[#B9AD98]"}`;
  const applyCoupon = async () => {
    if (!couponCode.trim() || validatingCoupon) return;
    setValidatingCoupon(true);
    setCouponMessage("");
    setCheckoutError("");
    try {
      const response = await apiFetch("/api/coupons/validate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponCode, subtotalBdt: cartSubtotal / 100 }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "That coupon could not be applied.");
      setAppliedCoupon({ code: String(result.code), discountBdt: Number(result.discountBdt) || 0 });
      setCouponCode(String(result.code));
      setCouponMessage("Coupon applied. The server will recheck it when you place the order.");
    } catch (error) {
      setAppliedCoupon(null);
      setCouponMessage(error instanceof Error ? error.message : "That coupon could not be applied.");
    } finally { setValidatingCoupon(false); }
  };

  const placeOrder = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (placingOrder) return;
    setPlacingOrder(true);
    setCheckoutError("");
    try {
      const response = await apiFetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          customer: { name: details.name, email: details.email, phone: details.phone },
          shipping: { address: details.address, city: details.city, postalCode: details.postalCode },
          deliveryMethod,
          paymentMethod: "cod",
          couponCode: appliedCoupon?.code ?? null,
          redeemRewards,
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            options: { size: item.selectedSize ?? null, color: item.selectedColor ?? null, fabric: item.selectedFabric ?? null, legFinish: item.selectedLegFinish ?? null },
          })),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Your order could not be saved. Please try again.");
      if (typeof result.orderNumber !== "string" || !result.orderNumber) throw new Error("The server did not return an order confirmation. Please contact the store before retrying.");
      setOrderId(result.orderNumber);
      setConfirmedTotal(Number.isFinite(Number(result.total)) ? Math.round(Number(result.total) * 100) : orderTotal);
      clearCart();
      setDone(true);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : "Your order could not be saved. Please try again.");
    } finally {
      setPlacingOrder(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center px-8 text-center">
        <div className="max-w-md">
          <div className="w-16 h-16 bg-[#E7EADD] rounded-full flex items-center justify-center mx-auto mb-6"><Check size={26} className="text-[#6F7D5E]" /></div>
          <h1 className="text-[30px] font-light text-[#1A1815] mb-3" style={{ fontFamily: "'Fraunces', serif" }}>Order received</h1>
          <p className="text-[13px] text-[#8A8377] mb-2" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>{orderId}</p>
          <p className="text-[14px] text-[#4A463F] mb-8 leading-relaxed">Thank you{details.name ? `, ${details.name}` : ""}. Your order has been saved for {details.email}.</p>
          <p className="mb-7 text-xs leading-5 text-[#8A8377]">Order total: {formatPrice(confirmedTotal ?? orderTotal)}. Your order is pending confirmation. Payment is due on delivery.</p>
          <button type="button" onClick={() => navigate("home")} className="inline-flex items-center gap-2 bg-[#1A1815] text-[#FFFFFF] text-[11px] font-medium tracking-widest uppercase px-7 py-3.5 rounded-[4px] hover:bg-[#2E2A24] transition-colors">Continue shopping</button>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return <section className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-6 py-16 text-center"><p className="text-sm text-[#8A8377]">Checking your account…</p></section>;
  }

  if (cart.length === 0) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-6 py-16 text-center">
        <ShoppingBag size={34} strokeWidth={1} className="mb-5 text-[#B9B1A0]" />
        <h1 className="mb-3 text-3xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Your bag is empty</h1>
        <p className="mb-7 text-sm text-[#8A8377]">Add something lovely for your home before checking out.</p>
        <button type="button" onClick={() => navigate("listing")} className="bg-[#1A1815] px-6 py-3 text-[11px] font-medium uppercase tracking-widest text-white transition-colors hover:bg-[#2E2A24]">Explore the collection</button>
      </section>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFFFFF]">
      <div className="mx-auto max-w-[1240px] px-5 py-9 sm:px-8 sm:py-12 lg:px-10">
        <div className="mb-8 border-b border-[#DBD5C7] pb-6 sm:mb-10 sm:pb-8">
          <button type="button" onClick={() => navigate("cart")} className="mb-4 inline-flex items-center gap-2 text-xs text-[#766F65] transition-colors hover:text-[#A67C3D]"><ArrowLeft size={14} /> Back to bag</button>
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-[#A67C3D]">Almost home</p>
          <h1 className="text-4xl font-light text-[#1A1815] sm:text-5xl" style={{ fontFamily: "'Fraunces', serif" }}>Checkout</h1>
        </div>

        <form onSubmit={placeOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
          <div className="space-y-8 sm:space-y-10">
            <section className="border-b border-[#DBD5C7] pb-8 sm:pb-10" aria-labelledby="checkout-contact-heading">
              <h2 id="checkout-contact-heading" className={sectionTitle}>1. Contact</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="sm:col-span-2"><span className="sr-only">Email address</span><input required autoComplete="email" type="email" value={details.email} onChange={(event) => updateDetail("email", event.target.value)} placeholder="Email address" className={inputClass} /></label>
                <label className="sm:col-span-2"><span className="sr-only">Full name</span><input required autoComplete="name" value={details.name} onChange={(event) => updateDetail("name", event.target.value)} placeholder="Full name" className={inputClass} /></label>
                <label className="sm:col-span-2"><span className="sr-only">Phone number</span><input required autoComplete="tel" type="tel" inputMode="tel" value={details.phone} onChange={(event) => updateDetail("phone", event.target.value)} placeholder="Phone number (e.g. +880 1XXX-XXXXXX)" className={inputClass} /></label>
              </div>
            </section>

            <section className="border-b border-[#DBD5C7] pb-8 sm:pb-10" aria-labelledby="checkout-address-heading">
              <h2 id="checkout-address-heading" className={sectionTitle}>2. Delivery address</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="sm:col-span-2"><span className="sr-only">Street address</span><input required autoComplete="street-address" value={details.address} onChange={(event) => updateDetail("address", event.target.value)} placeholder="House, road, area" className={inputClass} /></label>
                <label><span className="sr-only">City</span><input required autoComplete="address-level2" value={details.city} onChange={(event) => updateDetail("city", event.target.value)} placeholder="City" className={inputClass} /></label>
                <label><span className="sr-only">Postal code</span><input required autoComplete="postal-code" inputMode="numeric" value={details.postalCode} onChange={(event) => updateDetail("postalCode", event.target.value)} placeholder="Postal code" className={inputClass} /></label>
                <div className="sm:col-span-2 rounded border border-[#DBD5C7] bg-white px-4 py-3 text-sm text-[#68635B]">Country <span className="float-right font-medium text-[#1A1815]">Bangladesh</span></div>
              </div>
            </section>

            <fieldset className="border-b border-[#DBD5C7] pb-8 sm:pb-10">
              <legend className={sectionTitle}>3. Delivery method</legend>
              <div className="space-y-2.5">
                {([
                  { id: "standard", title: "Standard delivery", detail: "5–10 business days", fee: "Free" },
                  { id: "express", title: "Express delivery", detail: "2–4 business days", fee: formatPrice(150000) },
                ] as const).map((option) => {
                  const selected = deliveryMethod === option.id;
                  return <label key={option.id} className={choiceClass(selected)}>
                    <input className="mt-1 accent-[#A67C3D]" type="radio" name="delivery" value={option.id} checked={selected} onChange={() => setDeliveryMethod(option.id)} />
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-4">
                      <span><span className="block text-sm font-medium text-[#1A1815]">{option.title}</span><span className="mt-1 block text-xs text-[#8A8377]">{option.detail}</span></span>
                      <span className="shrink-0 text-sm font-medium text-[#4A463F]">{option.fee}</span>
                    </span>
                  </label>;
                })}
              </div>
            </fieldset>

            <section className="border-b border-[#DBD5C7] pb-8 sm:pb-10" aria-labelledby="checkout-discounts-heading">
              <h2 id="checkout-discounts-heading" className={sectionTitle}>5. Discounts and rewards</h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="flex-1"><span className="sr-only">Coupon code</span><input value={couponCode} onChange={(event) => { setCouponCode(event.target.value.toUpperCase()); setAppliedCoupon(null); setCouponMessage(""); }} placeholder="Coupon code" autoComplete="off" className={inputClass} /></label>
                <button type="button" onClick={() => void applyCoupon()} disabled={validatingCoupon || !couponCode.trim()} className="min-h-10 rounded border border-[#DBD5C7] px-5 text-[10px] font-semibold uppercase tracking-widest text-[#4A463F] hover:bg-white disabled:cursor-not-allowed disabled:opacity-50">{validatingCoupon ? "Checking..." : appliedCoupon ? "Apply again" : "Apply coupon"}</button>
              </div>
              {couponMessage && <p role="status" className={`mt-2 text-xs ${appliedCoupon ? "text-[#587052]" : "text-[#8f493b]"}`}>{couponMessage}</p>}
              {authReady && user && rewardInfo?.settings.enabled && rewardInfo.pointsBalance > 0 && <label className="mt-4 flex cursor-pointer items-start gap-3 rounded border border-[#DBD5C7] bg-white p-4 text-xs text-[#4A463F]">
                <input type="checkbox" checked={redeemRewards} onChange={(event) => setRedeemRewards(event.target.checked)} className="mt-0.5 accent-[#A67C3D]" />
                <span>Use my {rewardInfo.pointsBalance.toLocaleString()} available points{rewardPointsPreview > 0 ? ` for ${formatPrice(rewardDiscountPaisa)} off` : ""}. Points are rechecked atomically when the order is placed.</span>
              </label>}
              {!user && <p className="mt-3 text-xs text-[#8A8377]">Sign in to use Cloud Rewards points.</p>}
            </section>

            <fieldset>
              <legend className={sectionTitle}>6. Payment</legend>
              <label className={`${choiceClass(true)} items-center p-3`}>
                <input className="accent-[#A67C3D]" type="radio" name="payment" value="cod" checked readOnly />
                <span className="text-xs font-medium text-[#1A1815]">Cash on delivery</span>
              </label>
              <p className="mt-3 text-xs leading-5 text-[#8A8377]">Pay in cash when your order arrives.</p>
            </fieldset>

            {checkoutError && <p role="alert" className="rounded border border-[#d7aaa0] bg-[#fff5f0] px-3 py-2 text-xs leading-5 text-[#8f493b]">{checkoutError}</p>}
            <button type="submit" disabled={placingOrder} className="flex w-full items-center justify-center gap-2 rounded bg-[#1A1815] px-6 py-4 text-[11px] font-medium uppercase tracking-[0.15em] text-white transition-colors hover:bg-[#332D24] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A67C3D] focus-visible:ring-offset-2">{placingOrder ? "Placing order…" : "Place order"} <span aria-hidden="true">—</span> {formatPrice(orderTotal)} <ArrowRight size={14} /></button>
          </div>

          <aside className="h-fit rounded-lg border border-[#DBD5C7] bg-white p-5 shadow-[0_12px_36px_rgba(70,54,29,0.06)] sm:p-6 lg:sticky lg:top-28" aria-labelledby="checkout-summary-heading">
            <h2 id="checkout-summary-heading" className="mb-5 text-sm font-semibold text-[#1A1815]">Order summary <span className="font-normal text-[#8A8377]">({cart.length} {cart.length === 1 ? "item" : "items"})</span></h2>
            <div className="mb-5 max-h-[360px] space-y-4 overflow-y-auto pr-1">
              {cart.map((item) => (
                <div key={item.id} className="flex gap-3">
                  <div className="relative h-[68px] w-[60px] shrink-0 overflow-visible"><div className="h-full w-full overflow-hidden rounded border border-[#FFFFFF] bg-[#FFFFFF]"><img src={item.product.images.silo} srcSet={item.product.images.siloSrcSet} sizes="60px" alt={item.product.name} onError={handleImgError} loading="lazy" className="h-full w-full object-cover" /></div><span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1A1815] px-1 text-[10px] text-white">{item.quantity}</span></div>
                  <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                    <div className="min-w-0"><p className="text-xs font-medium leading-snug text-[#1A1815]">{item.product.name}</p>{(item.selectedColor || item.selectedSize || item.selectedFabric || item.selectedLegFinish) && <p className="mt-1 text-[11px] text-[#8A8377]">{[item.selectedSize, item.selectedColor, item.selectedFabric, item.selectedLegFinish].filter(Boolean).join(" · ")}</p>}</div>
                    <p className="shrink-0 text-xs font-medium text-[#1A1815]">{formatPrice(item.price * item.quantity)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3 border-t border-[#DBD5C7] pt-4">
              <div className="flex justify-between text-sm text-[#68635B]"><span>Subtotal</span><span className="font-medium text-[#1A1815]">{formatPrice(cartSubtotal)}</span></div>
              {couponDiscountPaisa > 0 && appliedCoupon && <div className="flex justify-between text-sm text-[#587052]"><span>Coupon ({appliedCoupon.code})</span><span>−{formatPrice(couponDiscountPaisa)}</span></div>}
              {rewardDiscountPaisa > 0 && <div className="flex justify-between text-sm text-[#587052]"><span>Reward points ({rewardPointsPreview.toLocaleString()})</span><span>−{formatPrice(rewardDiscountPaisa)}</span></div>}
              <div className="flex justify-between text-sm text-[#68635B]"><span>{deliveryMethod === "express" ? "Express delivery" : "Standard delivery"}</span><span className="font-medium text-[#1A1815]">{deliveryFee ? formatPrice(deliveryFee) : "Free"}</span></div>
              <div className="flex justify-between border-t border-[#DBD5C7] pt-3 text-base font-semibold text-[#1A1815]"><span>Total</span><span>{formatPrice(orderTotal)}</span></div>
            </div>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#8A8377]"><Truck size={13} /> {deliveryMethod === "express" ? "Express delivery · 2–4 business days" : "Standard delivery · 5–10 business days"}</p>
          </aside>
        </form>
      </div>
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────
// CUSTOM PRODUCT REQUEST
// -----------------------------------------------------------------------------
type RequestValues = Record<string, string>;
type RequestControlProps = {
  label: string;
  name: string;
  value: string;
  onChange: (name: string, value: string) => void;
  options?: string[];
  placeholder?: string;
  type?: string;
  min?: string;
  error?: string;
};

function RequestControl({ label, name, value, onChange, options, placeholder, type = "text", min, error }: RequestControlProps) {
  const controlClass = `w-full rounded-md border bg-white px-3.5 py-3 text-sm text-[#1A1815] outline-none transition focus:border-[#A67C3D] focus:ring-2 focus:ring-[#A67C3D]/15 ${error ? "border-[#B4593F]" : "border-[#DBD5C7]"}`;
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-[12px] font-medium text-[#3A3530]">{label}</span>
      {options ? (
        <select value={value} onChange={(event) => onChange(name, event.target.value)} className={controlClass}>
          <option value="">Select {label.toLowerCase()}</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : (
        <input type={type} min={min} value={value} onChange={(event) => onChange(name, event.target.value)} placeholder={placeholder} className={controlClass} />
      )}
      {error && <span className="mt-1 block text-[11px] text-[#B4593F]">{error}</span>}
    </label>
  );
}

function RequestTextarea({ label, name, value, onChange, placeholder, maxLength, error }: RequestControlProps & { maxLength?: number }) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-[12px] font-medium text-[#3A3530]">{label}</span>
      <textarea value={value} onChange={(event) => onChange(name, event.target.value)} placeholder={placeholder} maxLength={maxLength} rows={4} className={`w-full resize-y rounded-md border bg-white px-3.5 py-3 text-sm text-[#1A1815] outline-none transition placeholder:text-[#A29A8B] focus:border-[#A67C3D] focus:ring-2 focus:ring-[#A67C3D]/15 ${error ? "border-[#B4593F]" : "border-[#DBD5C7]"}`} />
      {error && <span className="mt-1 block text-[11px] text-[#B4593F]">{error}</span>}
    </label>
  );
}

function RequestSection({ number, title, description, children }: { number: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[#E3DDD1] bg-white p-5 shadow-[0_8px_24px_-24px_rgba(26,24,21,0.3)] sm:p-7">
      <div className="mb-5 flex items-start gap-3 border-b border-[#EEE9E0] pb-4">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-[10px] font-semibold text-[#946E35]">{number}</span>
        <div>
          <h2 className="text-base font-medium text-[#1A1815]">{title}</h2>
          {description && <p className="mt-1 text-xs leading-relaxed text-[#8A8377]">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function CustomProductRequest() {
  const { navigate } = useApp();
  const [values, setValues] = useState<RequestValues>({});
  const [errors, setErrors] = useState<RequestValues>({});
  const [images, setImages] = useState<{ file: File; url: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submittedNumber, setSubmittedNumber] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const imageUrls = useRef<string[]>([]);
  const setValue = (name: string, value: string) => setValues((current) => ({ ...current, [name]: value }));

  useEffect(() => () => imageUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const addImages = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list);
    const valid = picked.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 5 * 1024 * 1024);
    if (valid.length !== picked.length) setSubmitError("Reference photos must be JPG, PNG, or WEBP and no larger than 5 MB each.");
    else setSubmitError("");
    if (images.length + valid.length > 4) setSubmitError("You can upload a maximum of 4 reference photos.");
    const allowed = valid.slice(0, Math.max(0, 4 - images.length));
    const previews = allowed.map((file) => {
      const url = URL.createObjectURL(file);
      imageUrls.current.push(url);
      return { file, url };
    });
    if (previews.length) setImages((current) => [...current, ...previews]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const removeImage = (index: number) => {
    setImages((current) => {
      const removed = current[index];
      if (removed) URL.revokeObjectURL(removed.url);
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
    setSubmitError("");
  };

  const submitRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError("");
    const nextErrors: RequestValues = {};
    ["fullName", "phone", "cityArea", "deliveryAddress", "description"].forEach((field) => {
      if (!values[field]?.trim()) nextErrors[field] = "This field is required.";
    });
    if (values.phone && !/^[+\d][\d\s().-]{6,18}$/.test(values.phone.trim())) nextErrors.phone = "Enter a valid phone number.";
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) nextErrors.email = "Enter a valid email address.";
    if ((values.description || "").trim().length < 10) nextErrors.description = "Please describe your idea in at least 10 characters.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      document.getElementById(Object.keys(nextErrors)[0])?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.set("fullName", values.fullName.trim());
      form.set("phone", values.phone.trim());
      form.set("email", values.email?.trim() || "");
      form.set("cityArea", values.cityArea.trim());
      form.set("deliveryAddress", values.deliveryAddress.trim());
      form.set("description", values.description.trim());
      form.set("website", values.website || "");
      images.forEach(({ file }) => form.append("photos", file));

      const response = await apiFetch("/api/custom-requests", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "We could not send your request. Please try again.");
      setSubmittedNumber(result.requestNumber ? `CR-${result.requestNumber}` : "");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "We could not send your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedNumber !== null) return (
    <div className="min-h-[65vh] bg-[#FFFFFF] px-5 py-16">
      <div className="mx-auto max-w-2xl rounded-xl border border-[#DBD5C7] bg-white p-8 text-center shadow-sm sm:p-12">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#E7EADD] text-2xl text-[#6F7D5E]">✓</div>
        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-[#A67C3D]">Request received</p>
        <h1 className="mb-4 text-2xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Thank you for sharing your idea.</h1>
        <p className="text-sm leading-relaxed text-[#6D675D]">Your custom request{submittedNumber ? ` ${submittedNumber}` : ""} and reference photos have been sent to our team. We’ll contact you using the details you provided.</p>
        <button onClick={() => navigate("home")} className="mt-7 rounded-md bg-[#1A1815] px-6 py-3 text-[11px] font-medium uppercase tracking-widest text-white">Back to home</button>
      </div>
    </div>
  );

  const input = (label: string, name: string, placeholder: string, type = "text") => <div id={name}><RequestControl label={label} name={name} value={values[name] || ""} onChange={setValue} placeholder={placeholder} type={type} error={errors[name]} /></div>;
  return (
    <div className="min-h-screen bg-[#FFFFFF] px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 text-center sm:mb-10">
          <button onClick={() => navigate("home")} className="mb-5 text-[10px] font-medium uppercase tracking-widest text-[#8A8377] hover:text-[#A67C3D]">← Back to home</button>
          <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.2em] text-[#A67C3D]">Made around your idea</p>
          <h1 className="text-3xl font-light text-[#1A1815] sm:text-4xl" style={{ fontFamily: "'Fraunces', serif" }}>Custom Product Request</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#746D62]">Tell us what you would like us to create. Add a description and reference photos, and our team will take it from there.</p>
        </div>

        <form noValidate onSubmit={submitRequest} className="space-y-5">
          <RequestSection number="01" title="Customer Information" description="How can our team reach you about your custom piece?">
            <div className="grid gap-4 sm:grid-cols-2">
              {input("Full Name *", "fullName", "Enter your full name")}
              {input("Phone Number *", "phone", "Enter your phone number", "tel")}
              {input("Email Address", "email", "Enter your email address", "email")}
              {input("City / Area *", "cityArea", "Enter your city or area")}
              <div id="deliveryAddress" className="sm:col-span-2"><RequestTextarea label="Delivery Address *" name="deliveryAddress" value={values.deliveryAddress || ""} onChange={setValue} placeholder="Enter your complete delivery address" error={errors.deliveryAddress} /></div>
            </div>
          </RequestSection>

          <RequestSection number="02" title="Describe Your Idea" description="Share the details that matter to you. Our team will follow up about specifications, pricing, and delivery.">
            <div id="description"><RequestTextarea label="Custom Request Description *" name="description" value={values.description || ""} onChange={setValue} placeholder="Describe the piece you have in mind, including its style, materials, colors, dimensions, or anything else you would like us to know." maxLength={5000} error={errors.description} /></div>
            <p className="mt-2 text-right text-[11px] text-[#8A8377]">{(values.description || "").length} / 5000</p>
            <div className="mt-6 border-t border-[#EEE9E0] pt-5">
              <div className="mb-4"><h3 className="text-[13px] font-medium text-[#1A1815]">Reference Photos</h3><p className="mt-1 text-[11px] leading-relaxed text-[#8A8377]">Upload photos of the design, product, material, color, or style you want us to use as a reference.</p></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {images.map((image, index) => <div key={image.url} className="group relative aspect-square overflow-hidden rounded-lg border border-[#DBD5C7] bg-[#FFFFFF]"><img src={image.url} alt={`Reference ${index + 1}`} className="h-full w-full object-cover" /><button type="button" onClick={() => removeImage(index)} aria-label={`Remove reference image ${index + 1}`} className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-lg text-[#5D342B] shadow">×</button></div>)}
              {images.length < 4 && <button type="button" onClick={() => fileInput.current?.click()} className="flex aspect-square flex-col items-center justify-center rounded-lg border border-dashed border-[#B9B1A0] bg-[#FFFFFF] text-center text-[#6D675D] transition hover:border-[#A67C3D] hover:bg-[#FFFFFF]"><span className="mb-2 text-3xl font-light text-[#A67C3D]">+</span><span className="text-xs font-medium">Upload Photo</span><span className="mt-1 text-[10px]">JPG, PNG, WEBP</span></button>}
            </div>
            <input ref={fileInput} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(event) => addImages(event.target.files)} />
            <p className="mt-3 text-[11px] text-[#8A8377]">Up to 4 images · 5 MB each · Photos are optional.</p>
            </div>
          </RequestSection>

          <label aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">Website<input tabIndex={-1} autoComplete="off" value={values.website || ""} onChange={(event) => setValue("website", event.target.value)} /></label>
          {submitError && <p role="alert" className="rounded-lg border border-[#e7c8bf] bg-[#fbefeb] px-4 py-3 text-[12px] text-[#9a4d3f]">{submitError}</p>}
          <div className="rounded-xl border border-[#E3DDD1] bg-white p-5 text-center sm:p-7">
            <p className="mb-4 text-xs leading-relaxed text-[#8A8377]">Our team will review your idea and contact you using the information above.</p>
            <button type="submit" disabled={submitting} className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-[#1A1815] px-8 py-3.5 text-[11px] font-medium uppercase tracking-[0.16em] text-white transition hover:bg-[#39342D] disabled:cursor-wait disabled:opacity-60 sm:w-auto">{submitting ? "Sending your request…" : "Send Custom Request"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MessengerChatButton() {
  return (
    <button type="button" aria-label="Chat with us on Facebook Messenger" title="Chat with us on Messenger" className="fixed bottom-20 right-5 z-[300] flex h-14 w-14 items-center justify-center rounded-full bg-[#0866FF] text-white shadow-[0_8px_24px_rgba(8,102,255,0.38)] transition hover:scale-105 hover:bg-[#0759DF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0866FF]/30 md:bottom-6 md:right-6">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
        <path fill="currentColor" d="M16 4.2C9.05 4.2 3.4 9.25 3.4 15.48c0 3.3 1.55 6.26 4.1 8.2v4.1l3.78-2.08c1.45.43 3.03.66 4.72.66 6.95 0 12.6-5.05 12.6-11.28S22.95 4.2 16 4.2Zm1.46 14.96-3.15-3.35-6.13 3.35 6.8-7.25 3.2 3.35 6.1-3.35-6.82 7.25Z" />
      </svg>
    </button>
  );
}
// APP ROOT
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// SEARCH OVERLAY
// ─────────────────────────────────────────────────────────────────────────────

function SearchOverlay() {
  const { searchOpen, closeSearch, navigate, products } = useApp();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [searchOpen]);

  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if (e.key === "Escape") closeSearch(); };
    document.addEventListener("keydown", fn);
    return () => document.removeEventListener("keydown", fn);
  }, [closeSearch]);

  const results = query.trim().length >= 1
    ? products.filter((p) => {
        const q = query.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      }).slice(0, 6)
    : [];

  const popular = ["Table lamps", "Pendant lights", "Wall mirrors", "Lamp shades", "Side tables"];

  return (
    <>
      {/* Scrim */}
      <div
        className="fixed inset-0 z-[150] bg-black/40 transition-opacity duration-300"
        style={{ opacity: searchOpen ? 1 : 0, pointerEvents: searchOpen ? "auto" : "none" }}
        onClick={closeSearch}
      />

      {/* Panel — drops from under the header */}
      <div
        className="fixed inset-x-0 z-[151] bg-[#FFFFFF] shadow-xl border-b border-[#DBD5C7] transition-all duration-300 overflow-hidden"
        style={{
          top: 0,
          paddingTop: 104,
          maxHeight: searchOpen ? 560 : 0,
          opacity: searchOpen ? 1 : 0,
          pointerEvents: searchOpen ? "auto" : "none",
        }}
      >
        <div className="max-w-[720px] mx-auto px-8 pb-10">
          {/* Input */}
          <div className="relative mb-8 flex items-center gap-4 border-b-2 border-[#DBD5C7] focus-within:border-[#A67C3D] transition-colors pb-3">
            <Search size={20} className="text-[#8A8377] shrink-0" strokeWidth={1.5} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pieces, materials, styles…"
              className="flex-1 bg-transparent text-[#1A1815] text-[20px] font-light focus:outline-none placeholder-[#B9B1A0]"
              style={{ fontFamily: "'Fraunces', serif" }}
            />
            {query && (
              <button onClick={() => setQuery("")} className="text-[#8A8377] hover:text-[#1A1815] transition-colors">
                <X size={16} />
              </button>
            )}
          </div>

          {/* Results */}
          {results.length > 0 ? (
            <div>
              <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-3">Products</p>
              <div className="divide-y divide-[#F0EBE1]">
                {results.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { closeSearch(); navigate("product", { id: p.id }); }}
                    className="w-full flex items-center gap-4 py-3 hover:bg-[#FFFFFF] px-3 -mx-3 rounded-lg transition-colors text-left group"
                  >
                    <div className="w-11 h-13 rounded-[6px] overflow-hidden bg-[#FFFFFF] shrink-0" style={{ height: 52 }}>
                  <img src={p.images.silo} srcSet={p.images.siloSrcSet} sizes="44px" alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-[#1A1815] truncate">{p.name}</p>
                      <p className="text-[11px] text-[#8A8377]">{p.subcategory} · {p.category}</p>
                    </div>
                    <span className="text-[13px] font-medium text-[#1A1815] shrink-0" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formatPrice(p.salePrice ?? p.basePrice)}
                    </span>
                    <ChevronRight size={13} className="text-[#DBD5C7] group-hover:text-[#A67C3D] transition-colors shrink-0" />
                  </button>
                ))}
              </div>
              {results.length === 6 && (
                <button
                  onClick={() => { closeSearch(); navigate("listing"); }}
                  className="mt-4 text-[10px] font-medium tracking-widest uppercase text-[#A67C3D] flex items-center gap-1.5 hover:text-[#6B4B32] transition-colors"
                >
                  See all results <ArrowRight size={11} />
                </button>
              )}
            </div>
          ) : query.trim() ? (
            <p className="text-[14px] text-[#8A8377] text-center py-8">No results for "{query}" — try a different term.</p>
          ) : (
            <div className="grid grid-cols-2 gap-10">
              <div>
                <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-4">Popular searches</p>
                <ul className="space-y-2.5">
                  {popular.map((s) => (
                    <li key={s}>
                      <button
                        onClick={() => setQuery(s)}
                        className="flex items-center gap-2.5 text-[13px] text-[#4A463F] hover:text-[#A67C3D] transition-colors group"
                      >
                        <Search size={12} className="text-[#DBD5C7] group-hover:text-[#A67C3D] transition-colors" />
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-4">Browse categories</p>
                <ul className="space-y-2.5">
                  {CATEGORIES.slice(0, 5).map((c) => (
                    <li key={c.slug}>
                      <button
                        onClick={() => { closeSearch(); navigate("listing", { category: c.slug }); }}
                        className="flex items-center gap-2.5 text-[13px] text-[#4A463F] hover:text-[#A67C3D] transition-colors group"
                      >
                        <ChevronRight size={12} className="text-[#DBD5C7] group-hover:text-[#A67C3D] transition-colors" />
                        {c.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CART PAGE
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function CartPage() {
  const { cart, cartSubtotal, updateQty, removeFromCart, navigate } = useApp();

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-[1200px] border-b border-[#DBD5C7] px-6 py-10 md:px-10">
        <div className="mb-4 flex items-center gap-2 text-[11px] text-[#8A8377]">
          <button onClick={() => navigate("home")} className="hover:text-[#1A1815]">Home</button>
          <span>/</span>
          <span className="text-[#4A463F]">Shopping bag</span>
        </div>
        <h1 className="text-[38px] font-light text-[#1A1815] md:text-[44px]" style={{ fontFamily: "'Fraunces', serif" }}>
          Your shopping bag
        </h1>
      </div>

      <div className="mx-auto grid max-w-[1200px] gap-10 px-6 py-10 md:px-10 lg:grid-cols-[1fr_340px]">
        {cart.length === 0 ? (
          <div className="py-16 text-center lg:col-span-2">
            <ShoppingBag size={34} strokeWidth={1} className="mx-auto mb-5 text-[#B9B1A0]" />
            <h2 className="mb-3 text-2xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>
              Your bag is empty
            </h2>
            <p className="mb-7 text-sm text-[#8A8377]">Find something lovely for your home.</p>
            <button
              onClick={() => navigate("listing")}
              className="bg-[#1A1815] px-6 py-3 text-[11px] font-medium uppercase tracking-widest text-white hover:bg-[#2E2A24]"
            >
              Explore the collection
            </button>
          </div>
        ) : (
          <>
            <section aria-label="Items in your shopping bag" className="divide-y divide-[#DBD5C7]">
              {cart.map((item) => (
                <article key={item.id} className="flex gap-5 py-6 first:pt-0">
                  <button
                    type="button"
                    onClick={() => navigate("product", { id: item.product.id })}
                    className="h-32 w-28 shrink-0 overflow-hidden rounded bg-[#FFFFFF] md:h-40 md:w-32"
                    aria-label={`View ${item.product.name}`}
                  >
                    <img src={item.product.images.silo} srcSet={item.product.images.siloSrcSet} sizes="(max-width: 768px) 112px, 128px" alt={item.product.name} onError={handleImgError} loading="lazy" className="h-full w-full object-cover" />
                  </button>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 sm:flex-row">
                    <div>
                      <p className="mb-1 text-[10px] uppercase tracking-widest text-[#8A8377]">{item.product.subcategory}</p>
                      <button onClick={() => navigate("product", { id: item.product.id })} className="text-left text-sm font-semibold text-[#1A1815] hover:text-[#A67C3D]">
                        {item.product.name}
                      </button>
                      {(item.selectedColor || item.selectedSize || item.selectedFabric || item.selectedLegFinish) && (
                        <p className="mt-2 text-xs text-[#8A8377]">{[item.selectedSize, item.selectedColor, item.selectedFabric, item.selectedLegFinish].filter(Boolean).join(" · ")}</p>
                      )}
                      <button type="button" onClick={() => removeFromCart(item.id)} className="mt-4 text-[10px] uppercase tracking-widest text-[#8A8377] underline underline-offset-4 hover:text-[#1A1815]">
                        Remove
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-6 sm:flex-col sm:items-end sm:justify-start">
                      <span className="text-sm font-medium text-[#1A1815]">{formatPrice(item.price * item.quantity)}</span>
                      <div className="flex h-8 items-center border border-[#DBD5C7]">
                        <button type="button" aria-label={`Decrease ${item.product.name} quantity`} onClick={() => updateQty(item.id, item.quantity - 1)} className="w-8 text-[#4A463F] hover:text-[#A67C3D]">−</button>
                        <span className="w-7 text-center text-xs tabular-nums">{item.quantity}</span>
                        <button type="button" aria-label={`Increase ${item.product.name} quantity`} onClick={() => updateQty(item.id, item.quantity + 1)} className="w-8 text-[#4A463F] hover:text-[#A67C3D]">+</button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </section>

            <aside className="h-fit rounded bg-[#FFFFFF] p-6">
              <h2 className="mb-5 text-sm font-semibold text-[#1A1815]">Order summary</h2>
              <div className="mb-3 flex justify-between text-sm text-[#4A463F]">
                <span>Subtotal</span><span>{formatPrice(cartSubtotal)}</span>
              </div>
              <div className="mb-5 flex justify-between border-b border-[#DBD5C7] pb-5 text-sm text-[#4A463F]">
                <span>Delivery</span><span>Complimentary</span>
              </div>
              <div className="mb-6 flex justify-between text-base font-semibold text-[#1A1815]">
                <span>Total</span><span>{formatPrice(cartSubtotal)}</span>
              </div>
              <button onClick={() => navigate("checkout")} className="w-full bg-[#1A1815] py-3.5 text-[11px] font-medium uppercase tracking-widest text-white hover:bg-[#2E2A24]">
                Continue to checkout
              </button>
              <button onClick={() => navigate("listing")} className="mt-4 w-full text-center text-[10px] uppercase tracking-widest text-[#4A463F] underline underline-offset-4 hover:text-[#A67C3D]">
                Continue shopping
              </button>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

// WISHLIST PAGE
// ─────────────────────────────────────────────────────────────────────────────

function WishlistPage() {
  const { wishlist, toggleWishlist, addToCart, navigate, products } = useApp();
  const items = products.filter((p) => wishlist.includes(p.id));

  return (
    <div className="min-h-screen">
      {/* Page header */}
      <div className="max-w-[1800px] mx-auto px-8 py-10 border-b border-[#DBD5C7]">
        <div className="flex items-center gap-2 text-[11px] text-[#8A8377] mb-4">
          <button onClick={() => navigate("home")} className="hover:text-[#1A1815] transition-colors">Home</button>
          <span>/</span>
          <span className="text-[#4A463F]">Saved pieces</span>
        </div>
        <div className="flex items-end justify-between">
          <h1 className="text-[38px] md:text-[44px] font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif", letterSpacing: "-0.01em" }}>
            Saved pieces
          </h1>
          {items.length > 0 && (
            <p className="text-[13px] text-[#8A8377] mb-1.5">{items.length} {items.length === 1 ? "piece" : "pieces"}</p>
          )}
        </div>
      </div>

      <div className="max-w-[1800px] mx-auto px-8 py-12">
        {items.length === 0 ? (
          /* Empty state */
          <div className="py-28 text-center">
            <div className="w-20 h-20 rounded-full bg-[#FFFFFF] flex items-center justify-center mx-auto mb-6">
              <Heart size={28} strokeWidth={1} className="text-[#B9B1A0]" />
            </div>
            <h2 className="text-[24px] font-light text-[#1A1815] mb-3" style={{ fontFamily: "'Fraunces', serif" }}>
              No saved pieces yet
            </h2>
            <p className="text-[14px] text-[#8A8377] mb-8 max-w-xs mx-auto leading-relaxed">
              Tap the heart on any product to save it here for when you're ready.
            </p>
            <button
              onClick={() => navigate("listing")}
              className="inline-flex items-center gap-2 bg-[#1A1815] text-[#FFFFFF] text-[11px] font-medium tracking-widest uppercase px-7 py-3.5 rounded-[4px] hover:bg-[#2E2A24] transition-colors"
            >
              Explore collection <ArrowRight size={13} />
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-10">
              {items.map((product) => {
                const price = product.salePrice ?? product.basePrice;
                return (
                  <div key={product.id}>
                    {/* Image */}
                    <div
                      className="relative overflow-hidden rounded-lg mb-4 cursor-pointer group"
                      style={{ aspectRatio: "4/5", backgroundColor: "#FFFFFF" }}
                      onClick={() => navigate("product", { id: product.id })}
                    >
                      <img
                        src={product.images.silo}
                        srcSet={product.images.siloSrcSet}
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        alt={product.name}
                        onError={handleImgError}
                        className="absolute inset-0 w-full h-full scale-[1.12] object-cover transition-transform duration-500 group-hover:scale-[1.16]"
                      />
                      {product.badge && (
                        <div className="absolute top-3 left-3"><BadgeTag type={product.badge} /></div>
                      )}
                      {/* Remove heart */}
                      <button
                        onClick={(e) => { e.stopPropagation(); toggleWishlist(product.id); }}
                        aria-label="Remove from saved"
                        className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center rounded-full bg-white/85 backdrop-blur-sm hover:scale-110 transition-transform"
                      >
                        <Heart size={15} className="fill-[#B4593F] text-[#B4593F]" />
                      </button>
                    </div>

                    {/* Info */}
                    <p className="text-[10px] font-medium tracking-widest uppercase text-[#8A8377] mb-1">{product.subcategory}</p>
                    <button
                      onClick={() => navigate("product", { id: product.id })}
                      className="block w-full text-left text-[14px] font-semibold text-[#1A1815] mb-1 hover:text-[#A67C3D] transition-colors leading-snug"
                    >
                      {product.name}
                    </button>
                    {product.rating && (
                      <div className="flex items-center gap-1.5 mb-2">
                        <Stars value={product.rating} />
                        <span className="text-[11px] text-[#8A8377]">{product.rating} ({product.reviewCount})</span>
                      </div>
                    )}
                    <div className="flex items-baseline gap-2 mb-3">
                      <span className="text-[14px] font-medium text-[#1A1815]" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {formatPrice(price)}
                      </span>
                    </div>
                    <button
                      onClick={() => addToCart(product, { color: product.swatches[0]?.label })}
                      className="w-full border border-[#1A1815] text-[#1A1815] text-[10px] font-medium tracking-widest uppercase py-2.5 rounded-[4px] hover:bg-[#1A1815] hover:text-[#FFFFFF] transition-colors"
                    >
                      Add to cart
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-[#DBD5C7] mt-12 pt-8 text-center">
              <button
                onClick={() => navigate("listing")}
                className="inline-flex items-center gap-2 text-[10px] font-medium tracking-widest uppercase text-[#4A463F] hover:text-[#A67C3D] transition-colors"
              >
                Continue browsing <ArrowRight size={11} />
              </button>
            </div>
          </>
        )}
      </div>
      <Footer />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// APP ROOT
// ─────────────────────────────────────────────────────────────────────────────

function MobileBottomNav() {
  const { currentPage, wishlist, cartCount, user, navigate, openMiniCart, goBack } = useApp();
  const [isIPhone, setIsIPhone] = useState(false);

  useEffect(() => {
    setIsIPhone(/iPhone|iPod/i.test(navigator.userAgent));
  }, []);

  const items = [
    ...(isIPhone ? [{ label: "Back", icon: ArrowLeft, action: goBack, active: false }] : []),
    { label: "Home", icon: Home, action: () => navigate("home"), active: currentPage.name === "home" },
    { label: "Wishlist", icon: Heart, action: () => navigate("wishlist"), count: wishlist.length, active: currentPage.name === "wishlist" },
    { label: "Cart", icon: ShoppingCart, action: openMiniCart, count: cartCount, active: currentPage.name === "cart" },
    ...(CUSTOMER_AUTH_ENABLED ? [{ label: "Profile", icon: User, action: () => navigate(user ? "account" : "login"), active: ["account", "login", "register"].includes(currentPage.name) }] : []),
  ];

  return (
    <nav aria-label="Mobile navigation" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-[80] grid border-t border-[#E4E4E4] bg-white px-1 md:hidden">
      {items.map(({ label, icon: Icon, action, count, active }) => (
        <button key={label} type="button" onClick={action} aria-label={label} aria-current={active ? "page" : undefined} className={`relative flex h-10 items-center justify-center text-[#171717] transition-colors ${active ? "" : "opacity-75 hover:opacity-100"}`}>
          <Icon size={18} strokeWidth={active ? 2 : 1.7} />
          {typeof count === "number" && <span className="absolute left-[calc(50%+8px)] top-[10px] text-[9px] leading-none text-[#171717]">{count}</span>}
        </button>
      ))}
    </nav>
  );
}

type AccountRoute = "account" | "login" | "register" | "forgot-password" | "reset-password";
type CustomerOrder = { id: string; order_number: number; placed_at: string; status: string; payment_status: string; payment_method: string | null; total_bdt: number; courier_tracking_code: string | null; courier_status: string; courier_return_status: string | null; courier_message: string | null; courier_updated_at: string | null; order_status_events: { id: string; from_status: string | null; to_status: string; created_at: string; note: string | null }[]; order_items: { product_name: string; quantity: number }[] };
type CustomerCustomRequest = { id: string; request_number: number; status: string; quoted_price_bdt: number | null; created_at: string; custom_request_status_events: { id: string; from_status: string | null; to_status: string; created_at: string; note: string | null }[] };

function normalizeCustomerPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (/^01[3-9]\d{8}$/.test(digits)) return `+880${digits.slice(1)}`;
  if (/^8801[3-9]\d{8}$/.test(digits)) return `+${digits}`;
  throw new Error("Enter a valid Bangladesh mobile number, such as 01712345678.");
}

function CustomerAccountsUnavailable() {
  const { navigate } = useApp();
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.2em] text-[#A67C3D]">Customer accounts</p>
      <h1 className="mb-3 text-3xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Temporarily unavailable</h1>
      <p className="mb-7 max-w-md text-sm leading-6 text-[#8A8377]">Customer signup and sign-in are temporarily turned off.</p>
      <button type="button" onClick={() => navigate("home")} className="rounded bg-[#1A1815] px-6 py-3 text-[10px] font-medium uppercase tracking-widest text-white transition hover:bg-[#332D24]">Continue shopping</button>
    </section>
  );
}

function AccountAuthPage() {
  const { currentPage, user, authReady, signOut, navigate } = useApp();
  const supabase = createSupabaseBrowserClient();
  const route = currentPage.name as AccountRoute;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [authStep, setAuthStep] = useState<"form" | "recovery-otp" | "recovery-password">("form");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetComplete, setResetComplete] = useState(false);
  const [confirmationIssue, setConfirmationIssue] = useState(false);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const showOrdersLoading = useDelayedLoading(ordersLoading);
  const [ordersError, setOrdersError] = useState("");
  const [customerRequests, setCustomerRequests] = useState<CustomerCustomRequest[]>([]);
  const [requestsError, setRequestsError] = useState("");
  const configured = Boolean(supabase);
  const navigateAfterAuth = useCallback(() => {
    let destination: string | null = null;
    try {
      destination = window.sessionStorage.getItem("cloud-lamps-auth-return");
      if (destination) window.sessionStorage.removeItem("cloud-lamps-auth-return");
    } catch { /* Use the normal account destination if storage is unavailable. */ }
    navigate(destination === "/checkout" ? "checkout" : "account");
  }, [navigate]);
  const isPasswordUpdate = route === "reset-password" || authStep === "recovery-password";
  const isRecoveryRequest = route === "forgot-password";
  const isRegistration = route === "register";
  const isOtpStep = authStep === "recovery-otp";
  const isSignIn = !isRegistration && !isRecoveryRequest && !isPasswordUpdate;
  const title = isRegistration ? "Create your account" : isRecoveryRequest ? isPasswordUpdate ? "Choose a new password" : authStep === "recovery-otp" ? "Verify your mobile number" : "Reset your password" : isPasswordUpdate ? "Choose a new password" : "Welcome back";
  const inputClass = "w-full rounded-md border border-[#DBD5C7] bg-white px-4 py-3 text-sm text-[#1A1815] placeholder:text-[#9A9388] outline-none transition focus:border-[#A67C3D] focus:ring-2 focus:ring-[#A67C3D]/15";

  useEffect(() => {
    setConfirmationIssue(route === "login" && new URLSearchParams(window.location.search).has("error"));
  }, [route]);

  useEffect(() => {
    if (authReady && user && !pending && authStep === "form" && (route === "login" || route === "register")) navigateAfterAuth();
  }, [authReady, user, pending, authStep, route, navigateAfterAuth]);

  useEffect(() => {
    if (route !== "account" || !user) return;
    let active = true;
    setOrdersLoading(true);
    apiFetch("/api/customer/orders", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Your orders could not be loaded.");
        return (result.orders ?? []) as CustomerOrder[];
      })
      .then((orders) => { if (active) { setCustomerOrders(orders); setOrdersError(""); } })
      .catch((reason) => { if (active) setOrdersError(reason instanceof Error ? reason.message : "Your orders could not be loaded."); })
      .finally(() => { if (active) setOrdersLoading(false); });
    return () => { active = false; };
  }, [route, user]);

  useEffect(() => {
    if (route !== "account" || !user) return;
    let active = true;
    apiFetch("/api/customer/custom-requests", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Your custom requests could not be loaded.");
        return (result.requests ?? []) as CustomerCustomRequest[];
      })
      .then((requests) => { if (active) { setCustomerRequests(requests); setRequestsError(""); } })
      .catch((reason) => { if (active) setRequestsError(reason instanceof Error ? reason.message : "Your custom requests could not be loaded."); });
    return () => { active = false; };
  }, [route, user]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      if (isRegistration) {
        const normalizedPhone = normalizeCustomerPhone(phone);
        if (password.length < 8) throw new Error("Choose a password with at least 8 characters.");
        if (password !== confirmPassword) throw new Error("Your passwords do not match.");
        setPhone(normalizedPhone);
        const { data, error: authError } = await supabase.auth.signUp({
          phone: normalizedPhone,
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (authError) throw authError;
        if (!data.session) {
          throw new Error("Account created, but sign-in is still waiting for phone verification. In Supabase, turn off Phone confirmations to allow password sign-up without SMS OTP.");
        }
        navigateAfterAuth();
      } else if (isRecoveryRequest && authStep === "recovery-otp") {
        if (!/^\d{6}$/.test(otp)) throw new Error("Enter the 6-digit code sent to your phone.");
        const { error: authError } = await supabase.auth.verifyOtp({ phone, token: otp, type: "sms" });
        if (authError) throw authError;
        setAuthStep("recovery-password");
        setPassword("");
        setConfirmPassword("");
        setNotice("Your number is verified. Choose a new password.");
      } else if (isRecoveryRequest && authStep === "form") {
        const normalizedPhone = normalizeCustomerPhone(phone);
        setPhone(normalizedPhone);
        const { error: authError } = await supabase.auth.signInWithOtp({
          phone: normalizedPhone,
          options: { shouldCreateUser: false },
        });
        if (authError) throw authError;
        setAuthStep("recovery-otp");
        setNotice("If an account is registered with this number, an OTP has been sent. Enter it to continue.");
      } else if (isPasswordUpdate) {
        if (password.length < 8) throw new Error("Choose a password with at least 8 characters.");
        if (password !== confirmPassword) throw new Error("Your passwords do not match.");
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        await supabase.auth.signOut({ scope: "local" });
        setResetComplete(true);
        setNotice("Your password has been updated. Sign in with your new password.");
      } else {
        const normalizedPhone = normalizeCustomerPhone(phone);
        const { error: authError } = await supabase.auth.signInWithPassword({ phone: normalizedPhone, password });
        if (authError) throw authError;
        navigateAfterAuth();
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "We couldn’t complete that request. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const resendOtp = async () => {
    if (!supabase || !phone) return;
    setPending(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
      if (authError) throw authError;
      setNotice("A new verification code has been sent.");
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : "A new code could not be sent.");
    } finally {
      setPending(false);
    }
  };

  if (route === "account" && user) {
    const displayName = typeof user.user_metadata.full_name === "string" ? user.user_metadata.full_name : "there";
    return (
      <section className="mx-auto min-h-[65vh] max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.2em] text-[#A67C3D]">Your account</p>
        <h1 className="mb-8 text-4xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Welcome, {displayName}</h1>
        <div className="rounded-xl border border-[#DBD5C7] bg-white p-6 sm:p-8">
          <p className="mb-2 text-xs font-medium uppercase tracking-widest text-[#8A8377]">Signed in as</p>
          <p className="text-sm text-[#1A1815]">{user.phone || user.email || "Customer account"}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => navigate("listing")} className="rounded bg-[#1A1815] px-5 py-3 text-[10px] font-medium uppercase tracking-widest text-white transition hover:bg-[#332D24]">Continue shopping</button>
            <button type="button" onClick={async () => { try { await signOut(); navigate("home"); } catch (signOutError) { setError(signOutError instanceof Error ? signOutError.message : "Sign out failed."); } }} className="rounded border border-[#DBD5C7] px-5 py-3 text-[10px] font-medium uppercase tracking-widest text-[#4A463F] transition hover:border-[#A67C3D]">Sign out</button>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-[#A33E34]">{error}</p>}
        </div>
        <div className="mt-8 rounded-xl border border-[#DBD5C7] bg-white p-6 sm:p-8">
          <h2 className="mb-5 text-xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Your orders</h2>
          {ordersError && <p role="alert" className="mb-4 text-sm text-[#A33E34]">{ordersError}</p>}
          {ordersLoading && showOrdersLoading && <div role="status" aria-label="Loading your orders" className="loading-content-enter space-y-3"><span className="sr-only">Loading your orders…</span>{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center justify-between gap-4 rounded-lg border border-[#eee9e0] p-4"><div className="flex-1"><LoadingSkeleton className="h-3 w-28" /><LoadingSkeleton className="mt-2 h-3 w-44 max-w-full" /></div><LoadingSkeleton className="h-8 w-20" /></div>)}</div>}
          {!ordersLoading && !ordersError && customerOrders.length === 0 && <p className="text-sm text-[#8A8377]">No orders yet.</p>}
          <div className="space-y-4">{customerOrders.map((order) => <article key={order.id} className="border-t border-[#eee9e0] pt-4 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-medium text-[#1A1815]">Order CL-{order.order_number}</p><p className="text-xs text-[#8A8377]">{new Date(order.placed_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" })}</p></div>
            <p className="mt-1 text-xs capitalize text-[#716a60]">{order.status} · {order.payment_status}</p>
            {order.order_status_events?.length > 0 && <ol className="mt-3 space-y-1 border-l border-[#DBD5C7] pl-3 text-[10px] text-[#8A8377]">{[...order.order_status_events].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((event) => <li key={event.id}><span className="font-medium capitalize text-[#4A463F]">{event.to_status}</span> · {new Date(event.created_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" })}</li>)}</ol>}
            <p className="mt-2 text-xs text-[#716a60]">{(order.order_items ?? []).map((item) => `${item.product_name} × ${item.quantity}`).join(", ")}</p>
            {order.courier_tracking_code && <div className="mt-3 rounded-lg bg-[#f8f6f2] p-3 text-xs"><p className="font-medium capitalize text-[#48443d]">Steadfast: {order.courier_status.replaceAll("_", " ")}</p><p className="mt-1 font-mono text-[#8d6437]">Tracking code {order.courier_tracking_code}</p>{order.courier_updated_at && <p className="mt-1 text-[10px] text-[#8A8377]">Last courier update {new Date(order.courier_updated_at).toLocaleString("en-BD")}</p>}{order.courier_return_status && <p className="mt-1 text-[#716a60]">Return request: {order.courier_return_status.replaceAll("_", " ")}</p>}{order.courier_message && <p className="mt-1 text-[#716a60]">{order.courier_message}</p>}</div>}
          </article>)}</div>
        </div>
        <div className="mt-5 rounded-xl border border-[#DBD5C7] bg-white p-6 sm:p-8">
          <h2 className="mb-5 text-xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>Your custom requests</h2>
          {requestsError && <p role="alert" className="mb-4 text-sm text-[#A33E34]">{requestsError}</p>}
          {!requestsError && customerRequests.length === 0 && <p className="text-sm text-[#8A8377]">No custom requests yet.</p>}
          <div className="space-y-4">{customerRequests.map((request) => <article key={request.id} className="border-t border-[#eee9e0] pt-4 text-sm"><div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-medium text-[#1A1815]">Request CR-{request.request_number}</p><p className="text-xs text-[#8A8377]">{new Date(request.created_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" })}</p></div><p className="mt-1 text-xs capitalize text-[#716a60]">Status: {request.status.replaceAll("_", " ")}{request.quoted_price_bdt != null ? ` · Quote ${formatPrice(Math.round(Number(request.quoted_price_bdt) * 100))}` : ""}</p>{request.custom_request_status_events?.length > 0 && <ol className="mt-3 space-y-1 border-l border-[#DBD5C7] pl-3 text-[10px] text-[#8A8377]">{[...request.custom_request_status_events].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((event) => <li key={event.id}><span className="font-medium capitalize text-[#4A463F]">{event.to_status}</span> · {new Date(event.created_at).toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" })}{event.note ? ` · ${event.note}` : ""}</li>)}</ol>}</article>)}</div>
        </div>
      </section>
    );
  }

  if (route === "account" && !authReady) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-[#8A8377]">Loading your account…</div>;
  }

  return (
    <section className="mx-auto grid min-h-[calc(100vh-92px)] max-w-[1240px] items-center gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:px-10 lg:py-16">
      <div className="hidden min-h-[500px] flex-col justify-between overflow-hidden rounded-2xl bg-[#20242D] p-10 text-[#FFFFFF] lg:flex" style={{ backgroundImage: "radial-gradient(circle at 85% 15%, rgba(201,163,98,.22), transparent 32%), radial-gradient(circle at 10% 90%, rgba(97,111,146,.3), transparent 42%), linear-gradient(145deg,#252A34,#171A20)" }}>
        <span className="text-xs uppercase tracking-[0.2em] text-[#D4B77C]">Cloud Lamps &amp; Mirrors</span>
        <div>
          <p className="mb-4 text-[10px] uppercase tracking-[0.2em] text-[#D4B77C]">A considered home, made personal</p>
          <p className="max-w-md text-4xl font-light leading-tight" style={{ fontFamily: "'Fraunces', serif" }}>Keep the pieces you love close.</p>
          <p className="mt-4 max-w-sm text-sm leading-6 text-white/65">Sign in to make your next visit feel right at home.</p>
        </div>
        <span className="text-[10px] uppercase tracking-[0.16em] text-white/45">Thoughtfully chosen · Made to last</span>
      </div>

      <div className="mx-auto w-full max-w-md rounded-xl border border-[#E5DFD3] bg-white p-6 shadow-[0_18px_55px_rgba(26,24,21,0.07)] sm:p-9">
        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.18em] text-[#A67C3D]">Customer account</p>
        <h1 className="mb-2 text-3xl font-light text-[#1A1815]" style={{ fontFamily: "'Fraunces', serif" }}>{title}</h1>
        <p className="mb-7 text-sm leading-6 text-[#777168]">{isRegistration ? "Create an account with your mobile number and a password. SMS verification is not required." : isRecoveryRequest ? isPasswordUpdate ? "Choose a new password for your account." : authStep === "recovery-otp" ? `Enter the 6-digit code sent to ${phone}.` : "Enter your mobile number and we’ll send a verification code by SMS." : isPasswordUpdate ? "Choose a new password for your account." : "Sign in with your mobile number and password."}</p>

        {!configured && <p role="status" className="mb-5 rounded-md border border-[#D9C79E] bg-[#FAF5E9] p-3 text-xs leading-5 text-[#695632]">Supabase is not configured yet. Add your project URL and publishable key to <code>.env.local</code>, then restart the development server.</p>}
        {confirmationIssue && <p role="alert" className="mb-4 text-xs text-[#A33E34]">That confirmation link could not be completed. Please request a new verification code.</p>}
        {error && <p role="alert" className="mb-4 rounded-md bg-[#F9ECE8] p-3 text-xs leading-5 text-[#A33E34]">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-md bg-[#EDF1E8] p-3 text-xs leading-5 text-[#506044]">{notice}</p>}

        {!resetComplete && <form onSubmit={submit} className="space-y-4">
          {isRegistration && authStep === "form" && <label className="block"><span className="mb-1.5 block text-xs font-medium text-[#4A463F]">Full name</span><input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} placeholder="Your name" /></label>}
          {!isPasswordUpdate && !isOtpStep && <label className="block"><span className="mb-1.5 block text-xs font-medium text-[#4A463F]">Mobile number</span><input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={inputClass} placeholder="01712345678" /></label>}
          {isOtpStep && <><input type="hidden" name="phone" value={phone} /><label className="block"><span className="mb-1.5 block text-xs font-medium text-[#4A463F]">6-digit SMS code</span><input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} className={`${inputClass} text-center tracking-[0.35em]`} placeholder="000000" /></label></>}
          {!isOtpStep && (!isRecoveryRequest || isPasswordUpdate) && <label className="block"><span className="mb-1.5 block text-xs font-medium text-[#4A463F]">{isPasswordUpdate ? "New password" : "Password"}</span><input required minLength={8} type="password" autoComplete={isRegistration || isPasswordUpdate ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} placeholder="At least 8 characters" /></label>}
          {(isPasswordUpdate || (isRegistration && authStep === "form")) && <label className="block"><span className="mb-1.5 block text-xs font-medium text-[#4A463F]">Confirm password</span><input required minLength={8} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={inputClass} placeholder="Enter your password again" /></label>}
          <button type="submit" disabled={pending || !configured} className="flex w-full items-center justify-center gap-2 rounded bg-[#1A1815] px-5 py-3.5 text-[10px] font-medium uppercase tracking-[0.16em] text-white transition hover:bg-[#332D24] disabled:cursor-not-allowed disabled:opacity-50">
            {pending ? "Please wait…" : isOtpStep ? "Verify code" : isRegistration ? "Create account" : isRecoveryRequest ? isPasswordUpdate ? "Save new password" : "Send verification code" : isPasswordUpdate ? "Save new password" : "Sign in"} {!pending && <ArrowRight size={13} />}
          </button>
        </form>}

        <div className="mt-5 flex flex-col gap-3 text-center text-xs text-[#746D62]">
          {isSignIn && <button type="button" onClick={() => navigate("forgot-password")} className="underline underline-offset-4 transition hover:text-[#A67C3D]">Forgot your password?</button>}
          {isSignIn && <p>New here? <button type="button" onClick={() => navigate("register")} className="font-medium text-[#8D642D] underline underline-offset-4">Create an account</button></p>}
          {isRegistration && <p>Already have an account? <button type="button" onClick={() => navigate("login")} className="font-medium text-[#8D642D] underline underline-offset-4">Sign in</button></p>}
          {isOtpStep && <><button type="button" disabled={pending} onClick={() => void resendOtp()} className="font-medium text-[#8D642D] underline underline-offset-4 disabled:opacity-50">Resend code</button><button type="button" onClick={() => { setAuthStep("form"); setOtp(""); setNotice(""); setError(""); }} className="underline underline-offset-4">Use a different number</button></>}
          {(isRecoveryRequest || isPasswordUpdate || resetComplete) && <button type="button" onClick={() => navigate("login")} className="font-medium text-[#8D642D] underline underline-offset-4">Back to sign in</button>}
        </div>
      </div>
    </section>
  );
}

function AppInner() {
  const { currentPage, navigationTransition } = useApp();
  const headerOffset = 96;

  return (
    <div className="min-h-screen bg-[#FFFFFF]">
      <Header />
      <SearchOverlay />
      <main key={`${currentPage.name}:${currentPage.params?.id ?? currentPage.params?.category ?? ""}`} className={`mobile-nav-main storefront-page-enter storefront-page-enter--${navigationTransition} ${currentPage.name === "home" ? "home-hero-main" : ""}`} style={{ paddingTop: headerOffset }}>
        {currentPage.name === "home" && <HomePage />}
        {currentPage.name === "custom-request" && <CustomProductRequest />}
        {currentPage.name === "listing" && <ListingPage params={currentPage.params} />}
        {currentPage.name === "product" && <ProductPage key={currentPage.params?.id} params={currentPage.params} />}
        {currentPage.name === "checkout" && <CheckoutPage />}
        {currentPage.name === "cart" && <CartPage />}
        {currentPage.name === "wishlist" && <WishlistPage />}
        {CUSTOMER_AUTH_ROUTES.has(currentPage.name) && (CUSTOMER_AUTH_ENABLED ? <AccountAuthPage /> : <CustomerAccountsUnavailable />)}
      </main>
      <MiniCartDrawer />
      <MessengerChatButton />
      <MobileBottomNav />
      <Toaster />
    </div>
  );
}

export default function App() {
  return <AppInner />;
}








