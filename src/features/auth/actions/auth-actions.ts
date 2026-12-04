"use server";

import { prisma } from "@/shared/lib/prisma";
import { verifySession, SESSION_COOKIE_NAME } from "../lib/auth-session";
import { issueSessionCookie } from "../lib/session-cookie";
import { hashPassword, verifyPassword } from "../lib/password-hash";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const ALLOWED_STAFF_ROLES = ["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST", "THERAPIST"] as const;
type StaffRole = (typeof ALLOWED_STAFF_ROLES)[number];

export interface DemoPersonaSummary {
  id: string;
  name: string;
  role: StaffRole;
  title: string;
  branchName: string;
  avatar: string;
  branchCode?: string;
}

const ROLE_TITLES: Record<StaffRole, string> = {
  SUPER_ADMIN: "Hội Đồng Quản Trị",
  BRANCH_MANAGER: "Giám Đốc Chi Nhánh",
  RECEPTIONIST: "Lễ Tân Trưởng & POS",
  THERAPIST: "KTV Ngự Y Cung Đình",
};

const DEFAULT_AVATARS: Record<StaffRole, string> = {
  SUPER_ADMIN: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80",
  BRANCH_MANAGER: "https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=120&q=80",
  RECEPTIONIST: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80",
  THERAPIST: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=120&q=80",
};

const FALLBACK_NAMES: Record<StaffRole, string> = {
  SUPER_ADMIN: "Hoàng Đức Long",
  BRANCH_MANAGER: "Vũ Minh Châu",
  RECEPTIONIST: "Lê Thuỳ Linh",
  THERAPIST: "Lê Hoài An",
};

