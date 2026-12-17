import { jsPDF } from 'jspdf';
import { isNativeAndroidApp } from '../capture/nativeAndroidCapture';
import { exportStepAsJpeg } from '../editor/canvasRenderer';
import {
  sanitizeExportFilename,
  saveOrDownloadFile,
  shareOrDownloadFile,
} from './nativeFileExport';
import {
  countActionSteps,
  estimateReadingTime,
  getStepDisplayNumber,
  hexToRgb,
  normalizeAccentColor,
} from '../utils/documentMeta';
import { loadImage } from '../utils/image';
import type { BrandConfig, PdfLayoutMode, Project } from '../types';

export interface PdfExportOptions {
  includeCover: boolean;
  includeToc?: boolean;
  layoutMode?: PdfLayoutMode;
  filename?: string;
  action?: 'save' | 'share';
  onProgress?: (current: number, total: number) => void;
}

export interface PdfExportResult {
  filename: string;
  location: string;
  mode: 'save' | 'native_share' | 'web_share' | 'download';
  isNative: boolean;
}

async function getLogoMetrics(
  dataUrl: string,
  maxW: number,
  maxH: number,
): Promise<{ format: 'PNG' | 'JPEG'; w: number; h: number } | null> {
  try {
    const img = await loadImage(dataUrl);
    if (!img.naturalWidth || !img.naturalHeight) return null;
    const ratio = img.naturalWidth / img.naturalHeight;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) {
      h = maxH;
      w = h * ratio;
    }
    const format = dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    return { format, w, h };
  } catch {
    return null;
  }
}

