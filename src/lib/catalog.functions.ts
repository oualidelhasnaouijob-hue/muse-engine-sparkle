import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const measurementUnitSchema = z.enum(["Kg", "Liter", "Piece", "Pack", "Gram", "Bunch", "Tray", "Box"]);
const productCategorySchema = z.enum([
  "Groceries",
  "Vegetables & Fruits",
  "Meat & Poultry",
  "Bakery & Pastry",
  "Dairy & Eggs",
  "Drinks & Water",
  "Cleaning Supplies",
]);

const masterProductsDbCategorySchema = z.enum(["Vegetables", "Fruits", "Dairy", "Bakery", "Pantry"]);

const CATEGORY_TO_MASTER_PRODUCTS_ENUM: Record<z.infer<typeof productCategorySchema>, z.infer<typeof masterProductsDbCategorySchema>> = {
  Groceries: "Pantry",
  "Vegetables & Fruits": "Vegetables",
  "Meat & Poultry": "Pantry",
  "Bakery & Pastry": "Bakery",
  "Dairy & Eggs": "Dairy",
  "Drinks & Water": "Pantry",
  "Cleaning Supplies": "Pantry",
};

function resolveMasterProductsCategory(categoryNameEn: string) {
  const uiCategory = productCategorySchema.safeParse(categoryNameEn);
  if (!uiCategory.success) {
    throw new Error(`Selected category '${categoryNameEn}' is not supported by catalog categories.`);
  }

  return masterProductsDbCategorySchema.parse(CATEGORY_TO_MASTER_PRODUCTS_ENUM[uiCategory.data]);
}

const vendorInventoryInputSchema = z.object({
  phoneNumber: z.string().trim().regex(/^\+212[0-9]{9}$/).optional(),
});

const createMasterProductInputSchema = z.object({
  name: z.string().trim().min(1).max(140),
  nameFr: z.string().trim().min(1).max(140),
  nameAr: z.string().trim().min(1).max(140),
  categoryId: z.string().uuid(),
  measurementUnit: measurementUnitSchema,
  popularityScore: z.number().int().min(0).max(1_000_000),
  imageUrl: z.string().url().max(2000).nullable(),
});

const uploadMasterProductImageInputSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  contentType: z.string().trim().min(1).max(120),
  dataUrl: z.string().trim().min(1),
});

const createDbError = (error: unknown, fallback: string) => {
  if (error instanceof Error) {
    if (error.message.startsWith("DB Error:")) {
      return error;
    }
    return new Error(`DB Error: ${error.message}`);
  }

  return new Error(`DB Error: ${fallback}`);
};

const updateMasterProductInputSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(140),
  nameFr: z.string().trim().min(1).max(140),
  nameAr: z.string().trim().min(1).max(140),
  categoryId: z.string().uuid(),
  measurementUnit: measurementUnitSchema,
  popularityScore: z.number().int().min(0).max(1_000_000),
  imageUrl: z.string().url().max(2000).nullable(),
});

const archiveMasterProductInputSchema = z.object({
  id: z.string().uuid(),
});

const importMasterProductsInputSchema = z.object({
  rows: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(140),
        nameFr: z.string().trim().min(1).max(140).optional(),
        nameAr: z.string().trim().min(1).max(140).optional(),
        categoryId: z.string().uuid().optional(),
        categoryName: z.string().trim().min(1).max(140).optional(),
        measurementUnit: measurementUnitSchema.optional(),
        unitId: z.string().trim().min(1).max(40).optional(),
        popularityScore: z.number().int().min(0).max(1_000_000).optional(),
        imageUrl: z.string().url().max(2000).nullable().optional(),
      }),
    )
    .min(1)
    .max(1000),
});

