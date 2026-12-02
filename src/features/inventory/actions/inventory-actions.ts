"use server";

import { prisma } from "@/shared/lib/prisma";
import { safeRevalidatePath } from "@/shared/lib/safe-revalidate";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { resolveBranch } from "@/shared/lib/resolve-branch";

export interface InventoryBranchOption {
  id: string;
  code: string;
  name: string;
}

export interface InventoryProductItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  costPrice: number;
  sellingPrice: number | null;
  createdAt: Date;
  updatedAt: Date;
  _count: {
    branchInventories: number;
    serviceConsumables: number;
  };
}

export interface BranchInventoryItem {
  id: string;
  branchId: string;
  productId: string;
  quantity: number;
  reorderLevel: number;
  updatedAt: Date;
  branch: {
    id: string;
    code: string;
    name: string;
  };
  product: {
    id: string;
    code: string;
    name: string;
    unit: string;
    costPrice: number;
    sellingPrice: number | null;
  };
}

export interface ServiceConsumableItem {
  id: string;
  serviceId: string;
  productId: string;
  quantity: number;
  createdAt: Date;
  updatedAt: Date;
  service: {
    id: string;
    code: string;
    name: string;
    durationMinutes: number;
    category: {
      id: string;
      name: string;
    };
  };
  product: {
    id: string;
    code: string;
    name: string;
    unit: string;
    costPrice: number;
  };
}

export interface ServiceOption {
  id: string;
  code: string;
  name: string;
  durationMinutes: number;
  category: {
    id: string;
    name: string;
  };
}

export interface InventoryWorkspaceData {
  inventory: BranchInventoryItem[];
  lowStockAlerts: BranchInventoryItem[];
  totalItems: number;
  criticalCount: number;
  products: InventoryProductItem[];
  consumables: ServiceConsumableItem[];
  branches: InventoryBranchOption[];
  services: ServiceOption[];
  currentUserRole: string;
  currentBranchId: string | null;
}

export interface BranchInventoryInput {
  branchId: string;
  productId: string;
  quantity: number;
  reorderLevel: number;
}

export interface ProductInput {
  code?: string;
  name: string;
  unit: string;
  costPrice: number;
  sellingPrice?: number | null;
  initInBranches?: boolean;
  initialQuantity?: number;
  initialReorderLevel?: number;
}

export interface ServiceConsumableInput {
  serviceId: string;
  productId: string;
  quantity: number;
}

type AdminSession = NonNullable<Awaited<ReturnType<typeof getCurrentSessionAction>>>;

async function requireInventoryAdminSession(): Promise<
  { session: AdminSession; error?: never } | { session?: never; error: string }
> {
  const session = await getCurrentSessionAction();
  if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER"].includes(session.role)) {
    return {
      error: "Unauthorized access: Chỉ Hội Đồng Quản Trị hoặc Giám Đốc Chi Nhánh mới được quản trị kho tinh dầu và định mức.",
    };
  }
  return { session };
}

async function resolveScopedBranchId(
  session: AdminSession,
  requestedBranchId?: string | null
): Promise<{ branchId: string | null; error?: never } | { branchId?: never; error: string }> {
  if (session.role !== "SUPER_ADMIN") {
    if (!session.branchId) {
      return { error: "Tài khoản quản lý chưa được gán chi nhánh phụ trách." };
    }
    if (requestedBranchId && requestedBranchId !== "ALL") {
      const matched = await resolveBranch(requestedBranchId);
      const requestedResolved = matched?.id ?? requestedBranchId;
      if (requestedResolved !== session.branchId) {
        return { error: "Bạn chỉ có quyền thao tác trên kho của chi nhánh mình phụ trách." };
      }
    }
    return { branchId: session.branchId };
  }

  if (!requestedBranchId || requestedBranchId === "ALL") {
    return { branchId: null };
  }

  const matched = await resolveBranch(requestedBranchId);
  if (!matched) {
    return { error: "Không tìm thấy chi nhánh được chọn." };
  }
  return { branchId: matched.id };
}

function parseNumberField(
  raw: unknown,
  label: string,
  opts: { allowZero?: boolean } = {}
): { value: number; error?: never } | { value?: never; error: string } {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) {
    return { error: `${label} phải là một số hợp lệ.` };
  }
  if (opts.allowZero ? num < 0 : num <= 0) {
    return {
      error: opts.allowZero
        ? `${label} không được nhỏ hơn 0.`
        : `${label} phải lớn hơn 0.`,
    };
  }
  return { value: num };
}

