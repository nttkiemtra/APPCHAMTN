import express from 'express';
import http from 'http';
import type { ViteDevServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  // Resolve port: respect CLI --port / --port=, avoid 8080 proxy collision in dev, default to 3000
  const portEqArg = process.argv.find((arg) => arg.startsWith('--port='));
  const portArgIdx = process.argv.indexOf('--port');
  const cliPortRaw = portEqArg
    ? portEqArg.split('=')[1]
    : portArgIdx !== -1
      ? process.argv[portArgIdx + 1]
      : undefined;
  const cliPort = cliPortRaw !== undefined ? Number(cliPortRaw) : NaN;
  const envPort = Number(process.env.PORT);
  const isProd = process.env.NODE_ENV === 'production';
  const PORT = !Number.isNaN(cliPort)
    ? cliPort
    : isProd
      ? (envPort || 3000)
      : (envPort && envPort !== 8080 ? envPort : Number(process.env.DEFAULT_APP_PORT) || 3000);

  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use(express.json({ limit: '20mb' }));
  app.use(express.static(path.resolve(__dirname, 'public')));

  let aiClient: any = null;
  let genaiModPromise: Promise<typeof import('@google/genai')> | null = null;
  async function getAiClient() {
    if (!genaiModPromise) {
      genaiModPromise = import('@google/genai');
    }
    const genai = await genaiModPromise;
    if (!aiClient) {
      aiClient = new genai.GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return aiClient;
  }

  async function withTimeout<T>(promise: Promise<T>, ms: number = 30000): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
  }

  function safeParseJson<T = any>(raw: string): T {
    const cleaned = (raw || '{}')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return JSON.parse(cleaned || '{}') as T;
  }

  function getErrorStatus(err: any): number {
    const rawStatus = Number(err?.status ?? err?.statusCode ?? err?.code);
    if (Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599) {
      return rawStatus;
    }
    const msg = String(err?.message || '').toUpperCase();
    if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('QUOTA')) return 429;
    if (msg.includes('PERMISSION_DENIED') || msg.includes('403')) return 403;
    if (msg.includes('API_KEY_INVALID') || msg.includes('INVALID_ARGUMENT')) return 400;
    if (msg.includes('NOT_FOUND') || msg.includes('404')) return 404;
    if (msg.includes('TIMEOUT')) return 504;
    return 502;
  }

  function formatAiErrorMessage(err: any): string {
    const status = getErrorStatus(err);
    const raw = String(err?.message || err || '');
    if (raw.includes('MISSING_GEMINI_KEY')) {
      return 'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets.';
    }
    if (status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
      return 'Khóa Gemini API không hợp lệ hoặc bị từ chối quyền truy cập. Vui lòng kiểm tra lại trong Settings > Secrets.';
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(raw)) {
      return 'Đã vượt giới hạn lượt gọi Gemini API hiện tại. Vui lòng thử lại sau ít phút.';
    }
    if (status === 504 || /timeout/i.test(raw)) {
      return 'Hệ thống Gemini AI phản hồi quá chậm (quá thời gian chờ). Vui lòng thử lại.';
    }
    return `Lỗi dịch vụ Gemini AI: ${raw || 'Không xác định'}`;
  }

  function isRetryableError(err: any): boolean {
    const status = getErrorStatus(err);
    return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
  }

  function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function callGeminiInteraction(params: {
    prompt: string;
    systemInstruction: string;
    schema?: Record<string, any>;
    timeoutMs?: number;
    image?: { mimeType: string; data: string };
  }): Promise<string> {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      throw new Error('MISSING_GEMINI_KEY');
    }

    const ai = await getAiClient();
    const candidates: Array<{ model: string; thinking_level: 'low' | 'minimal' }> = [
      { model: 'gemini-helium', thinking_level: 'low' },
      { model: 'gemini-3.5-flash-lite', thinking_level: 'minimal' },
    ];
    let lastError: unknown = null;

    const inputPayload = params.image
      ? [
          {
            type: 'image',
            mime_type: params.image.mimeType,
            data: params.image.data,
          },
          {
            type: 'text',
            text: params.prompt,
          },
        ]
      : params.prompt;

    for (const candidate of candidates) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const responseFormat: Record<string, any> = {
            type: 'text',
            mime_type: 'application/json',
          };
          if (params.schema) {
            responseFormat.schema = params.schema;
          }

          const interaction: any = await withTimeout(
            ai.interactions.create({
              model: candidate.model,
              input: inputPayload,
              system_instruction: params.systemInstruction,
              generation_config: {
                thinking_level: candidate.thinking_level,
              },
              response_format: responseFormat,
              store: false,
            }),
            params.timeoutMs ?? 25000
          );

          const text = typeof interaction?.output_text === 'string'
            ? interaction.output_text.trim()
            : '';
          if (text.length > 0) {
            return text;
          }
          lastError = new Error(`Empty response from ${candidate.model}`);
        } catch (err: any) {
          lastError = err;
          console.warn(
            `Gemini interaction error (${candidate.model}, attempt ${attempt + 1}):`,
            err?.message || err
          );
          if (!isRetryableError(err)) {
            break;
          }
          if (attempt === 0) {
            await sleep(600);
          }
        }
      }
    }

    throw lastError || new Error('Gemini AI service unavailable');
  }

  function formatScoreNumber(val: number): string {
    if (!Number.isFinite(val)) return '0';
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
  }

  // API 1: Class Score Distribution & Pedagogical Feedback
  app.post('/api/analyze-scores', async (req, res) => {
    const { sessionName, className, subject, stats, questionsAudit } = req.body || {};

    const rawMax = Number(stats?.maxScore);
    const maxScore = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 10;
    const isCustomScale = Math.abs(maxScore - 10) > 0.005;
    const rawPass = Number(stats?.passThreshold);
    const passThreshold = Number.isFinite(rawPass) && rawPass >= 0
      ? rawPass
      : Number((maxScore * 0.5).toFixed(2));
    const maxLabel = formatScoreNumber(maxScore);
    const passLabel = formatScoreNumber(passThreshold);
    const avgVal = Number(stats?.average || 0);
    const avgPct = Number.isFinite(Number(stats?.averagePercent))
      ? Number(stats.averagePercent)
      : Number(((avgVal / maxScore) * 100).toFixed(1));
    const partsLabel = typeof stats?.includedPartsLabel === 'string' && stats.includedPartsLabel.trim()
      ? stats.includedPartsLabel.trim()
      : '';

    const band90 = formatScoreNumber(Number((maxScore * 0.9).toFixed(2)));
    const band80 = formatScoreNumber(Number((maxScore * 0.8).toFixed(2)));
    const band65 = formatScoreNumber(Number((maxScore * 0.65).toFixed(2)));
    const band50 = passLabel;

    try {
      const prompt = `Hãy phân tích số liệu phổ điểm và kết quả bài thi trắc nghiệm sau:
- Đợt kiểm tra: ${sessionName || 'Kiểm tra định kỳ'}
- Lớp: ${className || 'Chưa rõ'} | Môn học: ${subject || 'Tin học'}
- Thang điểm tối đa của các phần được thống kê: ${maxLabel} điểm${partsLabel ? ` (${partsLabel})` : ''}
- LƯU Ý QUAN TRỌNG: ${isCustomScale
        ? `Đây là bài trắc nghiệm có tổng điểm tối đa ${maxLabel}đ (KHÔNG phải thang điểm 10). Mọi đánh giá, nhận xét mức điểm, tỉ lệ đạt và xếp loại PHẢI dựa trên thang điểm tối đa ${maxLabel}đ và tỉ lệ phần trăm (%). TUYỆT ĐỐI không nhận xét theo thang điểm 10 hay ngưỡng 5.0đ.`
        : 'Đánh giá trên thang điểm 10.'}
- Dữ liệu thống kê:
  + Tổng số bài: ${stats?.total || 0}
  + Điểm trung bình: ${avgVal.toFixed(2)} / ${maxLabel}đ (${avgPct.toFixed(1)}%)
  + Điểm cao nhất: ${Number(stats?.max || 0).toFixed(2)} / ${maxLabel}đ
  + Điểm thấp nhất: ${Number(stats?.min || 0).toFixed(2)} / ${maxLabel}đ
  + Tỉ lệ đạt (≥ ${passLabel}đ / 50%): ${stats?.passRate || 0}%
- Phân khúc theo tỉ lệ % trên thang ${maxLabel}đ:
  + Xuất sắc (≥ 90%, từ ${band90} đến ${maxLabel}đ): ${stats?.excellent || 0} HS
  + Giỏi (80% – <90%, từ ${band80} đến <${band90}đ): ${stats?.good || 0} HS
  + Khá (65% – <80%, từ ${band65} đến <${band80}đ): ${stats?.fair || 0} HS
  + Trung bình (50% – <65%, từ ${band50} đến <${band65}đ): ${stats?.averageCount || 0} HS
  + Chưa đạt (< 50%, dưới ${band50}đ): ${stats?.weak || 0} HS
- Thống kê các câu hỏi có tỉ lệ đúng thấp: ${JSON.stringify(questionsAudit || [])}

Hãy trả về JSON chuẩn với các trường:
- generalSummary: Tóm tắt 2-3 câu đánh giá chất lượng học tập của lớp (ghi rõ trên thang ${maxLabel}đ và %).
- topWeaknesses: Mảng 2-4 gạch đầu dòng chỉ ra cụ thể câu/phần kiến thức học sinh hay sai.
- teachingRecommendations: Mảng 2-4 hành động sư phạm thiết thực cho tiết học tới.
- studentEncouragement: Lời động viên tinh thần ngắn gọn cho cả lớp.
- difficultyAssessment: Cụm ngắn gọn đánh giá độ phân hóa của đề (VD: "Độ khó phù hợp", "Khá phân hóa", "Tương đối dễ").`;

      const text = await callGeminiInteraction({
        prompt,
        systemInstruction:
          'Bạn là chuyên gia khảo thí và đánh giá sư phạm tại Việt Nam. Luôn trả lời bằng tiếng Việt tự nhiên, súc tích, chính xác theo đúng thang điểm tối đa được cung cấp và đúng định dạng JSON.',
        schema: {
          type: 'object',
          properties: {
            generalSummary: { type: 'string' },
            topWeaknesses: { type: 'array', items: { type: 'string' } },
            teachingRecommendations: { type: 'array', items: { type: 'string' } },
            studentEncouragement: { type: 'string' },
            difficultyAssessment: { type: 'string' },
          },
          required: [
            'generalSummary',
            'topWeaknesses',
            'teachingRecommendations',
            'studentEncouragement',
            'difficultyAssessment',
          ],
        },
        timeoutMs: 30000,
      });

      const parsed = safeParseJson(text);
      return res.json({ success: true, analysis: parsed });
    } catch (error: any) {
      const status = getErrorStatus(error);
      const message = formatAiErrorMessage(error);
      console.error('Gemini score analysis failed:', error?.message || error);
      return res.status(status).json({ success: false, error: message });
    }
  });

  // API 2: Personalized Student Feedback
  app.post('/api/student-feedback', async (req, res) => {
    const { studentName, className, totalScore, maxScore: rawMaxScore, examCode, incorrectQuestions } = req.body || {};

    const numScore = Number(totalScore || 0);
    const numMax = Number(rawMaxScore);
    const maxScore = Number.isFinite(numMax) && numMax > 0 ? numMax : 10;
    const maxLabel = formatScoreNumber(maxScore);
    const scorePct = Number(((numScore / maxScore) * 100).toFixed(1));

    try {
      const prompt = `Viết lời nhận xét sư phạm và định hướng học tập cá nhân hóa cho học sinh:
- Học sinh: ${studentName || 'Học sinh'} — Lớp: ${className || 'Chưa rõ'}
- Điểm bài thi: ${numScore.toFixed(2)} / ${maxLabel} điểm (đạt ${scorePct}%) — Mã đề: ${examCode || 'N/A'}
- Lưu ý: Thang điểm tối đa của bài này là ${maxLabel} điểm${Math.abs(maxScore - 10) > 0.005 ? ' (KHÔNG phải thang điểm 10)' : ''}. Hãy đánh giá năng lực dựa trên tỉ lệ ${scorePct}% và số điểm ${numScore.toFixed(2)}/${maxLabel}đ.
- Các câu bị mất điểm: ${JSON.stringify(incorrectQuestions || [])}

Hãy trả về JSON chuẩn gồm:
- evaluation: Nhận xét tổng quát về kết quả đạt được (1-2 câu).
- strength: Điểm mạnh hoặc phần em đã làm tốt.
- improvement: Kiến thức / câu hỏi cụ thể em cần ôn tập lại.
- message: Lời động viên chân thành, ấm áp dành cho em.`;

      const text = await callGeminiInteraction({
        prompt,
        systemInstruction:
          'Bạn là giáo viên tâm huyết tại Việt Nam. Luôn nhận xét tích cực, mang tính xây dựng, chính xác theo thang điểm tối đa được cung cấp và trả về đúng định dạng JSON.',
        schema: {
          type: 'object',
          properties: {
            evaluation: { type: 'string' },
            strength: { type: 'string' },
            improvement: { type: 'string' },
            message: { type: 'string' },
          },
          required: ['evaluation', 'strength', 'improvement', 'message'],
        },
        timeoutMs: 25000,
      });

      const parsed = safeParseJson(text);
      return res.json({ success: true, feedback: parsed });
    } catch (error: any) {
      const status = getErrorStatus(error);
      const message = formatAiErrorMessage(error);
      console.error('Gemini student feedback failed:', error?.message || error);
      return res.status(status).json({ success: false, error: message });
    }
  });

  function normalizeExtractedAnswerKey(
    parsed: Record<string, any> | null | undefined,
    maxP1: number,
    maxP2: number,
    maxP3: number,
    maxP4: number,
    isP4Bubbles: boolean
  ) {
    const normalizedP1: Record<string, string> = {};
    if (parsed?.p1 && typeof parsed.p1 === 'object') {
      for (const [k, v] of Object.entries(parsed.p1)) {
        const num = Number(k);
        const val = String(v || '').trim().toUpperCase();
        if (num >= 1 && num <= maxP1 && ['A', 'B', 'C', 'D'].includes(val)) {
          normalizedP1[String(num)] = val;
        }
      }
    }

    const normalizedP2: Record<string, Record<string, string>> = {};
    if (maxP2 > 0 && parsed?.p2 && typeof parsed.p2 === 'object') {
      for (const [k, v] of Object.entries(parsed.p2)) {
        const num = Number(k);
        if (num >= 1 && num <= maxP2 && v && typeof v === 'object') {
          const subObj: Record<string, string> = {};
          for (const sub of ['a', 'b', 'c', 'd']) {
            const rawVal = String((v as any)[sub] ?? (v as any)[sub.toUpperCase()] ?? '').trim().toUpperCase();
            if (rawVal === 'Đ' || rawVal === 'D' || rawVal === 'ĐÚNG' || rawVal === 'T') subObj[sub] = 'Đ';
            else if (rawVal === 'S' || rawVal === 'SAI' || rawVal === 'F') subObj[sub] = 'S';
          }
          if (Object.keys(subObj).length > 0) {
            normalizedP2[String(num)] = subObj;
          }
        }
      }
    }

    const normalizedP3: Record<string, string> = {};
    if (maxP3 > 0 && parsed?.p3 && typeof parsed.p3 === 'object') {
      for (const [k, v] of Object.entries(parsed.p3)) {
        const num = Number(k);
        const val = String(v || '').trim().toUpperCase();
        if (num >= 1 && num <= maxP3 && ['A', 'B', 'C', 'D'].includes(val)) {
          normalizedP3[String(num)] = val;
        }
      }
    }

    const normalizedP4: Record<string, string> = {};
    if (maxP4 > 0 && parsed?.p4 && typeof parsed.p4 === 'object') {
      for (const [k, v] of Object.entries(parsed.p4)) {
        const num = Number(k);
        const rawVal = String(v ?? '').trim();
        if (num >= 1 && num <= maxP4 && rawVal) {
          normalizedP4[String(num)] = isP4Bubbles ? rawVal.charAt(0).toUpperCase() : rawVal;
        }
      }
    }

    const totalFound =
      Object.keys(normalizedP1).length +
      Object.keys(normalizedP2).length +
      Object.keys(normalizedP3).length +
      Object.keys(normalizedP4).length;

    return {
      totalFound,
      keys: {
        p1: normalizedP1,
        p2: normalizedP2,
        ...(maxP3 > 0 ? { p3: normalizedP3 } : {}),
        ...(maxP4 > 0 ? { p4: normalizedP4 } : {}),
      },
    };
  }

  function buildAnswerKeyStructureHint(
    maxP1: number,
    maxP2: number,
    maxP3: number,
    maxP4: number,
    isP4Bubbles: boolean
  ): string {
    return `- Phần I ("p1"): Trắc nghiệm 4 lựa chọn A, B, C, D. Khóa là số thứ tự câu dạng chuỗi ("1".."${maxP1}"), giá trị là "A" | "B" | "C" | "D". Tối đa ${maxP1} câu.${maxP2 > 0 ? `\n- Phần II ("p2"): Đúng/Sai. Khóa là số câu dạng chuỗi ("1".."${maxP2}"), giá trị là object gồm các khóa con "a","b","c","d" với giá trị "Đ" hoặc "S" (chuyển "D", "T", "Đúng" thành "Đ"; "F", "Sai" thành "S"). Tối đa ${maxP2} câu.` : '\n- Phần II ("p2"): trả về {}.'}${maxP3 > 0 ? `\n- Phần III ("p3"): Ghép nối chọn A, B, C, D. Khóa là số cặp dạng chuỗi ("1".."${maxP3}"), giá trị là "A" | "B" | "C" | "D". Tối đa ${maxP3} cặp.` : '\n- Phần III ("p3"): bỏ qua hoặc {}.'}${maxP4 > 0 ? `\n- Phần IV ("p4"): Điền khuyết / trả lời ngắn. Khóa là số câu dạng chuỗi ("1".."${maxP4}"), giá trị là ${isP4Bubbles ? 'một chữ cái "A" | "B" | "C" | "D"' : 'chuỗi từ khóa hoặc con số ngắn đúng như đáp án'}. Tối đa ${maxP4} câu.` : '\n- Phần IV ("p4"): bỏ qua hoặc {}.'}`;
  }

  // API 3: AI Answer Key Parser (Text)
  app.post('/api/parse-answer-key', async (req, res) => {
    const { rawText, p1Count, p2Count, p3Count, p4Count, p4Mode } = req.body || {};
    const trimmedInput = String(rawText || '').trim();
    if (!trimmedInput) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng dán nội dung đáp án trước khi trích xuất.',
      });
    }

    const maxP1 = Number(p1Count || 12);
    const maxP2 = Number(p2Count || 0);
    const maxP3 = Number(p3Count || 0);
    const maxP4 = Number(p4Count || 0);
    const isP4Bubbles = p4Mode === 'bubbles';

    try {
      const prompt = `Trích xuất ma trận đáp án trắc nghiệm từ văn bản thô sau:
"""
${trimmedInput}
"""

Cấu trúc mẫu phiếu cần trích xuất:
${buildAnswerKeyStructureHint(maxP1, maxP2, maxP3, maxP4, isP4Bubbles)}

Chỉ trả về JSON hợp lệ theo mẫu:
{
  "p1": { "1": "A", "2": "B" },
  "p2": { "1": { "a": "Đ", "b": "S", "c": "Đ", "d": "S" } }${maxP3 > 0 ? ',\n  "p3": { "1": "A", "2": "C" }' : ''}${maxP4 > 0 ? `,\n  "p4": { "1": "${isP4Bubbles ? 'A' : 'RAM'}" }` : ''}
}`;

      const text = await callGeminiInteraction({
        prompt,
        systemInstruction:
          'Bạn là công cụ bóc tách bảng đáp án đề thi Việt Nam chính xác tuyệt đối. Không suy đoán hoặc tự thêm câu không có trong văn bản. Chỉ trả về JSON hợp lệ.',
        timeoutMs: 25000,
      });

      const parsed = safeParseJson<Record<string, any>>(text);
      const { totalFound, keys } = normalizeExtractedAnswerKey(
        parsed,
        maxP1,
        maxP2,
        maxP3,
        maxP4,
        isP4Bubbles
      );

      if (totalFound === 0) {
        return res.status(422).json({
          success: false,
          error: 'Không nhận diện được đáp án hợp lệ nào từ văn bản đã dán. Vui lòng kiểm tra định dạng (VD: 1B, 2C, 3A...).',
        });
      }

      return res.json({ success: true, keys });
    } catch (error: any) {
      const status = getErrorStatus(error);
      const message = formatAiErrorMessage(error);
      console.error('Gemini parse key failed:', error?.message || error);
      return res.status(status).json({ success: false, error: message });
    }
  });

  // API 4: AI Answer Key Parser (Image / Photo)
  app.post('/api/parse-answer-key-image', async (req, res) => {
    const { imageDataUrl, p1Count, p2Count, p3Count, p4Count, p4Mode } = req.body || {};
    const rawUrl = typeof imageDataUrl === 'string' ? imageDataUrl.trim() : '';
    const match = rawUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|heic|heif));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      return res.status(400).json({
        success: false,
        error: 'Ảnh đáp án không hợp lệ. Vui lòng chọn ảnh JPEG, PNG hoặc WEBP.',
      });
    }

    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64Data = match[2].replace(/\s+/g, '');
    if (base64Data.length < 100) {
      return res.status(400).json({
        success: false,
        error: 'Dữ liệu ảnh trống hoặc bị lỗi. Vui lòng chụp/tải lại ảnh khác.',
      });
    }
    if (base64Data.length > 14_000_000) {
      return res.status(413).json({
        success: false,
        error: 'Ảnh quá lớn (vượt giới hạn ~10MB). Vui lòng chọn ảnh nhẹ hơn hoặc chụp gần bảng đáp án.',
      });
    }

    const maxP1 = Number(p1Count || 12);
    const maxP2 = Number(p2Count || 0);
    const maxP3 = Number(p3Count || 0);
    const maxP4 = Number(p4Count || 0);
    const isP4Bubbles = p4Mode === 'bubbles';

    try {
      const prompt = `Đọc chính xác bảng đáp án in/viết tay trong ảnh này và trích xuất thành JSON.
Nếu trong ảnh có ghi rõ mã đề (ví dụ "Mã đề: 101" hoặc "Đề 102"), ghi thêm trường "examCode".

Cấu trúc mẫu phiếu cần trích xuất:
${buildAnswerKeyStructureHint(maxP1, maxP2, maxP3, maxP4, isP4Bubbles)}

Lưu ý:
- Đọc cẩn thận từng dòng/cột, đặc biệt với bảng đáp án nhiều cột hoặc bảng ngang.
- Nếu câu Phần II/III/IV trong ảnh đánh số nối tiếp sau Phần I (ví dụ Phần I có 12 câu, Phần II bắt đầu từ Câu 13), hãy chuẩn hóa khóa của mỗi phần bắt đầu lại từ "1".
- Không bịa đáp án cho ô mờ hoặc không xuất hiện trong ảnh.

Chỉ trả về JSON hợp lệ theo mẫu:
{
  "examCode": "101",
  "p1": { "1": "A", "2": "B" },
  "p2": { "1": { "a": "Đ", "b": "S", "c": "Đ", "d": "S" } }${maxP3 > 0 ? ',\n  "p3": { "1": "A", "2": "C" }' : ''}${maxP4 > 0 ? `,\n  "p4": { "1": "${isP4Bubbles ? 'A' : 'RAM'}" }` : ''}
}`;

      const text = await callGeminiInteraction({
        prompt,
        systemInstruction:
          'Bạn là công cụ OCR bóc tách bảng đáp án đề thi Việt Nam chính xác tuyệt đối từ ảnh chụp. Chỉ trả về JSON hợp lệ, không kèm giải thích.',
        timeoutMs: 35000,
        image: { mimeType, data: base64Data },
      });

      const parsed = safeParseJson<Record<string, any>>(text);
      const { totalFound, keys } = normalizeExtractedAnswerKey(
        parsed,
        maxP1,
        maxP2,
        maxP3,
        maxP4,
        isP4Bubbles
      );

      if (totalFound === 0) {
        return res.status(422).json({
          success: false,
          error: 'Không đọc được đáp án rõ ràng từ ảnh. Vui lòng chụp thẳng góc, đủ sáng và rõ chữ hơn.',
        });
      }

      const detectedExamCode =
        typeof parsed?.examCode === 'string' && /^[A-Za-z0-9]{1,8}$/.test(parsed.examCode.trim())
          ? parsed.examCode.trim()
          : undefined;

      return res.json({ success: true, keys, detectedExamCode });
    } catch (error: any) {
      const status = getErrorStatus(error);
      const message = formatAiErrorMessage(error);
      console.error('Gemini parse key image failed:', error?.message || error);
      return res.status(status).json({ success: false, error: message });
    }
  });

  // Mount Vite or static files
  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    let vitePromise: Promise<ViteDevServer> | null = null;
    const getVite = () => {
      if (!vitePromise) {
        vitePromise = import('vite')
          .then(({ createServer: createViteServer }) =>
            createViteServer({
              server: {
                middlewareMode: true,
                allowedHosts: true,
                hmr: disableHmr ? false : { server },
                ws: disableHmr ? false : undefined,
                watch: disableHmr ? null : {},
              },
              appType: 'spa',
            })
          )
          .catch((err) => {
            console.error('Failed to initialize Vite dev server:', err);
            vitePromise = null;
            throw err;
          });
      }
      return vitePromise;
    };

    app.use(async (req, res, next) => {
      try {
        const vite = await getVite();
        if (req.path === '/@vite/client') {
          const transformed = await vite.transformRequest('/@vite/client');
          if (transformed?.code) {
            const clientCode = transformed.code.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              disableHmr
                ? '/* HMR disabled: WebSocket connect skipped */'
                : 'Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});'
            );
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            return res.send(clientCode);
          }
        }
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });

    server.on('error', (err) => {
      console.error('Server error:', err);
      process.exit(1);
    });

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running at http://0.0.0.0:${PORT}`);
      // Pre-warm Vite right after port 3000 is open
      void getVite();
    });
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });

    server.on('error', (err) => {
      console.error('Server error:', err);
      process.exit(1);
    });

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running at http://0.0.0.0:${PORT}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