const customerCatalogInputSchema = z.object({
  neighborhoodId: z.string().uuid(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(24).default(12),
});

const customerProductDetailInputSchema = z.object({
  productId: z.string().uuid(),
  neighborhoodId: z.string().uuid().nullable().optional(),
});

const upsertVendorProductInputSchema = z.object({
  phoneNumber: z.string().trim().regex(/^\+212[0-9]{9}$/).optional(),
  masterProductId: z.string().uuid(),
  vendorPrice: z.number().min(0),
  isAvailable: z.boolean(),
});

const updateVendorFlashSaleInputSchema = z.object({
  phoneNumber: z.string().trim().regex(/^\+212[0-9]{9}$/).optional(),
  masterProductId: z.string().uuid(),
  enabled: z.boolean(),
  flashSalePrice: z.number().positive().nullable(),
  flashSaleEndTime: z.string().datetime().nullable(),
});

const activeFlashDealsInputSchema = z.object({
  neighborhoodId: z.string().uuid(),
});

type MasterProductRow = {
  id: string;
  product_name: string;
  name_fr: string | null;
  name_ar: string | null;
  category_id: string | null;
  category: ProductCategory;
  measurement_unit: MeasurementUnit;
  image_url: string | null;
  popularity_score: number;
  is_active: boolean;
  created_at: string;
};

type VendorProductRow = {
  id: string;
  master_product_id: string;
  vendor_price: number;
  is_available: boolean;
  is_flash_sale: boolean;
  flash_sale_price: number | null;
  flash_sale_end_time: string | null;
};

type VendorRow = {
  id: string;
  store_name: string;
  vendor_type: "general" | "specialized";
  assigned_categories: string[];
};

type VendorType = "general" | "specialized";

const vendorTypeSchema = z.enum(["general", "specialized"]);

function normalizeVendorType(value: unknown): VendorType {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (normalized === "specialized" || normalized === "specialised") {
      return "specialized";
    }

    if (normalized === "general") {
      return "general";
    }
  }

  const parsed = vendorTypeSchema.safeParse(value);
  return parsed.success ? parsed.data : "general";
}

function normalizeAssignedCategoryIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((entry): entry is string => typeof entry === "string" && z.string().uuid().safeParse(entry).success);
}

async function getNeighborhoodVendorIds(neighborhoodId: string) {
  const { data: neighborhood, error: neighborhoodError } = await (supabaseAdmin as any)
    .from("neighborhoods")
    .select("vendor_id")
    .eq("id", neighborhoodId)
    .maybeSingle();

  if (neighborhoodError) {
    throw new Error(neighborhoodError.message);
  }

  const fallbackVendorId = (neighborhood as { vendor_id?: string | null } | null)?.vendor_id ?? null;
  return fallbackVendorId ? [fallbackVendorId] : [];
}

export const listMasterProducts = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { data, error } = await (supabaseAdmin as any)
      .from("master_products")
      .select(
        "id, product_name, name_fr, name_ar, category_id, category, measurement_unit, image_url, popularity_score, is_active, created_at",
      )
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    return (data ?? []) as MasterProductRow[];
  } catch (error) {
    console.error("listMasterProducts failed:", error);
    throw new Error("Failed to load master products.");
  }
});

export const createMasterProduct = createServerFn({ method: "POST" })
  .inputValidator((input) => createMasterProductInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { data: categoryRow, error: categoryError } = await (supabaseAdmin as any)
        .from("categories")
        .select("name_en")
        .eq("id", data.categoryId)
        .maybeSingle();

      if (categoryError || !categoryRow?.name_en) {
        throw createDbError(categoryError ?? new Error("Invalid category selected."), "Invalid category selected.");
      }

      const resolvedCategory = resolveMasterProductsCategory(categoryRow.name_en);

      const { data: inserted, error } = await (supabaseAdmin as any)
        .from("master_products")
        .insert({
          product_name: data.name,
          name_fr: data.nameFr,
          name_ar: data.nameAr,
          category_id: data.categoryId,
          category: resolvedCategory,
          measurement_unit: data.measurementUnit,
          popularity_score: data.popularityScore,
          image_url: data.imageUrl,
          is_active: true,
        })
        .select(
          "id, product_name, name_fr, name_ar, category_id, category, measurement_unit, image_url, popularity_score, is_active, created_at",
        )
        .single();

      if (error || !inserted?.id) {
        throw createDbError(error ?? new Error("Master product insert failed."), "Master product insert failed.");
      }

      return inserted as MasterProductRow;
    } catch (error) {
      console.error("createMasterProduct failed:", error);
      throw createDbError(error, "Failed to save master product.");
    }
  });

