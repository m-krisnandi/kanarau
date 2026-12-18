package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.auth.entity.User;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PublicationServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private ExerciseRevisionRepository revisionRepository;
    private ExerciseModuleRepository moduleRepository;
    private RevisionSectionRepository sectionRepository;
    private ContentReviewEventRepository reviewEventRepository;
    private ExerciseValidationService validationService;
    private ExerciseCatalogService catalogService;
    private ExerciseAccessService accessService;
    private PublicationService service;
    private ExerciseModule module;
    private ExerciseRevision revision;

    @BeforeEach
    void setUp() {
        revisionRepository = mock(ExerciseRevisionRepository.class);
        moduleRepository = mock(ExerciseModuleRepository.class);
        sectionRepository = mock(RevisionSectionRepository.class);
        reviewEventRepository = mock(ContentReviewEventRepository.class);
        validationService = mock(ExerciseValidationService.class);
        catalogService = mock(ExerciseCatalogService.class);
        accessService = mock(ExerciseAccessService.class);
        service = new PublicationService(revisionRepository, moduleRepository, sectionRepository,
                reviewEventRepository, validationService, catalogService, accessService);

        module = new ExerciseModule("en-reading", "EN", "IELTS_ACADEMIC", "IELTS-2", "READING", null, "PRACTICE");
        ReflectionTestUtils.setField(module, "id", 10L);
        revision = new ExerciseRevision(10L, 1, mapper.getNodeFactory().textNode("Reading practice"), 1L, "ORIGINAL");
        ReflectionTestUtils.setField(revision, "id", 20L);
        when(catalogService.requireRevision(20L)).thenReturn(revision);
        when(catalogService.requireModule(10L)).thenReturn(module);
        when(accessService.requireAdmin()).thenReturn(user(9L));
    }

    @Test
    void adminPublishesUnreviewedOriginalWithoutApprover() {
        service.publish(20L);

        assertEquals("PUBLISHED", revision.getPublicationStatus());
        assertEquals("UNREVIEWED", revision.getReviewStatus());
        assertNull(revision.getApproverId());
        assertEquals(20L, module.getPublishedRevisionId());
        verify(validationService).validate(module, revision);
        verify(validationService).validatePublicationProvenance(revision);
        verify(validationService).validateListeningAssets(module, revision);
        verify(revisionRepository).save(revision);
        verify(moduleRepository).save(module);

        ArgumentCaptor<ContentReviewEvent> event = ArgumentCaptor.forClass(ContentReviewEvent.class);
        verify(reviewEventRepository).save(event.capture());
        assertEquals("PUBLISHED", event.getValue().getAction());
        assertEquals(9L, event.getValue().getActorId());
    }

    @Test
    void nonAdminCannotPublish() {
        when(accessService.requireAdmin()).thenThrow(ApiException.forbidden("Admin required"));

        assertThrows(ApiException.class, () -> service.publish(20L));
        assertEquals("DRAFT", revision.getPublicationStatus());
        verifyNoInteractions(validationService);
        verify(revisionRepository, never()).save(any());
        verify(moduleRepository, never()).save(any());
    }

    @Test
    void validationFailureLeavesDraftAndCatalogUntouched() {
        doThrow(ApiException.badRequest("Invalid content")).when(validationService).validate(module, revision);

        assertThrows(ApiException.class, () -> service.publish(20L));
        assertEquals("DRAFT", revision.getPublicationStatus());
        assertNull(module.getPublishedRevisionId());
        verify(revisionRepository, never()).save(any());
        verify(moduleRepository, never()).save(any());
        verify(reviewEventRepository, never()).save(any());
    }

    @Test
    void fullMockAcceptsPublishedUnreviewedChildren() {
        useFullMock();
        stubFullMockChildren("PUBLISHED", true);

        service.publish(20L);

        assertEquals("PUBLISHED", revision.getPublicationStatus());
        assertEquals(20L, module.getPublishedRevisionId());
    }

    @Test
    void fullMockRejectsUnpublishedChild() {
        useFullMock();
        stubFullMockChildren("DRAFT", true);

        assertThrows(ApiException.class, () -> service.publish(20L));
        assertEquals("DRAFT", revision.getPublicationStatus());
        verify(revisionRepository, never()).save(any());
    }

    @Test
    void fullMockRejectsIncompleteBlueprint() {
        useFullMock();
        stubFullMockChildren("PUBLISHED", false);

        assertThrows(ApiException.class, () -> service.publish(20L));
        assertNull(module.getPublishedRevisionId());
    }

    @Test
    void unpublishArchivesPublicRevisionAndRecordsAdminAudit() {
        revision.setPublicationStatus("PUBLISHED");
        module.setPublishedRevisionId(20L);

        service.unpublish(20L);

        assertEquals("ARCHIVED", revision.getPublicationStatus());
        assertNull(module.getPublishedRevisionId());
        verify(revisionRepository).save(revision);
        verify(moduleRepository).save(module);
        ArgumentCaptor<ContentReviewEvent> event = ArgumentCaptor.forClass(ContentReviewEvent.class);
        verify(reviewEventRepository).save(event.capture());
        assertEquals("UNPUBLISHED", event.getValue().getAction());
        assertEquals(9L, event.getValue().getActorId());
    }

    private void useFullMock() {
        module = new ExerciseModule("my-full-mock", "MY", "MLT_MB", "MLT-1", "READING", null, "FULL_MOCK");
        ReflectionTestUtils.setField(module, "id", 10L);
        revision = new ExerciseRevision(10L, 1, mapper.getNodeFactory().textNode("Full mock"), 1L, "ORIGINAL");
        ReflectionTestUtils.setField(revision, "id", 20L);
        when(catalogService.requireRevision(20L)).thenReturn(revision);
        when(catalogService.requireModule(10L)).thenReturn(module);
    }

    private void stubFullMockChildren(String firstPublicationStatus, boolean includeListening) {
        ExerciseModule readingModule = childModule(11L, "READING");
        ExerciseRevision reading = childRevision(30L, 11L, firstPublicationStatus);
        when(catalogService.requireModule(11L)).thenReturn(readingModule);
        when(catalogService.requireRevision(30L)).thenReturn(reading);

        if (!includeListening) {
            when(sectionRepository.findByParentRevisionIdOrderByPositionAsc(20L))
                    .thenReturn(List.of(new RevisionSection(20L, 30L, 1)));
            return;
        }
        ExerciseModule listeningModule = childModule(12L, "LISTENING");
        ExerciseRevision listening = childRevision(31L, 12L, "PUBLISHED");
        when(catalogService.requireModule(12L)).thenReturn(listeningModule);
        when(catalogService.requireRevision(31L)).thenReturn(listening);
        when(sectionRepository.findByParentRevisionIdOrderByPositionAsc(20L)).thenReturn(List.of(
                new RevisionSection(20L, 30L, 1), new RevisionSection(20L, 31L, 2)));
    }

    private ExerciseModule childModule(Long id, String sectionCode) {
        ExerciseModule child = new ExerciseModule("my-" + sectionCode.toLowerCase(), "MY", "MLT_MB", "MLT-1",
                sectionCode, sectionCode, "SECTION");
        ReflectionTestUtils.setField(child, "id", id);
        return child;
    }

    private ExerciseRevision childRevision(Long id, Long moduleId, String publicationStatus) {
        ExerciseRevision child = new ExerciseRevision(moduleId, 1,
                mapper.getNodeFactory().textNode("Published section"), 1L, "ORIGINAL");
        ReflectionTestUtils.setField(child, "id", id);
        child.setPublicationStatus(publicationStatus);
        child.setReviewStatus("UNREVIEWED");
        return child;
    }

    private User user(Long id) {
        User user = new User(id + "@example.test", "hash", "Admin " + id);
        ReflectionTestUtils.setField(user, "id", id);
        user.setRole("ADMIN");
        return user;
    }
}
