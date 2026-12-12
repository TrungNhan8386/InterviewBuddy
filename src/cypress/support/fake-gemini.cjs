// Test-only fake of the Gemini REST API (SCRUM-291, Tài).
//
// Loaded into the Next.js server process with NODE_OPTIONS=--require (scripts/run-system-tests.mjs, only
// when it starts the app itself and SYSTEM_TEST_FAKE_AI is not 0). It replaces globalThis.fetch for requests
// to generativelanguage.googleapis.com and answers with a valid Gemini envelope, so the real routes,
// services, providers, validators and database code run end to end without a key, quota or network.
// Nothing in the app changes. Other requests (Supabase, ...) go to the original fetch.
//
// The answer is built from the request itself: the response schema (generationConfig.responseJsonSchema)
// says which flow asks, and the JSON the provider sent says what to answer (quotes copied from the CV, the
// JD or the saved answer, because the validators require them to be exact).
// A request whose text contains FAKE_AI_FAIL_<status> (for example FAKE_AI_FAIL_503) gets that HTTP error.
'use strict';

const HOST = 'generativelanguage.googleapis.com';
const original = globalThis.fetch;

if (typeof original === 'function' && !globalThis.__fakeGemini) {
  globalThis.__fakeGemini = true;
  install();
}

function install() {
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
    ],
  };

  function interviewerDecision(request) {
    const body = userText(request);
    const lang = /"language"\s*:\s*"en"/u.test(body) ? 'en' : 'vi';
    const pool = QUESTIONS[lang];
    // The first question that the request does not contain yet (it carries the earlier questions).
    const [question, topic] = pool.find(([q]) => !body.includes(q)) ?? [`${pool[0][0]} (${Date.now()})`, pool[0][1]];
    return { question, action: 'next_topic', topic, reason: 'Fake interviewer: move to the next prepared topic.' };
  }

  function analysisAnswer(request) {
    const { cvText = '', jdText = '' } = userJson(request);
    const jd = quote(jdText, 4);
    const cv = quote(cvText, 4);
    return {
      requirements: [
        { skill: 'React', importance: 'required', matched: true, jdEvidence: jd, cvEvidence: cv, reason: 'The CV shows this skill.' },
        { skill: 'Docker', importance: 'preferred', matched: false, jdEvidence: jd, cvEvidence: '', reason: 'The CV does not show this skill.' },
      ],
      summary: 'The CV covers the main skill and misses one preferred skill.',
      coaching: {
        beforeInterview: [{ skill: 'Docker', advice: 'Review images and containers. Build a small service and run it in a container. Be ready to explain what you did.' }],
        improvements: [{ skill: 'Docker', advice: 'Add one container project to the CV.' }],
        strengths: [{ skill: 'React', advice: 'Your React experience is proven in the CV. Prepare one concrete example. Mention what you would improve.' }],
      },
    };
  }

  function feedbackAnswer(request, schema) {
    const input = userJson(request);
    const behavioral = input.questionType === 'behavioral';
    const answer = String(input.answer ?? '');
    const q = quote(answer, 4) || answer.slice(0, 20);
    const item = (score) => ({ score, reason: 'The answer is clear and specific enough.', quotes: [q] });
    const kind = schema?.properties?.outline?.properties?.kind?.enum?.[0];
    return {
      scores: {
        content: item(8),
        star: behavioral ? item(6) : { score: null, reason: null, quotes: [] },
        clarity: item(7),
        confidence: item(6),
      },
      strengths: ['Gives a concrete example.'],
      improvements: ['Add a measurable result.'],
      outline: {
        kind: kind ?? (behavioral ? 'star' : 'key_points'),
        sections: behavioral
          ? ['Situation', 'Task', 'Action', 'Result'].map((label) => ({ label, guidance: `Describe the ${label.toLowerCase()}.` }))
          : [{ label: 'Key point', guidance: 'State the main idea first.' }],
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
    return { question: `Another angle on this topic: what would you change next time? [${asked}]`, tip: 'Show what you learned.' };
  }

  function planAnswer(schema) {
    const task = schema.properties.tasks.items.properties;
    const dates = task.date.enum;
    const criteria = task.criterion.enum;
    return {
      tasks: dates.map((date, i) => ({
        date,
        criterion: criteria[i % criteria.length],
        task: `Practice ${criteria[i % criteria.length]} for 20 minutes and write down one improvement.`,
        rationale: 'This criterion needs the most practice before the interview.',
      })),
    };
  }

  const reportAnswer = () => ({
    summary: 'The candidate answered clearly and gave concrete examples.',
    strengths: ['Concrete examples.'],
    improvements: ['Add measurable results.'],
  });

  function answerFor(request, url) {
    const schema = request.generationConfig?.responseJsonSchema ?? {};
    const props = schema.properties ?? {};
    if (props.action && props.question) return interviewerDecision(request);
    if (props.requirements) return analysisAnswer(request);
    if (props.scores) return feedbackAnswer(request, schema);
    if (props.groups) return practiceAnswer(request);
    if (props.tasks) return planAnswer(schema);
    if (props.summary && props.strengths) return reportAnswer();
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

  globalThis.fetch = async function fakeGemini(input, init) {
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