export const uploadMasterProductImage = createServerFn({ method: "POST" })
  .inputValidator((input) => uploadMasterProductImageInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      if (!data.contentType.startsWith("image/")) {
        throw new Error("Only image uploads are allowed.");
      }

      const commaIndex = data.dataUrl.indexOf(",");
      if (commaIndex === -1) {
        throw new Error("Invalid image payload.");
      }

      const base64Payload = data.dataUrl.slice(commaIndex + 1);
      const bytes = Uint8Array.from(Buffer.from(base64Payload, "base64"));

      const extensionFromName = data.fileName.split(".").pop()?.toLowerCase() ?? "jpg";
      const safeBaseName = data.fileName
        .replace(/\.[^/.]+$/, "")
        .replace(/[^a-zA-Z0-9-_]/g, "-")
        .slice(0, 60);
      const generatedFileName = `${crypto.randomUUID()}-${safeBaseName || "product"}.${extensionFromName}`;
      const path = `master-products/${generatedFileName}`;

      const { data: uploadData, error: uploadError } = await (supabaseAdmin as any).storage
        .from("products")
        .upload(path, bytes, {
          contentType: data.contentType,
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadError || !uploadData?.path) {
        throw new Error(uploadError?.message ?? "Image upload failed.");
      }

      const { data: publicUrlData } = (supabaseAdmin as any).storage.from("products").getPublicUrl(uploadData.path);

      return {
        path: uploadData.path,
        publicUrl: publicUrlData.publicUrl,
      };
    } catch (error) {
      console.error("uploadMasterProductImage failed:", error);
      throw createDbError(error, "Failed to upload product image.");
    }
  });

export const updateMasterProduct = createServerFn({ method: "POST" })
  .inputValidator((input) => updateMasterProductInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { data: categoryRow, error: categoryError } = await (supabaseAdmin as any)
        .from("categories")
        .select("name_en")
        .eq("id", data.categoryId)
        .maybeSingle();

      if (categoryError || !categoryRow?.name_en) {
        throw createDbError(categoryError ?? new Error("Invalid category selected."), "Invalid category selected.");
      }

      const resolvedCategory = resolveMasterProductsCategory(categoryRow.name_en);

      const { data: updated, error } = await (supabaseAdmin as any)
        .from("master_products")
        .update({
          product_name: data.name,
          name_fr: data.nameFr,
          name_ar: data.nameAr,
          category_id: data.categoryId,
          category: resolvedCategory,
          measurement_unit: data.measurementUnit,
          popularity_score: data.popularityScore,
          image_url: data.imageUrl,
        })
        .eq("id", data.id)
        .select(
          "id, product_name, name_fr, name_ar, category_id, category, measurement_unit, image_url, popularity_score, is_active, created_at",
        )
        .single();

      if (error || !updated?.id) {
        throw createDbError(error ?? new Error("Master product update failed."), "Master product update failed.");
      }

      return updated as MasterProductRow;
    } catch (error) {
      console.error("updateMasterProduct failed:", error);
      throw createDbError(error, "Failed to update master product.");
    }
  });

export const archiveMasterProduct = createServerFn({ method: "POST" })
  .inputValidator((input) => archiveMasterProductInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { error } = await (supabaseAdmin as any)
        .from("master_products")
        .update({ is_active: false })
        .eq("id", data.id)
        .eq("is_active", true);

      if (error) {
        throw new Error(error.message);
      }

      return { ok: true };
    } catch (error) {
      console.error("archiveMasterProduct failed:", error);
      throw new Error("Failed to archive master product.");
    }
  });

