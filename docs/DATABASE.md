# Tài Liệu Thiết Kế Cơ Sở Dữ Liệu — Plumeria Spa by Royal

Tài liệu này mô tả chi tiết cấu trúc cơ sở dữ liệu quan hệ, sơ đồ thực thể kết nối (ERD), từ điển dữ liệu cho toàn bộ **12 bảng**, các ràng buộc khóa ngoại, quy ước giá trị trạng thái và các giao dịch nghiệp vụ cốt lõi được trích xuất trực tiếp từ mã nguồn dự án `plumeria-spa`.

- **Nguồn chuẩn (Source of Truth):** [`prisma/schema.prisma`](../prisma/schema.prisma)
- **Hệ quản trị CSDL:** PostgreSQL (`provider = "postgresql"`, kết nối qua `DATABASE_URL`, mẫu Pooler Supabase trong [`.env.example`](../.env.example))
- **ORM:** Prisma Client (`@prisma/client` v6)
- **Số lượng bảng:** **12 bảng** (Models)
- **Quy ước khóa chính:** Tất cả 12 bảng sử dụng `id` kiểu `String` sinh tự động bằng `@default(cuid())`.

---

## 1. Tổng Quan Kiến Trúc Dữ Liệu (4 Phân Hệ)

| Phân hệ | Bảng (`Model`) | Vai trò chính |
| :--- | :--- | :--- |
| **1. Hạ tầng & Nhân sự** | `Branch`, `RoomBed`, `User` | Quản lý chuỗi chi nhánh, buồng/cabin trị liệu, tài khoản nhân sự nội bộ (4 vai trò) và hồ sơ khách hàng (`CUSTOMER`). |
| **2. Dịch vụ & Thẻ liệu trình** | `ServiceCategory`, `Service`, `CustomerPackage` | Phân nhóm dịch vụ, niêm yết giá lẻ/giá gói, định danh yêu cầu Cabin AI và theo dõi số buổi thẻ trả trước. |
| **3. Điều phối Lịch hẹn** | `Appointment` | Bảng trung tâm kết nối Chi nhánh, Khách hàng, KTV, Buồng phòng, Dịch vụ, Thẻ gói, Hóa đơn và Hoa hồng. |
| **4. Kho BOM & Tài chính** | `Product`, `BranchInventory`, `ServiceConsumable`, `Invoice`, `StaffCommission` | Quản lý danh mục dược liệu, tồn kho chi nhánh, định mức tiêu hao BOM theo dịch vụ, hóa đơn thu ngân POS và hoa hồng KTV. |

---

## 2. Sơ Đồ Quan Hệ Thực Thể (ERD)

```mermaid
erDiagram
    Branch ||--o{ RoomBed : "có các buồng"
    Branch ||--o{ User : "trực thuộc - nhân sự"
    Branch ||--o{ Appointment : "tổ chức lịch hẹn"
    Branch ||--o{ BranchInventory : "lưu trữ tồn kho"
    Branch ||--o{ Invoice : "phát hành hóa đơn"

    RoomBed ||--o{ Appointment : "được xếp lịch"

    User ||--o{ CustomerPackage : "sở hữu thẻ gói - customerId"
    User ||--o{ Appointment : "đặt lịch - customerId"
    User ||--o{ Appointment : "phụ trách ca - therapistId"
    User ||--o{ StaffCommission : "hưởng hoa hồng - therapistId"
    User ||--o{ Invoice : "thanh toán - customerId"

    ServiceCategory ||--o{ Service : "phân loại"
    Service ||--o{ CustomerPackage : "áp dụng cho gói"
    Service ||--o{ Appointment : "thực hiện dịch vụ"
    Service ||--o{ ServiceConsumable : "định mức BOM"

    CustomerPackage ||--o{ Appointment : "khấu trừ buổi - tùy chọn"

    Product ||--o{ BranchInventory : "tồn kho tại chi nhánh"
    Product ||--o{ ServiceConsumable : "tiêu hao trong dịch vụ"

    Appointment ||--o| Invoice : "thanh toán ca - 0..1"
    Appointment ||--o| StaffCommission : "ghi nhận hoa hồng - 0..1"
```

