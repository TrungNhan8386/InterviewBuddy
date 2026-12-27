// Deterministic fixtures adapted from Tai's SCRUM-291 transport.
const HOST = 'generativelanguage.googleapis.com';
export function createMockFetch(original) {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const envelope = (text) => ({
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', index: 0 }],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  });

  const userText = (request) => (request.contents ?? []).flatMap((c) => c.parts ?? []).map((p) => p.text ?? '').join('\n');
  const userJson = (request) => { try { return JSON.parse(userText(request)); } catch { return {}; } };

  /** First words of a text: a quote that the validators find again in the source (they ignore case and spacing). */
  function quote(source, words = 3) {
    const match = String(source ?? '').match(new RegExp(`\\S+(?: \\S+){0,${words - 1}}`, 'u'));
    return match ? match[0].replace(/[.,;:!?]+$/u, '') : '';
  }

  const QUESTIONS = {
    vi: [
      ['Bạn xử lý lỗi bất đồng bộ trong JavaScript như thế nào?', 'Xử lý lỗi'],
      ['Hãy giải thích cách bạn thiết kế một REST API cho hệ thống đặt sách.', 'Thiết kế API'],
      ['Bạn tối ưu hiệu năng hiển thị danh sách lớn trong React ra sao?', 'Hiệu năng giao diện'],
      ['Làm thế nào để bạn kiểm thử một hàm truy vấn cơ sở dữ liệu?', 'Kiểm thử dữ liệu'],
      ['Bạn quản lý nhánh Git khi cả nhóm cùng sửa một tính năng thế nào?', 'Quản lý mã nguồn'],
      ['Hãy mô tả cách bạn bảo vệ một trang web khỏi tấn công XSS.', 'Bảo mật web'],
      ['Khi tiến độ bị trễ, bạn trao đổi với nhóm và điều chỉnh kế hoạch ra sao?', 'Làm việc nhóm'],
      ['Bạn học một công nghệ mới trong thời gian ngắn bằng cách nào?', 'Tự học'],
      ['Khi nào bạn chọn một transaction để đảm bảo dữ liệu nhất quán?', 'Giao dịch dữ liệu'],
      ['Hãy so sánh việc xác thực bằng session cookie và bearer token.', 'Xác thực người dùng'],
      ['Bạn chọn chiến lược vô hiệu hóa cache của ứng dụng ra sao?', 'Bộ nhớ đệm'],
      ['Những bước nào cần có trong pipeline tích hợp và triển khai liên tục?', 'Tích hợp liên tục'],
    ],
    en: [
      ['How do you handle errors in asynchronous JavaScript code?', 'Error handling'],
      ['Explain how you would design a REST API for a bookstore.', 'API design'],
      ['How do you keep a long list fast to render in React?', 'Rendering performance'],
      ['How would you test a function that queries a database?', 'Database testing'],
      ['How do you organise Git branches when a team edits one feature?', 'Source control'],
      ['Describe how you protect a web page from cross-site scripting.', 'Web security'],
      ['When a deadline slips, how do you talk to your team and adjust the plan?', 'Teamwork'],
      ['How do you pick up a new technology in a short time?', 'Self-learning'],
      ['When would you choose a transaction to maintain data consistency?', 'Transactions'],
      ['Compare session cookie authentication with bearer token authentication.', 'Authentication'],
      ['What cache invalidation strategy would you select for an application?', 'Caching'],
      ['Which steps belong in a continuous integration and deployment pipeline?', 'Continuous integration'],
    ],
  };

  function interviewerDecision(request) {
    const body = userText(request);
    const lang = /"language"\s*:\s*"en"/u.test(body) ? 'en' : 'vi';
    const pool = QUESTIONS[lang];
    // The first question that the request does not contain yet (it carries the earlier questions).
    const [question, topic] = pool.find(([q]) => !body.includes(q)) ?? [`${pool[0][0]} (${body.length})`, pool[0][1]];
    return { question, action: 'next_topic', topic, reason: 'Fake interviewer: move to the next prepared topic.' };
  }

  function analysisAnswer(request) {
    const { cvText = '', jdText = '', language } = userJson(request);
    // Analysis puts its output language in systemInstruction rather than document data.
    const instructions = (request.systemInstruction?.parts ?? []).map(part => part.text ?? '').join('\n');
    const vi = language === 'vi' || /advice in Vietnamese/u.test(instructions);
    const jd = quote(jdText, 4);
    const cv = quote(cvText, 4);
    return {
      requirements: [
        { skill: 'React', importance: 'required', matched: true, jdEvidence: jd, cvEvidence: cv, reason: vi ? 'CV có bằng chứng cho kỹ năng này.' : 'The CV shows this skill.' },
        { skill: 'Docker', importance: 'preferred', matched: false, jdEvidence: jd, cvEvidence: '', reason: vi ? 'CV chưa có bằng chứng cho kỹ năng này.' : 'The CV does not show this skill.' },
      ],
      summary: vi ? 'CV đáp ứng kỹ năng chính và còn thiếu một kỹ năng ưu tiên.' : 'The CV covers the main skill and misses one preferred skill.',
      coaching: {
        beforeInterview: [{ skill: 'Docker', advice: vi ? 'Ôn image và container. Đóng gói một dịch vụ nhỏ, chạy thử và chuẩn bị giải thích từng bước thực hiện.' : 'Review images and containers. Build a small service and run it in a container. Be ready to explain what you did.' }],
        improvements: [{ skill: 'Docker', advice: vi ? 'Bổ sung một dự án sử dụng container vào CV.' : 'Add one container project to the CV.' }],
        strengths: [{ skill: 'React', advice: vi ? 'Chuẩn bị ví dụ React cụ thể, giải thích công việc đã thực hiện và điều muốn cải thiện.' : 'Your React experience is proven in the CV. Prepare one concrete example. Mention what you would improve.' }],
      },
    };
  }

  function feedbackAnswer(request, schema) {
    const input = userJson(request);
    const behavioral = input.questionType === 'behavioral';
    const vi = input.language === 'vi';
    const answer = String(input.answer ?? '');
    const q = quote(answer, 4) || answer.slice(0, 20);
    const item = (score) => ({ score, reason: vi ? 'Câu trả lời rõ ràng và có chi tiết cụ thể.' : 'The answer is clear and specific enough.', quotes: [q] });
    const kind = schema?.properties?.outline?.properties?.kind?.enum?.[0];
    return {
      scores: {
        content: item(8),
        star: behavioral ? item(6) : { score: null, reason: null, quotes: [] },
        clarity: item(7),
        confidence: item(6),
      },
      strengths: [vi ? 'Đưa ra ví dụ cụ thể.' : 'Gives a concrete example.'],
      improvements: [vi ? 'Bổ sung kết quả đo lường được.' : 'Add a measurable result.'],
      outline: {
        kind: kind ?? (behavioral ? 'star' : 'key_points'),
        sections: behavioral
          ? (vi ? ['Tình huống', 'Nhiệm vụ', 'Hành động', 'Kết quả'] : ['Situation', 'Task', 'Action', 'Result']).map((label) => ({ label, guidance: vi ? `Trình bày rõ ${label.toLowerCase()}.` : `Describe the ${label.toLowerCase()}.` }))
          : [{ label: vi ? 'Ý chính' : 'Key point', guidance: vi ? 'Nêu ý chính trước khi giải thích chi tiết.' : 'State the main idea first.' }],
      },
    };
  }

  function practiceAnswer(request) {
    const input = userJson(request);
    const asked = input.askedQuestions ?? [];
    const language = input.language === 'en' ? 'en' : 'vi';
    let n = 0;
    return {
      groups: (input.focus ?? []).map((f) => ({
        criterion: f.criterion,
        questions: [1, 2, 3].map(() => {
          n += 1;
          const question = language === 'en'
            ? `Practice question ${n} about ${f.criterion}: describe a concrete example from your projects. (${asked.length + n})`
            : `Câu luyện tập ${n} về ${f.criterion}: hãy nêu một ví dụ cụ thể từ dự án của bạn. (${asked.length + n})`;
          return { question, tip: language === 'en' ? 'Give context, action and result.' : 'Nêu bối cảnh, việc làm và kết quả.' };
        }),
      })),
    };
  }

  function similarAnswer(request) {
    const input = userJson(request);
    const asked = (input.askedQuestions ?? []).length;
    return input.language === 'vi'
      ? { question: `Với tình huống này, lần sau bạn sẽ thay đổi điều gì? [${asked}]`, tip: 'Nêu bài học và cách áp dụng cụ thể.' }
      : { question: `Another angle on this topic: what would you change next time? [${asked}]`, tip: 'Show what you learned.' };
  }

  function planAnswer(request, schema) {
    const vi = userJson(request).language === 'vi';
    const task = schema.properties.tasks.items.properties;
    const dates = task.date.enum;
    const criteria = task.criterion.enum;
    return {
      tasks: dates.map((date, i) => ({
        date,
        criterion: criteria[i % criteria.length],
        task: vi ? `Luyện tiêu chí ${criteria[i % criteria.length]} trong 20 phút và ghi lại một điểm cần cải thiện.` : `Practice ${criteria[i % criteria.length]} for 20 minutes and write down one improvement.`,
        rationale: vi ? 'Củng cố tiêu chí này trước buổi phỏng vấn.' : 'This criterion needs the most practice before the interview.',
      })),
    };
  }

  const reportAnswer = (request) => ({
    summary: userJson(request).language === 'vi' ? 'Ứng viên trả lời rõ ràng và đưa ra ví dụ cụ thể.' : 'The candidate answered clearly and gave concrete examples.',
    strengths: [userJson(request).language === 'vi' ? 'Đưa ra ví dụ cụ thể.' : 'Concrete examples.'],
    improvements: [userJson(request).language === 'vi' ? 'Bổ sung kết quả đo lường được.' : 'Add measurable results.'],
  });

  function answerFor(request, url) {
    const schema = request.generationConfig?.responseJsonSchema ?? {};
    const props = schema.properties ?? {};
    if (props.action && props.question) return interviewerDecision(request);
    if (props.requirements) return analysisAnswer(request);
    if (props.scores) return feedbackAnswer(request, schema);
    if (props.groups) return practiceAnswer(request);
    if (props.tasks) return planAnswer(request, schema);
    if (props.summary && props.strengths) return reportAnswer(request);
    if (props.question && props.tip) return similarAnswer(request);
    throw new Error(`fake-gemini: unknown request for ${url}`);
  }

  function sse(text) {
    const encoder = new TextEncoder();
    const chunks = [];
    for (let i = 0; i < text.length; i += 24) chunks.push(text.slice(i, i + 24));
    const frames = chunks.map((part, i) => {
      const last = i === chunks.length - 1;
      return `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: part }] }, ...(last ? { finishReason: 'STOP' } : {}), index: 0 }] })}\n\n`;
    });
    const stream = new ReadableStream({
      start(controller) { for (const frame of frames) controller.enqueue(encoder.encode(frame)); controller.close(); },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }

  return async function fakeGemini(input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    if (!url || !url.includes(HOST)) return original(input, init);
    let request;
    try { request = JSON.parse(String(init?.body ?? '{}')); } catch { return json({ error: { code: 400, message: 'bad request' } }, 400); }
    const failure = /FAKE_AI_FAIL_(\d{3})/u.exec(userText(request));
    if (failure) return json({ error: { code: Number(failure[1]), message: 'fake failure' } }, Number(failure[1]));
    const body = JSON.stringify(answerFor(request, url));
    return url.includes('streamGenerateContent') ? sse(body) : json(envelope(body));
  };
}