function buildProductSlugCode(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 14);
  const suffix = Math.floor(100 + Math.random() * 900);
  return `NL-${slug || "ITEM"}-${suffix}`;
}

function revalidateInventoryViews() {
  safeRevalidatePath("/admin/inventory");
  safeRevalidatePath("/admin/dashboard");
  safeRevalidatePath("/admin/services");
  safeRevalidatePath("/admin/appointments");
}

export async function getInventoryWorkspaceAction(branchId?: string): Promise<{
  success: boolean;
  data?: InventoryWorkspaceData;
  error?: string;
}> {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };
    const { session } = auth;

    const scoped = await resolveScopedBranchId(session, branchId);
    if (scoped.error) return { success: false, error: scoped.error };

    const inventoryWhere = scoped.branchId ? { branchId: scoped.branchId } : {};
    const branchWhere =
      session.role !== "SUPER_ADMIN" && session.branchId
        ? { id: session.branchId, status: "ACTIVE" }
        : { status: "ACTIVE" };

    const [inventory, products, consumables, branches, services] = await Promise.all([
      prisma.branchInventory.findMany({
        where: inventoryWhere,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          product: {
            select: {
              id: true,
              code: true,
              name: true,
              unit: true,
              costPrice: true,
              sellingPrice: true,
            },
          },
        },
        orderBy: [{ quantity: "asc" }, { product: { name: "asc" } }],
      }),
      prisma.product.findMany({
        include: {
          _count: {
            select: {
              branchInventories: true,
              serviceConsumables: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.serviceConsumable.findMany({
        include: {
          service: {
            select: {
              id: true,
              code: true,
              name: true,
              durationMinutes: true,
              category: { select: { id: true, name: true } },
            },
          },
          product: {
            select: {
              id: true,
              code: true,
              name: true,
              unit: true,
              costPrice: true,
            },
          },
        },
        orderBy: [{ service: { name: "asc" } }, { product: { name: "asc" } }],
      }),
      prisma.branch.findMany({
        where: branchWhere,
        select: { id: true, code: true, name: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.service.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          durationMinutes: true,
          category: { select: { id: true, name: true } },
        },
        orderBy: { name: "asc" },
      }),
    ]);

    const lowStockAlerts = inventory.filter((item) => item.quantity <= item.reorderLevel);

    return {
      success: true,
      data: {
        inventory,
        lowStockAlerts,
        totalItems: inventory.length,
        criticalCount: lowStockAlerts.length,
        products,
        consumables,
        branches,
        services,
        currentUserRole: session.role,
        currentBranchId: session.branchId ?? null,
      },
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể tải dữ liệu kho tinh dầu.";
    return { success: false, error: message };
  }
}

export async function createBranchInventoryAction(input: BranchInventoryInput) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const scoped = await resolveScopedBranchId(auth.session, input.branchId);
    if (scoped.error) return { success: false, error: scoped.error };
    if (!scoped.branchId) {
      return { success: false, error: "Vui lòng chọn chi nhánh cụ thể để thêm tồn kho." };
    }

    if (!input.productId) {
      return { success: false, error: "Vui lòng chọn tinh dầu hoặc dược liệu." };
    }

    const qtyCheck = parseNumberField(input.quantity, "Số lượng tồn kho", { allowZero: true });
    if (qtyCheck.error !== undefined) return { success: false, error: qtyCheck.error };

    const reorderCheck = parseNumberField(input.reorderLevel, "Ngưỡng tối thiểu", { allowZero: true });
    if (reorderCheck.error !== undefined) return { success: false, error: reorderCheck.error };

    const [product, existing] = await Promise.all([
      prisma.product.findUnique({ where: { id: input.productId } }),
      prisma.branchInventory.findUnique({
        where: {
          branchId_productId: {
            branchId: scoped.branchId,
            productId: input.productId,
          },
        },
      }),
    ]);

    if (!product) {
      return { success: false, error: "Không tìm thấy tinh dầu hoặc dược liệu đã chọn." };
    }

    if (existing) {
      return {
        success: false,
        error: `Mặt hàng "${product.name}" đã tồn tại trong kho chi nhánh này. Vui lòng chọn Sửa để cập nhật số lượng hoặc ngưỡng cảnh báo.`,
      };
    }

    const created = await prisma.branchInventory.create({
      data: {
        branchId: scoped.branchId,
        productId: input.productId,
        quantity: qtyCheck.value,
        reorderLevel: reorderCheck.value,
      },
      include: { branch: true, product: true },
    });

    revalidateInventoryViews();

    return {
      success: true,
      data: created,
      message: `Đã thêm "${created.product.name}" vào kho ${created.branch.name.replace("Plumeria ", "")}.`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể thêm tồn kho chi nhánh.";
    return { success: false, error: message };
  }
}

export async function updateBranchInventoryAction(
  id: string,
  input: { quantity: number; reorderLevel: number }
) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const qtyCheck = parseNumberField(input.quantity, "Số lượng tồn kho", { allowZero: true });
    if (qtyCheck.error !== undefined) return { success: false, error: qtyCheck.error };

    const reorderCheck = parseNumberField(input.reorderLevel, "Ngưỡng tối thiểu", { allowZero: true });
    if (reorderCheck.error !== undefined) return { success: false, error: reorderCheck.error };

    const existing = await prisma.branchInventory.findUnique({
      where: { id },
      include: { branch: true, product: true },
    });

    if (!existing) {
      return { success: false, error: "Không tìm thấy bản ghi tồn kho cần chỉnh sửa." };
    }

    if (
      auth.session.role === "BRANCH_MANAGER" &&
      auth.session.branchId !== existing.branchId
    ) {
      return { success: false, error: "Bạn chỉ có quyền cập nhật kho của chi nhánh mình phụ trách." };
    }

    const updated = await prisma.branchInventory.update({
      where: { id },
      data: {
        quantity: qtyCheck.value,
        reorderLevel: reorderCheck.value,
      },
      include: { branch: true, product: true },
    });

    revalidateInventoryViews();

    return {
      success: true,
      data: updated,
      message: `Đã cập nhật tồn kho "${updated.product.name}" (${updated.quantity} ${updated.product.unit}).`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể cập nhật tồn kho.";
    return { success: false, error: message };
  }
}

export async function deleteBranchInventoryAction(id: string) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const existing = await prisma.branchInventory.findUnique({
      where: { id },
      include: { branch: true, product: true },
    });

    if (!existing) {
      return { success: false, error: "Không tìm thấy bản ghi tồn kho cần xóa." };
    }

    if (
      auth.session.role === "BRANCH_MANAGER" &&
      auth.session.branchId !== existing.branchId
    ) {
      return { success: false, error: "Bạn chỉ có quyền xóa mặt hàng khỏi kho của chi nhánh mình phụ trách." };
    }

    await prisma.branchInventory.delete({ where: { id } });

    revalidateInventoryViews();

    return {
      success: true,
      message: `Đã gỡ "${existing.product.name}" khỏi kho ${existing.branch.name.replace("Plumeria ", "")}.`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể xóa bản ghi tồn kho.";
    return { success: false, error: message };
  }
}