---

## 3. Bảng Tổng Hợp Các Mối Quan Hệ & Quy Tắc Xóa (`onDelete`)

| Bảng Cha (1 / N) | Bảng Con (N / 1) | Khóa ngoại (FK) | Quan hệ | `onDelete` | Ghi chú nghiệp vụ |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `Branch` | `RoomBed` | `RoomBed.branchId` | `1 : N` | `Cascade` | Mỗi buồng thuộc 1 chi nhánh; mã `code` duy nhất trong chi nhánh (`@@unique([branchId, code])`). |
| `Branch` | `User` | `User.branchId` | `1 : N` | `SetNull` | Khả rỗng (`nullable`). `BRANCH_MANAGER`, `RECEPTIONIST`, `THERAPIST` gắn chi nhánh; `SUPER_ADMIN` và `CUSTOMER` thường để `null`. |
| `Branch` | `Appointment` | `Appointment.branchId` | `1 : N` | `Cascade` | Lịch hẹn thuộc về 1 chi nhánh cụ thể. |
| `Branch` | `BranchInventory` | `BranchInventory.branchId` | `1 : N` | `Cascade` | Bảng trung gian cho quan hệ `M : N` giữa `Branch` và `Product`. |
| `Branch` | `Invoice` | `Invoice.branchId` | `1 : N` | `Cascade` | Hóa đơn ghi nhận doanh thu về chi nhánh thu tiền. |
| `RoomBed` | `Appointment` | `Appointment.roomBedId` | `1 : N` | `Cascade` | Xác định buồng/cabin diễn ra ca trị liệu; dùng để chặn trùng giờ. |
| `User` (Customer) | `CustomerPackage` | `CustomerPackage.customerId` | `1 : N` | `Cascade` | Thẻ liệu trình dài hạn thuộc sở hữu của 1 khách hàng. |
| `User` (Customer) | `Appointment` | `Appointment.customerId` | `1 : N` | `Cascade` | Quan hệ đặt tên `"CustomerAppointments"`. |
| `User` (Therapist) | `Appointment` | `Appointment.therapistId` | `1 : N` | `Cascade` | Quan hệ đặt tên `"TherapistAppointments"`; dùng để chặn trùng lịch KTV. |
| `User` (Therapist) | `StaffCommission` | `StaffCommission.therapistId` | `1 : N` | `Cascade` | Tổng hợp hoa hồng cho KTV. |
| `User` (Customer) | `Invoice` | `Invoice.customerId` | `1 : N` | `Cascade` | Khách hàng đứng tên trên hóa đơn. |
| `ServiceCategory` | `Service` | `Service.categoryId` | `1 : N` | `Cascade` | Phân loại dịch vụ theo danh mục. |
| `Service` | `CustomerPackage` | `CustomerPackage.serviceId` | `1 : N` | `Cascade` | Thẻ liệu trình gắn cố định với 1 dịch vụ. |
| `Service` | `Appointment` | `Appointment.serviceId` | `1 : N` | `Cascade` | Dịch vụ thực hiện trong ca trị liệu. |
| `Service` | `ServiceConsumable` | `ServiceConsumable.serviceId` | `1 : N` | `Cascade` | Bảng trung gian cho quan hệ `M : N` giữa `Service` và `Product`. |
| `Product` | `BranchInventory` | `BranchInventory.productId` | `1 : N` | `Cascade` | Tồn kho thực tế của sản phẩm tại từng chi nhánh (`@@unique([branchId, productId])`). |
| `Product` | `ServiceConsumable` | `ServiceConsumable.productId` | `1 : N` | `Cascade` | Định mức vật tư tiêu hao cho 1 ca dịch vụ (`@@unique([serviceId, productId])`). |
| `CustomerPackage` | `Appointment` | `Appointment.customerPackageId` | `1 : N` | `SetNull` | Khả rỗng (`nullable`). Nếu có giá trị, khi hoàn tất ca sẽ trừ 1 buổi trên thẻ. |
| `Appointment` | `Invoice` | `Invoice.appointmentId` | `1 : 0..1` | `SetNull` | `@unique` & khả rỗng (`nullable`). Có giá trị với hóa đơn thanh toán ca; bằng `null` với hóa đơn mua thẻ liệu trình. |
| `Appointment` | `StaffCommission` | `StaffCommission.appointmentId` | `1 : 0..1` | `Cascade` | `@unique`. Mỗi ca trị liệu hoàn tất sinh tối đa 1 bản ghi hoa hồng KTV. |

