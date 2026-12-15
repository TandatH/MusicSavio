#!/usr/bin/env python3
"""
Beautiful Excel (.xlsx) Template & Full Report Generator for Trung tâm Âm nhạc Happy Days.
Usage:
  python scripts/excel_tools.py template <output_path> [db_path]
  python scripts/excel_tools.py export   <output_path> [db_path]
  python scripts/excel_tools.py payroll  <output_path> <db_path> <YYYY-MM>
"""

import os
import sqlite3
import sys
from datetime import datetime
import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

# Color Palette
NAVY = "1E3A8A"
INDIGO = "2D4FE0"
SLATE_BG = "F8FAFC"
SUBHEADER_BG = "EEF2FF"
BORDER_COLOR = "CBD5E1"
MUSIC_BG = "FFEDD5"
MUSIC_FG = "9A3412"
ENG_BG = "CCFBF1"
ENG_FG = "0F766E"
WARN_BG = "FEF3C7"
WARN_FG = "92400E"
DANGER_BG = "FEE2E2"
DANGER_FG = "991B1B"
OK_BG = "DCFCE7"
OK_FG = "166534"

THIN_SIDE = Side(border_style="thin", color=BORDER_COLOR)
BORDER_ALL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)

FONT_TITLE = Font(name="Calibri", size=15, bold=True, color="FFFFFF")
FONT_SUBTITLE = Font(name="Calibri", size=10, italic=True, color="334155")
FONT_HEADER = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
FONT_BODY = Font(name="Calibri", size=10, color="0F172A")
FONT_BOLD = Font(name="Calibri", size=10, bold=True, color="0F172A")

FILL_TITLE = PatternFill("solid", fgColor=NAVY)
FILL_HEADER = PatternFill("solid", fgColor=INDIGO)
FILL_SUBHEADER = PatternFill("solid", fgColor=SUBHEADER_BG)
FILL_ZEBRA = PatternFill("solid", fgColor=SLATE_BG)
FILL_MUSIC = PatternFill("solid", fgColor=MUSIC_BG)
FILL_ENG = PatternFill("solid", fgColor=ENG_BG)
FILL_WARN = PatternFill("solid", fgColor=WARN_BG)
FILL_DANGER = PatternFill("solid", fgColor=DANGER_BG)
FILL_OK = PatternFill("solid", fgColor=OK_BG)

MONEY_FMT = '#,##0 "đ"'


def fmt_date_vn(iso_str):
    if not iso_str:
        return ""
    s = str(iso_str)[:10]
    parts = s.split("-")
    if len(parts) == 3:
        return f"{parts[2]}/{parts[1]}/{parts[0]}"
    return s


def style_banner(ws, max_col, title_text, subtitle_text):
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max_col)
    c1 = ws.cell(1, 1, title_text)
    c1.font = FONT_TITLE
    c1.fill = FILL_TITLE
    c1.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 30

    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max_col)
    c2 = ws.cell(2, 1, subtitle_text)
    c2.font = FONT_SUBTITLE
    c2.fill = FILL_SUBHEADER
    c2.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 20


def style_header_row(ws, row_idx, headers):
    ws.row_dimensions[row_idx].height = 32
    for col_idx, text in enumerate(headers, start=1):
        cell = ws.cell(row_idx, col_idx, text)
        cell.font = FONT_HEADER
        cell.fill = FILL_HEADER
        cell.border = BORDER_ALL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def apply_sheet_chrome(ws, freeze_cell, widths, max_row):
    ws.freeze_panes = freeze_cell
    ws.views.sheetView[0].showGridLines = True
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True

    for idx, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = w

    if max_row >= 1:
        ws.auto_filter.ref = f"A{3 if ws.cell(3, 1).value else 1}:{get_column_letter(len(widths))}{max_row}"


def style_data_cell(cell, row_offset=0, align="left", num_format=None, bold=False):
    cell.font = FONT_BOLD if bold else FONT_BODY
    cell.border = BORDER_ALL
    cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=True)
    if row_offset % 2 == 1:
        cell.fill = FILL_ZEBRA
    if num_format:
        cell.number_format = num_format


def style_dept_badge(cell, dept):
    if dept == "Tiếng Anh":
        cell.fill = FILL_ENG
        cell.font = Font(name="Calibri", size=10, bold=True, color=ENG_FG)
    else:
        cell.fill = FILL_MUSIC
        cell.font = Font(name="Calibri", size=10, bold=True, color=MUSIC_FG)
    cell.alignment = Alignment(horizontal="center", vertical="center")


def get_db_connection(db_path):
    if db_path and os.path.exists(db_path):
        conn = sqlite3.connect(db_path)
        conn.row_factory = sqlite3.Row
        return conn
    return None


