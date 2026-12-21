import { shuffleList } from './sentences.js';

export function optionText(option) {
  if (option == null) return '';
  if (typeof option === 'string') return option;
  return String(option.text ?? option.label ?? option.value ?? '');
}

export function optionId(option, index = 0) {
  if (option && typeof option === 'object' && option.id) return String(option.id);
  return `opt-${index}`;
}

export function normalizeOptions(question) {
  return (question?.options || []).map((option, index) => ({
    id: optionId(option, index),
    text: optionText(option),
  }));
}

export function correctOptionId(question) {
  if (question?.correctId) return String(question.correctId);
  const options = normalizeOptions(question);
  const match = options.find((option) => option.text === question?.correct);
  return match?.id || options[0]?.id || '';
}

export function questionKey(question, index = 0) {
  return String(question?.id || `q-${index}`);
}

export function prepareQuestion(question, rng = Math.random, index = 0) {
  const options = shuffleList(normalizeOptions(question), rng);
  const correctId = correctOptionId(question);
  const correct = options.find((option) => option.id === correctId)?.text || question?.correct || '';
  return {
    ...question,
    id: questionKey(question, index),
    options,
    correctId,
    correct,
    explanation: question?.explanation || '',
    audioSamples: Array.isArray(question?.audioSamples) ? question.audioSamples : [],
  };
}

export function prepareQuiz(questions = [], { shuffleQuestions = false, rng = Math.random } = {}) {
  const source = shuffleQuestions ? shuffleList(questions, rng) : [...questions];
  return source.map((question, index) => prepareQuestion(question, rng, index));
}

export function isCorrectPick(question, picked) {
  if (!question || picked == null) return false;
  const value = String(picked);
  if (question.correctId && value === String(question.correctId)) return true;
  const options = normalizeOptions(question);
  const byId = options.find((option) => option.id === value);
  if (byId) return byId.id === correctOptionId(question);
  return optionText(picked) === String(question.correct || '');
}

export function scoreAnswers(questions = [], answers = []) {
  let score = 0;
  const misses = [];
  questions.forEach((question, index) => {
    const answer = Array.isArray(answers)
      ? answers[index]
      : answers?.[questionKey(question, index)];
    const picked = answer && typeof answer === 'object' ? (answer.id || answer.value || answer.text) : answer;
    if (isCorrectPick(question, picked)) score += 1;
    else misses.push(question);
  });
  return { score, total: questions.length, misses };
}

export function answersInOriginalOrder(originalQuestions = [], answersById = {}) {
  return originalQuestions.map((question, index) => {
    const key = questionKey(question, index);
    const picked = answersById[key];
    const options = normalizeOptions(question);
    const value = picked && typeof picked === 'object' ? (picked.id || picked.text || picked.value) : picked;
    const byId = options.find((option) => option.id === value);
    if (byId) return byId.text;
    return optionText(picked) || '';
  });
}

export function missedQuestionIds(questions = [], answersById = {}) {
  return questions
    .filter((question, index) => !isCorrectPick(question, answersById[questionKey(question, index)]))
    .map((question, index) => questionKey(question, index));
}

export function optionOrderSignature(questions = []) {
  return questions.map((question) => normalizeOptions(question).map((option) => option.id).join(',')).join('|');
}

export function correctIndexes(questions = []) {
  return questions.map((question) => {
    const options = normalizeOptions(question);
    return options.findIndex((option) => option.id === correctOptionId(question) || option.text === question.correct);
  });
}
