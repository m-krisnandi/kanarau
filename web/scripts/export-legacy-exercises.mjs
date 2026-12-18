import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = path.resolve(webRoot, '..');
const outputArgument = process.argv[2];
const outputDirectory = path.resolve(repositoryRoot, outputArgument || 'tools/curriculum/exercise/legacy-fixtures');
const languages = ['id', 'en', 'my'];
const generatedFiles = new Set();
const audioEntries = [];
const sourceWarnings = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function clean(value) {
  return String(value ?? '').trim();
}

function localized(factory) {
  const value = Object.fromEntries(languages.map((language) => [language, clean(factory(language))]));
  assert(languages.every((language) => value[language]), `Incomplete localized text: ${JSON.stringify(value)}`);
  return value;
}

function lines(...values) {
  return values.filter((value) => clean(value)).join('\n\n');
}

function legacyProvenance(sourceFile, formatReference) {
  return {
    authorship: 'Existing Kanarau static legacy content; authorship and review history were not verified by this mechanical export.',
    formatReferences: [formatReference],
    contentSources: [{
      name: sourceFile,
      type: 'LEGACY',
      license: 'UNVERIFIED',
      notes: 'Mechanical conversion preserves legacy material without a new authorship, rights, or expert/native-review claim.',
    }],
    publicationRights: 'PENDING',
    notes: 'Import as LEGACY/UNREVIEWED draft only. Raw practice points are not an official JLPT score or pass prediction.',
  };
}

function baseModule({ moduleKey, level, skill, sectionCode, title, instructions, questions, stimuli = [], provenance, timeLimitSeconds = null }) {
  return {
    formatVersion: 'kanarau.exercise.v1',
    moduleKey,
    trackCode: 'JA',
    examFamily: 'JLPT',
    levelCode: level,
    skill,
    sectionCode,
    kind: 'PRACTICE',
    content: {
      title,
      instructions,
      timeLimitSeconds,
      origin: 'LEGACY',
      originalityDeclaration: 'Mechanical conversion of existing legacy material; no new originality or review claim.',
      provenance,
      stimuli,
      questions,
      childRevisionIds: [],
    },
  };
}

function choiceOptions(choices) {
  assert(Array.isArray(choices) && choices.length >= 2, 'A choice question requires at least two options');
  const normalized = choices.map(clean);
  assert(normalized.every(Boolean), 'Choice options must be nonblank');
  assert(new Set(normalized).size === normalized.length, `Duplicate choice options: ${normalized.join(' / ')}`);
  return normalized.map((text, index) => ({
    key: String.fromCharCode(65 + index),
    text: { target: text },
    position: index + 1,
  }));
}

function choiceAnswer(correctChoiceIndex, choices, sourceId) {
  assert(Number.isInteger(correctChoiceIndex) && correctChoiceIndex >= 0 && correctChoiceIndex < choices.length,
    `${sourceId}: correctChoiceIndex is outside the choices array`);
  return { correct: [String.fromCharCode(65 + correctChoiceIndex)] };
}

async function addAudio({ moduleKey, stimulusKey, track, kind }) {
  if (!track) return;
  assert(typeof track.audioUrl === 'string' && track.audioUrl.startsWith('/audio/'),
    `${stimulusKey}: invalid legacy audio URL`);
  const relativePath = path.join('web', 'public', ...track.audioUrl.split('/').filter(Boolean));
  const absolutePath = path.join(repositoryRoot, relativePath);
  const bytes = await readFile(absolutePath);
  audioEntries.push({
    moduleKey,
    stimulusKey,
    kind,
    sourcePath: relativePath.split(path.sep).join('/'),
    originalUrl: track.audioUrl,
    mimeType: 'audio/mpeg',
    durationSeconds: track.totalDuration,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    visibility: 'CONTENT',
    suggestedSource: 'TTS',
    reviewStatus: 'UNREVIEWED',
    rightsReview: 'REQUIRED',
    timingCues: track.cues || [],
    note: 'Upload through the authorized asset workflow, verify rights/source, then replace the draft stimulus assets with the returned assetId. This manifest is not an asset ID or publication approval.',
  });
}

