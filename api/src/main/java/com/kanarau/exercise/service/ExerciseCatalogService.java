package com.kanarau.exercise.service;

import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.*;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class ExerciseCatalogService {
    private final ExerciseModuleRepository moduleRepository;
    private final ExerciseRevisionRepository revisionRepository;
    private final RevisionSectionRepository sectionRepository;
    private final StimulusRepository stimulusRepository;
    private final StimulusAssetRepository stimulusAssetRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final QuestionRepository questionRepository;
    private final QuestionOptionRepository optionRepository;
    private final ContentReviewEventRepository reviewEventRepository;

    public ExerciseCatalogService(ExerciseModuleRepository moduleRepository,
                                  ExerciseRevisionRepository revisionRepository,
                                  RevisionSectionRepository sectionRepository,
                                  StimulusRepository stimulusRepository,
                                  StimulusAssetRepository stimulusAssetRepository,
                                  MediaAssetRepository mediaAssetRepository,
                                  QuestionRepository questionRepository,
                                  QuestionOptionRepository optionRepository,
                                  ContentReviewEventRepository reviewEventRepository) {
        this.moduleRepository = moduleRepository;
        this.revisionRepository = revisionRepository;
        this.sectionRepository = sectionRepository;
        this.stimulusRepository = stimulusRepository;
        this.stimulusAssetRepository = stimulusAssetRepository;
        this.mediaAssetRepository = mediaAssetRepository;
        this.questionRepository = questionRepository;
        this.optionRepository = optionRepository;
        this.reviewEventRepository = reviewEventRepository;
    }

    public List<ModuleSummary> listPublished(String track, String level, String skill, String kind) {
        return moduleRepository.findAll().stream()
                .filter(module -> module.getPublishedRevisionId() != null)
                .filter(module -> track == null || track.isBlank() || module.getTrackCode().equalsIgnoreCase(track))
                .filter(module -> level == null || level.isBlank() || module.getLevelCode().equalsIgnoreCase(level))
                .filter(module -> skill == null || skill.isBlank() || module.getSkill().equalsIgnoreCase(skill))
                .filter(module -> kind == null || kind.isBlank() || module.getKind().equalsIgnoreCase(kind))
                .map(module -> publishedRevision(module).map(revision -> summary(module, revision)).orElse(null))
                .filter(Objects::nonNull)
                .toList();
    }

    public ExerciseDetail getPublished(Long moduleId) {
        ExerciseModule module = moduleRepository.findById(moduleId)
                .orElseThrow(() -> ApiException.notFound("Exercise module", moduleId));
        ExerciseRevision revision = publishedRevision(module)
                .orElseThrow(() -> ApiException.notFound("Published exercise", moduleId));
        return detail(module, revision);
    }

    public ExerciseModule requireModule(Long id) {
        return moduleRepository.findById(id).orElseThrow(() -> ApiException.notFound("Exercise module", id));
    }

    public ExerciseRevision requireRevision(Long id) {
        return revisionRepository.findById(id).orElseThrow(() -> ApiException.notFound("Exercise revision", id));
    }

    public Optional<ExerciseRevision> publishedRevision(ExerciseModule module) {
        if (module.getPublishedRevisionId() == null) return Optional.empty();
        return revisionRepository.findByIdAndModuleId(module.getPublishedRevisionId(), module.getId())
                .filter(revision -> "PUBLISHED".equals(revision.getPublicationStatus()));
    }

    public ExerciseDetail detail(ExerciseModule module, ExerciseRevision revision) {
        List<Long> revisionIds = revisionIds(revision);
        List<Stimulus> stimuli = revisionIds.stream()
                .flatMap(id -> stimulusRepository.findByRevisionIdOrderByPositionAsc(id).stream()).toList();
        List<Question> questions = revisionIds.stream()
                .flatMap(id -> questionRepository.findByRevisionIdOrderByPositionAsc(id).stream()).toList();
        return new ExerciseDetail(summary(module, revision), content(revision, stimuli, questions));
    }

    public List<Long> revisionIds(ExerciseRevision revision) {
        List<Long> ids = new ArrayList<>();
        ids.add(revision.getId());
        sectionRepository.findByParentRevisionIdOrderByPositionAsc(revision.getId())
                .forEach(section -> ids.add(section.getChildRevisionId()));
        return ids;
    }

    public AdminRevisionSummary adminRevisionSummary(ExerciseRevision revision) {
        ExerciseModule module = requireModule(revision.getModuleId());
        return new AdminRevisionSummary(revision.getId(), module.getId(), module.getModuleKey(), module.getTrackCode(),
                module.getExamFamily(), module.getLevelCode(), module.getSkill(), module.getKind(), revision.getVersion(),
                revision.getPublicationStatus(), revision.getReviewStatus(), revision.getOrigin(), revision.getTitle(),
                revision.getAuthorId(), revision.getApproverId(), revision.getUpdatedAt());
    }

    public AdminRevision adminRevision(Long revisionId) {
        ExerciseRevision revision = requireRevision(revisionId);
        ExerciseModule module = requireModule(revision.getModuleId());
        List<Question> questions = questionRepository.findByRevisionIdOrderByPositionAsc(revisionId);
        List<Stimulus> stimuli = stimulusRepository.findByRevisionIdOrderByPositionAsc(revisionId);
        Map<Long, List<QuestionOption>> options = optionsFor(questions);
        List<AdminQuestion> questionViews = questions.stream().map(question ->
                new AdminQuestion(question.getId(), question.getStimulusId(), question.getPosition(),
                        question.getInteractionType(), question.getPrompt(), question.getAnswerKey(),
                        question.getRubric(), question.getExplanation(), question.getPoints(),
                        question.getSourceCourseItemId(), optionViews(options.get(question.getId())))
        ).toList();
        List<StimulusView> stimulusViews = content(revision, stimuli, questions).stimuli();
        List<Long> childRevisionIds = sectionRepository.findByParentRevisionIdOrderByPositionAsc(revisionId)
                .stream().map(RevisionSection::getChildRevisionId).toList();
        return new AdminRevision(revision.getId(), module.getId(), module.getModuleKey(), module.getTrackCode(),
                module.getExamFamily(), module.getLevelCode(), module.getSkill(), module.getKind(), revision.getVersion(),
                revision.getPublicationStatus(), revision.getReviewStatus(), revision.getOrigin(),
                revision.getTitle(), revision.getInstructions(), revision.getTimeLimitSeconds(),
                revision.getOriginalityDeclaration(), revision.getProvenance(), revision.getAuthorId(), revision.getApproverId(),
                stimulusViews, questionViews, reviewEventRepository.findByRevisionIdOrderByCreatedAtAsc(revisionId),
                childRevisionIds);
    }

    private ExerciseContent content(ExerciseRevision revision, List<Stimulus> stimuli, List<Question> questions) {
        Map<Long, List<QuestionOption>> options = optionsFor(questions);
        Map<Long, List<StimulusAsset>> assetLinks = stimulusAssetRepository.findByStimulusIdIn(
                stimuli.stream().map(Stimulus::getId).toList()
        ).stream().collect(java.util.stream.Collectors.groupingBy(StimulusAsset::getStimulusId));
        List<StimulusView> stimulusViews = stimuli.stream().map(stimulus -> {
            List<AssetView> assets = assetLinks.getOrDefault(stimulus.getId(), List.of()).stream().map(link -> {
                MediaAsset asset = mediaAssetRepository.findById(link.getAssetId()).orElse(null);
                if (asset == null) return null;
                return new AssetView(asset.getId(), link.getRole(), asset.getMimeType(), asset.getSource(),
                        asset.getReviewStatus(), "/assets/" + asset.getId() + "/content");
            }).filter(Objects::nonNull).toList();
            return new StimulusView(stimulus.getId(), stimulus.getPosition(), stimulus.getType(),
                    stimulus.getBody(), stimulus.getSupportingText(), assets);
        }).toList();
        List<QuestionView> questionViews = questions.stream().map(question ->
                new QuestionView(question.getId(), question.getStimulusId(), question.getPosition(),
                        question.getInteractionType(), question.getPrompt(), publicInteractionConfig(question),
                        question.getPoints(), optionViews(options.get(question.getId())))
        ).toList();
        return new ExerciseContent(revision.getId(), revision.getVersion(), stimulusViews, questionViews);
    }

    private Map<Long, List<QuestionOption>> optionsFor(List<Question> questions) {
        if (questions.isEmpty()) return Map.of();
        return optionRepository.findByQuestionIdInOrderByQuestionIdAscPositionAsc(
                questions.stream().map(Question::getId).toList()
        ).stream().collect(java.util.stream.Collectors.groupingBy(QuestionOption::getQuestionId));
    }

    private com.fasterxml.jackson.databind.JsonNode publicInteractionConfig(Question question) {
        if (!"ORDERING".equals(question.getInteractionType()) || question.getAnswerKey() == null
                || !question.getAnswerKey().has("starPosition")) return null;
        return com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode()
                .put("starPosition", question.getAnswerKey().path("starPosition").asInt());
    }

    private List<OptionView> optionViews(List<QuestionOption> options) {
        return options == null ? List.of() : options.stream()
                .map(option -> new OptionView(option.getId(), option.getOptionKey(), option.getText(), option.getMediaAssetId()))
                .toList();
    }

    private ModuleSummary summary(ExerciseModule module, ExerciseRevision revision) {
        return new ModuleSummary(module.getId(), module.getModuleKey(), module.getTrackCode(),
                module.getExamFamily(), module.getLevelCode(), module.getSkill(), module.getSectionCode(),
                module.getKind(), revision.getTitle(), revision.getInstructions(), revision.getTimeLimitSeconds(),
                revision.getOrigin(), revision.getReviewStatus(), revision.getId(), revision.getVersion());
    }
}
