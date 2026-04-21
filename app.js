const state = {
  mode: 'high',
  score: 0,
  correct: 0,
  total: 0,
  streak: 0,
  bestStreak: 0,
  startTime: 0,
  answerTimes: [],
  currentQuestion: null,
  audioReady: false,
  pitchMistakes: {}
};

const el = {
  score: document.getElementById('score'),
  accuracy: document.getElementById('accuracy'),
  streak: document.getElementById('streak'),
  bestStreak: document.getElementById('bestStreak'),
  inlineResult: document.getElementById('inlineResult'),
  questionTitle: document.getElementById('questionTitle'),
  questionHint: document.getElementById('questionHint'),
  answerArea: document.getElementById('answerArea'),
  nextBtn: document.getElementById('nextBtn'),
  pitchSection: document.getElementById('pitchSection'),
  playA: document.getElementById('playA'),
  playB: document.getElementById('playB'),
  playPair: document.getElementById('playPair'),
  audioUnlockBtn: document.getElementById('audioUnlockBtn'),
  showResultsBtn: document.getElementById('showResultsBtn'),
  closeResultsBtn: document.getElementById('closeResultsBtn'),
  resultsModal: document.getElementById('resultsModal'),
  ringMeter: document.getElementById('ringMeter'),
  rankLabel: document.getElementById('rankLabel'),
  finalScoreLabel: document.getElementById('finalScoreLabel'),
  resultAccuracy: document.getElementById('resultAccuracy'),
  resultAvgTime: document.getElementById('resultAvgTime'),
  resultBestStreak: document.getElementById('resultBestStreak'),
  resultAnswered: document.getElementById('resultAnswered'),
  analysisText: document.getElementById('analysisText'),
  pitchModes: document.getElementById('pitchModes')
};

const pitchSynth = new Tone.PolySynth(Tone.Synth, {
  oscillator: { type: 'triangle' },
  envelope: { attack: 0.01, decay: 0.12, sustain: 0.15, release: 0.4 }
}).toDestination();

pitchSynth.volume.value = -8;

const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureAudio() {
  if (Tone.context.state !== 'running') await Tone.start();
  state.audioReady = true;
  el.audioUnlockBtn.textContent = '音声OK';
}

function updateStats() {
  el.score.textContent = state.score;
  el.accuracy.textContent = state.total ? `${Math.round((state.correct / state.total) * 100)}%` : '0%';
  el.streak.textContent = state.streak;
  el.bestStreak.textContent = state.bestStreak;
}

const noteNameFromMidi = (midi) => Tone.Frequency(midi, 'midi').toNote();
const playPitch = (midi, duration = '8n') => pitchSynth.triggerAttackRelease(noteNameFromMidi(midi), duration);

async function playPair() {
  const q = state.currentQuestion;
  if (!q || q.type !== 'pitch') return;
  await ensureAudio();
  playPitch(q.a);
  await sleep(520);
  playPitch(q.b);
}

function createAnswerButton(label, value, small = false) {
  const btn = document.createElement('button');
  btn.className = `choice-btn${small ? ' small' : ''}`;
  btn.textContent = label;
  btn.addEventListener('click', () => submitAnswer(value));
  return btn;
}

function setResultText(text, good) {
  el.inlineResult.textContent = text;
  el.inlineResult.style.color = good ? 'var(--good)' : 'var(--bad)';
}

function generatePitchQuestion() {
  el.pitchSection.classList.remove('hidden');
  el.answerArea.innerHTML = '';

  const base = rand(57, 69);
  let diff = 0;

  if (state.mode === 'high') {
    diff = rand(1, 5) * (Math.random() > 0.5 ? 1 : -1);
    el.questionTitle.textContent = 'A / B どっちが高い？';
    el.questionHint.textContent = 'AとBを聴いて、より高い方を答える';
    el.answerArea.append(
      createAnswerButton('Aが高い', 'A'),
      createAnswerButton('Bが高い', 'B')
    );
  } else if (state.mode === 'same') {
    diff = Math.random() < 0.36 ? 0 : rand(1, 5) * (Math.random() > 0.5 ? 1 : -1);
    el.questionTitle.textContent = 'A / B は同じ？';
    el.questionHint.textContent = '同じ音か、違う音かを答える';
    el.answerArea.append(
      createAnswerButton('同じ', 'same'),
      createAnswerButton('ちがう', 'diff')
    );
  } else {
    diff = rand(-7, 7);
    if (diff === 0) diff = 1;
    el.questionTitle.textContent = 'A→B は何半音差？';
    el.questionHint.textContent = '上ならプラス、下ならマイナス';

    let choices = [diff, diff + rand(1, 2), diff - rand(1, 2), diff + (Math.random() > 0.5 ? 3 : -3)]
      .filter((v, i, arr) => v >= -12 && v <= 12 && arr.indexOf(v) === i);

    while (choices.length < 4) {
      const c = rand(-12, 12);
      if (!choices.includes(c)) choices.push(c);
    }

    shuffle(choices.slice(0, 4)).forEach((n) => {
      el.answerArea.append(createAnswerButton(n > 0 ? `+${n}` : `${n}`, n, true));
    });
  }

  state.currentQuestion = {
    type: 'pitch',
    a: base,
    b: base + diff,
    diff,
    correct:
      state.mode === 'high'
        ? (diff > 0 ? 'B' : 'A')
        : state.mode === 'same'
          ? (diff === 0 ? 'same' : 'diff')
          : diff
  };

  state.startTime = performance.now();
}

