(() => {
  const D = window.REVISION_DATA;
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  const state = {
    view: 'dashboard',
    topic: 'exam-strategy',
    highlight: '',
    quiz: null,
    mock: null,
    flashIndex: 0,
    progress: JSON.parse(localStorage.getItem('aiethics-progress') || '{"viewed":[],"reviewed":[],"attempted":0,"correct":0,"wrong":[]}'),
    theme: localStorage.getItem('aiethics-theme') || 'light'
  };

  if (state.theme === 'dark') document.body.classList.add('dark');

  const sectionMap = Object.fromEntries(D.sections.map(s => [s.id, s]));
  const courseTopics = D.sections.filter(s => ['course','theory'].includes(s.group));
  const examTopics = D.sections.filter(s => s.group === 'exam');

  const GLOSSARY = D.glossary || [];
  const glossaryAliasMap = Object.create(null);
  GLOSSARY.forEach(entry => {
    [entry.term, ...(entry.aliases || [])].forEach(alias => {
      glossaryAliasMap[String(alias).toLowerCase()] = entry;
    });
  });
  const escapeRegExp = (s='') => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const glossaryAliases = Object.keys(glossaryAliasMap).sort((a,b) => b.length - a.length);
  const glossaryRegexSource = glossaryAliases.length
    ? `(^|[^A-Za-z0-9])(${glossaryAliases.map(escapeRegExp).join('|')})(?=$|[^A-Za-z0-9])`
    : '(?!)';

  function escapeAndHighlight(text='', highlight='') {
    let out = escapeHTML(text);
    if (highlight && highlight.length > 1) {
      try {
        const re = new RegExp(`(${escapeRegExp(highlight)})`, 'ig');
        out = out.replace(re, '<mark>$1</mark>');
      } catch(e) {}
    }
    return out;
  }

  function annotateTerms(text='', seenTerms=new Set(), explainFirst=true, highlight='') {
    if (!GLOSSARY.length || !text) return escapeAndHighlight(text, highlight);
    const re = new RegExp(glossaryRegexSource, 'gi');
    let out = '';
    let cursor = 0;
    for (const m of text.matchAll(re)) {
      const prefix = m[1] || '';
      const alias = m[2] || '';
      const termStart = m.index + prefix.length;
      const termEnd = termStart + alias.length;
      out += escapeAndHighlight(text.slice(cursor, termStart), highlight);
      const entry = glossaryAliasMap[alias.toLowerCase()];
      if (!entry) {
        out += escapeAndHighlight(alias, highlight);
      } else {
        const first = explainFirst && !seenTerms.has(entry.term);
        if (first) seenTerms.add(entry.term);
        const encoded = encodeURIComponent(entry.term);
        out += `<button type="button" class="glossary-term ${first?'first-use':'repeat-use'}" data-glossary="${encoded}" aria-label="查看 ${escapeHTML(entry.term)} 的中文解释">`
          + `<span class="term-label">${escapeAndHighlight(alias, highlight)}</span>`
          + (first ? `<span class="inline-meaning">（${escapeHTML(entry.short)}）</span>` : '')
          + `</button>`;
      }
      cursor = termEnd;
    }
    out += escapeAndHighlight(text.slice(cursor), highlight);
    return out;
  }

  function glossaryTermsIn(raw='') {
    const re = new RegExp(glossaryRegexSource, 'gi');
    const found = [];
    const seen = new Set();
    for (const m of raw.matchAll(re)) {
      const alias = m[2] || '';
      const entry = glossaryAliasMap[alias.toLowerCase()];
      if (entry && !seen.has(entry.term)) {
        seen.add(entry.term);
        found.push(entry);
      }
    }
    return found;
  }

  function renderGlossaryPanel(raw='') {
    const terms = glossaryTermsIn(raw);
    if (!terms.length) return '';
    return `
      <details class="section-glossary" id="topicGlossary">
        <summary>
          <span>📘 本页 Key Terms 名词解释</span>
          <span class="glossary-count">${terms.length} 个</span>
        </summary>
        <p class="glossary-help">术语第一次出现时会直接附上简短中文。点击任意术语可查看更完整的含义和考试用法。</p>
        <div class="glossary-grid">
          ${terms.map(entry => `
            <button type="button" class="glossary-chip" data-glossary="${encodeURIComponent(entry.term)}">
              <strong>${escapeHTML(entry.term)}</strong>
              <span>${escapeHTML(entry.short)}</span>
            </button>`).join('')}
        </div>
      </details>`;
  }

  function ensureGlossaryModal() {
    let modal = $('#glossaryModal');
    if (modal) return modal;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="glossary-modal" id="glossaryModal" aria-hidden="true">
        <div class="glossary-backdrop" data-close-glossary></div>
        <article class="glossary-dialog" role="dialog" aria-modal="true" aria-labelledby="glossaryTitle">
          <button class="glossary-close" type="button" data-close-glossary aria-label="关闭">×</button>
          <div class="glossary-kicker">KEY TERM · 名词解释</div>
          <h2 id="glossaryTitle"></h2>
          <div class="glossary-short" id="glossaryShort"></div>
          <p id="glossaryMeaning"></p>
          <div class="glossary-exam">
            <strong>考试怎么用</strong>
            <p id="glossaryExam"></p>
          </div>
        </article>
      </div>`);
    modal = $('#glossaryModal');
    $$('[data-close-glossary]', modal).forEach(el => el.onclick = closeGlossary);
    return modal;
  }

  function openGlossary(encodedTerm) {
    const term = decodeURIComponent(encodedTerm || '');
    const entry = GLOSSARY.find(x => x.term === term);
    if (!entry) return;
    const modal = ensureGlossaryModal();
    $('#glossaryTitle', modal).textContent = entry.term;
    $('#glossaryShort', modal).textContent = entry.short;
    $('#glossaryMeaning', modal).textContent = entry.meaning;
    $('#glossaryExam', modal).textContent = entry.exam || '结合具体 scenario 说明它为什么重要。';
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    $('.glossary-close', modal)?.focus();
  }

  function closeGlossary() {
    const modal = $('#glossaryModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
  }

  function bindGlossaryEvents(root=document) {
    $$('[data-glossary]', root).forEach(el => {
      el.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        openGlossary(el.dataset.glossary);
      };
    });
  }

  function saveProgress() {
    localStorage.setItem('aiethics-progress', JSON.stringify(state.progress));
    updateProgressUI();
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2200);
  }

  function escapeHTML(s='') {
    return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  }

  function slugify(s) {
    return s.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g,'-').replace(/(^-|-$)/g,'');
  }

  function titleLevel(line) {
    const s = line.trim();
    if (/^\d+[A-Z]?\.\d+\.\d+/.test(s)) return 4;
    if (/^\d+[A-Z]?\.\d+/.test(s)) return 3;
    if (/^\d+[A-Z]?\.\s/.test(s) || /^\d+\.\s/.test(s)) return 2;
    if (/^[A-Za-z][A-Za-z /&–—-]{2,}:$/.test(s)) return 4;
    return 0;
  }

  function renderNote(raw, highlight='') {
    const lines = raw.split('\n');
    const seenTerms = new Set();
    let html = '', listType = null;
    let paragraph = [];
    const flushP = () => {
      if (!paragraph.length) return;
      const text = paragraph.join(' ');
      html += `<p>${annotateTerms(text, seenTerms, true, highlight)}</p>`;
      paragraph = [];
    };
    const closeList = () => {
      if (listType) html += `</${listType}>`;
      listType = null;
    };
    const inline = (text, explainFirst=true) => annotateTerms(text, seenTerms, explainFirst, highlight);

    for (let i=0; i<lines.length; i++) {
      const line = lines[i].trim();
      if (!line) { flushP(); closeList(); continue; }
      if (/^-{5,}$/.test(line) || /^={5,}$/.test(line)) { flushP(); closeList(); continue; }
      if (/^[“"].*[”"]$/.test(line)) {
        flushP(); closeList();
        html += `<blockquote class="exam-answer">${escapeAndHighlight(line, highlight)}</blockquote>`;
        continue;
      }
      const level = titleLevel(line);
      if (level) {
        flushP(); closeList();
        const id = slugify(line);
        html += `<h${level} id="${id}">${inline(line, false)}</h${level}>`;
        continue;
      }
      if (/^\d+\.\s/.test(line) && line.length < 140) {
        flushP();
        if (listType !== 'ol') { closeList(); html += '<ol>'; listType='ol'; }
        html += `<li>${inline(line.replace(/^\d+\.\s*/,''), true)}</li>`;
        continue;
      }
      if (/^[-•]\s*/.test(line)) {
        flushP();
        if (listType !== 'ul') { closeList(); html += '<ul>'; listType='ul'; }
        html += `<li>${inline(line.replace(/^[-•]\s*/,''), true)}</li>`;
        continue;
      }
      if (line.startsWith('→') || line.includes(' → ')) {
        flushP(); closeList();
        html += `<div class="flow">${inline(line, true)}</div>`;
        continue;
      }
      if (/^(Definition|Core idea|Core question|Important|Exam insight|Correct interpretation|Key point|Lesson|Main issue|Risk|Ethical significance|Exam trap|中文理解|中文判断|中文|考试提示):/i.test(line)) {
        flushP(); closeList();
        html += `<div class="definition">${inline(line, true)}</div>`;
        continue;
      }
      paragraph.push(line);
    }
    flushP(); closeList();
    return html;
  }

  function subheads(raw) {
    return raw.split('\n').filter(l => [2,3].includes(titleLevel(l))).map(l => ({text:l.trim(), id:slugify(l.trim())}));
  }

  function setView(view) {
    state.view = view;
    $$('.view').forEach(v => v.classList.remove('active'));
    $(`#${view}View`)?.classList.add('active');
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    $('#sidebar').classList.remove('open');
    window.scrollTo({top:0, behavior:'smooth'});
    if (view === 'dashboard') renderDashboard();
    if (view === 'notes') renderNotes();
    if (view === 'quiz') renderQuizSetup();
    if (view === 'mock') renderMockSetup();
    if (view === 'flashcards') renderFlashcards();
    if (view === 'wrongbook') renderWrongbook();
  }

  function openTopic(id, keyword='') {
    state.topic = id;
    state.highlight = keyword;
    if (!state.progress.viewed.includes(id)) state.progress.viewed.push(id);
    saveProgress();
    setView('notes');
  }

  function renderTopicNav() {
    const nav = $('#topicNav');
    nav.innerHTML = courseTopics.map(s => `
      <button class="topic-link ${state.topic===s.id?'active':''} ${state.progress.reviewed.includes(s.id)?'done':''}" data-topic="${s.id}">
        <span>${s.icon}</span><span>${s.title}</span>
      </button>`).join('');
    $$('.topic-link', nav).forEach(b => b.onclick = () => openTopic(b.dataset.topic));
  }

  function updateProgressUI() {
    const total = courseTopics.length + D.questions.length;
    const completed = state.progress.reviewed.length + Math.min(state.progress.attempted, D.questions.length);
    const p = Math.min(100, Math.round(completed / total * 100));
    $('#progressRing')?.style.setProperty('--p', `${p}%`);
    if ($('#progressPercent')) $('#progressPercent').textContent = `${p}%`;
    renderTopicNav();
  }

  function renderDashboard() {
    const correctRate = state.progress.attempted ? Math.round(state.progress.correct/state.progress.attempted*100) : 0;
    const html = `
      <div class="hero">
        <div class="hero-kicker">${D.course.code} · ${D.course.term}</div>
        <h1>AI Ethics<br>Final Revision Hub</h1>
        <p>English Keywords + 中文讲解：所有重点术语第一次出现时附中文解释，点击可查看完整含义和考试用法，并配套 Quiz、Mock Exam、Flashcards 与错题本。</p>
        <div class="hero-actions">
          <button class="primary-btn" id="continueBtn">继续复习</button>
          <button class="secondary-btn" id="startQuizBtn">开始随机 Quiz</button>
          <button class="secondary-btn" id="startMockBtn">进入模拟考试</button>
        </div>
      </div>
      <div class="stats-grid">
        <div class="stat-card"><strong>${courseTopics.length}</strong><span>课程主题</span></div>
        <div class="stat-card"><strong>${D.questions.length}</strong><span>模拟题与短答题</span></div>
        <div class="stat-card"><strong>${state.progress.reviewed.length}/${courseTopics.length}</strong><span>已完成主题</span></div>
        <div class="stat-card"><strong>${correctRate}%</strong><span>客观题正确率</span></div>
      </div>

      <div class="section-head">
        <div><h2>课程主题</h2><p>按周学习，完整保留讲解内容。</p></div>
        <button class="text-btn" id="allNotesBtn">查看全部 →</button>
      </div>
      <div class="topic-grid">
        ${courseTopics.map(s => `
          <article class="topic-card card">
            <div class="icon">${s.icon}</div>
            <h3>${s.title}</h3>
            <p>${s.summary}</p>
            <div class="card-foot">
              <div class="mini-progress"><i style="width:${state.progress.reviewed.includes(s.id)?'100%':state.progress.viewed.includes(s.id)?'45%':'0%'}"></i></div>
              <button class="text-btn open-topic" data-topic="${s.id}">学习 →</button>
            </div>
          </article>`).join('')}
      </div>

      <div class="section-head">
        <div><h2>复习路径</h2><p>根据剩余时间直接选择。</p></div>
      </div>
      <div class="plan-grid">
        <article class="plan-card card">
          <div class="tag">完整模式 · 5–7 DAYS</div>
          <h3>按周系统复习</h3>
          <ul><li>每天 2–3 个主题</li><li>完成对应 Quiz</li><li>最后一天做 Mock Exam</li></ul>
        </article>
        <article class="plan-card card">
          <div class="tag">冲刺模式 · 2 HOURS</div>
          <h3>理论 + 对比 + 场景</h3>
          <ul><li>U / D / VE / Care</li><li>核心概念对比</li><li>案例识别与模板</li></ul>
        </article>
        <article class="plan-card card">
          <div class="tag">考前模式 · 10 MIN</div>
          <h3>Final Memory List</h3>
          <ul><li>一句话记忆链</li><li>30 秒理论选择器</li><li>十个必背句</li></ul>
        </article>
      </div>`;
    $('#dashboardView').innerHTML = html;
    $('#continueBtn').onclick = () => openTopic(state.topic || courseTopics[0].id);
    $('#startQuizBtn').onclick = () => { setView('quiz'); setTimeout(() => startQuiz({count:10, topics:courseTopics.map(x=>x.id), types:['single','multiple']}),0); };
    $('#startMockBtn').onclick = () => setView('mock');
    $('#allNotesBtn').onclick = () => openTopic(courseTopics[0].id);
    $$('.open-topic').forEach(b => b.onclick = () => openTopic(b.dataset.topic));
  }

  function renderNotes() {
    const s = sectionMap[state.topic] || D.sections[0];
    const heads = subheads(s.content);
    const topicTerms = glossaryTermsIn(s.content);
    const reviewed = state.progress.reviewed.includes(s.id);
    $('#notesView').innerHTML = `
      <div class="notes-layout">
        <aside class="notes-index card">
          <strong>本页目录</strong>
          <button data-anchor="top" class="active">${s.icon} ${s.title}</button>
          ${heads.map(h => `<button data-anchor="${h.id}">${escapeHTML(h.text)}</button>`).join('')}
        </aside>
        <article class="note-panel card" id="top">
          <header class="note-header">
            <div class="eyebrow">${escapeHTML(s.english)}</div>
            <h1>${s.icon} ${escapeHTML(s.title)}</h1>
            <p>${escapeHTML(s.summary)}</p>
            <div class="language-legend"><span>English Keywords</span><b>+</b><span>中文快速讲解</span><b>+</b><span>首次出现附中文解释</span><b>+</b><span>点击术语查看详情</span></div>
            <div class="note-actions">
              <button class="primary-btn" id="markReviewed">${reviewed?'✓ 已完成':'标记为已复习'}</button>
              <button class="secondary-btn" id="topicQuizBtn">练习本主题</button>
              <button class="secondary-btn" id="glossaryBtn">名词解释 ${topicTerms.length}</button>
              <button class="secondary-btn" id="clearHighlightBtn" ${state.highlight?'':'style="display:none"'}>清除高亮</button>
            </div>
          </header>
          ${renderGlossaryPanel(s.content)}
          <div class="note-content">${renderNote(s.content, state.highlight)}</div>
        </article>
      </div>`;
    renderTopicNav();
    $('#markReviewed').onclick = () => {
      const a = state.progress.reviewed;
      if (a.includes(s.id)) state.progress.reviewed = a.filter(x=>x!==s.id);
      else a.push(s.id);
      saveProgress(); renderNotes(); toast(state.progress.reviewed.includes(s.id)?'已标记为完成':'已取消完成标记');
    };
    $('#topicQuizBtn').onclick = () => { setView('quiz'); setTimeout(() => startQuiz({count:10, topics:[s.id], types:['single','multiple','short']}),0); };
    $('#glossaryBtn').onclick = () => {
      const panel = $('#topicGlossary');
      if (panel) {
        panel.open = true;
        panel.scrollIntoView({behavior:'smooth', block:'start'});
      }
    };
    $('#clearHighlightBtn').onclick = () => { state.highlight=''; renderNotes(); };
    $$('.notes-index button').forEach(b => b.onclick = () => {
      const t = b.dataset.anchor === 'top' ? $('#top') : document.getElementById(b.dataset.anchor);
      t?.scrollIntoView({behavior:'smooth', block:'start'});
    });
    bindGlossaryEvents($('#notesView'));
  }

  function topicCheckboxes() {
    return courseTopics.map(s => `<label class="check-chip"><input type="checkbox" value="${s.id}" checked> ${s.icon} ${s.title}</label>`).join('');
  }

  function renderQuizSetup() {
    state.quiz = null;
    $('#quizView').innerHTML = `
      <div class="view-title"><h1>分主题 Quiz</h1><p>即时反馈、答案讲解、错题记录和对应复习笔记跳转。</p></div>
      <div class="setup-card card">
        <div class="form-grid">
          <div class="field"><label>题目数量</label>
            <select id="quizCount"><option value="10">10 题</option><option value="20">20 题</option><option value="40">40 题</option><option value="999">全部可用题目</option></select>
          </div>
          <div class="field"><label>难度</label>
            <select id="quizDifficulty"><option value="all">全部</option><option value="基础">基础</option><option value="应用">应用</option><option value="综合">综合</option></select>
          </div>
        </div>
        <div class="field" style="margin-top:16px"><label>题型</label>
          <div class="topic-checks" id="typeChecks">
            <label class="check-chip"><input type="checkbox" value="single" checked> 单选 / 判断</label>
            <label class="check-chip"><input type="checkbox" value="multiple" checked> 多选</label>
            <label class="check-chip"><input type="checkbox" value="short" checked> 短答题</label>
          </div>
        </div>
        <div class="field" style="margin-top:16px"><label>选择主题</label>
          <div style="display:flex;gap:8px;margin-bottom:8px"><button class="text-btn" id="selectAllTopics">全选</button><button class="text-btn" id="clearTopics">清空</button></div>
          <div class="topic-checks" id="quizTopicChecks">${topicCheckboxes()}</div>
        </div>
        <button class="primary-btn" id="buildQuizBtn" style="margin-top:20px">生成练习</button>
      </div>`;
    $('#selectAllTopics').onclick = () => $$('#quizTopicChecks input').forEach(x=>x.checked=true);
    $('#clearTopics').onclick = () => $$('#quizTopicChecks input').forEach(x=>x.checked=false);
    $('#buildQuizBtn').onclick = () => {
      const topics = $$('#quizTopicChecks input:checked').map(x=>x.value);
      const types = $$('#typeChecks input:checked').map(x=>x.value);
      if (!topics.length || !types.length) return toast('至少选择一个主题和一种题型');
      startQuiz({
        count:+$('#quizCount').value,
        topics, types,
        difficulty:$('#quizDifficulty').value
      });
    };
  }

  function shuffled(arr) {
    return [...arr].sort(() => Math.random() - .5);
  }

  function startQuiz(opts) {
    let pool = D.questions.filter(q => opts.topics.includes(q.topic) && opts.types.includes(q.type));
    if (opts.difficulty && opts.difficulty !== 'all') pool = pool.filter(q => q.difficulty === opts.difficulty);
    if (!pool.length) { toast('所选条件没有可用题目'); return; }
    state.quiz = {
      items: shuffled(pool).slice(0, Math.min(opts.count, pool.length)),
      index: 0, answers:{}, checked:{}, score:0
    };
    renderQuizQuestion();
  }

  function optionInput(q, i, selected) {
    const type = q.type === 'multiple' ? 'checkbox' : 'radio';
    return `<label class="option ${selected?'selected':''}" data-i="${i}">
      <input type="${type}" name="answer" value="${i}" ${selected?'checked':''}>
      <span>${escapeHTML(q.options[i])}</span>
    </label>`;
  }

  function renderQuizQuestion() {
    const z = state.quiz;
    if (!z) return renderQuizSetup();
    if (z.index >= z.items.length) return renderQuizResult();
    const q = z.items[z.index];
    const ans = z.answers[q.id] || [];
    const isChecked = z.checked[q.id];
    const section = sectionMap[q.topic];
    $('#quizView').innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-top">
          <div class="quiz-progress"><i style="width:${z.index/z.items.length*100}%"></i></div>
          <strong>${z.index+1} / ${z.items.length}</strong>
        </div>
        <article class="question-card card">
          <div class="question-meta">
            <span class="badge primary">${q.type==='multiple'?'多选':q.type==='short'?'短答':'单选'}</span>
            <span class="badge">${q.difficulty}</span>
            <span>${section?.icon || ''} ${section?.title || q.topic}</span>
          </div>
          <h2>${escapeHTML(q.question)}</h2>
          ${q.type === 'short'
            ? `<textarea id="shortAnswer" class="short-box" placeholder="先写自己的答案，再查看参考答案…">${escapeHTML(z.answers[q.id]?.text || '')}</textarea>`
            : `<div class="options">${q.options.map((_,i)=>optionInput(q,i,ans.includes(i))).join('')}</div>`
          }
          ${isChecked ? feedbackHTML(q, ans) : ''}
          <div class="quiz-actions">
            <button class="secondary-btn" id="quitQuiz">退出</button>
            <div>
              ${!isChecked ? `<button class="primary-btn" id="checkAnswer">${q.type==='short'?'查看参考答案':'提交答案'}</button>` : ''}
              ${isChecked ? `<button class="primary-btn" id="nextQuestion">${z.index===z.items.length-1?'查看结果':'下一题'}</button>` : ''}
            </div>
          </div>
        </article>
      </div>`;
    if (q.type !== 'short' && !isChecked) {
      $$('.option').forEach(o => o.onclick = e => {
        const i = +o.dataset.i;
        let a = z.answers[q.id] || [];
        if (q.type === 'multiple') a = a.includes(i) ? a.filter(x=>x!==i) : [...a,i];
        else a = [i];
        z.answers[q.id] = a;
        renderQuizQuestion();
      });
    }
    $('#quitQuiz').onclick = renderQuizSetup;
    $('#checkAnswer')?.addEventListener('click', () => {
      if (q.type === 'short') {
        z.answers[q.id] = {text:$('#shortAnswer').value};
        z.checked[q.id] = true;
      } else {
        const a = z.answers[q.id] || [];
        if (!a.length) return toast('请选择答案');
        z.checked[q.id] = true;
        const good = exact(a, q.answer);
        state.progress.attempted++;
        if (good) { z.score++; state.progress.correct++; }
        else addWrong(q.id);
        saveProgress();
      }
      renderQuizQuestion();
    });
    $('#nextQuestion')?.addEventListener('click', () => { z.index++; renderQuizQuestion(); });
    $('.review-link button')?.addEventListener('click', () => openTopic(q.topic,q.keyword));
  }

  function exact(a,b) {
    return a.length===b.length && [...a].sort().every((x,i)=>x===[...b].sort()[i]);
  }

  function addWrong(id) {
    if (!state.progress.wrong.includes(id)) state.progress.wrong.push(id);
  }

  function feedbackHTML(q, ans) {
    if (q.type === 'short') {
      return `<div class="feedback">
        <h4>参考答案</h4><p>${escapeHTML(q.modelAnswer)}</p>
        <strong>自评得分点</strong><ul>${q.points.map(x=>`<li>${escapeHTML(x)}</li>`).join('')}</ul>
        <div class="review-link"><button class="text-btn">去复习：${escapeHTML(q.keyword)} →</button></div>
      </div>`;
    }
    const good = exact(ans,q.answer);
    return `<div class="feedback ${good?'good':'bad'}">
      <h4>${good?'✓ 回答正确':'✕ 回答错误'}</h4>
      <p><strong>正确答案：</strong>${q.answer.map(i=>escapeHTML(q.options[i])).join('；')}</p>
      <p>${escapeHTML(q.explanation)}</p>
      <div class="review-link"><button class="text-btn">去复习：${escapeHTML(q.keyword)} →</button></div>
    </div>`;
  }

  function renderQuizResult() {
    const z = state.quiz;
    const objective = z.items.filter(q=>q.type!=='short').length;
    const rate = objective ? Math.round(z.score/objective*100) : 0;
    const wrong = z.items.filter(q => q.type!=='short' && !exact(z.answers[q.id]||[],q.answer));
    $('#quizView').innerHTML = `
      <div class="quiz-shell">
        <div class="result-hero card">
          <div class="result-score">${rate}%</div>
          <h1>练习完成</h1>
          <p>客观题 ${z.score} / ${objective}。短答题请依据得分点自评。</p>
          <div class="result-grid">
            <div><strong>${z.items.length}</strong><br><span>总题数</span></div>
            <div><strong>${wrong.length}</strong><br><span>需复习客观题</span></div>
            <div><strong>${z.items.filter(q=>q.type==='short').length}</strong><br><span>短答题</span></div>
          </div>
          <div style="margin-top:20px;display:flex;justify-content:center;gap:10px">
            <button class="primary-btn" id="retryQuiz">再练一次</button>
            <button class="secondary-btn" id="reviewWrong">查看错题本</button>
          </div>
        </div>
        ${wrong.length ? `<div class="section-head"><div><h2>建议复习</h2><p>按错题回到对应笔记。</p></div></div>
        <div class="review-list">${wrong.map(q=>`
          <div class="review-item card"><h4>${escapeHTML(q.question)}</h4><p>${escapeHTML(q.explanation)}</p>
          <button class="text-btn result-review" data-topic="${q.topic}" data-key="${escapeHTML(q.keyword)}">复习 ${escapeHTML(q.keyword)} →</button></div>`).join('')}</div>`:''}
      </div>`;
    $('#retryQuiz').onclick = renderQuizSetup;
    $('#reviewWrong').onclick = () => setView('wrongbook');
    $$('.result-review').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic,b.dataset.key));
  }

  function renderMockSetup() {
    if (state.mock?.active) return renderMockQuestion();
    $('#mockView').innerHTML = `
      <div class="view-title"><h1>120 分钟模拟考试</h1><p>按照正式考试风格：单选、多选与短答。提交前不显示答案。</p></div>
      <div class="setup-card card">
        <h2>考试结构</h2>
        <ul>
          <li>30 道客观题：单选、判断和 Select all that apply</li>
          <li>5 道短答题：依据得分点自评</li>
          <li>限时 120 分钟</li>
          <li>提交后显示成绩、答案、解析和复习笔记入口</li>
        </ul>
        <div class="definition"><strong>多选题提醒：</strong>正确答案可能有任意数量。必须逐项判断。</div>
        <button class="primary-btn" id="beginMock">开始模拟考试</button>
      </div>`;
    $('#beginMock').onclick = beginMock;
  }

  function beginMock() {
    const objectives = shuffled(D.questions.filter(q=>q.type!=='short')).slice(0,30);
    const shorts = shuffled(D.questions.filter(q=>q.type==='short')).slice(0,5);
    state.mock = {
      active:true, items:shuffled([...objectives,...shorts]), index:0,
      answers:{}, remaining:120*60, timer:null
    };
    state.mock.timer = setInterval(() => {
      state.mock.remaining--;
      const el=$('#mockTimer'); if(el) el.textContent=formatTime(state.mock.remaining);
      if(state.mock.remaining<=0){ clearInterval(state.mock.timer); submitMock(); }
    },1000);
    renderMockQuestion();
  }

  function formatTime(sec) {
    const h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60), s=sec%60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }

  function renderMockQuestion() {
    const m=state.mock;
    if(!m?.active) return renderMockSetup();
    const q=m.items[m.index], ans=m.answers[q.id]||[];
    $('#mockView').innerHTML=`
      <div class="quiz-shell">
        <div class="quiz-top">
          <div class="quiz-progress"><i style="width:${(m.index+1)/m.items.length*100}%"></i></div>
          <strong>${m.index+1}/${m.items.length}</strong>
          <div class="timer" id="mockTimer">${formatTime(m.remaining)}</div>
        </div>
        <article class="question-card card">
          <div class="question-meta"><span class="badge primary">${q.type==='multiple'?'多选':q.type==='short'?'短答':'单选'}</span><span>${sectionMap[q.topic]?.title}</span></div>
          <h2>${escapeHTML(q.question)}</h2>
          ${q.type==='short'
            ? `<textarea id="mockShort" class="short-box" placeholder="在此输入答案…">${escapeHTML(m.answers[q.id]?.text||'')}</textarea>`
            : `<div class="options">${q.options.map((_,i)=>optionInput(q,i,ans.includes(i))).join('')}</div>`}
          <div class="quiz-actions">
            <button class="secondary-btn" id="mockPrev" ${m.index===0?'disabled':''}>上一题</button>
            <div><button class="secondary-btn" id="mockNext">${m.index===m.items.length-1?'回到第一题':'下一题'}</button>
            <button class="primary-btn" id="submitMock">提交试卷</button></div>
          </div>
        </article>
      </div>`;
    if(q.type!=='short'){
      $$('.option').forEach(o=>o.onclick=()=>{
        const i=+o.dataset.i; let a=m.answers[q.id]||[];
        if(q.type==='multiple') a=a.includes(i)?a.filter(x=>x!==i):[...a,i]; else a=[i];
        m.answers[q.id]=a; renderMockQuestion();
      });
    }
    const saveShort=()=>{if(q.type==='short')m.answers[q.id]={text:$('#mockShort').value};};
    $('#mockPrev').onclick=()=>{saveShort();m.index=Math.max(0,m.index-1);renderMockQuestion();};
    $('#mockNext').onclick=()=>{saveShort();m.index=m.index===m.items.length-1?0:m.index+1;renderMockQuestion();};
    $('#submitMock').onclick=()=>{saveShort(); if(confirm('确认提交模拟考试？')) submitMock();};
  }

  function submitMock(){
    const m=state.mock;if(!m)return;
    clearInterval(m.timer);
    const obj=m.items.filter(q=>q.type!=='short');
    const score=obj.filter(q=>exact(m.answers[q.id]||[],q.answer)).length;
    obj.forEach(q=>{state.progress.attempted++;if(exact(m.answers[q.id]||[],q.answer))state.progress.correct++;else addWrong(q.id);});
    saveProgress();
    m.active=false;
    const rate=Math.round(score/obj.length*100);
    $('#mockView').innerHTML=`
      <div class="result-hero card">
        <div class="result-score">${rate}%</div><h1>模拟考试已提交</h1>
        <p>客观题 ${score}/${obj.length}。短答题请根据参考答案和得分点自评。</p>
        <button class="primary-btn" id="newMock" style="margin-top:14px">重新生成试卷</button>
      </div>
      <div class="section-head"><div><h2>逐题复盘</h2><p>答案、解释与复习入口。</p></div></div>
      <div class="review-list">${m.items.map((q,i)=>{
        const a=m.answers[q.id]||[];
        const good=q.type==='short'?null:exact(a,q.answer);
        return `<div class="review-item card">
          <div class="question-meta"><span class="badge">${i+1}</span><span class="badge ${good===true?'primary':''}">${q.type==='short'?'短答':good?'正确':'错误'}</span><span>${sectionMap[q.topic]?.title}</span></div>
          <h4>${escapeHTML(q.question)}</h4>
          ${q.type==='short'
            ? `<p><strong>你的答案：</strong>${escapeHTML(a.text||'未作答')}</p><p><strong>参考答案：</strong>${escapeHTML(q.modelAnswer)}</p><ul>${q.points.map(x=>`<li>${escapeHTML(x)}</li>`).join('')}</ul>`
            : `<p><strong>你的答案：</strong>${a.length?a.map(x=>escapeHTML(q.options[x])).join('；'):'未作答'}</p><p><strong>正确答案：</strong>${q.answer.map(x=>escapeHTML(q.options[x])).join('；')}</p><p>${escapeHTML(q.explanation)}</p>`}
          <button class="text-btn mock-review" data-topic="${q.topic}" data-key="${escapeHTML(q.keyword)}">复习 ${escapeHTML(q.keyword)} →</button>
        </div>`;
      }).join('')}</div>`;
    $('#newMock').onclick=()=>{state.mock=null;renderMockSetup();};
    $$('.mock-review').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic,b.dataset.key));
  }

  function renderFlashcards(){
    const cards=D.flashcards;
    state.flashIndex=Math.max(0,Math.min(state.flashIndex,cards.length-1));
    const c=cards[state.flashIndex], s=sectionMap[c.topic];
    $('#flashcardsView').innerHTML=`
      <div class="view-title"><h1>核心概念闪卡</h1><p>点击卡片翻面。建议先口头解释，再查看定义。</p></div>
      <div class="flash-wrap">
        <div class="flash-card" id="flashCard">
          <div class="flash-inner">
            <div class="flash-face flash-front"><div class="mini">${s?.title||''} · ${state.flashIndex+1}/${cards.length}</div><h2>${escapeHTML(c.front)}</h2><span class="badge">点击查看定义</span></div>
            <div class="flash-face flash-back"><div class="mini">Definition</div><p>${escapeHTML(c.back)}</p><button class="text-btn" id="flashReview">打开对应笔记 →</button></div>
          </div>
        </div>
        <div class="flash-controls"><button class="secondary-btn" id="flashPrev">← 上一张</button><button class="primary-btn" id="flashShuffle">随机</button><button class="secondary-btn" id="flashNext">下一张 →</button></div>
      </div>`;
    $('#flashCard').onclick=e=>{if(!e.target.closest('#flashReview'))$('#flashCard').classList.toggle('flipped');};
    $('#flashReview').onclick=()=>openTopic(c.topic,c.front);
    $('#flashPrev').onclick=()=>{state.flashIndex=(state.flashIndex-1+cards.length)%cards.length;renderFlashcards();};
    $('#flashNext').onclick=()=>{state.flashIndex=(state.flashIndex+1)%cards.length;renderFlashcards();};
    $('#flashShuffle').onclick=()=>{state.flashIndex=Math.floor(Math.random()*cards.length);renderFlashcards();};
  }

  function renderWrongbook(){
    const wrongQs=state.progress.wrong.map(id=>D.questions.find(q=>q.id===id)).filter(Boolean);
    $('#wrongbookView').innerHTML=`
      <div class="view-title"><h1>错题本</h1><p>自动保存答错的客观题。复习后可移除。</p></div>
      ${wrongQs.length?`<div class="review-list">${wrongQs.map(q=>`
        <div class="review-item card">
          <div class="question-meta"><span class="badge">${sectionMap[q.topic]?.title}</span><span class="badge">${q.difficulty}</span></div>
          <h4>${escapeHTML(q.question)}</h4>
          <p><strong>正确答案：</strong>${q.answer.map(i=>escapeHTML(q.options[i])).join('；')}</p>
          <p>${escapeHTML(q.explanation)}</p>
          <button class="text-btn wrong-review" data-topic="${q.topic}" data-key="${escapeHTML(q.keyword)}">打开复习笔记 →</button>
          <button class="text-btn remove-wrong" data-id="${q.id}" style="color:var(--danger);margin-left:12px">已掌握，移除</button>
        </div>`).join('')}</div>`:`<div class="empty card"><h2>目前没有错题</h2><p>完成 Quiz 或 Mock Exam 后，错误题目会自动出现在这里。</p></div>`}`;
    $$('.wrong-review').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic,b.dataset.key));
    $$('.remove-wrong').forEach(b=>b.onclick=()=>{state.progress.wrong=state.progress.wrong.filter(x=>x!==b.dataset.id);saveProgress();renderWrongbook();});
  }

  function runSearch(query){
    const q=query.trim().toLowerCase();
    if(!q){setView('dashboard');return;}
    state.view='search';
    $$('.view').forEach(v=>v.classList.remove('active'));
    $('#searchView').classList.add('active');
    $$('.nav-btn').forEach(b=>b.classList.remove('active'));
    const results=[];
    D.sections.forEach(s=>{
      const hay=(s.title+' '+s.english+' '+s.summary+' '+s.content).toLowerCase();
      if(hay.includes(q)){
        const idx=hay.indexOf(q);
        const raw=(s.title+' '+s.summary+' '+s.content).replace(/\n/g,' ');
        const low=raw.toLowerCase(); const ri=low.indexOf(q);
        const snippet=raw.slice(Math.max(0,ri-90),Math.min(raw.length,ri+220));
        results.push({kind:'note',s,snippet});
      }
    });
    D.questions.forEach(x=>{
      const hay=(x.question+' '+(x.explanation||'')+' '+(x.modelAnswer||'')+' '+x.keyword).toLowerCase();
      if(hay.includes(q))results.push({kind:'question',x});
    });
    $('#searchView').innerHTML=`
      <div class="view-title"><h1>搜索结果</h1><p>“${escapeHTML(query)}” · ${results.length} 项</p></div>
      ${results.length?`<div class="search-results">${results.slice(0,80).map(r=>r.kind==='note'
        ? `<article class="search-item card"><div class="question-meta"><span>${r.s.icon}</span><span>${r.s.title}</span><span class="badge">笔记</span></div><h3>${r.s.english}</h3><p>…${escapeHTML(r.snippet)}…</p><button class="text-btn search-open" data-topic="${r.s.id}">打开并高亮 →</button></article>`
        : `<article class="search-item card"><div class="question-meta"><span class="badge">题目</span><span>${sectionMap[r.x.topic]?.title}</span></div><h3>${escapeHTML(r.x.question)}</h3><p>${escapeHTML(r.x.explanation||r.x.modelAnswer||'')}</p><button class="text-btn search-open" data-topic="${r.x.topic}">打开相关笔记 →</button></article>`
      ).join('')}</div>`:`<div class="empty card"><h2>没有找到匹配内容</h2><p>尝试英文术语、理论名称、案例名称或关键词。</p></div>`}`;
    $$('.search-open').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic,query));
  }

  // Global listeners
  $$('.nav-btn').forEach(b=>b.onclick=()=>setView(b.dataset.view));
  $('#menuToggle').onclick=()=>$('#sidebar').classList.toggle('open');
  $('#themeToggle').onclick=()=>{
    document.body.classList.toggle('dark');
    state.theme=document.body.classList.contains('dark')?'dark':'light';
    localStorage.setItem('aiethics-theme',state.theme);
    $('#themeToggle').textContent=state.theme==='dark'?'☀ 浅色模式':'☾ 深色模式';
  };
  $('#themeToggle').textContent=state.theme==='dark'?'☀ 浅色模式':'☾ 深色模式';
  $('#resetProgress').onclick=()=>{
    if(confirm('确认清除复习进度、错题和答题统计？')){
      state.progress={viewed:[],reviewed:[],attempted:0,correct:0,wrong:[]};
      saveProgress();renderDashboard();toast('进度已重置');
    }
  };
  $('#quickReviewBtn').onclick=()=>openTopic('final-memory');
  let searchTimer;
  $('#globalSearch').addEventListener('input',e=>{
    clearTimeout(searchTimer);
    searchTimer=setTimeout(()=>runSearch(e.target.value),220);
  });
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#globalSearch').focus();}
    if(e.key==='Escape'){
      $('#sidebar').classList.remove('open');
      closeGlossary();
    }
  });

  renderTopicNav();
  updateProgressUI();
  renderDashboard();
})();