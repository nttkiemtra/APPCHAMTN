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
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return true;
  }
  try {
    const head = await file.slice(0, 16).text();
    return head.includes('%PDF-');
  } catch {
    return false;
  }
}

/**
 * Ensures PDF.js library is loaded and ready on the window.
 * Prefers same-origin bundled /vendor/pdf.min.js (zero CORS/CDN block risk) with CDN fallback.
 */
export async function ensurePdfJsLoaded(): Promise<any> {
  if (typeof window !== 'undefined' && window.pdfjsLib) {
    configureWorker(window.pdfjsLib, '/vendor/pdf.worker.min.js');
    return window.pdfjsLib;
  }

  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-pdfjs="loaded"]');
    if (existingScript) {
      let checks = 0;
      const interval = setInterval(() => {
        checks++;
        if (window.pdfjsLib) {
          clearInterval(interval);
          configureWorker(window.pdfjsLib, '/vendor/pdf.worker.min.js');
          resolve(window.pdfjsLib);
        } else if (checks > 40) {
          clearInterval(interval);
          loadCdnFallback(resolve, reject);
        }
      }, 100);
      return;
    }

    const script = document.createElement('script');
    script.setAttribute('data-pdfjs', 'loaded');
    script.src = '/vendor/pdf.min.js';

    script.onload = () => {
      if (window.pdfjsLib) {
        configureWorker(window.pdfjsLib, '/vendor/pdf.worker.min.js');
        resolve(window.pdfjsLib);
      } else {
        loadCdnFallback(resolve, reject);
      }
    };

    script.onerror = () => {
      loadCdnFallback(resolve, reject);
    };

    document.head.appendChild(script);
  });
}

function configureWorker(pdfjs: any, preferredWorkerSrc: string) {
  try {
    if (pdfjs && pdfjs.GlobalWorkerOptions) {
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = preferredWorkerSrc;
      }
    }
  } catch (e) {
    console.warn('Worker configuration note:', e);
  }
}

function loadCdnFallback(resolve: (val: any) => void, reject: (err: any) => void) {
  const fallback = document.createElement('script');
  fallback.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  fallback.onload = () => {
    if (window.pdfjsLib) {
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      } catch (e) {
        console.warn('CDN worker note:', e);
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
  const pdfBytes = new Uint8Array(arrayBuffer);

  const openDocument = async (disableWorker: boolean) => {
    const loadingTask = pdfjs.getDocument({
      data: pdfBytes,
      cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
      cMapPacked: true,
      isEvalSupported: false,
      disableWorker
    });
    return await loadingTask.promise;
  };

  let pdf: any;
  try {
    pdf = await openDocument(false);
  } catch (workerErr) {
    console.warn('PDF worker init failed, retrying on main thread:', workerErr);
    pdf = await openDocument(true);
  }

  const numPages: number = pdf.numPages;

  if (numPages <= 0) {
    throw new Error('Không tìm thấy trang nào trong tệp PDF.');
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const pages: ExtractedPdfPage[] = [];

  // Single shared canvas to prevent browser / iOS Safari memory exhaustion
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

        // Scale UP low-DPI PDFs or scale DOWN ultra-high-DPI scanned PDFs (e.g. 2480x3508pt)
        // so canvas stays crisp (~1600px wide, max 2400px tall) without blowing browser memory.
        const targetWidth = 1600;
        const maxHeight = 2400;
        const widthScale = targetWidth / Math.max(rawViewport.width, 1.0);
        const heightScale = maxHeight / Math.max(rawViewport.height, 1.0);
        const safeScale = Math.min(2.4, Math.max(0.25, Math.min(widthScale, heightScale)));
        const viewport = page.getViewport({ scale: safeScale });

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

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
        if (!dataUrl || dataUrl === 'data:,') {
          throw new Error(`Không thể xuất ảnh trang ${pageNum}/${numPages} (có thể do thiếu bộ nhớ trình duyệt).`);
        }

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

      // Yield briefly to keep progress UI responsive on large multi-page PDFs
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    if (typeof pdf.destroy === 'function') {
      await pdf.destroy();
    }
  }

  return pages;
}
