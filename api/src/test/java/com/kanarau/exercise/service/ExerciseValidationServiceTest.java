package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ExerciseValidationServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private QuestionRepository questionRepository;
    private StimulusRepository stimulusRepository;
    private StimulusAssetRepository stimulusAssetRepository;
    private MediaAssetRepository mediaAssetRepository;
    private ExerciseValidationService service;
    private ExerciseModule module;
    private ExerciseRevision revision;

    @BeforeEach
    void setUp() {
        questionRepository = mock(QuestionRepository.class);
        QuestionOptionRepository optionRepository = mock(QuestionOptionRepository.class);
        stimulusRepository = mock(StimulusRepository.class);
        stimulusAssetRepository = mock(StimulusAssetRepository.class);
        mediaAssetRepository = mock(MediaAssetRepository.class);
        service = new ExerciseValidationService(questionRepository, optionRepository, stimulusRepository,
                stimulusAssetRepository, mediaAssetRepository);
        module = new ExerciseModule("en-mock", "EN", "IELTS_ACADEMIC", "TEST", "READING", null, "FULL_MOCK");
        revision = new ExerciseRevision(1L, 1, mapper.getNodeFactory().textNode("Original draft"), 1L, "ORIGINAL");
        ReflectionTestUtils.setField(revision, "id", 1L);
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

    @Test
    void validOriginalAudioDoesNotRequireReviewerOrApproval() {
        MediaAsset audio = validAudio();
        stubListeningAudio(audio);

        assertDoesNotThrow(() -> service.validateListeningAssets(listeningModule(), revision));
        assertEquals("UNREVIEWED", audio.getReviewStatus());
        assertNull(audio.getReviewerId());
    }

    @Test
    void listeningStimulusStillRequiresAudio() {
        stubListeningAudio(null);

        assertThrows(ApiException.class, () -> service.validateListeningAssets(listeningModule(), revision));
    }

    @Test
    void originalAudioStillRequiresFinalHumanOrStudioSource() {
        MediaAsset audio = validAudio();
        ReflectionTestUtils.setField(audio, "source", "TTS");
        stubListeningAudio(audio);

        assertThrows(ApiException.class, () -> service.validateListeningAssets(listeningModule(), revision));
    }

    @Test
    void originalAudioStillRequiresTranscriptCuesAndRights() {
        MediaAsset audio = validAudio();
        stubListeningAudio(audio);
        ExerciseModule listening = listeningModule();

        audio.setTranscript(" ");
        assertThrows(ApiException.class, () -> service.validateListeningAssets(listening, revision));
        audio.setTranscript("Final transcript");
        audio.setTimingCues(null);
        assertThrows(ApiException.class, () -> service.validateListeningAssets(listening, revision));
        audio.setTimingCues(mapper.createArrayNode());
        audio.setRightsMetadata(mapper.createObjectNode().put("source", "Kanarau studio"));
        assertThrows(ApiException.class, () -> service.validateListeningAssets(listening, revision));
    }

    private ExerciseModule listeningModule() {
        return new ExerciseModule("en-listening", "EN", "IELTS_ACADEMIC", "IELTS-2", "LISTENING", null, "PRACTICE");
    }

    private MediaAsset validAudio() {
        MediaAsset audio = new MediaAsset(1L, "content/audio.ogg", "audio/ogg", 100L, "hash", "HUMAN", "CONTENT");
        ReflectionTestUtils.setField(audio, "id", 200L);
        audio.setTranscript("Final transcript");
        audio.setTimingCues(mapper.createArrayNode());
        audio.setRightsMetadata(mapper.createObjectNode().put("license", "Owned").put("source", "Kanarau studio"));
        return audio;
    }

    private void stubListeningAudio(MediaAsset audio) {
        Stimulus stimulus = new Stimulus(1L, 1, "AUDIO", "Listening prompt", null);
        ReflectionTestUtils.setField(stimulus, "id", 100L);
        when(stimulusRepository.findByRevisionIdOrderByPositionAsc(1L)).thenReturn(List.of(stimulus));
        when(stimulusAssetRepository.findByStimulusIdIn(List.of(100L)))
                .thenReturn(List.of(new StimulusAsset(100L, 200L, "AUDIO", 1)));
        when(mediaAssetRepository.findById(200L)).thenReturn(Optional.ofNullable(audio));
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