def build_template_workbook(db_path=None):
    wb = openpyxl.Workbook()
    conn = get_db_connection(db_path)

    # Fetch catalog data from DB if available so dropdowns match center catalog
    courses = []
    teachers = []
    curriculums = []
    branches = ["Happy Days"]
    holidays = [("2026-12-25", "Nghỉ lễ Giáng Sinh", "Tất cả"), ("2027-01-01", "Tết Dương Lịch 2027", "Tất cả")]

    if conn:
        courses = [dict(r) for r in conn.execute("SELECT * FROM courses WHERE active = 1 ORDER BY department, subject, name")]
        teachers = [dict(r) for r in conn.execute("SELECT t.*, b.name as branch_name FROM teachers t LEFT JOIN branches b ON b.id = t.branch_id WHERE t.active = 1 ORDER BY t.short_name")]
        curriculums = [dict(r) for r in conn.execute("SELECT * FROM curriculums ORDER BY department, name")]
        b_rows = [r["name"] for r in conn.execute("SELECT name FROM branches ORDER BY id")]
        if b_rows:
            branches = b_rows
        h_rows = conn.execute("SELECT h.holiday_date, h.name, COALESCE(b.name, 'Tất cả') as bname FROM holidays h LEFT JOIN branches b ON b.id = h.branch_id ORDER BY h.holiday_date").fetchall()
        if h_rows:
            holidays = [(r["holiday_date"], r["name"], r["bname"]) for r in h_rows]

    # 1. Sheet DS HỌC VIÊN (27 columns matching DSHV Happy Days.xlsx + Phân môn, Hình thức, Cơ sở)
    ws_hv = wb.active
    ws_hv.title = "DS HỌC VIÊN"
    hv_headers = [
        "STT", "TÊN", "HỌ VÀ TÊN HV", "NGÀY SINH", "NĂM SINH", "TÊN PHỤ HUYNH", "ĐIỆN THOẠI",
        "PHÂN MÔN", "BỘ MÔN", "HÌNH THỨC", "TRÌNH ĐỘ", "GIÁO TRÌNH", "NGÀY ĐỔI GT",
        "TÔN GIÁO", "GIỚI TÍNH", "CƠ SỞ", "GIÁO VIÊN", "NGÀY HỌC", "GIỜ HỌC", "KHÓA HỌC",
        "MỨC HP/BUỔI", "SỐ BUỔI", "MỨC HP", "GIẢM HP", "THÀNH TIỀN", "NGÀY BẮT ĐẦU", "GHI CHÚ"
    ]
    style_banner(
        ws_hv,
        len(hv_headers),
        "MẪU NHẬP DANH SÁCH HỌC VIÊN — TRUNG TÂM ÂM NHẠC HAPPY DAYS",
        "Hướng dẫn: Nhập thông tin vào các dòng từ dòng 4 trở xuống. Cột có mũi tên xổ xuống hỗ trợ chọn nhanh. Ngày dùng định dạng dd/mm/yyyy hoặc yyyy-mm-dd.",
    )
    style_header_row(ws_hv, 3, hv_headers)

    sample_students = [
        (1, "An", "Lê Thụy Tâm An", "30/01/2016", 2016, "Chị Diệu Trang", "0909759026", "Âm nhạc", "Piano", "Nhóm", "SC1", "HP 1A", "15/12/2026", "Công giáo", "Nữ", branches[0], "Sr Mỹ Anh", "2,4", "17:00-18:00", "SC1 & SC2_N_24b", 145833, 24, 0, "15/12/2026", "Mẫu Piano thường"),
        (2, "Khôi", "Nguyễn Minh Khôi", "14/05/2015", 2015, "Anh Quốc Bảo", "0903112244", "Âm nhạc", "Piano LCM", "2HV", "LCM 3", "LCM Grade 3", "15/12/2026", "Không", "Nam", branches[0], "Sr Hà", "3,5", "18:00-19:00", "LCM 3_2HV", 381667, 30, 0, "15/12/2026", "Mẫu Luyện thi LCM"),
    ]

    for idx, row_vals in enumerate(sample_students):
        r = 4 + idx
        ws_hv.row_dimensions[r].height = 24
        (stt, ten, hoten, ngaysinh, namsinh, ph, sdt, phanmon, bomon, hinhthuc, trinhdo, giaotrinh, ngaydoi, tongiao, gioitinh, coso, gv, ngayhoc, giohoc, khoahoc, muc_buoi, sobuoi, giam, ngaybd, ghichu) = row_vals
        values = [
            stt, ten, hoten, ngaysinh, namsinh, ph, sdt,
            phanmon, bomon, hinhthuc, trinhdo, giaotrinh, ngaydoi,
            tongiao, gioitinh, coso, gv, ngayhoc, giohoc, khoahoc,
            muc_buoi, sobuoi, f"=U{r}*V{r}", giam, f"=W{r}-X{r}", ngaybd, ghichu
        ]
        for c_idx, v in enumerate(values, start=1):
            cell = ws_hv.cell(r, c_idx, v)
            align = "center" if c_idx in (1, 4, 5, 8, 10, 11, 13, 15, 18, 22, 26) else ("right" if c_idx in (21, 23, 24, 25) else "left")
            fmt = MONEY_FMT if c_idx in (21, 23, 24, 25) else ("@" if c_idx == 7 else None)
            style_data_cell(cell, idx, align=align, num_format=fmt, bold=(c_idx in (3, 25)))
            if c_idx == 8:
                style_dept_badge(cell, phanmon)

    # Pre-format empty input rows 7..50 with formulas ready
    for r in range(7, 51):
        ws_hv.row_dimensions[r].height = 22
        for c_idx in range(1, len(hv_headers) + 1):
            val = None
            if c_idx == 1:
                val = f'=IF(C{r}="","",ROW()-3)'
            elif c_idx == 23:
                val = f'=IF(OR(U{r}="",V{r}=""),"",U{r}*V{r})'
            elif c_idx == 25:
                val = f'=IF(W{r}="","",W{r}-IF(X{r}="",0,X{r}))'
            cell = ws_hv.cell(r, c_idx, val)
            align = "center" if c_idx in (1, 4, 5, 8, 10, 11, 13, 15, 18, 22, 26) else ("right" if c_idx in (21, 23, 24, 25) else "left")
            fmt = MONEY_FMT if c_idx in (21, 23, 24, 25) else ("@" if c_idx == 7 else None)
            style_data_cell(cell, r - 4, align=align, num_format=fmt)

    # Data Validations on DS HỌC VIÊN
    def add_list_dv(ws, formula_or_csv, cell_range, error_style="information"):
        dv = DataValidation(type="list", formula1=formula_or_csv, allow_blank=True, errorStyle=error_style)
        ws.add_data_validation(dv)
        dv.add(cell_range)

    add_list_dv(ws_hv, '"Âm nhạc"', "H4:H100")
    add_list_dv(ws_hv, '"Piano,Piano LCM,Guitar,Trống,Thanh nhạc,Violin,Kèn / Ukulele"', "I4:I100")
    add_list_dv(ws_hv, '"Nhóm,Cá nhân 30\',Cá nhân 45\',2HV"', "J4:J100")
    add_list_dv(ws_hv, '"SC1,SC2,SC3,CB1,CB2,CB3,TC1,TC2,TC3,NC,ĐB,LCM 1,LCM 2,LCM 3,LCM 4,LCM 5,LCM 6,LCM 7,LCM 8"', "K4:K100")
    add_list_dv(ws_hv, '"Nữ,Nam"', "O4:O100")
    add_list_dv(ws_hv, '"24,12,8,57,30"', "V4:V100")

    hv_widths = [6, 12, 22, 13, 10, 18, 14, 12, 14, 14, 11, 24, 13, 12, 10, 20, 15, 11, 14, 26, 14, 10, 15, 13, 16, 13, 24]
    apply_sheet_chrome(ws_hv, "D4", hv_widths, 100)

    # 2. Sheet KHÓA HỌC
    ws_kh = wb.create_sheet("KHÓA HỌC")
    kh_headers = ["STT", "PHÂN MÔN", "BỘ MÔN", "HÌNH THỨC", "TRÌNH ĐỘ", "TÊN KHÓA HỌC", "SỐ BUỔI", "GIÁ KHÓA HỌC", "ĐƠN GIÁ / BUỔI", "THỜI LƯỢNG (PHÚT)"]
    style_banner(ws_kh, len(kh_headers), "DANH MỤC KHÓA HỌC ÂM NHẠC HAPPY DAYS", "Có thể thêm mới hoặc chỉnh sửa học phí; cột Đơn giá/buổi tự tính.")
    style_header_row(ws_kh, 3, kh_headers)
    for i, c in enumerate(courses):
        r = 4 + i
        ws_kh.row_dimensions[r].height = 22
        vals = [i + 1, c["department"], c["subject"], c["class_format"], c["level"], c["name"], c["sessions_count"], c["price"], f"=H{r}/G{r}", c["duration_minutes"]]
        for ci, v in enumerate(vals, 1):
            cell = ws_kh.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (1, 2, 4, 5, 7, 10) else ("right" if ci in (8, 9) else "left"), num_format=MONEY_FMT if ci in (8, 9) else None, bold=(ci == 6))
            if ci == 2:
                style_dept_badge(cell, c["department"])
    if courses:
        add_list_dv(ws_hv, f"='KHÓA HỌC'!$F$4:$F${3 + len(courses)}", "T4:T100")
    apply_sheet_chrome(ws_kh, "A4", [6, 13, 14, 12, 12, 30, 10, 16, 16, 16], max(4, 3 + len(courses)))

    # 3. Sheet GIÁO VIÊN
    ws_gv = wb.create_sheet("GIÁO VIÊN")
    gv_headers = ["HỌ VÀ TÊN", "TÊN GỌI", "PHÂN MÔN", "CHUYÊN MÔN", "SĐT", "EMAIL", "NGÀY LÀM VIỆC", "SỐ TIẾT / BUỔI", "LOẠI LƯƠNG", "MỨC LƯƠNG", "LỊCH SỬ LÀM VIỆC", "CƠ SỞ"]
    style_banner(ws_gv, len(gv_headers), "HỒ SƠ GIÁO VIÊN ÂM NHẠC HAPPY DAYS", "Lưu thông tin giáo viên và đơn giá tính lương theo tiết hoặc lương căn bản.")
    style_header_row(ws_gv, 3, gv_headers)
    for i, t in enumerate(teachers):
        r = 4 + i
        ws_gv.row_dimensions[r].height = 24
        vals = [t["full_name"], t["short_name"], t["department"], t["subjects"], t["phone"], t["email"], t["work_days"], t["periods_note"], "Theo tiết" if t["pay_type"] == "per_session" else "Lương tháng", t["rate_amount"], t["work_history"], t.get("branch_name") or branches[0]]
        for ci, v in enumerate(vals, 1):
            cell = ws_gv.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (3, 9) else ("right" if ci == 10 else "left"), num_format=MONEY_FMT if ci == 10 else ("@" if ci == 5 else None), bold=(ci == 2))
            if ci == 3:
                style_dept_badge(cell, t["department"])
    if teachers:
        add_list_dv(ws_hv, f"='GIÁO VIÊN'!$B$4:$B${3 + len(teachers)}", "Q4:Q100")
    apply_sheet_chrome(ws_gv, "A4", [22, 14, 13, 24, 14, 24, 22, 14, 14, 15, 20, 20], max(4, 3 + len(teachers)))

    # 4. Sheet GIÁO TRÌNH
    ws_gt = wb.create_sheet("GIÁO TRÌNH")
    gt_headers = ["TÊN HỌC CỤ / GIÁO TRÌNH", "PHÂN MÔN", "NGÀY NHẬP", "GIÁ NHẬP", "GIÁ BÁN", "SL NHẬP", "SL ĐÃ BÁN", "TỒN KHO", "SẮP HẾT?", "CƠ SỞ"]
    style_banner(ws_gt, len(gt_headers), "KHO GIÁO TRÌNH & HỌC CỤ TRUNG TÂM", "Cột Tồn kho (=SL nhập - SL bán) và cảnh báo Sắp hết (<=5 cuốn) tự động tính bằng công thức Excel.")
    style_header_row(ws_gt, 3, gt_headers)
    for i, g in enumerate(curriculums):
        r = 4 + i
        ws_gt.row_dimensions[r].height = 22
        vals = [g["name"], g["department"], g["import_date"], g["cost_price"], g["sell_price"], g["qty_in"], g["qty_sold"], f"=F{r}-G{r}", f'=IF(H{r}<=5,"Có","Không")', g["branch_name"]]
        for ci, v in enumerate(vals, 1):
            cell = ws_gt.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (2, 3, 6, 7, 8, 9) else ("right" if ci in (4, 5) else "left"), num_format=MONEY_FMT if ci in (4, 5) else None, bold=(ci == 1))
            if ci == 2:
                style_dept_badge(cell, g["department"])
            if ci == 9 and g["stock"] <= g["min_stock"]:
                cell.fill = FILL_DANGER
                cell.font = Font(name="Calibri", size=10, bold=True, color=DANGER_FG)
    if curriculums:
        add_list_dv(ws_hv, f"='GIÁO TRÌNH'!$A$4:$A${3 + len(curriculums)}", "L4:L100")
    apply_sheet_chrome(ws_gt, "A4", [30, 13, 13, 13, 14, 10, 11, 10, 11, 18], max(4, 3 + len(curriculums)))

    # 5. Sheet NGÀY LỄ NGHỈ
    ws_hl = wb.create_sheet("NGÀY LỄ NGHỈ")
    hl_headers = ["NGÀY NGHỈ (YYYY-MM-DD)", "TÊN DỊP LỄ / NGHỈ", "ÁP DỤNG CƠ SỞ"]
    style_banner(ws_hl, len(hl_headers), "LỊCH NGÀY LỄ NGHỈ TOÀN TRUNG TÂM", "Khi import vào web, hệ thống tự động dời ngày kết thúc các khóa học qua các ngày lễ này.")
    style_header_row(ws_hl, 3, hl_headers)
    for i, (d, nm, br) in enumerate(holidays):
        r = 4 + i
        ws_hl.row_dimensions[r].height = 22
        for ci, v in enumerate([d, nm, br], 1):
            style_data_cell(ws_hl.cell(r, ci, v), i, align="center" if ci in (1, 3) else "left")
    apply_sheet_chrome(ws_hl, "A4", [22, 36, 22], max(4, 3 + len(holidays)))

    if conn:
        conn.close()
    return wb


