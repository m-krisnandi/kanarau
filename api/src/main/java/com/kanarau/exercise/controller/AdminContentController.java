package com.kanarau.exercise.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.common.dto.ApiResponse;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevisionSummary;
import com.kanarau.exercise.dto.ExerciseRequests.*;
import com.kanarau.exercise.entity.ProductionSubmission;
import com.kanarau.exercise.service.*;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/admin/content")
public class AdminContentController {
    private final PublicationService publicationService;
    private final ContentImportService importService;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final ProductionSubmissionService productionService;
    private final LegacyCourseMigrationService legacyMigrationService;

    public AdminContentController(PublicationService publicationService,
                                  ContentImportService importService,
                                  ExerciseCatalogService catalogService,
                                  ExerciseAccessService accessService,
                                  ProductionSubmissionService productionService,
                                  LegacyCourseMigrationService legacyMigrationService) {
        this.publicationService = publicationService;
        this.importService = importService;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.productionService = productionService;
        this.legacyMigrationService = legacyMigrationService;
    }

    @GetMapping("/revisions")
    public ResponseEntity<ApiResponse<List<AdminRevisionSummary>>> list() {
        return ResponseEntity.ok(ApiResponse.ok(publicationService.listAccessible()));
    }

    @GetMapping("/revisions/{revisionId}")
    public ResponseEntity<ApiResponse<AdminRevision>> detail(@PathVariable Long revisionId) {
        accessService.requireAdmin();
        return ResponseEntity.ok(ApiResponse.ok(catalogService.adminRevision(revisionId)));
    }

    @GetMapping("/migrations/legacy-course/preview")
    public ResponseEntity<ApiResponse<Map<String, Object>>> previewLegacyCourseMigration() {
        return ResponseEntity.ok(ApiResponse.ok(legacyMigrationService.preview()));
    }

    @PostMapping("/migrations/legacy-course")
    public ResponseEntity<ApiResponse<Map<String, Object>>> migrateLegacyCourse() {
        return ResponseEntity.ok(ApiResponse.ok(legacyMigrationService.migrate()));
    }

    @PostMapping("/modules")
    public ResponseEntity<ApiResponse<AdminRevision>> importModule(@Valid @RequestBody CreateModule request) {
        return ResponseEntity.ok(ApiResponse.ok(importService.importModule(request)));
    }

    @PutMapping("/revisions/{revisionId}")
    public ResponseEntity<ApiResponse<AdminRevision>> update(@PathVariable Long revisionId,
                                                              @Valid @RequestBody RevisionContent request) {
        return ResponseEntity.ok(ApiResponse.ok(importService.replaceContent(revisionId, request)));
    }

    @PostMapping("/revisions/{revisionId}/publish")
    public ResponseEntity<ApiResponse<AdminRevision>> publish(@PathVariable Long revisionId) {
        return ResponseEntity.ok(ApiResponse.ok(publicationService.publish(revisionId)));
    }

    @PostMapping("/revisions/{revisionId}/unpublish")
    public ResponseEntity<ApiResponse<String>> unpublish(@PathVariable Long revisionId) {
        publicationService.unpublish(revisionId);
        return ResponseEntity.ok(ApiResponse.ok("Revision unpublished"));
    }

    @PostMapping("/production-submissions/{submissionId}/feedback")
    public ResponseEntity<ApiResponse<ProductionSubmission>> feedback(
            @PathVariable Long submissionId, @RequestBody JsonNode feedback) {
        return ResponseEntity.ok(ApiResponse.ok(productionService.review(submissionId, feedback)));
    }
}
