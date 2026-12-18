package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevisionSummary;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class PublicationService {
    private final ExerciseRevisionRepository revisionRepository;
    private final ExerciseModuleRepository moduleRepository;
    private final RevisionSectionRepository sectionRepository;
    private final ContentReviewEventRepository reviewEventRepository;
    private final ReviewerScopeRepository reviewerScopeRepository;
    private final ExerciseValidationService validationService;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final UserRepository userRepository;

    public PublicationService(ExerciseRevisionRepository revisionRepository,
                              ExerciseModuleRepository moduleRepository,
                              RevisionSectionRepository sectionRepository,
                              ContentReviewEventRepository reviewEventRepository,
                              ReviewerScopeRepository reviewerScopeRepository,
                              ExerciseValidationService validationService,
                              ExerciseCatalogService catalogService,
                              ExerciseAccessService accessService,
                              UserRepository userRepository) {
        this.revisionRepository = revisionRepository;
        this.moduleRepository = moduleRepository;
        this.sectionRepository = sectionRepository;
        this.reviewEventRepository = reviewEventRepository;
        this.reviewerScopeRepository = reviewerScopeRepository;
        this.validationService = validationService;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.userRepository = userRepository;
    }

    public List<AdminRevisionSummary> listAccessible() {
        User actor = accessService.currentUser();
        Set<String> scopes = reviewerScopeRepository.findByUserId(actor.getId()).stream()
                .map(scope -> scope.getTrackCode().toUpperCase(Locale.ROOT)).collect(java.util.stream.Collectors.toSet());
        if (!accessService.isAdmin(actor) && !"REVIEWER".equalsIgnoreCase(actor.getRole())) {
            throw ApiException.forbidden("Akses curriculum reviewer diperlukan");
        }
        return revisionRepository.findAll().stream()
                .filter(revision -> {
                    ExerciseModule module = catalogService.requireModule(revision.getModuleId());
                    return accessService.isAdmin(actor) || scopes.contains(module.getTrackCode());
                })
                .sorted(Comparator.comparing(ExerciseRevision::getUpdatedAt).reversed())
                .map(catalogService::adminRevisionSummary).toList();
    }

    @Transactional
    public AdminRevision submitForReview(Long revisionId) {
        ExerciseRevision revision = catalogService.requireRevision(revisionId);
        ExerciseModule module = catalogService.requireModule(revision.getModuleId());
        User actor = accessService.requireContentReviewer(module.getTrackCode());
        if (!accessService.isAdmin(actor) && !Objects.equals(actor.getId(), revision.getAuthorId())) {
            throw ApiException.forbidden("Hanya penulis atau admin yang dapat mengirim revisi untuk review");
        }
        if (!"DRAFT".equals(revision.getPublicationStatus())
                || !Set.of("UNREVIEWED", "CHANGES_REQUESTED").contains(revision.getReviewStatus())) {
            throw ApiException.conflict("Status revisi tidak dapat dikirim untuk review");
        }
        validationService.validate(module, revision);
        validationService.validatePublicationProvenance(revision);
        revision.setReviewStatus("IN_REVIEW");
        revision.setSubmittedAt(Instant.now());
        revision.setApproverId(null);
        revision.setApprovedAt(null);
        revisionRepository.save(revision);
        reviewEventRepository.save(new ContentReviewEvent(revisionId, actor.getId(), "SUBMITTED", null, null));
        return catalogService.adminRevision(revisionId);
    }

    @Transactional
    public AdminRevision review(Long revisionId, String decision, String comments, JsonNode checklist) {
        ExerciseRevision revision = catalogService.requireRevision(revisionId);
        ExerciseModule module = catalogService.requireModule(revision.getModuleId());
        User reviewer = accessService.requireContentReviewer(module.getTrackCode());
        if (!"IN_REVIEW".equals(revision.getReviewStatus())) throw ApiException.conflict("Revisi belum berada dalam antrean review");
        if ("ORIGINAL".equals(revision.getOrigin()) && Objects.equals(reviewer.getId(), revision.getAuthorId())) {
            throw ApiException.forbidden("Penulis tidak dapat menyetujui revisinya sendiri");
        }
        String normalizedDecision = decision.trim().toUpperCase(Locale.ROOT);
        if ("APPROVE".equals(normalizedDecision)) {
            if ("ORIGINAL".equals(revision.getOrigin())) requireAssignedReviewer(reviewer, module.getTrackCode());
            requireChecklist(checklist, module);
            revision.setReviewStatus("APPROVED");
            revision.setApproverId(reviewer.getId());
            revision.setApprovedAt(Instant.now());
        } else if ("REQUEST_CHANGES".equals(normalizedDecision)) {
            if (comments == null || comments.isBlank()) throw ApiException.badRequest("Catatan perubahan wajib diisi");
            revision.setReviewStatus("CHANGES_REQUESTED");
            revision.setApproverId(null);
            revision.setApprovedAt(null);
        } else {
            throw ApiException.badRequest("Keputusan review tidak valid");
        }
        revisionRepository.save(revision);
        reviewEventRepository.save(new ContentReviewEvent(revisionId, reviewer.getId(), normalizedDecision, comments, checklist));
        return catalogService.adminRevision(revisionId);
    }

    @Transactional
    public AdminRevision publish(Long revisionId) {
        User admin = accessService.requireAdmin();
        ExerciseRevision revision = catalogService.requireRevision(revisionId);
        ExerciseModule module = catalogService.requireModule(revision.getModuleId());
        if ("ORIGINAL".equals(revision.getOrigin())) {
            if (!"APPROVED".equals(revision.getReviewStatus()) || revision.getApproverId() == null
                    || Objects.equals(revision.getApproverId(), revision.getAuthorId())) {
                throw ApiException.conflict("Revisi original memerlukan persetujuan reviewer lain yang teridentifikasi");
            }
            User approver = userRepository.findById(revision.getApproverId())
                    .orElseThrow(() -> ApiException.conflict("Reviewer pemberi persetujuan tidak ditemukan"));
            if (!"REVIEWER".equalsIgnoreCase(approver.getRole())
                    || !reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(
                            approver.getId(), module.getTrackCode())) {
                throw ApiException.conflict("Role atau scope reviewer pemberi persetujuan sudah tidak aktif");
            }
        }
        if (!"DRAFT".equals(revision.getPublicationStatus())) throw ApiException.conflict("Hanya draft yang dapat dipublikasikan");
        validationService.validate(module, revision);
        validationService.validatePublicationProvenance(revision);
        validationService.validateListeningAssets(module, revision);
        validateFullMock(module, revision);

        if (module.getPublishedRevisionId() != null) {
            revisionRepository.findById(module.getPublishedRevisionId()).ifPresent(previous -> {
                previous.setPublicationStatus("ARCHIVED");
                revisionRepository.save(previous);
            });
        }
        revision.setPublicationStatus("PUBLISHED");
        revision.setPublishedAt(Instant.now());
        revisionRepository.save(revision);
        module.setPublishedRevisionId(revisionId);
        moduleRepository.save(module);
        reviewEventRepository.save(new ContentReviewEvent(revisionId, admin.getId(), "PUBLISHED", null, null));
        return catalogService.adminRevision(revisionId);
    }

    @Transactional
    public void unpublish(Long revisionId) {
        User admin = accessService.requireAdmin();
        ExerciseRevision revision = catalogService.requireRevision(revisionId);
        ExerciseModule module = catalogService.requireModule(revision.getModuleId());
        if (!Objects.equals(module.getPublishedRevisionId(), revisionId)
                || !"PUBLISHED".equals(revision.getPublicationStatus())) {
            throw ApiException.conflict("Revisi bukan revisi publik saat ini");
        }
        revision.setPublicationStatus("ARCHIVED");
        revisionRepository.save(revision);
        module.setPublishedRevisionId(null);
        moduleRepository.save(module);
        reviewEventRepository.save(new ContentReviewEvent(revisionId, admin.getId(), "UNPUBLISHED", null, null));
    }

    private void requireAssignedReviewer(User reviewer, String trackCode) {
        if (accessService.isAdmin(reviewer) || !"REVIEWER".equalsIgnoreCase(reviewer.getRole())
                || !reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(reviewer.getId(), trackCode)) {
            throw ApiException.forbidden("Konten original memerlukan reviewer dengan scope track yang ditugaskan");
        }
    }

    private void requireChecklist(JsonNode checklist, ExerciseModule module) {
        List<String> required = new ArrayList<>(List.of("originality", "languageQuality", "answerKey", "prohibitedClaims"));
        if (List.of("WRITING", "SPEAKING").contains(module.getSkill())) required.add("rubric");
        if ("LISTENING".equals(module.getSkill())) required.add("audio");
        for (String key : required) {
            if (checklist == null || !checklist.path(key).asBoolean(false)) {
                throw ApiException.badRequest("Checklist review belum lengkap: " + key);
            }
        }
    }

    private void validateFullMock(ExerciseModule module, ExerciseRevision revision) {
        if (!"FULL_MOCK".equals(module.getKind())) return;
        List<RevisionSection> sections = sectionRepository.findByParentRevisionIdOrderByPositionAsc(revision.getId());
        if (sections.isEmpty()) throw ApiException.badRequest("Full mock belum memiliki sections");
        Set<String> expected = switch (module.getExamFamily()) {
            case "TOEIC_LR" -> Set.of("PART_1", "PART_2", "PART_3", "PART_4", "PART_5", "PART_6", "PART_7");
            case "IELTS_ACADEMIC" -> Set.of("LISTENING", "READING", "WRITING", "SPEAKING");
            case "UKBI" -> Set.of("MENDENGARKAN", "MERESPONS_KAIDAH", "MEMBACA", "MENULIS", "BERBICARA");
            case "JLPT" -> Set.of("LANGUAGE_KNOWLEDGE", "READING", "LISTENING");
            case "MLT_MB" -> Set.of("READING", "LISTENING");
            default -> throw ApiException.badRequest("Blueprint full mock tidak tersedia untuk exam family ini");
        };
        Set<String> actual = new HashSet<>();
        for (RevisionSection section : sections) {
            ExerciseRevision child = catalogService.requireRevision(section.getChildRevisionId());
            ExerciseModule childModule = catalogService.requireModule(child.getModuleId());
            if (!"PUBLISHED".equals(child.getPublicationStatus())
                    || ("ORIGINAL".equals(child.getOrigin()) && !"APPROVED".equals(child.getReviewStatus()))) {
                throw ApiException.badRequest("Semua child revisions harus published dan approved");
            }
            if (!module.getTrackCode().equals(childModule.getTrackCode())
                    || !module.getExamFamily().equals(childModule.getExamFamily())
                    || !"SECTION".equals(childModule.getKind())) {
                throw ApiException.badRequest("Child revision tidak sesuai blueprint full mock");
            }
            if (!actual.add(childModule.getSectionCode())) {
                throw ApiException.badRequest("Section full mock duplikat: " + childModule.getSectionCode());
            }
        }
        if (!actual.equals(expected)) throw ApiException.badRequest("Komposisi full mock belum lengkap: " + expected);
    }
}