async function writeJson(name, value) {
  assert(/^[_a-z0-9.-]+\.json$/.test(name), `Unsafe generated filename: ${name}`);
  assert(!generatedFiles.has(name), `Duplicate generated filename: ${name}`);
  generatedFiles.add(name);
  await writeFile(path.join(outputDirectory, name), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

await mkdir(outputDirectory, { recursive: true });
const manifestPath = path.join(outputDirectory, 'export-manifest.json');
let previousFiles = [];
const existing = await readdir(outputDirectory);
if (existing.length) {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    throw new Error(`Refusing to overwrite non-generated directory: ${outputDirectory}`);
  }
  assert(manifest.generatedBy === 'kanarau-legacy-exercise-exporter' && Array.isArray(manifest.files),
    `Refusing to overwrite directory without a valid export manifest: ${outputDirectory}`);
  previousFiles = manifest.files;
}

const server = await createServer({
  root: webRoot,
  configFile: false,
  resolve: { alias: { '@': path.join(webRoot, 'src') } },
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: 'error',
});

try {
  const [{ BUNPO_UNITS, BUNPO_QUESTIONS }, { DOKKAI_PASSAGES }, { CHOUKAI_QUESTIONS }, translations, bunpoTranslations,
    { CHOUKAI_AUDIO_MANIFEST }, { DOKKAI_AUDIO_MANIFEST }] = await Promise.all([
    server.ssrLoadModule('/src/data/bunpoData.ts'),
    server.ssrLoadModule('/src/data/dokkaiData.ts'),
    server.ssrLoadModule('/src/data/choukaiData.ts'),
    server.ssrLoadModule('/src/locales/moduleTranslations.ts'),
    server.ssrLoadModule('/src/locales/bunpoTranslations.ts'),
    server.ssrLoadModule('/src/data/choukaiAudioManifest.ts'),
    server.ssrLoadModule('/src/data/dokkaiAudioManifest.ts'),
  ]);
  const { localizeBunpo, localizeChoukai, localizeDokkai } = translations;
  const { localizeBunpoQuestion } = bunpoTranslations;

  assert(new Set(BUNPO_UNITS.map((unit) => unit.id)).size === BUNPO_UNITS.length, 'Duplicate Bunpo unit IDs');
  assert(new Set(BUNPO_QUESTIONS.map((question) => question.id)).size === BUNPO_QUESTIONS.length, 'Duplicate Bunpo question IDs');
  assert(new Set(DOKKAI_PASSAGES.map((passage) => passage.id)).size === DOKKAI_PASSAGES.length, 'Duplicate Dokkai passage IDs');
  assert(new Set(CHOUKAI_QUESTIONS.map((question) => question.id)).size === CHOUKAI_QUESTIONS.length, 'Duplicate Choukai question IDs');

  for (const unit of BUNPO_UNITS) {
    const sourceQuestions = BUNPO_QUESTIONS.filter((question) => question.unitId === unit.id);
    if (sourceQuestions.length !== unit.questionsCount) {
      sourceWarnings.push({
        code: sourceQuestions.length ? 'QUESTION_COUNT_MISMATCH' : 'EMPTY_UNIT_NOT_EXPORTED',
        sourceId: unit.id,
        declaredQuestions: unit.questionsCount,
        actualQuestions: sourceQuestions.length,
      });
    }
    if (!sourceQuestions.length) continue;
    assert(sourceQuestions.every((question) => question.level === unit.level), `${unit.id}: question level mismatch`);
    const localizedUnits = Object.fromEntries(languages.map((language) => [language, localizeBunpo(unit, language)]));
    const moduleKey = `legacy-ja-jlpt-${unit.level.toLowerCase()}-bunpo-${unit.id.replaceAll('_', '-')}`;
    const questions = sourceQuestions.map((sourceQuestion, index) => {
      const localizedQuestions = Object.fromEntries(languages.map((language) =>
        [language, localizeBunpoQuestion(sourceQuestion, language)]));
      const explanation = localized((language) => {
        const question = localizedQuestions[language];
        return lines(question.title, question.nuanceExplanation, question.setsuzoku && `Connection: ${question.setsuzoku}`,
          question.trapNotes && `Distractor notes: ${question.trapNotes}`,
          `Complete sentence: ${sourceQuestion.fullSentence}`, `Translation: ${question.translation}`);
      });
      if (sourceQuestion.type === 'star') {
        const { parts, correctOrder, starPosition } = sourceQuestion;
        assert(Array.isArray(parts) && parts.length === 4, `${sourceQuestion.id}: star questions require four parts`);
        assert(Array.isArray(correctOrder) && correctOrder.length === parts.length &&
          new Set(correctOrder).size === parts.length &&
          correctOrder.every((partIndex) => Number.isInteger(partIndex) && partIndex >= 0 && partIndex < parts.length),
        `${sourceQuestion.id}: correctOrder must be a complete permutation`);
        assert(Number.isInteger(starPosition) && starPosition >= 0 && starPosition < parts.length,
          `${sourceQuestion.id}: invalid starPosition`);
        assert(parts[correctOrder[starPosition]] === sourceQuestion.correctAnswer,
          `${sourceQuestion.id}: correctAnswer does not match the fragment at the star position`);
        return {
          position: index + 1,
          interactionType: 'ORDERING',
          prompt: { target: clean(sourceQuestion.prompt) },
          answerKey: {
            correct: correctOrder.map((partIndex) => String.fromCharCode(65 + partIndex)),
            starPosition,
          },
          explanation,
          points: 1,
          options: choiceOptions(parts),
        };
      }
      assert(sourceQuestion.type === 'selection', `${sourceQuestion.id}: unsupported Bunpo question type`);
      assert(sourceQuestion.choices[sourceQuestion.correctChoiceIndex] === sourceQuestion.correctAnswer,
        `${sourceQuestion.id}: correctAnswer does not match correctChoiceIndex`);
      return {
        position: index + 1,
        interactionType: 'SINGLE_CHOICE',
        prompt: { target: clean(sourceQuestion.prompt) },
        answerKey: choiceAnswer(sourceQuestion.correctChoiceIndex, sourceQuestion.choices, sourceQuestion.id),
        explanation,
        points: 1,
        options: choiceOptions(sourceQuestion.choices),
      };
    });
    const module = baseModule({
      moduleKey,
      level: unit.level,
      skill: 'GRAMMAR',
      sectionCode: 'BUNPO',
      title: localized((language) => localizedUnits[language].title),
      instructions: localized((language) => lines(localizedUnits[language].description,
        `Patterns: ${unit.patterns.join(' · ')}`)),
      timeLimitSeconds: sourceQuestions.length * 60,
      questions,
      provenance: legacyProvenance('web/src/data/bunpoData.ts + existing Bunpo localization helpers',
        'Existing Kanarau JLPT-style Bunpo practice, including star-position-only scoring; not an official JLPT mock.'),
    });
    await writeJson(`${moduleKey}.v1.json`, module);
  }

  for (const passage of DOKKAI_PASSAGES) {
    const localizedPassages = Object.fromEntries(languages.map((language) => [language, localizeDokkai(passage, language)]));
    const moduleKey = `legacy-ja-jlpt-${passage.level.toLowerCase()}-dokkai-${passage.id.replaceAll('_', '-')}`;
    const questions = passage.questions.map((question, index) => ({
      stimulusKey: passage.id,
      position: index + 1,
      interactionType: 'SINGLE_CHOICE',
      prompt: { target: clean(question.question) },
      answerKey: choiceAnswer(question.correctChoiceIndex, question.choices, question.id),
      explanation: localized((language) => {
        const localizedPassage = localizedPassages[language];
        const localizedQuestion = localizedPassage.questions.find((candidate) => candidate.id === question.id);
        const vocabulary = localizedPassage.vocabularyHelp.map((item) =>
          `${item.word} (${item.reading}): ${item.meaning}`).join('\n');
        return lines(localizedQuestion.explanation, `Passage translation:\n${localizedPassage.translation}`,
          vocabulary && `Vocabulary:\n${vocabulary}`);
      }),
      points: 1,
      options: choiceOptions(question.choices),
    }));
    const module = baseModule({
      moduleKey,
      level: passage.level,
      skill: 'READING',
      sectionCode: 'DOKKAI',
      title: localized((language) => localizedPassages[language].title),
      instructions: localized((language) => lines(localizedPassages[language].categoryLabel,
        localizedPassages[language].sourceType)),
      timeLimitSeconds: passage.estimatedMinutes * 60,
      stimuli: [{
        clientKey: passage.id,
        type: 'PASSAGE',
        body: passage.passageText,
        assets: [],
      }],
      questions,
      provenance: legacyProvenance('web/src/data/dokkaiData.ts + existing Dokkai localization helpers',
        'Existing Kanarau JLPT-style Dokkai practice; not an official JLPT mock.'),
    });
    await writeJson(`${moduleKey}.v1.json`, module);
    await addAudio({ moduleKey, stimulusKey: passage.id, track: DOKKAI_AUDIO_MANIFEST[passage.id], kind: 'DOKKAI' });
  }

  const choukaiGroups = new Map();
  for (const question of CHOUKAI_QUESTIONS) {
    const key = `${question.level}:${question.type}`;
    if (!choukaiGroups.has(key)) choukaiGroups.set(key, []);
    choukaiGroups.get(key).push(question);
  }
  for (const [groupKey, group] of [...choukaiGroups.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    const [level, type] = groupKey.split(':');
    const sorted = [...group].sort((left, right) => (left.dayNumber || 0) - (right.dayNumber || 0) || left.id.localeCompare(right.id));
    const moduleKey = `legacy-ja-jlpt-${level.toLowerCase()}-choukai-${type}`;
    const localizedItems = sorted.map((item) => Object.fromEntries(languages.map((language) =>
      [language, localizeChoukai(item, language)])));
    const module = baseModule({
      moduleKey,
      level,
      skill: 'LISTENING',
      sectionCode: 'CHOUKAI',
      title: localized((language) => `${level}: ${localizedItems[0][language].typeLabel}`),
      instructions: localized((language) => language === 'en'
        ? 'Listen to the audio, then choose the best answer. Transcripts and explanations appear only after submission. Legacy synthetic audio is not exam-grade.'
        : language === 'my'
          ? 'အသံကို နားထောင်ပြီး အသင့်တော်ဆုံးအဖြေကို ရွေးချယ်ပါ။ စာတန်းထိုးများနှင့် ရှင်းလင်းချက်များကို အဖြေတင်ပြီးနောက်တွင် သာပြပါမည်။ Legacy synthetic အသံသည် စာမေးပွဲအဆင့် မဟုတ်ပါ။'
          : 'Dengarkan audio, lalu pilih jawaban terbaik. Transkrip dan penjelasan hanya muncul setelah jawaban dikumpulkan. Audio sintetis legacy bukan audio setara ujian.'),
      stimuli: sorted.map((item, index) => ({
        clientKey: item.id,
        type: 'AUDIO',
        body: null,
        supportingText: localized((language) => lines(localizedItems[index][language].title,
          localizedItems[index][language].situation)),
        assets: [],
      })),
      questions: sorted.map((item, index) => ({
        stimulusKey: item.id,
        position: index + 1,
        interactionType: 'SINGLE_CHOICE',
        prompt: { target: clean(item.questionPrompt) },
        answerKey: choiceAnswer(item.correctChoiceIndex, item.choices, item.id),
        explanation: localized((language) => {
          const localizedItem = localizedItems[index][language];
          return lines(localizedItem.explanation, localizedItem.keyPoints.join('\n'),
            `Dialogue translation:\n${localizedItem.translation}`);
        }),
        points: 1,
        options: choiceOptions(item.choices),
      })),
      provenance: {
        ...legacyProvenance('web/src/data/choukaiData.ts + existing Choukai localization helpers',
          'Existing Kanarau JLPT-style Choukai practice; not an official JLPT mock.'),
        draftAudioScripts: sorted.map((item) => ({ stimulusKey: item.id, locale: 'ja', script: item.audioScript })),
      },
    });
    await writeJson(`${moduleKey}.v1.json`, module);
    for (const item of sorted) {
      await addAudio({ moduleKey, stimulusKey: item.id, track: CHOUKAI_AUDIO_MANIFEST[item.id], kind: 'CHOUKAI' });
    }
  }

  await writeJson('audio-manifest.json', {
    formatVersion: 'kanarau.legacy-audio-manifest.v1',
    entries: audioEntries,
    note: 'No audio has been uploaded or published by this exporter. All source, rights, duration, and review metadata require staff verification.',
  });
  for (const previousFile of previousFiles) {
    assert(/^[_a-z0-9.-]+\.json$/.test(previousFile), `Unsafe previous generated filename: ${previousFile}`);
    if (!generatedFiles.has(previousFile)) await unlink(path.join(outputDirectory, previousFile));
  }
  generatedFiles.add('export-manifest.json');
  await writeFile(manifestPath, `${JSON.stringify({
    generatedBy: 'kanarau-legacy-exercise-exporter',
    formatVersion: 'kanarau.exercise.v1',
    modules: generatedFiles.size - 2,
    audioAssetsRequiringUpload: audioEntries.length,
    sourceWarnings,
    files: [...generatedFiles].sort(),
  }, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    outputDirectory,
    modules: generatedFiles.size - 2,
    bunpoUnits: BUNPO_UNITS.length,
    bunpoQuestions: BUNPO_QUESTIONS.length,
    dokkaiPassages: DOKKAI_PASSAGES.length,
    choukaiModules: choukaiGroups.size,
    choukaiQuestions: CHOUKAI_QUESTIONS.length,
    audioAssetsRequiringUpload: audioEntries.length,
    sourceWarnings: sourceWarnings.length,
  }, null, 2));
} finally {
  await server.close();
}