def build_export_workbook(db_path):
    conn = get_db_connection(db_path)
    if not conn:
        raise FileNotFoundError(f"Không tìm thấy cơ sở dữ liệu: {db_path}")

    wb = openpyxl.Workbook()
    now_label = datetime.now().strftime("%d/%m/%Y %H:%M")

    # 1. TỔNG QUAN
    ws_ov = wb.active
    ws_ov.title = "TỔNG QUAN"
    style_banner(ws_ov, 4, "BÁO CÁO TỔNG HỢP TRUNG TÂM ÂM NHẠC HAPPY DAYS", f"Xuất lúc {now_label} — Dữ liệu đồng bộ trực tiếp từ hệ thống quản lý")
    style_header_row(ws_ov, 3, ["CHỈ SỐ HOẠT ĐỘNG", "GIÁ TRỊ", "CHI TIẾT / GHI CHÚ", "PHÂN LOẠI"])

    st_active = conn.execute("SELECT COUNT(*) as c FROM students WHERE status = 'Đang học'").fetchone()["c"]
    enr_music = conn.execute("SELECT COUNT(*) as c FROM enrollments WHERE status = 'Đang học' AND department = 'Âm nhạc'").fetchone()["c"]
    expiring = conn.execute("SELECT COUNT(*) as c FROM enrollments WHERE status = 'Đang học' AND remaining_sessions <= 3").fetchone()["c"]
    total_billed = conn.execute("SELECT COALESCE(SUM(total_amount),0) as s FROM invoices").fetchone()["s"]
    total_paid = conn.execute("SELECT COALESCE(SUM(paid_amount),0) as s FROM invoices").fetchone()["s"]
    total_exp = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM expenses").fetchone()["s"]
    low_stock = conn.execute("SELECT COUNT(*) as c FROM curriculums WHERE stock <= min_stock").fetchone()["c"]

    overview_rows = [
        ("Tổng học viên đang học", st_active, "Tổng số học viên đang theo học tại trung tâm", "Học viên", None),
        ("Khóa Âm nhạc đang chạy", enr_music, "Piano, Guitar, Trống, Thanh nhạc, Violin", "Âm nhạc", None),
        ("Khóa sắp kết thúc (<= 3 buổi)", expiring, "Cần liên hệ phụ huynh báo phí gia hạn", "Cảnh báo", None),
        ("Tổng doanh số hóa đơn", total_billed, "Tổng giá trị học phí & giáo trình đã lập hóa đơn", "Tài chính", MONEY_FMT),
        ("Tổng thực thu", total_paid, "Số tiền đã thu qua Tiền mặt & Chuyển khoản", "Tài chính", MONEY_FMT),
        ("Tổng công nợ còn lại", "=B7-B8", "Học phí phụ huynh chưa thanh toán", "Tài chính", MONEY_FMT),
        ("Tổng chi phí vận hành đã ghi nhận", total_exp, "Mặt bằng, điện nước, bảo trì nhạc cụ...", "Chi phí", MONEY_FMT),
        ("Giáo trình sắp hết kho (<= 5 cuốn)", low_stock, "Cần nhập thêm sách về kho", "Kho sách", None),
    ]
    for i, (label, val, note, cat, num_fmt) in enumerate(overview_rows):
        r = 4 + i
        ws_ov.row_dimensions[r].height = 24
        style_data_cell(ws_ov.cell(r, 1, label), i, bold=True)
        style_data_cell(ws_ov.cell(r, 2, val), i, align="right", num_format=num_fmt, bold=True)
        style_data_cell(ws_ov.cell(r, 3, note), i)
        c4 = ws_ov.cell(r, 4, cat)
        style_data_cell(c4, i, align="center")
        if cat in ("Âm nhạc", "Tiếng Anh"):
            style_dept_badge(c4, cat)
    apply_sheet_chrome(ws_ov, "A4", [34, 20, 48, 16], 3 + len(overview_rows))

    # 2. DS HỌC VIÊN (Full 27 columns)
    ws_hv = wb.create_sheet("DS HỌC VIÊN")
    hv_headers = [
        "MÃ HV", "TÊN", "HỌ VÀ TÊN HV", "NGÀY SINH", "NĂM SINH", "PHỤ HUYNH", "ĐIỆN THOẠI",
        "PHÂN MÔN", "BỘ MÔN", "HÌNH THỨC", "TRÌNH ĐỘ", "GIÁO TRÌNH", "CƠ SỞ", "GIÁO VIÊN",
        "KHÓA HỌC", "NGÀY HỌC", "GIỜ HỌC", "PHÒNG HỌC", "NGÀY BẮT ĐẦU", "DỰ KIẾN KẾT THÚC",
        "TỔNG BUỔI", "ĐÃ HỌC", "NGHỈ PHÉP", "CÒN LẠI", "HỌC PHÍ", "GIẢM HP", "TRẠNG THÁI", "GHI CHÚ"
    ]
    style_banner(ws_hv, len(hv_headers), "DANH SÁCH HỌC VIÊN & TIẾN ĐỘ KHÓA HỌC", f"Cập nhật đến {now_label} — Đầy đủ lịch học, ngày dự kiến kết thúc và số buổi còn lại.")
    style_header_row(ws_hv, 3, hv_headers)

    hv_rows = conn.execute(
        """
        SELECT s.code, s.short_name, s.full_name, s.dob, s.birth_year, s.parent_name, s.parent_phone,
               s.notes, b.name as branch_name,
               e.department, e.subject, e.class_format, e.level, e.curriculum_name, e.course_name,
               e.study_days, e.study_time, e.room, e.start_date, e.expected_end_date,
               e.total_sessions, e.used_sessions, e.excused_sessions, e.remaining_sessions,
               e.final_fee, e.discount_amount, COALESCE(e.status, s.status) as st_status,
               t.short_name as teacher_name
        FROM students s
        LEFT JOIN branches b ON b.id = s.branch_id
        LEFT JOIN enrollments e ON e.student_id = s.id
        LEFT JOIN teachers t ON t.id = e.teacher_id
        ORDER BY s.code ASC, e.id DESC
        """
    ).fetchall()

    for i, row in enumerate(hv_rows):
        r = 4 + i
        ws_hv.row_dimensions[r].height = 24
        vals = [
            row["code"], row["short_name"], row["full_name"], fmt_date_vn(row["dob"]), row["birth_year"] or "",
            row["parent_name"], row["parent_phone"], row["department"] or "—", row["subject"] or "—",
            row["class_format"] or "—", row["level"] or "—", row["curriculum_name"] or "—", row["branch_name"] or "",
            row["teacher_name"] or "—", row["course_name"] or "Chưa đăng ký", row["study_days"] or "—",
            row["study_time"] or "—", row["room"] or "—", fmt_date_vn(row["start_date"]), fmt_date_vn(row["expected_end_date"]),
            row["total_sessions"] or 0, row["used_sessions"] or 0, row["excused_sessions"] or 0, row["remaining_sessions"] or 0,
            row["final_fee"] or 0, row["discount_amount"] or 0, row["st_status"], row["notes"] or ""
        ]
        for ci, v in enumerate(vals, 1):
            cell = ws_hv.cell(r, ci, v)
            align = "center" if ci in (1, 4, 5, 8, 10, 11, 16, 19, 20, 21, 22, 23, 24, 27) else ("right" if ci in (25, 26) else "left")
            fmt = MONEY_FMT if ci in (25, 26) else ("@" if ci == 7 else None)
            style_data_cell(cell, i, align=align, num_format=fmt, bold=(ci in (3, 24)))
            if ci == 8 and row["department"]:
                style_dept_badge(cell, row["department"])
            if ci == 24 and row["remaining_sessions"] is not None and row["remaining_sessions"] <= 3 and row["st_status"] == "Đang học":
                cell.fill = FILL_WARN
                cell.font = Font(name="Calibri", size=10, bold=True, color=WARN_FG)
            if ci == 27:
                if v == "Đang học":
                    cell.fill = FILL_OK
                    cell.font = Font(name="Calibri", size=10, bold=True, color=OK_FG)
                elif v == "Hoàn thành":
                    cell.fill = FILL_SUBHEADER

    apply_sheet_chrome(ws_hv, "D4", [10, 12, 22, 12, 10, 18, 13, 12, 12, 10, 10, 22, 18, 14, 26, 10, 14, 15, 13, 14, 10, 9, 10, 10, 15, 13, 13, 24], max(4, 3 + len(hv_rows)))

    # 3. HỌC PHÍ & CÔNG NỢ
    ws_inv = wb.create_sheet("HỌC PHÍ & CÔNG NỢ")
    inv_headers = ["STT", "SỐ HÓA ĐƠN", "MÃ HV", "HỌC VIÊN", "PHỤ HUYNH", "ĐIỆN THOẠI", "NỘI DUNG THU", "THỜI GIAN KHÓA", "TỔNG TIỀN", "ĐÃ THU", "CÒN NỢ", "HẠN THU", "TRẠNG THÁI", "GHI CHÚ"]
    style_banner(ws_inv, len(inv_headers), "BÁO CÁO HỌC PHÍ, ĐÃ THU & CÔNG NỢ", f"Xuất lúc {now_label} — Đầy đủ ngày khóa học & cột Còn nợ tự tính.")
    style_header_row(ws_inv, 3, inv_headers)

    inv_rows = conn.execute(
        """
        SELECT i.*, s.code, s.full_name, s.parent_name, s.parent_phone,
               COALESCE(NULLIF(i.course_start_date, ''), e.start_date, '') as c_start,
               COALESCE(NULLIF(i.course_end_date, ''), e.expected_end_date, '') as c_end
        FROM invoices i
        JOIN students s ON s.id = i.student_id
        LEFT JOIN enrollments e ON e.id = i.enrollment_id
        ORDER BY i.id DESC
        """
    ).fetchall()
    for i, row in enumerate(inv_rows):
        r = 4 + i
        ws_inv.row_dimensions[r].height = 23
        course_range = f"{fmt_date_vn(row['c_start'])} → {fmt_date_vn(row['c_end'])}" if (row["c_start"] or row["c_end"]) else ""
        vals = [i + 1, row["invoice_no"], row["code"], row["full_name"], row["parent_name"], row["parent_phone"], row["title"], course_range, row["total_amount"], row["paid_amount"], f"=I{r}-J{r}", fmt_date_vn(row["due_date"]), row["status"], row["note"]]
        for ci, v in enumerate(vals, 1):
            cell = ws_inv.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (1, 2, 3, 8, 12, 13) else ("right" if ci in (9, 10, 11) else "left"), num_format=MONEY_FMT if ci in (9, 10, 11) else ("@" if ci == 6 else None), bold=(ci in (2, 11)))
            if ci == 13:
                if v == "Đã thanh toán":
                    cell.fill = FILL_OK
                    cell.font = Font(name="Calibri", size=10, bold=True, color=OK_FG)
                elif v == "Thu một phần":
                    cell.fill = FILL_WARN
                    cell.font = Font(name="Calibri", size=10, bold=True, color=WARN_FG)
                else:
                    cell.fill = FILL_DANGER
                    cell.font = Font(name="Calibri", size=10, bold=True, color=DANGER_FG)

    if inv_rows:
        tot_r = 4 + len(inv_rows)
        ws_inv.row_dimensions[tot_r].height = 25
        ws_inv.cell(tot_r, 8, "TỔNG CỘNG").font = FONT_BOLD
        for ci, col_let in [(9, "I"), (10, "J"), (11, "K")]:
            c = ws_inv.cell(tot_r, ci, f"=SUM({col_let}4:{col_let}{tot_r - 1})")
            style_data_cell(c, 0, align="right", num_format=MONEY_FMT, bold=True)
            c.fill = FILL_SUBHEADER
    apply_sheet_chrome(ws_inv, "A4", [6, 15, 10, 22, 18, 13, 28, 24, 16, 16, 16, 13, 15, 24], max(4, 3 + len(inv_rows)))

    # 4. ĐIỂM DANH & NHẬN XÉT
    ws_att = wb.create_sheet("ĐIỂM DANH & NHẬN XÉT")
    att_headers = ["NGÀY HỌC", "GIỜ HỌC", "MÃ HV", "HỌC VIÊN", "PHÂN MÔN", "BỘ MÔN", "KHÓA HỌC", "GIÁO VIÊN", "TRẠNG THÁI (3 TH)", "GHI CHÚ & HẠN BÙ"]
    style_banner(ws_att, len(att_headers), "NHẬT KÝ ĐIỂM DANH BUỔI HỌC", f"Xuất lúc {now_label}")
    style_header_row(ws_att, 3, att_headers)
    status_vn = {
        "present": "Có mặt",
        "absent": "Vắng không bù (tính học)",
        "excused": "Vắng có bù",
        "excused_no_makeup": "Vắng CP (không bù)",
        "makeup": "Đã học bù",
    }
    att_rows = conn.execute(
        """
        SELECT a.session_date, a.study_time, s.code, s.full_name, e.department, e.subject, e.course_name,
               t.short_name as teacher_name, a.status, a.makeup_mode, a.makeup_date, a.makeup_deadline, a.note
        FROM attendance a
        JOIN students s ON s.id = a.student_id
        JOIN enrollments e ON e.id = a.enrollment_id
        LEFT JOIN teachers t ON t.id = a.teacher_id
        ORDER BY a.session_date DESC
        """
    ).fetchall()
    for i, row in enumerate(att_rows):
        r = 4 + i
        ws_att.row_dimensions[r].height = 22
        st_label = status_vn.get(row["status"], row["status"])
        extra = []
        if row["makeup_date"]:
            extra.append(f"Bù: {fmt_date_vn(row['makeup_date'])}")
        if row["makeup_deadline"]:
            extra.append(f"Hạn: {fmt_date_vn(row['makeup_deadline'])}")
        if row["note"]:
            extra.append(row["note"])
        vals = [fmt_date_vn(row["session_date"]), row["study_time"], row["code"], row["full_name"], row["department"], row["subject"], row["course_name"], row["teacher_name"] or "—", st_label, " • ".join(extra)]
        for ci, v in enumerate(vals, 1):
            cell = ws_att.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (1, 2, 3, 5, 9) else "left")
            if ci == 5:
                style_dept_badge(cell, row["department"])
    apply_sheet_chrome(ws_att, "A4", [13, 14, 10, 22, 13, 13, 26, 15, 24, 34], max(4, 3 + len(att_rows)))

    # 4b. NHẬN XÉT HỌC VIÊN (riêng biệt)
    ws_rev = wb.create_sheet("NHẬN XÉT HỌC VIÊN")
    rev_headers = ["NGÀY ĐÁNH GIÁ", "MÃ HV", "HỌC VIÊN", "PHÂN MÔN", "KHÓA HỌC", "LOẠI", "GIÁO VIÊN", "TRẠNG THÁI DUYỆT", "ĐIỂM KỸ NĂNG", "NHẬN XÉT CHI TIẾT"]
    style_banner(ws_rev, len(rev_headers), "SỔ NHẬN XÉT & ĐÁNH GIÁ HỌC VIÊN", f"Xuất lúc {now_label} — Trung tâm Âm nhạc Happy Days")
    style_header_row(ws_rev, 3, rev_headers)
    rev_rows = conn.execute(
        """
        SELECT p.*, s.code, s.full_name, e.course_name, COALESCE(e.department, s.department) as dept, t.short_name as teacher_name
        FROM progress_notes p
        JOIN students s ON s.id = p.student_id
        LEFT JOIN enrollments e ON e.id = p.enrollment_id
        LEFT JOIN teachers t ON t.id = p.teacher_id
        ORDER BY p.note_date DESC, p.id DESC
        """
    ).fetchall()
    rev_status_map = {"approved": "Đã duyệt gửi PH", "pending": "Chờ giáo vụ duyệt", "rejected": "Cần sửa lại"}
    for i, row in enumerate(rev_rows):
        r = 4 + i
        ws_rev.row_dimensions[r].height = 24
        ap_status = rev_status_map.get(row["approval_status"] if "approval_status" in row.keys() else "approved", "Đã duyệt gửi PH")
        vals = [fmt_date_vn(row["note_date"]), row["code"], row["full_name"], row["dept"], row["course_name"] or "Chung", row["note_type"], row["teacher_name"] or "—", ap_status, row["skill_scores"], row["comment"]]
        for ci, v in enumerate(vals, 1):
            cell = ws_rev.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (1, 2, 4, 6, 8) else "left")
            if ci == 4:
                style_dept_badge(cell, row["dept"])
    apply_sheet_chrome(ws_rev, "A4", [14, 10, 22, 13, 26, 13, 15, 20, 32, 44], max(4, 3 + len(rev_rows)))

    # 5. GIÁO VIÊN & CHẤM CÔNG
    ws_gv = wb.create_sheet("GIÁO VIÊN & LƯƠNG")
    gv_headers = ["HỌ VÀ TÊN", "TÊN GỌI", "PHÂN MÔN", "CHUYÊN MÔN", "SĐT", "EMAIL", "NGÀY LÀM VIỆC", "LOẠI LƯƠNG", "ĐƠN GIÁ", "SỐ TIẾT ĐÃ DẠY", "LƯƠNG TẠM TÍNH", "CƠ SỞ"]
    style_banner(ws_gv, len(gv_headers), "DANH SÁCH GIÁO VIÊN & CHẤM CÔNG", f"Xuất lúc {now_label}")
    style_header_row(ws_gv, 3, gv_headers)
    gv_rows = conn.execute(
        """
        SELECT t.*, b.name as branch_name, COALESCE(SUM(c.sessions_taught), 0) as total_sessions
        FROM teachers t
        LEFT JOIN branches b ON b.id = t.branch_id
        LEFT JOIN teacher_checkins c ON c.teacher_id = t.id
        GROUP BY t.id
        ORDER BY t.short_name ASC
        """
    ).fetchall()
    for i, row in enumerate(gv_rows):
        r = 4 + i
        ws_gv.row_dimensions[r].height = 23
        pay_formula = f"=I{r}" if row["pay_type"] == "base_salary" else f"=I{r}*J{r}"
        vals = [row["full_name"], row["short_name"], row["department"], row["subjects"], row["phone"], row["email"], row["work_days"], "Lương tháng" if row["pay_type"] == "base_salary" else "Theo tiết", row["rate_amount"], row["total_sessions"], pay_formula, row["branch_name"] or ""]
        for ci, v in enumerate(vals, 1):
            cell = ws_gv.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (3, 8, 10) else ("right" if ci in (9, 11) else "left"), num_format=MONEY_FMT if ci in (9, 11) else ("@" if ci == 5 else None), bold=(ci in (2, 11)))
            if ci == 3:
                style_dept_badge(cell, row["department"])
    apply_sheet_chrome(ws_gv, "A4", [22, 14, 13, 24, 14, 24, 22, 13, 14, 14, 16, 20], max(4, 3 + len(gv_rows)))

    # 5b. CHẤM CÔNG GPS
    ws_gps = wb.create_sheet("CHẤM CÔNG GPS")
    gps_headers = ["NGÀY", "GIÁO VIÊN", "CƠ SỞ", "GIỜ VÀO", "GIỜ RA", "SỐ TIẾT", "HÌNH THỨC", "VĨ ĐỘ (LAT)", "KINH ĐỘ (LNG)", "KHOẢNG CÁCH (M)", "TRẠNG THÁI GPS", "GHI CHÚ"]
    style_banner(ws_gps, len(gps_headers), "NHẬT KÝ CHẤM CÔNG & ĐỊNH VỊ GPS GIÁO VIÊN", f"Xuất lúc {now_label}")
    style_header_row(ws_gps, 3, gps_headers)
    gps_rows = conn.execute(
        """
        SELECT c.*, t.short_name as teacher_name, b.name as branch_name
        FROM teacher_checkins c
        JOIN teachers t ON t.id = c.teacher_id
        LEFT JOIN branches b ON b.id = c.branch_id
        ORDER BY c.checkin_date DESC, c.checkin_time DESC
        """
    ).fetchall()
    for i, row in enumerate(gps_rows):
        r = 4 + i
        ws_gps.row_dimensions[r].height = 22
        vals = [
            fmt_date_vn(row["checkin_date"]), row["teacher_name"], row["branch_name"] or "",
            row["checkin_time"], row["checkout_time"] or "", row["sessions_taught"], row["method"],
            row["latitude"] if row["latitude"] is not None else "", row["longitude"] if row["longitude"] is not None else "",
            row["distance_m"] if row["distance_m"] is not None else "", row["location_status"] or "Không có GPS", row["note"] or ""
        ]
        for ci, v in enumerate(vals, 1):
            cell = ws_gps.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (1, 4, 5, 6, 7, 10, 11) else "left")
            if ci == 11:
                if v == "Hợp lệ":
                    cell.fill = FILL_OK
                    cell.font = Font(name="Calibri", size=10, bold=True, color=OK_FG)
                elif v == "Ngoài phạm vi":
                    cell.fill = FILL_DANGER
                    cell.font = Font(name="Calibri", size=10, bold=True, color=DANGER_FG)
    apply_sheet_chrome(ws_gps, "A4", [13, 16, 20, 10, 10, 10, 13, 13, 13, 16, 16, 24], max(4, 3 + len(gps_rows)))

    # 6. GIÁO TRÌNH
    ws_gt = wb.create_sheet("GIÁO TRÌNH")
    gt_headers = ["TÊN HỌC CỤ / GIÁO TRÌNH", "PHÂN MÔN", "NGÀY NHẬP", "GIÁ NHẬP", "GIÁ BÁN", "SL NHẬP", "SL ĐÃ BÁN", "TỒN KHO", "SẮP HẾT?", "CƠ SỞ"]
    style_banner(ws_gt, len(gt_headers), "KHO GIÁO TRÌNH & HỌC CỤ", f"Xuất lúc {now_label}")
    style_header_row(ws_gt, 3, gt_headers)
    gt_rows = conn.execute("SELECT * FROM curriculums ORDER BY department, name").fetchall()
    for i, g in enumerate(gt_rows):
        r = 4 + i
        ws_gt.row_dimensions[r].height = 22
        vals = [g["name"], g["department"], g["import_date"], g["cost_price"], g["sell_price"], g["qty_in"], g["qty_sold"], f"=F{r}-G{r}", f'=IF(H{r}<=5,"Có","Không")', g["branch_name"]]
        for ci, v in enumerate(vals, 1):
            cell = ws_gt.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (2, 3, 6, 7, 8, 9) else ("right" if ci in (4, 5) else "left"), num_format=MONEY_FMT if ci in (4, 5) else None, bold=(ci == 1))
            if ci == 2:
                style_dept_badge(cell, g["department"])
            if ci == 9 and g["stock"] <= g["min_stock"]:
                cell.fill = FILL_DANGER
                cell.font = Font(name="Calibri", size=10, bold=True, color=DANGER_FG)
    apply_sheet_chrome(ws_gt, "A4", [30, 13, 13, 13, 14, 10, 11, 10, 11, 18], max(4, 3 + len(gt_rows)))

    # 7. KHÓA HỌC & NGÀY LỄ
    ws_kh = wb.create_sheet("KHÓA HỌC")
    kh_headers = ["STT", "PHÂN MÔN", "BỘ MÔN", "HÌNH THỨC", "TRÌNH ĐỘ", "TÊN KHÓA HỌC", "SỐ BUỔI", "GIÁ KHÓA HỌC", "ĐƠN GIÁ / BUỔI"]
    style_banner(ws_kh, len(kh_headers), "DANH MỤC KHÓA HỌC", f"Xuất lúc {now_label}")
    style_header_row(ws_kh, 3, kh_headers)
    kh_rows = conn.execute("SELECT * FROM courses ORDER BY department, subject, name").fetchall()
    for i, c in enumerate(kh_rows):
        r = 4 + i
        ws_kh.row_dimensions[r].height = 22
        vals = [i + 1, c["department"], c["subject"], c["class_format"], c["level"], c["name"], c["sessions_count"], c["price"], f"=H{r}/G{r}"]
        for ci, v in enumerate(vals, 1):
            cell = ws_kh.cell(r, ci, v)
            style_data_cell(cell, i, align="center" if ci in (1, 2, 4, 5, 7) else ("right" if ci in (8, 9) else "left"), num_format=MONEY_FMT if ci in (8, 9) else None, bold=(ci == 6))
            if ci == 2:
                style_dept_badge(cell, c["department"])
    apply_sheet_chrome(ws_kh, "A4", [6, 13, 14, 12, 12, 30, 10, 16, 16], max(4, 3 + len(kh_rows)))

    ws_hl = wb.create_sheet("NGÀY LỄ NGHỈ")
    style_banner(ws_hl, 3, "NGÀY LỄ NGHỈ TRUNG TÂM", f"Xuất lúc {now_label}")
    style_header_row(ws_hl, 3, ["NGÀY NGHỈ", "TÊN DỊP LỄ / NGHỈ", "CƠ SỞ"])
    hl_rows = conn.execute("SELECT h.holiday_date, h.name, COALESCE(b.name, 'Tất cả') as bname FROM holidays h LEFT JOIN branches b ON b.id = h.branch_id ORDER BY h.holiday_date").fetchall()
    for i, h in enumerate(hl_rows):
        r = 4 + i
        for ci, v in enumerate([fmt_date_vn(h["holiday_date"]), h["name"], h["bname"]], 1):
            style_data_cell(ws_hl.cell(r, ci, v), i, align="center" if ci in (1, 3) else "left")
    apply_sheet_chrome(ws_hl, "A4", [16, 36, 22], max(4, 3 + len(hl_rows)))

    conn.close()
    return wb


