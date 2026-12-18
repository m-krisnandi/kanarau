package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.auth.entity.User;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AssetMetadata;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;

@Service
public class AssetService {
    public record AuthorizedAsset(MediaAsset metadata, Resource resource) {}

    private final Path storageRoot;
    private final MediaAssetRepository assetRepository;
    private final StimulusAssetRepository stimulusAssetRepository;
    private final ProductionSubmissionRepository productionRepository;
    private final AttemptResponseRepository responseRepository;
    private final ExerciseAttemptRepository attemptRepository;
    private final ExerciseModuleRepository moduleRepository;
    private final ExerciseAccessService accessService;

    public AssetService(@Value("${kanarau.assets.storage-path:./var/assets}") String storagePath,
                        MediaAssetRepository assetRepository,
                        StimulusAssetRepository stimulusAssetRepository,
                        ProductionSubmissionRepository productionRepository,
                        AttemptResponseRepository responseRepository,
                        ExerciseAttemptRepository attemptRepository,
                        ExerciseModuleRepository moduleRepository,
                        ExerciseAccessService accessService) {
        this.storageRoot = Path.of(storagePath).toAbsolutePath().normalize();
        this.assetRepository = assetRepository;
        this.stimulusAssetRepository = stimulusAssetRepository;
        this.productionRepository = productionRepository;
        this.responseRepository = responseRepository;
        this.attemptRepository = attemptRepository;
        this.moduleRepository = moduleRepository;
        this.accessService = accessService;
    }

    @Transactional
    public AssetMetadata upload(MultipartFile file, String visibility, String source, String trackCode, String locale,
                                String transcript, JsonNode timingCues, JsonNode rightsMetadata, Double durationSeconds) {
        Long userId = accessService.requireUserId();
        String normalizedVisibility = visibility.toUpperCase(Locale.ROOT);
        if (!java.util.Set.of("CONTENT", "PRIVATE_RECORDING").contains(normalizedVisibility)) {
            throw ApiException.badRequest("Visibility aset tidak valid");
        }
        if ("CONTENT".equals(normalizedVisibility)) {
            if (trackCode == null || trackCode.isBlank()) {
                throw ApiException.badRequest("trackCode wajib untuk upload aset konten");
            }
            accessService.requireContentReviewer(trackCode);
        }
        String normalizedSource = source == null ? "UPLOAD" : source.toUpperCase(Locale.ROOT);
        if ("PRIVATE_RECORDING".equals(normalizedVisibility)) {
            if (!"UPLOAD".equals(normalizedSource)) throw ApiException.badRequest("Source rekaman privat harus UPLOAD");
        } else if (!java.util.Set.of("HUMAN", "STUDIO", "TTS", "UPLOAD").contains(normalizedSource)) {
            throw ApiException.badRequest("Source aset konten tidak valid");
        }
        if (durationSeconds != null && (!Double.isFinite(durationSeconds) || durationSeconds < 0
                || ("PRIVATE_RECORDING".equals(normalizedVisibility) && durationSeconds > 120))) {
            throw ApiException.badRequest("Durasi media tidak valid atau melebihi batas");
        }
        if (file == null || file.isEmpty()) throw ApiException.badRequest("File kosong");
        long maxBytes = "PRIVATE_RECORDING".equals(normalizedVisibility) ? 15_000_000L : 25_000_000L;
        if (file.getSize() > maxBytes) throw ApiException.badRequest("Ukuran file melebihi batas");
        byte[] bytes;
        try { bytes = file.getBytes(); } catch (IOException e) { throw ApiException.badRequest("File tidak dapat dibaca"); }
        String mimeType = detectMimeType(bytes, file.getContentType());
        if (mimeType == null) throw ApiException.badRequest("Format media tidak didukung");
        if ("PRIVATE_RECORDING".equals(normalizedVisibility) && !mimeType.startsWith("audio/")) {
            throw ApiException.badRequest("Rekaman learner harus berupa audio");
        }

        String directory = "CONTENT".equals(normalizedVisibility) ? "content" : "recordings";
        String storageKey = directory + "/" + UUID.randomUUID();
        Path destination = resolve(storageKey);
        try {
            Files.createDirectories(destination.getParent());
            Files.write(destination, bytes, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
        } catch (IOException e) {
            throw new IllegalStateException("Media tidak dapat disimpan", e);
        }

        MediaAsset asset = new MediaAsset(userId, storageKey, mimeType, (long) bytes.length,
                sha256(bytes), normalizedSource, normalizedVisibility);
        asset.setLocale(locale);
        asset.setTranscript(transcript);
        asset.setTimingCues(timingCues);
        asset.setRightsMetadata(rightsMetadata);
        asset.setDurationSeconds(durationSeconds);
        assetRepository.save(asset);
        return metadata(asset);
    }

    public AuthorizedAsset loadAuthorized(Long assetId) {
        MediaAsset asset = assetRepository.findById(assetId)
                .orElseThrow(() -> ApiException.notFound("Media asset", assetId));
        Long userId = accessService.requireUserId();
        if ("PRIVATE_RECORDING".equals(asset.getVisibility())) {
            authorizeRecording(asset, userId);
        } else if (!stimulusAssetRepository.isPublishedContentAsset(assetId) && !asset.getOwnerId().equals(userId)) {
            java.util.List<String> tracks = stimulusAssetRepository.findTrackCodesForAsset(assetId);
            if (tracks.isEmpty()) throw ApiException.forbidden("Aset draft hanya dapat diakses pemiliknya");
            tracks.forEach(accessService::requireContentReviewer);
        }
        Path path = resolve(asset.getStorageKey());
        if (!Files.isRegularFile(path)) throw ApiException.notFound("Media file", assetId);
        return new AuthorizedAsset(asset, new FileSystemResource(path));
    }

    @Transactional
    public void deleteRecording(Long assetId) {
        Long userId = accessService.requireUserId();
        MediaAsset asset = assetRepository.findById(assetId)
                .orElseThrow(() -> ApiException.notFound("Media asset", assetId));
        if (!"PRIVATE_RECORDING".equals(asset.getVisibility()) || !asset.getOwnerId().equals(userId)) {
            throw ApiException.forbidden("Hanya pemilik rekaman yang dapat menghapusnya");
        }
        productionRepository.deleteByRecordingAssetId(assetId);
        assetRepository.delete(asset);
        assetRepository.flush();
        try { Files.deleteIfExists(resolve(asset.getStorageKey())); }
        catch (IOException e) { throw new IllegalStateException("File rekaman tidak dapat dihapus", e); }
    }

    @Transactional
    public AssetMetadata review(Long assetId, String decision) {
        MediaAsset asset = assetRepository.findById(assetId)
                .orElseThrow(() -> ApiException.notFound("Media asset", assetId));
        if (!"CONTENT".equals(asset.getVisibility())) throw ApiException.badRequest("Rekaman learner bukan aset kurikulum");
        java.util.List<String> tracks = stimulusAssetRepository.findTrackCodesForAsset(assetId);
        User reviewer;
        if (tracks.isEmpty()) {
            reviewer = accessService.requireAdmin();
        } else {
            reviewer = null;
            for (String track : tracks) reviewer = accessService.requireContentReviewer(track);
        }
        if (asset.getOwnerId().equals(reviewer.getId())) {
            throw ApiException.forbidden("Pengunggah tidak dapat menyetujui asetnya sendiri");
        }
        String status = switch (decision.toUpperCase(Locale.ROOT)) {
            case "APPROVE" -> "APPROVED";
            case "REQUEST_CHANGES" -> "CHANGES_REQUESTED";
            default -> throw ApiException.badRequest("Keputusan review aset tidak valid");
        };
        asset.setReviewStatus(status);
        asset.setReviewerId(reviewer.getId());
        asset.setReviewedAt(Instant.now());
        return metadata(assetRepository.save(asset));
    }

    public MediaAsset requireOwnedRecording(Long assetId, Long userId) {
        MediaAsset asset = assetRepository.findById(assetId)
                .orElseThrow(() -> ApiException.notFound("Media asset", assetId));
        if (!"PRIVATE_RECORDING".equals(asset.getVisibility()) || !asset.getOwnerId().equals(userId)) {
            throw ApiException.forbidden("Rekaman harus milik pengguna attempt");
        }
        return asset;
    }

    private void authorizeRecording(MediaAsset asset, Long userId) {
        if (asset.getOwnerId().equals(userId)) return;
        ProductionSubmission submission = productionRepository.findByRecordingAssetId(asset.getId())
                .orElseThrow(() -> ApiException.forbidden("Rekaman ini privat"));
        AttemptResponse response = responseRepository.findById(submission.getResponseId())
                .orElseThrow(() -> ApiException.notFound("Attempt response", submission.getResponseId()));
        ExerciseAttempt attempt = attemptRepository.findById(response.getAttemptId())
                .orElseThrow(() -> ApiException.notFound("Attempt", response.getAttemptId()));
        ExerciseModule module = moduleRepository.findById(attempt.getModuleId())
                .orElseThrow(() -> ApiException.notFound("Exercise module", attempt.getModuleId()));
        accessService.requireContentReviewer(module.getTrackCode());
    }

    private Path resolve(String storageKey) {
        Path resolved = storageRoot.resolve(storageKey).normalize();
        if (!resolved.startsWith(storageRoot)) throw ApiException.forbidden("Storage key tidak valid");
        return resolved;
    }

    private AssetMetadata metadata(MediaAsset asset) {
        return new AssetMetadata(asset.getId(), asset.getMimeType(), asset.getByteSize(), asset.getDurationSeconds(),
                asset.getSource(), asset.getLocale(), asset.getVisibility(), asset.getReviewStatus(),
                "/assets/" + asset.getId() + "/content");
    }

    private String sha256(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException("SHA-256 tidak tersedia", e); }
    }

