/**
 * Multi-page PDF Rendering Service for Scanned Exam Sheets
 * Extracts each page of a scanned class PDF into an image for OMR grading.
 */

declare global {
  interface Window {
    pdfjsLib?: any;
  }
}

export interface ExtractedPdfPage {
  name: string;
  dataUrl: string;
  pageNumber: number;
  totalPages: number;
}

export async function isPdfFile(file: File): Promise<boolean> {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

/**
 * Ensures PDF.js library is loaded and ready on the window.
 * Supports CDN and local vendor fallback with inline script detection.
 */
export async function ensurePdfJsLoaded(): Promise<any> {
  if (typeof window !== 'undefined' && window.pdfjsLib) {
    configureWorker(window.pdfjsLib);
    return window.pdfjsLib;
  }

  return new Promise((resolve, reject) => {
    // Check if already injected
    if (document.querySelector('script[data-pdfjs="loaded"]')) {
      let checks = 0;
      const interval = setInterval(() => {
        checks++;
        if (window.pdfjsLib) {
          clearInterval(interval);
          configureWorker(window.pdfjsLib);
          resolve(window.pdfjsLib);
        } else if (checks > 30) {
          clearInterval(interval);
          reject(new Error('Thư viện PDF.js mất quá nhiều thời gian để khởi động.'));
        }
      }, 100);
      return;
    }

    const script = document.createElement('script');
    script.setAttribute('data-pdfjs', 'loaded');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';

    script.onload = () => {
      if (window.pdfjsLib) {
        configureWorker(window.pdfjsLib);
        resolve(window.pdfjsLib);
      } else {
        // Fallback to local vendor file
        loadLocalFallback(resolve, reject);
      }
    };

    script.onerror = () => {
      loadLocalFallback(resolve, reject);
    };

    document.head.appendChild(script);
  });
}

function configureWorker(pdfjs: any) {
  try {
    if (pdfjs && pdfjs.GlobalWorkerOptions) {
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      }
    }
  } catch (e) {
    console.warn('Worker configuration note:', e);
  }
}

function loadLocalFallback(resolve: (val: any) => void, reject: (err: any) => void) {
  const fallback = document.createElement('script');
  fallback.src = '/vendor/pdf.min.js';
  fallback.onload = () => {
    if (window.pdfjsLib) {
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
      } catch (e) {
        console.warn('Local worker note:', e);
      }
      resolve(window.pdfjsLib);
    } else {
      reject(new Error('Không thể khởi tạo thư viện đọc PDF trên trình duyệt.'));
    }
  };
  fallback.onerror = () => {
    reject(new Error('Không thể nạp thư viện đọc file PDF.'));
  };
  document.head.appendChild(fallback);
}

export async function extractPagesFromPdf(
  file: File,
  onProgress?: (current: number, total: number) => void
): Promise<ExtractedPdfPage[]> {
  const pdfjs = await ensurePdfJsLoaded();

  if (!pdfjs) {
    throw new Error('Thư viện xử lý PDF chưa sẵn sàng trên trình duyệt. Vui lòng thử lại sau giây lát.');
  }

  const arrayBuffer = await file.arrayBuffer();

  const loadingTask = pdfjs.getDocument({
    data: arrayBuffer,
    cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
    cMapPacked: true,
    isEvalSupported: false
  });

  const pdf = await loadingTask.promise;
  const numPages: number = pdf.numPages;

  if (numPages <= 0) {
    throw new Error('Không tìm thấy trang nào trong tệp PDF.');
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const pages: ExtractedPdfPage[] = [];

  // Single shared canvas to prevent iOS Safari memory exhaustion
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    throw new Error('Không thể khởi tạo Canvas 2D để trích xuất PDF.');
  }

  try {
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      if (onProgress) {
        onProgress(pageNum, numPages);
      }

      const page = await pdf.getPage(pageNum);
      try {
        const rawViewport = page.getViewport({ scale: 1.0 });

        // Target ~1600px width so even OMR headers occupying top 30% of an A4 page keep crisp corner markers & bubbles
        const targetWidth = 1600;
        const safeScale = Math.min(2.4, Math.max(1.0, targetWidth / Math.max(rawViewport.width, 1.0)));
        const viewport = page.getViewport({ scale: safeScale });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        // Paint opaque white background first so transparent PDFs never turn black in JPEG
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();

        await page.render({
          canvasContext: ctx,
          viewport: viewport
        }).promise;

        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

        pages.push({
          name: `${baseName}_Trang_${pageNum}`,
          dataUrl,
          pageNumber: pageNum,
          totalPages: numPages
        });
      } finally {
        if (typeof page.cleanup === 'function') {
          page.cleanup();
        }
      }
    }
  } finally {
    if (typeof pdf.destroy === 'function') {
      await pdf.destroy();
    }
  }

  return pages;
}
