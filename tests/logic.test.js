/** Subject list, matching and AI text parsing. Run: node --test tests/logic.test.js */
const test = require('node:test');
const assert = require('node:assert');
global.window = {};
require('../js/catalog.js');
require('../js/study-text.js');
require('../js/matching.js');
const { Catalog, StudyText, Matching } = window;

const student = (over) => ({
  uid: 'a', name: 'A', strengths: ['calculus'], weaknesses: ['data structures'],
  availability: '6PM-10PM', timeZone: 'UTC+05:30 (India)', ...over
});
const helper = (over) => student({ uid: 'b', name: 'B', strengths: ['data structures'], weaknesses: ['thermodynamics'], ...over });

test('different spellings lead to one subject', () => {
  assert.equal(Catalog.resolve(' DBMS '), 'database-systems');
  assert.deepEqual(Catalog.resolveAll(['OS', 'operating systems', 'knitting']), ['operating-systems']);
});
test('no name belongs to two subjects', () => {
  const subjects = Catalog.domains.flatMap((d) => d.subjects);
  assert.equal(new Set(subjects.map((s) => s.id)).size, subjects.length);
  subjects.forEach((s) => assert.equal(Catalog.resolve(s.label), s.id));
});
test('students who share a name can match, but nobody matches themselves', () => {
  assert.equal(Matching.findBestMatch(student(), [helper({ name: 'A' })]).length, 1);
  assert.equal(Matching.findBestMatch(student(), [helper({ uid: 'a', name: 'Renamed' })]), null);
});
test('time zones wrap around the clock', () => {
  const reasons = Matching.getScoreBreakdown(student({ timeZone: 'UTC+09:00' }), helper({ timeZone: 'UTC-08:00' })).reasons;
  assert.ok(!reasons.some((r) => r.includes('Incompatible')));
});
test('the similar-level bonus applies when both found the subject hard', () => {
  const level = { levels: { 'data-structures': 30 } };
  const plain = Matching.calculateMatchScore(student(), helper());
  assert.equal(Matching.calculateMatchScore(student(level), helper(level)), plain + 8);
});
test('blank optional preferences do not lower the match', () => {
  const result = Matching.getScoreBreakdown(student(), helper());
  assert.equal(result.maxScore, 140);
  assert.equal(result.total, 100);
});
test('quiz answers are read, and unusable questions are dropped', () => {
  const quiz = StudyText.parseQuiz(`Here is your quiz:

**Question 1 [EASY]**
What is f(x) when $x=2$?
A) 1
B) 2
C) 3
D) 4
Correct Answer: B
Explanation: Put (2) in.

Question 2 [HARD] Which is stable?
A. One
B. Two
C. Three
D. Four
**Correct Answer:** D

Question 3 [HARD]
No answer given
A) 1
B) 2
C) 3
D) 4`);
  assert.equal(quiz.length, 2);
  assert.equal(quiz[0].question, 'What is f(x) when $x=2$?');
  assert.deepEqual([quiz[0].correct, quiz[0].explanation, quiz[1].question, quiz[1].correct],
    [1, 'Put (2) in.', 'Which is stable?', 3]);
});
const quizOf = (options, end, heading = 'Question 1') => StudyText.parseQuiz(`${heading} [EASY]\nWhat is $x$?\n${options}\n${end}`);
const FOUR = 'A) one\nB) two\nC) three\nD) four';