    private String detectMimeType(byte[] data, String declared) {
        if (matches(data, new int[]{0xFF, 0xD8, 0xFF}, 0)) return "image/jpeg";
        if (matches(data, new int[]{0x89, 0x50, 0x4E, 0x47}, 0)) return "image/png";
        if (ascii(data, 0, 4, "RIFF") && ascii(data, 8, 4, "WEBP")) return "image/webp";
        if (ascii(data, 0, 4, "RIFF") && ascii(data, 8, 4, "WAVE")) return "audio/wav";
        if (ascii(data, 0, 4, "OggS")) return "audio/ogg";
        if (ascii(data, 0, 3, "ID3") || (data.length > 1 && (data[0] & 0xFF) == 0xFF && (data[1] & 0xE0) == 0xE0)) return "audio/mpeg";
        if (ascii(data, 4, 4, "ftyp")) return "audio/mp4";
        if (matches(data, new int[]{0x1A, 0x45, 0xDF, 0xA3}, 0)) {
            return declared != null && declared.toLowerCase(Locale.ROOT).startsWith("video/") ? "video/webm" : "audio/webm";
        }
        return null;
    }

    private boolean matches(byte[] data, int[] signature, int offset) {
        if (data.length < offset + signature.length) return false;
        for (int i = 0; i < signature.length; i++) if ((data[offset + i] & 0xFF) != signature[i]) return false;
        return true;
    }

    private boolean ascii(byte[] data, int offset, int length, String expected) {
        if (data.length < offset + length) return false;
        return new String(data, offset, length, java.nio.charset.StandardCharsets.US_ASCII).equals(expected);
    }
}
