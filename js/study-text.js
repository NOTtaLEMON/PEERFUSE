/**
 * Works on plain text: reads the AI's quizzes, flashcards and practice questions, and brings
 * two versions of shared notes together. The AI varies its formatting, so the readers accept
 * common variations and leave out a question rather than guess its answer.
 */
(function () {
  const RULE = /^[-*_]{3,}$/;
  // "A) text", "(A) text", "- **A.** text", "A: text"
  const OPTION = /^(?:[-•*]\s+)?\**[(\[]?([A-D])\s*[).:\]]\**\s*(.+)$/i;
  // "Correct Answer: B", "Answer: (B) text", "The correct answer is option B"
  const ANSWER = /^[\s*_>-]*(?:the\s+)?(?:correct\s+)?(?:answer|option)[\s*_]*(?::|\bis\b)[\s*_]*(.*)$/i;
  const LETTER = /^(?:option\s+)?[($\[*\s]*([A-D])(?=[)$\]*\s]*$|\s*[).:\],]|\*|\$|\s+[-–]\s)/i;
  const EXPLANATION = /^[\s*_>]*Explanation[\s*_]*:?[\s*_]*/i;
  const DIFFICULTY = /^[\s*_]*(?:[[(]\s*(?:strength|weakness|easy|medium|hard)\b[^\])]*[\])]|(?:easy|medium|hard)[\s*_]*:)[\s*_:]*/i;

  // The same labels without brackets: in capitals ("EASY What is..."), or alone on their line
  const BARE_DIFFICULTY = /^[\s*_]*(?:STRENGTH|WEAKNESS|EASY|MEDIUM|HARD)(?=[\s*_]|$)[\s*_]*|^[\s*_]*(?:[Ee]asy|[Mm]edium|[Hh]ard)[\s*_]*$/;
  const withoutDifficulty = (line) => (DIFFICULTY.test(line) ? line.replace(DIFFICULTY, '') : line.replace(BARE_DIFFICULTY, ''));

  // Signs that the AI changed its mind halfway: its answer can't be trusted
  const SECOND_THOUGHTS = /\bwait[,.]\s|\bactually,|\brevised question|\bworking[\s*_]*:|\blet['’]?s (?:re-?\w+|check the question|change the|fix|swap|try|stick|go with)|\bI need to (?:ensure|fix|correct|re-?\w+)|\bmy mistake\b/i;
  const SECOND_ANSWER = /^[\s*_]*Correct Answer[\s*_]*:/i;
  /** An explanation that was cut off inside a formula would show up as raw LaTeX. */
  const cutOff = (text) => (text.match(/(?<!\\)\$/g) || []).length % 2 === 1 && text.slice(text.lastIndexOf('$')).includes('\\');

  const linesOf = (text) => String(text || '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !RULE.test(line));
  /** Remove a bold mark whose partner was cut off together with a label. */
  const tidy = (text) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    return (clean.match(/\*\*/g) || []).length % 2 ? clean.replace(/^\*\*\s*|\s*\*\*$/, '').trim() : clean;
  };

  /** Split "A) one B) two" into one option per line. */
  function splitOptions(line) {
    const first = line.match(OPTION);
    if (!first) return [line];
    const parts = [];
    let rest = line;
    for (let code = first[1].toUpperCase().charCodeAt(0) + 1; code <= 68; code += 1) {
      const letter = String.fromCharCode(code);
      const at = rest.search(new RegExp(`\\s\\**\\(?${letter}[).]\\**\\s`));
      if (at < 0) break;
      parts.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    return [...parts, rest];
  }

  function readQuestion(block) {
    const [heading, ...rest] = linesOf(block);
    const first = heading.replace(/^[\s*#_>]*(?:Question\s+|Q)?\d+[\s*_:.)-]*/i, '');
    const lines = [first, ...rest].map((line, i) => (i < 2 ? withoutDifficulty(line) : line)).filter(Boolean).flatMap(splitOptions);

    let question = [];
    let options = [];
    let answer = null;
    const explanation = [];
    lines.forEach((line) => {
      if (answer !== null && answer !== '') { explanation.push(line.replace(EXPLANATION, '')); return; }
      if (answer === '') { answer = line; return; } // the answer sits on the line below its label
      const given = options.length === 4 && line.match(ANSWER);
      if (given) { answer = given[1].trim(); return; }

      const option = line.match(OPTION);
      const letter = option ? option[1].toUpperCase() : '';
      if (letter === 'A') {
        // Whatever looked like options before was part of the question, such as labelled code
        question = [...question, ...options.map((o) => o.line)];
        options = [{ line, text: option[2] }];
      } else if (options.length && letter === 'ABCD'[options.length]) {
        options.push({ line, text: option[2] });
      } else if (options.length) {
        const last = options[options.length - 1];
        last.text += ` ${line}`;
        last.line += ` ${line}`;
      } else {
        question.push(line);
      }
    });

    const texts = options.map((o) => tidy(o.text));
    const letter = (answer || '').match(LETTER);
    const reason = tidy(explanation.join(' '));
    const unsure = SECOND_THOUGHTS.test(reason) || explanation.some((line) => SECOND_ANSWER.test(line));
    return {
      question: tidy(question.join(' ')),
      options: texts,
      correct: unsure ? -1 : letter ? 'ABCD'.indexOf(letter[1].toUpperCase()) : texts.indexOf(tidy(answer || '')),
      explanation: cutOff(reason) ? '' : reason
    };
  }

  /**
   * @param {string} content - AI answer containing "Question 1 [EASY] ..." blocks
   * @returns {Array<{question, options: string[], correct: number, explanation}>} Complete
   *   questions only: one without four options or a known answer can't be graded fairly
   */
  function parseQuiz(content) {
    const text = String(content || '');
    const heading = [/^[\s*#_>]*Question\s+\d+/im, /^[\s*#_>]*Q\d+\s*[.:)]/im, /^[\s*#_>]*\d+\s*[.)]\s/im].find((h) => h.test(text));
    if (!heading) return [];
    return text.split(new RegExp(`(?=${heading.source})`, 'im')).filter((block) => heading.test(block.split('\n').find((l) => l.trim()) || ''))
      .map(readQuestion).filter((q) => q.question && q.options.length === 4 && q.options.every(Boolean) && q.correct >= 0);
  }

  /** @returns {Array<{question, answer}>} Cards from "Q: ... A: ..." text */
  function parseFlashcards(content) {
    const cards = [];
    let part = '';
    linesOf(content).forEach((line) => {
      if (/^[\s*#_]*(?:flash)?card\s*\d+[\s*:_]*$/i.test(line)) return;
      const start = line.match(/^[\s*#_>-]*(?:\d+[.)][\s*_]*)?(Q|A|Question|Answer)\s*\d*[\s*_]*:[\s*_]*(.*)$/i);
      if (start) {
        part = start[1][0].toUpperCase() === 'Q' ? 'question' : 'answer';
        if (part === 'question') cards.push({ question: '', answer: '' });
      }
      if (cards.length && part) cards[cards.length - 1][part] += ` ${start ? start[2] : line}`;
    });
    return cards.map((card) => ({ question: tidy(card.question), answer: tidy(card.answer) }))
      .filter((card) => card.question && card.answer);
  }

  /** @returns {Array<{question, answer}>} Practice questions from "[EASY] ... Answer: ..." text */
  function parsePractice(content) {
    const cards = [];
    let part = '';
    linesOf(content).forEach((line) => {
      const unnumbered = line.replace(/^[\s*#_>]*(?:(?:Question\s+|Q)\d+[.):]*|\d+[.)])[\s*_]*/i, '');
      const answer = line.match(/^[\s*_]*Answer[\s*_]*:[\s*_]*(.*)$/i);
      if (DIFFICULTY.test(unnumbered) || BARE_DIFFICULTY.test(unnumbered)) {
        cards.push({ question: withoutDifficulty(unnumbered), answer: '' });
        part = 'question';
      } else if (cards.length) {
        if (answer) part = 'answer';
        cards[cards.length - 1][part] += ` ${answer ? answer[1] : line}`;
      }
    });
    return cards.map((card) => ({ question: tidy(card.question), answer: tidy(card.answer) }))
      .filter((card) => card.question && card.answer);
  }

  /** The lines of `base` that `text` replaced: base[from..to) became `lines`. */
  function change(base, text) {
    let from = 0;
    while (from < base.length && from < text.length && base[from] === text[from]) from += 1;
    let end = 0;
    while (end < base.length - from && end < text.length - from && base[base.length - 1 - end] === text[text.length - 1 - end]) end += 1;
    return { from, to: base.length - end, lines: text.slice(from, text.length - end) };
  }

  /**
   * Combine two edits of the same notes. If both changed the same lines, both versions of
   * those lines are kept: a repeated line is easy to tidy up, lost notes are not.
   */
  function mergeNotes(base, mine, theirs) {
    if (mine === theirs || theirs === base) return mine;
    if (mine === base) return theirs;
    const lines = base.split('\n');
    const [first, second] = [change(lines, theirs.split('\n')), change(lines, mine.split('\n'))].sort((a, b) => a.from - b.from);
    if (first.to <= second.from) {
      return [...lines.slice(0, first.from), ...first.lines, ...lines.slice(first.to, second.from), ...second.lines, ...lines.slice(second.to)].join('\n');
    }
    // Each side's version of the whole stretch that either of them touched
    const to = Math.max(first.to, second.to);
    const early = [...first.lines, ...lines.slice(first.to, to)];
    const late = [...lines.slice(first.from, second.from), ...second.lines, ...lines.slice(second.to, to)];
    return [...lines.slice(0, first.from), ...early, ...late, ...lines.slice(to)].join('\n');
  }

  window.StudyText = { parseQuiz, parseFlashcards, parsePractice, mergeNotes };
})();
