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
import {
  fitImageInBox,
  formatPdfStepTitle,
  getPairedPortraitMaxImgHeight,
  getSingleStepMaxImgHeight,
  isPortraitDimensions,
} from './pdfLayout';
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
  const margin = 14;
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

  interface ExportedImg {
    dataUrl: string;
    width: number;
    height: number;
  }

  let prefetched: { index: number; data: ExportedImg } | null = null;
  const getExportedStep = async (
    idx: number,
    stepNum: number,
  ): Promise<ExportedImg> => {
    if (prefetched && prefetched.index === idx) {
      const hit = prefetched.data;
      prefetched = null;
      return hit;
    }
    return exportStepAsJpeg(project.steps[idx], stepNum, 1400, 0.88);
  };

  const drawStepHeader = (
    x: number,
    y: number,
    stepNum: number,
    titleLines: string[],
    descLines: string[],
    optionsStyle: {
      badgeRadius: number;
      titleSize: number;
      titleLineH: number;
      descSize: number;
      descLineH: number;
    },
  ) => {
    const r = optionsStyle.badgeRadius;
    doc.setFillColor(accentR, accentG, accentB);
    doc.circle(x + r, y + r, r, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(r >= 3 ? 8.5 : 8);
    doc.text(String(stepNum), x + r, y + r + 1.05, { align: 'center' });

    const textX = x + r * 2 + 2.5;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(optionsStyle.titleSize);
    doc.text(titleLines, textX, y + r + 1.2);

    const afterTitleY = y + Math.max(titleLines.length * optionsStyle.titleLineH, r * 2);
    if (descLines.length > 0) {
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(optionsStyle.descSize);
      doc.text(descLines, x, afterTitleY + 2.2);
    }
  };

  // Render each step with smart pagination and adaptive portrait/landscape layout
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
      cursorY += boxH + 7;
      continue;
    }

    if (!step.imageDataUrl) continue;

    const exported = await getExportedStep(i, stepNum);
    const isPortrait = isPortraitDimensions(exported.width, exported.height);

    // Pair consecutive portrait (mobile) screenshots side-by-side in standard & compact modes
    const nextIdx = i + 1;
    const nextStep = nextIdx < totalSteps ? project.steps[nextIdx] : null;
    if (
      isPortrait &&
      (layoutMode === 'standard' || layoutMode === 'compact') &&
      nextStep &&
      (nextStep.kind ?? 'step') === 'step' &&
      nextStep.imageDataUrl
    ) {
      const nextStepNum = getStepDisplayNumber(project.steps, nextIdx);
      const nextExported = await getExportedStep(nextIdx, nextStepNum);
      if (isPortraitDimensions(nextExported.width, nextExported.height)) {
        const colGap = 8;
        const colW = (contentW - colGap) / 2;
        const pad = 4.5;
        const innerW = colW - pad * 2;
        const badgeR = 2.8;
        const titleMaxW = innerW - (badgeR * 2 + 2.5);

        const leftTitle = formatPdfStepTitle(step.title, stepNum);
        const rightTitle = formatPdfStepTitle(nextStep.title, nextStepNum);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        const leftTitleLines = doc.splitTextToSize(leftTitle, titleMaxW);
        const rightTitleLines = doc.splitTextToSize(rightTitle, titleMaxW);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        const leftDescLines = step.description
          ? doc.splitTextToSize(step.description, innerW)
          : [];
        const rightDescLines = nextStep.description
          ? doc.splitTextToSize(nextStep.description, innerW)
          : [];

        const calcHeaderH = (tLines: string[], dLines: string[]) =>
          Math.max(tLines.length * 4.4, badgeR * 2) +
          (dLines.length > 0 ? dLines.length * 3.9 + 1.5 : 0);

        const headerH = Math.max(
          calcHeaderH(leftTitleLines, leftDescLines),
          calcHeaderH(rightTitleLines, rightDescLines),
        );

        const chromeH = pad + headerH + 3 + pad;
        const maxPossibleImgH = maxBodyY - margin - chromeH;
        const pairMaxImgH = Math.min(
          getPairedPortraitMaxImgHeight(layoutMode),
          Math.max(40, maxPossibleImgH),
        );

        const leftBox = fitImageInBox(exported.width, exported.height, innerW, pairMaxImgH);
        const rightBox = fitImageInBox(
          nextExported.width,
          nextExported.height,
          innerW,
          pairMaxImgH,
        );
        const imgAreaH = Math.max(leftBox.drawH, rightBox.drawH);
        const cardH = chromeH + imgAreaH;

        if (cursorY > margin + 2 && cursorY + cardH > maxBodyY) {
          doc.addPage();
          cursorY = margin;
        }

        const pairItems = [
          {
            x: margin,
            num: stepNum,
            titleLines: leftTitleLines,
            descLines: leftDescLines,
            img: exported,
            box: leftBox,
          },
          {
            x: margin + colW + colGap,
            num: nextStepNum,
            titleLines: rightTitleLines,
            descLines: rightDescLines,
            img: nextExported,
            box: rightBox,
          },
        ];

        for (const item of pairItems) {
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.3);
          doc.roundedRect(item.x, cursorY, colW, cardH, 3, 3, 'FD');

          drawStepHeader(item.x + pad, cursorY + pad, item.num, item.titleLines, item.descLines, {
            badgeRadius: badgeR,
            titleSize: 10,
            titleLineH: 4.4,
            descSize: 8.5,
            descLineH: 3.9,
          });

          const imgY = cursorY + pad + headerH + 3 + (imgAreaH - item.box.drawH) / 2;
          const imgX = item.x + pad + (innerW - item.box.drawW) / 2;
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.3);
          doc.addImage(
            item.img.dataUrl,
            'JPEG',
            imgX,
            imgY,
            item.box.drawW,
            item.box.drawH,
            undefined,
            'FAST',
          );
          doc.rect(imgX, imgY, item.box.drawW, item.box.drawH, 'S');
        }

        cursorY += cardH + 6.5;
        options.onProgress?.(i + 2, totalSteps);
        i++; // Skip next step since it was rendered alongside current step
        continue;
      } else {
        prefetched = { index: nextIdx, data: nextExported };
      }
    }

    // Single-column card (landscape screenshots, detailed mode, or standalone portrait step)
    const padX = 5;
    const padY = 5;
    const innerW = contentW - padX * 2;
    const badgeR = 3.2;
    const cleanTitle = formatPdfStepTitle(step.title, stepNum);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    const titleLines = doc.splitTextToSize(cleanTitle, innerW - (badgeR * 2 + 2.5));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const descLines = step.description
      ? doc.splitTextToSize(step.description, innerW)
      : [];

    const headerH =
      Math.max(titleLines.length * 5, badgeR * 2) +
      (descLines.length > 0 ? descLines.length * 4.4 + 2 : 0);

    const chromeH = padY + headerH + 3.5 + padY;
    const availFreshImgH = maxBodyY - margin - chromeH;
    const singleMaxImgH = Math.min(
      getSingleStepMaxImgHeight(layoutMode, isPortrait, availFreshImgH),
      Math.max(40, availFreshImgH),
    );
    const { drawW, drawH } = fitImageInBox(
      exported.width,
      exported.height,
      innerW,
      singleMaxImgH,
    );
    const cardH = chromeH + drawH;

    if (
      cursorY > margin + 2 &&
      (layoutMode === 'detailed' || cursorY + cardH > maxBodyY)
    ) {
      doc.addPage();
      cursorY = margin;
    }

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cursorY, contentW, cardH, 3, 3, 'FD');

    drawStepHeader(margin + padX, cursorY + padY, stepNum, titleLines, descLines, {
      badgeRadius: badgeR,
      titleSize: 11.5,
      titleLineH: 5,
      descSize: 9.5,
      descLineH: 4.4,
    });

    const imgX = margin + padX + (innerW - drawW) / 2;
    const imgY = cursorY + padY + headerH + 3.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.addImage(exported.dataUrl, 'JPEG', imgX, imgY, drawW, drawH, undefined, 'FAST');
    doc.rect(imgX, imgY, drawW, drawH, 'S');

    cursorY += cardH + 7;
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
