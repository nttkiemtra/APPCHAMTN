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
    return { ai: aiClient, ThinkingLevel: genai.ThinkingLevel };
  }

  async function withTimeout<T>(promise: Promise<T>, ms: number = 15000): Promise<T> {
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

  async function callGeminiWithFallback(prompt: string): Promise<string> {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      throw new Error('GEMINI_API_KEY not configured, using built-in pedagogical engine');
    }

    const { ai, ThinkingLevel } = await getAiClient();
    const candidates = [
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    ];
    let lastError: unknown = null;

    for (const { model, thinkingLevel } of candidates) {
      try {
        const text = await withTimeout(
          (async () => {
            const response = await ai.models.generateContent({
              model,
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel },
              },
            });
            return response.text;
          })(),
          15000
        );
        if (text && text.trim().length > 0) {
          return text;
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`Model ${model} note:`, err?.message || err);
      }
    }
    throw lastError || new Error('AI service unavailable');
  }

  // API 1: Class Score Distribution & Pedagogical Feedback
  app.post('/api/analyze-scores', async (req, res) => {
    const { sessionName, className, subject, stats, questionsAudit } = req.body;

    try {
      const prompt = `Bạn là chuyên gia khảo thí và đánh giá sư phạm tại Việt Nam.
Hãy phân tích số liệu phổ điểm và kết quả bài thi trắc nghiệm sau:
- Đợt kiểm tra: ${sessionName || 'Kiểm tra định kỳ'}
- Lớp: ${className || '9A12'} | Môn học: ${subject || 'Tin học'}
- Dữ liệu thống kê: Tổng số bài: ${stats?.total || 0}, Điểm TB: ${stats?.average || '0.00'}, Điểm cao nhất: ${stats?.max || '0.00'}, Điểm thấp nhất: ${stats?.min || '0.00'}, Tỉ lệ đạt (>= 5.0): ${stats?.passRate || 0}%
- Phân khúc điểm: Xuất sắc (9-10): ${stats?.excellent || 0}, Giỏi (8-8.9): ${stats?.good || 0}, Khá (6.5-7.9): ${stats?.fair || 0}, Trung bình (5-6.4): ${stats?.averageCount || 0}, Chưa đạt (<5): ${stats?.weak || 0}
- Thống kê các câu hỏi có tỉ lệ sai cao: ${JSON.stringify(questionsAudit || [])}

Hãy xuất phản hồi sư phạm chuẩn JSON với các mục:
{
  "generalSummary": "Tóm tắt ngắn gọn 2-3 câu đánh giá chất lượng học tập của lớp.",
  "topWeaknesses": ["Lỗ hổng kiến thức 1", "Lỗ hổng kiến thức 2", "Lỗ hổng kiến thức 3"],
  "teachingRecommendations": ["Hành động sư phạm 1 cho tiết học tới", "Hành động sư phạm 2", "Hành động sư phạm 3"],
  "studentEncouragement": "Lời động viên tinh thần chung cho cả lớp.",
  "difficultyAssessment": "Đánh giá độ phân hóa của đề thi (Độ khó phù hợp/Quá khó/Quá dễ)"
}
Lưu ý: Chỉ trả về JSON nguyên bản, không dùng ký hiệu code block markdown.`;

      const text = await callGeminiWithFallback(prompt);
      const parsed = safeParseJson(text);
      return res.json({ success: true, analysis: parsed });
    } catch (error: any) {
      console.warn('Gemini score analysis note:', error);
      // Heuristic pedagogical fallback to ensure uninterrupted experience
      const avg = Number(stats?.average || 0);
      const pass = Number(stats?.passRate || 0);
      const fallbackAnalysis = {
        generalSummary: `Lớp ${className || '9A12'} đạt điểm trung bình ${avg.toFixed(2)} với tỉ lệ đạt ${pass}%. Phổ điểm phản ánh đúng mức độ tiếp thu bài học của học sinh.`,
        topWeaknesses: [
          'Học sinh còn nhầm lẫn ở các câu hỏi lý thuyết vận dụng cao',
          'Tốc độ phân bổ thời gian làm bài giữa Phần I và Phần II chưa đồng đều',
          'Một số em chưa đọc kỹ yêu cầu khẳng định Đúng/Sai ở Phần II'
        ],
        teachingRecommendations: [
          'Dành 10-15 phút đầu tiết tới chữa chi tiết các câu có tỉ lệ sai cao',
          'Tăng cường các bài tập rèn luyện kỹ năng phân tích phương án nhiễu',
          'Hỗ trợ củng cố riêng cho nhóm học sinh có điểm dưới 5.0'
        ],
        studentEncouragement: 'Cả lớp đã hoàn thành bài kiểm tra nghiêm túc. Hãy tiếp tục phát huy tinh thần tự giác trong các đợt kiểm tra tiếp theo!',
        difficultyAssessment: avg >= 7.5 ? 'Đề thi vừa sức, học sinh nắm vững kiến thức' : 'Độ phân hóa tốt, có tính phân loại rõ nét'
      };
      return res.json({ success: true, analysis: fallbackAnalysis });
    }
  });

  // API 2: Personalized Student Feedback
  app.post('/api/student-feedback', async (req, res) => {
    const { studentName, className, totalScore, examCode, incorrectQuestions } = req.body;

    try {
      const prompt = `Là giáo viên chấm thi, hãy viết lời nhận xét sư phạm và định hướng học tập cho học sinh:
- Em: ${studentName} - Lớp: ${className}
- Điểm bài thi: ${totalScore}/10 điểm (Mã đề: ${examCode})
- Các câu bị mất điểm: ${JSON.stringify(incorrectQuestions || [])}

Hãy xuất JSON:
{
  "evaluation": "Nhận xét tổng quát về kết quả đạt được.",
  "strength": "Điểm mạnh hoặc phần em đã làm tốt.",
  "improvement": "Kiến thức cụ thể em cần ôn tập lại để cải thiện.",
  "message": "Lời động viên chân thành truyền cảm hứng cho em."
}
Lưu ý: Chỉ trả về JSON nguyên bản không kèm markdown.`;

      const text = await callGeminiWithFallback(prompt);
      const parsed = safeParseJson(text);
      return res.json({ success: true, feedback: parsed });
    } catch (error: any) {
      console.warn('Gemini student feedback note:', error);
      const score = Number(totalScore || 0);
      const formatWrongQuestion = (q: any): string => {
        if (q === null || q === undefined) return '';
        if (typeof q !== 'object') return String(q);
        if (q.questionNumber) return `Câu ${q.questionNumber}`;
        if (q.qNum) return `Câu ${q.qNum}`;
        const partPrefix = q.part ? `${String(q.part).trim()} ` : '';
        if (q.question !== undefined && q.question !== null) {
          const qText = String(q.question).trim();
          const hasLabel = /^(câu|cặp|bài)/i.test(qText);
          return `${partPrefix}${hasLabel ? qText : `Câu ${qText}`}`.trim();
        }
        return '';
      };

      const wrongSummary = Array.isArray(incorrectQuestions)
        ? incorrectQuestions.map(formatWrongQuestion).filter(Boolean).slice(0, 6).join(', ')
        : '';

      const fallbackFeedback = {
        evaluation: score >= 8
          ? `Em ${studentName} làm bài rất tốt, nắm vững kiến thức trọng tâm của bài thi.`
          : score >= 5
          ? `Em ${studentName} có kết quả khá tốt, đã nắm được các nội dung cơ bản.`
          : `Em ${studentName} cần dành thêm thời gian ôn tập và luyện tập thêm các dạng câu hỏi.`,
        strength: score >= 8
          ? 'Tư duy logic nhanh, khả năng nhận biết và thông hiểu câu hỏi rất chuẩn xác.'
          : 'Làm tốt các câu hỏi trắc nghiệm kiến thức cơ bản ở Phần I.',
        improvement: wrongSummary
          ? `Xem lại kỹ lý thuyết của các câu: ${wrongSummary}.`
          : 'Cẩn thận hơn khi tô phương án để tránh mất điểm đáng tiếc.',
        message: 'Thầy tin em sẽ đạt kết quả cao hơn nữa trong các bài kiểm tra sắp tới. Cố lên nhé!'
      };
      return res.json({ success: true, feedback: fallbackFeedback });
    }
  });

  // API 3: AI Answer Key Parser
  app.post('/api/parse-answer-key', async (req, res) => {
    const { rawText, p1Count, p2Count, p3Count, p4Count, p4Mode } = req.body;
    const maxP1 = Number(p1Count || 12);
    const maxP2 = Number(p2Count || 0);
    const maxP3 = Number(p3Count || 0);
    const maxP4 = Number(p4Count || 0);
    const isP4Bubbles = p4Mode === 'bubbles';

    try {
      const prompt = `Trích xuất ma trận đáp án trắc nghiệm từ văn bản thô sau:
"${rawText}"
Yêu cầu:
- Phần I (Trắc nghiệm 4 lựa chọn A, B, C, D) tối đa ${maxP1} câu.${maxP2 > 0 ? `\n- Phần II (Đúng/Sai: a, b, c, d với giá trị Đ hoặc S) tối đa ${maxP2} câu.` : ''}${maxP3 > 0 ? `\n- Phần III (Ghép nối chọn A, B, C, D) tối đa ${maxP3} cặp.` : ''}${maxP4 > 0 ? `\n- Phần IV (Điền khuyết / trả lời ngắn: ${isP4Bubbles ? 'chữ cái A, B, C, D' : 'chuỗi từ khóa hoặc con số ngắn'}) tối đa ${maxP4} câu.` : ''}

Trả về JSON cấu trúc:
{
  "p1": { "1": "A", "2": "B" },
  "p2": {
    "1": { "a": "Đ", "b": "S", "c": "Đ", "d": "S" }
  }${maxP3 > 0 ? ',\n  "p3": { "1": "A", "2": "C" }' : ''}${maxP4 > 0 ? `,\n  "p4": { "1": "${isP4Bubbles ? 'A' : 'RAM'}" }` : ''}
}
Chỉ trả về JSON hợp lệ.`;

      const text = await callGeminiWithFallback(prompt);
      const parsed = safeParseJson(text);
      return res.json({ success: true, keys: parsed });
    } catch (error: any) {
      console.warn('Gemini parse key note:', error);
      // Regex-based parser fallback supporting compact and sectioned Vietnamese key formats
      const p1: Record<string, string> = {};
      const p2: Record<string, Record<string, string>> = {};
      const p3: Record<string, string> = {};
      const p4: Record<string, string> = {};
      const src = String(rawText || '');

      // Split into rough sections if headers exist so P3/P4 don't collide with P1 numbers
      const p3HeaderMatch = src.match(/(?:phần\s*(?:iii|3)|ghép\s*nối)([\s\S]*?)(?=phần\s*(?:iv|4)|điền\s*khuyết|$)/i);
      const p4HeaderMatch = src.match(/(?:phần\s*(?:iv|4)|điền\s*khuyết|trả\s*lời\s*ngắn)([\s\S]*)$/i);
      const p1Scope = src.split(/phần\s*(?:ii|2|iii|3|iv|4)|ghép\s*nối|điền\s*khuyết/i)[0] || src;

      const regexP1 = /(?:câu\s*|q\s*)?(\d{1,2})[\s.:\-–)]*([A-Da-d])(?![a-zA-ZÀ-ỹ])/gi;
      let match: RegExpExecArray | null;
      while ((match = regexP1.exec(p1Scope)) !== null) {
        const num = Number(match[1]);
        const val = match[2].toUpperCase();
        if (num >= 1 && num <= maxP1) {
          p1[String(num)] = val;
        }
      }

      // Parse Part II blocks like "Câu 1: a) Đ b) S c) Đ d) S"
      if (maxP2 > 0) {
        const p2BlockRegex = /(?:câu\s*|bài\s*)?(\d{1,2})\s*[:.\-–]?\s*((?:[a-d]\s*[:.)\-–]?\s*[ĐDSđds]\s*[,;\s]*){2,4})/gi;
        let p2Match: RegExpExecArray | null;
        let autoP2Idx = 1;
        while ((p2Match = p2BlockRegex.exec(src)) !== null) {
          const rawNum = Number(p2Match[1]);
          const targetIdx = rawNum >= 1 && rawNum <= maxP2 ? rawNum : (autoP2Idx <= maxP2 ? autoP2Idx : 0);
          if (targetIdx > 0) {
            const subMap: Record<string, string> = {};
            const subRegex = /([a-d])\s*[:.)\-–]?\s*([ĐDSđds])/gi;
            let subM: RegExpExecArray | null;
            while ((subM = subRegex.exec(p2Match[2])) !== null) {
              const subKey = subM[1].toLowerCase();
              const rawVal = subM[2].toUpperCase();
              subMap[subKey] = rawVal === 'D' ? 'Đ' : rawVal;
            }
            if (Object.keys(subMap).length > 0) {
              p2[String(targetIdx)] = subMap;
              autoP2Idx++;
            }
          }
        }
      }

      // Parse Part III (Ghép nối) if section detected
      if (maxP3 > 0 && p3HeaderMatch?.[1]) {
        const regexP3 = /(?:cặp\s*|câu\s*)?(\d{1,2})[\s.:\-–)]*([A-Da-d])(?![a-zA-ZÀ-ỹ])/gi;
        let p3Match: RegExpExecArray | null;
        while ((p3Match = regexP3.exec(p3HeaderMatch[1])) !== null) {
          const num = Number(p3Match[1]);
          if (num >= 1 && num <= maxP3) {
            p3[String(num)] = p3Match[2].toUpperCase();
          }
        }
      }

      // Parse Part IV (Điền khuyết) if section detected
      if (maxP4 > 0 && p4HeaderMatch?.[1]) {
        const regexP4 = /(?:câu\s*|ý\s*)?(\d{1,2})\s*[:.\-–)]\s*([^\n,;]+)/gi;
        let p4Match: RegExpExecArray | null;
        while ((p4Match = regexP4.exec(p4HeaderMatch[1])) !== null) {
          const num = Number(p4Match[1]);
          const val = p4Match[2].trim();
          if (num >= 1 && num <= maxP4 && val) {
            p4[String(num)] = isP4Bubbles ? val.charAt(0).toUpperCase() : val;
          }
        }
      }

      return res.json({ success: true, keys: { p1, p2, ...(maxP3 > 0 ? { p3 } : {}), ...(maxP4 > 0 ? { p4 } : {}) } });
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
