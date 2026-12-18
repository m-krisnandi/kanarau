package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.common.exception.ApiException;
import com.kanarau.course.entity.CourseDeck;
import com.kanarau.course.entity.CourseItem;
import com.kanarau.course.repository.CourseDeckRepository;
import com.kanarau.course.repository.CourseItemRepository;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseRequests.CreateModule;
import com.kanarau.exercise.dto.ExerciseRequests.OptionInput;
import com.kanarau.exercise.dto.ExerciseRequests.QuestionInput;
import com.kanarau.exercise.dto.ExerciseRequests.RevisionContent;
import com.kanarau.exercise.entity.ExerciseModule;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.*;

@Service
public class LegacyCourseMigrationService {
    private final CourseDeckRepository deckRepository;
    private final CourseItemRepository itemRepository;
    private final ContentImportService importService;
    private final PublicationService publicationService;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final ObjectMapper objectMapper;

    public LegacyCourseMigrationService(CourseDeckRepository deckRepository,
                                        CourseItemRepository itemRepository,
                                        ContentImportService importService,
                                        PublicationService publicationService,
                                        ExerciseCatalogService catalogService,
                                        ExerciseAccessService accessService,
                                        ObjectMapper objectMapper) {
        this.deckRepository = deckRepository;
        this.itemRepository = itemRepository;
        this.importService = importService;
        this.publicationService = publicationService;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> preview() {
        accessService.requireAdmin();
        List<CourseDeck> decks = deckRepository.findAll();
        int emptyDecks = 0;
        long sourceItems = 0;
        for (CourseDeck deck : decks) {
            long count = itemRepository.countByDeckIdAndActiveTrue(deck.getId());
            sourceItems += count;
            if (count == 0) emptyDecks++;
        }
        return Map.of(
                "decks", decks.size(),
                "nonEmptyDecks", decks.size() - emptyDecks,
                "emptyDecks", emptyDecks,
                "sourceItems", sourceItems
        );
    }

    @Transactional
    public Map<String, Object> migrate() {
        accessService.requireAdmin();
        List<Long> revisionIds = new ArrayList<>();
        int emptyDecks = 0;
        for (CourseDeck deck : deckRepository.findAll()) {
            List<CourseItem> items = itemRepository.findByDeckIdAndActiveTrueOrderBySortOrderAsc(deck.getId());
            if (items.isEmpty()) {
                emptyDecks++;
                continue;
            }
            List<CourseItem> pool = itemRepository
                    .findByTrackCodeAndLevelCodeAndActiveTrueOrderBySortOrderAsc(deck.getTrackCode(), deck.getLevelCode());
            CreateModule request = buildModule(deck, items, pool);
            AdminRevision imported = importService.importModule(request);
            ExerciseModule module = catalogService.requireModule(imported.moduleId());
            if (!Objects.equals(module.getPublishedRevisionId(), imported.id())) {
                if (!"DRAFT".equals(imported.publicationStatus())) {
                    throw ApiException.conflict("Revisi legacy yang diimpor tidak dapat dipublikasikan: " + imported.id());
                }
                publicationService.publish(imported.id());
            }
            revisionIds.add(imported.id());
        }
        return Map.of("modules", revisionIds.size(), "emptyDecks", emptyDecks, "revisionIds", revisionIds);
    }

    private CreateModule buildModule(CourseDeck deck, List<CourseItem> items, List<CourseItem> pool) {
        ObjectNode title = localized(deck.getTitleId(), deck.getTitleEn(), deck.getTitleMy());
        title.put("target", deck.getTitleTarget());
        ObjectNode instructions = localized(
                "Latihan pengenalan materi lama. Belum diverifikasi sebagai materi persiapan ujian.",
                "Legacy recognition practice. Not verified as exam-preparation material.",
                "မူရင်းသင်ကြားမှု လေ့ကျင့်ခန်း။ စာမေးပွဲအတွက် ပြင်ဆင်မှုအဖြစ် မစစ်ဆေးရသေးပါ။"
        );
        List<QuestionInput> questions = new ArrayList<>();
        for (CourseItem item : items) questions.add(buildQuestion(item, pool));
        RevisionContent content = new RevisionContent(title, instructions, null, "LEGACY",
                "Migrated existing course content; no originality or expert-review claim.", null,
                List.of(), questions, List.of());
        return new CreateModule("kanarau.exercise.v1", "legacy-course-" + deck.getId(), deck.getTrackCode(), "COURSE",
                deck.getLevelCode(), "VOCABULARY", "DECK_" + deck.getId(), "PRACTICE", content);
    }

    private QuestionInput buildQuestion(CourseItem item, List<CourseItem> pool) {
        ObjectNode prompt = localized(item.getTargetText(), item.getTargetText(), item.getTargetText());
        prompt.put("target", item.getTargetText());
        if (item.getRomanization() != null && !item.getRomanization().isBlank()) {
            prompt.put("reading", item.getRomanization());
        }
        JsonNode explanation = explanation(item);
        List<CourseItem> distractors = chooseDistractors(item, pool);
        if (distractors.isEmpty()) {
            ArrayNode accepted = objectMapper.createArrayNode();
            accepted.add(item.getMeaningId()).add(item.getMeaningEn()).add(item.getMeaningMy());
            ObjectNode answerKey = objectMapper.createObjectNode();
            answerKey.set("accepted", accepted);
            answerKey.put("caseSensitive", false);
            answerKey.put("normalizeWhitespace", true);
            return new QuestionInput(null, item.getSortOrder() + 1, "SHORT_ANSWER", prompt,
                    answerKey, null, explanation, 1.0, item.getId(), List.of());
        }

        List<CourseItem> choices = new ArrayList<>();
        choices.add(item);
        choices.addAll(distractors);
        int correctIndex = Math.floorMod(item.getId().intValue(), choices.size());
        choices.remove(item);
        choices.add(correctIndex, item);
        List<OptionInput> options = new ArrayList<>();
        String correctKey = null;
        for (int i = 0; i < choices.size(); i++) {
            String key = String.valueOf((char) ('A' + i));
            options.add(new OptionInput(key, meanings(choices.get(i)), i + 1, null));
            if (Objects.equals(choices.get(i).getId(), item.getId())) correctKey = key;
        }
        ObjectNode answerKey = objectMapper.createObjectNode();
        answerKey.putArray("correct").add(correctKey);
        return new QuestionInput(null, item.getSortOrder() + 1, "SINGLE_CHOICE", prompt,
                answerKey, null, explanation, 1.0, item.getId(), options);
    }

    private List<CourseItem> chooseDistractors(CourseItem item, List<CourseItem> pool) {
        List<CourseItem> candidates = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        seen.add(meaningIdentity(item));
        if (pool.isEmpty()) return candidates;
        int start = Math.floorMod(item.getId().intValue(), pool.size());
        for (int offset = 0; offset < pool.size() && candidates.size() < 3; offset++) {
            CourseItem candidate = pool.get((start + offset) % pool.size());
            if (Objects.equals(candidate.getId(), item.getId()) || !usableMeanings(candidate)) continue;
            if (sharesMeaning(item, candidate) || sharesPrompt(item, candidate)) continue;
            if (seen.add(meaningIdentity(candidate))) candidates.add(candidate);
        }
        return candidates;
    }

    private boolean usableMeanings(CourseItem item) {
        return List.of(item.getMeaningId(), item.getMeaningEn(), item.getMeaningMy()).stream()
                .allMatch(value -> value != null && !value.isBlank());
    }

    private boolean sharesMeaning(CourseItem left, CourseItem right) {
        Set<String> leftMeanings = normalizedMeanings(left);
        return normalizedMeanings(right).stream().anyMatch(leftMeanings::contains);
    }

    private boolean sharesPrompt(CourseItem item, CourseItem candidate) {
        String prompt = normalize(item.getTargetText());
        return normalizedMeanings(candidate).contains(prompt)
                || normalize(candidate.getTargetText()).equals(prompt);
    }

    private Set<String> normalizedMeanings(CourseItem item) {
        Set<String> values = new HashSet<>();
        for (String value : List.of(item.getMeaningId(), item.getMeaningEn(), item.getMeaningMy())) {
            values.add(normalize(value));
        }
        return values;
    }

    private String meaningIdentity(CourseItem item) {
        return String.join("|", normalizedMeanings(item).stream().sorted().toList());
    }

    private JsonNode meanings(CourseItem item) {
        return localized(item.getMeaningId(), item.getMeaningEn(), item.getMeaningMy());
    }

    private JsonNode explanation(CourseItem item) {
        ObjectNode result = localized(
                explanationText(item.getMeaningId(), item.getNotesId(), item.getExampleTarget(), item.getExampleMeaningId()),
                explanationText(item.getMeaningEn(), item.getNotesEn(), item.getExampleTarget(), item.getExampleMeaningEn()),
                explanationText(item.getMeaningMy(), item.getNotesMy(), item.getExampleTarget(), item.getExampleMeaningMy())
        );
        return result;
    }

    private String explanationText(String meaning, String notes, String example, String exampleMeaning) {
        StringBuilder text = new StringBuilder(meaning == null ? "" : meaning);
        if (notes != null && !notes.isBlank()) text.append("\n\n").append(notes);
        if (example != null && !example.isBlank()) {
            text.append("\n\n").append(example);
            if (exampleMeaning != null && !exampleMeaning.isBlank()) text.append(" — ").append(exampleMeaning);
        }
        return text.toString();
    }

    private ObjectNode localized(String id, String en, String my) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("id", id == null ? "" : id);
        node.put("en", en == null ? "" : en);
        node.put("my", my == null ? "" : my);
        return node;
    }

    private String normalize(String value) {
        return Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFC)
                .trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