export async function createProductAction(input: ProductInput) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const name = input.name?.trim();
    const unit = input.unit?.trim();
    if (!name) return { success: false, error: "Vui lòng nhập tên tinh dầu hoặc dược liệu." };
    if (!unit) return { success: false, error: "Vui lòng nhập đơn vị tính (ml, g, chai, bộ...)." };

    const costCheck = parseNumberField(input.costPrice, "Giá vốn", { allowZero: true });
    if (costCheck.error !== undefined) return { success: false, error: costCheck.error };

    let sellingPrice: number | null = null;
    if (input.sellingPrice !== undefined && input.sellingPrice !== null && String(input.sellingPrice) !== "") {
      const sellCheck = parseNumberField(input.sellingPrice, "Giá bán", { allowZero: true });
      if (sellCheck.error !== undefined) return { success: false, error: sellCheck.error };
      sellingPrice = sellCheck.value;
    }

    let initialQuantity = 0;
    let initialReorderLevel = 10;
    if (input.initInBranches) {
      const initQtyCheck = parseNumberField(input.initialQuantity ?? 0, "Tồn kho ban đầu", { allowZero: true });
      if (initQtyCheck.error !== undefined) return { success: false, error: initQtyCheck.error };
      const initReorderCheck = parseNumberField(input.initialReorderLevel ?? 10, "Ngưỡng cảnh báo ban đầu", { allowZero: true });
      if (initReorderCheck.error !== undefined) return { success: false, error: initReorderCheck.error };
      initialQuantity = initQtyCheck.value;
      initialReorderLevel = initReorderCheck.value;
    }

    let code = input.code?.trim().toUpperCase().replace(/\s+/g, "-");
    if (code) {
      const duplicate = await prisma.product.findUnique({ where: { code } });
      if (duplicate) {
        return { success: false, error: `Mã dược liệu "${code}" đã tồn tại. Vui lòng chọn mã khác.` };
      }
    } else {
      code = buildProductSlugCode(name);
      const existing = await prisma.product.findUnique({ where: { code } });
      if (existing) {
        code = `${code}-${Math.floor(10 + Math.random() * 89)}`;
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          code,
          name,
          unit,
          costPrice: costCheck.value,
          sellingPrice,
        },
      });

      if (input.initInBranches) {
        const targetBranches =
          auth.session.role === "SUPER_ADMIN"
            ? await tx.branch.findMany({
                where: { status: "ACTIVE" },
                select: { id: true },
              })
            : auth.session.branchId
            ? [{ id: auth.session.branchId }]
            : [];

        if (targetBranches.length > 0) {
          await tx.branchInventory.createMany({
            data: targetBranches.map((b) => ({
              branchId: b.id,
              productId: product.id,
              quantity: initialQuantity,
              reorderLevel: initialReorderLevel,
            })),
            skipDuplicates: true,
          });
        }
      }

      return product;
    });

    revalidateInventoryViews();

    return {
      success: true,
      data: created,
      message: `Đã thêm dược liệu "${created.name}" (${created.code}).`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể thêm tinh dầu / dược liệu.";
    return { success: false, error: message };
  }
}

