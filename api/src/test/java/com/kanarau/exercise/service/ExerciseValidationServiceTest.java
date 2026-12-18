package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.ExerciseModule;
import com.kanarau.exercise.entity.ExerciseRevision;
import com.kanarau.exercise.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ExerciseValidationServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private QuestionRepository questionRepository;
    private StimulusRepository stimulusRepository;
    private ExerciseValidationService service;
    private ExerciseModule module;
    private ExerciseRevision revision;

    @BeforeEach
    void setUp() {
        questionRepository = mock(QuestionRepository.class);
        QuestionOptionRepository optionRepository = mock(QuestionOptionRepository.class);
        stimulusRepository = mock(StimulusRepository.class);
        service = new ExerciseValidationService(questionRepository, optionRepository, stimulusRepository,
                mock(StimulusAssetRepository.class), mock(MediaAssetRepository.class), mock(ReviewerScopeRepository.class));
        module = new ExerciseModule("en-mock", "EN", "IELTS_ACADEMIC", "TEST", "READING", null, "FULL_MOCK");
        revision = new ExerciseRevision(1L, 1, mapper.getNodeFactory().textNode("Original draft"), 1L, "ORIGINAL");
        revision.setOriginalityDeclaration("Written specifically for Kanarau");
        when(questionRepository.findByRevisionIdOrderByPositionAsc(any())).thenReturn(List.of());
        when(stimulusRepository.findByRevisionIdOrderByPositionAsc(any())).thenReturn(List.of());
    }

    @Test
    void pendingRightsAllowDraftValidationButBlockReviewAndPublication() {
        revision.setProvenance(provenance("PENDING"));

        assertDoesNotThrow(() -> service.validate(module, revision));
        assertThrows(ApiException.class, () -> service.validatePublicationProvenance(revision));
    }

    @Test
    void confirmedRightsPassBothProvenanceGates() {
        revision.setProvenance(provenance("CONFIRMED"));

        assertDoesNotThrow(() -> service.validate(module, revision));
        assertDoesNotThrow(() -> service.validatePublicationProvenance(revision));
    }

    @Test
    void originalContentWithoutProvenanceCannotBeValidated() {
        assertThrows(ApiException.class, () -> service.validate(module, revision));
    }

    @Test
    void contentSourcesRequireStructuredLicenseMetadata() {
        ObjectNode provenance = provenance("CONFIRMED");
        provenance.putArray("contentSources").addObject().put("name", "Unknown").put("type", "ORIGINAL");
        revision.setProvenance(provenance);

        assertThrows(ApiException.class, () -> service.validate(module, revision));
    }

    @Test
    void legacyContentDoesNotRequireOriginalPublicationRights() {
        ExerciseRevision legacy = new ExerciseRevision(1L, 1, mapper.getNodeFactory().textNode("Legacy"), 1L, "LEGACY");

        assertDoesNotThrow(() -> service.validatePublicationProvenance(legacy));
    }

    private ObjectNode provenance(String publicationRights) {
        ObjectNode provenance = mapper.createObjectNode();
        provenance.put("authorship", "Original Kanarau draft");
        provenance.putArray("formatReferences").add("Public format guidance");
        provenance.putArray("contentSources").addObject()
                .put("name", "Kanarau original")
                .put("type", "ORIGINAL")
                .put("license", "Original draft terms documented");
        provenance.put("publicationRights", publicationRights);
        return provenance;
    }
}
