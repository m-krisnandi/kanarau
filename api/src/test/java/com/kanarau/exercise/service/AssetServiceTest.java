package com.kanarau.exercise.service;

import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.MediaAsset;
import com.kanarau.exercise.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AssetServiceTest {
    @TempDir
    Path storage;

    private MediaAssetRepository assetRepository;
    private ExerciseAccessService accessService;
    private AssetService service;

    @BeforeEach
    void setUp() {
        assetRepository = mock(MediaAssetRepository.class);
        accessService = mock(ExerciseAccessService.class);
        when(accessService.requireUserId()).thenReturn(1L);
        when(assetRepository.save(any(MediaAsset.class))).thenAnswer(invocation -> invocation.getArgument(0));
        service = new AssetService(storage.toString(), assetRepository, mock(StimulusAssetRepository.class),
                mock(ProductionSubmissionRepository.class), mock(AttemptResponseRepository.class),
                mock(ExerciseAttemptRepository.class), mock(ExerciseModuleRepository.class), accessService);
    }

    @Test
    void contentUploadRequiresTrackCode() {
        assertThrows(ApiException.class, () -> service.upload(audio(), "CONTENT", "HUMAN", null,
                "en", null, null, null, 1.0));

        verify(accessService, never()).requireContentReviewer(anyString());
        verify(assetRepository, never()).save(any());
    }

    @Test
    void contentUploadRequiresScopedReviewerAuthorization() {
        when(accessService.requireContentReviewer("EN")).thenThrow(ApiException.forbidden("Wrong track"));

        assertThrows(ApiException.class, () -> service.upload(audio(), "CONTENT", "HUMAN", "EN",
                "en", null, null, null, 1.0));
        verify(assetRepository, never()).save(any());
    }

    @Test
    void scopedContentAudioCanBeStoredAsHumanSource() {
        service.upload(audio(), "CONTENT", "HUMAN", "EN", "en", null, null, null, 1.0);

        verify(accessService).requireContentReviewer("EN");
        verify(assetRepository).save(argThat(asset -> "HUMAN".equals(asset.getSource())
                && "CONTENT".equals(asset.getVisibility()) && "audio/ogg".equals(asset.getMimeType())));
    }

    @Test
    void privateRecordingRejectsNonUploadSource() {
        assertThrows(ApiException.class, () -> service.upload(audio(), "PRIVATE_RECORDING", "HUMAN", null,
                "en", null, null, null, 30.0));
        verify(assetRepository, never()).save(any());
    }

    @Test
    void privateRecordingRejectsMoreThan120Seconds() {
        assertThrows(ApiException.class, () -> service.upload(audio(), "PRIVATE_RECORDING", "UPLOAD", null,
                "en", null, null, null, 120.1));
        verify(assetRepository, never()).save(any());
    }

    @Test
    void privateRecordingRejectsImageBytes() {
        MockMultipartFile image = new MockMultipartFile("file", "image.png", "image/png",
                new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});

        assertThrows(ApiException.class, () -> service.upload(image, "PRIVATE_RECORDING", "UPLOAD", null,
                "en", null, null, null, 30.0));
        verify(assetRepository, never()).save(any());
    }

    @Test
    void privateRecordingStoresSupportedAudioWithUploadSource() {
        service.upload(audio(), "PRIVATE_RECORDING", "UPLOAD", null, "en", null, null, null, 120.0);

        verify(assetRepository).save(argThat(asset -> "UPLOAD".equals(asset.getSource())
                && "PRIVATE_RECORDING".equals(asset.getVisibility()) && "audio/ogg".equals(asset.getMimeType())));
    }

    private MockMultipartFile audio() {
        return new MockMultipartFile("file", "audio.ogg", "audio/ogg", new byte[]{0x4F, 0x67, 0x67, 0x53, 0, 1, 2});
    }
}
