package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.ExerciseModule;
import com.kanarau.exercise.entity.ExerciseRevision;
import com.kanarau.exercise.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PublicationServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private ExerciseRevisionRepository revisionRepository;
    private ExerciseModuleRepository moduleRepository;
    private RevisionSectionRepository sectionRepository;
    private ContentReviewEventRepository reviewEventRepository;
    private ReviewerScopeRepository reviewerScopeRepository;
    private ExerciseValidationService validationService;
    private ExerciseCatalogService catalogService;
    private ExerciseAccessService accessService;
    private UserRepository userRepository;
    private PublicationService service;
    private ExerciseModule module;
    private ExerciseRevision revision;

    @BeforeEach
    void setUp() {
        revisionRepository = mock(ExerciseRevisionRepository.class);
        moduleRepository = mock(ExerciseModuleRepository.class);
        sectionRepository = mock(RevisionSectionRepository.class);
        reviewEventRepository = mock(ContentReviewEventRepository.class);
        reviewerScopeRepository = mock(ReviewerScopeRepository.class);
        validationService = mock(ExerciseValidationService.class);
        catalogService = mock(ExerciseCatalogService.class);
        accessService = mock(ExerciseAccessService.class);
        userRepository = mock(UserRepository.class);
        service = new PublicationService(revisionRepository, moduleRepository, sectionRepository,
                reviewEventRepository, reviewerScopeRepository, validationService, catalogService,
                accessService, userRepository);

        module = new ExerciseModule("en-reading", "EN", "IELTS_ACADEMIC", "IELTS-2", "READING", null, "PRACTICE");
        ReflectionTestUtils.setField(module, "id", 10L);
        revision = new ExerciseRevision(10L, 1, mapper.getNodeFactory().textNode("Reading practice"), 1L, "ORIGINAL");
        ReflectionTestUtils.setField(revision, "id", 20L);
        revision.setReviewStatus("IN_REVIEW");
        when(catalogService.requireRevision(20L)).thenReturn(revision);
        when(catalogService.requireModule(10L)).thenReturn(module);
    }

    @Test
    void originalApprovalRequiresAssignedReviewerAndCompleteChecklist() {
        User reviewer = user(2L, "REVIEWER");
        when(accessService.requireContentReviewer("EN")).thenReturn(reviewer);
        when(reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(2L, "EN")).thenReturn(true);

        service.review(20L, "APPROVE", "Checked against source", checklist());

        assertEquals("APPROVED", revision.getReviewStatus());
        assertEquals(2L, revision.getApproverId());
        assertNotNull(revision.getApprovedAt());
        verify(revisionRepository).save(revision);
        verify(reviewEventRepository).save(any());
    }

    @Test
    void administratorRoleAloneCannotApproveOriginalCurriculum() {
        User admin = user(9L, "ADMIN");
        when(accessService.requireContentReviewer("EN")).thenReturn(admin);
        when(accessService.isAdmin(admin)).thenReturn(true);

        assertThrows(ApiException.class, () -> service.review(20L, "APPROVE", null, checklist()));
        assertEquals("IN_REVIEW", revision.getReviewStatus());
        verify(revisionRepository, never()).save(any());
    }

    @Test
    void authorCannotApproveTheirOwnOriginalRevision() {
        User author = user(1L, "REVIEWER");
        when(accessService.requireContentReviewer("EN")).thenReturn(author);

        assertThrows(ApiException.class, () -> service.review(20L, "APPROVE", null, checklist()));
        verify(reviewerScopeRepository, never()).existsByUserIdAndTrackCodeIgnoreCase(anyLong(), anyString());
    }

    @Test
    void approvalRequiresEveryApplicableChecklistItem() {
        User reviewer = user(2L, "REVIEWER");
        when(accessService.requireContentReviewer("EN")).thenReturn(reviewer);
        when(reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(2L, "EN")).thenReturn(true);

        assertThrows(ApiException.class, () -> service.review(20L, "APPROVE", null,
                mapper.createObjectNode().put("originality", true)));
        assertEquals("IN_REVIEW", revision.getReviewStatus());
    }

    @Test
    void originalCannotPublishWithApprovalStatusButNoApprover() {
        revision.setReviewStatus("APPROVED");
        when(accessService.requireAdmin()).thenReturn(user(9L, "ADMIN"));

        assertThrows(ApiException.class, () -> service.publish(20L));
        assertEquals("DRAFT", revision.getPublicationStatus());
        assertNull(module.getPublishedRevisionId());
    }

    @Test
    void originalCannotPublishAfterApproverScopeIsRevoked() {
        revision.setReviewStatus("APPROVED");
        revision.setApproverId(2L);
        when(accessService.requireAdmin()).thenReturn(user(9L, "ADMIN"));
        when(userRepository.findById(2L)).thenReturn(Optional.of(user(2L, "REVIEWER")));
        when(reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(2L, "EN")).thenReturn(false);

        assertThrows(ApiException.class, () -> service.publish(20L));
        verify(validationService, never()).validate(any(), any());
    }

    @Test
    void approvedOriginalPublishesAfterAllNormalGatesPass() {
        revision.setReviewStatus("APPROVED");
        revision.setApproverId(2L);
        when(accessService.requireAdmin()).thenReturn(user(9L, "ADMIN"));
        when(userRepository.findById(2L)).thenReturn(Optional.of(user(2L, "REVIEWER")));
        when(reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(2L, "EN")).thenReturn(true);

        service.publish(20L);

        assertEquals("PUBLISHED", revision.getPublicationStatus());
        assertEquals(20L, module.getPublishedRevisionId());
        verify(validationService).validate(module, revision);
        verify(validationService).validateListeningAssets(module, revision);
        verify(moduleRepository).save(module);
        verify(reviewEventRepository).save(any());
    }

    private com.fasterxml.jackson.databind.JsonNode checklist() {
        return mapper.createObjectNode()
                .put("originality", true)
                .put("languageQuality", true)
                .put("answerKey", true)
                .put("prohibitedClaims", true);
    }

    private User user(Long id, String role) {
        User user = new User(id + "@example.test", "hash", "Reviewer " + id);
        ReflectionTestUtils.setField(user, "id", id);
        user.setRole(role);
        return user;
    }
}