export const importMasterProducts = createServerFn({ method: "POST" })
  .inputValidator((input) => importMasterProductsInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { data: categories, error: categoriesError } = await (supabaseAdmin as any)
        .from("categories")
        .select("id, name_en, name_fr, name_ar");

      if (categoriesError) {
        throw new Error(categoriesError.message);
      }

      const categoryById = new Map<string, string>();
      const categoryNameById = new Map<string, string>();
      const categoryByName = new Map<string, string>();
      for (const category of (categories ?? []) as Array<{ id: string; name_en: string; name_fr: string | null; name_ar: string | null }>) {
        categoryById.set(category.id, category.id);
        categoryNameById.set(category.id, category.name_en);
        categoryByName.set(category.name_en.trim().toLowerCase(), category.id);
        if (category.name_fr) categoryByName.set(category.name_fr.trim().toLowerCase(), category.id);
        if (category.name_ar) categoryByName.set(category.name_ar.trim().toLowerCase(), category.id);
      }

      const unitAliasMap = new Map<string, MeasurementUnit>([
        ["kg", "Kg"],
        ["liter", "Liter"],
        ["piece", "Piece"],
        ["pack", "Pack"],
        ["gram", "Gram"],
        ["bunch", "Bunch"],
        ["tray", "Tray"],
        ["box", "Box"],
      ]);

      const errors: Array<{ row: number; reason: string }> = [];
      const records = data.rows
        .map((row, index) => {
          const resolvedCategoryId = row.categoryId
            ? categoryById.get(row.categoryId)
            : row.categoryName
              ? categoryByName.get(row.categoryName.trim().toLowerCase())
              : null;

          if (!resolvedCategoryId) {
            errors.push({ row: index + 1, reason: "category_id/category name could not be resolved" });
            return null;
          }

          const categoryName = categoryNameById.get(resolvedCategoryId);
          if (!categoryName) {
            errors.push({ row: index + 1, reason: "category does not match master_products enum" });
            return null;
          }

          const resolvedCategory = resolveMasterProductsCategory(categoryName);

          const resolvedUnit = row.measurementUnit ?? unitAliasMap.get((row.unitId ?? "").trim().toLowerCase());
          if (!resolvedUnit) {
            errors.push({ row: index + 1, reason: "unit_id/measurement unit is invalid" });
            return null;
          }

          return {
            product_name: row.name.trim(),
            name_fr: (row.nameFr ?? row.name).trim(),
            name_ar: (row.nameAr ?? row.name).trim(),
            category_id: resolvedCategoryId,
            category: resolvedCategory,
            measurement_unit: resolvedUnit,
            popularity_score: row.popularityScore ?? 0,
            image_url: row.imageUrl ?? null,
            is_active: true,
          };
        })
        .filter((value): value is NonNullable<typeof value> => value !== null);

      if (errors.length > 0) {
        throw new Error(`Import validation failed: ${JSON.stringify(errors.slice(0, 20))}`);
      }

      const { error } = await (supabaseAdmin as any).from("master_products").upsert(records, {
        onConflict: "product_name",
      });

      if (error) {
        throw new Error(error.message);
      }

      return { ok: true, imported: records.length };
    } catch (error) {
      console.error("importMasterProducts failed:", error);
      throw createDbError(error, "Failed to import master products.");
    }
  });

function getCurrentVendorQuery(phoneNumber: string) {
  return (supabaseAdmin as any)
    .from("vendors")
    .select("id, store_name, vendor_type, assigned_categories")
    .eq("is_active", true)
    .eq("phone_number", phoneNumber)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}

