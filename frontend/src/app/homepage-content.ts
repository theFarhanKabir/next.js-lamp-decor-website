const unsplash = (photo: string, width: number) => `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=${width}&q=80`;

export type ResponsiveImageVariant = { url: string; width: number; height: number; storagePath: string; bytes?: number };
export type ImagePosition = "center" | "top" | "top right" | "right" | "bottom right" | "bottom" | "bottom left" | "left" | "top left";
export type ImageCrop = { x: number; y: number; zoom: number };
export type HeroSlide = { image: string; imageVariants?: ResponsiveImageVariant[]; imagePosition?: ImagePosition; imageCrop?: ImageCrop; alt: string; eyebrow: string; headline: string; subtext: string; ctaLabel: string; categorySlug: string; active: boolean };
export type HomeCategory = { name: string; image: string; imageVariants?: ResponsiveImageVariant[]; imagePosition?: ImagePosition; imageCrop?: ImageCrop; alt: string; slug: string; active: boolean };
export type HotDeal = { productId: string; name: string; category: string; price: number; was: number; image: string; imageVariants?: ResponsiveImageVariant[]; imagePosition?: ImagePosition; imageCrop?: ImageCrop; alt: string; active: boolean };
export type NewArrivalsContent = { title: string; eyebrow: string; productIds: string[]; active: boolean };
export type HomepageContent = { heroSlides: HeroSlide[]; categories: HomeCategory[]; hotDeals: HotDeal[]; hotDealsActive: boolean; newArrivals: NewArrivalsContent };

export const DEFAULT_HOMEPAGE_CONTENT: HomepageContent = {
  heroSlides: [
    { image: unsplash("photo-1721824296808-92c325601dd8", 1800), imagePosition: "center", alt: "Warmly lit interior with considered lighting", eyebrow: "THE SHADE EDIT", headline: "Quiet forms.\nBeautifully reflected.", subtext: "Thoughtful lighting and mirror details for a more balanced home.", ctaLabel: "Shop the collection", categorySlug: "all", active: true },
    { image: unsplash("photo-1540759772348-12e90305e8f4", 1800), imagePosition: "center", alt: "A bright room featuring reflective surfaces", eyebrow: "MIRRORS THAT OPEN A ROOM", headline: "Let the light\nfind its way in.", subtext: "Reflective forms and finely finished frames for everyday spaces.", ctaLabel: "Shop the collection", categorySlug: "all", active: true },
    { image: unsplash("photo-1716593145277-36e92b658bfe", 1800), imagePosition: "center", alt: "Layered lighting in a calm interior", eyebrow: "LIGHT, LAYERED", headline: "A softer light\nfor quieter rooms.", subtext: "Sculptural lamps and considered mirrors in calm, cool tones.", ctaLabel: "Shop the collection", categorySlug: "all", active: true },
  ],
  categories: [],
  hotDeals: [],
  hotDealsActive: false,
  newArrivals: { title: "New Arrivals", eyebrow: "Just arrived", productIds: [], active: false },
};
