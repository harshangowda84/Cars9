"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { CarPart, isUniversalProduct, isMultiVehicleProduct, getCompatibleVehicles } from "@/data/mockData";
import { useCart } from "@/context/CartContext";
import { useSettings } from "@/context/SettingsContext";
import { getDisplayImageUrl, handleImageFallback } from "@/lib/imageUrl";
import { ShareProductModal } from "@/components/ShareProductModal";
import { 
  Plus, 
  Minus,
  Trash2,
  Check, 
  Eye, 
  ShieldCheck, 
  Sparkles, 
  ArrowRight, 
  Camera, 
  Video,
  Share2
} from "lucide-react";

interface ProductListingProps {
  products: CarPart[];
  onSelectProduct: (product: CarPart) => void;
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  hideHeader?: boolean;
}

const CATEGORIES = [
  "All",
  "Infotainment & Audio",
  "Lighting & Electrical",
  "Interior Styling",
  "Exterior Styling",
  "Car Care & Utility"
];

interface ProductCardProps {
  item: CarPart;
  settings: any;
  onSelectProduct: (p: CarPart) => void;
  onShareProduct: (p: CarPart) => void;
}

function ProductCardItem({
  item,
  settings,
  onSelectProduct,
  onShareProduct,
}: ProductCardProps) {
  const { items, addToCart, updateQuantity, removeFromCart } = useCart();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const cycleIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const cartItem = items.find((i) => i.id === item.id);
  const quantity = cartItem?.quantity || 0;

  // Collect and deduplicate all images for hover slideshow (Daiva Tech pattern)
  const allImages = useMemo(() => {
    const list: string[] = [];
    if (typeof item.imageUrl === "string" && item.imageUrl.trim()) {
      list.push(item.imageUrl.trim());
    }
    const extraImages = Array.isArray(item.images)
      ? item.images
      : typeof item.images === "string"
      ? (() => {
          try {
            const p = JSON.parse(item.images);
            return Array.isArray(p) ? p : [p];
          } catch {
            return [item.images];
          }
        })()
      : [];

    for (const img of extraImages) {
      const clean = typeof img === "string" ? img.trim() : typeof img?.url === "string" ? img.url.trim() : "";
      if (clean && !list.includes(clean)) {
        list.push(clean);
      }
    }
    return list.length > 0 ? list : [item.imageUrl || "/images/placeholder.jpg"];
  }, [item.imageUrl, item.images]);

  // Smooth auto-cycling through images while hovering (configurable interval & on/off)
  const isHoverSlideshowEnabled = settings.plp_enableHoverSlideshow !== false;
  const plpIntervalSec = Math.max(0.5, Number(settings.plp_slideshowInterval) || 1.5);

  useEffect(() => {
    if (isHoverSlideshowEnabled && isHovered && allImages.length > 1) {
      cycleIntervalRef.current = setInterval(() => {
        setActiveImageIndex((prev) => (prev + 1) % allImages.length);
      }, plpIntervalSec * 1000);
    } else {
      if (cycleIntervalRef.current) {
        clearInterval(cycleIntervalRef.current);
      }
      setActiveImageIndex(0);
    }

    return () => {
      if (cycleIntervalRef.current) {
        clearInterval(cycleIntervalRef.current);
      }
    };
  }, [isHoverSlideshowEnabled, isHovered, allImages.length, plpIntervalSec]);

  return (
    <div
      className="group relative flex flex-col justify-between bg-white dark:bg-[#0f1523] rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm hover:shadow-2xl transition-all duration-300 overflow-hidden h-full"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Image Container with Link to Standalone PDP */}
      <Link
        href={`/products/${item.id}`}
        className="relative aspect-4/3 w-full bg-slate-950 overflow-hidden block"
      >
        <img
          src={getDisplayImageUrl(allImages[activeImageIndex] || item.imageUrl)}
          alt={`${item.name} - image ${activeImageIndex + 1}`}
          className={`w-full h-full object-cover transition-all duration-500 ease-out ${
            settings.plp_enableHoverZoom && !isHovered ? "group-hover:scale-105" : ""
          }`}
          loading="lazy"
          onError={(e) => handleImageFallback(e)}
        />
        
        {/* Subtle Vignette Gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

        {/* Badge (Admin On/Off Controlled) */}
        {settings.plp_showBadges && item.badge && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-red-600 text-white shadow-md z-10">
            {item.badge}
          </div>
        )}

        {/* Multi-image slideshow dots indicator on hover */}
        {allImages.length > 1 && (
          <div className={`absolute top-3 right-3 flex items-center gap-1 bg-black/60 backdrop-blur-md px-2 py-1 rounded-full transition-opacity duration-200 z-10 ${
            isHovered ? "opacity-100" : "opacity-0"
          }`}>
            {allImages.map((_, idx) => (
              <span
                key={idx}
                className={`block rounded-full transition-all ${
                  activeImageIndex === idx
                    ? "w-3 h-1.5 bg-red-500"
                    : "w-1.5 h-1.5 bg-white/60"
                }`}
              />
            ))}
          </div>
        )}

        {/* Media Count Pill (Admin On/Off Controlled) */}
        {settings.plp_showMediaCountPill && (
          <div className="absolute bottom-3 right-3 opacity-90 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] font-mono z-10">
            <Camera className="w-3 h-3" />
            <span>{allImages.length} Photos</span>
            {item.videoUrl && settings.pdp_showVideoPlayer !== false && settings.plp_showVideo !== false && (
              <>
                <span>•</span>
                <Video className="w-3 h-3 text-red-400" />
                <span>1 Video</span>
              </>
            )}
          </div>
        )}
      </Link>

      {/* Card Content & Details */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
        <div>
          {/* Vehicle Compatibility & Category */}
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1.5 gap-2">
            {isUniversalProduct(item) ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-extrabold uppercase truncate tracking-wider">
                <Sparkles className="w-3 h-3 shrink-0" />
                Universal Fit (All Cars)
              </span>
            ) : isMultiVehicleProduct(item) ? (
              <span
                className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-extrabold uppercase truncate tracking-wider"
                title={getCompatibleVehicles(item).map((v) => `${v.brand} ${v.model}`).join(", ")}
              >
                Multi-Car Fit ({getCompatibleVehicles(item).length} Vehicles)
              </span>
            ) : (
              <span className="text-red-600 dark:text-red-400 font-bold uppercase truncate">
                {item.brand} • {item.subbrand}
              </span>
            )}
            <span className="shrink-0 text-[10px] sm:text-[11px]">{item.category}</span>
          </div>

          {/* Product Name with Link */}
          <Link href={`/products/${item.id}`}>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white line-clamp-2 leading-snug group-hover:text-red-600 dark:group-hover:text-red-400 transition cursor-pointer min-h-[2.5rem]">
              {item.name}
            </h3>
          </Link>

          {/* Short Description */}
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-2 leading-relaxed font-normal min-h-[2rem]">
            {item.description}
          </p>

          {/* Coupler Fitment Tag (Admin On/Off Controlled) */}
          {settings.plp_showCouplerBadge && (
            <div className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>OEM Coupler-to-Coupler Fitment</span>
            </div>
          )}
        </div>

        {/* Bottom Actions: Specs + Quick Preview + Share + Add / Adjust Unit Stepper */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 sm:gap-2">
          <Link
            href={`/products/${item.id}`}
            className="flex-1 h-9 px-2 sm:px-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition flex items-center justify-center whitespace-nowrap truncate min-w-0"
            title="View Media & Specifications"
          >
            <span className="truncate">Media & Specs</span>
          </Link>

          {/* Quick Preview Button (Admin On/Off Controlled) */}
          {settings.plp_showQuickPreview && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelectProduct(item);
              }}
              className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition flex items-center justify-center"
              title="Quick Preview"
            >
              <Eye className="w-4 h-4" />
            </button>
          )}

          {/* Share Modal Trigger (Admin On/Off Controlled) */}
          {settings.plp_showShareButton !== false && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onShareProduct(item);
              }}
              className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition hover:text-slate-900 dark:hover:text-white flex items-center justify-center"
              title="Share Product"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}

          {/* Add to Enquiry / Interactive Unit Stepper */}
          {quantity > 0 ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="h-9 shrink-0 flex items-center rounded-xl bg-slate-900 text-white dark:bg-slate-800 border border-slate-700/80 shadow-sm overflow-hidden"
              title={`${quantity} unit${quantity > 1 ? 's' : ''} in quotation`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (quantity <= 1) {
                    removeFromCart(item.id);
                  } else {
                    updateQuantity(item.id, quantity - 1);
                  }
                }}
                className="h-full w-7 flex items-center justify-center hover:bg-slate-800 dark:hover:bg-slate-700 text-slate-300 hover:text-red-400 transition active:scale-90"
                title={quantity <= 1 ? "Remove from quotation" : "Decrease unit"}
              >
                {quantity <= 1 ? (
                  <Trash2 className="w-3.5 h-3.5 text-red-400" />
                ) : (
                  <Minus className="w-3.5 h-3.5" />
                )}
              </button>
              <span className="text-xs font-mono font-bold px-1 min-w-[20px] text-center text-white select-none">
                {quantity}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateQuantity(item.id, quantity + 1);
                }}
                className="h-full w-7 flex items-center justify-center hover:bg-slate-800 dark:hover:bg-slate-700 text-slate-300 hover:text-emerald-400 transition active:scale-90"
                title="Increase unit"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                addToCart(
                  {
                    id: item.id,
                    name: item.name,
                    sku: item.sku,
                    brand: item.brand,
                    subbrand: item.subbrand,
                    category: item.category,
                    imageUrl: item.imageUrl,
                    warrantyMonths: item.warrantyMonths,
                  },
                  1,
                  false
                );
              }}
              className="h-9 w-9 shrink-0 rounded-xl font-bold transition-all active:scale-95 flex items-center justify-center bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20 border border-transparent"
              title="Add to Quotation"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

    </div>
  );
}