async function resolveVendorForRequest(userId?: string, phoneNumber?: string) {
  if (phoneNumber && userId) {
    const { data: candidates, error: candidatesError } = await (supabaseAdmin as any)
      .from("vendors")
      .select("id, store_name, vendor_type, assigned_categories, user_id, phone_number, created_at")
      .eq("is_active", true)
      .or(`user_id.eq.${userId},phone_number.eq.${phoneNumber}`)
      .order("created_at", { ascending: false });

    if (candidatesError) {
      throw new Error(candidatesError.message);
    }

    const rows = (candidates ?? []) as Array<
      VendorRow & {
        user_id?: string | null;
        phone_number?: string | null;
        created_at?: string | null;
      }
    >;

    const exactMatch = rows.find((row) => row.user_id === userId && row.phone_number === phoneNumber);
    if (exactMatch?.id) {
      return exactMatch;
    }

    const phoneMatch = rows.find((row) => row.phone_number === phoneNumber);
    if (phoneMatch?.id) {
      return phoneMatch;
    }

    const userMatch = rows.find((row) => row.user_id === userId);
    if (userMatch?.id) {
      return userMatch;
    }
  }

  if (phoneNumber) {
    const { data: byPhone, error: byPhoneError } = await getCurrentVendorQuery(phoneNumber);
    if (byPhoneError) {
      throw new Error(byPhoneError.message);
    }

    if (byPhone?.id) {
      return byPhone as VendorRow;
    }
  }

  if (userId) {
    const { data: byUser, error: byUserError } = await (supabaseAdmin as any)
      .from("vendors")
      .select("id, store_name, vendor_type, assigned_categories")
      .eq("is_active", true)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (byUserError) {
      throw new Error(byUserError.message);
    }

    if (byUser?.id) {
      return byUser as VendorRow;
    }
  }

  throw new Error("No active vendor available.");
}

export const getVendorInventoryData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => vendorInventoryInputSchema.parse(input))
  .handler(async ({ data, context }) => {
  try {
    const vendor = await resolveVendorForRequest(context.userId, data.phoneNumber);
    const resolvedVendorType = normalizeVendorType(vendor?.vendor_type);
    const resolvedAssignedCategories =
      resolvedVendorType === "specialized" ? normalizeAssignedCategoryIds(vendor?.assigned_categories) : [];

    const shouldFallbackToAllProducts = resolvedVendorType === "specialized" && resolvedAssignedCategories.length === 0;

    const fetchMasterProducts = async (categoryIds?: string[]) => {
      const query = (supabaseAdmin as any)
        .from("master_products")
        .select("id, product_name, name_fr, name_ar, category_id, category, measurement_unit, image_url, created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (categoryIds && categoryIds.length > 0) {
        query.in("category_id", categoryIds);
      }

      return query;
    };

    const [initialMasterResult, vendorProductsResult] = await Promise.all([
      resolvedVendorType === "specialized" && !shouldFallbackToAllProducts
        ? fetchMasterProducts(resolvedAssignedCategories)
        : fetchMasterProducts(),
      (supabaseAdmin as any)
        .from("vendor_products")
        .select("id, master_product_id, vendor_price, is_available, is_flash_sale, flash_sale_price, flash_sale_end_time")
        .eq("vendor_id", vendor.id),
    ]);

    let masterProducts = initialMasterResult.data as MasterProductRow[] | null;
    const masterError = initialMasterResult.error;
    const vendorProducts = vendorProductsResult.data as VendorProductRow[] | null;
    const vendorProductsError = vendorProductsResult.error;

    if (masterError) {
      throw new Error(masterError.message);
    }

    console.log("Fetched Master Products:", {
      vendorId: vendor.id,
      vendorType: resolvedVendorType,
      assignedCategories: resolvedAssignedCategories,
      fallbackToAllProducts: shouldFallbackToAllProducts,
      count: (masterProducts ?? []).length,
      error: masterError?.message ?? null,
    });

    if (vendorProductsError) {
      throw new Error(vendorProductsError.message);
    }

    if (resolvedVendorType === "specialized" && resolvedAssignedCategories.length > 0 && (masterProducts ?? []).length === 0) {
      const { data: fallbackMasterProducts, error: fallbackMasterError } = await fetchMasterProducts();
      if (fallbackMasterError) {
        throw new Error(fallbackMasterError.message);
      }
      masterProducts = (fallbackMasterProducts ?? []) as MasterProductRow[];
    }

    const vendorMap = new Map<string, VendorProductRow>(
      (vendorProducts ?? []).map((row) => [row.master_product_id, row]),
    );

    return {
      vendor: {
        ...(vendor as VendorRow),
        vendor_type: resolvedVendorType,
      },
      products: ((masterProducts ?? []) as MasterProductRow[]).map((masterProduct) => {
        const linked = vendorMap.get(masterProduct.id);
        return {
          id: masterProduct.id,
          name: masterProduct.product_name,
          nameFr: masterProduct.name_fr,
          nameAr: masterProduct.name_ar,
          categoryId: masterProduct.category_id,
          category: masterProduct.category,
          measurementUnit: masterProduct.measurement_unit,
          imageUrl: masterProduct.image_url,
          vendorProductId: linked?.id ?? null,
          vendorPrice: Number(linked?.vendor_price ?? 0),
          isAvailable: linked?.is_available ?? false,
          isFlashSale: linked?.is_flash_sale ?? false,
          flashSalePrice: linked?.flash_sale_price != null ? Number(linked.flash_sale_price) : null,
          flashSaleEndTime: linked?.flash_sale_end_time ?? null,
        };
      }),
    };
  } catch (error) {
    console.error("getVendorInventoryData failed:", error);
    throw new Error(error instanceof Error ? error.message : "Failed to load vendor inventory.");
  }
});

