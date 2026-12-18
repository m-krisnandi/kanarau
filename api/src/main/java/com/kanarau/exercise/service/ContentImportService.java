package com.kanarau.exercise.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseRequests.*;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

@Service
public class ContentImportService {
    private final ExerciseModuleRepository moduleRepository;
    private final ExerciseRevisionRepository revisionRepository;
    private final StimulusRepository stimulusRepository;
    private final StimulusAssetRepository stimulusAssetRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final QuestionRepository questionRepository;
    private final QuestionOptionRepository optionRepository;
    private final RevisionSectionRepository sectionRepository;
    private final ExerciseValidationService validationService;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final ObjectMapper objectMapper;

    public ContentImportService(ExerciseModuleRepository moduleRepository,
                                ExerciseRevisionRepository revisionRepository,
                                StimulusRepository stimulusRepository,
                                StimulusAssetRepository stimulusAssetRepository,
                                MediaAssetRepository mediaAssetRepository,
                                QuestionRepository questionRepository,
                                QuestionOptionRepository optionRepository,
                                RevisionSectionRepository sectionRepository,
                                ExerciseValidationService validationService,
                                ExerciseCatalogService catalogService,
                                ExerciseAccessService accessService,
                                ObjectMapper objectMapper) {
        this.moduleRepository = moduleRepository;
        this.revisionRepository = revisionRepository;
        this.stimulusRepository = stimulusRepository;
        this.stimulusAssetRepository = stimulusAssetRepository;
        this.mediaAssetRepository = mediaAssetRepository;
        this.questionRepository = questionRepository;
        this.optionRepository = optionRepository;
        this.sectionRepository = sectionRepository;
        this.validationService = validationService;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public AdminRevision importModule(CreateModule request) {
        if (!"kanarau.exercise.v1".equals(request.formatVersion())) {
            throw ApiException.badRequest("Format curriculum tidak didukung; gunakan kanarau.exercise.v1");
        }
        String track = request.trackCode().trim().toUpperCase(Locale.ROOT);
        Long actorId = accessService.requireContentReviewer(track).getId();
        String origin = request.content().origin() == null ? "ORIGINAL" : request.content().origin().toUpperCase(Locale.ROOT);
        if ("LEGACY".equals(origin)) accessService.requireAdmin();
        if (!Set.of("ORIGINAL", "LEGACY").contains(origin)) throw ApiException.badRequest("Origin tidak valid");
        if (!Set.of("PRACTICE", "SECTION", "FULL_MOCK").contains(request.kind())) {
            throw ApiException.badRequest("Jenis modul tidak valid");
        }

        String fingerprint = fingerprint(request);
        Optional<ExerciseModule> existingModule = moduleRepository.findByModuleKey(request.moduleKey());
        if (existingModule.isPresent()) {
            ExerciseModule module = existingModule.get();
            if (!module.getTrackCode().equalsIgnoreCase(track)
                    || !module.getExamFamily().equalsIgnoreCase(request.examFamily())
                    || !module.getLevelCode().equalsIgnoreCase(request.levelCode())
                    || !module.getSkill().equalsIgnoreCase(request.skill())
                    || !module.getKind().equals(request.kind())
                    || !Objects.equals(module.getSectionCode(), request.sectionCode())) {
                throw ApiException.conflict("Metadata module_key tidak cocok; gunakan key baru untuk modul berbeda");
            }
            Optional<ExerciseRevision> unchanged = revisionRepository.findByModuleIdOrderByVersionDesc(module.getId())
                    .stream().filter(revision -> fingerprint.equals(revision.getSourceFingerprint())).findFirst();
            if (unchanged.isPresent()) return catalogService.adminRevision(unchanged.get().getId());
        }

        ExerciseModule module = existingModule.orElseGet(() -> moduleRepository.save(new ExerciseModule(
                request.moduleKey(), track, request.examFamily().toUpperCase(Locale.ROOT), request.levelCode(),
                request.skill().toUpperCase(Locale.ROOT), request.sectionCode(), request.kind()
        )));
        int nextVersion = revisionRepository.findByModuleIdOrderByVersionDesc(module.getId()).stream()
                .mapToInt(ExerciseRevision::getVersion).max().orElse(0) + 1;
        ExerciseRevision revision = new ExerciseRevision(module.getId(), nextVersion,
                request.content().title(), actorId, origin);
        revision.setScoringPolicy(objectMapper.createObjectNode().put("type", "RAW_POINTS"));
        revision.setSourceFingerprint(fingerprint);
        revision = revisionRepository.save(revision);
        replaceContent(revision.getId(), request.content(), true);
        return catalogService.adminRevision(revision.getId());
    }

    @Transactional
    public AdminRevision replaceContent(Long revisionId, RevisionContent content) {
        return replaceContent(revisionId, content, false);
    }

    private AdminRevision replaceContent(Long revisionId, RevisionContent content, boolean importing) {
        ExerciseRevision revision = catalogService.requireRevision(revisionId);
        ExerciseModule module = catalogService.requireModule(revision.getModuleId());
        Long actorId = accessService.requireContentReviewer(module.getTrackCode()).getId();
        if (!"LEGACY".equals(revision.getOrigin()) || !accessService.isAdmin(accessService.currentUser())) {
            if ("LEGACY".equals(revision.getOrigin())) throw ApiException.forbidden("Hanya admin yang dapat mengubah konten legacy");
        }
        if (!importing && !"DRAFT".equals(revision.getPublicationStatus())) {
            throw ApiException.conflict("Revisi terkunci; buat draft versi baru");
        }
        if (!importing && !Set.of("UNREVIEWED", "CHANGES_REQUESTED").contains(revision.getReviewStatus())) {
            throw ApiException.conflict("Revisi sedang/sudah direview dan tidak dapat diedit");
        }
        if (!Objects.equals(revision.getAuthorId(), actorId) && !accessService.isAdmin(accessService.currentUser())) {
            throw ApiException.forbidden("Hanya penulis atau admin yang dapat mengubah draft");
        }

        List<Question> oldQuestions = questionRepository.findByRevisionIdOrderByPositionAsc(revisionId);
        if (!oldQuestions.isEmpty()) optionRepository.deleteByQuestionIdIn(oldQuestions.stream().map(Question::getId).toList());
        questionRepository.deleteByRevisionId(revisionId);
        stimulusRepository.deleteByRevisionId(revisionId);
        sectionRepository.deleteByParentRevisionId(revisionId);
        questionRepository.flush();

        revision.setTitle(content.title());
        revision.setInstructions(content.instructions());
        revision.setTimeLimitSeconds(content.timeLimitSeconds());
        revision.setOriginalityDeclaration(content.originalityDeclaration());
        revision.setProvenance(content.provenance());
        revision.setScoringPolicy(objectMapper.createObjectNode().put("type", "RAW_POINTS"));
        revisionRepository.save(revision);

        Map<String, Long> stimulusIds = new HashMap<>();
        List<StimulusInput> stimuli = content.stimuli() == null ? List.of() : content.stimuli();
        for (int i = 0; i < stimuli.size(); i++) {
            StimulusInput input = stimuli.get(i);
            Stimulus stimulus = stimulusRepository.save(new Stimulus(revisionId, i + 1,
                    input.type().toUpperCase(Locale.ROOT), input.body(), input.supportingText()));
            if (input.clientKey() != null) {
                if (stimulusIds.put(input.clientKey(), stimulus.getId()) != null) {
                    throw ApiException.badRequest("stimulusKey duplikat: " + input.clientKey());
                }
            }
            for (AssetInput assetInput : input.assets() == null ? List.<AssetInput>of() : input.assets()) {
                MediaAsset asset = mediaAssetRepository.findById(assetInput.assetId())
                        .orElseThrow(() -> ApiException.badRequest("Media asset tidak ditemukan"));
                if (!"CONTENT".equals(asset.getVisibility())) throw ApiException.badRequest("Rekaman privat tidak dapat menjadi aset konten");
                stimulusAssetRepository.save(new StimulusAsset(stimulus.getId(), asset.getId(),
                        assetInput.role(), assetInput.position() == null ? 1 : assetInput.position()));
            }
        }

        List<QuestionInput> questions = content.questions() == null ? List.of() : content.questions();
        for (int i = 0; i < questions.size(); i++) {
            QuestionInput input = questions.get(i);
            Long stimulusId = input.stimulusKey() == null ? null : stimulusIds.get(input.stimulusKey());
            if (input.stimulusKey() != null && stimulusId == null) {
                throw ApiException.badRequest("Stimulus tidak ditemukan: " + input.stimulusKey());
            }
            Question question = questionRepository.save(new Question(revisionId, stimulusId,
                    input.position() == null ? i + 1 : input.position(), input.interactionType().toUpperCase(Locale.ROOT),
                    input.prompt(), input.answerKey(), input.rubric(), input.explanation(),
                    input.points() == null ? 1.0 : input.points(), input.sourceCourseItemId()));
            List<OptionInput> options = input.options() == null ? List.of() : input.options();
            for (int j = 0; j < options.size(); j++) {
                OptionInput option = options.get(j);
                optionRepository.save(new QuestionOption(question.getId(), option.key(), option.text(),
                        option.position() == null ? j + 1 : option.position(), option.mediaAssetId()));
            }
        }

        List<Long> childIds = content.childRevisionIds() == null ? List.of() : content.childRevisionIds();
        if (!childIds.isEmpty() && !"FULL_MOCK".equals(module.getKind())) {
            throw ApiException.badRequest("Hanya full mock yang dapat memiliki child revisions");
        }
        for (int i = 0; i < childIds.size(); i++) {
            Long childId = childIds.get(i);
            ExerciseRevision child = catalogService.requireRevision(childId);
            if (Objects.equals(childId, revisionId)) throw ApiException.badRequest("Full mock tidak dapat merujuk dirinya sendiri");
            sectionRepository.save(new RevisionSection(revisionId, child.getId(), i + 1));
        }

        validationService.validate(module, revision);
        return catalogService.adminRevision(revisionId);
    }

    private String fingerprint(CreateModule request) {
        try {
            byte[] canonical = objectMapper.writeValueAsBytes(request);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(canonical));
        } catch (JsonProcessingException e) {
            throw ApiException.badRequest("JSON konten tidak valid");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 tidak tersedia", e);
        }
    }
}
