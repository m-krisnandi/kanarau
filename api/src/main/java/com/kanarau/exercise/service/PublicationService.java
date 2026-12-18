package com.kanarau.exercise.service;

import com.kanarau.auth.entity.User;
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
    private final ExerciseValidationService validationService;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;

    public PublicationService(ExerciseRevisionRepository revisionRepository,
                              ExerciseModuleRepository moduleRepository,
                              RevisionSectionRepository sectionRepository,
                              ContentReviewEventRepository reviewEventRepository,
                              ExerciseValidationService validationService,
                              ExerciseCatalogService catalogService,
                              ExerciseAccessService accessService) {
        this.revisionRepository = revisionRepository;
        this.moduleRepository = moduleRepository;
        this.sectionRepository = sectionRepository;
        this.reviewEventRepository = reviewEventRepository;
        this.validationService = validationService;
        this.catalogService = catalogService;
        this.accessService = accessService;
    }

    public List<AdminRevisionSummary> listAccessible() {
        accessService.requireAdmin();
        return revisionRepository.findAll().stream()
                .sorted(Comparator.comparing(ExerciseRevision::getUpdatedAt).reversed())
                .map(catalogService::adminRevisionSummary).toList();
    }

    @Transactional
    public AdminRevision publish(Long revisionId) {
        User admin = accessService.requireAdmin();
        ExerciseRevision revision = catalogService.requireRevision(revisionId);
        ExerciseModule module = catalogService.requireModule(revision.getModuleId());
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
            if (!"PUBLISHED".equals(child.getPublicationStatus())) {
                throw ApiException.badRequest("Semua child revisions harus published");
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
