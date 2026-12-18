package com.kanarau.exercise.controller;

import com.kanarau.common.dto.ApiResponse;
import com.kanarau.exercise.dto.ExerciseDtos.*;
import com.kanarau.exercise.dto.ExerciseRequests.*;
import com.kanarau.exercise.entity.ProductionSubmission;
import com.kanarau.exercise.service.AttemptService;
import com.kanarau.exercise.service.ProductionSubmissionService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/attempts")
public class AttemptController {
    private final AttemptService attemptService;
    private final ProductionSubmissionService productionService;

    public AttemptController(AttemptService attemptService, ProductionSubmissionService productionService) {
        this.attemptService = attemptService;
        this.productionService = productionService;
    }

    @GetMapping("/progress")
    public ResponseEntity<ApiResponse<ProgressView>> progress(@RequestParam String track) {
        return ResponseEntity.ok(ApiResponse.ok(attemptService.progress(track)));
    }

    @GetMapping("/{attemptId}")
    public ResponseEntity<ApiResponse<AttemptView>> get(@PathVariable UUID attemptId) {
        return ResponseEntity.ok(ApiResponse.ok(attemptService.get(attemptId)));
    }

    @PutMapping("/{attemptId}/responses/{questionId}")
    public ResponseEntity<ApiResponse<AttemptView>> save(@PathVariable UUID attemptId, @PathVariable Long questionId,
                                                          @Valid @RequestBody SaveResponse request) {
        return ResponseEntity.ok(ApiResponse.ok(attemptService.saveResponse(
                attemptId, questionId, request.response(), request.responseTimeMs())));
    }

    @PostMapping("/{attemptId}/submit")
    public ResponseEntity<ApiResponse<AttemptView>> submit(@PathVariable UUID attemptId) {
        return ResponseEntity.ok(ApiResponse.ok(attemptService.submit(attemptId)));
    }

    @GetMapping("/{attemptId}/result")
    public ResponseEntity<ApiResponse<AttemptView>> result(@PathVariable UUID attemptId) {
        return ResponseEntity.ok(ApiResponse.ok(attemptService.get(attemptId)));
    }

    @PostMapping("/{attemptId}/production/{questionId}")
    public ResponseEntity<ApiResponse<ProductionSubmission>> production(
            @PathVariable UUID attemptId, @PathVariable Long questionId,
            @RequestBody ProductionSubmissionRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(productionService.submit(attemptId, questionId, request)));
    }
}