export async function updateProductAction(id: string, input: Partial<ProductInput>) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) {
      return { success: false, error: "Không tìm thấy tinh dầu / dược liệu cần chỉnh sửa." };
    }

    const name = input.name !== undefined ? input.name.trim() : existing.name;
    const unit = input.unit !== undefined ? input.unit.trim() : existing.unit;
    if (!name) return { success: false, error: "Tên tinh dầu / dược liệu không được để trống." };
    if (!unit) return { success: false, error: "Đơn vị tính không được để trống." };

    let costPrice = existing.costPrice;
    if (input.costPrice !== undefined) {
      const costCheck = parseNumberField(input.costPrice, "Giá vốn", { allowZero: true });
      if (costCheck.error !== undefined) return { success: false, error: costCheck.error };
      costPrice = costCheck.value;
    }

    let sellingPrice = existing.sellingPrice;
    if (input.sellingPrice !== undefined) {
      if (input.sellingPrice === null || String(input.sellingPrice) === "") {
        sellingPrice = null;
      } else {
        const sellCheck = parseNumberField(input.sellingPrice, "Giá bán", { allowZero: true });
        if (sellCheck.error !== undefined) return { success: false, error: sellCheck.error };
        sellingPrice = sellCheck.value;
      }
    }

    let code = existing.code;
    if (input.code !== undefined && input.code.trim()) {
      code = input.code.trim().toUpperCase().replace(/\s+/g, "-");
      const conflict = await prisma.product.findFirst({
        where: { code, id: { not: id } },
      });
      if (conflict) {
        return { success: false, error: `Mã dược liệu "${code}" đã được sử dụng cho mặt hàng khác.` };
      }
    }

    const updated = await prisma.product.update({
      where: { id },
      data: {
        code,
        name,
        unit,
        costPrice,
        sellingPrice,
      },
    });

    revalidateInventoryViews();

    return {
      success: true,
      data: updated,
      message: `Đã cập nhật thông tin "${updated.name}".`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể cập nhật tinh dầu / dược liệu.";
    return { success: false, error: message };
  }
}

export async function deleteProductAction(id: string) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        branchInventories: { select: { branchId: true } },
        _count: {
          select: {
            branchInventories: true,
            serviceConsumables: true,
          },
        },
      },
    });

    if (!product) {
      return { success: false, error: "Không tìm thấy tinh dầu / dược liệu cần xóa." };
    }

    if (auth.session.role === "BRANCH_MANAGER") {
      const usedInOtherBranch = product.branchInventories.some(
        (bi) => bi.branchId !== auth.session.branchId
      );
      if (usedInOtherBranch || product._count.serviceConsumables > 0) {
        return {
          success: false,
          error: "Dược liệu này đang được sử dụng tại chi nhánh khác hoặc trong định mức dịch vụ toàn chuỗi. Chỉ Hội Đồng Quản Trị mới có quyền xóa danh mục gốc.",
        };
      }
    }

    await prisma.product.delete({ where: { id } });

    revalidateInventoryViews();

    return {
      success: true,
      message: `Đã xóa "${product.name}" khỏi danh mục tinh dầu & dược liệu.`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể xóa tinh dầu / dược liệu.";
    return { success: false, error: message };
  }
}

