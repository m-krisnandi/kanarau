package com.kanarau.exercise.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.dto.ApiResponse;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevisionSummary;
import com.kanarau.exercise.dto.ExerciseRequests.*;
import com.kanarau.exercise.entity.ProductionSubmission;
import com.kanarau.exercise.entity.ReviewerScope;
import com.kanarau.exercise.repository.ReviewerScopeRepository;
import com.kanarau.exercise.service.*;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/admin/content")
public class AdminContentController {
    private final PublicationService publicationService;
    private final ContentImportService importService;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final ProductionSubmissionService productionService;
    private final ReviewerScopeRepository scopeRepository;
    private final UserRepository userRepository;
    private final LegacyCourseMigrationService legacyMigrationService;

    public AdminContentController(PublicationService publicationService,
                                  ContentImportService importService,
                                  ExerciseCatalogService catalogService,
                                  ExerciseAccessService accessService,
                                  ProductionSubmissionService productionService,
                                  ReviewerScopeRepository scopeRepository,
                                  UserRepository userRepository,
                                  LegacyCourseMigrationService legacyMigrationService) {
        this.publicationService = publicationService;
        this.importService = importService;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.productionService = productionService;
        this.scopeRepository = scopeRepository;
        this.userRepository = userRepository;
        this.legacyMigrationService = legacyMigrationService;
    }

    @GetMapping("/revisions")
    public ResponseEntity<ApiResponse<List<AdminRevisionSummary>>> list() {
        return ResponseEntity.ok(ApiResponse.ok(publicationService.listAccessible()));
    }

    @GetMapping("/revisions/{revisionId}")
    public ResponseEntity<ApiResponse<AdminRevision>> detail(@PathVariable Long revisionId) {
        AdminRevision revision = catalogService.adminRevision(revisionId);
        accessService.requireContentReviewer(revision.trackCode());
        return ResponseEntity.ok(ApiResponse.ok(revision));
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

    @PostMapping("/revisions/{revisionId}/submit-review")
    public ResponseEntity<ApiResponse<AdminRevision>> submitReview(@PathVariable Long revisionId) {
        return ResponseEntity.ok(ApiResponse.ok(publicationService.submitForReview(revisionId)));
    }

    @PostMapping("/revisions/{revisionId}/review")
    public ResponseEntity<ApiResponse<AdminRevision>> review(@PathVariable Long revisionId,
                                                              @Valid @RequestBody ReviewDecision request) {
        return ResponseEntity.ok(ApiResponse.ok(publicationService.review(
                revisionId, request.decision(), request.comments(), request.checklist())));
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

    @PutMapping("/reviewers/{userId}/scope")
    @Transactional
    public ResponseEntity<ApiResponse<Map<String, String>>> grantScope(
            @PathVariable Long userId, @Valid @RequestBody ReviewerScopeRequest request) {
        accessService.requireAdmin();
        User user = userRepository.findById(userId).orElseThrow(() -> ApiException.notFound("User", userId));
        if (!"ADMIN".equalsIgnoreCase(user.getRole())) user.setRole("REVIEWER");
        userRepository.save(user);
        String track = request.trackCode().toUpperCase(Locale.ROOT);
        if (!scopeRepository.existsByUserIdAndTrackCodeIgnoreCase(userId, track)) {
            scopeRepository.save(new ReviewerScope(userId, track));
        }
        return ResponseEntity.ok(ApiResponse.ok(Map.of("role", user.getRole(), "track", track)));
    }

    @DeleteMapping("/reviewers/{userId}/scope/{trackCode}")
    @Transactional
    public ResponseEntity<ApiResponse<String>> revokeScope(@PathVariable Long userId, @PathVariable String trackCode) {
        accessService.requireAdmin();
        scopeRepository.deleteByUserIdAndTrackCodeIgnoreCase(userId, trackCode);
        return ResponseEntity.ok(ApiResponse.ok("Reviewer scope removed"));
    }

    @GetMapping("/reviewers/scopes")
    public ResponseEntity<ApiResponse<List<ReviewerScope>>> listScopes() {
        accessService.requireAdmin();
        return ResponseEntity.ok(ApiResponse.ok(scopeRepository.findAll()));
    }

    @PostMapping("/production-submissions/{submissionId}/feedback")
    public ResponseEntity<ApiResponse<ProductionSubmission>> feedback(
            @PathVariable Long submissionId, @RequestBody JsonNode feedback) {
        return ResponseEntity.ok(ApiResponse.ok(productionService.review(submissionId, feedback)));
    }
}