def sanitize_sheet_name(name, existing):
    bad = ['\\', '/', '?', '*', ':', '[', ']']
    clean = ''.join('_' if c in bad else c for c in str(name or 'GV')).strip()[:28] or 'GV'
    cand = clean
    idx = 2
    while cand in existing:
        cand = f"{clean[:25]}_{idx}"
        idx += 1
    existing.add(cand)
    return cand


def build_payroll_workbook(db_path, month_ym=None, teacher_id=None):
    conn = get_db_connection(db_path)
    if not conn:
        raise FileNotFoundError(f"Không tìm thấy cơ sở dữ liệu: {db_path}")

    month_ym = (month_ym or datetime.now().strftime("%Y-%m"))[:7]
    wb = openpyxl.Workbook()
    ws_sum = wb.active
    ws_sum.title = "TỔNG HỢP LƯƠNG GV"
    now_label = datetime.now().strftime("%d/%m/%Y %H:%M")

    if teacher_id:
        teachers = conn.execute("SELECT * FROM teachers WHERE id = ?", (int(teacher_id),)).fetchall()
    else:
        teachers = conn.execute("SELECT * FROM teachers WHERE active = 1 ORDER BY short_name ASC").fetchall()

    sum_headers = [
        "STT", "TÊN GỌI GV", "HỌ VÀ TÊN", "PHÂN MÔN", "HÌNH THỨC",
        "ĐƠN GIÁ / MỨC", "BUỔI DẠY HV", "TIẾT CHECK-IN QR",
        "LƯƠNG CƠ BẢN", "THƯỞNG (+)", "TRỪ (-)", "THỰC LĨNH"
    ]
    style_banner(
        ws_sum,
        len(sum_headers),
        f"BẢNG LƯƠNG GIÁO VIÊN THÁNG {month_ym[5:7]}/{month_ym[:4]} — HAPPY DAYS",
        f"Xuất lúc {now_label} — Tính theo buổi dạy từng học viên / check-in QR & cộng trừ (+-)"
    )
    style_header_row(ws_sum, 3, sum_headers)

    used_sheet_names = {"TỔNG HỢP LƯƠNG GV"}
    summary_data = []

    for idx, t in enumerate(teachers):
        tid = t["id"]
        att_rows = conn.execute(
            """
            SELECT a.student_id, a.enrollment_id, a.session_date,
                   s.code as student_code, s.full_name as student_name,
                   e.course_name, e.subject
            FROM attendance a
            JOIN students s ON s.id = a.student_id
            JOIN enrollments e ON e.id = a.enrollment_id
            WHERE a.teacher_id = ? AND a.session_date LIKE ? AND a.status IN ('present', 'makeup')
            ORDER BY s.full_name ASC, a.session_date ASC
            """,
            (tid, f"{month_ym}%"),
        ).fetchall()

        qr_row = conn.execute(
            "SELECT COALESCE(SUM(sessions_taught), 0) as s FROM teacher_checkins WHERE teacher_id = ? AND checkin_date LIKE ?",
            (tid, f"{month_ym}%"),
        ).fetchone()
        qr_sessions = int(qr_row["s"] or 0)

        adj_rows = conn.execute(
            "SELECT * FROM teacher_salary_adjustments WHERE teacher_id = ? AND month_ym = ? ORDER BY id ASC",
            (tid, month_ym),
        ).fetchall()
        bonus_total = sum(int(a["amount"] or 0) for a in adj_rows if a["adj_type"] == "bonus")
        deduct_total = sum(int(a["amount"] or 0) for a in adj_rows if a["adj_type"] == "deduction")

        # Group per-student teaching
        grouped = {}
        for a in att_rows:
            k = (a["student_id"], a["enrollment_id"])
            if k not in grouped:
                grouped[k] = {
                    "code": a["student_code"],
                    "name": a["student_name"],
                    "course": a["course_name"],
                    "subject": a["subject"],
                    "sessions": 0,
                    "dates": [],
                }
            grouped[k]["sessions"] += 1
            grouped[k]["dates"].append(fmt_date_vn(a["session_date"]))

        student_sessions = len(att_rows)
        effective_sessions = student_sessions if student_sessions > 0 else qr_sessions
        base_pay = int(t["rate_amount"] or 0) if t["pay_type"] == "base_salary" else effective_sessions * int(t["rate_amount"] or 0)

        r = 4 + idx
        ws_sum.row_dimensions[r].height = 24
        base_formula = f"=F{r}" if t["pay_type"] == "base_salary" else f"=F{r}*IF(G{r}>0,G{r},H{r})"
        net_formula = f"=I{r}+J{r}-K{r}"
        row_vals = [
            idx + 1, t["short_name"], t["full_name"], t["department"],
            "Lương tháng" if t["pay_type"] == "base_salary" else "Theo buổi/tiết",
            int(t["rate_amount"] or 0), student_sessions, qr_sessions,
            base_formula, bonus_total, deduct_total, net_formula
        ]
        for ci, v in enumerate(row_vals, 1):
            cell = ws_sum.cell(r, ci, v)
            style_data_cell(
                cell, idx,
                align="center" if ci in (1, 4, 5, 7, 8) else ("right" if ci in (6, 9, 10, 11, 12) else "left"),
                num_format=MONEY_FMT if ci in (6, 9, 10, 11, 12) else None,
                bold=(ci in (2, 12)),
            )
            if ci == 4:
                style_dept_badge(cell, t["department"])

        summary_data.append((t, grouped, qr_sessions, base_pay, bonus_total, deduct_total, adj_rows))

    if teachers:
        tot_r = 4 + len(teachers)
        ws_sum.row_dimensions[tot_r].height = 26
        ws_sum.cell(tot_r, 6, "TỔNG CỘNG").font = FONT_BOLD
        for ci, col_let in [(7, "G"), (8, "H"), (9, "I"), (10, "J"), (11, "K"), (12, "L")]:
            c = ws_sum.cell(tot_r, ci, f"=SUM({col_let}4:{col_let}{tot_r - 1})")
            style_data_cell(c, 0, align="right", num_format=MONEY_FMT if ci >= 9 else None, bold=True)
            c.fill = FILL_SUBHEADER

    apply_sheet_chrome(ws_sum, "A4", [6, 16, 22, 13, 14, 15, 13, 14, 16, 15, 15, 17], max(4, 3 + len(teachers)))

    # Individual worksheet per teacher
    for (t, grouped, qr_sessions, base_pay, bonus_total, deduct_total, adj_rows) in summary_data:
        sname = sanitize_sheet_name(t["short_name"] or t["full_name"], used_sheet_names)
        ws_t = wb.create_sheet(sname)
        headers_t = ["STT", "MÃ HV", "HỌC VIÊN", "KHÓA HỌC", "BỘ MÔN", "SỐ BUỔI", "NGÀY DẠY", "ĐƠN GIÁ", "THÀNH TIỀN"]
        pay_mode_label = "Lương tháng cố định" if t["pay_type"] == "base_salary" else f"{int(t['rate_amount'] or 0):,}đ / buổi"
        style_banner(
            ws_t,
            len(headers_t),
            f"PHIẾU LƯƠNG: {t['full_name']} ({t['short_name']}) — THÁNG {month_ym[5:7]}/{month_ym[:4]}",
            f"Phân môn: {t['department']} • Chuyên môn: {t['subjects']} • Hình thức: {pay_mode_label} • Check-in QR: {qr_sessions} tiết"
        )
        style_header_row(ws_t, 3, headers_t)

        items = list(grouped.values())
        cur_row = 4
        if items:
            for j, st in enumerate(items):
                r = cur_row + j
                ws_t.row_dimensions[r].height = 23
                rate = 0 if t["pay_type"] == "base_salary" else int(t["rate_amount"] or 0)
                vals = [j + 1, st["code"], st["name"], st["course"], st["subject"], st["sessions"], ", ".join(st["dates"]), rate, f"=F{r}*H{r}"]
                for ci, v in enumerate(vals, 1):
                    style_data_cell(
                        ws_t.cell(r, ci, v), j,
                        align="center" if ci in (1, 2, 6) else ("right" if ci in (8, 9) else "left"),
                        num_format=MONEY_FMT if ci in (8, 9) else None,
                        bold=(ci in (3, 9)),
                    )
            cur_row += len(items)
        else:
            ws_t.merge_cells(start_row=cur_row, start_column=1, end_row=cur_row, end_column=len(headers_t))
            msg = ws_t.cell(cur_row, 1, f"Không có lượt điểm danh theo từng HV trong tháng {month_ym}; tính theo Lương tháng / QR Check-in ({qr_sessions} tiết).")
            style_data_cell(msg, 0, align="left")
            cur_row += 1

        # Section 2: Lương +- (Thưởng / Khấu trừ)
        cur_row += 1
        ws_t.merge_cells(start_row=cur_row, start_column=1, end_row=cur_row, end_column=len(headers_t))
        sec2 = ws_t.cell(cur_row, 1, "CÁC KHOẢN ĐIỀU CHỈNH LƯƠNG (+/-)")
        sec2.font = FONT_HEADER
        sec2.fill = FILL_TITLE
        sec2.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        ws_t.row_dimensions[cur_row].height = 24
        cur_row += 1

        style_header_row(ws_t, cur_row, ["STT", "LOẠI (+/-)", "NỘI DUNG", "GHI CHÚ", "", "", "", "", "SỐ TIỀN (+/-)"])
        ws_t.merge_cells(start_row=cur_row, start_column=4, end_row=cur_row, end_column=8)
        cur_row += 1

        if adj_rows:
            for k, adj in enumerate(adj_rows):
                ws_t.row_dimensions[cur_row].height = 22
                signed_amt = int(adj["amount"] or 0) * (1 if adj["adj_type"] == "bonus" else -1)
                lbl = "+ Cộng (Thưởng/PC)" if adj["adj_type"] == "bonus" else "- Trừ (Tạm ứng/KT)"
                vals = {1: k + 1, 2: lbl, 3: adj["title"], 4: adj["note"] or "", 9: signed_amt}
                for ci in range(1, 10):
                    c = ws_t.cell(cur_row, ci, vals.get(ci, ""))
                    style_data_cell(c, k, align="center" if ci in (1, 2) else ("right" if ci == 9 else "left"), num_format=MONEY_FMT if ci == 9 else None, bold=(ci == 9))
                    if ci == 9:
                        c.font = Font(name="Calibri", size=10, bold=True, color=OK_FG if signed_amt >= 0 else DANGER_FG)
                ws_t.merge_cells(start_row=cur_row, start_column=4, end_row=cur_row, end_column=8)
                cur_row += 1
        else:
            ws_t.merge_cells(start_row=cur_row, start_column=1, end_row=cur_row, end_column=9)
            style_data_cell(ws_t.cell(cur_row, 1, "Không có khoản cộng/trừ thêm trong tháng này."), 0)
            cur_row += 1

        # Summary totals on teacher sheet
        cur_row += 1
        net_pay = max(0, base_pay + bonus_total - deduct_total)
        for lbl, amt, bg in [
            ("Lương cơ bản / Buổi dạy", base_pay, FILL_SUBHEADER),
            ("Tổng Cộng thêm (+)", bonus_total, FILL_OK),
            ("Tổng Khấu trừ (-)", -deduct_total, FILL_DANGER),
            ("TỔNG THỰC LĨNH", net_pay, FILL_MUSIC if t["department"] == "Âm nhạc" else FILL_ENG),
        ]:
            ws_t.merge_cells(start_row=cur_row, start_column=1, end_row=cur_row, end_column=8)
            c_lbl = ws_t.cell(cur_row, 1, lbl)
            c_amt = ws_t.cell(cur_row, 9, amt)
            style_data_cell(c_lbl, 0, align="right", bold=True)
            style_data_cell(c_amt, 0, align="right", num_format=MONEY_FMT, bold=True)
            c_lbl.fill = bg
            c_amt.fill = bg
            ws_t.row_dimensions[cur_row].height = 24
            cur_row += 1

        apply_sheet_chrome(ws_t, "A4", [6, 10, 22, 26, 13, 10, 28, 14, 18], max(4, cur_row - 1))

    conn.close()
    return wb


def main():
    if len(sys.argv) < 3:
        print("Usage: excel_tools.py <template|export|payroll> <output_path> [db_path] [month_ym] [teacher_id]", file=sys.stderr)
        sys.exit(1)

    mode = sys.argv[1]
    out_path = sys.argv[2]
    db_path = sys.argv[3] if len(sys.argv) > 3 else None
    extra1 = sys.argv[4] if len(sys.argv) > 4 else None
    extra2 = sys.argv[5] if len(sys.argv) > 5 else None

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    if mode == "template":
        wb = build_template_workbook(db_path)
    elif mode == "export":
        wb = build_export_workbook(db_path)
    elif mode == "payroll":
        wb = build_payroll_workbook(db_path, extra1, extra2)
    else:
        raise ValueError(f"Unknown mode: {mode}")

    wb.save(out_path)
    print(f"OK:{out_path}")


if __name__ == "__main__":
    main()