export const upsertVendorInventoryItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => upsertVendorProductInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const vendor = await resolveVendorForRequest(context.userId, data.phoneNumber);

      const { error } = await (supabaseAdmin as any).from("vendor_products").upsert(
        {
          vendor_id: vendor.id,
          master_product_id: data.masterProductId,
          vendor_price: data.vendorPrice,
          is_available: data.isAvailable,
        },
        {
          onConflict: "vendor_id,master_product_id",
        },
      );

      if (error) {
        throw new Error(error.message);
      }

      return { ok: true };
    } catch (error) {
      console.error("upsertVendorInventoryItem failed:", error);
      throw new Error("Failed to save vendor inventory item.");
    }
  });

export const updateVendorFlashSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => updateVendorFlashSaleInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const vendor = await resolveVendorForRequest(context.userId, data.phoneNumber);

      if (data.enabled) {
        if (data.flashSalePrice == null || data.flashSaleEndTime == null) {
          throw new Error("Flash sale price and end time are required when enabling a flash sale.");
        }

        const endTime = new Date(data.flashSaleEndTime);
        if (Number.isNaN(endTime.getTime()) || endTime.getTime() <= Date.now()) {
          throw new Error("Flash sale end time must be in the future.");
        }
      }

      const updatePayload = data.enabled
        ? {
            is_flash_sale: true,
            flash_sale_price: data.flashSalePrice,
            flash_sale_end_time: data.flashSaleEndTime,
          }
        : {
            is_flash_sale: false,
            flash_sale_price: null,
            flash_sale_end_time: null,
          };

      const { error } = await (supabaseAdmin as any)
        .from("vendor_products")
        .update(updatePayload)
        .eq("vendor_id", vendor.id)
        .eq("master_product_id", data.masterProductId);

      if (error) {
        throw new Error(error.message);
      }

      return { ok: true };
    } catch (error) {
      console.error("updateVendorFlashSale failed:", error);
      throw new Error(error instanceof Error ? error.message : "Failed to update flash sale.");
    }
  });