test('text after the answer never changes the answer or the options', () => {
  const [q] = quizOf(FOUR, 'Correct Answer: B\nExplanation: $x$ is two.\nAnswer A is wrong because it is one.\nA) is wrong too.');
  assert.equal(q.correct, 1);
  assert.deepEqual(q.options, ['one', 'two', 'three', 'four']);
  assert.equal(q.explanation, '$x$ is two. Answer A is wrong because it is one. A) is wrong too.');
});
test('common quiz formats are read alike', () => {
  const ends = ['Correct Answer: C', '**Answer:** (C)', 'Correct Answer: Option C', 'The correct answer is C.', '**Correct Answer: C) three**', 'Correct Answer:\nC', 'Answer: $C$', 'Correct answer: three'];
  const lists = [FOUR, FOUR.replace(/^/gm, '- '), '(A) one\n(B) two\n(C) three\n(D) four', '**A) one**\n**B) two**\n**C) three**\n**D) four**', 'A) one B) two\nC) three D) four', FOUR.toLowerCase()];
  for (const list of lists) {
    for (const end of ends) {
      const [q] = quizOf(list, end);
      assert.ok(q, `${list} / ${end}`);
      assert.deepEqual([q.question, q.options, q.correct], ['What is $x$?', ['one', 'two', 'three', 'four'], 2], `${list} / ${end}`);
    }
  }
  for (const heading of ['1.', 'Q1.', '### Question 1:', '**Question 1**']) assert.equal(quizOf(FOUR, 'Answer: A', heading)[0].correct, 0, heading);
});
test('an answer that is not a clear letter is left out, not guessed', () => {
  assert.equal(quizOf(FOUR, 'Correct Answer: A two-pass scan').length, 0);
});
test('labelled code stays in the question', () => {
  const [q] = StudyText.parseQuiz(`Question 1 [HARD]\nWhat does this do?\nA: MOV R1\nJMP A\n${FOUR}\nAnswer: D`);
  assert.equal(q.question, 'What does this do? A: MOV R1 JMP A');
  assert.equal(q.correct, 3);
});
test('notes from both buddies are kept', () => {
  const merge = StudyText.mergeNotes;
  assert.equal(merge('', 'mine', 'theirs'), 'theirs\nmine');
  assert.equal(merge('a\nb\nc', 'A\nb\nc', 'a\nb\nC'), 'A\nb\nC');
  assert.equal(merge('a', 'a\nmine', 'a\ntheirs'), 'a\ntheirs\nmine');
  assert.equal(merge('a\nb', 'a\nb', 'a'), 'a');
  assert.equal(merge('a\nb', 'a2\nb', 'a\nb\nc'), 'a2\nb\nc');
  for (const [mine, theirs] of [['x\nb\nc', 'a\ny'], ['', 'a\nb\nc new'], ['a\nx y\nc', 'a\nz\nc']]) {
    const result = merge('a\nb\nc', mine, theirs);
    [mine, theirs].flatMap((t) => t.split('\n')).forEach((line) => assert.ok(result.split('\n').includes(line) || ['', 'a', 'b', 'c'].includes(line), `${line} in ${result}`));
  }
});
test('a badly stored profile does not break the search', () => {
  assert.equal(Matching.findBestMatch(student(), [helper(), helper({ uid: 'c', timeZone: 5 })]).length, 2);
});
test('practice questions are split from their answers', () => {
  assert.deepEqual(StudyText.parsePractice('[EASY] Find $\\frac{x}{2}$\nAnswer: -6\n\n**[HARD]** Why?\n**Answer:** $\\sin x$'),
    [{ question: 'Find $\\frac{x}{2}$', answer: '-6' }, { question: 'Why?', answer: '$\\sin x$' }]);
  assert.equal(StudyText.parsePractice('1. [EASY] What?\nAnswer: That\n\n2. [HARD] How?\nAnswer: So').length, 2);
});
test('flashcards are read', () => {
  assert.deepEqual(StudyText.parseFlashcards('**Q:** What is a stack?\n**A:** Last in,\nfirst out.\n\nQ: B?\nA: C'),
    [{ question: 'What is a stack?', answer: 'Last in, first out.' }, { question: 'B?', answer: 'C' }]);
});

test('difficulty labels never show up in a question', () => {
  const read = (heading) => StudyText.parseQuiz(`${heading}\nA) 1\nB) 2\nC) 3\nD) 4\nCorrect Answer: B`)[0]?.question;
  ['Question 1 EASY\nWhat is $x$?', 'Question 1 EASY What is $x$?', '**Question 1 HARD**\nWhat is $x$?', 'Question 1: Medium\nWhat is $x$?',
    'Question 1\nEASY\nWhat is $x$?', 'Question 1 [EASY]\nWhat is $x$?'].forEach((heading) => assert.equal(read(heading), 'What is $x$?', heading));
  // The same words are kept when they belong to the question
  assert.equal(read('Question 1 [EASY]\nHard disks store data how?'), 'Hard disks store data how?');
  assert.equal(StudyText.parsePractice('EASY What?\nAnswer: That\n\nHARD How?\nAnswer: So').length, 2);
});

test('questions the AI was unsure about are left out, and cut-off explanations are hidden', () => {
  const quiz = (explanation) => StudyText.parseQuiz(`Question 1 EASY\nWhat?\nA) 1\nB) 2\nC) 3\nD) 4\nCorrect Answer: B\nExplanation: ${explanation}`);
  assert.equal(quiz("It is 1, wait, let's re-evaluate.").length, 0);
  assert.equal(quiz('First try.\nCorrect Answer: C\nExplanation: Second try.').length, 0);
  assert.equal(quiz("Actually, let's use a clearer calculation. Revised Question 2: what is 1 + 1?").length, 0);
  ['The process must wait until the lock is free.', 'The other thread has to wait.', "Let's use $u = x^2$."].forEach((text) => assert.equal(quiz(text).length, 1, text));
  assert.equal(quiz('The correct answer is B because $x = 2$.')[0].explanation, 'The correct answer is B because $x = 2$.');
  assert.equal(quiz('Use $\\lim_{n} \\left| \\frac{x^{n+1')[0].explanation, '');
  assert.equal(quiz('It costs $500 a month.')[0].explanation, 'It costs $500 a month.');
});
