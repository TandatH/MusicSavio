'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { apiJson, useApp } from './AppShell';

const MODULE_LABELS = {
  students: { template: 'Mẫu Excel Học viên', importBtn: 'Nhập Excel HV' },
  courses: { template: 'Mẫu Excel Khóa học', importBtn: 'Nhập Excel Khóa học' },
  teachers: { template: 'Mẫu Excel Giáo viên', importBtn: 'Nhập Excel GV' },
  curriculums: { template: 'Mẫu Excel Giáo trình', importBtn: 'Nhập Excel Giáo trình' },
  holidays: { template: 'Mẫu Excel Ngày lễ', importBtn: 'Nhập Excel Ngày lễ' },
  leads: { template: 'Mẫu Excel Học thử', importBtn: 'Nhập Excel Học thử' },
};

export function ExcelModuleActions({
  moduleKey,
  onImported,
  showTemplate = true,
  showImport = true,
  templateLabel,
  importLabel,
}) {
  const { toast } = useApp();
  const fileRef = useRef(null);
  const [importing, setImporting] = useState(false);

  const defaults = MODULE_LABELS[moduleKey] || {
    template: 'File mẫu Import',
    importBtn: 'Nhập Excel',
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('module', moduleKey);
    try {
      const res = await apiJson(`/api/import/xlsx?module=${encodeURIComponent(moduleKey)}`, {
        method: 'POST',
        body: fd,
      });
      const parts = [
        res.importedStudents ? `${res.importedStudents} học viên` : '',
        res.importedEnrollments ? `${res.importedEnrollments} khóa đăng ký` : '',
        res.importedCourses ? `${res.importedCourses} khóa học` : '',
        res.importedTeachers ? `${res.importedTeachers} giáo viên` : '',
        res.importedCurriculums ? `${res.importedCurriculums} giáo trình` : '',
        res.importedHolidays ? `${res.importedHolidays} ngày lễ` : '',
        res.importedLeads ? `${res.importedLeads} khách học thử` : '',
      ].filter(Boolean);
      const summaryText = parts.length ? parts.join(', ') : 'không có dữ liệu mới';
      const skipText = res.skipped ? ` (bỏ qua ${res.skipped} dòng trùng/mẫu)` : '';
      toast(`Import thành công: ${summaryText}${skipText}`, 'success');
      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        toast(res.warnings.join(' '), 'warning');
      }
      if (onImported) await onImported(res);
    } catch (err) {
      toast(err.message || 'Lỗi import file Excel', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <>
      {showTemplate && (
        <a
          className="btn btn-sm"
          href={`/api/export/template?module=${encodeURIComponent(moduleKey)}`}
          title="Tải file Excel mẫu riêng cho mục này (có chọn lịch ngày & khung giờ chuẩn)"
        >
          <Download size={15} /> {templateLabel || defaults.template}
        </a>
      )}
      {showImport && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls"
            hidden
            onChange={handleFile}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            title="Nhập dữ liệu từ file Excel đúng mẫu của mục này"
          >
            <Upload size={15} /> {importing ? 'Đang nhập...' : (importLabel || defaults.importBtn)}
          </button>
        </>
      )}
    </>
  );
}