> **Lưu ý về bảo vệ dữ liệu xóa:** Dù tầng Prisma khai báo nhiều `onDelete: Cascade`, các Server Actions (`deleteBranchAction`, `deleteRoomAction`, `deleteServiceAction`, `deleteStaffUserAction`) chủ động kiểm tra lịch sử phát sinh trước khi xóa và chuyển sang vô hiệu hóa mềm (`Branch.status = "INACTIVE"`, `User.status = "LOCKED"`) hoặc từ chối xóa để bảo toàn dữ liệu kế toán và lâm sàng.

---

## 4. Từ Điển Dữ Liệu Chi Tiết (Data Dictionary — 12 Bảng)

### 4.1. `Branch` — Chi nhánh Spa
Quản lý các cơ sở trong chuỗi Plumeria Spa.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính chi nhánh. |
| `code` | `String` | `@unique` | Mã định danh chi nhánh (vd: `LANG_HA`, `CAU_GIAY`). |
| `name` | `String` | `NOT NULL` | Tên hiển thị cơ sở. |
| `address` | `String` | `NOT NULL` | Địa chỉ chi tiết. |
| `phone` | `String` | `NOT NULL` | Số hotline chi nhánh. |
| `city` | `String` | `@default("Hà Nội")` | Tỉnh / thành phố. |
| `status` | `String` | `@default("ACTIVE")` | Trạng thái vận hành: `ACTIVE`, `MAINTENANCE`, `INACTIVE`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.2. `RoomBed` — Buồng phòng & Cabin Từ Trường AI
Lưu danh sách buồng/giường trị liệu thuộc từng chi nhánh.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính buồng phòng. |
| `branchId` | `String` | FK -> `Branch.id` (`Cascade`) | Chi nhánh sở hữu buồng phòng. |
| `name` | `String` | `NOT NULL` | Tên buồng/cabin (vd: `Cabin Từ Trường AI 01`). |
| `code` | `String` | `@@unique([branchId, code])` | Mã buồng duy nhất trong phạm vi 1 chi nhánh. |
| `type` | `String` | `NOT NULL` | Phân loại buồng: `AI_CABIN`, `VIP_SINGLE`, `COUPLE_SUITE`. |
| `status` | `String` | `@default("AVAILABLE")` | Trạng thái tức thời: `AVAILABLE`, `OCCUPIED`, `MAINTENANCE`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.3. `User` — Người dùng (Nhân sự & Khách hàng)
Bảng dùng chung cho 4 vai trò nhân sự nội bộ (được phép đăng nhập cổng quản trị) và khách hàng (`CUSTOMER`).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính người dùng. |
| `name` | `String` | `NOT NULL` | Họ và tên. |
| `email` | `String` | `@unique` | Email đăng nhập / liên hệ. |
| `phone` | `String` | `@unique` | Số điện thoại (dùng tra cứu khách hàng khi đặt lịch). |
| `password` | `String` | `@default("plumeria123")` | Mật khẩu đăng nhập cổng nhân sự (hiện lưu plaintext và so sánh qua `crypto.timingSafeEqual`). |
| `role` | `String` | `NOT NULL` | Vai trò: `SUPER_ADMIN`, `BRANCH_MANAGER`, `RECEPTIONIST`, `THERAPIST`, `CUSTOMER`. |
| `avatar` | `String?` | `Nullable` | URL ảnh đại diện. |
| `branchId` | `String?` | FK -> `Branch.id` (`SetNull`) | Chi nhánh công tác (bắt buộc với nhân sự chi nhánh khi tạo mới). |
| `specialty` | `String?` | `Nullable` | Chuyên môn trị liệu (dành cho `THERAPIST`). |
| `commissionRate` | `Float` | `@default(0.10)` | Tỷ lệ hoa hồng KTV theo ca (vd: `0.15` = 15%). |
| `loyaltyPoints` | `Int` | `@default(0)` | Điểm tích lũy thành viên (+50 điểm/ca hoàn tất; +200 hoặc +500 điểm khi mua thẻ). |
| `membershipTier` | `String` | `@default("SILVER")` | Hạng thẻ thành viên: `SILVER` (giảm 5%), `GOLD` (giảm 10%), `ROYAL_VIP` (giảm 15% tại POS). |
| `healthNotes` | `String?` | `Nullable` | Tiền sử bệnh lý, lưu ý mãn tính của khách hàng. |
| `status` | `String` | `@default("ACTIVE")` | Trạng thái tài khoản: `ACTIVE`, `LOCKED`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.4. `ServiceCategory` — Danh mục Dịch vụ
Nhóm phân loại các liệu trình trị liệu và làm đẹp.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính danh mục. |
| `name` | `String` | `NOT NULL` | Tên danh mục dịch vụ. |
| `code` | `String` | `@unique` | Mã danh mục (vd: `MASSAGE_TRI_LIEU`, `TRI_LIEU_DOT_QUY`). |
| `description` | `String?` | `Nullable` | Mô tả ngắn danh mục. |
| `sortOrder` | `Int` | `@default(0)` | Thứ tự hiển thị trên UI/Booking Wizard. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.5. `Service` — Dịch vụ Trị liệu
Chứa thông tin thời lượng, đơn giá buổi lẻ, cấu hình gói liệu trình và yêu cầu Cabin AI.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính dịch vụ. |
| `categoryId` | `String` | FK -> `ServiceCategory.id` (`Cascade`) | Danh mục cha. |
| `code` | `String` | `@unique` | Mã dịch vụ (vd: `SRV-STROKE-CAT-HONG`). |
| `name` | `String` | `NOT NULL` | Tên dịch vụ. |
| `description` | `String?` | `Nullable` | Mô tả liệu trình. |
| `durationMinutes` | `Int` | `@default(60)` | Thời lượng tiêu chuẩn mỗi buổi (phút; thực tế 15–120 phút). |
| `singlePrice` | `Float` | `NOT NULL` | Giá bán 1 buổi lẻ (VNĐ). |
| `packageSessions` | `Int` | `@default(1)` | Số buổi tiêu chuẩn khi bán theo thẻ gói (vd: `5`, `10`, `16`). |
| `packagePrice` | `Float?` | `Nullable` | Giá trọn gói liệu trình (VNĐ). Nếu có giá trị, POS cho phép bán thẻ gói. |
| `requiresAiCabin` | `Boolean` | `@default(false)` | Cờ xác định dịch vụ có bắt buộc dùng phòng `AI_CABIN` hay không. |
| `imageUrl` | `String?` | `Nullable` | Đường dẫn ảnh minh họa dịch vụ. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.6. `CustomerPackage` — Thẻ Liệu Trình Khách Hàng
Theo dõi số dư buổi của thẻ liệu trình trả trước mà khách hàng đã mua.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính thẻ gói. |
| `code` | `String` | `@unique` | Mã thẻ liệu trình (vd: `PKG-ROYAL-2026-001`). |
| `customerId` | `String` | FK -> `User.id` (`Cascade`) | Khách hàng sở hữu thẻ. |
| `serviceId` | `String` | FK -> `Service.id` (`Cascade`) | Dịch vụ được hưởng trong thẻ. |
| `totalSessions` | `Int` | `@default(16)` | Tổng số buổi ban đầu của thẻ. |
| `usedSessions` | `Int` | `@default(0)` | Số buổi đã sử dụng. |
| `remainingSessions` | `Int` | `@default(16)` | Số buổi còn lại (`used + remaining` theo dõi sau mỗi ca `COMPLETED`). |
| `purchaseDate` | `DateTime` | `@default(now())` | Ngày kích hoạt / mua thẻ. |
| `expiryDate` | `DateTime` | `NOT NULL` | Ngày hết hạn thẻ (mặc định +1 năm khi bán mới). |
| `status` | `String` | `@default("ACTIVE")` | Trạng thái thẻ: `ACTIVE`, `EXHAUSTED`, `EXPIRED`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.7. `Appointment` — Lịch hẹn & Ca Trị Liệu
Bảng trung tâm ghi nhận toàn bộ vòng đời một ca trị liệu từ lúc đặt lịch đến lúc hoàn tất và lưu hồ sơ y sinh.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính lịch hẹn. |
| `bookingCode` | `String` | `@unique` | Mã đặt chỗ (vd: `PLM-YYYYMMDD-XXXXXX`). |
| `branchId` | `String` | FK -> `Branch.id` (`Cascade`) | Chi nhánh thực hiện. |
| `customerId` | `String` | FK -> `User.id` (`Cascade`) | Khách hàng đặt lịch (`"CustomerAppointments"`). |
| `therapistId` | `String` | FK -> `User.id` (`Cascade`) | KTV thực hiện (`"TherapistAppointments"`). |
| `roomBedId` | `String` | FK -> `RoomBed.id` (`Cascade`) | Buồng/Cabin phục vụ ca trị liệu. |
| `serviceId` | `String` | FK -> `Service.id` (`Cascade`) | Dịch vụ được chọn. |
| `customerPackageId` | `String?` | FK -> `CustomerPackage.id` (`SetNull`) | Thẻ liệu trình gắn vào ca (nếu sử dụng buổi trong gói). |
| `startTime` | `DateTime` | `NOT NULL` | Thời điểm bắt đầu ca. |
| `endTime` | `DateTime` | `NOT NULL` | Thời điểm kết thúc ca. |
| `status` | `String` | `@default("CONFIRMED")` | Trạng thái ca: `PENDING`, `CONFIRMED`, `CHECKED_IN`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`. |
| `healthNotes` | `String?` | `Nullable` | Ghi chú sinh hiệu, huyết áp, triệu chứng, chỉ định sóng AI trước/trong ca. |
| `postSessionFeedback` | `String?` | `Nullable` | Phản hồi sau buổi trị liệu. |
| `rating` | `Int?` | `Nullable` | Điểm đánh giá (mặc định `5` khi hoàn tất nếu không truyền). |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.8. `Product` — Dược liệu & Vật tư Tiêu hao
Danh mục nguyên vật liệu, tinh dầu, thảo dược, khăn ga dùng trong định mức BOM và kho chi nhánh.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính sản phẩm. |
| `code` | `String` | `@unique` | Mã vật tư (vd: `OIL-CAT-HONG`, `HERB-NGAI-CUU`). |
| `name` | `String` | `NOT NULL` | Tên dược liệu / vật tư. |
| `unit` | `String` | `NOT NULL` | Đơn vị tính: `ml`, `g`, `chai`, `goi`, `bo` / `bộ`. |
| `costPrice` | `Float` | `NOT NULL` | Giá vốn trên 1 đơn vị. |
| `sellingPrice` | `Float?` | `Nullable` | Giá bán lẻ tham khảo (nếu có). |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.9. `BranchInventory` — Tồn kho theo Chi nhánh
Lưu số lượng tồn thực tế của từng `Product` tại mỗi `Branch` (bảng liên kết `M : N`).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính bản ghi tồn kho. |
| `branchId` | `String` | FK -> `Branch.id` (`Cascade`) | Chi nhánh lưu kho. |
| `productId` | `String` | FK -> `Product.id` (`Cascade`) | Sản phẩm / dược liệu. |
| `quantity` | `Float` | `@default(0)` | Số lượng tồn hiện tại. |
| `reorderLevel` | `Float` | `@default(10)` | Ngưỡng cảnh báo nhập hàng (`quantity <= reorderLevel`). |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm biến động kho gần nhất (lưu ý: bảng này không có `createdAt`). |

- **Khóa duy nhất tổ hợp:** `@@unique([branchId, productId])` — mỗi chi nhánh có đúng 1 dòng tồn kho cho mỗi sản phẩm.

---

### 4.10. `ServiceConsumable` — Định mức Tiêu hao BOM
Định nghĩa công thức Bill of Materials (BOM): 1 ca thực hiện dịch vụ `serviceId` tiêu hao bao nhiêu `quantity` của vật tư `productId`.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính định mức. |
| `serviceId` | `String` | FK -> `Service.id` (`Cascade`) | Dịch vụ áp dụng định mức. |
| `productId` | `String` | FK -> `Product.id` (`Cascade`) | Dược liệu / vật tư tiêu hao. |
| `quantity` | `Float` | `NOT NULL` | Lượng vật tư trừ khỏi `BranchInventory` sau mỗi ca `COMPLETED`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

- **Khóa duy nhất tổ hợp:** `@@unique([serviceId, productId])`.

---

### 4.11. `Invoice` — Hóa đơn Thanh toán
Lưu toàn bộ chứng từ thu tiền từ 2 nguồn: thanh toán ca trị liệu lẻ/trừ thẻ (`appointmentId != null`) và bán thẻ liệu trình (`appointmentId == null`).

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính hóa đơn. |
| `invoiceNumber` | `String` | `@unique` | Số hóa đơn (vd: `INV-...`, `INV-PKG-...`). |
| `branchId` | `String` | FK -> `Branch.id` (`Cascade`) | Chi nhánh ghi nhận doanh thu. |
| `customerId` | `String` | FK -> `User.id` (`Cascade`) | Khách hàng thanh toán. |
| `appointmentId` | `String?` | `@unique`, FK -> `Appointment.id` (`SetNull`) | Liên kết 1-1 tùy chọn tới ca trị liệu (`null` nếu là hóa đơn bán gói). |
| `totalAmount` | `Float` | `NOT NULL` | Tổng tiền niêm yết trước giảm giá. |
| `discountAmount` | `Float` | `@default(0)` | Số tiền giảm giá (hạng thành viên, ưu đãi, hoặc 100% giá ca khi dùng `PACKAGE_REDEMPTION`). |
| `finalAmount` | `Float` | `NOT NULL` | Thực thu sau giảm giá (`max(0, totalAmount - discountAmount)`). |
| `paymentMethod` | `String` | `NOT NULL` | Phương thức: `CASH`, `BANK_TRANSFER`, `CARD`, `PACKAGE_REDEMPTION`. |
| `status` | `String` | `@default("PAID")` | Trạng thái hóa đơn: `PENDING`, `PAID`, `REFUNDED`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm lập hóa đơn (dùng lọc báo cáo doanh thu Dashboard). |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

### 4.12. `StaffCommission` — Hoa hồng Kỹ Thuật Viên
Ghi nhận khoản hoa hồng của KTV phát sinh tương ứng 1-1 với mỗi ca trị liệu hoàn tất.

| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Khóa chính phiếu hoa hồng. |
| `therapistId` | `String` | FK -> `User.id` (`Cascade`) | Kỹ thuật viên hưởng hoa hồng. |
| `appointmentId` | `String` | `@unique`, FK -> `Appointment.id` (`Cascade`) | Liên kết 1-1 tới ca trị liệu. |
| `serviceAmount` | `Float` | `NOT NULL` | Giá trị dịch vụ gốc (`Service.singlePrice`) dùng làm cơ sở tính hoa hồng. |
| `rate` | `Float` | `NOT NULL` | Tỷ lệ trích thưởng tại thời điểm chốt ca (`User.commissionRate`). |
| `commissionAmount` | `Float` | `NOT NULL` | Số tiền hoa hồng (`Math.round(serviceAmount * rate)`). |
| `status` | `String` | `@default("APPROVED")` | Trạng thái chi trả: `PENDING`, `APPROVED`, `PAID`. |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm ghi nhận. |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất. |

---

## 5. Vòng Đời Nghiệp Vụ & Giao Dịch ACID Liên Bảng

### 5.1. Đặt lịch & Kiểm soát xung đột (`createBookingAction` / `checkBookingConflict`)
- **Tệp nguồn:** [`src/features/booking/actions/booking-actions.ts`](../src/features/booking/actions/booking-actions.ts), [`src/features/booking/model/conflict-engine.ts`](../src/features/booking/model/conflict-engine.ts)
- Thực thi bên trong `prisma.$transaction`:
  1. Kiểm tra giao thoa thời gian (`startTime < existing.endTime AND endTime > existing.startTime`) trên các `Appointment` có trạng thái đang chiếm chỗ (`CONFIRMED`, `CHECKED_IN`, `IN_PROGRESS`) theo **2 chiều độc lập**: `therapistId` và `roomBedId`.
  2. Tìm `User` theo `phone` hoặc `email`; nếu chưa tồn tại thì tạo mới khách hàng (`role = "CUSTOMER"`, `membershipTier = "SILVER"`).
  3. Tạo `Appointment` với trạng thái ban đầu `CONFIRMED`.

### 5.2. Chuyển trạng thái ca & Giải phóng buồng (`updateAppointmentStatusAction`)
- **Tệp nguồn:** [`src/features/appointments/actions/appointment-actions.ts`](../src/features/appointments/actions/appointment-actions.ts)
- Chuyển sang `IN_PROGRESS` -> cập nhật `RoomBed.status = "OCCUPIED"`.
- Chuyển sang `CANCELLED` hoặc `CONFIRMED` -> trả `RoomBed.status = "AVAILABLE"`.
- Chuyển sang `COMPLETED` -> kích hoạt giao dịch hoàn tất ca bên dưới.

### 5.3. Giao dịch nguyên tử Hoàn tất ca trị liệu (`completeAppointmentTransaction`)
- **Tệp nguồn:** [`src/features/appointments/model/complete-session.ts`](../src/features/appointments/model/complete-session.ts)
- Bọc toàn bộ **7 thao tác cập nhật liên bảng** trong `prisma.$transaction` (thành công toàn phần hoặc rollback hoàn toàn):
  1. **`Appointment`**: Cập nhật `status = "COMPLETED"`, ghi nhận `postSessionFeedback`, `rating` (mặc định `5`), nối thêm `healthNotes`.
  2. **`RoomBed`**: Chuyển `status = "AVAILABLE"`.
  3. **`CustomerPackage`** *(nếu `customerPackageId != null`)*: Tăng `usedSessions += 1`, giảm `remainingSessions -= 1`, chuyển `status = "EXHAUSTED"` khi `remainingSessions === 0`.
  4. **`BranchInventory`** *(duyệt qua `ServiceConsumable` của dịch vụ)*: `upsert` tồn kho tại `(branchId, productId)` trừ đi `ServiceConsumable.quantity`.
  5. **`StaffCommission`**: `upsert` theo `appointmentId`, tính `commissionAmount = Math.round(service.singlePrice * rate)` với `status = "APPROVED"`.
  6. **`Invoice`**: `upsert` theo `appointmentId` (`status = "PAID"`). Nếu trừ thẻ gói thì `paymentMethod = "PACKAGE_REDEMPTION"`, `discountAmount = serviceAmount`, `finalAmount = 0`; nếu thanh toán thường thì áp dụng giảm giá và phương thức thu ngân.
  7. **`User` (Customer)**: Cộng `+50` điểm vào `loyaltyPoints`.

### 5.4. Bán thẻ liệu trình (`sellPackageAction` / `buyNewCustomerPackageAction` / `registerPackageAndLinkAction`)
- **Tệp nguồn:** [`src/features/pos/actions/pos-terminal-actions.ts`](../src/features/pos/actions/pos-terminal-actions.ts), [`src/features/crm/actions/customer-actions.ts`](../src/features/crm/actions/customer-actions.ts), [`src/features/appointments/actions/appointment-actions.ts`](../src/features/appointments/actions/appointment-actions.ts)
- Giao dịch `prisma.$transaction` đồng bộ:
  1. Tạo `CustomerPackage` (`status = "ACTIVE"`, `expiryDate` = +1 năm).
  2. *(Tùy luồng)* Liên kết `Appointment.customerPackageId` nếu bán ngay trên Inspector lịch hẹn.
  3. Tạo `Invoice` với `appointmentId = null` (cơ sở để Dashboard tách **doanh thu bán gói** khỏi doanh thu ca lẻ: `where: { appointmentId: null }`).
  4. Cộng điểm thưởng `User.loyaltyPoints` (`+200` điểm ở POS/Inspector, `+500` điểm ở màn hình CRM khách hàng).

### 5.5. Khởi tạo chi nhánh mới (`createBranchAction`)
- **Tệp nguồn:** [`src/features/branches/actions/branch-actions.ts`](../src/features/branches/actions/branch-actions.ts)
- Tạo `Branch`, tự động sinh loạt `RoomBed` (`AI_CABIN` & `VIP_SINGLE`), và khởi tạo sẵn tồn kho `BranchInventory` (`quantity: 100`, `reorderLevel: 20`) cho toàn bộ `Product` hiện có.

---

## 6. Ghi Chú Kỹ Thuật & Điểm Cần Lưu Ý Khi Bảo Trì

1. **Chênh lệch số lượng bảng với tài liệu báo cáo cũ:** Tài liệu [`BAO_CAO_DO_AN_TOT_NGHIEP_PLUMERIA_SPA.md`](../../BAO_CAO_DO_AN_TOT_NGHIEP_PLUMERIA_SPA.md) ghi tiêu đề *"11 bảng"*, nhưng thực tế `schema.prisma` có **12 bảng** (sơ đồ ASCII trong báo cáo bị thiếu bảng `CustomerPackage`).
2. **Trạng thái dùng `String` thay cho Prisma `enum`:** Các trường như `role`, `status`, `type`, `paymentMethod`, `membershipTier` được lưu dạng `String` không có `CHECK` constraint ở tầng PostgreSQL; tính hợp lệ phụ thuộc vào tầng Server Actions / UI.
3. **Chỉ mục hiệu năng (`@@index`):** Schema hiện mới có index tự động từ `@unique` và `@@unique`. Khi dữ liệu lớn, nên cân nhắc bổ sung `@@index` cho các truy vấn thường xuyên: `Appointment(branchId, startTime)`, `Appointment(therapistId, startTime)`, `Appointment(roomBedId, startTime)` và `Invoice(branchId, createdAt)`.
4. **Cơ chế mật khẩu & hạn thẻ:**
   - `User.password` hiện đang so sánh trực tiếp dạng chuỗi UTF-8 qua `crypto.timingSafeEqual` (chưa băm bằng `bcrypt`/`argon2`).
   - `CustomerPackage.expiryDate` hiện chưa có job/điều kiện tự động chuyển `status` sang `"EXPIRED"` khi quá hạn.
5. **Tệp `prisma/dev.db`:** Tồn tại file SQLite cũ trong thư mục `prisma/` từ giai đoạn phát triển trước khi chuyển `datasource db` sang PostgreSQL.