function decorateAnswerButtons(userValue, correctValue) {
  const buttons = document.querySelectorAll('.choice-btn');

  buttons.forEach((btn) => {
    const text = btn.textContent.trim();
    const btnValue =
      text.startsWith('+') || /^-?\d+$/.test(text)
        ? Number(text)
        : text.includes('A')
          ? 'A'
          : text.includes('B')
            ? 'B'
            : text.includes('同')
              ? 'same'
              : 'diff';

    if (btnValue === correctValue) btn.classList.add('correct');
    if (btnValue === userValue && userValue !== correctValue) btn.classList.add('wrong');
    btn.disabled = true;
  });
}

function registerMistake(q) {
  const key = Math.abs(q.diff);
  state.pitchMistakes[key] = (state.pitchMistakes[key] || 0) + 1;
}

function submitAnswer(userValue) {
  const q = state.currentQuestion;
  if (!q) return;

  const elapsed = (performance.now() - state.startTime) / 1000;
  state.answerTimes.push(elapsed);
  state.total += 1;

  const isCorrect = userValue === q.correct;

  if (isCorrect) {
    state.correct += 1;
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.score += Math.max(8, Math.round(12 + state.streak * 1.4 - elapsed));
    setResultText('CORRECT', true);
  } else {
    state.streak = 0;
    setResultText('MISS', false);
    registerMistake(q);
  }

  decorateAnswerButtons(userValue, q.correct);
  updateStats();
}

function openResults() {
  const accuracy = state.total ? Math.round((state.correct / state.total) * 100) : 0;
  const avgTime = state.answerTimes.length
    ? (state.answerTimes.reduce((a, b) => a + b, 0) / state.answerTimes.length)
    : 0;

  const finalScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(accuracy * 0.7 + Math.min(state.bestStreak * 4, 20) + Math.max(0, 10 - avgTime * 2))
    )
  );

  let rank = 'C';
  if (finalScore >= 95) rank = 'SSS';
  else if (finalScore >= 90) rank = 'SS';
  else if (finalScore >= 85) rank = 'S';
  else if (finalScore >= 75) rank = 'A';
  else if (finalScore >= 65) rank = 'B';

  el.rankLabel.textContent = rank;
  el.finalScoreLabel.textContent = `${finalScore} pts`;
  el.resultAccuracy.textContent = `${accuracy}%`;
  el.resultAvgTime.textContent = `${avgTime.toFixed(1)}s`;
  el.resultBestStreak.textContent = state.bestStreak;
  el.resultAnswered.textContent = state.total;
  el.ringMeter.style.strokeDashoffset = `${301.59 * (1 - finalScore / 100)}`;

  let analysis = 'まだデータが少ないよ。';
  if (state.total >= 3) {
    const worstPitch = Object.entries(state.pitchMistakes).sort((a, b) => b[1] - a[1])[0];
    if (worstPitch && worstPitch[1] > 0) {
      analysis = `${worstPitch[0]}半音差の判定で崩れやすい。近い距離を重点的に回すと伸びる。`;
    }
  }

  el.analysisText.textContent = analysis;
  el.resultsModal.classList.remove('hidden');
}

function closeResults() {
  el.resultsModal.classList.add('hidden');
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#pitchModes .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  generatePitchQuestion();
}

el.audioUnlockBtn.addEventListener('click', ensureAudio);
el.playA.addEventListener('click', async () => {
  await ensureAudio();
  playPitch(state.currentQuestion?.a ?? 60);
});
el.playB.addEventListener('click', async () => {
  await ensureAudio();
  playPitch(state.currentQuestion?.b ?? 64);
});
el.playPair.addEventListener('click', playPair);
el.nextBtn.addEventListener('click', generatePitchQuestion);
el.showResultsBtn.addEventListener('click', openResults);
el.closeResultsBtn.addEventListener('click', closeResults);
el.resultsModal.addEventListener('click', (e) => {
  if (e.target === el.resultsModal) closeResults();
});
document.querySelectorAll('#pitchModes .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
});

updateStats();
generatePitchQuestion();