export const listActiveFlashDeals = createServerFn({ method: "POST" })
  .inputValidator((input) => activeFlashDealsInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const nowIso = new Date().toISOString();
      const vendorIds = await getNeighborhoodVendorIds(data.neighborhoodId);
      if (vendorIds.length === 0) {
        return [] as Array<{
          id: string;
          name: string;
          nameFr: string | null;
          nameAr: string | null;
          measurementUnit: MeasurementUnit;
          imageUrl: string | null;
          vendorPrice: number;
          flashSalePrice: number;
          flashSaleEndTime: string;
        }>;
      }

      const { data: rows, error } = await (supabaseAdmin as any)
        .from("vendor_products")
        .select(
          "vendor_id, vendor_price, flash_sale_price, flash_sale_end_time, master_products:master_product_id(id, product_name, name_fr, name_ar, measurement_unit, image_url, is_active)",
        )
        .in("vendor_id", vendorIds)
        .eq("is_available", true)
        .eq("is_flash_sale", true)
        .gt("flash_sale_end_time", nowIso)
        .eq("master_products.is_active", true)
        .order("flash_sale_end_time", { ascending: true })
        .limit(4);

      if (error) {
        throw new Error(error.message);
      }

      return ((rows ?? []) as Array<{
        vendor_id: string;
        vendor_price: number;
        flash_sale_price: number | null;
        flash_sale_end_time: string | null;
        master_products: {
          id: string;
          product_name: string;
          name_fr: string | null;
          name_ar: string | null;
          measurement_unit: MeasurementUnit;
          image_url: string | null;
          is_active: boolean;
        } | null;
      }>)
        .filter((row) => !!row.master_products && row.flash_sale_price != null && !!row.flash_sale_end_time)
        .map((row) => ({
          id: row.master_products!.id,
          vendorId: row.vendor_id,
          name: row.master_products!.product_name,
          nameFr: row.master_products!.name_fr,
          nameAr: row.master_products!.name_ar,
          measurementUnit: row.master_products!.measurement_unit,
          imageUrl: row.master_products!.image_url,
          vendorPrice: Number(row.vendor_price ?? 0),
          flashSalePrice: Number(row.flash_sale_price!),
          flashSaleEndTime: row.flash_sale_end_time!,
        }));
    } catch (error) {
      console.error("listActiveFlashDeals failed:", error);
      throw new Error("Failed to load flash deals.");
    }
  });