export async function createServiceConsumableAction(input: ServiceConsumableInput) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    if (!input.serviceId) return { success: false, error: "Vui lòng chọn liệu trình dịch vụ." };
    if (!input.productId) return { success: false, error: "Vui lòng chọn tinh dầu hoặc dược liệu." };

    const qtyCheck = parseNumberField(input.quantity, "Định mức tiêu hao", { allowZero: false });
    if (qtyCheck.error !== undefined) return { success: false, error: qtyCheck.error };

    const [service, product, existing] = await Promise.all([
      prisma.service.findUnique({ where: { id: input.serviceId } }),
      prisma.product.findUnique({ where: { id: input.productId } }),
      prisma.serviceConsumable.findUnique({
        where: {
          serviceId_productId: {
            serviceId: input.serviceId,
            productId: input.productId,
          },
        },
      }),
    ]);

    if (!service) return { success: false, error: "Không tìm thấy liệu trình dịch vụ đã chọn." };
    if (!product) return { success: false, error: "Không tìm thấy tinh dầu / dược liệu đã chọn." };
    if (existing) {
      return {
        success: false,
        error: `Dịch vụ "${service.name}" đã có định mức cho "${product.name}". Vui lòng dùng nút Sửa để điều chỉnh số lượng.`,
      };
    }

    const created = await prisma.serviceConsumable.create({
      data: {
        serviceId: input.serviceId,
        productId: input.productId,
        quantity: qtyCheck.value,
      },
      include: {
        service: { include: { category: true } },
        product: true,
      },
    });

    revalidateInventoryViews();

    return {
      success: true,
      data: created,
      message: `Đã thêm định mức ${created.quantity} ${created.product.unit} "${created.product.name}" cho liệu trình "${created.service.name}".`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể tạo định mức tiêu hao.";
    return { success: false, error: message };
  }
}

export async function updateServiceConsumableAction(
  id: string,
  input: Partial<ServiceConsumableInput>
) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const existing = await prisma.serviceConsumable.findUnique({
      where: { id },
      include: { service: true, product: true },
    });
    if (!existing) {
      return { success: false, error: "Không tìm thấy định mức tiêu hao cần cập nhật." };
    }

    const targetServiceId = input.serviceId || existing.serviceId;
    const targetProductId = input.productId || existing.productId;
    const quantity =
      input.quantity !== undefined ? input.quantity : existing.quantity;

    const qtyCheck = parseNumberField(quantity, "Định mức tiêu hao", { allowZero: false });
    if (qtyCheck.error !== undefined) return { success: false, error: qtyCheck.error };

    if (targetServiceId !== existing.serviceId || targetProductId !== existing.productId) {
      const conflict = await prisma.serviceConsumable.findFirst({
        where: {
          serviceId: targetServiceId,
          productId: targetProductId,
          id: { not: id },
        },
      });
      if (conflict) {
        return {
          success: false,
          error: "Liệu trình và dược liệu này đã có định mức trùng lặp.",
        };
      }
    }

    const updated = await prisma.serviceConsumable.update({
      where: { id },
      data: {
        serviceId: targetServiceId,
        productId: targetProductId,
        quantity: qtyCheck.value,
      },
      include: {
        service: { include: { category: true } },
        product: true,
      },
    });

    revalidateInventoryViews();

    return {
      success: true,
      data: updated,
      message: `Đã cập nhật định mức "${updated.product.name}" (${updated.quantity} ${updated.product.unit}) cho "${updated.service.name}".`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể cập nhật định mức tiêu hao.";
    return { success: false, error: message };
  }
}

export async function deleteServiceConsumableAction(id: string) {
  try {
    const auth = await requireInventoryAdminSession();
    if (!auth.session) return { success: false, error: auth.error };

    const existing = await prisma.serviceConsumable.findUnique({
      where: { id },
      include: { service: true, product: true },
    });
    if (!existing) {
      return { success: false, error: "Không tìm thấy định mức tiêu hao cần xóa." };
    }

    await prisma.serviceConsumable.delete({ where: { id } });

    revalidateInventoryViews();

    return {
      success: true,
      message: `Đã xóa định mức "${existing.product.name}" khỏi liệu trình "${existing.service.name}".`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Không thể xóa định mức tiêu hao.";
    return { success: false, error: message };
  }
}