async function findCanonicalDemoUserByRole(role: StaffRole) {
  const activeUser = await prisma.user.findFirst({
    where: { role, status: "ACTIVE" },
    include: { branch: true },
    orderBy: { createdAt: "asc" },
  });
  if (activeUser) return activeUser;

  return prisma.user.findFirst({
    where: { role },
    include: { branch: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function getDemoPersonasAction(): Promise<{
  success: boolean;
  data: DemoPersonaSummary[];
}> {
  if (process.env.DISABLE_DEMO_LOGIN === "true") {
    return { success: true, data: [] };
  }

  try {
    const users = await Promise.all(
      ALLOWED_STAFF_ROLES.map((role) => findCanonicalDemoUserByRole(role))
    );

    const data: DemoPersonaSummary[] = ALLOWED_STAFF_ROLES.map((role, idx) => {
      const u = users[idx];
      return {
        id: u?.id || role.toLowerCase(),
        name: u?.name || FALLBACK_NAMES[role],
        role,
        title: ROLE_TITLES[role],
        branchName:
          u?.branch?.name ||
          (role === "SUPER_ADMIN" ? "Toàn Chuỗi Toàn Quốc" : "Plumeria Láng Hạ (Flagship)"),
        avatar: u?.avatar || DEFAULT_AVATARS[role],
        branchCode: u?.branch?.code || (role === "SUPER_ADMIN" ? "ALL" : "LANG_HA"),
      };
    });

    return { success: true, data };
  } catch {
    return {
      success: true,
      data: ALLOWED_STAFF_ROLES.map((role) => ({
        id: role.toLowerCase(),
        name: FALLBACK_NAMES[role],
        role,
        title: ROLE_TITLES[role],
        branchName: role === "SUPER_ADMIN" ? "Toàn Chuỗi Toàn Quốc" : "Plumeria Láng Hạ (Flagship)",
        avatar: DEFAULT_AVATARS[role],
        branchCode: role === "SUPER_ADMIN" ? "ALL" : "LANG_HA",
      })),
    };
  }
}

export async function loginAction(formData: {
  emailOrPhone: string;
  password?: string;
  redirectTo?: string;
}) {
  try {
    const { emailOrPhone, password = "admin", redirectTo } = formData;

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: emailOrPhone }, { phone: emailOrPhone }],
      },
      include: { branch: true },
    });

    if (!user) {
      return { success: false, error: "Không tìm thấy tài khoản với email hoặc số điện thoại này." };
    }

    // Spa login portal is strictly for internal staff & management
    if (user.role === "CUSTOMER") {
      return {
        success: false,
        error: "Cổng đăng nhập này chỉ dành cho Cán bộ & Nhân sự Quản trị Spa. Thượng khách có thể xem và đặt lịch trực tiếp mà không cần tài khoản.",
      };
    }

    if (user.status === "LOCKED") {
      return {
        success: false,
        error: "Tài khoản của bạn đã bị tạm khóa bởi Ban Giám Đốc. Vui lòng liên hệ Hội Đồng Quản Trị.",
      };
    }

    if (user.password && !verifyPassword(user.password, password)) {
      return { success: false, error: "Mật khẩu không chính xác. Mặc định là: admin" };
    }

    await issueSessionCookie({
      userId: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role as any,
      branchId: user.branchId,
      branchCode: user.branch?.code,
      branchName: user.branch?.name,
      avatar: user.avatar,
      membershipTier: user.membershipTier,
    });

    return {
      success: true,
      data: {
        id: user.id,
        name: user.name,
        role: user.role,
        branchName: user.branch?.name,
        redirectTo:
          redirectTo && redirectTo !== "/admin/dashboard"
            ? redirectTo
            : user.role === "RECEPTIONIST" || user.role === "THERAPIST"
            ? "/admin/appointments"
            : "/admin/dashboard",
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function quickDemoLoginAction(role: string, redirectTo?: string) {
  try {
    if (process.env.DISABLE_DEMO_LOGIN === "true") {
      return {
        success: false,
        error: "Tính năng đăng nhập nhanh Demo đã bị tắt trên môi trường này.",
      };
    }

    if (role === "CUSTOMER") {
      return {
        success: false,
        error: "Tài khoản Thượng khách không có quyền truy cập cổng Quản trị Spa.",
      };
    }

    if (!(ALLOWED_STAFF_ROLES as readonly string[]).includes(role)) {
      return {
        success: false,
        error: `Vai trò không hợp lệ: ${role}`,
      };
    }

    const staffRole = role as StaffRole;
    let user = await findCanonicalDemoUserByRole(staffRole);

    if (!user) {
      const firstBranch = await prisma.branch.findFirst({ orderBy: { createdAt: "asc" } });
      const branchId = firstBranch?.id;
      const defaultHashedPassword = hashPassword("admin");

      if (staffRole === "BRANCH_MANAGER") {
        user = await prisma.user.create({
          data: {
            name: "Vũ Minh Châu",
            email: "manager.langha@plumeria.vn",
            phone: "0912345678",
            password: defaultHashedPassword,
            role: "BRANCH_MANAGER",
            branchId,
            avatar: DEFAULT_AVATARS.BRANCH_MANAGER,
          },
          include: { branch: true },
        });
      } else if (staffRole === "SUPER_ADMIN") {
        user = await prisma.user.create({
          data: {
            name: "Hoàng Đức Long",
            email: "admin@plumeria.vn",
            phone: "0903456789",
            password: defaultHashedPassword,
            role: "SUPER_ADMIN",
            avatar: DEFAULT_AVATARS.SUPER_ADMIN,
          },
          include: { branch: true },
        });
      } else if (staffRole === "RECEPTIONIST") {
        user = await prisma.user.create({
          data: {
            name: "Lê Thuỳ Linh",
            email: "letan.langha@plumeria.vn",
            phone: "0922334455",
            password: defaultHashedPassword,
            role: "RECEPTIONIST",
            branchId,
            avatar: DEFAULT_AVATARS.RECEPTIONIST,
          },
          include: { branch: true },
        });
      } else if (staffRole === "THERAPIST") {
        user = await prisma.user.create({
          data: {
            name: "Lê Hoài An",
            email: "ktv.an@plumeria.vn",
            phone: "0933445577",
            password: defaultHashedPassword,
            role: "THERAPIST",
            branchId,
            avatar: DEFAULT_AVATARS.THERAPIST,
          },
          include: { branch: true },
        });
      }
    }

    if (!user) {
      return { success: false, error: `Không tìm thấy tài khoản mẫu cho vai trò: ${role}` };
    }

    if (user.status === "LOCKED") {
      return { success: false, error: `Tài khoản ${user.name} đang ở trạng thái Tạm Khóa.` };
    }

    await issueSessionCookie({
      userId: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role as any,
      branchId: user.branchId,
      branchCode: user.branch?.code,
      branchName: user.branch?.name,
      avatar: user.avatar,
      membershipTier: user.membershipTier,
    });

    return {
      success: true,
      data: {
        id: user.id,
        name: user.name,
        role: user.role,
        branchId: user.branchId,
        branchCode: user.branch?.code,
        branchName: user.branch?.name,
        redirectTo:
          redirectTo && redirectTo !== "/admin/dashboard"
            ? redirectTo
            : user.role === "RECEPTIONIST" || user.role === "THERAPIST"
            ? "/admin/appointments"
            : "/admin/dashboard",
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function logoutAction(redirectTo: string = "/login") {
  try {
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE_NAME);
  } catch {
    // Ignore in non-cookie context
  }
  redirect(redirectTo);
}

export async function getCurrentSessionAction() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    const session = await verifySession(token);
    if (!session || session.role === "CUSTOMER") {
      cookieStore.delete(SESSION_COOKIE_NAME);
      return null;
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        avatar: true,
        branchId: true,
        branch: { select: { code: true, name: true } },
      },
    });

    if (!dbUser || dbUser.status === "LOCKED" || dbUser.role === "CUSTOMER") {
      cookieStore.delete(SESSION_COOKIE_NAME);
      return null;
    }

    session.name = dbUser.name;
    session.email = dbUser.email;
    session.phone = dbUser.phone;
    session.role = dbUser.role as typeof session.role;
    session.avatar = dbUser.avatar;
    session.branchId = dbUser.branchId;
    session.branchCode = dbUser.branch?.code ?? null;
    session.branchName = dbUser.branch?.name ?? null;

    return session;
  } catch {
    return null;
  }
}
