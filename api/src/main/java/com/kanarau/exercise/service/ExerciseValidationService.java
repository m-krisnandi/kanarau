package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class ExerciseValidationService {
    private static final Set<String> GENERIC_OPTIONS = Set.of(
            "none", "other", "unknown", "not listed", "tidak ada", "lainnya", "belum tahu", "tidak tercantum",
            "အခြား", "မသိ", "ဘာမှမဟုတ်"
    );
    private static final Pattern PLACEHOLDERS = Pattern.compile(
            "lorem ipsum|placeholder|\\bTODO\\b|\\bTBD\\b|coming soon|segera hadir",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern PROHIBITED_CLAIMS = Pattern.compile(
            "guaranteed (to )?pass|dijamin lulus|predicted band|prediksi band|official band estimate",
            Pattern.CASE_INSENSITIVE
    );

    private final QuestionRepository questionRepository;
    private final QuestionOptionRepository optionRepository;
    private final StimulusRepository stimulusRepository;
    private final StimulusAssetRepository stimulusAssetRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final ReviewerScopeRepository reviewerScopeRepository;

    public ExerciseValidationService(QuestionRepository questionRepository,
                                     QuestionOptionRepository optionRepository,
                                     StimulusRepository stimulusRepository,
                                     StimulusAssetRepository stimulusAssetRepository,
                                     MediaAssetRepository mediaAssetRepository,
                                     ReviewerScopeRepository reviewerScopeRepository) {
        this.questionRepository = questionRepository;
        this.optionRepository = optionRepository;
        this.stimulusRepository = stimulusRepository;
        this.stimulusAssetRepository = stimulusAssetRepository;
        this.mediaAssetRepository = mediaAssetRepository;
        this.reviewerScopeRepository = reviewerScopeRepository;
    }

    public void validate(ExerciseModule module, ExerciseRevision revision) {
        List<Question> questions = questionRepository.findByRevisionIdOrderByPositionAsc(revision.getId());
        if (!"FULL_MOCK".equals(module.getKind()) && questions.isEmpty()) {
            throw ApiException.badRequest("Revisi harus memiliki minimal satu soal");
        }
        if (!hasText(revision.getTitle())) throw ApiException.badRequest("Judul lokal wajib diisi");
        if ("ORIGINAL".equals(revision.getOrigin())
                && (revision.getOriginalityDeclaration() == null || revision.getOriginalityDeclaration().isBlank())) {
            throw ApiException.badRequest("Deklarasi orisinalitas wajib diisi");
        }
        if ("ORIGINAL".equals(revision.getOrigin())) validateProvenance(revision);

        Set<Integer> positions = new HashSet<>();
        for (Question question : questions) {
            if (!positions.add(question.getPosition())) throw ApiException.badRequest("Posisi soal duplikat");
            validateQuestion(question);
        }

        StringBuilder serialized = new StringBuilder()
                .append(revision.getTitle())
                .append(revision.getInstructions())
                .append(revision.getProvenance());
        for (Stimulus stimulus : stimulusRepository.findByRevisionIdOrderByPositionAsc(revision.getId())) {
            serialized.append(stimulus.getBody()).append(stimulus.getSupportingText());
        }
        for (Question question : questions) {
            serialized.append(question.getPrompt()).append(question.getExplanation()).append(question.getRubric());
            for (QuestionOption option : optionRepository.findByQuestionIdOrderByPositionAsc(question.getId())) {
                serialized.append(option.getText());
            }
        }
        if (PROHIBITED_CLAIMS.matcher(serialized).find()) {
            throw ApiException.badRequest("Konten mengandung klaim skor atau kelulusan yang dilarang");
        }
        if (PLACEHOLDERS.matcher(serialized).find()) {
            throw ApiException.badRequest("Konten masih mengandung placeholder");
        }
    }

    public void validatePublicationProvenance(ExerciseRevision revision) {
        if (!"ORIGINAL".equals(revision.getOrigin())) return;
        if (revision.getProvenance() == null
                || !"CONFIRMED".equals(revision.getProvenance().path("publicationRights").asText())) {
            throw ApiException.conflict("Hak publikasi konten original belum dikonfirmasi pada provenance");
        }
    }

    public void validateListeningAssets(ExerciseModule module, ExerciseRevision revision) {
        if (!"LISTENING".equalsIgnoreCase(module.getSkill())) return;
        List<Stimulus> stimuli = stimulusRepository.findByRevisionIdOrderByPositionAsc(revision.getId());
        if (stimuli.isEmpty()) throw ApiException.badRequest("Modul listening memerlukan stimulus dan audio");
        List<StimulusAsset> links = stimulusAssetRepository.findByStimulusIdIn(
                stimuli.stream().map(Stimulus::getId).toList()
        );
        for (Stimulus stimulus : stimuli) {
            List<MediaAsset> audio = links.stream()
                    .filter(link -> link.getStimulusId().equals(stimulus.getId()))
                    .map(link -> mediaAssetRepository.findById(link.getAssetId()))
                    .flatMap(Optional::stream)
                    .filter(asset -> asset.getMimeType().startsWith("audio/"))
                    .toList();
            if (audio.isEmpty()) throw ApiException.badRequest("Setiap stimulus listening memerlukan audio");
            if ("LEGACY".equals(revision.getOrigin())) continue;
            for (MediaAsset asset : audio) {
                boolean finalSource = "HUMAN".equals(asset.getSource()) || "STUDIO".equals(asset.getSource());
                JsonNode rights = asset.getRightsMetadata();
                boolean rightsDeclared = rights != null && rights.isObject()
                        && rights.path("license").isTextual() && !rights.path("license").asText().isBlank()
                        && rights.path("source").isTextual() && !rights.path("source").asText().isBlank();
                boolean independentlyReviewed = asset.getReviewerId() != null
                        && !asset.getReviewerId().equals(asset.getOwnerId())
                        && reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(
                                asset.getReviewerId(), module.getTrackCode());
                if (!finalSource || !"APPROVED".equals(asset.getReviewStatus()) || !independentlyReviewed
                        || asset.getTranscript() == null || asset.getTranscript().isBlank()
                        || asset.getTimingCues() == null || asset.getTimingCues().isNull() || !rightsDeclared) {
                    throw ApiException.badRequest("Audio harus final, direview reviewer track lain, dan memiliki transkrip, cues, serta lisensi/sumber");
                }
            }
        }
    }

    private void validateProvenance(ExerciseRevision revision) {
        JsonNode provenance = revision.getProvenance();
        if (provenance == null || !provenance.isObject()
                || !provenance.path("authorship").isTextual() || provenance.path("authorship").asText().isBlank()
                || !provenance.path("formatReferences").isArray() || provenance.path("formatReferences").isEmpty()
                || !provenance.path("contentSources").isArray() || provenance.path("contentSources").isEmpty()) {
            throw ApiException.badRequest("Provenance original memerlukan authorship, formatReferences, dan contentSources");
        }
        String publicationRights = provenance.path("publicationRights").asText();
        if (!Set.of("PENDING", "CONFIRMED").contains(publicationRights)) {
            throw ApiException.badRequest("publicationRights harus PENDING atau CONFIRMED");
        }
        for (JsonNode reference : provenance.path("formatReferences")) {
            if (!reference.isTextual() || reference.asText().isBlank()) {
                throw ApiException.badRequest("Setiap format reference harus berupa teks");
            }
        }
        for (JsonNode source : provenance.path("contentSources")) {
            if (!source.isObject() || !source.path("name").isTextual() || source.path("name").asText().isBlank()
                    || !source.path("type").isTextual() || source.path("type").asText().isBlank()
                    || !source.path("license").isTextual() || source.path("license").asText().isBlank()) {
                throw ApiException.badRequest("Setiap content source memerlukan name, type, dan license");
            }
        }
    }

    private void validateQuestion(Question question) {
        if (!hasText(question.getPrompt())) throw ApiException.badRequest("Prompt soal wajib diisi: " + question.getPosition());
        List<QuestionOption> options = optionRepository.findByQuestionIdOrderByPositionAsc(question.getId());
        Set<String> optionKeys = new HashSet<>();
        for (QuestionOption option : options) {
            if (!optionKeys.add(option.getOptionKey())) throw ApiException.badRequest("Kunci opsi duplikat");
            if (!hasText(option.getText())) throw ApiException.badRequest("Teks opsi wajib diisi");
            if (containsGenericOption(option.getText())) {
                throw ApiException.badRequest("Opsi generik tidak diperbolehkan");
            }
            if (containsPlaceholder(option.getText())) throw ApiException.badRequest("Opsi mengandung placeholder");
        }

        String type = question.getInteractionType();
        JsonNode key = question.getAnswerKey();
        if (Set.of("SINGLE_CHOICE", "MULTIPLE_CHOICE", "ORDERING").contains(type)) {
            if (options.size() < 2) throw ApiException.badRequest("Soal pilihan/ordering memerlukan minimal dua opsi");
            Set<String> correct = stringSet(key == null ? null : key.get("correct"));
            if (correct.isEmpty() || !optionKeys.containsAll(correct)
                    || key.path("correct").size() != correct.size()) {
                throw ApiException.badRequest("Kunci jawaban merujuk opsi yang tidak tersedia");
            }
            if ("SINGLE_CHOICE".equals(type) && correct.size() != 1) {
                throw ApiException.badRequest("Single choice harus memiliki satu jawaban");
            }
            if ("ORDERING".equals(type) && (!correct.equals(optionKeys) || key.path("correct").size() != optionKeys.size())) {
                throw ApiException.badRequest("Ordering harus mengurutkan seluruh opsi tepat satu kali");
            }
            if ("ORDERING".equals(type) && key.has("starPosition")) {
                JsonNode starPosition = key.path("starPosition");
                if (!starPosition.isIntegralNumber() || !starPosition.canConvertToInt()
                        || starPosition.intValue() < 0 || starPosition.intValue() >= optionKeys.size()) {
                    throw ApiException.badRequest("starPosition harus berupa indeks opsi ordering yang valid");
                }
            }
        } else if ("MATCHING".equals(type)) {
            if (options.isEmpty() || key == null || !key.path("correct").isObject()
                    || key.path("correct").isEmpty()) {
                throw ApiException.badRequest("Matching memerlukan pasangan jawaban dan opsi");
            }
            Iterator<JsonNode> values = key.path("correct").elements();
            while (values.hasNext()) {
                if (!optionKeys.contains(values.next().asText())) {
                    throw ApiException.badRequest("Jawaban matching merujuk opsi yang tidak tersedia");
                }
            }
        } else if (Set.of("COMPLETION", "SHORT_ANSWER").contains(type)) {
            if (key == null || !key.path("accepted").isArray() || key.path("accepted").isEmpty()) {
                throw ApiException.badRequest("Soal teks memerlukan accepted answers");
            }
        } else if (Set.of("WRITING", "SPEAKING").contains(type)) {
            if (question.getRubric() == null || question.getRubric().isNull()) {
                throw ApiException.badRequest("Writing/speaking memerlukan rubrik");
            }
        } else {
            throw ApiException.badRequest("Tipe interaksi tidak didukung: " + type);
        }
    }

    private Set<String> stringSet(JsonNode array) {
        if (array == null || !array.isArray()) return Set.of();
        Set<String> values = new LinkedHashSet<>();
        array.forEach(node -> {
            if (!node.isTextual() || node.asText().isBlank()) throw ApiException.badRequest("Kunci opsi harus berupa teks");
            values.add(node.asText());
        });
        return values;
    }

    private boolean hasText(JsonNode node) {
        if (node == null || node.isNull()) return false;
        if (node.isTextual()) return !node.asText().isBlank();
        if (node.isArray()) {
            for (JsonNode child : node) if (hasText(child)) return true;
            return false;
        }
        if (node.isObject()) {
            Iterator<JsonNode> values = node.elements();
            while (values.hasNext()) if (hasText(values.next())) return true;
        }
        return false;
    }

    private boolean containsGenericOption(JsonNode node) {
        if (node == null || node.isNull()) return false;
        if (node.isTextual()) return GENERIC_OPTIONS.contains(normalize(node.asText()));
        if (node.isArray() || node.isObject()) {
            Iterator<JsonNode> values = node.elements();
            while (values.hasNext()) if (containsGenericOption(values.next())) return true;
        }
        return false;
    }

    private boolean containsPlaceholder(JsonNode node) {
        if (node == null || node.isNull()) return false;
        if (node.isTextual()) return PLACEHOLDERS.matcher(node.asText()).find();
        if (node.isArray() || node.isObject()) {
            Iterator<JsonNode> values = node.elements();
            while (values.hasNext()) if (containsPlaceholder(values.next())) return true;
        }
        return false;
    }

    private String normalize(String value) {
        return Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFC)
                .trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