export function ProductListing({
  products,
  onSelectProduct,
  selectedCategory,
  onCategoryChange,
  hideHeader = false,
}: ProductListingProps) {
  const { settings } = useSettings();
  const [sharingProduct, setSharingProduct] = useState<CarPart | null>(null);

  return (
    <section id="catalog" className={`w-full ${hideHeader ? "pt-1 pb-6" : "pt-2 sm:pt-4 pb-8 sm:pb-12"}`}>
      
      {/* Category Navigation Pills & Header */}
      {!hideHeader && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-4 mb-3 sm:mb-5 pb-2 sm:pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono font-bold tracking-widest text-red-600 dark:text-red-400 uppercase">
                Curated Accessories
              </span>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <span className="text-[10px] font-mono text-slate-400">
                {products.length} Products Available
              </span>
            </div>
            <h2 className="text-lg sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              Precision Automotive Accessories
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 sm:mt-1 max-w-xl">
              Custom engineered upgrades with 100% coupler-to-coupler fitment. Zero factory harness splicing.
            </p>
          </div>

          {/* Category Pill Tabs (Admin On/Off Controlled) */}
          {settings.plp_showCategoryTabs && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-none">
              {(Array.isArray(settings.custom_categories) && settings.custom_categories.length > 0 
                ? ["All", ...settings.custom_categories] 
                : CATEGORIES
              ).map((cat) => (
                <button
                  key={cat}
                  onClick={() => onCategoryChange(cat)}
                  className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all ${
                    selectedCategory === cat
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-md scale-102"
                      : "bg-white dark:bg-[#0f1523] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-700"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PLP Product Grid: Pictures Only, NO PRICES */}
      {products.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 sm:gap-6">
          {products.map((item) => (
            <ProductCardItem
              key={item.id}
              item={item}
              settings={settings}
              onSelectProduct={onSelectProduct}
              onShareProduct={(prod) => setSharingProduct(prod)}
            />
          ))}
        </div>
      ) : (
        <div className="py-20 text-center bg-white dark:bg-[#0f1523] border border-slate-200 dark:border-slate-800 rounded-3xl p-8">
          <p className="text-sm font-semibold text-slate-400">
            No accessories matched your vehicle or search filter.
          </p>
          <button
            onClick={() => onCategoryChange("All")}
            className="mt-4 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Product Share Modal */}
      <ShareProductModal
        product={sharingProduct}
        isOpen={Boolean(sharingProduct)}
        onClose={() => setSharingProduct(null)}
      />
    </section>
  );
}