export const getCustomerCatalogByNeighborhood = createServerFn({ method: "POST" })
  .inputValidator((input) => customerCatalogInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const nowIso = new Date().toISOString();
      const vendorIds = await getNeighborhoodVendorIds(data.neighborhoodId);
      if (vendorIds.length === 0) {
        return {
          vendor: null,
          items: [] as Array<{
            id: string;
            vendorId: string;
            name: string;
            nameFr: string | null;
            nameAr: string | null;
            category: ProductCategory;
            measurementUnit: MeasurementUnit;
            imageUrl: string | null;
            popularityScore: number;
            vendorPrice: number;
            isAvailable: boolean;
          }>,
          hasMore: false,
        };
      }

      const { data: vendor, error: vendorError } = await (supabaseAdmin as any)
        .from("vendors")
        .select("id, store_name")
        .in("id", vendorIds)
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (vendorError || !vendor?.id) {
        return {
          vendor: null,
          items: [] as Array<{
            id: string;
            vendorId: string;
            name: string;
            nameFr: string | null;
            nameAr: string | null;
            category: ProductCategory;
            measurementUnit: MeasurementUnit;
            imageUrl: string | null;
            popularityScore: number;
            vendorPrice: number;
            isAvailable: boolean;
          }>,
          hasMore: false,
        };
      }

      const from = (data.page - 1) * data.pageSize;
      const to = from + data.pageSize;

      const { data: rows, error: rowsError } = await (supabaseAdmin as any)
        .from("vendor_products")
        .select(
          "vendor_id, vendor_price, is_available, master_products:master_product_id(id, product_name, name_fr, name_ar, category_id, category, measurement_unit, image_url, popularity_score, is_active)",
        )
        .in("vendor_id", vendorIds)
        .eq("is_available", true)
        .or(`is_flash_sale.is.false,is_flash_sale.is.null,and(is_flash_sale.eq.true,flash_sale_end_time.lte.${nowIso})`)
        .eq("master_products.is_active", true)
        .order("popularity_score", { foreignTable: "master_products", ascending: false })
        .order("created_at", { foreignTable: "master_products", ascending: false })
        .range(from, to);

      if (rowsError) {
        throw new Error(rowsError.message);
      }

      return {
        vendor: vendor as VendorRow,
        items: ((rows ?? []) as Array<{
          vendor_id: string;
          vendor_price: number;
          is_available: boolean;
          master_products: {
            id: string;
            product_name: string;
            name_fr: string | null;
            name_ar: string | null;
            category_id: string | null;
            category: ProductCategory;
            measurement_unit: MeasurementUnit;
            image_url: string | null;
            popularity_score: number;
            is_active: boolean;
          } | null;
        }>)
          .filter((row) => !!row.master_products)
          .slice(0, data.pageSize)
          .map((row) => ({
            id: row.master_products!.id,
            vendorId: row.vendor_id,
            name: row.master_products!.product_name,
            nameFr: row.master_products!.name_fr,
            nameAr: row.master_products!.name_ar,
            categoryId: row.master_products!.category_id,
            category: row.master_products!.category,
            measurementUnit: row.master_products!.measurement_unit,
            imageUrl: row.master_products!.image_url,
            popularityScore: Number(row.master_products!.popularity_score ?? 0),
            vendorPrice: Number(row.vendor_price ?? 0),
            isAvailable: row.is_available,
          })),
        hasMore: (rows?.length ?? 0) > data.pageSize,
      };
    } catch (error) {
      console.error("getCustomerCatalogByNeighborhood failed:", error);
      throw new Error("Failed to load marketplace products.");
    }
  });

export const getCustomerProductDetail = createServerFn({ method: "POST" })
  .inputValidator((input) => customerProductDetailInputSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      let vendorIds: string[] | null = null;

      if (data.neighborhoodId) {
        vendorIds = await getNeighborhoodVendorIds(data.neighborhoodId);
        if (vendorIds.length === 0) {
          return null;
        }
      }

      const productQuery = (supabaseAdmin as any)
        .from("vendor_products")
        .select(
          "vendor_id, vendor_price, is_available, master_products:master_product_id(id, product_name, name_fr, name_ar, category_id, category, measurement_unit, image_url, popularity_score, is_active)",
        )
        .eq("master_product_id", data.productId)
        .eq("is_available", true)
        .eq("master_products.is_active", true)
        .limit(1)
        .maybeSingle();

      if (vendorIds) {
        productQuery.in("vendor_id", vendorIds);
      }

      const { data: row, error } = await productQuery;

      if (error) {
        throw new Error(error.message);
      }

      if (!row?.master_products) {
        return null;
      }

      return {
        id: row.master_products.id,
        vendorId: row.vendor_id,
        name: row.master_products.product_name,
        nameFr: row.master_products.name_fr,
        nameAr: row.master_products.name_ar,
        categoryId: row.master_products.category_id,
        category: row.master_products.category,
        measurementUnit: row.master_products.measurement_unit,
        imageUrl: row.master_products.image_url,
        popularityScore: Number(row.master_products.popularity_score ?? 0),
        vendorPrice: Number(row.vendor_price ?? 0),
        isAvailable: row.is_available,
      };
    } catch (error) {
      console.error("getCustomerProductDetail failed:", error);
      throw new Error("Failed to load product details.");
    }
  });

export type MeasurementUnit = z.infer<typeof measurementUnitSchema>;
export type ProductCategory = z.infer<typeof productCategorySchema>;