export async function exportProjectToPdf(
  project: Project,
  brand: BrandConfig,
  options: PdfExportOptions,
): Promise<PdfExportResult> {
  if (project.steps.length === 0) {
    throw new Error('Agrega al menos un paso antes de exportar el PDF.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 15;
  const contentW = pageW - margin * 2;
  const footerH = 14;
  const maxBodyY = pageH - margin - footerH;

  const dateStr = new Date().toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const [accentR, accentG, accentB] = hexToRgb(normalizeAccentColor(brand.accentColor));

  let cursorY = margin;

  // Cover or Executive Header
  if (options.includeCover) {
    // Clean modern cover page
    doc.setFillColor(accentR, accentG, accentB);
    doc.rect(0, 0, pageW, 10, 'F');

    let coverY = 42;
    if (brand.logoDataUrl) {
      const logo = await getLogoMetrics(brand.logoDataUrl, 55, 28);
      if (logo) {
        try {
          doc.addImage(
            brand.logoDataUrl,
            logo.format,
            margin,
            coverY,
            logo.w,
            logo.h,
            undefined,
            'FAST',
          );
          coverY += logo.h + 12;
        } catch {
          // Ignore invalid logo
        }
      }
    }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(26);
    const titleLines = doc.splitTextToSize(project.title || 'Manual Técnico', contentW);
    doc.text(titleLines, margin, coverY);
    coverY += titleLines.length * 11 + 6;

    if (project.subtitle) {
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(13);
      const subLines = doc.splitTextToSize(project.subtitle, contentW);
      doc.text(subLines, margin, coverY);
      coverY += subLines.length * 6.5 + 14;
    }

    // Metadata box
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, coverY, contentW, 34, 3, 3, 'FD');

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text('AUTOR / TÉCNICO', margin + 6, coverY + 10);
    doc.text('FECHA DE EMISIÓN', margin + 75, coverY + 10);
    doc.text('PASOS Y DURACIÓN', margin + 135, coverY + 10);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(project.author || brand.author || 'Soporte Técnico', margin + 6, coverY + 20);
    doc.text(dateStr, margin + 75, coverY + 20);
    doc.text(
      `${countActionSteps(project.steps)} (${estimateReadingTime(project.steps)})`,
      margin + 135,
      coverY + 20,
    );

    if (project.appName) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(accentR, accentG, accentB);
      doc.text(`Aplicación / Sitio: ${project.appName}`, margin + 6, coverY + 29);
    }

    doc.addPage();
    cursorY = margin;
  } else {
    // Compact executive header on page 1
    let textOffset = 0;
    if (brand.logoDataUrl) {
      const logo = await getLogoMetrics(brand.logoDataUrl, 28, 12);
      if (logo) {
        try {
          doc.addImage(
            brand.logoDataUrl,
            logo.format,
            margin,
            cursorY,
            logo.w,
            logo.h,
            undefined,
            'FAST',
          );
          textOffset = logo.w + 5;
        } catch {
          // ignore
        }
      }
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(project.title || 'Manual Técnico', margin + textOffset, cursorY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    const headerMeta = [
      project.author || brand.author || '',
      project.appName || '',
      estimateReadingTime(project.steps),
      dateStr,
    ]
      .filter(Boolean)
      .join(' • ');
    doc.text(headerMeta, margin + textOffset, cursorY + 12);

    cursorY += 18;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, cursorY, pageW - margin, cursorY);
    cursorY += 8;
  }

  // Optional Table of Contents (Índice de Pasos)
  if (options.includeToc) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Índice de Pasos', margin, cursorY + 6);
    cursorY += 14;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, cursorY, pageW - margin, cursorY);
    cursorY += 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    for (let i = 0; i < project.steps.length; i++) {
      if (cursorY > maxBodyY - 8) {
        doc.addPage();
        cursorY = margin;
      }
      const s = project.steps[i];
      const kind = s.kind ?? 'step';
      const prefix =
        kind === 'section'
          ? '• '
          : kind === 'tip'
            ? 'Consejo: '
            : `${getStepDisplayNumber(project.steps, i)}. `;
      const line = `${prefix}${s.title}`;
      const wrapped = doc.splitTextToSize(line, contentW);
      doc.setTextColor(30, 41, 59);
      doc.text(wrapped, margin, cursorY);
      cursorY += wrapped.length * 5.2 + 2.5;
    }

    doc.addPage();
    cursorY = margin;
  }

  const layoutMode = options.layoutMode ?? 'standard';
  const maxImgH =
    layoutMode === 'detailed' ? 175 : layoutMode === 'compact' ? 72 : 105;

  // Render each step with smart pagination (never split an image across pages)
  const totalSteps = project.steps.length;
  for (let i = 0; i < totalSteps; i++) {
    const step = project.steps[i];
    const kind = step.kind ?? 'step';
    const stepNum = getStepDisplayNumber(project.steps, i);
    options.onProgress?.(i + 1, totalSteps);

    if (kind === 'section') {
      if (cursorY > maxBodyY - 18) {
        doc.addPage();
        cursorY = margin;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      const secLines = doc.splitTextToSize(step.title || 'Sección', contentW);
      doc.text(secLines, margin, cursorY + 5);
      cursorY += secLines.length * 6.5 + 3;
      doc.setDrawColor(203, 213, 225);
      doc.line(margin, cursorY, pageW - margin, cursorY);
      cursorY += 7;
      continue;
    }

    if (kind === 'tip') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      const tipTitleLines = doc.splitTextToSize(`Consejo: ${step.title}`, contentW - 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const tipDescLines = step.description
        ? doc.splitTextToSize(step.description, contentW - 10)
        : [];
      const boxH = tipTitleLines.length * 5 + tipDescLines.length * 4.5 + 10;
      if (cursorY > margin + 2 && cursorY + boxH > maxBodyY) {
        doc.addPage();
        cursorY = margin;
      }
      doc.setDrawColor(252, 211, 77);
      doc.setFillColor(255, 251, 235);
      doc.roundedRect(margin, cursorY, contentW, boxH, 2.5, 2.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(146, 64, 14);
      doc.text(tipTitleLines, margin + 5, cursorY + 6);
      if (tipDescLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(120, 53, 15);
        doc.text(tipDescLines, margin + 5, cursorY + 6 + tipTitleLines.length * 5 + 1);
      }
      cursorY += boxH + 8;
      continue;
    }

    if (!step.imageDataUrl) continue;

    const exported = await exportStepAsJpeg(step, stepNum, 1400, 0.85);

    // Measure text block height
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    const titleLines = doc.splitTextToSize(`${stepNum}. ${step.title}`, contentW - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const descLines = step.description
      ? doc.splitTextToSize(step.description, contentW - 4)
      : [];

    const textHeight = titleLines.length * 5.5 + (descLines.length > 0 ? descLines.length * 4.8 + 2 : 0) + 4;

    // Fit image cleanly within max dimensions based on chosen layoutMode
    const imgRatio = exported.width / exported.height;
    let drawW = contentW;
    let drawH = drawW / imgRatio;
    if (drawH > maxImgH) {
      drawH = maxImgH;
      drawW = drawH * imgRatio;
    }

    const stepTotalHeight = textHeight + drawH + 10;

    // If step doesn't fit on current page (and we're not at top), move to next page
    if (cursorY > margin + 2 && cursorY + stepTotalHeight > maxBodyY) {
      doc.addPage();
      cursorY = margin;
    }

    // Step badge + title
    doc.setFillColor(accentR, accentG, accentB);
    doc.circle(margin + 3.2, cursorY + 3.2, 3.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(String(stepNum), margin + 3.2, cursorY + 4.3, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(titleLines, margin + 9, cursorY + 4.5);
    cursorY += titleLines.length * 5.5 + 2;

    if (descLines.length > 0) {
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(descLines, margin + 9, cursorY + 2);
      cursorY += descLines.length * 4.8 + 3;
    }

    // Centered image with subtle border
    const imgX = margin + (contentW - drawW) / 2;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.addImage(exported.dataUrl, 'JPEG', imgX, cursorY, drawW, drawH, undefined, 'FAST');
    doc.rect(imgX, cursorY, drawW, drawH, 'S');

    cursorY += drawH + 10;
  }

  // Add footers to all pages
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 13, pageW - margin, pageH - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const contactText = brand.supportContact
      ? `Soporte: ${brand.supportContact}`
      : 'Generado con GALB - PasoFácil';
    doc.text(contactText, margin, pageH - 7.5);
    doc.text(`Página ${p} de ${pageCount}`, pageW - margin, pageH - 7.5, {
      align: 'right',
    });
  }

  const finalName = sanitizeExportFilename(
    options.filename || project.title || 'manual-pasofacil',
    'manual-pasofacil',
    'pdf',
  );
  const blob = doc.output('blob');

  if (options.action === 'share') {
    const res = await shareOrDownloadFile(
      blob,
      finalName,
      'application/pdf',
      project.title || finalName,
    );
    return {
      filename: res.filename,
      location: res.location,
      mode: res.mode,
      isNative: isNativeAndroidApp(),
    };
  }

  const saved = await saveOrDownloadFile(blob, finalName, 'application/pdf');
  return {
    filename: saved.filename,
    location: saved.location,
    mode: 'save',
    isNative: saved.isNative,
  };
}
