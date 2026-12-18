package com.kanarau.exercise.controller;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.common.dto.ApiResponse;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AssetMetadata;
import com.kanarau.exercise.dto.ExerciseRequests.AssetReviewRequest;
import com.kanarau.exercise.service.AssetService;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/assets")
public class AssetController {
    private final AssetService assetService;
    private final ObjectMapper objectMapper;

    public AssetController(AssetService assetService, ObjectMapper objectMapper) {
        this.assetService = assetService;
        this.objectMapper = objectMapper;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<AssetMetadata>> upload(
            @RequestPart("file") MultipartFile file,
            @RequestParam String visibility,
            @RequestParam(defaultValue = "UPLOAD") String source,
            @RequestParam(required = false) String trackCode,
            @RequestParam(required = false) String locale,
            @RequestParam(required = false) String transcript,
            @RequestParam(required = false) String timingCues,
            @RequestParam(required = false) String rightsMetadata,
            @RequestParam(required = false) Double durationSeconds) {
        AssetMetadata metadata = assetService.upload(file, visibility, source, trackCode, locale, transcript,
                json(timingCues), json(rightsMetadata), durationSeconds);
        return ResponseEntity.ok(ApiResponse.ok(metadata));
    }

    @GetMapping("/{assetId}/content")
    public ResponseEntity<Resource> content(@PathVariable Long assetId) {
        AssetService.AuthorizedAsset asset = assetService.loadAuthorized(assetId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(asset.metadata().getMimeType()))
                .cacheControl(CacheControl.noStore())
                .body(asset.resource());
    }

    @DeleteMapping("/recordings/{assetId}")
    public ResponseEntity<ApiResponse<String>> deleteRecording(@PathVariable Long assetId) {
        assetService.deleteRecording(assetId);
        return ResponseEntity.ok(ApiResponse.ok("Recording deleted"));
    }

    @PostMapping("/{assetId}/review")
    public ResponseEntity<ApiResponse<AssetMetadata>> review(@PathVariable Long assetId,
                                                              @RequestBody AssetReviewRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(assetService.review(assetId, request.decision())));
    }

    private JsonNode json(String value) {
        if (value == null || value.isBlank()) return null;
        try { return objectMapper.readTree(value); }
        catch (JsonProcessingException e) { throw ApiException.badRequest("Metadata JSON tidak valid"); }
    }
}
